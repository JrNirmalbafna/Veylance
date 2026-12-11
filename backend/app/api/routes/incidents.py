from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.schemas.common import SeverityLevel
from app.schemas.incident import (
    IncidentCreateRequest,
    IncidentResponse,
    IncidentStatus,
    IncidentUpdateRequest,
)
from app.services.incident_service import incident_service

router = APIRouter(prefix="/incidents", tags=["Incidents"])


@router.get("", response_model=list[IncidentResponse])
def list_incidents(
    status: IncidentStatus | None = Query(default=None),
    severity: SeverityLevel | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> list[IncidentResponse]:
    return incident_service.list_incidents(
        db, status=status, severity=severity, limit=limit, offset=offset
    )


@router.post("", response_model=IncidentResponse, status_code=201)
def create_incident(
    payload: IncidentCreateRequest, db: Session = Depends(get_db)
) -> IncidentResponse:
    return incident_service.create_incident(db, payload)


@router.get("/{incident_id}", response_model=IncidentResponse)
def get_incident(incident_id: str, db: Session = Depends(get_db)) -> IncidentResponse:
    incident = incident_service.get_incident(db, incident_id)
    if not incident:
        raise HTTPException(status_code=404, detail="Incident not found")
    return incident


@router.patch("/{incident_id}", response_model=IncidentResponse)
def update_incident(
    incident_id: str,
    payload: IncidentUpdateRequest,
    db: Session = Depends(get_db),
) -> IncidentResponse:
    updated = incident_service.update_incident(db, incident_id, payload)
    if not updated:
        raise HTTPException(status_code=404, detail="Incident not found")
    return updated
