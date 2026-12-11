import json
from pathlib import Path

from ml.data.ingestion.ingest import (
    PilotClipSpec,
    load_pilot_manifest,
    partition_pilot_clips,
)
from ml.data.ingestion.meva_parser import parse_kpf_packets, parse_meva_annotations
from ml.data.preprocessing.kpf_to_coco import (
    ClipFrameSource,
    convert_clips_to_coco,
    convert_meva_files_to_coco_json,
)
from ml.data.validation.validate import (
    generate_validation_report,
    validate_coco_dataset,
)

FIXTURES_DIR = Path(__file__).parent / "fixtures"
REPO_ROOT = Path(__file__).resolve().parents[2]


def test_parse_valid_meva_kpf_and_multiple_objects_per_frame():
    res = parse_meva_annotations(
        FIXTURES_DIR / "sample_valid.geom.yml",
        FIXTURES_DIR / "sample_valid.types.yml",
    )
    assert res.total_geom_packets == 5
    assert res.total_type_packets == 3
    assert res.unmatched_track_ids == []
    assert len(res.detections) == 5

    frame_120 = [d for d in res.detections if d.frame_id == 120]
    assert len(frame_120) == 3
    labels = {d.label for d in frame_120}
    assert labels == {"person", "vehicle", "bag"}


def test_parse_handles_missing_types_and_malformed_packets():
    res = parse_meva_annotations(
        FIXTURES_DIR / "sample_edge_cases.geom.yml",
        FIXTURES_DIR / "sample_edge_cases.types.yml",
    )
    assert "202" in res.unmatched_track_ids
    issue_codes = {i.code for i in res.issues}
    assert "missing_type_for_track" in issue_codes
    assert "malformed_bbox" in issue_codes

    missing_type_dets = [d for d in res.detections if d.track_id == "202"]
    assert len(missing_type_dets) == 1
    assert missing_type_dets[0].label is None


def test_coco_conversion_bbox_math_class_mapping_and_invalid_geometry(tmp_path: Path):
    out_json = tmp_path / "valid_coco.json"
    stats = convert_meva_files_to_coco_json(
        geom_path=FIXTURES_DIR / "sample_valid.geom.yml",
        types_path=FIXTURES_DIR / "sample_valid.types.yml",
        output_json_path=out_json,
        video_id="clip_g326",
        camera_id="G326",
        session_id="sess_01",
        width=1920,
        height=1080,
    )
    assert stats.annotations_written == 5
    assert stats.category_counts == {"Person": 2, "Vehicle": 2, "Bag": 1}

    coco = json.loads(out_json.read_text(encoding="utf-8"))
    assert [c["name"] for c in coco["categories"]] == ["Person", "Vehicle", "Bag"]
    assert len(coco["images"]) == 2

    # Check exact [xmin, ymin, xmax, ymax] -> [x, y, w, h] conversion for id0=1 (120 200 220 520)
    first_ann = coco["annotations"][0]
    assert first_ann["bbox"] == [120.0, 200.0, 100.0, 320.0]
    assert first_ann["area"] == 32000.0
    assert first_ann["attributes"]["meva_track_id"] == "101"

    # Edge cases: missing label (202), inverted box (203), out-of-frame (1850..1980), unmapped (bicycle)
    edge_parsed = parse_meva_annotations(
        FIXTURES_DIR / "sample_edge_cases.geom.yml",
        FIXTURES_DIR / "sample_edge_cases.types.yml",
    )
    edge_clip = ClipFrameSource("clip_edge", "G420", "sess_edge", 1920, 1080, edge_parsed)
    edge_coco, edge_stats = convert_clips_to_coco([edge_clip], clip_to_frame=False)

    assert edge_stats.annotations_written == 1
    assert edge_stats.skipped_missing_label == 1
    assert edge_stats.skipped_unmapped_label == 1
    assert edge_stats.unmapped_label_counts == {"bicycle": 1}
    assert edge_stats.skipped_invalid_geometry == 2  # inverted 203 + out-of-frame frame 15

    report = validate_coco_dataset(edge_coco)
    assert report["is_valid"] is True

    # Test deduplication of identical boxes across distinct track IDs
    dup_packets = [
        {"types": {"id1": 1, "cset3": {"person": 1.0}}},
        {"types": {"id1": 2, "cset3": {"person": 1.0}}},
        {"geom": {"id0": 1, "id1": 1, "ts0": 5, "g0": "100 100 200 300"}},
        {"geom": {"id0": 2, "id1": 2, "ts0": 5, "g0": "100 100 200 300"}},
    ]
    dup_parsed = parse_kpf_packets(dup_packets)
    dup_clip = ClipFrameSource("dup_vid", "G331", "sess_dup", 1920, 1080, dup_parsed)
    _, raw_stats = convert_clips_to_coco([dup_clip], deduplicate_boxes=False)
    dedup_coco, dedup_stats = convert_clips_to_coco([dup_clip], deduplicate_boxes=True)
    assert raw_stats.annotations_written == 2
    assert dedup_stats.annotations_written == 1
    assert dedup_stats.skipped_duplicate_boxes == 1
    assert validate_coco_dataset(dedup_coco)["is_valid"] is True
    # Deduplication must preserve all merged track and object identifiers
    attrs = dedup_coco["annotations"][0]["attributes"]
    assert attrs["merged_track_ids"] == ["1", "2"]
    assert attrs["merged_object_ids"] == ["1", "2"]

    # Test allowed_category_ids exclusion (e.g., excluding Bag=3 for v0.1 detector export)
    no_bag_coco, no_bag_stats = convert_clips_to_coco(
        [ClipFrameSource("nb", "G331", "s1", 1920, 1080, parse_meva_annotations(FIXTURES_DIR / "sample_valid.geom.yml", FIXTURES_DIR / "sample_valid.types.yml"))],
        deduplicate_boxes=True,
        allowed_category_ids={1, 2},
    )
    assert [c["name"] for c in no_bag_coco["categories"]] == ["Person", "Vehicle"]
    assert no_bag_stats.category_counts == {"Person": 2, "Vehicle": 2}


def test_validation_detects_missing_images_duplicates_and_bad_boxes(tmp_path: Path):
    coco_bad = {
        "categories": [{"id": 1, "name": "Person"}],
        "images": [
            {"id": 1, "file_name": "missing.jpg", "width": 640, "height": 480, "video_id": "v1", "frame_id": 10},
            {"id": 2, "file_name": "empty.jpg", "width": 640, "height": 480, "video_id": "v1", "frame_id": 10},
        ],
        "annotations": [
            {"id": 1, "image_id": 1, "category_id": 1, "bbox": [10, 10, 50, 50]},
            {"id": 2, "image_id": 1, "category_id": 1, "bbox": [10, 10, 50, 50]},  # duplicate
            {"id": 3, "image_id": 1, "category_id": 99, "bbox": [600, 10, 100, 50]},  # missing label + OOB
            {"id": 4, "image_id": 1, "category_id": 1, "bbox": [20, 20, 0, 10]},  # zero width
        ],
    }
    report = validate_coco_dataset(coco_bad, images_dir=tmp_path, check_image_files=True)
    assert report["is_valid"] is False
    assert "missing.jpg" in report["errors"]["missing_image_files"]
    assert "v1#10" in report["errors"]["duplicate_frame_keys"]
    assert len(report["errors"]["duplicate_annotations"]) == 1
    assert len(report["errors"]["missing_labels"]) == 1
    assert len(report["errors"]["out_of_frame_bboxes"]) == 1
    assert len(report["errors"]["invalid_bboxes"]) == 1
    assert 2 in report["warnings"]["empty_annotation_image_ids"]


def test_pilot_manifest_protocols_prevent_session_and_camera_leakage():
    manifest_clips = load_pilot_manifest(REPO_ROOT / "ml" / "configs" / "pilot_manifest.yaml")
    assert 3 <= len(manifest_clips) <= 5

    # Include a corrupted clip to ensure it is filtered out safely
    corrupted = PilotClipSpec(
        clip_id="bad_clip",
        video_id="corrupt_vid",
        camera_id="G999",
        session_id="sess_bad",
        lighting="night",
        width=1920,
        height=1080,
        fps=30.0,
        duration_sec=10.0,
        geom_relpath="bad.geom.yml",
        types_relpath=None,
        video_relpath="bad.avi",
        corrupted=True,
    )
    all_clips = [*manifest_clips, corrupted]

    # Protocol A: session-disjoint
    splits_a = partition_pilot_clips(all_clips, protocol="session_disjoint")
    assert all(c.clip_id != "bad_clip" for s in splits_a.values() for c in s)

    # Protocol B: camera-held-out
    splits_b = partition_pilot_clips(all_clips, protocol="camera_held_out")
    train_cams = {c.camera_id for c in splits_b["train"]}
    val_cams = {c.camera_id for c in splits_b["val"]}
    test_cams = {c.camera_id for c in splits_b["test"]}
    assert train_cams.isdisjoint(val_cams)
    assert train_cams.isdisjoint(test_cams)
    assert val_cams.isdisjoint(test_cams)

    # Convert split clips to COCO and verify zero leakage via generate_validation_report
    parsed = parse_meva_annotations(
        FIXTURES_DIR / "sample_valid.geom.yml",
        FIXTURES_DIR / "sample_valid.types.yml",
    )
    coco_splits = {}
    for split_name, clip_list in splits_b.items():
        sources = [
            ClipFrameSource(c.video_id, c.camera_id, c.session_id, c.width, c.height, parsed)
            for c in clip_list
        ]
        coco_splits[split_name], _ = convert_clips_to_coco(sources)

    full_report = generate_validation_report(coco_splits, protocol="camera_held_out")
    assert full_report["overall_valid"] is True
    assert full_report["leakage"]["camera_overlap"] == []
    assert full_report["leakage"]["session_overlap"] == []


def test_notebooks_are_valid_json_and_portable():
    for rel_path, min_cells in [
        ("notebooks/01_dataset_exploration.ipynb", 6),
        ("notebooks/02_pretrained_baseline.ipynb", 6),
    ]:
        nb_path = REPO_ROOT / rel_path
        nb = json.loads(nb_path.read_text(encoding="utf-8"))
        assert nb["nbformat"] == 4
        assert len(nb["cells"]) >= min_cells
        raw = nb_path.read_text(encoding="utf-8")
        assert "C:\\\\" not in raw and "NIRMAL BAFNA" not in raw

