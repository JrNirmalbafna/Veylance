from app.core.config import get_settings


class StorageService:
    """Object storage abstraction prepared for S3 / MinIO evidence clip persistence."""

    def build_evidence_key(self, incident_id: str) -> str:
        settings = get_settings()
        return f"s3://{settings.s3_evidence_bucket}/evidence/{incident_id}.mp4"


storage_service = StorageService()

