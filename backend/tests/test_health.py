"""Tests for Phases 1-6 foundation API endpoints and experiment store."""

from fastapi.testclient import TestClient
import pytest


def test_health_endpoint(client: TestClient) -> None:
    response = client.get("/api/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ok"
    assert data["app"] == "WaveLab"
    assert data["version"] == "1.0.0"
    assert data["phase"] == 7
    assert isinstance(data["uptime_seconds"], float)
    assert data["uptime_seconds"] >= 0.0
    assert data["timestamp_utc"]


def test_system_info_endpoint(client: TestClient) -> None:
    response = client.get("/api/system/info")
    assert response.status_code == 200
    data = response.json()
    assert data["app"] == "WaveLab"
    assert data["version"] == "1.0.0"
    assert data["phase"] == 7
    assert data["platform"]

    libraries = data["libraries"]
    for key in ("python", "fastapi", "numpy", "scipy", "sympy", "sounddevice", "soundfile"):
        assert key in libraries
        assert isinstance(libraries[key], str)
        assert len(libraries[key]) > 0

    audio = data["audio_subsystem"]
    assert isinstance(audio["available"], bool)
    assert isinstance(audio["input_device_count"], int)
    assert isinstance(audio["output_device_count"], int)
    assert "_InputOutputPair" not in (audio.get("error") or "")
    if audio["available"]:
        assert audio["portaudio_version"]
    assert len(data["modules"]) >= 1

    by_id = {m["id"]: m for m in data["modules"]}
    assert by_id["signal-generator"]["status"] == "ready"
    assert by_id["fourier"]["status"] == "ready"
    assert by_id["symbolic-transforms"]["status"] == "ready"
    assert by_id["convolution-lti"]["status"] == "ready"
    assert by_id["audio-acquisition"]["status"] == "ready"
    assert by_id["noise-suppression"]["status"] == "ready"
    assert by_id["recording-export"]["status"] == "ready"


def test_dashboard_overview_and_experiments_lifecycle(client: TestClient) -> None:
    response = client.get("/api/dashboard/overview")
    assert response.status_code == 200
    data = response.json()
    assert data["phase"] == 7
    assert data["recent_experiments"] == []
    assert data["recent_recordings"] == []
    assert "audio_subsystem" in data
    assert len(data["modules"]) >= 1

    created = client.post(
        "/api/experiments",
        json={"title": "Dual Sine 5Hz + 10Hz", "module": "Signal Generator"},
    )
    assert created.status_code == 201
    entry = created.json()
    assert entry["title"] == "Dual Sine 5Hz + 10Hz"
    assert entry["module"] == "Signal Generator"
    assert entry["id"]

    overview_after = client.get("/api/dashboard/overview").json()
    assert len(overview_after["recent_experiments"]) == 1
    assert overview_after["recent_experiments"][0]["id"] == entry["id"]

    cleared = client.delete("/api/experiments")
    assert cleared.status_code == 200
    assert cleared.json() == {"cleared": True}
    assert client.get("/api/dashboard/overview").json()["recent_experiments"] == []


def test_phase2_and_phase3_module_status_endpoints(client: TestClient) -> None:
    sig_status = client.get("/api/signals/status")
    assert sig_status.status_code == 200
    assert sig_status.json()["implemented"] is True

    tx_status = client.get("/api/transforms/status")
    assert tx_status.status_code == 200
    assert tx_status.json()["implemented"] is True
    assert "POST /api/transforms/laplace" in tx_status.json()["implemented_endpoints"]
    assert "POST /api/transforms/z-transform" in tx_status.json()["implemented_endpoints"]

    sys_status = client.get("/api/systems/status")
    assert sys_status.status_code == 200
    assert sys_status.json()["implemented"] is True
    assert "POST /api/systems/convolution" in sys_status.json()["endpoints"]

    audio_status = client.get("/api/audio/status")
    assert audio_status.status_code == 200
    assert audio_status.json()["running"] is False


def test_settings_lifecycle(client: TestClient) -> None:
    initial = client.get("/api/settings")
    assert initial.status_code == 200
    defaults = initial.json()
    assert defaults["default_sample_rate_hz"] == 1000
    assert defaults["default_fft_size"] == 1024
    assert defaults["audio_target_sample_rate_hz"] == 48000

    updated_payload = {
        **defaults,
        "default_sample_rate_hz": 4000,
        "default_fft_size": 2048,
        "default_window_function": "blackman",
        "audio_target_sample_rate_hz": 44100,
        "audio_block_size": 512,
        "show_plot_grid": False,
    }
    put_res = client.put("/api/settings", json=updated_payload)
    assert put_res.status_code == 200
    assert put_res.json()["default_fft_size"] == 2048
    assert put_res.json()["show_plot_grid"] is False

    persisted = client.get("/api/settings")
    assert persisted.status_code == 200
    assert persisted.json() == updated_payload

    reset_res = client.post("/api/settings/reset")
    assert reset_res.status_code == 200
    assert reset_res.json() == defaults


@pytest.mark.parametrize(
    "bad_override",
    [
        {"default_fft_size": 500},
        {"default_fft_size": 32},
        {"default_sample_rate_hz": 50},
        {"default_sample_rate_hz": 500000},
        {"default_signal_duration_s": 0.0},
        {"audio_target_sample_rate_hz": 12345},
        {"audio_block_size": 300},
    ],
)
def test_settings_validation_rejects_invalid_values(
    client: TestClient,
    bad_override: dict[str, object],
) -> None:
    defaults = client.get("/api/settings").json()
    response = client.put("/api/settings", json={**defaults, **bad_override})
    assert response.status_code == 422


def test_audio_websocket_telemetry_stream(client: TestClient) -> None:
    with client.websocket_connect("/ws/audio/stream") as websocket:
        msg = websocket.receive_json()
        assert msg["type"] == "telemetry"
        assert msg["status"]["running"] is False
        assert msg["status"]["recording"]["recording"] is False
        assert len(msg["original_waveform"]) == 256
        assert len(msg["processed_waveform"]) == 256
        assert len(msg["spectrum_frequencies_hz"]) == 64
