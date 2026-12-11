import uuid
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.models.entities import RestrictedZone
from app.schemas.common import BoundingBoxSchema
from app.schemas.zone import RestrictedZoneCreate, RestrictedZoneResponse, RestrictedZoneUpdate


def _to_response(zone: RestrictedZone) -> RestrictedZoneResponse:
    return RestrictedZoneResponse(
        id=zone.id,
        name=zone.name,
        camera_id=zone.camera_id,
        bbox=BoundingBoxSchema(
            x=zone.bbox_x,
            y=zone.bbox_y,
            width=zone.bbox_width,
            height=zone.bbox_height,
        ),
        active=zone.active,
        severity=zone.severity,  # type: ignore[arg-type]
        color=zone.color,
        created_at=zone.created_at,
    )


class ZoneService:
    """SQLAlchemy-backed CRUD service for restricted surveillance zones."""

    def list_zones(
        self,
        db: Session,
        camera_id: str | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> list[RestrictedZoneResponse]:
        stmt = select(RestrictedZone).order_by(RestrictedZone.created_at.desc())
        if camera_id:
            stmt = stmt.where(RestrictedZone.camera_id == camera_id)
        stmt = stmt.offset(offset).limit(limit)
        return [_to_response(z) for z in db.scalars(stmt).all()]

    def get_zone(self, db: Session, zone_id: str) -> RestrictedZoneResponse | None:
        zone = db.scalar(select(RestrictedZone).where(RestrictedZone.id == zone_id))
        return _to_response(zone) if zone else None

    def create_zone(self, db: Session, payload: RestrictedZoneCreate) -> RestrictedZoneResponse:
        zone = RestrictedZone(
            id=f"zone-{uuid.uuid4().hex[:8]}",
            name=payload.name,
            camera_id=payload.camera_id,
            bbox_x=payload.bbox.x,
            bbox_y=payload.bbox.y,
            bbox_width=payload.bbox.width,
            bbox_height=payload.bbox.height,
            active=payload.active,
            severity=payload.severity,
            color=payload.color,
        )
        db.add(zone)
        db.commit()
        db.refresh(zone)
        return _to_response(zone)

    def update_zone(
        self, db: Session, zone_id: str, payload: RestrictedZoneUpdate
    ) -> RestrictedZoneResponse | None:
        zone = db.scalar(select(RestrictedZone).where(RestrictedZone.id == zone_id))
        if not zone:
            return None
        if payload.name is not None:
            zone.name = payload.name
        if payload.active is not None:
            zone.active = payload.active
        if payload.severity is not None:
            zone.severity = payload.severity
        if payload.bbox is not None:
            zone.bbox_x = payload.bbox.x
            zone.bbox_y = payload.bbox.y
            zone.bbox_width = payload.bbox.width
            zone.bbox_height = payload.bbox.height
        db.commit()
        db.refresh(zone)
        return _to_response(zone)

    def delete_zone(self, db: Session, zone_id: str) -> bool:
        zone = db.scalar(select(RestrictedZone).where(RestrictedZone.id == zone_id))
        if not zone:
            return False
        db.delete(zone)
        db.commit()
        return True


zone_service = ZoneService()
