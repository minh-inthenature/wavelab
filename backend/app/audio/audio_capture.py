"""Non-blocking SoundDevice microphone capture, device discovery, and rate negotiation.

Concurrency model
-----------------
PortAudio invokes _input_callback on a high-priority OS audio thread.
To prevent audio dropouts and priority inversion, the callback performs ONLY:
1. Overflow flag inspection.
2. Copying the mono float32 frame slice into a fresh NumPy array.
3. Non-blocking Queue.put_nowait (evicting oldest frame if full).

No FFTs, file I/O, network calls, or blocking locks ever run inside the callback.
"""

from __future__ import annotations

import queue

import numpy as np
try:
    import sounddevice as sd
except OSError:
    sd = None  # type: ignore[assignment]

from app.core.exceptions import InvalidParameterError
from app.models.schemas import AudioDeviceInfo, AudioDevicesResponse


def enumerate_audio_devices() -> AudioDevicesResponse:
    """Safely list available PortAudio input and output devices."""
    if sd is None:
        return AudioDevicesResponse(
            available=False,
            input_devices=[],
            output_devices=[],
            default_input_id=None,
            default_output_id=None,
            error="PortAudio library is not available in this environment.",
        )
    try:
        devices = list(sd.query_devices())
        hostapis = list(sd.query_hostapis())
        defaults = sd.default.device
        default_in_id = (
            int(defaults[0])
            if defaults is not None and isinstance(defaults[0], int) and defaults[0] >= 0
            else None
        )
        default_out_id = (
            int(defaults[1])
            if defaults is not None and isinstance(defaults[1], int) and defaults[1] >= 0
            else None
        )

        input_devices: list[AudioDeviceInfo] = []
        output_devices: list[AudioDeviceInfo] = []

        for idx, dev in enumerate(devices):
            hostapi_idx = int(dev.get("hostapi", 0))
            hostapi_name = (
                str(hostapis[hostapi_idx].get("name", "Unknown"))
                if 0 <= hostapi_idx < len(hostapis)
                else "Unknown"
            )
            max_in = int(dev.get("max_input_channels", 0))
            max_out = int(dev.get("max_output_channels", 0))
            info = AudioDeviceInfo(
                id=idx,
                name=str(dev.get("name", f"Device {idx}")),
                max_input_channels=max_in,
                max_output_channels=max_out,
                default_samplerate=float(dev.get("default_samplerate", 48000.0)),
                hostapi_name=hostapi_name,
                is_default_input=(idx == default_in_id),
                is_default_output=(idx == default_out_id),
            )
            if max_in > 0:
                input_devices.append(info)
            if max_out > 0:
                output_devices.append(info)

        return AudioDevicesResponse(
            available=True,
            input_devices=input_devices,
            output_devices=output_devices,
            default_input_id=default_in_id,
            default_output_id=default_out_id,
            error=None,
        )
    except Exception as exc:  # pragma: no cover - hardware/driver dependent
        return AudioDevicesResponse(
            available=False,
            input_devices=[],
            output_devices=[],
            default_input_id=None,
            default_output_id=None,
            error=str(exc),
        )


def negotiate_input_sample_rate(
    device_id: int | None,
    preferred_sr: int,
) -> tuple[int, bool]:
    """Validate preferred sample rate for the input device or fall back gracefully."""
    if sd is None:
        raise InvalidParameterError(
            "PortAudio library is not available in this environment.",
            details={"device_id": device_id},
        )
    try:
        dev_info = sd.query_devices(device=device_id, kind="input")
    except Exception as exc:
        raise InvalidParameterError(
            f"Audio input device unavailable: {exc}",
            details={"device_id": device_id},
        ) from exc

    dev_default_sr = int(round(float(dev_info.get("default_samplerate", preferred_sr))))
    candidates: list[int] = []
    for rate in (preferred_sr, dev_default_sr, 48000, 44100, 16000):
        if rate > 0 and rate not in candidates:
            candidates.append(rate)

    last_error: Exception | None = None
    for idx, rate in enumerate(candidates):
        try:
            sd.check_input_settings(
                device=device_id,
                channels=1,
                dtype="float32",
                samplerate=rate,
            )
            return rate, (idx > 0 and rate != preferred_sr)
        except Exception as exc:
            last_error = exc

    raise InvalidParameterError(
        f"No supported sample rate found for input device '{dev_info.get('name', device_id)}': {last_error}",
        details={"device_id": device_id, "preferred_sample_rate_hz": preferred_sr},
    )


class AudioCapture:
    """Non-blocking SoundDevice input stream producer backed by a bounded queue."""

    def __init__(self, max_queue_blocks: int = 64) -> None:
        self._queue: queue.Queue[np.ndarray] = queue.Queue(maxsize=max_queue_blocks)
        self._stream: sd.InputStream | None = None
        self._input_overflows = 0
        self._last_callback_error: str | None = None

    @property
    def input_overflows(self) -> int:
        return self._input_overflows

    @property
    def last_error(self) -> str | None:
        return self._last_callback_error

    def _input_callback(
        self,
        indata: np.ndarray,
        _frames: int,
        _time_info: object,
        status: sd.CallbackFlags,
    ) -> None:
        if status.input_overflow:
            self._input_overflows += 1
        if status.input_underflow or status.priming_output:
            pass

        block = indata[:, 0].copy()
        try:
            self._queue.put_nowait(block)
        except queue.Full:
            self._input_overflows += 1
            try:
                self._queue.get_nowait()
            except queue.Empty:
                pass
            try:
                self._queue.put_nowait(block)
            except queue.Full:
                pass

    def start(
        self,
        device_id: int | None,
        sample_rate_hz: int,
        block_size: int,
    ) -> None:
        """Open and start the real-time SoundDevice InputStream."""
        if sd is None:
            raise InvalidParameterError(
                "PortAudio library is not available in this environment.",
                details={"device_id": device_id},
            )
        self.stop()
        self._input_overflows = 0
        self._last_callback_error = None
        while not self._queue.empty():
            try:
                self._queue.get_nowait()
            except queue.Empty:
                break

        try:
            self._stream = sd.InputStream(
                device=device_id,
                channels=1,
                samplerate=sample_rate_hz,
                blocksize=block_size,
                dtype="float32",
                callback=self._input_callback,
            )
            self._stream.start()
        except Exception as exc:
            self._stream = None
            self._last_callback_error = str(exc)
            raise InvalidParameterError(
                f"Failed to start microphone capture: {exc}",
                details={"device_id": device_id, "sample_rate_hz": sample_rate_hz},
            ) from exc

    def read_block(self, timeout: float = 0.05) -> np.ndarray | None:
        """Read the next captured audio block or return None on timeout."""
        try:
            return self._queue.get(timeout=timeout)
        except queue.Empty:
            return None

    def stop(self) -> None:
        """Stop and close the SoundDevice InputStream safely."""
        if self._stream is not None:
            try:
                self._stream.stop()
                self._stream.close()
            except Exception:
                pass
            finally:
                self._stream = None
