from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.orm import Session
from app.core.config import get_settings
from app.core.database import get_db
from app.schemas.common import HealthResponse
from app.services.video_service import video_service

router = APIRouter(tags=["Health"])


@router.get("/health", response_model=HealthResponse)
def health_check(db: Session = Depends(get_db)) -> HealthResponse:
    settings = get_settings()
    db_status = "connected"
    try:
        db.execute(text("SELECT 1"))
    except Exception:
        db_status = "unreachable"

    backend_kind = "sqlite" if settings.database_url.startswith("sqlite") else "postgresql"

    return HealthResponse(
        status="ok",
        service=settings.app_name,
        version=settings.app_version,
        ml_weights_loaded=settings.ml_weights_loaded,
        ffmpeg_available=video_service.is_ffmpeg_available(),
        integrations={
            "database": f"{backend_kind}:{db_status}",
            "qdrant": settings.qdrant_url,
            "mlflow": settings.mlflow_tracking_uri,
            "object_storage": settings.s3_endpoint_url,
        },
    )
