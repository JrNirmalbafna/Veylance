"""Idempotent demonstration seed script for Veylance relational tables.

Run manually with:
    python -m app.core.seed
"""

from sqlalchemy import select
from sqlalchemy.orm import Session
from app.core.database import Base, SessionLocal, engine
from app.models.entities import Incident, RestrictedZone, VideoAsset
from app.services.storage_service import storage_service
from app.services.video_service import video_service


def seed_database(db: Session) -> dict[str, int]:
    """Inserts initial demonstration VideoAssets, RestrictedZones, and Incidents if absent."""
    inserted = {"video_assets": 0, "restricted_zones": 0, "incidents": 0}

    demo_videos = [
        VideoAsset(
            id="vid-stairwell-01",
            filename="cam_west_stairwell_20261210.mp4",
            camera_source="CAM-03 · West Stairwell Landing",
            duration_sec=300.0,
            width=1920,
            height=1080,
            storage_uri="s3://veylance-evidence/raw/cam_west_stairwell_20261210.mp4",
        ),
        VideoAsset(
            id="vid-server-02",
            filename="cam_server_corridor_20261210.mp4",
            camera_source="CAM-04 · Server Room Corridor",
            duration_sec=600.0,
            width=1920,
            height=1080,
            storage_uri="s3://veylance-evidence/raw/cam_server_corridor_20261210.mp4",
        ),
    ]

    for asset in demo_videos:
        if db.scalar(select(VideoAsset).where(VideoAsset.id == asset.id)) is None:
            db.add(asset)
            inserted["video_assets"] += 1

    demo_zones = [
        RestrictedZone(
            id="zone-alpha",
            name="Zone A · Perimeter Entry",
            camera_id="webcam-01",
            bbox_x=0.52,
            bbox_y=0.18,
            bbox_width=0.36,
            bbox_height=0.62,
            active=True,
            severity="critical",
            color="#F06470",
        ),
        RestrictedZone(
            id="zone-beta",
            name="Zone B · Server Rack Aisle",
            camera_id="CAM-04",
            bbox_x=0.34,
            bbox_y=0.16,
            bbox_width=0.48,
            bbox_height=0.72,
            active=True,
            severity="critical",
            color="#F06470",
        ),
    ]

    for zone in demo_zones:
        if db.scalar(select(RestrictedZone).where(RestrictedZone.id == zone.id)) is None:
            db.add(zone)
            inserted["restricted_zones"] += 1

    demo_incidents = [
        Incident(
            id="INC-2026-0418",
            title="West Stairwell Fall & Acoustic Impact",
            category="fall_detection",
            severity="critical",
            timestamp="2026-12-10 16:05:49 UTC",
            source_video="cam_west_stairwell_20261210.mp4",
            video_asset_id="vid-stairwell-01",
            camera_source="CAM-03 · West Stairwell Landing",
            status="investigating",
            evidence_available=True,
            description=(
                "Pose-estimation collapse detected at 01:34 in stairwell footage, "
                "temporally aligned with an acoustic impact transient."
            ),
            evidence_clip={
                "pre_roll_sec": 10,
                "event_start_sec": 94,
                "event_duration_sec": 6,
                "post_roll_sec": 10,
                "total_clip_sec": 26,
                "clip_status": "ready_demo",
                "ffmpeg_command_preview": video_service.build_evidence_clip_command(
                    "cam_west_stairwell_20261210.mp4",
                    94,
                    6,
                    "evidence/INC-2026-0418.mp4",
                ),
                "storage_key": storage_service.build_evidence_key("INC-2026-0418"),
            },
            visual_observations=[
                {
                    "timestamp_sec": 94,
                    "observation": "Torso keypoint orientation dropped >65 deg to landing",
                    "confidence": 0.91,
                    "model": "YOLOv8n-Pose",
                }
            ],
            audio_observations=[
                {
                    "timestamp_sec": 94.4,
                    "observation": "Broadband impact transient (-6.2 dBFS)",
                    "confidence": 0.88,
                    "model": "YAMNet",
                }
            ],
            model_versions={
                "objectDetection": "yolov8n@8.2.0",
                "pose": "yolov8n-pose@8.2.0",
                "audioEvents": "yamnet-onnx@1.0.4",
            },
            analyst_notes="Temporal correlation within +/-0.5s; responder dispatched.",
            is_demonstration_data=True,
        ),
        Incident(
            id="INC-2026-0417",
            title="Server Corridor Restricted Zone Breach",
            category="intrusion",
            severity="critical",
            timestamp="2026-12-10 14:22:18 UTC",
            source_video="cam_server_corridor_20261210.mp4",
            video_asset_id="vid-server-02",
            camera_source="CAM-04 · Server Room Corridor",
            status="open",
            evidence_available=True,
            description=(
                "Unbadged individual carrying a backpack crossed Zone B perimeter polygon."
            ),
            evidence_clip={
                "pre_roll_sec": 10,
                "event_start_sec": 142,
                "event_duration_sec": 8,
                "post_roll_sec": 10,
                "total_clip_sec": 28,
                "clip_status": "ready_demo",
                "ffmpeg_command_preview": video_service.build_evidence_clip_command(
                    "cam_server_corridor_20261210.mp4",
                    142,
                    8,
                    "evidence/INC-2026-0417.mp4",
                ),
                "storage_key": storage_service.build_evidence_key("INC-2026-0417"),
            },
            visual_observations=[
                {
                    "timestamp_sec": 142,
                    "observation": "Track #TRK-108 crossed Zone B boundary",
                    "confidence": 0.93,
                    "model": "YOLOv8n + ByteTrack",
                }
            ],
            audio_observations=[
                {
                    "timestamp_sec": 146,
                    "observation": "Metallic door latch click detected",
                    "confidence": 0.74,
                    "model": "YAMNet",
                }
            ],
            model_versions={
                "objectDetection": "yolov8n@8.2.0",
                "tracking": "bytetrack@0.9.1",
            },
            analyst_notes="Awaiting badge access log cross-check.",
            is_demonstration_data=True,
        ),
    ]

    for inc in demo_incidents:
        if db.scalar(select(Incident).where(Incident.id == inc.id)) is None:
            db.add(inc)
            inserted["incidents"] += 1

    db.commit()
    return inserted


if __name__ == "__main__":
    Base.metadata.create_all(bind=engine)
    with SessionLocal() as session:
        counts = seed_database(session)
        print("Seeded database:", counts)
