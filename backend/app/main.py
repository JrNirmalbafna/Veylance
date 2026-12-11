from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.api.router import api_router
from app.core.config import get_settings
from app.core.database import Base, SessionLocal, engine
from app.core.logging import configure_logging
from app.core.seed import seed_database


def create_app(init_db_on_startup: bool = True) -> FastAPI:
    settings = get_settings()
    configure_logging()

    @asynccontextmanager
    async def scoped_lifespan(_app: FastAPI):
        if init_db_on_startup:
            Base.metadata.create_all(bind=engine)
            if settings.auto_seed_demo_data:
                with SessionLocal() as db:
                    seed_database(db)
        yield

    app = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        description="Multimodal Video Intelligence & Incident Investigation Platform API",
        lifespan=scoped_lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.include_router(api_router, prefix=settings.api_v1_prefix)
    return app


app = create_app()
