"""Automated DSP, concurrency, and API tests for Real-Time Audio Lab (Phases 4-5)."""

from __future__ import annotations

import math
from pathlib import Path
import queue
import time

from fastapi.testclient import TestClient
import numpy as np
import pytest
import sounddevice as sd

from app.audio.audio_capture import negotiate_input_sample_rate
from app.audio.audio_manager import AudioManager
from app.audio.noise_estimator import NoiseEstimator
from app.audio.spectral_gate import SpectralGateProcessor
from app.core.config import Settings
from app.main import create_app
from app.models.schemas import (
    AudioDeviceInfo,
    AudioDevicesResponse,
    NoiseSuppressionParams,
)


def _process_in_blocks(
    processor: SpectralGateProcessor,
    estimator: NoiseEstimator,
    samples: np.ndarray,
    block_size: int = 512,
) -> np.ndarray:
    outputs: list[np.ndarray] = []
    for start in range(0, samples.size, block_size):
        blk = samples[start : start + block_size]
        proc_blk, _, _ = processor.process_block(blk, estimator)
        outputs.append(proc_blk)
    return np.concatenate(outputs)


def test_cola_stft_unity_reconstruction_continuous() -> None:
    fs = 48000
    n_total = 512 * 24  # 12,288 samples across 24 blocks
    t = np.arange(n_total, dtype=np.float64) / fs
    x = (0.6 * np.sin(2.0 * math.pi * 440.0 * t)).astype(np.float32)

    estimator = NoiseEstimator(sample_rate_hz=fs, fft_size=1024, hop_size=256)
    processor = SpectralGateProcessor(
        sample_rate_hz=fs,
        fft_size=1024,
        hop_size=256,
        params=NoiseSuppressionParams(enabled=False),
    )

    y = _process_in_blocks(processor, estimator, x, block_size=512)
    delay = 1024 - 256  # 768 samples causal lookahead
    err = np.max(np.abs(y[delay:] - x[:-delay]))
    assert err < 1e-5


def test_noise_calibration_and_snr_improvement_on_synthetic_speech() -> None:
    rng = np.random.default_rng(42)
    fs = 48000
    block_size = 512

    # 1.5s background white noise for calibration
    noise_cal = (0.04 * rng.standard_normal(fs * 2)).astype(np.float32)

    # 1.5s harmonic speech-like test signal + amplitude envelope
    n_sig = int(fs * 1.5)
    t = np.arange(n_sig, dtype=np.float64) / fs
    envelope = 0.5 * (1.0 - np.cos(2.0 * math.pi * 2.0 * t))
    clean = (
        0.35
        * envelope
        * (
            0.55 * np.sin(2.0 * math.pi * 220.0 * t)
            + 0.30 * np.sin(2.0 * math.pi * 440.0 * t)
            + 0.20 * np.sin(2.0 * math.pi * 880.0 * t)
            + 0.12 * np.sin(2.0 * math.pi * 1500.0 * t)
        )
    )
    noise_seg = rng.standard_normal(n_sig)
    # Scale noise to produce exact 5.0 dB input SNR
    target_snr_linear = 10.0 ** (5.0 / 10.0)
    clean_power = float(np.mean(clean ** 2))
    noise_seg = noise_seg * math.sqrt(clean_power / (target_snr_linear * float(np.mean(noise_seg ** 2))))
    # Match calibration noise scale to actual noise level
    cal_noise = (rng.standard_normal(fs * 2) * np.std(noise_seg)).astype(np.float32)
    noisy = (clean + noise_seg).astype(np.float32)

    estimator = NoiseEstimator(sample_rate_hz=fs, fft_size=1024, hop_size=256)
    processor = SpectralGateProcessor(
        sample_rate_hz=fs,
        fft_size=1024,
        hop_size=256,
        params=NoiseSuppressionParams(
            enabled=True,
            strength=0.8,
            noise_floor_db=-24.0,
            smoothing=0.6,
            freq_min_hz=60.0,
            freq_max_hz=20000.0,
        ),
    )

    estimator.start_calibration(duration_s=1.5)
    _process_in_blocks(processor, estimator, cal_noise, block_size=block_size)
    assert estimator.get_status().state == "calibrated"

    # Reset processor OLA state cleanly before evaluating noisy speech
    processor.reset_state()
    processed = _process_in_blocks(processor, estimator, noisy, block_size=block_size)

    delay = 1024 - 256
    clean_aligned = clean[:-delay]
    noisy_aligned = noisy[:-delay]
    proc_aligned = processed[delay:]

    input_noise_err = noisy_aligned - clean_aligned
    output_noise_err = proc_aligned - clean_aligned

    input_snr = 10.0 * math.log10(float(np.mean(clean_aligned ** 2)) / float(np.mean(input_noise_err ** 2)))
    output_snr = 10.0 * math.log10(float(np.mean(clean_aligned ** 2)) / float(np.mean(output_noise_err ** 2)))
    corr = float(np.corrcoef(clean_aligned, proc_aligned)[0, 1])

    assert (output_snr - input_snr) > 5.0
    assert corr > 0.85


def test_frequency_band_clamping_and_latency_budget() -> None:
    rng = np.random.default_rng(7)
    fs = 48000
    t = np.arange(512 * 30, dtype=np.float64) / fs

    # 80 Hz tone is below freq_min_hz=300 Hz, so it must pass unattenuated
    tone_80 = (0.3 * np.sin(2.0 * math.pi * 80.0 * t)).astype(np.float32)
    broadband_noise = (0.05 * rng.standard_normal(t.size)).astype(np.float32)

    estimator = NoiseEstimator(sample_rate_hz=fs, fft_size=1024, hop_size=256)
    processor = SpectralGateProcessor(
        sample_rate_hz=fs,
        fft_size=1024,
        hop_size=256,
        params=NoiseSuppressionParams(
            enabled=True,
            strength=0.9,
            noise_floor_db=-30.0,
            freq_min_hz=300.0,
            freq_max_hz=6000.0,
        ),
    )

    estimator.start_calibration(duration_s=0.25)
    _process_in_blocks(processor, estimator, broadband_noise, block_size=512)
    assert estimator.get_status().state == "calibrated"

    processor.reset_state()
    out_80 = _process_in_blocks(processor, estimator, tone_80, block_size=512)
    delay = 768
    steady_start = delay + 1024
    assert np.max(np.abs(out_80[steady_start:] - tone_80[steady_start - delay : -delay])) < 1e-3

    # Measure processing speed on 100 blocks of 512 samples @ 48 kHz (10.67 ms budget)
    bench_blocks = [rng.standard_normal(512).astype(np.float32) * 0.1 for _ in range(100)]
    start = time.perf_counter()
    for blk in bench_blocks:
        processor.process_block(blk, estimator)
    avg_ms = (time.perf_counter() - start) * 1000.0 / 100.0
    assert avg_ms < 5.0


def test_sample_rate_fallback_negotiation(monkeypatch: pytest.MonkeyPatch) -> None:
    def fake_query_devices(device=None, kind=None):
        return {"name": "Mock Mic", "default_samplerate": 44100.0}

    def fake_check_input(device=None, channels=1, dtype="float32", samplerate=48000):
        if samplerate == 48000:
            raise sd.PortAudioError("Invalid sample rate")

    monkeypatch.setattr("app.audio.audio_capture.sd.query_devices", fake_query_devices)
    monkeypatch.setattr("app.audio.audio_capture.sd.check_input_settings", fake_check_input)

    resolved_sr, fallback_used = negotiate_input_sample_rate(0, 48000)
    assert resolved_sr == 44100
    assert fallback_used is True


class _SyntheticCapture:
    def __init__(self, fail_after_blocks: int | None = None) -> None:
        self._q: queue.Queue[np.ndarray] = queue.Queue()
        self._running = False
        self._fail_after = fail_after_blocks
        self._sent = 0
        self.input_overflows = 0

    def start(self, device_id: int | None, sample_rate_hz: int, block_size: int) -> None:
        self._running = True
        t = np.arange(block_size, dtype=np.float64) / float(sample_rate_hz)
        tone = (0.2 * np.sin(2.0 * math.pi * 440.0 * t)).astype(np.float32)
        for _ in range(25):
            self._q.put(tone.copy())

    def read_block(self, timeout: float = 0.05) -> np.ndarray | None:
        if self._fail_after is not None and self._sent >= self._fail_after:
            raise RuntimeError("Simulated microphone disconnected")
        try:
            blk = self._q.get(timeout=timeout)
            self._sent += 1
            return blk
        except queue.Empty:
            return None

    def stop(self) -> None:
        self._running = False


class _SyntheticOutput:
    def __init__(self) -> None:
        self.blocks_received = 0
        self.output_underflows = 0

    def start(self, device_id: int | None, sample_rate_hz: int, block_size: int) -> None:
        self.blocks_received = 0

    def push_block(self, block: np.ndarray) -> None:
        self.blocks_received += 1

    def stop(self) -> None:
        pass


def test_audio_manager_lifecycle_api_and_disconnect_recovery(tmp_path: Path) -> None:
    fake_devices = AudioDevicesResponse(
        available=True,
        input_devices=[
            AudioDeviceInfo(
                id=0,
                name="Synthetic Mic",
                max_input_channels=1,
                max_output_channels=0,
                default_samplerate=48000.0,
                hostapi_name="ALSA",
                is_default_input=True,
                is_default_output=False,
            )
        ],
        output_devices=[
            AudioDeviceInfo(
                id=1,
                name="Synthetic Headphones",
                max_input_channels=0,
                max_output_channels=2,
                default_samplerate=48000.0,
                hostapi_name="ALSA",
                is_default_input=False,
                is_default_output=True,
            )
        ],
        default_input_id=0,
        default_output_id=1,
    )

    out_sink = _SyntheticOutput()
    manager = AudioManager(
        capture_factory=lambda: _SyntheticCapture(),
        output_factory=lambda: out_sink,
        device_enumerator=lambda: fake_devices,
        rate_negotiator=lambda _dev, sr: (sr, False),
    )

    app = create_app(
        settings=Settings(state_dir=tmp_path / "state", recordings_dir=tmp_path / "rec"),
        audio_manager=manager,
    )

    with TestClient(app) as client:
        devs = client.get("/api/audio/devices")
        assert devs.status_code == 200
        assert devs.json()["input_devices"][0]["name"] == "Synthetic Mic"

        started = client.post(
            "/api/audio/start",
            json={"input_device_id": 0, "sample_rate_hz": 48000, "block_size": 512},
        )
        assert started.status_code == 200
        assert started.json()["running"] is True
        assert started.json()["monitoring"]["enabled"] is False  # Opt-in safeguard

        cal = client.post("/api/audio/calibrate", json={"duration_s": 0.5})
        assert cal.status_code == 200

        # Wait briefly for worker thread to consume synthetic blocks
        deadline = time.monotonic() + 2.0
        while time.monotonic() < deadline:
            st = client.get("/api/audio/status").json()
            if st["metrics"]["frames_processed"] >= 10:
                break
            time.sleep(0.02)

        assert client.get("/api/audio/status").json()["metrics"]["frames_processed"] >= 10

        params_res = client.put(
            "/api/audio/params",
            json={
                "enabled": True,
                "strength": 0.85,
                "noise_floor_db": -28.0,
                "smoothing": 0.7,
                "freq_min_hz": 100.0,
                "freq_max_hz": 7000.0,
            },
        )
        assert params_res.status_code == 200
        assert params_res.json()["suppression"]["strength"] == 0.85

        mon_res = client.put(
            "/api/audio/monitoring",
            json={"enabled": True, "output_device_id": 1, "volume": 0.8, "muted": False},
        )
        assert mon_res.status_code == 200
        assert mon_res.json()["monitoring"]["enabled"] is True

        with client.websocket_connect("/ws/audio/stream") as ws:
            frame = ws.receive_json()
            assert frame["type"] == "telemetry"
            assert frame["status"]["running"] is True
            assert len(frame["original_waveform"]) == 256
            assert len(frame["processed_spectrum_db"]) == 64

        stopped = client.post("/api/audio/stop")
        assert stopped.status_code == 200
        assert stopped.json()["running"] is False

        reset_cal = client.post("/api/audio/calibrate/reset")
        assert reset_cal.status_code == 200
        assert reset_cal.json()["state"] == "uncalibrated"

    # Device disconnection error handling test
    failing_manager = AudioManager(
        capture_factory=lambda: _SyntheticCapture(fail_after_blocks=3),
        output_factory=lambda: _SyntheticOutput(),
        device_enumerator=lambda: fake_devices,
        rate_negotiator=lambda _dev, sr: (sr, False),
    )
    failing_app = create_app(
        settings=Settings(state_dir=tmp_path / "state2", recordings_dir=tmp_path / "rec2"),
        audio_manager=failing_manager,
    )
    with TestClient(failing_app) as fail_client:
        fail_client.post("/api/audio/start", json={"sample_rate_hz": 48000, "block_size": 512})
        deadline = time.monotonic() + 2.0
        while time.monotonic() < deadline:
            st = fail_client.get("/api/audio/status").json()
            if not st["running"] and st["last_error"]:
                break
            time.sleep(0.02)
        st = fail_client.get("/api/audio/status").json()
        assert st["running"] is False
        assert "disconnected" in (st["last_error"] or "").lower()
