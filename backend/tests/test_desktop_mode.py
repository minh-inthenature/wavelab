"""Tests for desktop user-data directory resolution, CLI parsing, and SPA static serving."""

from pathlib import Path
import sys

from fastapi.testclient import TestClient

from app.core import config
from app.main import _parse_cli_args, create_app


def test_dev_mode_uses_repo_paths(monkeypatch) -> None:
    """Dev mode must preserve local backend/app_state and backend/recordings paths."""
    monkeypatch.delenv("VERCEL", raising=False)
    monkeypatch.delenv("WAVELAB_DESKTOP", raising=False)
    monkeypatch.delattr(sys, "frozen", raising=False)

    settings = config.Settings()
    assert settings.state_dir == config.BACKEND_ROOT / "app_state"
    assert settings.recordings_dir == config.BACKEND_ROOT / "recordings"


def test_desktop_mode_uses_platformdirs_user_data(monkeypatch, tmp_path: Path) -> None:
    """Frozen / desktop mode routes state and recordings into platformdirs WaveLab data dir."""
    fake_user_dir = tmp_path / "WaveLab"
    monkeypatch.delenv("VERCEL", raising=False)
    monkeypatch.setattr(sys, "frozen", True, raising=False)
    monkeypatch.setattr(config, "user_data_dir", lambda *args, **kwargs: str(fake_user_dir))

    settings = config.Settings()
    assert settings.state_dir == fake_user_dir / "app_state"
    assert settings.recordings_dir == fake_user_dir / "recordings"


def test_cli_args_defaults_and_overrides(tmp_path: Path) -> None:
    """CLI parser supports --host, --port (including 0), and --frontend-dist."""
    defaults = _parse_cli_args([])
    assert defaults.host == "127.0.0.1"
    assert defaults.port == 8000
    assert defaults.frontend_dist is None

    custom = _parse_cli_args(
        ["--host", "127.0.0.1", "--port", "0", "--frontend-dist", str(tmp_path)]
    )
    assert custom.host == "127.0.0.1"
    assert custom.port == 0
    assert custom.frontend_dist == tmp_path


def test_packaged_spa_serving_and_api_isolation(tmp_path: Path) -> None:
    """When frontend_dist_dir is supplied, FastAPI serves SPA routes while preserving API 404/200."""
    dist_dir = tmp_path / "frontend_dist"
    assets_dir = dist_dir / "assets"
    assets_dir.mkdir(parents=True)
    (dist_dir / "index.html").write_text("<html><body>WaveLab SPA</body></html>", encoding="utf-8")
    (assets_dir / "app.js").write_text("console.log('wavelab');", encoding="utf-8")

    settings = config.Settings(
        state_dir=tmp_path / "state",
        recordings_dir=tmp_path / "recordings",
        frontend_dist_dir=dist_dir,
    )
    app = create_app(settings=settings)
    client = TestClient(app)

    root_res = client.get("/")
    assert root_res.status_code == 200
    assert "WaveLab SPA" in root_res.text

    spa_route = client.get("/learning-studio/fourier")
    assert spa_route.status_code == 200
    assert "WaveLab SPA" in spa_route.text

    asset_res = client.get("/assets/app.js")
    assert asset_res.status_code == 200
    assert "wavelab" in asset_res.text

    health_res = client.get("/api/health")
    assert health_res.status_code == 200
    assert health_res.json()["status"] == "ok"

    missing_api = client.get("/api/does-not-exist")
    assert missing_api.status_code == 404
