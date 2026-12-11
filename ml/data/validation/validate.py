"""Annotation, schema, and split-integrity validation checks for CCTV datasets."""

from collections import Counter
from dataclasses import dataclass
import math
from pathlib import Path
from statistics import median
from typing import Any


@dataclass(frozen=True)
class BoundingBoxAnnotation:
    class_id: int
    x_center: float
    y_center: float
    width: float
    height: float


def validate_normalized_bbox(ann: BoundingBoxAnnotation, num_classes: int) -> list[str]:
    """Checks class index bounds and normalized YOLO coordinates in [0, 1]."""
    errors: list[str] = []
    if ann.class_id < 0 or ann.class_id >= num_classes:
        errors.append(f"Invalid class_id {ann.class_id} for num_classes={num_classes}")
    for field_name, val in (
        ("x_center", ann.x_center),
        ("y_center", ann.y_center),
        ("width", ann.width),
        ("height", ann.height),
    ):
        if not (0.0 <= val <= 1.0):
            errors.append(f"{field_name}={val} outside normalized [0.0, 1.0] bounds")
    return errors


def check_session_leakage(
    train_sessions: set[str], val_sessions: set[str], test_sessions: set[str]
) -> list[str]:
    """Ensures clips from the same camera recording session do not span splits."""
    overlaps: list[str] = []
    if train_sessions & val_sessions:
        overlaps.append(f"train/val overlap: {sorted(train_sessions & val_sessions)}")
    if train_sessions & test_sessions:
        overlaps.append(f"train/test overlap: {sorted(train_sessions & test_sessions)}")
    if val_sessions & test_sessions:
        overlaps.append(f"val/test overlap: {sorted(val_sessions & test_sessions)}")
    return overlaps


def validate_coco_dataset(
    coco_dict: dict[str, Any],
    images_dir: Path | None = None,
    check_image_files: bool = False,
) -> dict[str, Any]:
    """Validates a COCO object-detection dictionary and computes quality statistics."""
    categories = coco_dict.get("categories", [])
    images = coco_dict.get("images", [])
    annotations = coco_dict.get("annotations", [])

    category_map: dict[int, str] = {}
    for cat in categories:
        if "id" in cat and "name" in cat:
            category_map[int(cat["id"])] = str(cat["name"])

    missing_image_files: list[str] = []
    duplicate_image_ids: list[int] = []
    duplicate_frame_keys: list[str] = []
    seen_image_ids: set[int] = set()
    seen_frame_keys: set[tuple[str, int]] = set()
    image_lookup: dict[int, dict[str, Any]] = {}
    anns_per_image: Counter[int] = Counter()

    for img in images:
        img_id = img.get("id")
        if img_id is None:
            continue
        img_id_int = int(img_id)
        if img_id_int in seen_image_ids:
            duplicate_image_ids.append(img_id_int)
        seen_image_ids.add(img_id_int)
        image_lookup[img_id_int] = img

        if "video_id" in img and "frame_id" in img:
            fkey = (str(img["video_id"]), int(img["frame_id"]))
            if fkey in seen_frame_keys:
                duplicate_frame_keys.append(f"{fkey[0]}#{fkey[1]}")
            seen_frame_keys.add(fkey)

        if check_image_files and images_dir is not None:
            file_name = img.get("file_name")
            if not file_name or not (images_dir / str(file_name)).is_file():
                missing_image_files.append(str(file_name))

    invalid_bboxes: list[dict[str, Any]] = []
    out_of_frame_bboxes: list[dict[str, Any]] = []
    missing_labels: list[Any] = []
    duplicate_annotation_ids: list[int] = []
    duplicate_annotations: list[dict[str, Any]] = []

    seen_ann_ids: set[int] = set()
    seen_ann_signatures: set[tuple[int, int, float, float, float, float]] = set()
    class_counts: Counter[str] = Counter({name: 0 for name in category_map.values()})

    widths: list[float] = []
    heights: list[float] = []
    areas: list[float] = []
    small_object_count = 0

    for ann in annotations:
        ann_id = ann.get("id")
        if ann_id is not None:
            ann_id_int = int(ann_id)
            if ann_id_int in seen_ann_ids:
                duplicate_annotation_ids.append(ann_id_int)
            seen_ann_ids.add(ann_id_int)

        img_id = ann.get("image_id")
        cat_id = ann.get("category_id")
        if cat_id is None or int(cat_id) not in category_map:
            missing_labels.append({"annotation_id": ann_id, "category_id": cat_id})
        else:
            class_counts[category_map[int(cat_id)]] += 1

        bbox = ann.get("bbox")
        if not isinstance(bbox, (list, tuple)) or len(bbox) != 4:
            invalid_bboxes.append({"annotation_id": ann_id, "reason": "bbox must have 4 elements"})
            continue

        try:
            x, y, w, h = (float(v) for v in bbox)
        except (TypeError, ValueError):
            invalid_bboxes.append({"annotation_id": ann_id, "reason": "non-numeric bbox coordinates"})
            continue

        if any(not math.isfinite(v) for v in (x, y, w, h)) or w <= 0.0 or h <= 0.0:
            invalid_bboxes.append({"annotation_id": ann_id, "bbox": bbox, "reason": "non-positive or non-finite dimensions"})
            continue

        img_meta = image_lookup.get(int(img_id)) if img_id is not None else None
        if img_meta is not None:
            img_w = float(img_meta.get("width", 0))
            img_h = float(img_meta.get("height", 0))
            if x < 0.0 or y < 0.0 or (img_w > 0 and x + w > img_w) or (img_h > 0 and y + h > img_h):
                out_of_frame_bboxes.append(
                    {"annotation_id": ann_id, "image_id": img_id, "bbox": [x, y, w, h], "image_size": [img_w, img_h]}
                )

        if img_id is not None and cat_id is not None:
            anns_per_image[int(img_id)] += 1
            sig = (int(img_id), int(cat_id), round(x, 2), round(y, 2), round(w, 2), round(h, 2))
            if sig in seen_ann_signatures:
                duplicate_annotations.append({"annotation_id": ann_id, "image_id": img_id})
            seen_ann_signatures.add(sig)

        widths.append(w)
        heights.append(h)
        area = w * h
        areas.append(area)
        if w < 32.0 and h < 32.0:
            small_object_count += 1

    empty_annotation_images = [
        img.get("id") for img in images if img.get("id") is not None and anns_per_image[int(img["id"])] == 0
    ]

    non_zero_counts = [c for c in class_counts.values() if c > 0]
    imbalance_ratio = (
        round(max(non_zero_counts) / min(non_zero_counts), 2)
        if len(non_zero_counts) >= 2
        else None
    )

    bbox_stats = (
        {
            "count": len(areas),
            "min_width": round(min(widths), 2),
            "median_width": round(median(widths), 2),
            "max_width": round(max(widths), 2),
            "min_height": round(min(heights), 2),
            "median_height": round(median(heights), 2),
            "max_height": round(max(heights), 2),
            "min_area": round(min(areas), 2),
            "median_area": round(median(areas), 2),
            "max_area": round(max(areas), 2),
            "small_objects_lt_32x32": small_object_count,
        }
        if areas
        else {"count": 0}
    )

    is_valid = not (
        missing_image_files
        or invalid_bboxes
        or out_of_frame_bboxes
        or missing_labels
        or duplicate_image_ids
        or duplicate_frame_keys
        or duplicate_annotation_ids
        or duplicate_annotations
    )

    return {
        "is_valid": is_valid,
        "summary": {
            "num_images": len(images),
            "num_annotations": len(annotations),
            "num_categories": len(category_map),
        },
        "errors": {
            "missing_image_files": missing_image_files,
            "invalid_bboxes": invalid_bboxes,
            "out_of_frame_bboxes": out_of_frame_bboxes,
            "missing_labels": missing_labels,
            "duplicate_image_ids": duplicate_image_ids,
            "duplicate_frame_keys": duplicate_frame_keys,
            "duplicate_annotation_ids": duplicate_annotation_ids,
            "duplicate_annotations": duplicate_annotations,
        },
        "warnings": {
            "empty_annotation_image_ids": empty_annotation_images,
            "class_imbalance_ratio": imbalance_ratio,
        },
        "class_distribution": dict(class_counts),
        "bbox_dimensions": bbox_stats,
    }


def generate_validation_report(
    splits: dict[str, dict[str, Any]],
    protocol: str = "session_disjoint",
    images_dir: Path | None = None,
    check_image_files: bool = False,
) -> dict[str, Any]:
    """Validates train/val/test COCO splits and checks cross-split session/camera leakage."""
    split_reports: dict[str, Any] = {}
    session_sets: dict[str, set[str]] = {"train": set(), "val": set(), "test": set()}
    video_sets: dict[str, set[str]] = {"train": set(), "val": set(), "test": set()}
    camera_sets: dict[str, set[str]] = {"train": set(), "val": set(), "test": set()}

    for split_name, coco_dict in splits.items():
        split_reports[split_name] = validate_coco_dataset(
            coco_dict, images_dir=images_dir, check_image_files=check_image_files
        )
        for img in coco_dict.get("images", []):
            if img.get("session_id"):
                session_sets.setdefault(split_name, set()).add(str(img["session_id"]))
            if img.get("video_id"):
                video_sets.setdefault(split_name, set()).add(str(img["video_id"]))
            if img.get("camera_id"):
                camera_sets.setdefault(split_name, set()).add(str(img["camera_id"]))

    session_leakage = check_session_leakage(
        session_sets.get("train", set()),
        session_sets.get("val", set()),
        session_sets.get("test", set()),
    )
    video_leakage = check_session_leakage(
        video_sets.get("train", set()),
        video_sets.get("val", set()),
        video_sets.get("test", set()),
    )
    camera_leakage = (
        check_session_leakage(
            camera_sets.get("train", set()),
            camera_sets.get("val", set()),
            camera_sets.get("test", set()),
        )
        if protocol == "camera_held_out"
        else []
    )

    all_splits_valid = all(r["is_valid"] for r in split_reports.values())
    no_leakage = not (session_leakage or video_leakage or camera_leakage)

    return {
        "protocol": protocol,
        "overall_valid": all_splits_valid and no_leakage,
        "leakage": {
            "session_overlap": session_leakage,
            "video_overlap": video_leakage,
            "camera_overlap": camera_leakage,
        },
        "splits": split_reports,
    }


def format_validation_report_markdown(report: dict[str, Any]) -> str:
    """Renders a concise Markdown summary of a dataset validation report."""
    lines = [
        f"# Veylance Dataset Validation Report ({report['protocol']})",
        f"- **Overall Valid**: `{report['overall_valid']}`",
        f"- **Session Leakage**: `{report['leakage']['session_overlap']}`",
        f"- **Video Leakage**: `{report['leakage']['video_overlap']}`",
        f"- **Camera Leakage**: `{report['leakage']['camera_overlap']}`",
        "",
    ]
    for name, srep in report.get("splits", {}).items():
        summary = srep["summary"]
        lines.append(f"## Split: `{name}`")
        lines.append(
            f"- Images: `{summary['num_images']}`, Annotations: `{summary['num_annotations']}`, Valid: `{srep['is_valid']}`"
        )
        lines.append(f"- Class distribution: `{srep['class_distribution']}`")
        lines.append(f"- Imbalance ratio: `{srep['warnings']['class_imbalance_ratio']}`")
        lines.append("")
    return "\n".join(lines)
