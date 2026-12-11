from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Runtime settings loaded from environment variables or local defaults."""

    app_name: str = "Veylance Multimodal Video Intelligence API"
    app_version: str = "1.0.0"
    api_v1_prefix: str = "/api/v1"
    environment: str = "development"
    cors_origins: list[str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
    ]

    # Defaults to local SQLite so tests and dev run without Docker;
    # docker-compose overrides with postgresql+psycopg://...
    database_url: str = "sqlite:///./veylance_dev.db"
    auto_seed_demo_data: bool = True

    # External integration endpoints
    qdrant_url: str = "http://localhost:6333"
    mlflow_tracking_uri: str = "http://localhost:5000"
    s3_endpoint_url: str = "http://localhost:9000"
    s3_evidence_bucket: str = "veylance-evidence"
    huggingface_hub_mirror: str = "https://huggingface.co"

    # Evidence window policy
    evidence_pre_roll_sec: int = 10
    evidence_post_roll_sec: int = 10

    # Honest ML weight status flag
    ml_weights_loaded: bool = False

    model_config = SettingsConfigDict(
        env_prefix="VEYLANCE_",
        env_file=".env",
        extra="ignore",
    )


@lru_cache
def get_settings() -> Settings:
    return Settings()
