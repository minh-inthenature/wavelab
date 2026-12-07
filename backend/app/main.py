"""FastAPI application factory and desktop CLI entrypoint for WaveLab."""

import argparse
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
import os
from pathlib import Path
import sys
import time

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
import uvicorn

from app.api.routes.audio import router as audio_router
from app.api.routes.health import router as health_router
from app.api.routes.signals import router as signals_router
from app.api.routes.systems import router as systems_router
from app.api.routes.transforms import router as transforms_router
from app.audio.audio_manager import AudioManager
from app.core.config import BACKEND_ROOT, Settings, get_settings, is_desktop_mode
from app.core.exceptions import register_exception_handlers
from app.core.experiment_store import ExperimentStore
from app.core.preferences_store import PreferencesStore


def _resolve_frontend_dist_dir(explicit_dir: Path | None = None) -> Path | None:
    """Locate the built React SPA directory when running in packaged/desktop mode."""
    candidates: list[Path] = []
    if explicit_dir is not None:
        candidates.append(explicit_dir)

    if is_desktop_mode():
        meipass = getattr(sys, "_MEIPASS", None)
        if meipass:
            candidates.append(Path(meipass) / "frontend_dist")
        exe_dir = Path(sys.executable).resolve().parent
        candidates.append(exe_dir / "frontend_dist")
        candidates.append(exe_dir.parent / "frontend_dist")
        candidates.append(BACKEND_ROOT.parent / "frontend" / "dist")

    for candidate in candidates:
        resolved = candidate.resolve()
        if resolved.is_dir() and (resolved / "index.html").is_file():
            return resolved
    return None


def _mount_frontend_spa(app: FastAPI, dist_dir: Path) -> None:
    """Serve built Vite static assets and React Router SPA fallback without intercepting API/WS."""
    dist_root = dist_dir.resolve()
    index_html = dist_root / "index.html"

    @app.get("/{full_path:path}", include_in_schema=False)
    async def serve_spa(full_path: str) -> FileResponse:
        if full_path in ("api", "ws") or full_path.startswith(("api/", "ws/")):
            raise HTTPException(status_code=404, detail="Not found")

        if full_path:
            candidate = (dist_root / full_path).resolve()
            if candidate.is_relative_to(dist_root) and candidate.is_file():
                return FileResponse(candidate)

        return FileResponse(index_html)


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

    frontend_dist = _resolve_frontend_dist_dir(resolved_settings.frontend_dist_dir)
    if frontend_dist is not None:
        _mount_frontend_spa(app, frontend_dist)

    return app


app = create_app()


def _parse_cli_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Run WaveLab FastAPI backend server.")
    parser.add_argument(
        "--host",
        default=os.environ.get("WAVELAB_HOST", "127.0.0.1"),
        help="Host interface to bind (default: 127.0.0.1)",
    )
    parser.add_argument(
        "--port",
        type=int,
        default=int(os.environ.get("WAVELAB_PORT", "8000")),
        help="TCP port to bind; pass 0 for an OS-assigned free port (default: 8000)",
    )
    parser.add_argument(
        "--frontend-dist",
        type=Path,
        default=None,
        help="Optional path to built React frontend/dist directory to serve from FastAPI",
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> None:
    """CLI entrypoint used by PyInstaller / Electron desktop wrapper."""
    args = _parse_cli_args(argv)
    cli_settings = Settings(
        host=args.host,
        port=args.port,
        frontend_dist_dir=args.frontend_dist,
    )
    server_app = create_app(settings=cli_settings)
    uvicorn.run(
        server_app,
        host=args.host,
        port=args.port,
        log_level="info",
    )


if __name__ == "__main__":
    main()
