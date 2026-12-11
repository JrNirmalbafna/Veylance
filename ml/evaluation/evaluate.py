"""Model evaluation and MLflow metric logging contract."""

from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class EvaluationRequest:
    checkpoint_path: Path
    dataset_config_path: Path
    split: str = "val"
    mlflow_run_id: str | None = None


def run_evaluation(_req: EvaluationRequest) -> dict[str, float]:
    """Evaluates a trained checkpoint on a held-out split; never fabricates metrics."""
    raise NotImplementedError(
        "Evaluation requires a finalized dataset split and trained checkpoint."
    )
