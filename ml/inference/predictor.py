"""Runtime predictor interface decoupling ML frameworks from FastAPI services."""

from dataclasses import dataclass
from typing import Protocol


@dataclass(frozen=True)
class PredictorDetection:
    label: str
    confidence: float
    x: float
    y: float
    width: float
    height: float


class FramePredictor(Protocol):
    """Protocol implemented by future ONNX Runtime / PyTorch inference adapters."""

    def load(self) -> None: ...

    def predict(self, image_bytes: bytes) -> list[PredictorDetection]: ...
