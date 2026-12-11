import os
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
import pytest
from sqlalchemy.orm import sessionmaker

from app.core.database import build_engine, get_db
from app.core.seed import seed_database
from app.main import create_app

POSTGRES_TEST_URL = os.getenv("VEYLANCE_TEST_POSTGRES_URL")


@pytest.mark.skipif(
    not POSTGRES_TEST_URL,
    reason="Set VEYLANCE_TEST_POSTGRES_URL (with Docker PostgreSQL running) to execute PostgreSQL integration tests.",
)
def test_postgresql_alembic_seed_and_crud(monkeypatch):
    assert POSTGRES_TEST_URL is not None
    monkeypatch.setenv("VEYLANCE_DATABASE_URL", POSTGRES_TEST_URL)

    alembic_cfg = Config("alembic.ini")
    command.upgrade(alembic_cfg, "head")

    pg_engine = build_engine(POSTGRES_TEST_URL)
    PgSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=pg_engine)
    with PgSessionLocal() as db:
        seed_database(db)

    app = create_app(init_db_on_startup=False)

    def override_pg_db():
        db = PgSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_pg_db

    with TestClient(app) as client:
        health = client.get("/api/v1/health")
        assert health.status_code == 200
        assert health.json()["integrations"]["database"] == "postgresql:connected"

        z_res = client.post(
            "/api/v1/zones",
            json={
                "name": "PG Verification Zone",
                "camera_id": "CAM-PG",
                "bbox": {"x": 0.1, "y": 0.1, "width": 0.25, "height": 0.35},
            },
        )
        assert z_res.status_code == 201
        zone_id = z_res.json()["id"]
        assert client.delete(f"/api/v1/zones/{zone_id}").status_code == 204

    pg_engine.dispose()
