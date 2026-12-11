import shutil
import uuid
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.core.config import get_settings
from app.models.entities import VideoAsset
from app.schemas.investigation import (
    CorrelatedCandidateSchema,
    InvestigationAnalyzeRequest,
    InvestigationAnalyzeResponse,
)
from app.schemas.video import VideoAssetCreate


class VideoService:
    """Video asset persistence, FFmpeg command construction, and investigation preview."""

    def is_ffmpeg_available(self) -> bool:
        return shutil.which("ffmpeg") is not None

    def list_videos(
        self, db: Session, limit: int = 50, offset: int = 0
    ) -> list[VideoAsset]:
        stmt = (
            select(VideoAsset)
            .order_by(VideoAsset.created_at.desc())
            .offset(offset)
            .limit(limit)
        )
        return list(db.scalars(stmt).all())

    def get_video(self, db: Session, video_id: str) -> VideoAsset | None:
        return db.scalar(select(VideoAsset).where(VideoAsset.id == video_id))

    def create_video(self, db: Session, payload: VideoAssetCreate) -> VideoAsset:
        settings = get_settings()
        vid_id = f"vid-{uuid.uuid4().hex[:8]}"
        storage_uri = (
            payload.storage_uri
            or f"s3://{settings.s3_evidence_bucket}/raw/{vid_id}_{payload.filename}"
        )
        asset = VideoAsset(
            id=vid_id,
            filename=payload.filename,
            camera_source=payload.camera_source,
            duration_sec=payload.duration_sec,
            width=payload.width,
            height=payload.height,
            storage_uri=storage_uri,
        )
        db.add(asset)
        db.commit()
        db.refresh(asset)
        return asset

    def build_evidence_clip_command(
        self,
        source_video: str,
        event_start_sec: int,
        event_duration_sec: int,
        output_path: str,
    ) -> str:
        settings = get_settings()
        clip_start = max(0, event_start_sec - settings.evidence_pre_roll_sec)
        total_duration = (
            settings.evidence_pre_roll_sec
            + event_duration_sec
            + settings.evidence_post_roll_sec
        )
        return (
            f"ffmpeg -ss {clip_start} -i {source_video} -t {total_duration} "
            f"-c:v libx264 -c:a aac {output_path}"
        )

    def build_audio_extract_command(self, filename: str) -> str:
        return f'ffmpeg -i "{filename}" -vn -acodec pcm_s16le -ar 16000 -ac 1 audio_16k.wav'

    def analyze_investigation(
        self, payload: InvestigationAnalyzeRequest
    ) -> InvestigationAnalyzeResponse:
        safe_dur = max(payload.duration_sec, 20.0)
        t_fall = round(safe_dur * 0.62, 1)

        correlations: list[CorrelatedCandidateSchema] = []
        if payload.pose_analysis and payload.audio_analysis:
            correlations.append(
                CorrelatedCandidateSchema(
                    id="corr-1",
                    title="Fall Posture + Acoustic Impact Transient",
                    timestamp_sec=t_fall,
                    correlation_window_sec=2.0,
                    visual_confidence=0.91,
                    audio_confidence=0.88,
                    evidence_status="temporal_correlation_unverified",
                    assessment=(
                        "Pose collapse and broadband audio impulse occurred within +/-2.0s. "
                        "Modalities are scored independently and await analyst verification."
                    ),
                )
            )

        return InvestigationAnalyzeResponse(
            job_id=f"job_{uuid.uuid4().hex[:10]}",
            filename=payload.filename,
            is_simulated=True,
            ffmpeg_audio_extract_cmd=self.build_audio_extract_command(payload.filename),
            summary_counts={
                "visual_events": 4 if payload.object_detection else 0,
                "audio_events": 3 if payload.audio_analysis else 0,
                "correlated_candidates": len(correlations),
            },
            correlations=correlations,
        )


video_service = VideoService()
