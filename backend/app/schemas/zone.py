from datetime import datetime
from pydantic import BaseModel, ConfigDict, Field, model_validator
from app.schemas.common import BoundingBoxSchema, SeverityLevel


def _validate_non_zero_box(bbox: BoundingBoxSchema) -> BoundingBoxSchema:
    if bbox.width <= 0.0 or bbox.height <= 0.0:
        raise ValueError("Bounding box width and height must be greater than 0.")
    return bbox


class RestrictedZoneCreate(BaseModel):
    name: str = Field(min_length=1, max_length=128)
    camera_id: str = Field(min_length=1, max_length=64, default="webcam-01")
    bbox: BoundingBoxSchema
    active: bool = True
    severity: SeverityLevel = "critical"
    color: str = Field(min_length=4, max_length=16, default="#F06470")

    @model_validator(mode="after")
    def check_box_area(self) -> "RestrictedZoneCreate":
        _validate_non_zero_box(self.bbox)
        return self


class RestrictedZoneUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=128)
    active: bool | None = None
    severity: SeverityLevel | None = None
    bbox: BoundingBoxSchema | None = None

    @model_validator(mode="after")
    def check_box_area(self) -> "RestrictedZoneUpdate":
        if self.bbox is not None:
            _validate_non_zero_box(self.bbox)
        return self


class RestrictedZoneResponse(BaseModel):
    id: str
    name: str
    camera_id: str
    bbox: BoundingBoxSchema
    active: bool
    severity: SeverityLevel
    color: str
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)
