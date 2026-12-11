import torch
print(torch.cuda.is_available())
print(torch.cuda.get_device_name(0) if torch.cuda.is_available() else "GPU nahi mila")"""Gated D-FINE-N fine-tuning for exhaustive COCO-format object detection data."""

from __future__ import annotations

import argparse
import hashlib
import json
import math
from pathlib import Path
import random
import shutil
from typing import Any

import yaml


REPO_ROOT = Path(__file__).resolve().parents[2]


def load_training_config(config_path: Path) -> dict[str, Any]:
    with config_path.open("r", encoding="utf-8") as handle:
        return yaml.safe_load(handle) or {}


def _resolve_path(value: str | Path | None, root: Path) -> Path | None:
    if not value:
        return None
    path = Path(value).expanduser()
    return path if path.is_absolute() else root / path


def _category_mapping(
    coco: dict[str, Any],
    target_classes: list[str],
    category_groups: dict[str, list[str]],
) -> dict[int, int]:
    target_indexes = {name.casefold(): index for index, name in enumerate(target_classes)}
    source_to_target: dict[str, int] = {}
    for target_name, source_names in category_groups.items():
        target_index = target_indexes.get(target_name.casefold())
        if target_index is None:
            raise ValueError(f"Category group '{target_name}' is not in target_classes.")
        for source_name in source_names:
            source_to_target[source_name.casefold()] = target_index

    mapping = {
        int(category["id"]): source_to_target[str(category["name"]).casefold()]
        for category in coco.get("categories", [])
        if str(category.get("name", "")).casefold() in source_to_target
    }
    missing_targets = [
        name
        for name in target_classes
        if not any(target_index == target_indexes[name.casefold()] for target_index in mapping.values())
    ]
    if missing_targets:
        raise ValueError(f"COCO categories do not contain target classes: {missing_targets}")
    return mapping


def _inspect_coco_split(
    annotations_path: Path,
    images_dir: Path,
    target_classes: list[str],
    category_groups: dict[str, list[str]],
    allowed_license_ids: set[int],
    exclude_crowd_images: bool,
    include_empty_images: bool = False,
) -> dict[str, Any]:
    if not annotations_path.is_file():
        raise FileNotFoundError(f"COCO annotations file not found: {annotations_path}")
    if not images_dir.is_dir():
        raise FileNotFoundError(f"Image directory not found: {images_dir}")

    with annotations_path.open("r", encoding="utf-8") as handle:
        coco = json.load(handle)
    image_records = {int(row["id"]): row for row in coco.get("images", [])}
    category_map = _category_mapping(coco, target_classes, category_groups)
    anns_by_image: dict[int, list[dict[str, Any]]] = {}
    for annotation in coco.get("annotations", []):
        image_id = int(annotation["image_id"])
        if image_id not in image_records:
            raise ValueError(f"Annotation refers to unknown image_id={image_id}.")
        if int(annotation.get("category_id", -1)) in category_map:
            bbox = annotation.get("bbox")
            if not isinstance(bbox, (list, tuple)) or len(bbox) != 4:
                raise ValueError(f"Annotation {annotation.get('id')} has no COCO xywh box.")
            try:
                x, y, width, height = (float(value) for value in bbox)
            except (TypeError, ValueError) as error:
                raise ValueError(f"Annotation {annotation.get('id')} has non-numeric box values.") from error
            image = image_records[image_id]
            image_width = float(image.get("width", 0))
            image_height = float(image.get("height", 0))
            if (
                any(not math.isfinite(value) for value in (x, y, width, height))
                or x < 0
                or y < 0
                or width <= 0
                or height <= 0
                or image_width <= 0
                or image_height <= 0
                or x + width > image_width
                or y + height > image_height
            ):
                raise ValueError(f"Annotation {annotation.get('id')} has an invalid or out-of-frame box.")
            anns_by_image.setdefault(image_id, []).append(annotation)

    missing_files: list[str] = []
    excluded_license = 0
    excluded_crowd = 0
    class_counts = {name: 0 for name in target_classes}
    target_label_names = {index: name for index, name in enumerate(target_classes)}
    usable_image_ids: list[int] = []

    for image_id, image in image_records.items():
        annotations = anns_by_image.get(image_id, [])
        if not annotations and not include_empty_images:
            continue
        license_id = image.get("license")
        if allowed_license_ids:
            if license_id is None or int(license_id) not in allowed_license_ids:
                excluded_license += 1
                continue
        if exclude_crowd_images and any(int(ann.get("iscrowd", 0)) for ann in annotations):
            excluded_crowd += 1
            continue

        file_name = str(image.get("file_name", ""))
        image_path = images_dir / file_name
        if not image_path.is_file():
            image_path = images_dir / Path(file_name).name
        if not file_name or not image_path.is_file():
            missing_files.append(file_name or f"image_id={image_id}")
            continue

        usable_image_ids.append(image_id)
        for annotation in annotations:
            if int(annotation.get("iscrowd", 0)):
                continue
            target_index = category_map[int(annotation["category_id"])]
            class_counts[target_label_names[target_index]] += 1

    if missing_files:
        sample = ", ".join(missing_files[:5])
        raise FileNotFoundError(
            f"{len(missing_files)} referenced image(s) are missing from {images_dir}: {sample}"
        )
    if not usable_image_ids:
        raise ValueError(f"No usable images with target annotations in {annotations_path}.")
    empty_classes = [name for name, count in class_counts.items() if count == 0]
    if empty_classes:
        raise ValueError(f"Target classes have no non-crowd training examples: {empty_classes}")

    return {
        "coco": coco,
        "category_map": category_map,
        "usable_image_ids": usable_image_ids,
        "class_counts": class_counts,
        "excluded_license_images": excluded_license,
        "excluded_crowd_images": excluded_crowd,
    }


def validate_training_readiness(
    config: dict[str, Any], repo_root: Path = REPO_ROOT
) -> dict[str, Any]:
    """Returns a data/model readiness report without importing the training stack."""
    model_cfg = config.get("model", {})
    training_cfg = config.get("training", {})
    dataset_cfg = config.get("dataset", {})
    blockers: list[str] = []

    if not training_cfg.get("ready_to_train", False):
        blockers.append("Set training.ready_to_train=true after completing the data checklist.")
    if not model_cfg.get("license_verified", False):
        blockers.append("Verify the model code and pretrained-weight licenses.")
    checkpoint = model_cfg.get("pretrained_checkpoint")
    if not checkpoint or checkpoint == "TBD":
        blockers.append("Set model.pretrained_checkpoint to a verified checkpoint.")
    if not dataset_cfg.get("annotations_exhaustive", False):
        blockers.append("Training annotations must be exhaustive for every configured target class.")

    target_classes = list(model_cfg.get("target_classes_v0_1", []))
    category_groups = dataset_cfg.get("category_groups", {})
    if not target_classes:
        blockers.append("Configure at least one model.target_classes_v0_1 class.")
    if not category_groups:
        blockers.append("Configure dataset.category_groups to map source COCO names to model classes.")

    evaluation_cfg = config.get("evaluation", {})
    if evaluation_cfg.get("require_exhaustive_eval_before_training", False):
        eval_annotations = _resolve_path(
            evaluation_cfg.get("exhaustive_eval_annotations"), repo_root
        )
        eval_images = _resolve_path(evaluation_cfg.get("exhaustive_eval_images"), repo_root)
        if eval_annotations is None or eval_images is None:
            blockers.append(
                "Configure the completed exhaustive CVAT evaluation annotations and images."
            )
        elif not eval_annotations.is_file() or not eval_images.is_dir():
            blockers.append(
                f"Missing CVAT evaluation data: expected annotations at {eval_annotations} "
                f"and images in {eval_images}."
            )
        else:
            try:
                eval_report = _inspect_coco_split(
                    eval_annotations,
                    eval_images,
                    target_classes,
                    evaluation_cfg.get("category_groups", category_groups),
                    set(),
                    False,
                    include_empty_images=True,
                )
                expected_eval_images = int(evaluation_cfg.get("expected_eval_images", 400))
                if len(eval_report["usable_image_ids"]) != expected_eval_images:
                    blockers.append(
                        f"CVAT evaluation set must contain {expected_eval_images} usable frames; "
                        f"found {len(eval_report['usable_image_ids'])}."
                    )
            except (ValueError, FileNotFoundError, KeyError, TypeError) as error:
                blockers.append(f"CVAT evaluation data validation failed: {error}")

    split_reports: dict[str, Any] = {}
    split_ids: dict[str, set[int]] = {}
    allowed_license_ids = {
        int(value) for value in dataset_cfg.get("allowed_image_license_ids", [])
    }
    exclude_crowd_images = bool(dataset_cfg.get("exclude_images_with_crowd", True))
    for split in ("train", "val"):
        annotations_path = _resolve_path(dataset_cfg.get(f"{split}_annotations"), repo_root)
        images_dir = _resolve_path(dataset_cfg.get(f"{split}_images"), repo_root)
        if annotations_path is None or images_dir is None:
            blockers.append(f"Configure dataset.{split}_annotations and dataset.{split}_images.")
            continue
        if not annotations_path.is_file() or not images_dir.is_dir():
            blockers.append(
                f"Missing {split} data: expected annotations at {annotations_path} "
                f"and images in {images_dir}."
            )
            continue
        try:
            report = _inspect_coco_split(
                annotations_path,
                images_dir,
                target_classes,
                category_groups,
                allowed_license_ids,
                exclude_crowd_images,
            )
        except (ValueError, FileNotFoundError, KeyError, TypeError) as error:
            blockers.append(f"{split} data validation failed: {error}")
            continue
        split_ids[split] = set(report["usable_image_ids"])
        split_reports[split] = {
            "images": len(report["usable_image_ids"]),
            "class_counts": report["class_counts"],
            "excluded_license_images": report["excluded_license_images"],
            "excluded_crowd_images": report["excluded_crowd_images"],
            "annotations_sha256": hashlib.sha256(annotations_path.read_bytes()).hexdigest(),
        }

    if "train" in split_ids and "val" in split_ids and split_ids["train"] & split_ids["val"]:
        overlap = sorted(split_ids["train"] & split_ids["val"])
        blockers.append(f"Train/validation image leakage detected ({len(overlap)} shared IDs).")

    return {"ready": not blockers, "blockers": blockers, "splits": split_reports}


class CocoDetectionDataset:
    """COCO dataset adapter that maps source categories into contiguous model labels."""

    def __init__(
        self,
        annotations_path: Path,
        images_dir: Path,
        processor: Any,
        target_classes: list[str],
        category_groups: dict[str, list[str]],
        allowed_license_ids: set[int],
        exclude_crowd_images: bool,
        horizontal_flip_prob: float = 0.0,
    ) -> None:
        inspected = _inspect_coco_split(
            annotations_path,
            images_dir,
            target_classes,
            category_groups,
            allowed_license_ids,
            exclude_crowd_images,
        )
        self.images_dir = images_dir
        self.processor = processor
        self.category_map = inspected["category_map"]
        self.horizontal_flip_prob = max(0.0, min(1.0, horizontal_flip_prob))
        self.annotations = inspected["coco"].get("annotations", [])
        self.images = [
            row
            for row in inspected["coco"].get("images", [])
            if int(row["id"]) in set(inspected["usable_image_ids"])
        ]
        self.anns_by_image: dict[int, list[dict[str, Any]]] = {}
        for annotation in self.annotations:
            image_id = int(annotation["image_id"])
            category_id = int(annotation.get("category_id", -1))
            if category_id in self.category_map and not int(annotation.get("iscrowd", 0)):
                self.anns_by_image.setdefault(image_id, []).append(annotation)

    def __len__(self) -> int:
        return len(self.images)

    def __getitem__(self, index: int) -> dict[str, Any]:
        from PIL import Image

        image_record = self.images[index]
        image_path = self.images_dir / str(image_record["file_name"])
        if not image_path.is_file():
            image_path = self.images_dir / Path(str(image_record["file_name"])).name
        annotations = [
            {
                "bbox": annotation["bbox"],
                "category_id": self.category_map[int(annotation["category_id"])],
                "area": annotation.get("area", float(annotation["bbox"][2]) * float(annotation["bbox"][3])),
                "iscrowd": 0,
            }
            for annotation in self.anns_by_image[int(image_record["id"])]
        ]
        with Image.open(image_path) as source_image:
            image = source_image.convert("RGB")
            if self.horizontal_flip_prob and random.random() < self.horizontal_flip_prob:
                from PIL import ImageOps

                image_width = image.width
                image = ImageOps.mirror(image)
                for annotation in annotations:
                    annotation["bbox"][0] = (
                        image_width - float(annotation["bbox"][0]) - float(annotation["bbox"][2])
                    )
            encoded = self.processor(
                images=image,
                annotations={"image_id": int(image_record["id"]), "annotations": annotations},
                return_tensors="pt",
            )
        return {"pixel_values": encoded["pixel_values"].squeeze(0), "labels": encoded["labels"][0]}


def _collate_batch(batch: list[dict[str, Any]]) -> dict[str, Any]:
    import torch

    return {
        "pixel_values": torch.stack([item["pixel_values"] for item in batch]),
        "labels": [item["labels"] for item in batch],
    }


def run_training(config_path: Path, check_only: bool = False) -> dict[str, Any]:
    """Fine-tunes D-FINE-N, saving the best validation-loss checkpoint."""
    config_path = config_path.resolve()
    cfg = load_training_config(config_path)
    root = config_path.resolve().parents[2] if config_path.parent.name == "configs" else REPO_ROOT
    readiness = validate_training_readiness(cfg, root)
    if check_only:
        print(json.dumps(readiness, indent=2))
        return readiness
    if not readiness["ready"]:
        blockers = "\n".join(f"- {item}" for item in readiness["blockers"])
        raise RuntimeError(f"Training is blocked until these readiness checks pass:\n{blockers}")

    try:
        import torch
        from torch.utils.data import DataLoader
        from transformers import AutoImageProcessor, DFineForObjectDetection
    except ImportError as error:
        raise RuntimeError(
            "Training dependencies are missing. Install ml/requirements.txt first."
        ) from error

    model_cfg = cfg["model"]
    training_cfg = cfg["training"]
    dataset_cfg = cfg["dataset"]
    experiment_cfg = cfg.get("experiment", {})
    target_classes = list(model_cfg["target_classes_v0_1"])
    category_groups = dataset_cfg["category_groups"]
    allowed_license_ids = {
        int(value) for value in dataset_cfg.get("allowed_image_license_ids", [])
    }
    exclude_crowd_images = bool(dataset_cfg.get("exclude_images_with_crowd", True))
    train_annotations = _resolve_path(dataset_cfg["train_annotations"], root)
    train_images = _resolve_path(dataset_cfg["train_images"], root)
    val_annotations = _resolve_path(dataset_cfg["val_annotations"], root)
    val_images = _resolve_path(dataset_cfg["val_images"], root)
    output_dir = _resolve_path(training_cfg.get("output_dir", "ml/artifacts/dfine_n_person_vehicle"), root)
    assert train_annotations and train_images and val_annotations and val_images and output_dir

    seed = int(experiment_cfg.get("seed", 42))
    torch.manual_seed(seed)
    if torch.cuda.is_available():
        torch.cuda.manual_seed_all(seed)
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    use_amp = device.type == "cuda" and bool(training_cfg.get("mixed_precision_fp16", True))
    label2id = {name: index for index, name in enumerate(target_classes)}
    id2label = {index: name.lower() for name, index in label2id.items()}
    checkpoint = str(model_cfg["pretrained_checkpoint"])

    processor = AutoImageProcessor.from_pretrained(checkpoint)
    resolution = model_cfg.get("input_resolution", [640, 640])
    processor.size = {"height": int(resolution[1]), "width": int(resolution[0])}
    model = DFineForObjectDetection.from_pretrained(
        checkpoint,
        num_labels=len(target_classes),
        id2label=id2label,
        label2id={name: index for index, name in id2label.items()},
        ignore_mismatched_sizes=True,
    ).to(device)

    common_dataset_args = {
        "processor": processor,
        "target_classes": target_classes,
        "category_groups": category_groups,
        "allowed_license_ids": allowed_license_ids,
        "exclude_crowd_images": exclude_crowd_images,
    }
    augmentation_cfg = training_cfg.get("augmentations", {})
    train_dataset = CocoDetectionDataset(
        train_annotations,
        train_images,
        **common_dataset_args,
        horizontal_flip_prob=float(augmentation_cfg.get("horizontal_flip_prob", 0.0)),
    )
    val_dataset = CocoDetectionDataset(
        val_annotations,
        val_images,
        **common_dataset_args,
        horizontal_flip_prob=0.0,
    )
    batch_size = int(training_cfg.get("micro_batch_size", 4))
    workers = int(training_cfg.get("dataloader_workers", 0))
    train_loader = DataLoader(
        train_dataset,
        batch_size=batch_size,
        shuffle=True,
        num_workers=workers,
        collate_fn=_collate_batch,
        pin_memory=device.type == "cuda",
    )
    val_loader = DataLoader(
        val_dataset,
        batch_size=batch_size,
        shuffle=False,
        num_workers=workers,
        collate_fn=_collate_batch,
        pin_memory=device.type == "cuda",
    )
    optimizer = torch.optim.AdamW(
        model.parameters(),
        lr=float(training_cfg.get("learning_rate", 2e-4)),
        weight_decay=float(training_cfg.get("weight_decay", 1e-4)),
    )
    accumulation = max(1, int(training_cfg.get("gradient_accumulation_steps", 1)))
    epochs = int(training_cfg.get("epochs", 50))
    patience = max(1, int(training_cfg.get("early_stopping_patience", 10)))
    min_delta = float(training_cfg.get("early_stopping_min_delta", 0.0))
    max_grad_norm = float(training_cfg.get("max_grad_norm", 1.0))
    scaler = torch.cuda.amp.GradScaler(enabled=use_amp)
    output_dir.mkdir(parents=True, exist_ok=True)
    shutil.copy2(config_path, output_dir / "training_config.yaml")

    mlflow_client = None
    mlflow_run = None
    if experiment_cfg.get("mlflow_enabled", True):
        try:
            import mlflow
        except ImportError as error:
            raise RuntimeError("MLflow is enabled but missing; install ml/requirements.txt.") from error
        mlflow.set_tracking_uri(str(experiment_cfg.get("tracking_uri", "http://localhost:5000")))
        mlflow.set_experiment(str(experiment_cfg.get("mlflow_experiment_name", "veylance-vision-v0.1")))
        mlflow_run = mlflow.start_run(run_name="dfine-n-person-vehicle-finetune")
        mlflow_client = mlflow
        mlflow.log_params(
            {
                "architecture": model_cfg.get("architecture", "D-FINE-N"),
                "pretrained_checkpoint": checkpoint,
                "epochs_requested": epochs,
                "batch_size": batch_size,
                "gradient_accumulation_steps": accumulation,
                "learning_rate": float(training_cfg.get("learning_rate", 2e-4)),
                "device": str(device),
                "train_images": len(train_dataset),
                "val_images": len(val_dataset),
            }
        )

    best_val_loss = float("inf")
    stale_epochs = 0
    history: list[dict[str, float]] = []

    def evaluate_loss() -> float:
        model.eval()
        total_loss = 0.0
        batch_count = 0
        with torch.no_grad():
            for batch in val_loader:
                pixel_values = batch["pixel_values"].to(device, non_blocking=True)
                labels = [
                    {key: value.to(device) if hasattr(value, "to") else value for key, value in item.items()}
                    for item in batch["labels"]
                ]
                with torch.autocast("cuda", dtype=torch.float16, enabled=use_amp):
                    loss = model(pixel_values=pixel_values, labels=labels).loss
                total_loss += float(loss.detach().item())
                batch_count += 1
        return total_loss / max(1, batch_count)

    try:
        for epoch in range(epochs):
            model.train()
            optimizer.zero_grad(set_to_none=True)
            total_train_loss = 0.0
            total_batches = len(train_loader)
            for batch_index, batch in enumerate(train_loader):
                pixel_values = batch["pixel_values"].to(device, non_blocking=True)
                labels = [
                    {key: value.to(device) if hasattr(value, "to") else value for key, value in item.items()}
                    for item in batch["labels"]
                ]
                group_start = (batch_index // accumulation) * accumulation
                group_size = min(accumulation, total_batches - group_start)
                with torch.autocast("cuda", dtype=torch.float16, enabled=use_amp):
                    loss = model(pixel_values=pixel_values, labels=labels).loss
                    scaled_loss = loss / group_size
                scaler.scale(scaled_loss).backward()
                total_train_loss += float(loss.detach().item())

                is_update_step = (batch_index + 1) % accumulation == 0 or batch_index + 1 == total_batches
                if is_update_step:
                    scaler.unscale_(optimizer)
                    torch.nn.utils.clip_grad_norm_(model.parameters(), max_grad_norm)
                    scaler.step(optimizer)
                    scaler.update()
                    optimizer.zero_grad(set_to_none=True)

            train_loss = total_train_loss / max(1, total_batches)
            val_loss = evaluate_loss()
            metrics = {"epoch": float(epoch + 1), "train_loss": train_loss, "val_loss": val_loss}
            history.append(metrics)
            print(
                f"epoch {epoch + 1}/{epochs}: train_loss={train_loss:.5f} "
                f"val_loss={val_loss:.5f} best_val_loss={min(best_val_loss, val_loss):.5f}"
            )
            if mlflow_client is not None:
                mlflow_client.log_metrics(metrics, step=epoch + 1)

            if val_loss < best_val_loss - min_delta:
                best_val_loss = val_loss
                stale_epochs = 0
                model.save_pretrained(output_dir / "best")
                processor.save_pretrained(output_dir / "best")
            else:
                stale_epochs += 1
                if stale_epochs >= patience:
                    print(f"Early stopping after {patience} non-improving validation epochs.")
                    break

        summary = {
            "best_checkpoint": str(output_dir / "best"),
            "best_val_loss": best_val_loss,
            "epochs_completed": len(history),
            "history": history,
            "formal_map_evaluated": False,
            "note": "Validation loss is for training control only; it is not formal detection mAP.",
        }
        (output_dir / "training_summary.json").write_text(
            json.dumps(summary, indent=2), encoding="utf-8"
        )
        if mlflow_client is not None:
            mlflow_client.log_artifact(str(output_dir / "training_config.yaml"))
            mlflow_client.log_artifact(str(output_dir / "training_summary.json"))
        return summary
    finally:
        if mlflow_run is not None:
            mlflow_client.end_run()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--config",
        type=Path,
        default=REPO_ROOT / "ml" / "configs" / "training.yaml",
    )
    parser.add_argument(
        "--check-only",
        action="store_true",
        help="Report missing prerequisites and data issues without loading model weights.",
    )
    args = parser.parse_args()
    run_training(args.config, check_only=args.check_only)


if __name__ == "__main__":
    main()
