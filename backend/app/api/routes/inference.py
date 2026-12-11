from fastapi import APIRouter
from app.schemas.inference import InferenceRequest, InferenceResponse
from app.services.inference_service import inference_service

router = APIRouter(tags=["Inference"])


@router.post("/infer", response_model=InferenceResponse)
def infer_frame(payload: InferenceRequest) -> InferenceResponse:
    return inference_service.analyze_frame(payload)

