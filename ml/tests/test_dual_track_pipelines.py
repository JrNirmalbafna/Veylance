"""Unit and synthetic integration tests for Track A (Open Images V7) and Track B (MEVA Activity)."""

import csv
import json
from pathlib import Path

from ml.data.ingestion.meva_parser import KpfBoundingBox, MevaObjectDetection, parse_meva_annotations
from ml.data.ingestion.meva_activity_parser import (
    extract_track_kinematics,
    link_activities_to_tracks,
    parse_meva_activities,
    predict_rule_based_activities,
)
from ml.data.ingestion.openimages import (
    DEFAULT_OPENIMAGES_MAPPING,
    OpenImagesBoxRecord,
    OpenImagesImageLicenseRecord,
    classify_image_completeness,
    deduplicate_parent_child_boxes,
    export_openimages_subset_coco,
    load_openimages_split_records,
)
from ml.evaluation.activity_metrics import (
    build_temporal_gru_candidate,
    compute_temporal_iou,
    evaluate_temporal_events,
)

REPO_ROOT = Path(__file__).resolve().parents[2]
FIXTURES_DIR = Path(__file__).resolve().parent / "fixtures"


def test_openimages_completeness_license_dedup_and_subset_export(tmp_path: Path):
    # 1. Verify license checks (valid CC BY 2.0 vs non-commercial & missing author)
    good_lic = OpenImagesImageLicenseRecord(
        image_id="img_good",
        subset="validation",
        original_url="https://example.org/img_good.jpg",
        original_landing_url="https://flickr.com/photos/a/1",
        image_license="https://creativecommons.org/licenses/by/2.0/",
        author="Alice",
        author_profile_url="https://flickr.com/people/a",
        title="Good street scene",
        original_md5="abc",
        thumbnail_300k_url="https://example.org/thumb.jpg",
        rotation=0.0,
    )
    assert good_lic.has_verifiable_rights() == (True, None)

    nc_lic = OpenImagesImageLicenseRecord(
        image_id="img_nc",
        subset="validation",
        original_url="https://example.org/img_nc.jpg",
        original_landing_url="",
        image_license="https://creativecommons.org/licenses/by-nc/2.0/",
        author="Bob",
        author_profile_url="",
        title="NC photo",
        original_md5="def",
        thumbnail_300k_url="",
        rotation=0.0,
    )
    assert nc_lic.has_verifiable_rights()[0] is False

    # 2. Verify completeness status classification
    statuses = classify_image_completeness(
        pos_label_mids={"/m/04yx4", "/m/01bjv"},  # Man positive -> Person positive, Bus positive unboxed
        neg_label_mids={"/m/0k4j"},  # Car explicitly negative
        boxed_mids={"/m/04yx4"},
    )
    assert statuses["Person"] == "verified_positive_boxed"
    assert statuses["Bus"] == "verified_positive_unboxed"
    assert statuses["Car"] == "verified_negative"
    assert statuses["Motorcycle"] == "unknown_unlabelled"

    # 3. Verify parent+child IoU deduplication preserves IsGroupOf separately
    specs_by_name = {s.target_name: s for s in DEFAULT_OPENIMAGES_MAPPING}
    boxes = [
        OpenImagesBoxRecord("img1", "/m/01g317", "Person", 0.1, 0.3, 0.1, 0.6, "xclick", 1.0, False, False, False, False, False),
        OpenImagesBoxRecord("img1", "/m/04yx4", "Person", 0.102, 0.301, 0.1, 0.598, "xclick", 1.0, False, False, False, False, False),
        OpenImagesBoxRecord("img1", "/m/01g317", "Person", 0.1, 0.8, 0.1, 0.7, "xclick", 1.0, True, False, True, False, False),
    ]
    deduped, collapsed = deduplicate_parent_child_boxes(boxes, specs_by_name)
    assert collapsed == 1
    assert len(deduped) == 2
    singleton = next(b for b in deduped if not b.is_group_of)
    assert set(singleton.merged_source_mids) == {"/m/01g317", "/m/04yx4"}

    # 4. Synthetic Open Images CSVs end-to-end load & balance cap
    lbl_csv = tmp_path / "labels.csv"
    with lbl_csv.open("w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["ImageID", "Source", "LabelName", "Confidence"])
        w.writerow(["img_good", "verification", "/m/04yx4", "1.0"])
        w.writerow(["img_good", "verification", "/m/0k4j", "0.0"])
        w.writerow(["img_nc", "verification", "/m/01bjv", "1.0"])

    bbox_csv = tmp_path / "bbox.csv"
    with bbox_csv.open("w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["ImageID", "Source", "LabelName", "Confidence", "XMin", "XMax", "YMin", "YMax", "IsOccluded", "IsTruncated", "IsGroupOf", "IsDepiction", "IsInside"])
        w.writerow(["img_good", "xclick", "/m/04yx4", "1", "0.1", "0.4", "0.2", "0.8", "1", "0", "0", "0", "0"])
        w.writerow(["img_good", "xclick", "/m/01g317", "1", "0.05", "0.9", "0.1", "0.9", "0", "0", "1", "0", "0"])
        w.writerow(["img_nc", "xclick", "/m/01bjv", "1", "0.2", "0.7", "0.3", "0.8", "0", "1", "0", "0", "0"])

    img_csv = tmp_path / "images.csv"
    with img_csv.open("w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["ImageID", "Subset", "OriginalURL", "OriginalLandingURL", "License", "AuthorProfileURL", "Author", "Title", "OriginalSize", "OriginalMD5", "Thumbnail300KURL", "Rotation"])
        w.writerow(["img_good", "validation", "https://ex/1.jpg", "https://fl/1", "https://creativecommons.org/licenses/by/2.0/", "https://fl/u", "Alice", "Street", "100", "aa", "https://ex/t1.jpg", "0"])
        w.writerow(["img_nc", "validation", "https://ex/2.jpg", "https://fl/2", "https://creativecommons.org/licenses/by-nc/2.0/", "https://fl/b", "Bob", "Bus", "100", "bb", "https://ex/t2.jpg", "0"])

    selected, report = load_openimages_split_records("validation", lbl_csv, bbox_csv, img_csv, max_images_per_split=10)
    assert len(selected) == 1
    assert selected[0].image_id == "img_good"
    assert report["excluded_license_reasons"]["unverified_or_restricted_license:https://creativecommons.org/licenses/by-nc/2.0/"] == 1

    coco_out = export_openimages_subset_coco(selected)
    assert len(coco_out["annotations"]) == 2
    assert any(a["iscrowd"] == 1 and a["attributes"]["is_group_of"] is True for a in coco_out["annotations"])


def test_meva_activity_parsing_linking_kinematics_and_temporal_metrics():
    det_res = parse_meva_annotations(
        FIXTURES_DIR / "sample_valid.geom.yml",
        FIXTURES_DIR / "sample_valid.types.yml",
    )
    act_res = parse_meva_activities(
        FIXTURES_DIR / "sample_valid.activities.yml",
        video_id="clip_test",
        camera_id="G001",
        session_id="sess_01",
    )
    assert len(act_res.activities) == 2
    assert act_res.issues == []

    linked = link_activities_to_tracks(act_res, det_res)
    assert all(len(x.actor_tracks) == 1 for x in linked)
    assert all(x.unmatched_actor_track_ids == () for x in linked)

    # Construct a synthetic trajectory sequence demonstrating stationary -> move, and person motion
    synth_dets: list[MevaObjectDetection] = []
    # Person entering from left border (track 10)
    for f in range(0, 60, 5):
        x = 10.0 + f * 4.0
        synth_dets.append(
            MevaObjectDetection(f"p{f}", "10", f, "person", 1.0, KpfBoundingBox(x, 200.0, x + 50.0, 350.0))
        )
    # Vehicle moving then dwelling stationary then turning (track 20)
    for f in range(0, 120, 5):
        if f < 40:
            x, y = 200.0 + f * 6.0, 500.0
        elif f <= 80:
            x, y = 440.0, 500.0
        else:
            x, y = 440.0, 500.0 + (f - 80) * 8.0
        synth_dets.append(
            MevaObjectDetection(f"v{f}", "20", f, "vehicle", 1.0, KpfBoundingBox(x, y, x + 120.0, y + 70.0))
        )

    kin = extract_track_kinematics(synth_dets, video_id="clip_synth")
    preds = predict_rule_based_activities(kin)
    pred_names = {p.activity_name for p in preds}
    assert "person_enters_scene_through_structure" in pred_names
    assert "vehicle_stops" in pred_names
    assert "vehicle_starts" in pred_names
    assert "vehicle_turns_right" in pred_names

    assert round(compute_temporal_iou(10, 20, 15, 25), 4) == round(6 / 16, 4)

    metrics = evaluate_temporal_events(
        predictions=[p for p in preds if p.activity_name == "person_enters_scene_through_structure"],
        ground_truth=[],
        target_classes=["person_enters_scene_through_structure"],
        total_video_duration_sec=3600.0,
    )
    assert metrics["false_alarms_per_hour"] >= 1.0

    # Verify BiGRU forward shape without training
    import torch
    gru = build_temporal_gru_candidate(input_dim=10, num_classes=7)
    out = gru(torch.zeros((1, 20, 10)))
    assert tuple(out.shape) == (1, 20, 7)


def test_dual_track_notebooks_valid_json_and_portable():
    for rel_path in (
        "notebooks/02_general_detection_baseline.ipynb",
        "notebooks/03_activity_baseline.ipynb",
    ):
        nb_path = REPO_ROOT / rel_path
        nb = json.loads(nb_path.read_text(encoding="utf-8"))
        assert nb["nbformat"] == 4
        assert len(nb["cells"]) >= 5
        raw = nb_path.read_text(encoding="utf-8")
        assert "C:\\\\" not in raw and "NIRMAL BAFNA" not in raw
