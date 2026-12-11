from datetime import datetime, timezone
from typing import Any
from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.core.database import Base


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class VideoAsset(Base):
    """Recorded or uploaded video source registered in Veylance."""

    __tablename__ = "video_assets"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    filename: Mapped[str] = mapped_column(String(255), nullable=False, index=True)
    camera_source: Mapped[str] = mapped_column(String(128), nullable=False)
    duration_sec: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    width: Mapped[int] = mapped_column(Integer, nullable=False, default=1280)
    height: Mapped[int] = mapped_column(Integer, nullable=False, default=720)
    storage_uri: Mapped[str] = mapped_column(String(512), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)

    incidents: Mapped[list["Incident"]] = relationship(back_populates="video_asset")


class RestrictedZone(Base):
    """Normalized rectangular perimeter monitored for bounding-box intersections."""

    __tablename__ = "restricted_zones"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    name: Mapped[str] = mapped_column(String(128), nullable=False)
    camera_id: Mapped[str] = mapped_column(String(64), nullable=False, default="webcam-01", index=True)
    bbox_x: Mapped[float] = mapped_column(Float, nullable=False)
    bbox_y: Mapped[float] = mapped_column(Float, nullable=False)
    bbox_width: Mapped[float] = mapped_column(Float, nullable=False)
    bbox_height: Mapped[float] = mapped_column(Float, nullable=False)
    active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    severity: Mapped[str] = mapped_column(String(32), nullable=False, default="critical")
    color: Mapped[str] = mapped_column(String(16), nullable=False, default="#F06470")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class Incident(Base):
    """Persisted incident record with independent visual/audio observations and evidence window."""

    __tablename__ = "incidents"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    category: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    severity: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    timestamp: Mapped[str] = mapped_column(String(64), nullable=False)
    source_video: Mapped[str] = mapped_column(String(255), nullable=False)
    video_asset_id: Mapped[str | None] = mapped_column(
        String(64), ForeignKey("video_assets.id", ondelete="SET NULL"), nullable=True
    )
    camera_source: Mapped[str] = mapped_column(String(128), nullable=False)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="open", index=True)
    evidence_available: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    evidence_clip: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False)
    visual_observations: Mapped[list[dict[str, Any]]] = mapped_column(JSON, nullable=False, default=list)
    audio_observations: Mapped[list[dict[str, Any]]] = mapped_column(JSON, nullable=False, default=list)
    model_versions: Mapped[dict[str, str]] = mapped_column(JSON, nullable=False, default=dict)
    analyst_notes: Mapped[str] = mapped_column(Text, nullable=False, default="")
    is_demonstration_data: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)

    video_asset: Mapped[VideoAsset | None] = relationship(back_populates="incidents")
