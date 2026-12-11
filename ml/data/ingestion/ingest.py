"""Dataset ingestion contract, license gate, and MEVA pilot manifest splitter."""

from dataclasses import dataclass
from pathlib import Path
from typing import Any, Literal
import yaml

SplitProtocol = Literal["session_disjoint", "camera_held_out"]


@dataclass(frozen=True)
class DatasetSourceSpec:
    source_id: str
    modality: str
    license_name: str
    uri: str
    annotation_format: str


@dataclass(frozen=True)
class PilotClipSpec:
    clip_id: str
    video_id: str
    camera_id: str
    session_id: str
    lighting: str
    width: int
    height: int
    fps: float
    duration_sec: float
    geom_relpath: str
    types_relpath: str | None
    video_relpath: str
    corrupted: bool = False
    has_usable_annotations: bool = True
    suggested_protocol_split: str | None = None


def load_dataset_config(config_path: Path) -> dict[str, Any]:
    with config_path.open("r", encoding="utf-8") as handle:
        return yaml.safe_load(handle)


def register_dataset_manifest(config_path: Path) -> list[DatasetSourceSpec]:
    """Parses dataset sources and enforces license metadata presence before ingestion."""
    cfg = load_dataset_config(config_path)
    specs: list[DatasetSourceSpec] = []
    for entry in cfg.get("sources", []):
        license_name = str(entry.get("license", "TBD"))
        if license_name == "TBD":
            raise ValueError(
                f"Source '{entry.get('id')}' has unverified license 'TBD'. "
                "Finalize dataset license review before ingestion."
            )
        specs.append(
            DatasetSourceSpec(
                source_id=str(entry["id"]),
                modality=str(entry["modality"]),
                license_name=license_name,
                uri=str(entry["uri"]),
                annotation_format=str(entry["annotation_format"]),
            )
        )
    return specs


def load_pilot_manifest(manifest_path: Path) -> list[PilotClipSpec]:
    """Loads curated MEVA pilot clip entries from YAML without downloading media."""
    cfg = load_dataset_config(manifest_path)
    clips: list[PilotClipSpec] = []
    for row in cfg.get("clips", []):
        clips.append(
            PilotClipSpec(
                clip_id=str(row["clip_id"]),
                video_id=str(row["video_id"]),
                camera_id=str(row["camera_id"]),
                session_id=str(row["session_id"]),
                lighting=str(row.get("lighting", "unknown")),
                width=int(row.get("width", 1920)),
                height=int(row.get("height", 1080)),
                fps=float(row.get("fps", 30.0)),
                duration_sec=float(row.get("duration_sec", 300.0)),
                geom_relpath=str(row["geom_relpath"]),
                types_relpath=(
                    str(row["types_relpath"]) if row.get("types_relpath") else None
                ),
                video_relpath=str(row["video_relpath"]),
                corrupted=bool(row.get("corrupted", False)),
                has_usable_annotations=bool(row.get("has_usable_annotations", True)),
                suggested_protocol_split=row.get("suggested_protocol_split"),
            )
        )
    return clips


def filter_usable_pilot_clips(clips: list[PilotClipSpec]) -> list[PilotClipSpec]:
    """Excludes corrupted videos and clips lacking usable object annotations."""
    return [c for c in clips if not c.corrupted and c.has_usable_annotations]


def partition_pilot_clips(
    clips: list[PilotClipSpec],
    protocol: SplitProtocol = "session_disjoint",
    held_out_test_cameras: set[str] | None = None,
    held_out_val_cameras: set[str] | None = None,
) -> dict[str, list[PilotClipSpec]]:
    """Partitions pilot clips into train/val/test without frame or session leakage.

    Protocol A ('session_disjoint'):
      Groups strictly by `session_id` (and `video_id`), ensuring all frames from the
      same recording session or source video stay together in one split.
    Protocol B ('camera_held_out'):
      Holds out entire `camera_id` nodes into `val` and `test` to measure
      generalization to completely unseen surveillance camera viewpoints.
    """
    usable = filter_usable_pilot_clips(clips)
    splits: dict[str, list[PilotClipSpec]] = {"train": [], "val": [], "test": []}
    if not usable:
        return splits

    if protocol == "camera_held_out":
        cameras = sorted({c.camera_id for c in usable})
        if held_out_test_cameras is None:
            held_out_test_cameras = {cameras[-1]} if len(cameras) >= 2 else set()
        if held_out_val_cameras is None:
            held_out_val_cameras = {cameras[-2]} if len(cameras) >= 3 else set()

        for clip in usable:
            if clip.camera_id in held_out_test_cameras:
                splits["test"].append(clip)
            elif clip.camera_id in held_out_val_cameras:
                splits["val"].append(clip)
            else:
                splits["train"].append(clip)
        return splits

    # Protocol A: session_disjoint
    sessions = sorted({c.session_id for c in usable})
    n_sessions = len(sessions)
    session_to_split: dict[str, str] = {}

    if n_sessions == 1:
        session_to_split[sessions[0]] = "train"
    elif n_sessions == 2:
        session_to_split[sessions[0]] = "train"
        session_to_split[sessions[1]] = "test"
    else:
        n_test = max(1, round(n_sessions * 0.15))
        n_val = max(1, round(n_sessions * 0.15))
        n_train = max(1, n_sessions - n_test - n_val)
        for idx, sess in enumerate(sessions):
            if idx < n_train:
                session_to_split[sess] = "train"
            elif idx < n_train + n_val:
                session_to_split[sess] = "val"
            else:
                session_to_split[sess] = "test"

    for clip in usable:
        splits[session_to_split[clip.session_id]].append(clip)

    return splits


def ingest_from_source(_spec: DatasetSourceSpec, _output_dir: Path) -> None:
    """Future downloader/mirror sync; intentionally unimplemented to avoid large dataset pulls."""
    raise NotImplementedError(
        "Bulk dataset downloading is disabled; supply curated pilot clips via pilot_manifest.yaml."
    )
