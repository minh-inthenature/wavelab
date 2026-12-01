"""Automated tests for Phase 6 dual-stream WAV recording, export, security, and memory stability."""

from __future__ import annotations

import math
from pathlib import Path
import time
import tracemalloc

from fastapi.testclient import TestClient
import numpy as np
import pytest
import soundfile as sf

from app.audio.audio_manager import AudioManager
from app.audio.noise_estimator import NoiseEstimator
from app.audio.recorder import AudioRecorder, resolve_recording_path
from app.audio.spectral_gate import SpectralGateProcessor
from app.core.config import Settings
from app.core.exceptions import InvalidParameterError, WaveLabError
from app.main import create_app
from app.models.schemas import AudioDeviceInfo, AudioDevicesResponse, NoiseSuppressionParams


class _ContinuousSyntheticCapture:
    """Deterministic synthetic audio source delivering mono 48 kHz blocks on demand."""

    def __init__(self) -> None:
        self._running = False
        self._sr = 48000
        self._block_size = 512
        self._sample_cursor = 0
        self.input_overflows = 0

    def start(self, device_id: int | None, sample_rate_hz: int, block_size: int) -> None:
        self._sr = sample_rate_hz
        self._block_size = block_size
        self._sample_cursor = 0
        self._running = True

    def read_block(self, timeout: float = 0.05) -> np.ndarray | None:
        if not self._running:
            time.sleep(min(timeout, 0.01))
            return None
        time.sleep(0.003)
        idx = np.arange(self._sample_cursor, self._sample_cursor + self._block_size, dtype=np.float64)
        self._sample_cursor += self._block_size
        return (0.25 * np.sin(2.0 * math.pi * 440.0 * idx / float(self._sr))).astype(np.float32)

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


def _build_test_app(tmp_path: Path) -> tuple[Path, AudioManager, TestClient]:
    rec_dir = tmp_path / "recordings"
    fake_devices = AudioDevicesResponse(
        available=True,
        input_devices=[
            AudioDeviceInfo(
                id=0,
                name="Synthetic Studio Mic",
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
        capture_factory=lambda: _ContinuousSyntheticCapture(),
        output_factory=lambda: _NullOutput(),
        device_enumerator=lambda: fake_devices,
        rate_negotiator=lambda _dev, sr: (sr, False),
        recordings_dir=rec_dir,
    )
    app = create_app(
        settings=Settings(state_dir=tmp_path / "state", recordings_dir=rec_dir),
        audio_manager=manager,
    )
    return rec_dir, manager, TestClient(app)


def test_dual_stream_wav_recording_export_and_delete(tmp_path: Path) -> None:
    rec_dir, _manager, client = _build_test_app(tmp_path)
    with client:
        assert client.post(
            "/api/audio/start",
            json={"input_device_id": 0, "sample_rate_hz": 48000, "block_size": 512},
        ).status_code == 200

        rec_start = client.post(
            "/api/audio/record/start",
            json={
                "record_original": True,
                "record_processed": True,
                "subtype": "PCM_16",
                "label": "desk test",
            },
        )
        assert rec_start.status_code == 200
        started_payload = rec_start.json()
        assert started_payload["recording"] is True
        orig_name = started_payload["original_filename"]
        proc_name = started_payload["processed_filename"]
        assert orig_name and orig_name.endswith("_desk_test_original.wav")
        assert proc_name and proc_name.endswith("_desk_test_processed.wav")

        # Wait for genuine recorded frames from worker -> writer thread
        deadline = time.monotonic() + 2.0
        while time.monotonic() < deadline:
            st = client.get("/api/audio/status").json()
            if st["recording"]["frames_written"] >= 512 * 12:
                break
            time.sleep(0.02)

        assert client.get("/api/audio/status").json()["recording"]["frames_written"] >= 512 * 12

        rec_stop = client.post("/api/audio/record/stop")
        assert rec_stop.status_code == 200
        stop_data = rec_stop.json()
        assert stop_data["recording"]["recording"] is False
        assert len(stop_data["files"]) == 2

        for summary in stop_data["files"]:
            wav_path = rec_dir / summary["filename"]
            assert wav_path.is_file()
            info = sf.info(str(wav_path))
            assert info.samplerate == 48000
            assert info.channels == 1
            assert info.subtype == "PCM_16"
            assert info.frames > 0
            data, sr = sf.read(str(wav_path), dtype="float32")
            assert sr == 48000
            assert data.size == info.frames
            assert bool(np.all(np.isfinite(data)))
            assert (summary["duration_seconds"] or 0.0) > 0.0

        # Listed in both Audio Lab recordings endpoint and Dashboard overview
        listed = client.get("/api/audio/recordings")
        assert listed.status_code == 200
        names = {item["filename"] for item in listed.json()["recordings"]}
        assert orig_name in names
        assert proc_name in names

        overview = client.get("/api/dashboard/overview").json()
        ov_names = {item["filename"] for item in overview["recent_recordings"]}
        assert orig_name in ov_names
        assert proc_name in ov_names

        # Inline playback vs attachment download headers
        inline_res = client.get(f"/api/audio/recordings/{proc_name}")
        assert inline_res.status_code == 200
        assert inline_res.headers["content-type"].startswith("audio/wav")
        assert inline_res.content[:4] == b"RIFF"

        dl_res = client.get(f"/api/audio/recordings/{orig_name}?download=1")
        assert dl_res.status_code == 200
        assert "attachment" in dl_res.headers.get("content-disposition", "").lower()
        assert dl_res.content[:4] == b"RIFF"

        # Delete recording safely
        del_res = client.delete(f"/api/audio/recordings/{orig_name}")
        assert del_res.status_code == 200
        assert del_res.json() == {"deleted": True, "filename": orig_name}
        assert not (rec_dir / orig_name).exists()
        assert client.get(f"/api/audio/recordings/{orig_name}").status_code == 404

        assert client.post("/api/audio/stop").status_code == 200


def test_recording_validation_single_track_float_and_path_security(tmp_path: Path) -> None:
    rec_dir, _manager, client = _build_test_app(tmp_path)
    with client:
        # Reject starting recording when capture is stopped
        idle_err = client.post("/api/audio/record/start", json={"record_original": True})
        assert idle_err.status_code == 400
        assert idle_err.json()["error"]["code"] == "INVALID_PARAMETER"

        # Reject selecting neither track
        client.post("/api/audio/start", json={"sample_rate_hz": 48000, "block_size": 512})
        neither_err = client.post(
            "/api/audio/record/start",
            json={"record_original": False, "record_processed": False},
        )
        assert neither_err.status_code == 422

        # Single-track 32-bit Float processed recording
        rec_start = client.post(
            "/api/audio/record/start",
            json={"record_original": False, "record_processed": True, "subtype": "FLOAT"},
        )
        assert rec_start.status_code == 200
        assert rec_start.json()["original_filename"] is None
        proc_name = rec_start.json()["processed_filename"]
        assert proc_name

        deadline = time.monotonic() + 2.0
        while time.monotonic() < deadline:
            if client.get("/api/audio/status").json()["recording"]["frames_written"] >= 512 * 6:
                break
            time.sleep(0.02)

        # Auto-finalization when capture is stopped directly while recording
        stop_cap = client.post("/api/audio/stop")
        assert stop_cap.status_code == 200
        assert stop_cap.json()["running"] is False
        assert stop_cap.json()["recording"]["recording"] is False

        info = sf.info(str(rec_dir / proc_name))
        assert info.subtype == "FLOAT"
        assert info.frames >= 512 * 6

        # Invalid filename rejected on HTTP route
        assert client.get("/api/audio/recordings/notes.txt").status_code == 400

    # Path traversal checks directly against resolver helper
    with pytest.raises(InvalidParameterError):
        resolve_recording_path(rec_dir, "../etc/passwd.wav", must_exist=False)
    with pytest.raises(InvalidParameterError):
        resolve_recording_path(rec_dir, "nested/clip.wav", must_exist=False)
    with pytest.raises(InvalidParameterError):
        resolve_recording_path(rec_dir, "not_audio.txt", must_exist=False)
    with pytest.raises(WaveLabError) as missing_exc:
        resolve_recording_path(rec_dir, "does_not_exist.wav", must_exist=True)
    assert missing_exc.value.status_code == 404


def test_sustained_spectral_gate_and_recorder_memory_stability(tmp_path: Path) -> None:
    fs = 48000
    block_size = 512
    n_blocks = 250

    estimator = NoiseEstimator(sample_rate_hz=fs, fft_size=1024, hop_size=256)
    processor = SpectralGateProcessor(
        sample_rate_hz=fs,
        fft_size=1024,
        hop_size=256,
        params=NoiseSuppressionParams(enabled=True, strength=0.75),
    )
    recorder = AudioRecorder(tmp_path / "stress_rec", max_queue_blocks=256)

    rng = np.random.default_rng(123)
    block = (0.15 * rng.standard_normal(block_size)).astype(np.float32)

    # Warmup scratch allocations before measuring steady-state heap delta
    for _ in range(10):
        proc, _, _ = processor.process_block(block, estimator)

    recorder.start(sample_rate_hz=fs, record_original=True, record_processed=True, subtype="PCM_16")
    tracemalloc.start()
    try:
        snap_before = tracemalloc.take_snapshot()
        for _ in range(n_blocks):
            proc, _, _ = processor.process_block(block, estimator)
            recorder.enqueue_blocks(block, proc)
        stop_result = recorder.stop()
        snap_after = tracemalloc.take_snapshot()
    finally:
        tracemalloc.stop()

    assert stop_result.recording.recording is False
    assert stop_result.recording.dropped_blocks == 0
    assert stop_result.recording.frames_written == n_blocks * block_size
    assert len(stop_result.files) == 2
    for item in stop_result.files:
        info = sf.info(str(tmp_path / "stress_rec" / item.filename))
        assert info.frames == n_blocks * block_size

    diffs = snap_after.compare_to(snap_before, "lineno")
    net_delta_bytes = sum(stat.size_diff for stat in diffs)
    assert net_delta_bytes < 5 * 1024 * 1024
