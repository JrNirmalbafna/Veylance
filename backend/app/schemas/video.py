from datetime import datetime
from pydantic import BaseModel, ConfigDict, Field


class VideoAssetCreate(BaseModel):
    filename: str = Field(min_length=1, max_length=255)
    camera_source: str = Field(min_length=1, max_length=128)
    duration_sec: float = Field(ge=0.0, default=0.0)
    width: int = Field(gt=0, default=1280)
    height: int = Field(gt=0, default=720)
    storage_uri: str | None = None


class VideoAssetResponse(BaseModel):
    id: str
    filename: str
    camera_source: str
    duration_sec: float
    width: int
    height: int
    storage_uri: str
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)
