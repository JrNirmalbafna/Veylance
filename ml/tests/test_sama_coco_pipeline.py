"""Unit and synthetic integration tests for Sama-COCO ingestion module."""

import json
from pathlib import Path
import zipfile

from ml.data.ingestion.sama_coco import (
    COMMERCIAL_UNRESTRICTED_LICENSE_IDS,
    VEYLANCE_SAMA_COCO_CLASSES,
    load_sama_coco_split,
    parse_flickr_photo_id,
    select_balanced_sama_subset,
)
from ml.data.validation.validate import validate_coco_dataset


def _write_synthetic_sama_shards(base_dir: Path) -> Path:
    licenses = [
        {"id": 1, "name": "Attribution-NonCommercial-ShareAlike License", "url": "http://creativecommons.org/licenses/by-nc-sa/2.0/"},
        {"id": 4, "name": "Attribution License", "url": "http://creativecommons.org/licenses/by/2.0/"},
    ]
    cats = [
        {"id": 1, "name": "person", "supercategory": "person"},
        {"id": 3, "name": "car", "supercategory": "vehicle"},
        {"id": 4, "name": "motorcycle", "supercategory": "vehicle"},
        {"id": 6, "name": "bus", "supercategory": "vehicle"},
        {"id": 27, "name": "backpack", "supercategory": "accessory"},
        {"id": 31, "name": "handbag", "supercategory": "accessory"},
        {"id": 67, "name": "dining table", "supercategory": "furniture"},
    ]
    shard0 = {
        "info": {"description": "Sama-Coco Synthetic", "version": "1.0"},
        "licenses": licenses,
        "categories": cats,
        "images": [
            {"id": 1001, "file_name": "000000001001.jpg", "width": 640, "height": 480, "license": 4, "coco_url": "http://images.cocodataset.org/val2017/000000001001.jpg", "flickr_url": "http://farm7.staticflickr.com/6116/6255196340_da26cf2c9e_z.jpg", "date_captured": "2014-01-01 00:00:00"},
            {"id": 1002, "file_name": "000000001002.jpg", "width": 640, "height": 480, "license": 1, "coco_url": "http://images.cocodataset.org/val2017/000000001002.jpg", "flickr_url": "http://farm4.staticflickr.com/3000/1234567890_abcd_z.jpg", "date_captured": "2014-01-01 00:00:00"},
        ],
        "annotations": [
            {"id": 1, "image_id": 1001, "category_id": 1, "bbox": [10, 20, 100, 200], "area": 20000, "iscrowd": 0, "segmentation": [[10, 20, 110, 20, 110, 220, 10, 220]]},
            {"id": 2, "image_id": 1001, "category_id": 1, "bbox": [150, 50, 200, 150], "area": 18000, "iscrowd": 1, "segmentation": {"counts": [1, 2], "size": [480, 640]}},
            {"id": 3, "image_id": 1001, "category_id": 67, "bbox": [5, 5, 300, 200], "area": 60000, "iscrowd": 0, "segmentation": []},
            {"id": 4, "image_id": 1002, "category_id": 27, "bbox": [50, 60, 40, 50], "area": 2000, "iscrowd": 0, "segmentation": [[50, 60, 90, 60, 90, 110, 50, 110]]},
        ],
    }
    shard1 = {
        "info": {"description": "Sama-Coco Synthetic", "version": "1.0"},
        "licenses": licenses,
        "categories": cats,
        "images": [
            # Duplicate image header across shard + a new CC-BY bus image with <10px small car
            {"id": 1001, "file_name": "000000001001.jpg", "width": 640, "height": 480, "license": 4, "coco_url": "http://images.cocodataset.org/val2017/000000001001.jpg", "flickr_url": "http://farm7.staticflickr.com/6116/6255196340_da26cf2c9e_z.jpg", "date_captured": "2014-01-01 00:00:00"},
            {"id": 1003, "file_name": "000000001003.jpg", "width": 800, "height": 600, "license": 4, "coco_url": "http://images.cocodataset.org/val2017/000000001003.jpg", "flickr_url": "http://farm5.staticflickr.com/4000/9876543210_ef01_z.jpg", "date_captured": "2014-01-02 00:00:00"},
        ],
        "annotations": [
            {"id": 5, "image_id": 1003, "category_id": 6, "bbox": [100, 100, 220, 120], "area": 26400, "iscrowd": 0, "segmentation": [[100, 100, 320, 100, 320, 220, 100, 220]]},
            {"id": 6, "image_id": 1003, "category_id": 3, "bbox": [10, 10, 8, 9], "area": 72, "iscrowd": 0, "segmentation": [[10, 10, 18, 10, 18, 19, 10, 19]]},
        ],
    }
    zpath = base_dir / "synth_sama.zip"
    with zipfile.ZipFile(zpath, "w") as zf:
        zf.writestr("sama_0.json", json.dumps(shard0))
        zf.writestr("sama_1.json", json.dumps(shard1))
    return zpath


def test_parse_flickr_photo_id():
    assert parse_flickr_photo_id("http://farm7.staticflickr.com/6116/6255196340_da26cf2c9e_z.jpg") == "6255196340"
    assert parse_flickr_photo_id("") is None


def test_sama_coco_shard_dedup_crowd_policies_and_licensing(tmp_path: Path):
    zpath = _write_synthetic_sama_shards(tmp_path)

    # 1. All licenses, preserve iscrowd=1 verbatim
    coco_all, audit_all = load_sama_coco_split(zpath, crowd_policy="preserve_as_iscrowd")
    assert audit_all["shard_duplicate_image_entries"] == 1
    assert audit_all["total_unique_images_before_filter"] == 3
    # Non-target category 67 (dining table) filtered out -> 5 kept
    assert audit_all["total_kept_annotations"] == 5
    assert audit_all["per_class"]["Person"]["iscrowd_annotations"] == 1
    assert audit_all["per_class"]["Car"]["side_lt_10px"] == 1

    # Verify original COCO category IDs preserved in source_category_id alongside Veylance 1..6 IDs
    bus_ann = next(a for a in coco_all["annotations"] if a["source_category_name"] == "bus")
    assert bus_ann["source_category_id"] == 6
    assert bus_ann["category_id"] == 3  # Veylance Bus
    assert bus_ann["attributes"]["is_crowd"] is False

    crowd_ann = next(a for a in coco_all["annotations"] if a["iscrowd"] == 1)
    assert crowd_ann["attributes"]["is_crowd"] is True
    assert crowd_ann["attributes"]["ignore_in_loss"] is False

    # Validate output COCO dict with existing validation suite (no duplicate logic!)
    val_rep = validate_coco_dataset(coco_all, check_image_files=False)
    assert val_rep["is_valid"] is True

    # 2. Flag ignore regions for crowds & filter to commercial-unrestricted CC licenses ({4, 7, 8})
    coco_comm, audit_comm = load_sama_coco_split(
        zpath,
        allowed_license_ids=set(COMMERCIAL_UNRESTRICTED_LICENSE_IDS),
        crowd_policy="flag_ignore_region",
    )
    assert audit_comm["excluded_images_by_license"][1] == 1  # Image 1002 (CC BY-NC-SA) excluded
    assert audit_comm["images_with_target_annotations"] == 2
    assert any(a["attributes"]["ignore_in_loss"] is True for a in coco_comm["annotations"])

    # 3. Exclude crowd completely
    coco_no_crowd, audit_nc = load_sama_coco_split(zpath, crowd_policy="exclude_crowd")
    assert audit_nc["dropped_crowd_annotations"] == 1
    assert all(a["iscrowd"] == 0 for a in coco_no_crowd["annotations"])


def test_sama_coco_disjoint_subset_selection(tmp_path: Path):
    zpath = _write_synthetic_sama_shards(tmp_path)
    coco_all, _ = load_sama_coco_split(zpath)

    sub_val, sum_val = select_balanced_sama_subset(coco_all, max_images=2)
    val_ids = {img["id"] for img in sub_val["images"]}
    assert len(val_ids) == 2
    assert len(sum_val["manifest_sha256"]) == 64

    sub_test, _ = select_balanced_sama_subset(
        coco_all,
        max_images=2,
        exclude_image_ids=val_ids,
        max_class_share_frac=0.5,
    )
    test_ids = {img["id"] for img in sub_test["images"]}
    assert val_ids.isdisjoint(test_ids)
    assert len(test_ids) == 1

    # Verify memory-safe detection mode (include_segmentation=False keeps RLE crowds & drops regular polygons)
    coco_det, _ = load_sama_coco_split(zpath, include_segmentation=False)
    person_single = next(a for a in coco_det["annotations"] if a["iscrowd"] == 0)
    assert person_single["segmentation"] == []
    assert person_single["attributes"]["has_segmentation"] is True
