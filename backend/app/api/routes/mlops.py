from fastapi import APIRouter
from app.schemas.mlops import ModelRegistryItem, QdrantCollectionSchema
from app.services.mlops_service import mlops_service

router = APIRouter(prefix="/mlops", tags=["MLOps"])


@router.get("/models", response_model=list[ModelRegistryItem])
def list_models() -> list[ModelRegistryItem]:
    return mlops_service.list_models()


@router.get("/collections", response_model=list[QdrantCollectionSchema])
def list_collections() -> list[QdrantCollectionSchema]:
    return mlops_service.list_collections()

