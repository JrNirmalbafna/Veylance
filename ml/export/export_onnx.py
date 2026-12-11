"""ONNX model export contract for browser (ONNX Runtime Web) and FastAPI targets."""

from pathlib import Path
from typing import Any
import yaml


def load_export_config(config_path: Path) -> dict[str, Any]:
    with config_path.open("r", encoding="utf-8") as handle:
        return yaml.safe_load(handle)


def export_model_to_onnx(config_path: Path) -> None:
    cfg = load_export_config(config_path)
    source = cfg.get("export", {}).get("source_checkpoint", "TBD")
    if source == "TBD":
        raise RuntimeError(
            "ONNX export blocked: source_checkpoint is 'TBD' in ml/configs/export.yaml."
        )
    raise NotImplementedError("ONNX export adapter awaits finalized model framework selection.")
