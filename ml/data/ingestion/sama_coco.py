"""Official Sama-COCO dataset ingestion, crowd-safe preprocessing, licensing filter, and pilot selector.

Reads multi-sharded or single-file Sama-COCO JSON/ZIP archives (CC BY 4.0 annotations over
MS-COCO 2017 images), filters Veylance's six target classes while preserving original COCO
category IDs, enforces license filtering & Flickr attribution provenance, handles `iscrowd=1`
annotations cleanly, and selects class-balanced disjoint splits.
"""

from __future__ import annotations

from collections import Counter, defaultdict
from dataclasses import asdict, dataclass
import hashlib
import json
from pathlib import Path
import re
from typing import Any, Iterable, Literal
import yaml
import zipfile

CrowdPolicy = Literal["preserve_as_iscrowd", "exclude_crowd", "flag_ignore_region"]

SAMA_ANNOTATION_LICENSE = "CC BY 4.0 (Sama)"

# Official MS-COCO 2017 licenses table IDs
# Commercial-safe without ShareAlike/NonCommercial: 4 (CC BY 2.0), 7 (No known restrictions), 8 (US Gov)
# Commercial-with-ShareAlike: 5 (CC BY-SA 2.0); NoDerivs: 6 (CC BY-ND 2.0)
# Non-Commercial restricted: 1 (CC BY-NC-SA 2.0), 2 (CC BY-NC 2.0), 3 (CC BY-NC-ND 2.0)
COMMERCIAL_UNRESTRICTED_LICENSE_IDS: frozenset[int] = frozenset({4, 7, 8})
COMMERCIAL_ALLOW_SA_LICENSE_IDS: frozenset[int] = frozenset({4, 5, 7, 8})
NON_COMMERCIAL_LICENSE_IDS: frozenset[int] = frozenset({1, 2, 3})


@dataclass(frozen=True)
class SamaCocoClassSpec:
    coco_id: int
    coco_name: str
    veylance_id: int
    veylance_name: str
    supercategory: str


VEYLANCE_SAMA_COCO_CLASSES: tuple[SamaCocoClassSpec, ...] = (
    SamaCocoClassSpec(1, "person", 1, "Person", "person"),
    SamaCocoClassSpec(3, "car", 2, "Car", "vehicle"),
    SamaCocoClassSpec(6, "bus", 3, "Bus", "vehicle"),
    SamaCocoClassSpec(4, "motorcycle", 4, "Motorcycle", "vehicle"),
    SamaCocoClassSpec(27, "backpack", 5, "Backpack", "accessory"),
    SamaCocoClassSpec(31, "handbag", 6, "Handbag", "accessory"),
)


def parse_flickr_photo_id(flickr_url: str) -> str | None:
    """Extracts the numeric Flickr photo ID from staticflickr URLs when present."""
    match = re.search(r"/(\d+)_[0-9a-fA-F]+", flickr_url or "")
    return match.group(1) if match else None


def load_sama_coco_split(
    paths: Path | Iterable[Path],
    target_specs: tuple[SamaCocoClassSpec, ...] = VEYLANCE_SAMA_COCO_CLASSES,
    allowed_license_ids: set[int] | None = None,
    crowd_policy: CrowdPolicy = "preserve_as_iscrowd",
    include_segmentation: bool = True,
) -> tuple[dict[str, Any], dict[str, Any]]:
    """Loads single/sharded JSON files or `.zip` archive(s) shard-by-shard to bound memory."""
    path_list = [paths] if isinstance(paths, Path) else list(paths)
    if not path_list:
        raise ValueError("No Sama-COCO JSON or ZIP paths supplied.")

    spec_by_coco_id = {s.coco_id: s for s in target_specs}
    source_checksums: dict[str, str] = {}
    unique_images: dict[int, dict[str, Any]] = {}
    categories: list[dict[str, Any]] = []
    licenses_table: list[dict[str, Any]] = []
    lic_by_id: dict[int, dict[str, Any]] = {}
    info_block: dict[str, Any] = {}
    shard_duplicate_images = 0

    excluded_by_license: Counter[int] = Counter()
    license_counts: Counter[str] = Counter()
    missing_flickr_url = 0

    filtered_annotations: list[dict[str, Any]] = []
    target_total_counts: Counter[str] = Counter()
    target_crowd_counts: Counter[str] = Counter()
    target_noncrowd_counts: Counter[str] = Counter()
    target_lt10px_side: Counter[str] = Counter()
    target_lt32px_side: Counter[str] = Counter()
    target_imgs: dict[str, set[int]] = defaultdict(set)
    global_annotations_total = 0
    global_crowd_total = 0
    global_lt10_side_total = 0
    global_lt32_side_total = 0
    dropped_crowd = 0
    dropped_unmatched_image = 0

    def _consume_shard(data: dict[str, Any]) -> None:
        nonlocal categories, licenses_table, lic_by_id, info_block, shard_duplicate_images
        nonlocal missing_flickr_url, global_annotations_total, global_crowd_total
        nonlocal global_lt10_side_total, global_lt32_side_total
        nonlocal dropped_crowd, dropped_unmatched_image

        if not categories:
            categories = list(data.get("categories", []))
        if not licenses_table:
            licenses_table = list(data.get("licenses", []))
            lic_by_id = {int(l["id"]): l for l in licenses_table}
        if not info_block:
            info_block = dict(data.get("info", {}))

        # Pass 1 on shard: index unique images and record license counts once per image ID
        for img in data.get("images", []):
            iid = int(img["id"])
            if iid in unique_images:
                shard_duplicate_images += 1
                continue
            lid = int(img.get("license", -1))
            if allowed_license_ids is not None and lid not in allowed_license_ids:
                excluded_by_license[lid] += 1
                # Store sentinel None so shard duplicates aren't re-counted, without retaining dict
                unique_images[iid] = {}
                continue
            unique_images[iid] = img
            lic_name = lic_by_id.get(lid, {}).get("name", f"unknown_{lid}")
            license_counts[f"{lid}:{lic_name}"] += 1
            if not str(img.get("flickr_url", "")).strip():
                missing_flickr_url += 1

        # Pass 2 on shard: stream & filter annotations immediately, discarding raw polygon payloads
        for ann in data.get("annotations", []):
            global_annotations_total += 1
            is_crowd = int(ann.get("iscrowd", 0))
            if is_crowd:
                global_crowd_total += 1
            bbox = ann.get("bbox")
            has_bbox = isinstance(bbox, list) and len(bbox) == 4
            if has_bbox:
                gbw, gbh = float(bbox[2]), float(bbox[3])
                if gbw < 10.0 or gbh < 10.0:
                    global_lt10_side_total += 1
                if gbw < 32.0 or gbh < 32.0:
                    global_lt32_side_total += 1

            cid = int(ann.get("category_id", -1))
            spec = spec_by_coco_id.get(cid)
            if spec is None:
                continue
            iid = int(ann["image_id"])
            img_rec = unique_images.get(iid)
            if not img_rec:
                dropped_unmatched_image += 1
                continue
            if is_crowd and crowd_policy == "exclude_crowd":
                dropped_crowd += 1
                continue
            if not has_bbox:
                continue
            x, y, bw, bh = (float(bbox[0]), float(bbox[1]), float(bbox[2]), float(bbox[3]))
            if bw <= 0.0 or bh <= 0.0:
                continue

            target_total_counts[spec.veylance_name] += 1
            target_imgs[spec.veylance_name].add(iid)
            if is_crowd:
                target_crowd_counts[spec.veylance_name] += 1
            else:
                target_noncrowd_counts[spec.veylance_name] += 1
            if bw < 10.0 or bh < 10.0:
                target_lt10px_side[spec.veylance_name] += 1
            if bw < 32.0 or bh < 32.0:
                target_lt32px_side[spec.veylance_name] += 1

            seg = ann.get("segmentation", [])
            has_seg = bool(seg) and (isinstance(seg, list) or isinstance(seg, dict))
            filtered_annotations.append(
                {
                    "id": int(ann["id"]),
                    "image_id": iid,
                    "category_id": spec.veylance_id,
                    "source_category_id": spec.coco_id,
                    "source_category_name": spec.coco_name,
                    "bbox": [round(x, 4), round(y, 4), round(bw, 4), round(bh, 4)],
                    "area": round(float(ann.get("area", bw * bh)), 4),
                    "iscrowd": is_crowd,
                    "segmentation": seg if (include_segmentation or is_crowd) else [],
                    "attributes": {
                        "is_crowd": bool(is_crowd),
                        "ignore_in_loss": bool(is_crowd and crowd_policy == "flag_ignore_region"),
                        "has_segmentation": has_seg,
                        "sub_10px_side": (bw < 10.0 or bh < 10.0),
                        "coco_small_area": (bw * bh) < 1024.0,
                    },
                }
            )

    for p in sorted(path_list):
        if not p.exists():
            raise FileNotFoundError(f"Sama-COCO path not found: {p}")
        h = hashlib.sha256()
        with p.open("rb") as fh:
            while True:
                blk = fh.read(4 * 1024 * 1024)
                if not blk:
                    break
                h.update(blk)
        source_checksums[p.name] = h.hexdigest()

        if p.suffix.lower() == ".zip":
            with zipfile.ZipFile(p, "r") as zf:
                for member in sorted(zf.namelist()):
                    if member.endswith(".json") and "__MACOSX" not in member:
                        with zf.open(member) as jf:
                            _consume_shard(json.load(jf))
        else:
            with p.open("r", encoding="utf-8") as jf:
                _consume_shard(json.load(jf))

    selected_images = {iid: img for iid, img in unique_images.items() if img}

    # Keep only images having at least 1 kept target annotation (for compact subset pool),
    # while enriching image records with full licensing and Flickr attribution metadata.
    active_img_ids = {a["image_id"] for a in filtered_annotations}
    enriched_images: list[dict[str, Any]] = []
    for iid in sorted(active_img_ids):
        img = selected_images[iid]
        lid = int(img.get("license", -1))
        lic_obj = lic_by_id.get(lid, {})
        flickr_url = str(img.get("flickr_url", "")).strip()
        enriched_images.append(
            {
                "id": iid,
                "file_name": img["file_name"],
                "width": int(img["width"]),
                "height": int(img["height"]),
                "coco_url": str(img.get("coco_url", "")).strip(),
                "flickr_url": flickr_url,
                "flickr_photo_id": parse_flickr_photo_id(flickr_url),
                "date_captured": img.get("date_captured"),
                "license": lid,
                "license_name": lic_obj.get("name", "unknown"),
                "license_url": lic_obj.get("url", ""),
                "is_commercial_unrestricted": lid in COMMERCIAL_UNRESTRICTED_LICENSE_IDS,
                "is_commercial_allow_sa": lid in COMMERCIAL_ALLOW_SA_LICENSE_IDS,
                "annotation_license": SAMA_ANNOTATION_LICENSE,
                "attribution_note": (
                    "Creator handle is not embedded in COCO JSON metadata; resolve via "
                    "`flickr_photo_id` / `flickr_url` before any image redistribution."
                ),
            }
        )

    coco_payload = {
        "info": {
            **info_block,
            "veylance_dataset": "Sama-COCO (6-class Track A projection)",
            "annotation_license": SAMA_ANNOTATION_LICENSE,
            "crowd_policy": crowd_policy,
        },
        "licenses": licenses_table,
        "categories": [
            {
                "id": s.veylance_id,
                "name": s.veylance_name,
                "supercategory": s.supercategory,
                "source_coco_id": s.coco_id,
                "source_coco_name": s.coco_name,
            }
            for s in target_specs
        ],
        "images": enriched_images,
        "annotations": filtered_annotations,
    }

    audit = {
        "source_checksums_sha256": source_checksums,
        "total_unique_images_before_filter": len(unique_images),
        "shard_duplicate_image_entries": shard_duplicate_images,
        "global_total_annotations_all_80_classes": global_annotations_total,
        "global_iscrowd_all_80_classes": global_crowd_total,
        "global_lt10px_side_all_80_classes": global_lt10_side_total,
        "global_lt32px_side_all_80_classes": global_lt32_side_total,
        "images_passing_license_filter": len(selected_images),
        "images_with_target_annotations": len(enriched_images),
        "excluded_images_by_license": dict(excluded_by_license),
        "license_counts": dict(license_counts),
        "missing_flickr_url_count": missing_flickr_url,
        "dropped_crowd_annotations": dropped_crowd,
        "dropped_unmatched_image_annotations": dropped_unmatched_image,
        "total_kept_annotations": len(filtered_annotations),
        "per_class": {
            s.veylance_name: {
                "source_coco_id": s.coco_id,
                "veylance_id": s.veylance_id,
                "total_annotations": target_total_counts[s.veylance_name],
                "noncrowd_annotations": target_noncrowd_counts[s.veylance_name],
                "iscrowd_annotations": target_crowd_counts[s.veylance_name],
                "image_count": len(target_imgs[s.veylance_name]),
                "side_lt_10px": target_lt10px_side[s.veylance_name],
                "side_lt_32px": target_lt32px_side[s.veylance_name],
            }
            for s in target_specs
        },
    }
    return coco_payload, audit


def select_balanced_sama_subset(
    coco_payload: dict[str, Any],
    max_images: int,
    exclude_image_ids: set[int] | None = None,
    seed_salt: str = "veylance_v01",
    max_class_share_frac: float = 1.0,
) -> tuple[dict[str, Any], dict[str, Any]]:
    """Selects up to `max_images` deterministically with rare-class-first stratification.

    Does NOT require all six classes to appear in every image, excludes `exclude_image_ids`
    so disjoint val + reserved_test partitions can be carved from official val2017 safely,
    and optionally caps per-class quota to `max_class_share_frac` (e.g. `0.5` for 50/50 val/test).
    """
    excluded = exclude_image_ids or set()
    images_by_id = {
        int(img["id"]): img
        for img in coco_payload["images"]
        if int(img["id"]) not in excluded
    }
    cat_id_to_name = {int(c["id"]): str(c["name"]) for c in coco_payload["categories"]}

    anns_by_img: dict[int, list[dict[str, Any]]] = defaultdict(list)
    imgs_by_cls: dict[str, set[int]] = defaultdict(set)
    for ann in coco_payload["annotations"]:
        iid = int(ann["image_id"])
        if iid not in images_by_id:
            continue
        anns_by_img[iid].append(ann)
        cname = cat_id_to_name[int(ann["category_id"])]
        imgs_by_cls[cname].add(iid)

    # Sort classes rarest-first so minority classes (Bus, Motorcycle, Backpack, Handbag) get covered first
    ordered_classes = sorted(cat_id_to_name.values(), key=lambda c: len(imgs_by_cls[c]))
    chosen_ids: list[int] = []
    chosen_set: set[int] = set()

    def _det_key(iid: int) -> str:
        return hashlib.sha1(f"{seed_salt}:{iid}".encode("utf-8")).hexdigest()

    base_quota = max(1, max_images // max(1, len(ordered_classes)))
    for cname in ordered_classes:
        pool = sorted(imgs_by_cls[cname], key=_det_key)
        cap_by_share = max(1, int(len(pool) * max_class_share_frac)) if max_class_share_frac < 1.0 else base_quota
        quota = min(base_quota, cap_by_share)
        added = 0
        for iid in pool:
            if len(chosen_ids) >= max_images or added >= quota:
                break
            if iid not in chosen_set:
                chosen_set.add(iid)
                chosen_ids.append(iid)
                added += 1

    if len(chosen_ids) < max_images:
        remaining = sorted((iid for iid in images_by_id if iid not in chosen_set), key=_det_key)
        for iid in remaining:
            if len(chosen_ids) >= max_images:
                break
            chosen_set.add(iid)
            chosen_ids.append(iid)

    sub_images = [images_by_id[iid] for iid in sorted(chosen_ids)]
    sub_annotations = [
        ann for iid in sorted(chosen_ids) for ann in anns_by_img[iid]
    ]

    cls_ann_counts: Counter[str] = Counter()
    cls_crowd_counts: Counter[str] = Counter()
    cls_img_sets: dict[str, set[int]] = defaultdict(set)
    for ann in sub_annotations:
        cname = cat_id_to_name[int(ann["category_id"])]
        cls_ann_counts[cname] += 1
        cls_img_sets[cname].add(int(ann["image_id"]))
        if int(ann.get("iscrowd", 0)):
            cls_crowd_counts[cname] += 1

    subset_coco = {
        "info": coco_payload.get("info", {}),
        "licenses": coco_payload.get("licenses", []),
        "categories": coco_payload["categories"],
        "images": sub_images,
        "annotations": sub_annotations,
    }
    manifest_bytes = json.dumps(
        [img["id"] for img in sub_images], separators=(",", ":")
    ).encode("utf-8")
    summary = {
        "selected_images": len(sub_images),
        "selected_annotations": len(sub_annotations),
        "manifest_sha256": hashlib.sha256(manifest_bytes).hexdigest(),
        "per_class": {
            cname: {
                "images": len(cls_img_sets[cname]),
                "annotations": cls_ann_counts[cname],
                "iscrowd": cls_crowd_counts[cname],
            }
            for cname in sorted(cat_id_to_name.values())
        },
    }
    return subset_coco, summary
