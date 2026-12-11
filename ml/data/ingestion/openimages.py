"""Official Open Images V7 ingestion, verification-completeness filter, licensing gate, and subset builder.

Implements Veylance Track A (General Object Detection) without assuming naive background
negatives or dropping Open Images metadata (`IsGroupOf`, `IsOccluded`, `IsTruncated`,
`IsDepiction`, `IsInside`, per-image license, author, and OriginalURL).
"""

from __future__ import annotations

from collections import Counter, defaultdict
from dataclasses import asdict, dataclass, field
import csv
import hashlib
import json
from pathlib import Path
from typing import Any, Iterable, Literal
import yaml

VerificationStatus = Literal[
    "verified_positive_boxed",
    "verified_positive_unboxed",
    "verified_negative",
    "unknown_unlabelled",
]

ALLOWED_COMMERCIAL_IMAGE_LICENSE_SUBSTRINGS = (
    "creativecommons.org/licenses/by/2.0",
    "creativecommons.org/licenses/by/4.0",
    "creativecommons.org/publicdomain/",
)

OPENIMAGES_ANNOTATION_LICENSE = "CC BY 4.0"


@dataclass(frozen=True)
class OpenImagesClassSpec:
    target_name: str
    coco_id: int
    status: Literal["core", "exploratory"]
    direct_mid: str
    child_mids: tuple[str, ...] = ()
    rationale: str = ""

    @property
    def all_mids(self) -> tuple[str, ...]:
        return (self.direct_mid, *self.child_mids)


DEFAULT_OPENIMAGES_MAPPING: tuple[OpenImagesClassSpec, ...] = (
    OpenImagesClassSpec(
        target_name="Person",
        coco_id=1,
        status="core",
        direct_mid="/m/01g317",
        child_mids=("/m/04yx4", "/m/03bt1vf", "/m/01bl7v", "/m/05r655"),  # Man, Woman, Boy, Girl
        rationale=(
            "Direct taxonomy children (Man, Woman, Boy, Girl) under Person (/m/01g317) in "
            "bbox_labels_600_hierarchy.json; empiric val audit showed 4,082 images carry child "
            "boxes without a duplicate Person box."
        ),
    ),
    OpenImagesClassSpec(
        target_name="Car",
        coco_id=2,
        status="core",
        direct_mid="/m/0k4j",
        child_mids=("/m/0h2r6", "/m/01lcw4"),  # Van, Limousine
        rationale=(
            "Direct taxonomy children (Van, Limousine) under Car (/m/0k4j); excludes Truck "
            "(/m/07r04) and Taxi (/m/0pg52, separate sibling under Land vehicle)."
        ),
    ),
    OpenImagesClassSpec(
        target_name="Bus",
        coco_id=3,
        status="core",
        direct_mid="/m/01bjv",
        child_mids=(),
        rationale="Leaf class in Open Images 600 boxable hierarchy; no child categories merged.",
    ),
    OpenImagesClassSpec(
        target_name="Motorcycle",
        coco_id=4,
        status="core",
        direct_mid="/m/04_sv",
        child_mids=(),
        rationale="Leaf class; Bicycle (/m/0199g) explicitly excluded.",
    ),
    OpenImagesClassSpec(
        target_name="Backpack",
        coco_id=5,
        status="exploratory",
        direct_mid="/m/01940j",
        child_mids=(),
        rationale=(
            "Only 24 val bbox images (32 boxes) and 74 test bbox images (94 boxes); marked "
            "exploratory and deferred from v0.1 core supervised training."
        ),
    ),
    OpenImagesClassSpec(
        target_name="Handbag",
        coco_id=6,
        status="exploratory",
        direct_mid="/m/080hkjn",
        child_mids=(),
        rationale=(
            "Only 61 val bbox images (92 boxes) and 198 test bbox images (217 boxes); marked "
            "exploratory and deferred from v0.1 core supervised training."
        ),
    ),
)


@dataclass(frozen=True)
class OpenImagesBoxRecord:
    image_id: str
    label_mid: str
    target_name: str
    xmin: float
    xmax: float
    ymin: float
    ymax: float
    source: str
    confidence: float
    is_occluded: bool
    is_truncated: bool
    is_group_of: bool
    is_depiction: bool
    is_inside: bool
    merged_source_mids: tuple[str, ...] = ()

    @property
    def width_norm(self) -> float:
        return max(0.0, self.xmax - self.xmin)

    @property
    def height_norm(self) -> float:
        return max(0.0, self.ymax - self.ymin)

    def is_valid_norm(self) -> bool:
        return (
            0.0 <= self.xmin < self.xmax <= 1.0
            and 0.0 <= self.ymin < self.ymax <= 1.0
        )


@dataclass(frozen=True)
class OpenImagesImageLicenseRecord:
    image_id: str
    subset: str
    original_url: str
    original_landing_url: str
    image_license: str
    author: str
    author_profile_url: str
    title: str
    original_md5: str
    thumbnail_300k_url: str
    rotation: float
    annotation_license: str = OPENIMAGES_ANNOTATION_LICENSE

    def has_verifiable_rights(
        self,
        allowed_license_substrings: tuple[str, ...] = ALLOWED_COMMERCIAL_IMAGE_LICENSE_SUBSTRINGS,
    ) -> tuple[bool, str | None]:
        """Verifies URL, license URL, and creator attribution presence before subset inclusion."""
        if not self.original_url.strip():
            return False, "missing_original_url"
        lic = self.image_license.strip().lower()
        if not lic:
            return False, "missing_image_license"
        if not any(sub in lic for sub in allowed_license_substrings):
            return False, f"unverified_or_restricted_license:{self.image_license}"
        if not self.author.strip() and not self.author_profile_url.strip():
            return False, "missing_creator_attribution"
        return True, None


@dataclass
class OpenImagesImageSelection:
    image_id: str
    split: str
    license_record: OpenImagesImageLicenseRecord
    class_statuses: dict[str, VerificationStatus]
    boxes: list[OpenImagesBoxRecord]
    verified_all_core_classes: bool
    verified_all_target_classes: bool
    positive_core_classes: list[str]
    unknown_core_classes: list[str]


def parse_boxable_class_descriptions(csv_path: Path) -> dict[str, str]:
    """Reads `oidv7-class-descriptions-boxable.csv` into `{MID: DisplayName}`."""
    mapping: dict[str, str] = {}
    with csv_path.open("r", encoding="utf-8") as handle:
        for row in csv.DictReader(handle):
            mapping[row["LabelName"].strip()] = row["DisplayName"].strip()
    return mapping


def parse_hierarchy_json(json_path: Path) -> dict[str, list[str]]:
    """Extracts parent MID -> direct child MIDs from `bbox_labels_600_hierarchy.json`."""
    tree = json.loads(json_path.read_text(encoding="utf-8"))
    children_map: dict[str, list[str]] = defaultdict(list)

    def _walk(node: dict[str, Any]) -> None:
        parent = node.get("LabelName")
        for sub in node.get("Subcategory", []):
            child = sub.get("LabelName")
            if parent and child:
                children_map[str(parent)].append(str(child))
            _walk(sub)

    _walk(tree)
    return dict(children_map)


def build_mid_lookup(
    specs: Iterable[OpenImagesClassSpec] = DEFAULT_OPENIMAGES_MAPPING,
) -> dict[str, OpenImagesClassSpec]:
    lookup: dict[str, OpenImagesClassSpec] = {}
    for spec in specs:
        for mid in spec.all_mids:
            lookup[mid] = spec
    return lookup


def _norm_iou(a: OpenImagesBoxRecord, b: OpenImagesBoxRecord) -> float:
    ix1 = max(a.xmin, b.xmin)
    iy1 = max(a.ymin, b.ymin)
    ix2 = min(a.xmax, b.xmax)
    iy2 = min(a.ymax, b.ymax)
    if ix2 <= ix1 or iy2 <= iy1:
        return 0.0
    inter = (ix2 - ix1) * (iy2 - iy1)
    area_a = a.width_norm * a.height_norm
    area_b = b.width_norm * b.height_norm
    denom = area_a + area_b - inter
    return inter / denom if denom > 0 else 0.0


def deduplicate_parent_child_boxes(
    boxes: list[OpenImagesBoxRecord],
    specs_by_name: dict[str, OpenImagesClassSpec],
    iou_threshold: float = 0.85,
) -> tuple[list[OpenImagesBoxRecord], int]:
    """Collapses overlapping parent+child boxes of the same target class while preserving MIDs.

    Distinct object boxes (IoU < iou_threshold) and `IsGroupOf=True` crowd boxes vs
    unrelated singletons are preserved.
    """
    deduped: list[OpenImagesBoxRecord] = []
    collapsed = 0

    by_target: dict[str, list[OpenImagesBoxRecord]] = defaultdict(list)
    for box in boxes:
        by_target[box.target_name].append(box)

    for target_name, t_boxes in by_target.items():
        spec = specs_by_name[target_name]
        # Prefer direct parent MID first if two annotations coincide
        ordered = sorted(
            t_boxes,
            key=lambda b: (0 if b.label_mid == spec.direct_mid else 1, -b.confidence),
        )
        kept: list[OpenImagesBoxRecord] = []
        merged_mids_list: list[set[str]] = []

        for cand in ordered:
            matched_idx: int | None = None
            for idx, existing in enumerate(kept):
                # Do not merge an explicit group box into a single instance box or vice versa
                if cand.is_group_of != existing.is_group_of:
                    continue
                # Only collapse parent-child or duplicate annotations (same target, high IoU)
                if _norm_iou(cand, existing) >= iou_threshold:
                    matched_idx = idx
                    break
            if matched_idx is not None:
                merged_mids_list[matched_idx].add(cand.label_mid)
                collapsed += 1
            else:
                kept.append(cand)
                merged_mids_list.append({cand.label_mid, *cand.merged_source_mids})

        for box, mids in zip(kept, merged_mids_list):
            deduped.append(
                OpenImagesBoxRecord(
                    image_id=box.image_id,
                    label_mid=box.label_mid,
                    target_name=box.target_name,
                    xmin=box.xmin,
                    xmax=box.xmax,
                    ymin=box.ymin,
                    ymax=box.ymax,
                    source=box.source,
                    confidence=box.confidence,
                    is_occluded=box.is_occluded,
                    is_truncated=box.is_truncated,
                    is_group_of=box.is_group_of,
                    is_depiction=box.is_depiction,
                    is_inside=box.is_inside,
                    merged_source_mids=tuple(sorted(mids)),
                )
            )

    return deduped, collapsed


def classify_image_completeness(
    pos_label_mids: set[str],
    neg_label_mids: set[str],
    boxed_mids: set[str],
    specs: Iterable[OpenImagesClassSpec] = DEFAULT_OPENIMAGES_MAPPING,
) -> dict[str, VerificationStatus]:
    """Determines per-target verification and box availability status for one image.

    - `verified_positive_boxed`: positively verified (or has child positive + boxes) AND boxed
    - `verified_positive_unboxed`: positively verified at image level but lacks bbox annotations
    - `verified_negative`: direct MID negatively verified (Confidence == 0) and no positive child
    - `unknown_unlabelled`: class not present in human-verified labels or ambiguous
    """
    statuses: dict[str, VerificationStatus] = {}
    for spec in specs:
        mids = set(spec.all_mids)
        has_pos_label = bool(pos_label_mids & mids)
        has_box = bool(boxed_mids & mids)
        is_neg_direct = spec.direct_mid in neg_label_mids

        if has_box:
            statuses[spec.target_name] = "verified_positive_boxed"
        elif has_pos_label:
            statuses[spec.target_name] = "verified_positive_unboxed"
        elif is_neg_direct:
            statuses[spec.target_name] = "verified_negative"
        else:
            statuses[spec.target_name] = "unknown_unlabelled"
    return statuses


def _parse_bool_flag(raw: Any) -> bool:
    return str(raw).strip() in {"1", "true", "True", "1.0"}


def load_openimages_split_records(
    split_name: str,
    human_labels_csv: Path,
    bbox_csv: Path,
    images_metadata_csv: Path,
    specs: tuple[OpenImagesClassSpec, ...] = DEFAULT_OPENIMAGES_MAPPING,
    max_images_per_split: int | None = None,
    include_exploratory_for_selection: bool = False,
    require_positive_box_in_target: bool = True,
    exclude_depiction_only: bool = False,
) -> tuple[list[OpenImagesImageSelection], dict[str, Any]]:
    """Loads an Open Images split, audits verification & licensing, and selects a bounded subset."""
    mid_lookup = build_mid_lookup(specs)
    relevant_mids = set(mid_lookup.keys())
    specs_by_name = {s.target_name: s for s in specs}
    core_names = [s.target_name for s in specs if s.status == "core"]
    all_names = [s.target_name for s in specs]

    # 1. Human image-level verification
    pos_labels_by_img: dict[str, set[str]] = defaultdict(set)
    neg_labels_by_img: dict[str, set[str]] = defaultdict(set)
    all_label_images: set[str] = set()
    with human_labels_csv.open("r", encoding="utf-8") as handle:
        for row in csv.DictReader(handle):
            img_id = row["ImageID"].strip()
            all_label_images.add(img_id)
            mid = row["LabelName"].strip()
            if mid not in relevant_mids:
                continue
            conf = float(row["Confidence"])
            if conf >= 0.5:
                pos_labels_by_img[img_id].add(mid)
            else:
                neg_labels_by_img[img_id].add(mid)

    # 2. Bounding boxes
    raw_boxes_by_img: dict[str, list[OpenImagesBoxRecord]] = defaultdict(list)
    boxed_mids_by_img: dict[str, set[str]] = defaultdict(set)
    flag_counts: Counter[str] = Counter()
    raw_box_counts: Counter[str] = Counter()

    with bbox_csv.open("r", encoding="utf-8") as handle:
        for row in csv.DictReader(handle):
            mid = row["LabelName"].strip()
            if mid not in mid_lookup:
                continue
            spec = mid_lookup[mid]
            rec = OpenImagesBoxRecord(
                image_id=row["ImageID"].strip(),
                label_mid=mid,
                target_name=spec.target_name,
                xmin=float(row["XMin"]),
                xmax=float(row["XMax"]),
                ymin=float(row["YMin"]),
                ymax=float(row["YMax"]),
                source=row.get("Source", "").strip(),
                confidence=float(row.get("Confidence", 1.0)),
                is_occluded=_parse_bool_flag(row.get("IsOccluded", "0")),
                is_truncated=_parse_bool_flag(row.get("IsTruncated", "0")),
                is_group_of=_parse_bool_flag(row.get("IsGroupOf", "0")),
                is_depiction=_parse_bool_flag(row.get("IsDepiction", "0")),
                is_inside=_parse_bool_flag(row.get("IsInside", "0")),
            )
            if not rec.is_valid_norm():
                flag_counts["invalid_bbox_dropped"] += 1
                continue
            raw_boxes_by_img[rec.image_id].append(rec)
            boxed_mids_by_img[rec.image_id].add(mid)
            raw_box_counts[spec.target_name] += 1
            if rec.is_occluded:
                flag_counts["IsOccluded"] += 1
            if rec.is_truncated:
                flag_counts["IsTruncated"] += 1
            if rec.is_group_of:
                flag_counts["IsGroupOf"] += 1
            if rec.is_depiction:
                flag_counts["IsDepiction"] += 1
            if rec.is_inside:
                flag_counts["IsInside"] += 1

    # 3. Candidate image IDs
    active_classes = all_names if include_exploratory_for_selection else core_names
    candidate_ids: set[str] = set()
    for img_id in all_label_images | set(raw_boxes_by_img.keys()):
        if require_positive_box_in_target:
            if any(b.target_name in active_classes for b in raw_boxes_by_img.get(img_id, [])):
                candidate_ids.add(img_id)
        else:
            candidate_ids.add(img_id)

    # 4. Image metadata & licensing gate
    licenses_by_img: dict[str, OpenImagesImageLicenseRecord] = {}
    excluded_license_reasons: Counter[str] = Counter()
    license_counts: Counter[str] = Counter()
    missing_metadata_ids = 0

    with images_metadata_csv.open("r", encoding="utf-8") as handle:
        for row in csv.DictReader(handle):
            img_id = row["ImageID"].strip()
            if img_id not in candidate_ids:
                continue
            rot_raw = row.get("Rotation", "").strip()
            lic_rec = OpenImagesImageLicenseRecord(
                image_id=img_id,
                subset=row.get("Subset", split_name).strip(),
                original_url=row.get("OriginalURL", "").strip(),
                original_landing_url=row.get("OriginalLandingURL", "").strip(),
                image_license=row.get("License", "").strip(),
                author=row.get("Author", "").strip(),
                author_profile_url=row.get("AuthorProfileURL", "").strip(),
                title=row.get("Title", "").strip(),
                original_md5=row.get("OriginalMD5", "").strip(),
                thumbnail_300k_url=row.get("Thumbnail300KURL", "").strip(),
                rotation=float(rot_raw) if rot_raw else 0.0,
            )
            ok, reason = lic_rec.has_verifiable_rights()
            if not ok:
                excluded_license_reasons[reason or "unverified_rights"] += 1
                continue
            licenses_by_img[img_id] = lic_rec
            license_counts[lic_rec.image_license] += 1

    # 5. Assemble completeness-annotated & deduplicated records
    all_selections: list[OpenImagesImageSelection] = []
    collapsed_total = 0
    depiction_only_excluded = 0
    completeness_summary: dict[str, Counter[str]] = {c: Counter() for c in all_names}
    verified_all_core_count = 0
    verified_all_target_count = 0

    for img_id in sorted(candidate_ids):
        lic = licenses_by_img.get(img_id)
        if lic is None:
            if img_id not in excluded_license_reasons:
                missing_metadata_ids += 1
            continue

        boxes, collapsed = deduplicate_parent_child_boxes(
            raw_boxes_by_img.get(img_id, []), specs_by_name
        )
        collapsed_total += collapsed

        if exclude_depiction_only and boxes and all(b.is_depiction for b in boxes):
            depiction_only_excluded += 1
            continue

        statuses = classify_image_completeness(
            pos_label_mids=pos_labels_by_img.get(img_id, set()),
            neg_label_mids=neg_labels_by_img.get(img_id, set()),
            boxed_mids=boxed_mids_by_img.get(img_id, set()),
            specs=specs,
        )
        for cname, st in statuses.items():
            completeness_summary[cname][st] += 1

        verified_all_core = all(statuses[c] != "unknown_unlabelled" for c in core_names)
        verified_all_target = all(statuses[c] != "unknown_unlabelled" for c in all_names)
        if verified_all_core:
            verified_all_core_count += 1
        if verified_all_target:
            verified_all_target_count += 1

        pos_core = [c for c in core_names if statuses[c] == "verified_positive_boxed"]
        unk_core = [c for c in core_names if statuses[c] == "unknown_unlabelled"]

        all_selections.append(
            OpenImagesImageSelection(
                image_id=img_id,
                split=split_name,
                license_record=lic,
                class_statuses=statuses,
                boxes=boxes,
                verified_all_core_classes=verified_all_core,
                verified_all_target_classes=verified_all_target,
                positive_core_classes=pos_core,
                unknown_core_classes=unk_core,
            )
        )

    # 6. Class-balanced stratified cap when max_images_per_split is specified
    selected = _select_balanced_subset(
        all_selections,
        target_classes=active_classes,
        max_images=max_images_per_split,
    )

    selected_class_boxes: Counter[str] = Counter()
    selected_class_imgs: dict[str, set[str]] = defaultdict(set)
    for item in selected:
        for b in item.boxes:
            selected_class_boxes[b.target_name] += 1
            selected_class_imgs[b.target_name].add(item.image_id)

    report: dict[str, Any] = {
        "split": split_name,
        "total_images_in_imagelabels": len(all_label_images),
        "candidate_images_before_license": len(candidate_ids),
        "eligible_images_after_license": len(all_selections),
        "selected_images_count": len(selected),
        "max_images_cap": max_images_per_split,
        "verified_all_core_count": verified_all_core_count,
        "verified_all_target_count": verified_all_target_count,
        "parent_child_boxes_collapsed": collapsed_total,
        "depiction_only_excluded": depiction_only_excluded,
        "excluded_license_reasons": dict(excluded_license_reasons),
        "license_counts": dict(license_counts),
        "raw_box_counts": dict(raw_box_counts),
        "flag_counts": dict(flag_counts),
        "completeness_matrix": {k: dict(v) for k, v in completeness_summary.items()},
        "selected_box_counts": dict(selected_class_boxes),
        "selected_image_counts_per_class": {k: len(v) for k, v in selected_class_imgs.items()},
    }
    return selected, report


def _select_balanced_subset(
    candidates: list[OpenImagesImageSelection],
    target_classes: list[str],
    max_images: int | None,
) -> list[OpenImagesImageSelection]:
    """Selects rare classes first (Bus, Motorcycle) before filling remainder with common classes."""
    if max_images is None or len(candidates) <= max_images:
        return candidates

    by_class: dict[str, list[OpenImagesImageSelection]] = defaultdict(list)
    for item in candidates:
        item_classes = {b.target_name for b in item.boxes if b.target_name in target_classes}
        for cname in item_classes:
            by_class[cname].append(item)

    # Sort classes rarest-first so minority classes (Bus, Motorcycle) keep maximum coverage
    sorted_classes = sorted(target_classes, key=lambda c: len(by_class[c]))
    chosen_ids: set[str] = set()
    chosen: list[OpenImagesImageSelection] = []

    quota = max(1, max_images // max(1, len(sorted_classes)))
    for cname in sorted_classes:
        # Prioritize images where core completeness is highest, then deterministic image_id
        pool = sorted(
            by_class[cname],
            key=lambda x: (
                0 if x.verified_all_core_classes else 1,
                len(x.unknown_core_classes),
                hashlib.sha1(x.image_id.encode("utf-8")).hexdigest(),
            ),
        )
        added = 0
        for item in pool:
            if len(chosen) >= max_images:
                break
            if added >= quota:
                break
            if item.image_id not in chosen_ids:
                chosen_ids.add(item.image_id)
                chosen.append(item)
                added += 1

    if len(chosen) < max_images:
        remaining = sorted(
            [c for c in candidates if c.image_id not in chosen_ids],
            key=lambda x: (
                0 if x.verified_all_core_classes else 1,
                len(x.unknown_core_classes),
                hashlib.sha1(x.image_id.encode("utf-8")).hexdigest(),
            ),
        )
        for item in remaining:
            if len(chosen) >= max_images:
                break
            chosen_ids.add(item.image_id)
            chosen.append(item)

    return chosen


def export_openimages_subset_coco(
    selections: list[OpenImagesImageSelection],
    specs: tuple[OpenImagesClassSpec, ...] = DEFAULT_OPENIMAGES_MAPPING,
    include_exploratory_boxes: bool = False,
) -> dict[str, Any]:
    """Exports Open Images subset selections into COCO-compatible JSON with full provenance."""
    allowed_targets = {
        s.target_name for s in specs if include_exploratory_boxes or s.status == "core"
    }
    categories = [
        {"id": s.coco_id, "name": s.target_name, "supercategory": s.status}
        for s in specs
        if include_exploratory_boxes or s.status == "core"
    ]
    cat_id_by_name = {s.target_name: s.coco_id for s in specs}

    images_json: list[dict[str, Any]] = []
    annotations_json: list[dict[str, Any]] = []
    ann_id = 1

    for idx, sel in enumerate(selections, start=1):
        lic = sel.license_record
        images_json.append(
            {
                "id": idx,
                "openimages_id": sel.image_id,
                "file_name": f"{sel.image_id}.jpg",
                "split": sel.split,
                # Width/height populated to 1.0 normalized unit unless image pixels are read locally
                "width": 1.0,
                "height": 1.0,
                "normalized_coordinates": True,
                "license": lic.image_license,
                "annotation_license": lic.annotation_license,
                "author": lic.author,
                "original_url": lic.original_url,
                "original_landing_url": lic.original_landing_url,
                "verified_all_core_classes": sel.verified_all_core_classes,
                "class_verification_status": sel.class_statuses,
            }
        )
        for box in sel.boxes:
            if box.target_name not in allowed_targets:
                continue
            w = box.width_norm
            h = box.height_norm
            annotations_json.append(
                {
                    "id": ann_id,
                    "image_id": idx,
                    "openimages_id": sel.image_id,
                    "category_id": cat_id_by_name[box.target_name],
                    "bbox": [round(box.xmin, 6), round(box.ymin, 6), round(w, 6), round(h, 6)],
                    "area": round(w * h, 6),
                    "iscrowd": 1 if box.is_group_of else 0,
                    "attributes": {
                        "label_mid": box.label_mid,
                        "merged_source_mids": list(box.merged_source_mids),
                        "is_occluded": box.is_occluded,
                        "is_truncated": box.is_truncated,
                        "is_group_of": box.is_group_of,
                        "is_depiction": box.is_depiction,
                        "is_inside": box.is_inside,
                        "source": box.source,
                        "confidence": box.confidence,
                    },
                }
            )
            ann_id += 1

    return {
        "info": {
            "description": "Veylance Track A Open Images V7 subset (normalized box coordinates)",
            "annotation_license": OPENIMAGES_ANNOTATION_LICENSE,
        },
        "categories": categories,
        "images": images_json,
        "annotations": annotations_json,
    }


def write_openimages_yaml_configs(
    output_dir: Path,
    specs: tuple[OpenImagesClassSpec, ...] = DEFAULT_OPENIMAGES_MAPPING,
) -> tuple[Path, Path]:
    """Writes openimages_class_mapping.yaml under output_dir."""
    output_dir.mkdir(parents=True, exist_ok=True)
    mapping_path = output_dir / "openimages_class_mapping.yaml"
    mapping_payload = {
        "schema_version": "0.1.0",
        "dataset": "Open Images V7",
        "boxable_metadata_url": "https://storage.googleapis.com/openimages/v7/oidv7-class-descriptions-boxable.csv",
        "hierarchy_url": "https://storage.googleapis.com/openimages/2018_04/bbox_labels_600_hierarchy.json",
        "parent_child_iou_dedup_threshold": 0.85,
        "classes": [asdict(s) for s in specs],
    }
    mapping_path.write_text(yaml.safe_dump(mapping_payload, sort_keys=False), encoding="utf-8")
    return mapping_path, mapping_path
