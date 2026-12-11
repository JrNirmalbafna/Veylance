from fastapi import APIRouter
from app.schemas.investigation import (
    InvestigationAnalyzeRequest,
    InvestigationAnalyzeResponse,
)
from app.services.video_service import video_service

router = APIRouter(prefix="/investigations", tags=["Investigation Lab"])


@router.post("/analyze", response_model=InvestigationAnalyzeResponse)
def analyze_recording(payload: InvestigationAnalyzeRequest) -> InvestigationAnalyzeResponse:
    return video_service.analyze_investigation(payload)

