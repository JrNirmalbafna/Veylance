"""Converter from parsed MEVA KPF annotations to standard COCO object-detection JSON.

Explicitly maps only classes present in MEVA ground truth:
  1: Person
  2: Vehicle
  3: Bag

Fine-grained subclasses (Car, Bus, Motorcycle, Backpack, Handbag) are intentionally
NOT invented from MEVA labels.
"""

from collections import Counter
from dataclasses import dataclass, field
import json
from pathlib import Path
from typing import Any

from ml.data.ingestion.meva_parser import MevaObjectDetection, MevaParseResult, parse_meva_annotations

COCO_CATEGORIES: list[dict[str, Any]] = [
    {"id": 1, "name": "Person", "supercategory": "human"},
    {"id": 2, "name": "Vehicle", "supercategory": "vehicle"},
    {"id": 3, "name": "Bag", "supercategory": "object"},
]

MEVA_TO_COCO_CATEGORY_ID: dict[str, int] = {
    "person": 1,
    "vehicle": 2,
    "bag": 3,
}


@dataclass(frozen=True)
class ClipFrameSource:
    video_id: str
    camera_id: str
    session_id: str
    width: int
    height: int
    parse_result: MevaParseResult
    frame_filename_template: str = "{video_id}_frame_{frame_id:06d}.jpg"
    lighting: str = "unknown"


@dataclass
class ConversionStats:
    total_detections_seen: int = 0
    annotations_written: int = 0
    skipped_missing_label: int = 0
    skipped_unmapped_label: int = 0
    skipped_invalid_geometry: int = 0
    skipped_duplicate_boxes: int = 0
    clipped_out_of_frame: int = 0
    unmapped_label_counts: dict[str, int] = field(default_factory=dict)
    category_counts: dict[str, int] = field(default_factory=dict)


def map_meva_label_to_category_id(raw_label: str | None) -> int | None:
    if raw_label is None:
        return None
    normalized = raw_label.strip().lower()
    return MEVA_TO_COCO_CATEGORY_ID.get(normalized)


def _clip_or_validate_bbox(
    det: MevaObjectDetection,
    img_width: int,
    img_height: int,
    clip_to_frame: bool,
) -> tuple[float, float, float, float, bool] | None:
    """Converts `[xmin, ymin, xmax, ymax]` to COCO `[x, y, w, h]`; returns None if invalid."""
    if not det.bbox.is_valid_geometry():
        return None

    xmin, ymin, xmax, ymax = (
        det.bbox.xmin,
        det.bbox.ymin,
        det.bbox.xmax,
        det.bbox.ymax,
    )
    clipped = False

    if clip_to_frame:
        clamped_xmin = max(0.0, min(float(img_width), xmin))
        clamped_ymin = max(0.0, min(float(img_height), ymin))
        clamped_xmax = max(0.0, min(float(img_width), xmax))
        clamped_ymax = max(0.0, min(float(img_height), ymax))
        if (
            clamped_xmin != xmin
            or clamped_ymin != ymin
            or clamped_xmax != xmax
            or clamped_ymax != ymax
        ):
            clipped = True
        xmin, ymin, xmax, ymax = clamped_xmin, clamped_ymin, clamped_xmax, clamped_ymax
        if xmax <= xmin or ymax <= ymin:
            return None
    else:
        if xmax > img_width or ymax > img_height:
            return None

    w = round(xmax - xmin, 2)
    h = round(ymax - ymin, 2)
    if w <= 0.0 or h <= 0.0:
        return None

    return round(xmin, 2), round(ymin, 2), w, h, clipped


def convert_clips_to_coco(
    clips: list[ClipFrameSource],
    clip_to_frame: bool = False,
    include_empty_frames: bool = False,
    deduplicate_boxes: bool = False,
    allowed_category_ids: set[int] | None = None,
    dataset_description: str = "Veylance Vision v0.1 MEVA Pilot Dataset",
) -> tuple[dict[str, Any], ConversionStats]:
    """Converts one or more parsed MEVA clip streams into a single COCO JSON dictionary."""
    images: list[dict[str, Any]] = []
    annotations: list[dict[str, Any]] = []
    stats = ConversionStats()
    unmapped_counter: Counter[str] = Counter()
    category_counter: Counter[str] = Counter()
    active_categories = (
        [c for c in COCO_CATEGORIES if c["id"] in allowed_category_ids]
        if allowed_category_ids is not None
        else COCO_CATEGORIES
    )
    id_to_name = {c["id"]: c["name"] for c in active_categories}

    next_image_id = 1
    next_ann_id = 1

    for clip in clips:
        detections_by_frame: dict[int, list[MevaObjectDetection]] = {}
        for det in clip.parse_result.detections:
            detections_by_frame.setdefault(det.frame_id, []).append(det)

        for frame_id in sorted(detections_by_frame.keys()):
            frame_dets = detections_by_frame[frame_id]
            frame_anns: list[dict[str, Any]] = []
            seen_frame_anns: dict[tuple[int, float, float, float, float], dict[str, Any]] = {}

            for det in frame_dets:
                stats.total_detections_seen += 1
                if det.label is None:
                    stats.skipped_missing_label += 1
                    continue

                cat_id = map_meva_label_to_category_id(det.label)
                if cat_id is None or (allowed_category_ids is not None and cat_id not in allowed_category_ids):
                    stats.skipped_unmapped_label += 1
                    unmapped_counter[det.label] += 1
                    continue

                box_res = _clip_or_validate_bbox(
                    det, clip.width, clip.height, clip_to_frame=clip_to_frame
                )
                if box_res is None:
                    stats.skipped_invalid_geometry += 1
                    continue

                x, y, w, h, was_clipped = box_res
                if deduplicate_boxes:
                    sig = (cat_id, x, y, w, h)
                    existing = seen_frame_anns.get(sig)
                    if existing is not None:
                        stats.skipped_duplicate_boxes += 1
                        attrs = existing["attributes"]
                        if det.track_id not in attrs["merged_track_ids"]:
                            attrs["merged_track_ids"].append(det.track_id)
                        if det.object_id not in attrs["merged_object_ids"]:
                            attrs["merged_object_ids"].append(det.object_id)
                        continue

                if was_clipped:
                    stats.clipped_out_of_frame += 1

                ann_record = {
                    "id": next_ann_id,
                    "image_id": next_image_id,
                    "category_id": cat_id,
                    "bbox": [x, y, w, h],
                    "area": round(w * h, 2),
                    "iscrowd": 0,
                    "attributes": {
                        "meva_object_id": det.object_id,
                        "meva_track_id": det.track_id,
                        "merged_object_ids": [det.object_id],
                        "merged_track_ids": [det.track_id],
                        "meva_raw_label": det.label,
                        "confidence": det.confidence,
                        "source": det.source,
                        "timestamp_sec": det.timestamp_sec,
                    },
                }
                if deduplicate_boxes:
                    seen_frame_anns[(cat_id, x, y, w, h)] = ann_record
                frame_anns.append(ann_record)
                next_ann_id += 1
                stats.annotations_written += 1
                category_counter[id_to_name[cat_id]] += 1

            if frame_anns or include_empty_frames:
                file_name = clip.frame_filename_template.format(
                    video_id=clip.video_id,
                    camera_id=clip.camera_id,
                    frame_id=frame_id,
                )
                images.append(
                    {
                        "id": next_image_id,
                        "file_name": file_name,
                        "width": clip.width,
                        "height": clip.height,
                        "video_id": clip.video_id,
                        "camera_id": clip.camera_id,
                        "session_id": clip.session_id,
                        "frame_id": frame_id,
                        "lighting": clip.lighting,
                    }
                )
                annotations.extend(frame_anns)
                next_image_id += 1

    stats.unmapped_label_counts = dict(unmapped_counter)
    stats.category_counts = dict(category_counter)

    coco_dict = {
        "info": {
            "description": dataset_description,
            "version": "0.1.0",
            "license": "CC BY 4.0 (MEVA)",
        },
        "licenses": [
            {"id": 1, "name": "CC BY 4.0", "url": "https://creativecommons.org/licenses/by/4.0/"}
        ],
        "categories": active_categories,
        "images": images,
        "annotations": annotations,
    }
    return coco_dict, stats


def export_separate_representations(
    clips: list[ClipFrameSource],
    output_dir: Path,
    clip_to_frame: bool = True,
    detector_category_ids: set[int] | None = None,
) -> dict[str, Any]:
    """Writes separate raw-tracking and deduplicated-detection COCO files without altering KPF sources."""
    output_dir.mkdir(parents=True, exist_ok=True)
    raw_coco, raw_stats = convert_clips_to_coco(
        clips,
        clip_to_frame=clip_to_frame,
        deduplicate_boxes=False,
        dataset_description="Veylance MEVA Raw Tracking Representation (All Tracks Preserved)",
    )
    det_coco, det_stats = convert_clips_to_coco(
        clips,
        clip_to_frame=clip_to_frame,
        deduplicate_boxes=True,
        allowed_category_ids=detector_category_ids,
        dataset_description="Veylance MEVA Deduplicated Detection Representation (Track IDs Preserved)",
    )
    raw_path = output_dir / "raw_tracking_coco.json"
    det_path = output_dir / "detection_dedup_coco.json"
    raw_path.write_text(json.dumps(raw_coco, indent=2), encoding="utf-8")
    det_path.write_text(json.dumps(det_coco, indent=2), encoding="utf-8")
    return {
        "raw_path": raw_path,
        "raw_stats": raw_stats,
        "det_path": det_path,
        "det_stats": det_stats,
    }


def convert_meva_files_to_coco_json(
    geom_path: Path,
    output_json_path: Path,
    video_id: str,
    camera_id: str,
    session_id: str,
    width: int,
    height: int,
    types_path: Path | None = None,
    clip_to_frame: bool = False,
) -> ConversionStats:
    """Convenience file-to-file converter wrapping `parse_meva_annotations` and `convert_clips_to_coco`."""
    parsed = parse_meva_annotations(geom_path=geom_path, types_path=types_path)
    clip = ClipFrameSource(
        video_id=video_id,
        camera_id=camera_id,
        session_id=session_id,
        width=width,
        height=height,
        parse_result=parsed,
    )
    coco_dict, stats = convert_clips_to_coco([clip], clip_to_frame=clip_to_frame)
    output_json_path.parent.mkdir(parents=True, exist_ok=True)
    with output_json_path.open("w", encoding="utf-8") as handle:
        json.dump(coco_dict, handle, indent=2)
    return stats
