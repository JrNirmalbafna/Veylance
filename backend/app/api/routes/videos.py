from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.schemas.video import VideoAssetCreate, VideoAssetResponse
from app.services.video_service import video_service

router = APIRouter(prefix="/videos", tags=["Video Assets"])


@router.get("", response_model=list[VideoAssetResponse])
def list_videos(
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> list[VideoAssetResponse]:
    return video_service.list_videos(db, limit=limit, offset=offset)


@router.post("", response_model=VideoAssetResponse, status_code=201)
def register_video(
    payload: VideoAssetCreate, db: Session = Depends(get_db)
) -> VideoAssetResponse:
    return video_service.create_video(db, payload)


@router.get("/{video_id}", response_model=VideoAssetResponse)
def get_video(video_id: str, db: Session = Depends(get_db)) -> VideoAssetResponse:
    video = video_service.get_video(db, video_id)
    if not video:
        raise HTTPException(status_code=404, detail="Video asset not found")
    return video
