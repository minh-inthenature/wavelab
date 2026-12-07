"""Application configuration settings for WaveLab backend."""

from functools import lru_cache
import os
from pathlib import Path
import sys

from platformdirs import user_data_dir
from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_ROOT = Path(__file__).resolve().parents[2]
APP_NAME = "WaveLab"


def is_desktop_mode() -> bool:
    """Return True when running as a PyInstaller frozen binary or Electron desktop app."""
    return bool(getattr(sys, "frozen", False)) or os.environ.get("WAVELAB_DESKTOP") == "1"


def _desktop_user_data_root() -> Path:
    """Return OS-standard writable user data directory.

    - Windows: %APPDATA%\\WaveLab (roaming=True)
    - Ubuntu/Linux: ~/.local/share/WaveLab
    - macOS: ~/Library/Application Support/WaveLab
    """
    return Path(user_data_dir(APP_NAME, appauthor=False, roaming=True))


def _default_state_dir() -> Path:
    if os.environ.get("VERCEL"):
        return Path("/tmp/wavelab/app_state")
    if is_desktop_mode():
        return _desktop_user_data_root() / "app_state"
    return BACKEND_ROOT / "app_state"


def _default_recordings_dir() -> Path:
    if os.environ.get("VERCEL"):
        return Path("/tmp/wavelab/recordings")
    if is_desktop_mode():
        return _desktop_user_data_root() / "recordings"
    return BACKEND_ROOT / "recordings"


class Settings(BaseSettings):
    """Runtime settings for the WaveLab FastAPI service."""

    model_config = SettingsConfigDict(
        env_prefix="WAVELAB_",
        extra="ignore",
    )

    app_name: str = APP_NAME
    app_version: str = "1.0.0"
    current_phase: int = 7
    host: str = "127.0.0.1"
    port: int = 8000
    cors_origins: list[str] = Field(
        default_factory=lambda: [
            "http://localhost:5173",
            "http://127.0.0.1:5173",
        ]
    )
    state_dir: Path = Field(default_factory=_default_state_dir)
    recordings_dir: Path = Field(default_factory=_default_recordings_dir)
    frontend_dist_dir: Path | None = None


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached default application settings."""
    return Settings()
