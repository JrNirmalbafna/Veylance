from fastapi import APIRouter
from app.schemas.search import SearchRequest, SearchResponse
from app.services.search_service import search_service

router = APIRouter(prefix="/search", tags=["Video Search"])


@router.post("/multimodal", response_model=SearchResponse)
def multimodal_search(payload: SearchRequest) -> SearchResponse:
    return search_service.search(payload)

