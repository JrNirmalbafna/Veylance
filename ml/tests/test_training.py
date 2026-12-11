import json
from pathlib import Path

from PIL import Image
import torch

from ml.training.train import CocoDetectionDataset, validate_training_readiness


def _write_split(root: Path, split: str, image_id: int) -> tuple[Path, Path]:
    images_dir = root / split / "images"
    images_dir.mkdir(parents=True)
    Image.new("RGB", (32, 32), color="black").save(images_dir / f"{image_id}.jpg")
    annotations_path = root / split / "annotations.json"
    annotations_path.write_text(
        json.dumps(
            {
                "categories": [
                    {"id": 1, "name": "Person"},
                    {"id": 2, "name": "Car"},
                ],
                "images": [
                    {
                        "id": image_id,
                        "file_name": f"{image_id}.jpg",
                        "width": 32,
                        "height": 32,
                        "license": 4,
                    }
                ],
                "annotations": [
                    {"id": 1, "image_id": image_id, "category_id": 1, "bbox": [1, 2, 10, 20], "area": 200},
                    {"id": 2, "image_id": image_id, "category_id": 2, "bbox": [10, 10, 15, 15], "area": 225},
                ],
            }
        ),
        encoding="utf-8",
    )
    return annotations_path, images_dir


def _ready_config(root: Path, train_image_id: int = 1, val_image_id: int = 2) -> dict:
    train_annotations, train_images = _write_split(root, "train", train_image_id)
    val_annotations, val_images = _write_split(root, "val", val_image_id)
    return {
        "model": {
            "license_verified": True,
            "pretrained_checkpoint": "ustc-community/dfine-nano-coco",
            "target_classes_v0_1": ["Person", "Vehicle"],
        },
        "training": {"ready_to_train": True},
        "dataset": {
            "annotations_exhaustive": True,
            "category_groups": {"Person": ["Person"], "Vehicle": ["Car"]},
            "allowed_image_license_ids": [4],
            "train_annotations": str(train_annotations),
            "train_images": str(train_images),
            "val_annotations": str(val_annotations),
            "val_images": str(val_images),
        },
        "evaluation": {"require_exhaustive_eval_before_training": False},
    }


def test_training_readiness_accepts_valid_dense_disjoint_coco_splits(tmp_path: Path):
    report = validate_training_readiness(_ready_config(tmp_path), repo_root=tmp_path)

    assert report["ready"] is True
    assert report["blockers"] == []
    assert report["splits"]["train"]["images"] == 1
    assert report["splits"]["train"]["class_counts"] == {"Person": 1, "Vehicle": 1}


def test_training_readiness_blocks_train_validation_image_leakage(tmp_path: Path):
    report = validate_training_readiness(
        _ready_config(tmp_path, train_image_id=5, val_image_id=5),
        repo_root=tmp_path,
    )

    assert report["ready"] is False
    assert any("leakage" in blocker.lower() for blocker in report["blockers"])


def test_training_readiness_blocks_non_exhaustive_annotations(tmp_path: Path):
    config = _ready_config(tmp_path)
    config["dataset"]["annotations_exhaustive"] = False

    report = validate_training_readiness(config, repo_root=tmp_path)

    assert report["ready"] is False
    assert any("exhaustive" in blocker.lower() for blocker in report["blockers"])


def test_training_readiness_requires_completed_cvat_eval_when_enabled(tmp_path: Path):
    config = _ready_config(tmp_path)
    config["evaluation"] = {"require_exhaustive_eval_before_training": True}

    report = validate_training_readiness(config, repo_root=tmp_path)

    assert report["ready"] is False
    assert any("CVAT" in blocker for blocker in report["blockers"])


def test_cvat_readiness_counts_exhaustive_frames_without_objects(tmp_path: Path):
    config = _ready_config(tmp_path)
    eval_annotations, eval_images = _write_split(tmp_path, "eval", 8)
    Image.new("RGB", (32, 32), color="white").save(eval_images / "9.jpg")
    eval_coco = json.loads(eval_annotations.read_text(encoding="utf-8"))
    eval_coco["images"].append(
        {"id": 9, "file_name": "9.jpg", "width": 32, "height": 32, "license": 4}
    )
    eval_annotations.write_text(json.dumps(eval_coco), encoding="utf-8")
    config["evaluation"] = {
        "require_exhaustive_eval_before_training": True,
        "exhaustive_eval_annotations": str(eval_annotations),
        "exhaustive_eval_images": str(eval_images),
        "expected_eval_images": 2,
    }

    report = validate_training_readiness(config, repo_root=tmp_path)

    assert report["ready"] is True
    assert report["blockers"] == []


def test_coco_dataset_maps_vehicle_source_categories_to_one_model_label(tmp_path: Path):
    class RecordingProcessor:
        def __call__(self, images, annotations, return_tensors):
            class_ids = [item["category_id"] for item in annotations["annotations"]]
            return {
                "pixel_values": torch.zeros((1, 3, 32, 32)),
                "labels": [{"class_labels": torch.tensor(class_ids)}],
            }

    config = _ready_config(tmp_path)
    dataset_cfg = config["dataset"]
    dataset = CocoDetectionDataset(
        annotations_path=Path(dataset_cfg["train_annotations"]),
        images_dir=Path(dataset_cfg["train_images"]),
        processor=RecordingProcessor(),
        target_classes=config["model"]["target_classes_v0_1"],
        category_groups=dataset_cfg["category_groups"],
        allowed_license_ids={4},
        exclude_crowd_images=True,
    )

    sample = dataset[0]
    assert sample["labels"]["class_labels"].tolist() == [0, 1]


def test_horizontal_flip_augmentation_mirrors_coco_boxes(tmp_path: Path):
    class BoxRecordingProcessor:
        def __call__(self, images, annotations, return_tensors):
            boxes = [item["bbox"] for item in annotations["annotations"]]
            return {
                "pixel_values": torch.zeros((1, 3, 32, 32)),
                "labels": [{"boxes_xywh": torch.tensor(boxes)}],
            }

    config = _ready_config(tmp_path)
    dataset_cfg = config["dataset"]
    dataset = CocoDetectionDataset(
        annotations_path=Path(dataset_cfg["train_annotations"]),
        images_dir=Path(dataset_cfg["train_images"]),
        processor=BoxRecordingProcessor(),
        target_classes=config["model"]["target_classes_v0_1"],
        category_groups=dataset_cfg["category_groups"],
        allowed_license_ids={4},
        exclude_crowd_images=True,
        horizontal_flip_prob=1.0,
    )

    sample = dataset[0]
    assert sample["labels"]["boxes_xywh"].tolist() == [[21.0, 2.0, 10.0, 20.0], [7.0, 10.0, 15.0, 15.0]]


def test_training_readiness_rejects_out_of_frame_training_boxes(tmp_path: Path):
    config = _ready_config(tmp_path)
    annotations_path = Path(config["dataset"]["train_annotations"])
    coco = json.loads(annotations_path.read_text(encoding="utf-8"))
    coco["annotations"][0]["bbox"] = [30, 2, 10, 20]
    annotations_path.write_text(json.dumps(coco), encoding="utf-8")

    report = validate_training_readiness(config, repo_root=tmp_path)

    assert report["ready"] is False
    assert any("out-of-frame" in blocker for blocker in report["blockers"])