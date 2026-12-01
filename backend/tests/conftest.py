"""Shared pytest fixtures for WaveLab backend tests."""

from collections.abc import Generator
from pathlib import Path

from fastapi.testclient import TestClient
import pytest

from app.core.config import Settings
from app.main import create_app


@pytest.fixture
def client(tmp_path: Path) -> Generator[TestClient, None, None]:
    """Yield an isolated FastAPI TestClient backed by temporary directories."""
    test_settings = Settings(
        state_dir=tmp_path / "app_state",
        recordings_dir=tmp_path / "recordings",
    )
    app = create_app(settings=test_settings)
    with TestClient(app) as test_client:
        yield test_client
