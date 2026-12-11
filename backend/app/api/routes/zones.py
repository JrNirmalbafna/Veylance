from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.schemas.zone import (
    RestrictedZoneCreate,
    RestrictedZoneResponse,
    RestrictedZoneUpdate,
)
from app.services.zone_service import zone_service

router = APIRouter(prefix="/zones", tags=["Restricted Zones"])


@router.get("", response_model=list[RestrictedZoneResponse])
def list_zones(
    camera_id: str | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> list[RestrictedZoneResponse]:
    return zone_service.list_zones(db, camera_id=camera_id, limit=limit, offset=offset)


@router.post("", response_model=RestrictedZoneResponse, status_code=201)
def create_zone(
    payload: RestrictedZoneCreate, db: Session = Depends(get_db)
) -> RestrictedZoneResponse:
    return zone_service.create_zone(db, payload)


@router.get("/{zone_id}", response_model=RestrictedZoneResponse)
def get_zone(zone_id: str, db: Session = Depends(get_db)) -> RestrictedZoneResponse:
    zone = zone_service.get_zone(db, zone_id)
    if not zone:
        raise HTTPException(status_code=404, detail="Restricted zone not found")
    return zone


@router.patch("/{zone_id}", response_model=RestrictedZoneResponse)
def update_zone(
    zone_id: str,
    payload: RestrictedZoneUpdate,
    db: Session = Depends(get_db),
) -> RestrictedZoneResponse:
    updated = zone_service.update_zone(db, zone_id, payload)
    if not updated:
        raise HTTPException(status_code=404, detail="Restricted zone not found")
    return updated


@router.delete("/{zone_id}", status_code=204)
def delete_zone(zone_id: str, db: Session = Depends(get_db)) -> None:
    if not zone_service.delete_zone(db, zone_id):
        raise HTTPException(status_code=404, detail="Restricted zone not found")
