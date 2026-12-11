from typing import Literal
from pydantic import BaseModel, ConfigDict, Field
from app.schemas.common import SeverityLevel

IncidentStatus = Literal["open", "investigating", "confirmed", "dismissed"]


class EvidenceClipSchema(BaseModel):
    pre_roll_sec: int = 10
    event_start_sec: int
    event_duration_sec: int
    post_roll_sec: int = 10
    total_clip_sec: int
    clip_status: str
    ffmpeg_command_preview: str
    storage_key: str


class ObservationSchema(BaseModel):
    timestamp_sec: float
    observation: str
    confidence: float
    model: str
    transcript: str | None = None


class IncidentCreateRequest(BaseModel):
    title: str = Field(min_length=1, max_length=255)
    category: str = Field(min_length=1, max_length=64)
    severity: SeverityLevel = "medium"
    timestamp: str = Field(min_length=1, max_length=64)
    source_video: str = Field(min_length=1, max_length=255)
    video_asset_id: str | None = None
    camera_source: str = Field(min_length=1, max_length=128)
    status: IncidentStatus = "open"
    description: str = Field(min_length=1)
    event_start_sec: int = Field(ge=0, default=0)
    event_duration_sec: int = Field(ge=1, default=5)
    visual_observations: list[ObservationSchema] = Field(default_factory=list)
    audio_observations: list[ObservationSchema] = Field(default_factory=list)
    model_versions: dict[str, str] = Field(default_factory=dict)
    analyst_notes: str = ""
    is_demonstration_data: bool = True


class IncidentResponse(BaseModel):
    id: str
    title: str
    category: str
    severity: SeverityLevel
    timestamp: str
    source_video: str
    video_asset_id: str | None = None
    camera_source: str
    status: IncidentStatus
    evidence_available: bool
    description: str
    evidence_clip: EvidenceClipSchema
    visual_observations: list[ObservationSchema]
    audio_observations: list[ObservationSchema]
    model_versions: dict[str, str]
    analyst_notes: str
    is_demonstration_data: bool = True

    model_config = ConfigDict(from_attributes=True)


class IncidentUpdateRequest(BaseModel):
    status: IncidentStatus | None = None
    analyst_notes: str | None = None
