"""Producer-consumer session orchestrator for Real-Time Audio Lab.

Architecture
------------
- Input producer (AudioCapture callback) -> bounded Queue -> DSP worker thread
  -> SpectralGateProcessor + NoiseEstimator -> optional AudioOutput consumer.
- Visualization telemetry (decimated 256-sample waveforms, 64-bin STFT spectra,
  RMS/peak dBFS meters, and processing time) is written to an isolated snapshot
  object read by the FastAPI WebSocket loop independently of audio frames.
"""

from __future__ import annotations

from collections.abc import Callable
import math
from pathlib import Path
import threading
import time
from typing import Any, Protocol

import numpy as np

from app.audio.audio_capture import (
    AudioCapture,
    enumerate_audio_devices,
    negotiate_input_sample_rate,
)
from app.audio.audio_output import AudioOutput
from app.audio.noise_estimator import NoiseEstimator
from app.audio.recorder import (
    AudioRecorder,
    list_recordings as scan_wav_recordings,
    resolve_recording_path,
)
from app.audio.spectral_gate import SpectralGateProcessor
from app.core.config import get_settings
from app.core.exceptions import InvalidParameterError
from app.models.schemas import (
    AudioDevicesResponse,
    AudioMonitoringConfig,
    AudioPipelineMetrics,
    AudioSessionStatus,
    AudioStartRequest,
    CalibrationStatus,
    NoiseSuppressionParams,
    RecordingListResponse,
    RecordingStartRequest,
    RecordingStatus,
    RecordingStopResponse,
)

WAVEFORM_PREVIEW_POINTS = 256
_DECIMATE_2048_IDX = np.linspace(0, 2048 - 1, WAVEFORM_PREVIEW_POINTS, dtype=np.int64)


class CaptureStreamProtocol(Protocol):
    @property
    def input_overflows(self) -> int: ...

    def start(self, device_id: int | None, sample_rate_hz: int, block_size: int) -> None: ...
    def read_block(self, timeout: float = 0.05) -> np.ndarray | None: ...
    def stop(self) -> None: ...


class OutputStreamProtocol(Protocol):
    @property
    def output_underflows(self) -> int: ...

    def start(self, device_id: int | None, sample_rate_hz: int, block_size: int) -> None: ...
    def push_block(self, block: np.ndarray) -> None: ...
    def stop(self) -> None: ...


def _decimate_waveform(buf: np.ndarray, target_points: int = WAVEFORM_PREVIEW_POINTS) -> list[float]:
    if buf.size == 0:
        return [0.0] * target_points
    if buf.size <= target_points:
        return [round(float(v), 5) for v in buf]
    idx = (
        _DECIMATE_2048_IDX
        if buf.size == 2048 and target_points == WAVEFORM_PREVIEW_POINTS
        else np.linspace(0, buf.size - 1, target_points, dtype=np.int64)
    )
    return [round(float(v), 5) for v in buf[idx]]


def _level_dbfs(block: np.ndarray) -> tuple[float, float]:
    if block.size == 0:
        return -80.0, -80.0
    flat = np.asarray(block, dtype=np.float32).reshape(-1)
    mean_sq = float(np.dot(flat, flat)) / float(flat.size)
    rms = math.sqrt(max(mean_sq, 0.0))
    peak = float(np.max(np.abs(flat)))
    rms_db = max(-80.0, 20.0 * math.log10(max(rms, 1e-4)))
    peak_db = max(-80.0, 20.0 * math.log10(max(peak, 1e-4)))
    return round(rms_db, 2), round(peak_db, 2)


class AudioManager:
    """Thread-safe lifecycle and telemetry manager for real-time audio processing."""

    def __init__(
        self,
        capture_factory: Callable[[], CaptureStreamProtocol] = AudioCapture,
        output_factory: Callable[[], OutputStreamProtocol] = AudioOutput,
        device_enumerator: Callable[[], AudioDevicesResponse] = enumerate_audio_devices,
        rate_negotiator: Callable[[int | None, int], tuple[int, bool]] = negotiate_input_sample_rate,
        recordings_dir: Path | None = None,
    ) -> None:
        self._capture_factory = capture_factory
        self._output_factory = output_factory
        self._device_enumerator = device_enumerator
        self._rate_negotiator = rate_negotiator
        self._recordings_dir = recordings_dir or get_settings().recordings_dir
        self._recorder = AudioRecorder(self._recordings_dir)

        self._lock = threading.Lock()
        self._telemetry_lock = threading.Lock()
        self._stop_event = threading.Event()
        self._worker_thread: threading.Thread | None = None

        self._running = False
        self._input_device_id: int | None = None
        self._input_device_name: str | None = None
        self._output_device_id: int | None = None
        self._output_device_name: str | None = None
        self._sample_rate_hz = 48000
        self._sample_rate_fallback_used = False
        self._block_size = 512
        self._fft_size = 1024
        self._hop_size = 256
        self._last_error: str | None = None

        self._suppression = NoiseSuppressionParams()
        self._monitoring = AudioMonitoringConfig()

        self._noise_estimator = NoiseEstimator(
            sample_rate_hz=self._sample_rate_hz,
            fft_size=self._fft_size,
            hop_size=self._hop_size,
        )
        self._processor = SpectralGateProcessor(
            sample_rate_hz=self._sample_rate_hz,
            fft_size=self._fft_size,
            hop_size=self._hop_size,
            params=self._suppression,
        )

        self._capture: CaptureStreamProtocol | None = None
        self._output: OutputStreamProtocol | None = None

        self._frames_processed = 0
        self._processing_time_ms = 0.0
        self._input_rms_db = -80.0
        self._output_rms_db = -80.0
        self._input_peak_db = -80.0
        self._output_peak_db = -80.0

        self._orig_ring = np.zeros(2048, dtype=np.float32)
        self._proc_ring = np.zeros(2048, dtype=np.float32)
        self._latest_orig_spec = [-80.0] * 64
        self._latest_proc_spec = [-80.0] * 64
        self._telemetry_seq = 0

    def list_devices(self) -> AudioDevicesResponse:
        """Enumerate host input and output devices."""
        return self._device_enumerator()

    def _resolve_device_name(
        self,
        device_id: int | None,
        is_input: bool,
        devs: AudioDevicesResponse | None = None,
    ) -> str | None:
        resolved_devs = devs or self._device_enumerator()
        pool = resolved_devs.input_devices if is_input else resolved_devs.output_devices
        if device_id is None:
            default_id = (
                resolved_devs.default_input_id if is_input else resolved_devs.default_output_id
            )
            match = next((d for d in pool if d.id == default_id), None)
            return match.name if match else ("System Default" if pool else None)
        match = next((d for d in pool if d.id == device_id), None)
        return match.name if match else f"Device #{device_id}"

    def start(self, request: AudioStartRequest) -> AudioSessionStatus:
        """Start real-time microphone acquisition and STFT DSP worker."""
        self.stop()

        resolved_sr, fallback_used = self._rate_negotiator(
            request.input_device_id,
            request.sample_rate_hz,
        )
        devs = self._device_enumerator()
        in_name = self._resolve_device_name(request.input_device_id, True, devs=devs)
        out_name = self._resolve_device_name(request.output_device_id, False, devs=devs)

        with self._lock:
            self._sample_rate_hz = resolved_sr
            self._sample_rate_fallback_used = fallback_used
            self._block_size = request.block_size
            self._input_device_id = request.input_device_id
            self._input_device_name = in_name
            self._output_device_id = request.output_device_id
            self._output_device_name = out_name
            self._last_error = None

            self._noise_estimator.configure(
                sample_rate_hz=resolved_sr,
                fft_size=self._fft_size,
                hop_size=self._hop_size,
            )
            self._processor = SpectralGateProcessor(
                sample_rate_hz=resolved_sr,
                fft_size=self._fft_size,
                hop_size=self._hop_size,
                params=self._suppression,
            )

            self._frames_processed = 0
            self._processing_time_ms = 0.0
            self._orig_ring.fill(0.0)
            self._proc_ring.fill(0.0)
            self._latest_orig_spec = [-80.0] * 64
            self._latest_proc_spec = [-80.0] * 64

            capture = self._capture_factory()
            capture.start(request.input_device_id, resolved_sr, request.block_size)
            self._capture = capture

            # Monitoring is opt-in; start output stream only when explicitly enabled
            self._monitoring = AudioMonitoringConfig(
                enabled=request.monitoring_enabled,
                output_device_id=request.output_device_id,
                volume=self._monitoring.volume,
                muted=self._monitoring.muted,
            )
            if request.monitoring_enabled:
                try:
                    output = self._output_factory()
                    output.start(request.output_device_id, resolved_sr, request.block_size)
                    self._output = output
                except Exception as exc:
                    self._monitoring.enabled = False
                    self._output = None
                    self._last_error = str(exc)

            self._stop_event.clear()
            self._running = True
            self._worker_thread = threading.Thread(
                target=self._worker_loop,
                name="wavelab-audio-dsp-worker",
                daemon=True,
            )
            self._worker_thread.start()
            return self._build_status_unlocked()

    def stop(self) -> AudioSessionStatus:
        """Stop capture, monitoring playback, and DSP worker thread cleanly."""
        self._stop_event.set()
        worker: threading.Thread | None
        with self._lock:
            worker = self._worker_thread
            self._worker_thread = None

        if worker is not None and worker.is_alive():
            worker.join(timeout=2.0)

        # Auto-finalize any active WAV recording cleanly once the DSP worker exits
        self._recorder.stop()

        with self._lock:
            if self._capture is not None:
                self._capture.stop()
                self._capture = None
            if self._output is not None:
                self._output.stop()
                self._output = None
            self._running = False
            self._monitoring.enabled = False
            self._input_rms_db = -80.0
            self._output_rms_db = -80.0
            self._input_peak_db = -80.0
            self._output_peak_db = -80.0
            return self._build_status_unlocked()

    def update_params(self, params: NoiseSuppressionParams) -> AudioSessionStatus:
        """Update spectral gating parameters live."""
        with self._lock:
            self._suppression = params
            self._processor.update_params(params)
            return self._build_status_unlocked()

    def update_monitoring(self, config: AudioMonitoringConfig) -> AudioSessionStatus:
        """Enable, disable, or reconfigure opt-in processed audio playback."""
        with self._lock:
            prev_device = self._monitoring.output_device_id
            should_run = config.enabled and self._running
            device_changed = config.output_device_id != prev_device

            self._output_device_id = config.output_device_id
            self._output_device_name = self._resolve_device_name(config.output_device_id, False)

            if not should_run:
                if self._output is not None:
                    self._output.stop()
                    self._output = None
                self._monitoring = config
                return self._build_status_unlocked()

            if self._output is None or device_changed:
                if self._output is not None:
                    self._output.stop()
                    self._output = None
                try:
                    output = self._output_factory()
                    output.start(
                        config.output_device_id,
                        self._sample_rate_hz,
                        self._block_size,
                    )
                    self._output = output
                    self._last_error = None
                except Exception as exc:
                    self._output = None
                    self._last_error = str(exc)
                    self._monitoring = AudioMonitoringConfig(
                        enabled=False,
                        output_device_id=config.output_device_id,
                        volume=config.volume,
                        muted=config.muted,
                    )
                    return self._build_status_unlocked()

            self._monitoring = config
            return self._build_status_unlocked()

    def start_calibration(self, duration_s: float = 1.5) -> CalibrationStatus:
        """Begin background noise profile calibration."""
        return self._noise_estimator.start_calibration(duration_s=duration_s)

    def reset_calibration(self) -> CalibrationStatus:
        """Clear any calibrated background noise profile."""
        return self._noise_estimator.reset()

    def start_recording(self, request: RecordingStartRequest) -> RecordingStatus:
        """Begin dual-stream original/processed WAV recording over an active capture."""
        with self._lock:
            if not self._running:
                raise InvalidParameterError(
                    "Microphone capture must be running before starting WAV recording."
                )
            sample_rate = self._sample_rate_hz
        return self._recorder.start(
            sample_rate_hz=sample_rate,
            record_original=request.record_original,
            record_processed=request.record_processed,
            subtype=request.subtype,
            label=request.label,
        )

    def stop_recording(self) -> RecordingStopResponse:
        """Finalize and close active WAV recording file(s)."""
        return self._recorder.stop()

    def list_recordings(self) -> RecordingListResponse:
        """Return completed WAV recordings on disk newest first."""
        excluded = self._recorder.active_filenames()
        items = scan_wav_recordings(self._recordings_dir, exclude_filenames=excluded)
        return RecordingListResponse(
            recordings=items,
            recordings_dir=str(self._recordings_dir),
        )

    def get_recording_path(self, filename: str) -> Path:
        """Validate filename safety and return path for streaming/download."""
        if filename in self._recorder.active_filenames():
            raise InvalidParameterError(
                f"Recording '{filename}' is still open. Stop recording before downloading."
            )
        return resolve_recording_path(self._recordings_dir, filename, must_exist=True)

    def delete_recording(self, filename: str) -> dict[str, Any]:
        """Safely delete a finalized WAV recording from disk."""
        if filename in self._recorder.active_filenames():
            raise InvalidParameterError(
                f"Recording '{filename}' is currently active. Stop recording before deleting."
            )
        path = resolve_recording_path(self._recordings_dir, filename, must_exist=True)
        path.unlink()
        return {"deleted": True, "filename": filename}

    def get_status(self) -> AudioSessionStatus:
        """Return current audio pipeline session status."""
        with self._lock:
            return self._build_status_unlocked()

    def _worker_loop(self) -> None:
        while not self._stop_event.is_set():
            capture = self._capture
            if capture is None:
                break

            try:
                raw_block = capture.read_block(timeout=0.05)
            except Exception as exc:
                with self._lock:
                    self._last_error = f"Audio input stream error: {exc}"
                    self._running = False
                self._recorder.stop()
                break

            if raw_block is None:
                continue

            t0 = time.perf_counter()
            try:
                processed_block, orig_spec, proc_spec = self._processor.process_block(
                    raw_block,
                    self._noise_estimator,
                )
            except Exception as exc:
                with self._lock:
                    self._last_error = f"DSP processing error: {exc}"
                continue

            elapsed_ms = (time.perf_counter() - t0) * 1000.0

            if self._recorder.is_recording:
                self._recorder.enqueue_blocks(raw_block, processed_block)

            with self._lock:
                mon = self._monitoring
                out_stream = self._output

            if out_stream is not None and mon.enabled:
                if mon.muted or mon.volume <= 0.0:
                    playback = np.zeros_like(processed_block)
                else:
                    playback = np.clip(processed_block * float(mon.volume), -1.0, 1.0).astype(
                        np.float32
                    )
                out_stream.push_block(playback)

            in_rms, in_peak = _level_dbfs(raw_block)
            out_rms, out_peak = _level_dbfs(processed_block)

            with self._telemetry_lock:
                self._frames_processed += 1
                if self._frames_processed == 1:
                    self._processing_time_ms = elapsed_ms
                else:
                    self._processing_time_ms = 0.85 * self._processing_time_ms + 0.15 * elapsed_ms
                self._input_rms_db = in_rms
                self._output_rms_db = out_rms
                self._input_peak_db = in_peak
                self._output_peak_db = out_peak

                n = raw_block.size
                if n >= self._orig_ring.size:
                    self._orig_ring[:] = raw_block[-self._orig_ring.size :]
                    self._proc_ring[:] = processed_block[-self._proc_ring.size :]
                else:
                    self._orig_ring[:-n] = self._orig_ring[n:]
                    self._orig_ring[-n:] = raw_block
                    self._proc_ring[:-n] = self._proc_ring[n:]
                    self._proc_ring[-n:] = processed_block

                self._latest_orig_spec = [round(float(v), 2) for v in orig_spec]
                self._latest_proc_spec = [round(float(v), 2) for v in proc_spec]
                self._telemetry_seq += 1

    def get_telemetry_frame(self) -> dict[str, Any]:
        """Return a decimated telemetry snapshot safe for WebSocket serialization."""
        status = self.get_status()
        with self._telemetry_lock:
            orig_wave = _decimate_waveform(self._orig_ring)
            proc_wave = _decimate_waveform(self._proc_ring)
            orig_spec = list(self._latest_orig_spec)
            proc_spec = list(self._latest_proc_spec)
            seq = self._telemetry_seq

        return {
            "type": "telemetry",
            "seq": seq,
            "status": status.model_dump(),
            "original_waveform": orig_wave,
            "processed_waveform": proc_wave,
            "spectrum_frequencies_hz": self._processor.telemetry_freqs_hz,
            "original_spectrum_db": orig_spec,
            "processed_spectrum_db": proc_spec,
        }

    def _build_status_unlocked(self) -> AudioSessionStatus:
        with self._telemetry_lock:
            proc_ms = round(self._processing_time_ms, 3)
            frames = self._frames_processed
            in_rms = self._input_rms_db
            out_rms = self._output_rms_db
            in_peak = self._input_peak_db
            out_peak = self._output_peak_db

        overflows = self._capture.input_overflows if self._capture is not None else 0
        underflows = self._output.output_underflows if self._output is not None else 0

        return AudioSessionStatus(
            running=self._running,
            input_device_id=self._input_device_id,
            input_device_name=self._input_device_name,
            output_device_id=self._output_device_id,
            output_device_name=self._output_device_name,
            sample_rate_hz=self._sample_rate_hz,
            sample_rate_fallback_used=self._sample_rate_fallback_used,
            block_size=self._block_size,
            fft_size=self._fft_size,
            hop_size=self._hop_size,
            suppression=self._suppression,
            monitoring=self._monitoring,
            calibration=self._noise_estimator.get_status(),
            metrics=AudioPipelineMetrics(
                processing_time_ms=proc_ms,
                algorithmic_latency_ms=self._processor.algorithmic_latency_ms,
                input_overflows=overflows,
                output_underflows=underflows,
                frames_processed=frames,
                input_rms_db=in_rms,
                output_rms_db=out_rms,
                input_peak_db=in_peak,
                output_peak_db=out_peak,
            ),
            recording=self._recorder.get_status(),
            last_error=self._last_error,
        )

    def shutdown(self) -> None:
        """Stop all active streams cleanly on backend shutdown."""
        self.stop()
