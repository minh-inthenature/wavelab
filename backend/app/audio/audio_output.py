"""Opt-in processed audio playback stream for local headphone monitoring.

Safety & concurrency
--------------------
- Monitoring is opt-in (disabled by default) to prevent speaker-to-microphone
  acoustic feedback loops.
- The SoundDevice OutputStream callback performs ONLY non-blocking Queue.get_nowait
  and zero-fills if no block is available, tracking output underflows cleanly.
"""

from __future__ import annotations

import queue

import numpy as np
try:
    import sounddevice as sd
except OSError:
    sd = None  # type: ignore[assignment]

from app.core.exceptions import InvalidParameterError


class AudioOutput:
    """Non-blocking SoundDevice output stream consumer backed by a bounded queue."""

    def __init__(self, max_queue_blocks: int = 32) -> None:
        self._queue: queue.Queue[np.ndarray] = queue.Queue(maxsize=max_queue_blocks)
        self._stream: sd.OutputStream | None = None
        self._output_underflows = 0

    @property
    def output_underflows(self) -> int:
        return self._output_underflows

    @property
    def is_active(self) -> bool:
        return self._stream is not None

    def _output_callback(
        self,
        outdata: np.ndarray,
        frames: int,
        _time_info: object,
        status: sd.CallbackFlags,
    ) -> None:
        if status.output_underflow:
            self._output_underflows += 1

        try:
            block = self._queue.get_nowait()
            if block.size == frames:
                outdata[:, 0] = block
            elif block.size > frames:
                outdata[:, 0] = block[:frames]
            else:
                outdata[: block.size, 0] = block
                outdata[block.size :, 0] = 0.0
        except queue.Empty:
            outdata.fill(0.0)
            self._output_underflows += 1

    def start(
        self,
        device_id: int | None,
        sample_rate_hz: int,
        block_size: int,
    ) -> None:
        """Open and start opt-in audio monitoring playback."""
        if sd is None:
            raise InvalidParameterError(
                "PortAudio library is not available in this environment.",
                details={"device_id": device_id},
            )
        self.stop()
        self._output_underflows = 0
        while not self._queue.empty():
            try:
                self._queue.get_nowait()
            except queue.Empty:
                break

        try:
            sd.check_output_settings(
                device=device_id,
                channels=1,
                dtype="float32",
                samplerate=sample_rate_hz,
            )
            self._stream = sd.OutputStream(
                device=device_id,
                channels=1,
                samplerate=sample_rate_hz,
                blocksize=block_size,
                dtype="float32",
                callback=self._output_callback,
            )
            self._stream.start()
        except Exception as exc:
            self._stream = None
            raise InvalidParameterError(
                f"Failed to start audio output monitoring: {exc}",
                details={"device_id": device_id, "sample_rate_hz": sample_rate_hz},
            ) from exc

    def push_block(self, block: np.ndarray) -> None:
        """Queue a processed mono float32 block without blocking the DSP worker."""
        if self._stream is None:
            return
        try:
            self._queue.put_nowait(block)
        except queue.Full:
            try:
                self._queue.get_nowait()
            except queue.Empty:
                pass
            try:
                self._queue.put_nowait(block)
            except queue.Full:
                pass

    def stop(self) -> None:
        """Stop and close the SoundDevice OutputStream safely."""
        if self._stream is not None:
            try:
                self._stream.stop()
                self._stream.close()
            except Exception:
                pass
            finally:
                self._stream = None
