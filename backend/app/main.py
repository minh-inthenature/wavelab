"""FastAPI application factory for WaveLab."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
import time

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes.audio import router as audio_router
from app.api.routes.health import router as health_router
from app.api.routes.signals import router as signals_router
from app.api.routes.systems import router as systems_router
from app.api.routes.transforms import router as transforms_router
from app.audio.audio_manager import AudioManager
from app.core.config import Settings, get_settings
from app.core.exceptions import register_exception_handlers
from app.core.experiment_store import ExperimentStore
from app.core.preferences_store import PreferencesStore


def create_app(
    settings: Settings | None = None,
    audio_manager: AudioManager | None = None,
) -> FastAPI:
    """Create and configure a WaveLab FastAPI application instance."""
    resolved_settings = settings or get_settings()
    resolved_audio_manager = audio_manager or AudioManager(
        recordings_dir=resolved_settings.recordings_dir
    )

    @asynccontextmanager
    async def lifespan(app_instance: FastAPI) -> AsyncIterator[None]:
        try:
            yield
        finally:
            app_instance.state.audio_manager.shutdown()

    app = FastAPI(
        title=resolved_settings.app_name,
        version=resolved_settings.app_version,
        description="WaveLab — Digital Signal Processing Studio backend API",
        lifespan=lifespan,
    )

    app.state.settings = resolved_settings
    app.state.preferences_store = PreferencesStore(resolved_settings.state_dir)
    app.state.experiment_store = ExperimentStore(resolved_settings.state_dir)
    app.state.audio_manager = resolved_audio_manager
    app.state.started_monotonic = time.monotonic()

    app.add_middleware(
        CORSMiddleware,
        allow_origins=resolved_settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    register_exception_handlers(app)

    app.include_router(health_router)
    app.include_router(signals_router)
    app.include_router(transforms_router)
    app.include_router(systems_router)
    app.include_router(audio_router)

    return app


app = create_app()
