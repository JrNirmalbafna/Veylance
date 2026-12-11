from fastapi import APIRouter
from app.api.routes import (
    health,
    incidents,
    inference,
    investigations,
    mlops,
    search,
    videos,
    zones,
)

api_router = APIRouter()
api_router.include_router(health.router)
api_router.include_router(inference.router)
api_router.include_router(search.router)
api_router.include_router(investigations.router)
api_router.include_router(incidents.router)
api_router.include_router(zones.router)
api_router.include_router(videos.router)
api_router.include_router(mlops.router)
