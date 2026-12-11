import uuid
from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.core.config import get_settings
from app.models.entities import Incident, VideoAsset
from app.schemas.incident import IncidentCreateRequest, IncidentUpdateRequest
from app.services.storage_service import storage_service
from app.services.video_service import video_service


class IncidentService:
    """SQLAlchemy-backed incident persistence service."""

    def list_incidents(
        self,
        db: Session,
        status: str | None = None,
        severity: str | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> list[Incident]:
        stmt = select(Incident).order_by(Incident.created_at.desc())
        if status:
            stmt = stmt.where(Incident.status == status)
        if severity:
            stmt = stmt.where(Incident.severity == severity)
        stmt = stmt.offset(offset).limit(limit)
        return list(db.scalars(stmt).all())

    def get_incident(self, db: Session, incident_id: str) -> Incident | None:
        return db.scalar(select(Incident).where(Incident.id == incident_id))

    def create_incident(self, db: Session, payload: IncidentCreateRequest) -> Incident:
        if payload.video_asset_id is not None:
            asset = db.scalar(
                select(VideoAsset).where(VideoAsset.id == payload.video_asset_id)
            )
            if asset is None:
                raise HTTPException(
                    status_code=404,
                    detail=f"Referenced video_asset_id '{payload.video_asset_id}' not found.",
                )

        settings = get_settings()
        inc_id = f"INC-{uuid.uuid4().hex[:8].upper()}"
        total_clip = (
            settings.evidence_pre_roll_sec
            + payload.event_duration_sec
            + settings.evidence_post_roll_sec
        )
        incident = Incident(
            id=inc_id,
            title=payload.title,
            category=payload.category,
            severity=payload.severity,
            timestamp=payload.timestamp,
            source_video=payload.source_video,
            video_asset_id=payload.video_asset_id,
            camera_source=payload.camera_source,
            status=payload.status,
            evidence_available=True,
            description=payload.description,
            evidence_clip={
                "pre_roll_sec": settings.evidence_pre_roll_sec,
                "event_start_sec": payload.event_start_sec,
                "event_duration_sec": payload.event_duration_sec,
                "post_roll_sec": settings.evidence_post_roll_sec,
                "total_clip_sec": total_clip,
                "clip_status": "queued_ffmpeg",
                "ffmpeg_command_preview": video_service.build_evidence_clip_command(
                    payload.source_video,
                    payload.event_start_sec,
                    payload.event_duration_sec,
                    f"evidence/{inc_id}.mp4",
                ),
                "storage_key": storage_service.build_evidence_key(inc_id),
            },
            visual_observations=[obs.model_dump() for obs in payload.visual_observations],
            audio_observations=[obs.model_dump() for obs in payload.audio_observations],
            model_versions=payload.model_versions,
            analyst_notes=payload.analyst_notes,
            is_demonstration_data=payload.is_demonstration_data,
        )
        db.add(incident)
        db.commit()
        db.refresh(incident)
        return incident

    def update_incident(
        self, db: Session, incident_id: str, payload: IncidentUpdateRequest
    ) -> Incident | None:
        incident = self.get_incident(db, incident_id)
        if not incident:
            return None
        if payload.status is not None:
            incident.status = payload.status
        if payload.analyst_notes is not None:
            incident.analyst_notes = payload.analyst_notes
        db.commit()
        db.refresh(incident)
        return incident


incident_service = IncidentService()
