from pydantic import BaseModel, Field
from app.schemas.common import BoundingBoxSchema, SeverityLevel


class RestrictedZoneInput(BaseModel):
    id: str
    name: str
    bbox: BoundingBoxSchema
    active: bool = True
    severity: SeverityLevel = "critical"


class InferenceRequest(BaseModel):
    frame_id: int = 1
    camera_id: str = "webcam-01"
    simulate: bool = False
    zones: list[RestrictedZoneInput] = Field(default_factory=list)


class DetectionItem(BaseModel):
    id: str
    track_id: str
    label: str
    category: str
    confidence: float
    bbox: BoundingBoxSchema
    in_restricted_zone: str | None = None
    is_simulated: bool


class ZoneBreachItem(BaseModel):
    zone_id: str
    zone_name: str
    track_id: str
    object_label: str
    confidence: float
    is_simulated: bool


class InferenceResponse(BaseModel):
    frame_id: int
    latency_ms: int
    provider: str
    connected: bool
    is_simulated: bool
    message: str
    detections: list[DetectionItem]
    zone_breaches: list[ZoneBreachItem]

