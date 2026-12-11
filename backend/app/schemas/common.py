from typing import Literal
from pydantic import BaseModel, Field

SeverityLevel = Literal["low", "medium", "high", "critical"]


class BoundingBoxSchema(BaseModel):
    x: float = Field(ge=0.0, le=1.0)
    y: float = Field(ge=0.0, le=1.0)
    width: float = Field(ge=0.0, le=1.0)
    height: float = Field(ge=0.0, le=1.0)


class HealthResponse(BaseModel):
    status: str
    service: str
    version: str
    ml_weights_loaded: bool
    ffmpeg_available: bool
    integrations: dict[str, str]

