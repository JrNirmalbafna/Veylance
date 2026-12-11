from pydantic import BaseModel


class InvestigationAnalyzeRequest(BaseModel):
    filename: str
    duration_sec: float = 60.0
    object_detection: bool = True
    object_tracking: bool = True
    loitering: bool = True
    restricted_zone_intrusion: bool = True
    pose_analysis: bool = True
    audio_analysis: bool = True
    video_anomaly_analysis: bool = True


class CorrelatedCandidateSchema(BaseModel):
    id: str
    title: str
    timestamp_sec: float
    correlation_window_sec: float
    visual_confidence: float
    audio_confidence: float
    evidence_status: str
    assessment: str


class InvestigationAnalyzeResponse(BaseModel):
    job_id: str
    filename: str
    is_simulated: bool
    ffmpeg_audio_extract_cmd: str
    summary_counts: dict[str, int]
    correlations: list[CorrelatedCandidateSchema]

