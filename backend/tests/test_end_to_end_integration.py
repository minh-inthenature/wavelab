"""Cross-module end-to-end integration tests for WaveLab Release 1.0.0."""

from __future__ import annotations

import math
from pathlib import Path
import time

from fastapi.testclient import TestClient
import numpy as np
import soundfile as sf

from app.audio.audio_manager import AudioManager
from app.core.config import Settings
from app.main import create_app
from app.models.schemas import AudioDeviceInfo, AudioDevicesResponse


class _SteadyNoiseCapture:
    """Synthetic mono audio stream alternating stationary noise and speech-like tone."""

    def __init__(self) -> None:
        self._running = False
        self._sr = 48000
        self._block_size = 512
        self._cursor = 0
        self._rng = np.random.default_rng(2026)
        self.input_overflows = 0

    def start(self, device_id: int | None, sample_rate_hz: int, block_size: int) -> None:
        self._sr = sample_rate_hz
        self._block_size = block_size
        self._cursor = 0
        self._running = True

    def read_block(self, timeout: float = 0.05) -> np.ndarray | None:
        if not self._running:
            time.sleep(min(timeout, 0.01))
            return None
        time.sleep(0.002)
        idx = np.arange(self._cursor, self._cursor + self._block_size, dtype=np.float64)
        self._cursor += self._block_size
        tone = 0.20 * np.sin(2.0 * math.pi * 440.0 * idx / float(self._sr))
        noise = 0.02 * self._rng.standard_normal(self._block_size)
        return (tone + noise).astype(np.float32)

    def stop(self) -> None:
        self._running = False


class _NullOutput:
    def __init__(self) -> None:
        self.output_underflows = 0

    def start(self, device_id: int | None, sample_rate_hz: int, block_size: int) -> None:
        pass

    def push_block(self, block: np.ndarray) -> None:
        pass

    def stop(self) -> None:
        pass


def test_openapi_schema_lists_all_wavelab_routes(client: TestClient) -> None:
    res = client.get("/openapi.json")
    assert res.status_code == 200
    paths = set(res.json()["paths"].keys())

    expected_paths = {
        "/api/health",
        "/api/system/info",
        "/api/dashboard/overview",
        "/api/settings",
        "/api/settings/reset",
        "/api/experiments",
        "/api/signals/generate",
        "/api/signals/operate",
        "/api/transforms/fft",
        "/api/transforms/laplace",
        "/api/transforms/z-transform",
        "/api/systems/convolution",
        "/api/systems/lti",
        "/api/systems/sampling",
        "/api/audio/status",
        "/api/audio/devices",
        "/api/audio/start",
        "/api/audio/stop",
        "/api/audio/params",
        "/api/audio/monitoring",
        "/api/audio/calibrate",
        "/api/audio/calibrate/reset",
        "/api/audio/record/start",
        "/api/audio/record/stop",
        "/api/audio/recordings",
        "/api/audio/recordings/{filename}",
    }
    assert expected_paths.issubset(paths)


def test_module_a_cross_module_mathematical_consistency(client: TestClient) -> None:
    # 1. Signal Generator -> raw samples -> Windowed FFT cross-check + Parseval energy identity
    gen_res = client.post(
        "/api/signals/generate",
        json={
            "components": [
                {"id": "c1", "type": "sine", "amplitude": 1.5, "frequency_hz": 50.0},
                {"id": "c2", "type": "sine", "amplitude": 0.8, "frequency_hz": 120.0},
            ],
            "sampling_rate_hz": 1000.0,
            "duration_s": 1.0,
        },
    )
    assert gen_res.status_code == 200
    samples = gen_res.json()["discrete_values"]

    fft_res = client.post(
        "/api/transforms/fft",
        json={
            "samples": samples,
            "sampling_rate_hz": 1000.0,
            "window": "hann",
            "fft_size": 1024,
        },
    )
    assert fft_res.status_code == 200
    fft_data = fft_res.json()
    peak_freqs = sorted(p["frequency_hz"] for p in fft_data["dominant_peaks"][:2])
    assert abs(peak_freqs[0] - 50.0) <= 1.0
    assert abs(peak_freqs[1] - 120.0) <= 1.0

    x_w = np.asarray(fft_data["windowed_values"], dtype=np.float64)
    n_fft = int(fft_data["metrics"]["fft_size"])
    time_energy = float(np.sum(np.abs(x_w) ** 2))
    freq_energy = float(np.sum(np.abs(np.fft.fft(x_w, n=n_fft)) ** 2)) / float(n_fft)
    rel_err = abs(time_energy - freq_energy) / max(time_energy, 1e-12)
    assert rel_err < 1e-6

    # 2. LTI step response matches discrete convolution of h[n] with u[n]
    lti_res = client.post(
        "/api/systems/lti",
        json={
            "system_preset": "moving_average",
            "input_preset": "unit_step",
            "ma_order": 4,
            "impulse_length": 8,
            "input_length": 12,
        },
    )
    assert lti_res.status_code == 200
    lti_data = lti_res.json()

    conv_res = client.post(
        "/api/systems/convolution",
        json={
            "x_values": [1.0] * 8,
            "x_start": 0,
            "h_values": lti_data["h_values"],
            "h_start": 0,
        },
    )
    assert conv_res.status_code == 200
    conv_y = conv_res.json()["y_values"]
    n_h = len(lti_data["h_values"])
    assert np.allclose(lti_data["step_values"], conv_y[:n_h], atol=1e-9)
    assert np.allclose(lti_data["y_values"][:8], conv_y[:8], atol=1e-9)

    # 3. Laplace, Z-transform, and Sampling & Aliasing sanity checks
    lap = client.post("/api/transforms/laplace", json={"expression": "exp(-2*t)", "direction": "forward"})
    assert lap.status_code == 200
    assert lap.json()["symbolic_result"] == "1/(s + 2)"

    zt = client.post(
        "/api/transforms/z-transform",
        json={"mode": "inverse", "expression": "z/(z - 0.5)", "preview_length": 8},
    )
    assert zt.status_code == 200
    assert zt.json()["is_bibo_stable"] is True
    assert np.allclose(zt.json()["sequence_values"][:4], [1.0, 0.5, 0.25, 0.125], atol=1e-9)

    aliased = client.post(
        "/api/systems/sampling",
        json={"signal_frequency_hz": 45.0, "sampling_rate_hz": 60.0, "duration_s": 0.5},
    )
    assert aliased.status_code == 200
    assert aliased.json()["is_aliased"] is True
    assert math.isclose(aliased.json()["apparent_frequency_hz"], 15.0, abs_tol=1e-9)
    assert aliased.json()["phase_inverted"] is True

    oversampled = client.post(
        "/api/systems/sampling",
        json={"signal_frequency_hz": 5.0, "sampling_rate_hz": 50.0, "duration_s": 0.5},
    )
    assert oversampled.status_code == 200
    assert oversampled.json()["is_aliased"] is False
    assert oversampled.json()["reconstruction_rmse"] < 0.05


def test_module_b_full_pipeline_calibration_recording_export_and_cleanup(tmp_path: Path) -> None:
    rec_dir = tmp_path / "recordings"
    fake_devices = AudioDevicesResponse(
        available=True,
        input_devices=[
            AudioDeviceInfo(
                id=0,
                name="E2E Studio Mic",
                max_input_channels=1,
                max_output_channels=0,
                default_samplerate=48000.0,
                hostapi_name="ALSA",
                is_default_input=True,
                is_default_output=False,
            )
        ],
        output_devices=[],
        default_input_id=0,
        default_output_id=None,
    )
    manager = AudioManager(
        capture_factory=lambda: _SteadyNoiseCapture(),
        output_factory=lambda: _NullOutput(),
        device_enumerator=lambda: fake_devices,
        rate_negotiator=lambda _dev, sr: (sr, False),
        recordings_dir=rec_dir,
    )
    app = create_app(
        settings=Settings(state_dir=tmp_path / "state", recordings_dir=rec_dir),
        audio_manager=manager,
    )

    with TestClient(app) as client:
        assert client.post(
            "/api/audio/start",
            json={"input_device_id": 0, "sample_rate_hz": 48000, "block_size": 512},
        ).status_code == 200

        cal = client.post("/api/audio/calibrate", json={"duration_s": 0.5})
        assert cal.status_code == 200

        deadline = time.monotonic() + 3.0
        while time.monotonic() < deadline:
            if client.get("/api/audio/status").json()["calibration"]["state"] == "calibrated":
                break
            time.sleep(0.02)
        assert client.get("/api/audio/status").json()["calibration"]["state"] == "calibrated"

        assert client.put(
            "/api/audio/params",
            json={
                "enabled": True,
                "strength": 0.75,
                "noise_floor_db": -24.0,
                "smoothing": 0.65,
                "freq_min_hz": 60.0,
                "freq_max_hz": 20000.0,
            },
        ).status_code == 200

        rec_start = client.post(
            "/api/audio/record/start",
            json={"record_original": True, "record_processed": True, "subtype": "PCM_16", "label": "e2e"},
        )
        assert rec_start.status_code == 200
        orig_name = rec_start.json()["original_filename"]
        proc_name = rec_start.json()["processed_filename"]
        assert orig_name and proc_name

        deadline = time.monotonic() + 2.0
        while time.monotonic() < deadline:
            if client.get("/api/audio/status").json()["recording"]["frames_written"] >= 512 * 10:
                break
            time.sleep(0.02)
        assert client.get("/api/audio/status").json()["recording"]["frames_written"] >= 512 * 10

        # Auto-finalization via capture stop
        stopped = client.post("/api/audio/stop")
        assert stopped.status_code == 200
        assert stopped.json()["running"] is False
        assert stopped.json()["recording"]["recording"] is False

        listed = client.get("/api/audio/recordings").json()["recordings"]
        ov_listed = client.get("/api/dashboard/overview").json()["recent_recordings"]
        assert {r["filename"] for r in listed} == {orig_name, proc_name}
        assert {r["filename"] for r in ov_listed} == {orig_name, proc_name}

        for name in (orig_name, proc_name):
            dl = client.get(f"/api/audio/recordings/{name}?download=1")
            assert dl.status_code == 200
            assert dl.headers["content-type"].startswith("audio/wav")
            assert dl.content[:4] == b"RIFF"

            samples, sr = sf.read(str(rec_dir / name), dtype="float32")
            assert sr == 48000
            assert samples.size >= 512 * 10
            assert bool(np.all(np.isfinite(samples)))

            assert client.delete(f"/api/audio/recordings/{name}").status_code == 200

        assert client.get("/api/audio/recordings").json()["recordings"] == []


def test_module_independence_and_settings_persistence(client: TestClient) -> None:
    audio_before = client.get("/api/audio/status").json()

    saved = client.post(
        "/api/experiments",
        json={"title": "E2E Verification Experiment", "module": "Fourier Transform"},
    )
    assert saved.status_code == 201
    assert client.get("/api/audio/status").json() == audio_before

    cleared = client.delete("/api/experiments")
    assert cleared.status_code == 200
    assert client.get("/api/audio/status").json() == audio_before

    defaults = client.get("/api/settings").json()
    modified = {
        **defaults,
        "default_sample_rate_hz": 2000,
        "default_fft_size": 2048,
        "show_plot_grid": False,
    }
    assert client.put("/api/settings", json=modified).status_code == 200
    assert client.get("/api/settings").json() == modified
    assert client.post("/api/settings/reset").json() == defaults
