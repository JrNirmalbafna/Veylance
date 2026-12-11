from pathlib import Path
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import sessionmaker

from app.core.database import Base, build_engine, get_db
from app.core.seed import seed_database
from app.main import create_app
from app.models.entities import Incident, VideoAsset


def test_infer_disconnected_by_default(client):
    res = client.post("/api/v1/infer", json={"frame_id": 1, "simulate": False})
    assert res.status_code == 200
    body = res.json()
    assert body["connected"] is False
    assert body["is_simulated"] is False
    assert body["detections"] == []


def test_infer_simulated_detects_zone_breach(client):
    res = client.post(
        "/api/v1/infer",
        json={
            "frame_id": 2,
            "simulate": True,
            "zones": [
                {
                    "id": "z-1",
                    "name": "Server Perimeter",
                    "bbox": {"x": 0.1, "y": 0.1, "width": 0.5, "height": 0.7},
                    "active": True,
                    "severity": "critical",
                }
            ],
        },
    )
    assert res.status_code == 200
    body = res.json()
    assert body["is_simulated"] is True
    assert len(body["detections"]) == 1
    assert len(body["zone_breaches"]) == 1
    assert body["zone_breaches"][0]["zone_name"] == "Server Perimeter"


def test_multimodal_search(client):
    res = client.post(
        "/api/v1/search/multimodal",
        json={"query": "backpack", "tab": "all"},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["isDemonstration"] is True
    assert body["totalCount"] >= 1


def test_investigation_analyze_preserves_separate_confidences(client):
    res = client.post(
        "/api/v1/investigations/analyze",
        json={"filename": "stairwell.mp4", "duration_sec": 60},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["is_simulated"] is True
    assert len(body["correlations"]) == 1
    corr = body["correlations"][0]
    assert "visual_confidence" in corr
    assert "audio_confidence" in corr
    assert corr["evidence_status"] == "temporal_correlation_unverified"


def test_incidents_persistence_updates_and_pagination(client):
    inc_res = client.get("/api/v1/incidents?limit=1&offset=0")
    assert inc_res.status_code == 200
    assert len(inc_res.json()) == 1

    all_res = client.get("/api/v1/incidents")
    assert all_res.status_code == 200
    incidents = all_res.json()
    assert len(incidents) >= 2
    target_id = incidents[0]["id"]
    assert incidents[0]["evidence_clip"]["pre_roll_sec"] == 10
    assert incidents[0]["evidence_clip"]["post_roll_sec"] == 10

    patch_res = client.patch(
        f"/api/v1/incidents/{target_id}",
        json={"status": "confirmed", "analyst_notes": "Verified by security desk."},
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["status"] == "confirmed"
    assert patch_res.json()["analyst_notes"] == "Verified by security desk."

    create_res = client.post(
        "/api/v1/incidents",
        json={
            "title": "Loading Bay Tailgating",
            "category": "intrusion",
            "severity": "high",
            "timestamp": "2026-12-11 00:15:00 UTC",
            "source_video": "cam_loading_bay.mp4",
            "camera_source": "CAM-07",
            "description": "Tailgating entry detected after hours.",
            "event_start_sec": 45,
            "event_duration_sec": 7,
        },
    )
    assert create_res.status_code == 201
    created = create_res.json()
    assert created["evidence_clip"]["total_clip_sec"] == 27


def test_database_relationships_video_to_incident(client, db_session_factory):
    v_res = client.post(
        "/api/v1/videos",
        json={
            "filename": "rel_test.mp4",
            "camera_source": "CAM-09",
            "duration_sec": 95.0,
            "width": 1920,
            "height": 1080,
        },
    )
    assert v_res.status_code == 201
    video_id = v_res.json()["id"]

    i_res = client.post(
        "/api/v1/incidents",
        json={
            "title": "Linked Video Intrusion",
            "category": "intrusion",
            "severity": "critical",
            "timestamp": "2026-12-11 00:30:00 UTC",
            "source_video": "rel_test.mp4",
            "video_asset_id": video_id,
            "camera_source": "CAM-09",
            "description": "Linked to VideoAsset row.",
            "event_start_sec": 12,
            "event_duration_sec": 5,
        },
    )
    assert i_res.status_code == 201
    inc_id = i_res.json()["id"]
    assert i_res.json()["video_asset_id"] == video_id

    with db_session_factory() as db:
        asset = db.scalar(select(VideoAsset).where(VideoAsset.id == video_id))
        incident = db.scalar(select(Incident).where(Incident.id == inc_id))
        assert asset is not None
        assert incident is not None
        assert incident.video_asset is not None
        assert incident.video_asset.id == video_id
        assert any(item.id == inc_id for item in asset.incidents)


def test_database_persistence_across_application_restarts(tmp_path: Path):
    db_file = tmp_path / "restart_persist.db"
    db_url = f"sqlite:///{db_file.as_posix()}"

    engine_1 = build_engine(db_url)
    Base.metadata.create_all(bind=engine_1)
    Session1 = sessionmaker(autocommit=False, autoflush=False, bind=engine_1)
    with Session1() as db:
        seed_database(db)

    app_1 = create_app(init_db_on_startup=False)

    def _override_1():
        db = Session1()
        try:
            yield db
        finally:
            db.close()

    app_1.dependency_overrides[get_db] = _override_1

    with TestClient(app_1) as client_1:
        z_res = client_1.post(
            "/api/v1/zones",
            json={
                "name": "Restart Persist Zone",
                "camera_id": "CAM-PERSIST",
                "bbox": {"x": 0.1, "y": 0.2, "width": 0.3, "height": 0.4},
            },
        )
        assert z_res.status_code == 201
        zone_id = z_res.json()["id"]

        i_res = client_1.post(
            "/api/v1/incidents",
            json={
                "title": "Persisted Across Restart",
                "category": "anomaly",
                "severity": "medium",
                "timestamp": "2026-12-11 00:45:00 UTC",
                "source_video": "persist.mp4",
                "camera_source": "CAM-PERSIST",
                "description": "Must survive app teardown.",
                "event_start_sec": 20,
                "event_duration_sec": 4,
            },
        )
        assert i_res.status_code == 201
        inc_id = i_res.json()["id"]

    engine_1.dispose()

    # Boot fresh application instance against the same database file
    engine_2 = build_engine(db_url)
    Session2 = sessionmaker(autocommit=False, autoflush=False, bind=engine_2)
    app_2 = create_app(init_db_on_startup=False)

    def _override_2():
        db = Session2()
        try:
            yield db
        finally:
            db.close()

    app_2.dependency_overrides[get_db] = _override_2

    with TestClient(app_2) as client_2:
        got_zone = client_2.get(f"/api/v1/zones/{zone_id}")
        assert got_zone.status_code == 200
        assert got_zone.json()["name"] == "Restart Persist Zone"

        got_inc = client_2.get(f"/api/v1/incidents/{inc_id}")
        assert got_inc.status_code == 200
        assert got_inc.json()["title"] == "Persisted Across Restart"

    engine_2.dispose()


def test_restricted_zones_configuration_and_videos_crud(client):
    z_list = client.get("/api/v1/zones?camera_id=webcam-01")
    assert z_list.status_code == 200
    assert all(z["camera_id"] == "webcam-01" for z in z_list.json())

    z_create = client.post(
        "/api/v1/zones",
        json={
            "name": "Dock Gate 2",
            "camera_id": "CAM-07",
            "bbox": {"x": 0.2, "y": 0.2, "width": 0.3, "height": 0.4},
        },
    )
    assert z_create.status_code == 201
    zone_id = z_create.json()["id"]

    z_patch = client.patch(
        f"/api/v1/zones/{zone_id}",
        json={
            "active": False,
            "name": "Dock Gate 2 Updated",
            "bbox": {"x": 0.25, "y": 0.25, "width": 0.35, "height": 0.4},
        },
    )
    assert z_patch.status_code == 200
    assert z_patch.json()["active"] is False
    assert z_patch.json()["name"] == "Dock Gate 2 Updated"
    assert z_patch.json()["bbox"]["width"] == 0.35

    z_del = client.delete(f"/api/v1/zones/{zone_id}")
    assert z_del.status_code == 204

    v_create = client.post(
        "/api/v1/videos",
        json={
            "filename": "dock_test.mp4",
            "camera_source": "CAM-07",
            "duration_sec": 120.0,
            "width": 1920,
            "height": 1080,
        },
    )
    assert v_create.status_code == 201
    vid_id = v_create.json()["id"]

    v_get = client.get(f"/api/v1/videos/{vid_id}")
    assert v_get.status_code == 200
    assert v_get.json()["filename"] == "dock_test.mp4"


def test_missing_records_return_404(client):
    assert client.get("/api/v1/incidents/nonexistent").status_code == 404
    assert client.patch("/api/v1/incidents/nonexistent", json={"status": "open"}).status_code == 404
    assert client.get("/api/v1/zones/nonexistent").status_code == 404
    assert client.patch("/api/v1/zones/nonexistent", json={"active": False}).status_code == 404
    assert client.delete("/api/v1/zones/nonexistent").status_code == 404
    assert client.get("/api/v1/videos/nonexistent").status_code == 404

    # Referencing a nonexistent video_asset_id returns 404 rather than 500 IntegrityError
    bad_fk = client.post(
        "/api/v1/incidents",
        json={
            "title": "Orphan FK",
            "category": "intrusion",
            "severity": "low",
            "timestamp": "2026-12-11 00:50:00 UTC",
            "source_video": "missing.mp4",
            "video_asset_id": "vid-does-not-exist",
            "camera_source": "CAM-01",
            "description": "Invalid FK test.",
        },
    )
    assert bad_fk.status_code == 404


def test_invalid_api_requests_return_422(client):
    # Negative video duration and zero resolution
    bad_video = client.post(
        "/api/v1/videos",
        json={
            "filename": "bad.mp4",
            "camera_source": "CAM-01",
            "duration_sec": -5.0,
            "width": 0,
            "height": -720,
        },
    )
    assert bad_video.status_code == 422

    # Out-of-bounds bbox and zero-area zone
    bad_zone = client.post(
        "/api/v1/zones",
        json={
            "name": "Zero Zone",
            "bbox": {"x": 0.2, "y": 0.2, "width": 0.0, "height": 0.4},
        },
    )
    assert bad_zone.status_code == 422

    oob_zone = client.post(
        "/api/v1/zones",
        json={
            "name": "OOB Zone",
            "bbox": {"x": 1.5, "y": 0.2, "width": 0.2, "height": 0.4},
        },
    )
    assert oob_zone.status_code == 422

    # Invalid incident status query filter
    bad_filter = client.get("/api/v1/incidents?status=not_a_valid_status")
    assert bad_filter.status_code == 422

    # Invalid event_duration_sec (<= 0)
    bad_inc = client.post(
        "/api/v1/incidents",
        json={
            "title": "Bad Duration",
            "category": "intrusion",
            "severity": "medium",
            "timestamp": "2026-12-11 00:55:00 UTC",
            "source_video": "cam.mp4",
            "camera_source": "CAM-01",
            "description": "Zero duration should fail.",
            "event_duration_sec": 0,
        },
    )
    assert bad_inc.status_code == 422


def test_mlops_endpoints(client):
    models_res = client.get("/api/v1/mlops/models")
    assert models_res.status_code == 200
    assert len(models_res.json()) >= 4

    col_res = client.get("/api/v1/mlops/collections")
    assert col_res.status_code == 200
    assert len(col_res.json()) == 2
