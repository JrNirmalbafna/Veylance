"""Prepare licensed, disjoint Sama-COCO subsets for detector fine-tuning."""

from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
import hashlib
import json
from pathlib import Path
import shutil
from urllib.error import URLError
from urllib.request import Request, urlopen

import yaml

from ml.data.ingestion.sama_coco import (
    load_sama_coco_split,
    select_balanced_sama_subset,
)


DEFAULT_ALLOWED_LICENSE_IDS = {4, 5, 7, 8}


def _sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(4 * 1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def verify_official_archives(train_archives: list[Path], val_archives: list[Path]) -> None:
    """Reject partial or unverified archive files before parsing large inputs."""
    if len(train_archives) != 1 or len(val_archives) != 1:
        raise ValueError("Pass the official complete train ZIP and val ZIP as one archive each.")
    config_path = Path(__file__).resolve().parents[3] / "ml" / "configs" / "sama_coco.yaml"
    with config_path.open("r", encoding="utf-8") as handle:
        expected = yaml.safe_load(handle)["dataset"]["archives"]
    for label, archive, expected_key in (
        ("train", train_archives[0], "train_zip_sha256"),
        ("val", val_archives[0], "val_zip_sha256"),
    ):
        if not archive.is_file():
            raise FileNotFoundError(f"{label} archive not found: {archive}")
        actual_hash = _sha256(archive)
        expected_hash = str(expected[expected_key]).lower()
        if actual_hash.lower() != expected_hash:
            raise ValueError(
                f"{label} archive SHA-256 mismatch for {archive}: expected {expected_hash}, "
                f"got {actual_hash}. The file may be incomplete or not the official archive."
            )


def _write_json(path: Path, payload: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, indent=2), encoding="utf-8")


def _download_image(image: dict, images_root: Path) -> str:
    relative_path = Path(str(image["file_name"]))
    if relative_path.is_absolute() or ".." in relative_path.parts:
        raise ValueError(f"Unsafe COCO file_name: {relative_path}")
    target_path = images_root / relative_path
    if target_path.is_file() and target_path.stat().st_size > 0:
        return "cached"

    url = str(image.get("coco_url", "")).strip()
    if not url:
        raise ValueError(f"Image {image.get('id')} has no coco_url for download.")
    target_path.parent.mkdir(parents=True, exist_ok=True)
    temporary_path = target_path.with_suffix(target_path.suffix + ".part")
    request = Request(url, headers={"User-Agent": "VeylanceDatasetPrep/1.0"})
    try:
        with urlopen(request, timeout=60) as response, temporary_path.open("wb") as output:
            shutil.copyfileobj(response, output)
        if temporary_path.stat().st_size == 0:
            raise OSError(f"Downloaded empty image: {url}")
        temporary_path.replace(target_path)
    except (OSError, URLError):
        temporary_path.unlink(missing_ok=True)
        raise
    return "downloaded"


def _download_split_images(splits: list[dict], images_root: Path, workers: int) -> dict[str, int]:
    images_by_path = {
        str(image["file_name"]): image
        for split in splits
        for image in split["images"]
    }
    counts = {"downloaded": 0, "cached": 0}
    with ThreadPoolExecutor(max_workers=max(1, workers)) as executor:
        futures = [executor.submit(_download_image, image, images_root) for image in images_by_path.values()]
        for future in as_completed(futures):
            counts[future.result()] += 1
    return counts


def prepare_sama_coco(
    train_archives: list[Path],
    val_archives: list[Path],
    output_dir: Path,
    train_images: int = 3000,
    val_images: int = 500,
    reserved_test_images: int = 500,
    allowed_license_ids: set[int] | None = None,
    download_images: bool = False,
    download_workers: int = 8,
) -> dict:
    allowed = allowed_license_ids or DEFAULT_ALLOWED_LICENSE_IDS
    verify_official_archives(train_archives, val_archives)
    train_pool, train_audit = load_sama_coco_split(
        train_archives,
        allowed_license_ids=allowed,
        crowd_policy="preserve_as_iscrowd",
    )
    val_pool, val_audit = load_sama_coco_split(
        val_archives,
        allowed_license_ids=allowed,
        crowd_policy="preserve_as_iscrowd",
    )

    train_split, train_summary = select_balanced_sama_subset(
        train_pool,
        max_images=train_images,
        seed_salt="veylance-samacoco-train-v1",
    )
    val_split, val_summary = select_balanced_sama_subset(
        val_pool,
        max_images=val_images,
        seed_salt="veylance-samacoco-val-v1",
        max_class_share_frac=0.5,
    )
    val_ids = {int(image["id"]) for image in val_split["images"]}
    test_split, test_summary = select_balanced_sama_subset(
        val_pool,
        max_images=reserved_test_images,
        exclude_image_ids=val_ids,
        seed_salt="veylance-samacoco-test-v1",
        max_class_share_frac=0.5,
    )
    test_ids = {int(image["id"]) for image in test_split["images"]}
    if val_ids & test_ids:
        raise RuntimeError("Internal split error: validation and reserved test overlap.")

    output_dir.mkdir(parents=True, exist_ok=True)
    _write_json(output_dir / "train_annotations.json", train_split)
    _write_json(output_dir / "val_annotations.json", val_split)
    _write_json(output_dir / "reserved_test_annotations.json", test_split)

    download_summary = {"downloaded": 0, "cached": 0}
    if download_images:
        download_summary = _download_split_images(
            [train_split, val_split, test_split],
            output_dir / "images",
            download_workers,
        )

    summary = {
        "allowed_image_license_ids": sorted(allowed),
        "train": {**train_summary, "source_audit": train_audit},
        "validation": {**val_summary, "source_audit": val_audit},
        "reserved_test": test_summary,
        "validation_reserved_test_overlap": 0,
        "image_downloads": download_summary,
        "images_root": str(output_dir / "images"),
    }
    _write_json(output_dir / "dataset_manifest.json", summary)
    return summary


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--train-archives", type=Path, nargs="+", required=True)
    parser.add_argument("--val-archives", type=Path, nargs="+", required=True)
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=Path("ml/data/processed/sama_coco"),
    )
    parser.add_argument("--train-images", type=int, default=3000)
    parser.add_argument("--val-images", type=int, default=500)
    parser.add_argument("--reserved-test-images", type=int, default=500)
    parser.add_argument(
        "--allowed-license-ids",
        type=int,
        nargs="+",
        default=sorted(DEFAULT_ALLOWED_LICENSE_IDS),
        help="Defaults to [4, 5, 7, 8] (commercial pool, including ShareAlike).",
    )
    parser.add_argument("--download-images", action="store_true")
    parser.add_argument("--download-workers", type=int, default=8)
    args = parser.parse_args()
    summary = prepare_sama_coco(
        train_archives=args.train_archives,
        val_archives=args.val_archives,
        output_dir=args.output_dir,
        train_images=args.train_images,
        val_images=args.val_images,
        reserved_test_images=args.reserved_test_images,
        allowed_license_ids=set(args.allowed_license_ids),
        download_images=args.download_images,
        download_workers=args.download_workers,
    )
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()