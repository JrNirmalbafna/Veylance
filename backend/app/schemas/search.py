from typing import Literal
from pydantic import BaseModel, Field
from app.schemas.common import BoundingBoxSchema, SeverityLevel

SearchTab = Literal["all", "visual", "audio", "transcripts", "events"]


class SearchFiltersSchema(BaseModel):
    dateRange: str = "all"
    source: str = "all"
    category: str = "all"
    objectType: str = "all"
    minConfidence: float = 0.0
    maxDurationSec: int = 600
    severity: str = "all"
    modality: str = "all"


class SearchRequest(BaseModel):
    query: str = ""
    tab: SearchTab = "all"
    filters: SearchFiltersSchema = Field(default_factory=SearchFiltersSchema)


class SearchResultItem(BaseModel):
    id: str
    videoFilename: str
    cameraSource: str
    recordedAt: str
    timestampSec: int
    durationSec: int
    clipDurationSec: int
    eventCategory: str
    severity: SeverityLevel
    title: str
    description: str
    relevanceScore: float
    visualConfidence: float | None = None
    audioConfidence: float | None = None
    detectedObjects: list[str]
    audioLabels: list[str]
    transcriptSnippet: str | None = None
    modalities: list[Literal["visual", "audio", "transcript"]]
    highlightBox: BoundingBoxSchema
    isDemonstrationData: bool = True


class SearchResponse(BaseModel):
    query: str
    tab: SearchTab
    results: list[SearchResultItem]
    totalCount: int
    latencyMs: int
    engineLabel: str
    isDemonstration: bool = True

