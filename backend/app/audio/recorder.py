"""Non-blocking dual-stream WAV recorder and safe export utilities.

Architecture
------------
- Audio DSP worker thread calls ``enqueue_blocks(orig, proc)``, which copies only
  selected track arrays and performs a non-blocking ``queue.put_nowait`` onto a
  bounded queue (default capacity: 128 blocks).
- A dedicated disk writer thread drains queued blocks into ``soundfile.SoundFile``
  handles so filesystem flushes or metadata writes never block PortAudio callbacks
  or real-time STFT spectral gating.
- Closing or stopping either recording or capture flushes the queue via sentinel
  and closes both ``SoundFile`` handles inside ``finally`` blocks so RIFF/WAV
  headers are always finalized cleanly.
"""

from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path
import queue
import re
import threading
import uuid

import numpy as np
try:
    import soundfile as sf
except OSError:
    sf = None  # type: ignore[assignment]

from app.core.exceptions import InvalidParameterError, WaveLabError
from app.models.schemas import (
    RecordingStatus,
    RecordingStopResponse,
    RecordingSubtype,
    RecordingSummary,
    TrackType,
)

_SAFE_LABEL_RE = re.compile(r"[^a-zA-Z0-9_-]+")


def infer_track_type(filename: str) -> TrackType:
    """Infer whether a WAV filename corresponds to the original or processed track."""
    lower = filename.lower()
    if lower.endswith("_original.wav"):
        return "original"
    if lower.endswith("_processed.wav"):
        return "processed"
    return "unknown"


def sanitize_recording_label(label: str | None) -> str | None:
    """Sanitize an optional user recording label into a filename-safe ASCII token."""
    if label is None:
        return None
    cleaned = _SAFE_LABEL_RE.sub("_", label.strip()).strip("_-")
    if not cleaned:
        return None
    return cleaned[:32]


def resolve_recording_path(
    recordings_dir: Path,
    filename: str,
    *,
    must_exist: bool = True,
) -> Path:
    """Validate a recording filename and resolve it strictly within recordings_dir."""
    if (
        not filename
        or "\x00" in filename
        or "/" in filename
        or "\\" in filename
        or ".." in filename
        or Path(filename).name != filename
        or not filename.lower().endswith(".wav")
    ):
        raise InvalidParameterError(
            "Invalid recording filename. Expected a plain .wav filename without path separators."
        )

    base = recordings_dir.resolve()
    candidate = (base / filename).resolve()
    if candidate.parent != base:
        raise InvalidParameterError("Recording path escapes the recordings directory.")

    if must_exist and not candidate.is_file():
        raise WaveLabError(
            status_code=404,
            code="NOT_FOUND",
            message=f"Recording '{filename}' was not found.",
        )
    return candidate


def inspect_recording_file(path: Path) -> RecordingSummary:
    """Inspect an on-disk WAV file via stat and soundfile metadata."""
    stat = path.stat()
    duration_s: float | None = None
    sample_rate_hz: int | None = None
    subtype: str | None = None

    try:
        info = sf.info(str(path))
        if info.samplerate > 0:
            sample_rate_hz = int(info.samplerate)
            duration_s = round(float(info.frames) / float(info.samplerate), 3)
        subtype = str(info.subtype) if info.subtype else None
    except Exception:
        duration_s = None

    return RecordingSummary(
        filename=path.name,
        size_bytes=stat.st_size,
        created_at=datetime.fromtimestamp(stat.st_mtime, tz=timezone.utc).isoformat(),
        duration_seconds=duration_s,
        sample_rate_hz=sample_rate_hz,
        subtype=subtype,
        track_type=infer_track_type(path.name),
    )


def list_recordings(
    recordings_dir: Path,
    *,
    limit: int = 50,
    exclude_filenames: set[str] | None = None,
) -> list[RecordingSummary]:
    """Return WAV recordings found on disk sorted newest first."""
    if not recordings_dir.exists():
        return []

    excluded = exclude_filenames or set()
    wav_files = sorted(
        (
            p
            for p in recordings_dir.iterdir()
            if p.is_file() and p.suffix.lower() == ".wav" and p.name not in excluded
        ),
        key=lambda p: p.stat().st_mtime,
        reverse=True,
    )
    return [inspect_recording_file(path) for path in wav_files[:limit]]


class AudioRecorder:
    """Thread-safe dual-stream original/processed WAV recorder."""

    def __init__(self, recordings_dir: Path, max_queue_blocks: int = 128) -> None:
        self._recordings_dir = recordings_dir
        self._max_queue_blocks = max_queue_blocks

        self._lock = threading.Lock()
        self._recording = False
        self._accepting = False
        self._queue: queue.Queue[tuple[np.ndarray | None, np.ndarray | None] | None] | None = None
        self._writer_thread: threading.Thread | None = None

        self._session_id: str | None = None
        self._sample_rate_hz: int = 48000
        self._subtype: RecordingSubtype = "PCM_16"
        self._record_original = True
        self._record_processed = True
        self._orig_path: Path | None = None
        self._proc_path: Path | None = None
        self._frames_written = 0
        self._dropped_blocks = 0
        self._last_error: str | None = None

    @property
    def is_recording(self) -> bool:
        """Return whether a recording session is currently active."""
        with self._lock:
            return self._recording

    def active_filenames(self) -> set[str]:
        """Return filenames currently open for writing, if recording is active."""
        with self._lock:
            if not self._recording:
                return set()
            names: set[str] = set()
            if self._orig_path is not None:
                names.add(self._orig_path.name)
            if self._proc_path is not None:
                names.add(self._proc_path.name)
            return names

    def start(
        self,
        *,
        sample_rate_hz: int,
        record_original: bool = True,
        record_processed: bool = True,
        subtype: RecordingSubtype = "PCM_16",
        label: str | None = None,
    ) -> RecordingStatus:
        """Open WAV file(s) and start the dedicated background disk writer thread."""
        if not record_original and not record_processed:
            raise InvalidParameterError(
                "Select at least one track (original or processed) to record."
            )
        if sf is None:
            raise InvalidParameterError(
                "libsndfile (soundfile) is not available in this environment."
            )

        with self._lock:
            if self._recording:
                raise InvalidParameterError("Audio recording is already in progress.")

            self._recordings_dir.mkdir(parents=True, exist_ok=True)
            utc_ts = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
            session_id = f"{utc_ts}_{uuid.uuid4().hex[:4]}"
            safe_label = sanitize_recording_label(label)
            stem = f"wavelab_{session_id}_{safe_label}" if safe_label else f"wavelab_{session_id}"

            orig_path = (
                self._recordings_dir / f"{stem}_original.wav" if record_original else None
            )
            proc_path = (
                self._recordings_dir / f"{stem}_processed.wav" if record_processed else None
            )

            orig_file: sf.SoundFile | None = None
            proc_file: sf.SoundFile | None = None
            try:
                if orig_path is not None:
                    orig_file = sf.SoundFile(
                        str(orig_path),
                        mode="w",
                        samplerate=sample_rate_hz,
                        channels=1,
                        format="WAV",
                        subtype=subtype,
                    )
                if proc_path is not None:
                    proc_file = sf.SoundFile(
                        str(proc_path),
                        mode="w",
                        samplerate=sample_rate_hz,
                        channels=1,
                        format="WAV",
                        subtype=subtype,
                    )
            except Exception as exc:
                if orig_file is not None:
                    orig_file.close()
                if proc_file is not None:
                    proc_file.close()
                raise InvalidParameterError(f"Failed to initialize WAV recording: {exc}") from exc

            block_queue: queue.Queue[tuple[np.ndarray | None, np.ndarray | None] | None] = (
                queue.Queue(maxsize=self._max_queue_blocks)
            )
            self._queue = block_queue
            self._session_id = session_id
            self._sample_rate_hz = sample_rate_hz
            self._subtype = subtype
            self._record_original = record_original
            self._record_processed = record_processed
            self._orig_path = orig_path
            self._proc_path = proc_path
            self._frames_written = 0
            self._dropped_blocks = 0
            self._last_error = None
            self._recording = True
            self._accepting = True

            worker = threading.Thread(
                target=self._writer_loop,
                args=(block_queue, orig_file, proc_file),
                name="wavelab-wav-writer",
                daemon=True,
            )
            self._writer_thread = worker
            worker.start()
            return self._build_status_unlocked()

    def enqueue_blocks(self, original_block: np.ndarray, processed_block: np.ndarray) -> None:
        """Non-blockingly queue audio blocks for background WAV writing."""
        with self._lock:
            if not self._accepting or self._queue is None:
                return
            q = self._queue
            want_orig = self._record_original
            want_proc = self._record_processed

        orig_copy = (
            np.clip(np.asarray(original_block, dtype=np.float32).reshape(-1), -1.0, 1.0).copy()
            if want_orig
            else None
        )
        proc_copy = (
            np.clip(np.asarray(processed_block, dtype=np.float32).reshape(-1), -1.0, 1.0).copy()
            if want_proc
            else None
        )

        try:
            q.put_nowait((orig_copy, proc_copy))
        except queue.Full:
            with self._lock:
                self._dropped_blocks += 1

    def stop(self) -> RecordingStopResponse:
        """Stop queuing blocks, drain pending buffers, and finalize WAV headers."""
        with self._lock:
            if not self._recording:
                return RecordingStopResponse(recording=self._build_status_unlocked(), files=[])

            self._accepting = False
            q = self._queue
            worker = self._writer_thread
            written_paths = [
                path for path in (self._orig_path, self._proc_path) if path is not None
            ]

        if q is not None:
            sent = False
            for _ in range(5):
                try:
                    q.put(None, timeout=0.05)
                    sent = True
                    break
                except queue.Full:
                    try:
                        q.get_nowait()
                    except queue.Empty:
                        pass
            if not sent:  # pragma: no cover - defensive guard
                try:
                    q.put_nowait(None)
                except queue.Full:
                    pass

        if worker is not None and worker.is_alive():
            worker.join(timeout=5.0)

        with self._lock:
            self._recording = False
            self._queue = None
            self._writer_thread = None
            status = self._build_status_unlocked()

        files = [inspect_recording_file(p) for p in written_paths if p.is_file()]
        return RecordingStopResponse(recording=status, files=files)

    def get_status(self) -> RecordingStatus:
        """Return current recording state, elapsed duration, and filenames."""
        with self._lock:
            return self._build_status_unlocked()

    def _writer_loop(
        self,
        block_queue: queue.Queue[tuple[np.ndarray | None, np.ndarray | None] | None],
        orig_file: sf.SoundFile | None,
        proc_file: sf.SoundFile | None,
    ) -> None:
        try:
            while True:
                item = block_queue.get()
                if item is None:
                    break

                orig_block, proc_block = item
                frames_in_block = 0
                if orig_file is not None and orig_block is not None:
                    orig_file.write(orig_block)
                    frames_in_block = max(frames_in_block, int(orig_block.size))
                if proc_file is not None and proc_block is not None:
                    proc_file.write(proc_block)
                    frames_in_block = max(frames_in_block, int(proc_block.size))

                with self._lock:
                    self._frames_written += frames_in_block
        except Exception as exc:  # pragma: no cover - filesystem error path
            with self._lock:
                self._last_error = f"WAV writer error: {exc}"
        finally:
            for handle in (orig_file, proc_file):
                if handle is not None:
                    try:
                        handle.flush()
                    except Exception:
                        pass
                    try:
                        handle.close()
                    except Exception:
                        pass

    def _build_status_unlocked(self) -> RecordingStatus:
        duration_s = (
            round(float(self._frames_written) / float(self._sample_rate_hz), 3)
            if self._sample_rate_hz > 0
            else 0.0
        )
        return RecordingStatus(
            recording=self._recording,
            session_id=self._session_id,
            duration_seconds=duration_s,
            frames_written=self._frames_written,
            sample_rate_hz=self._sample_rate_hz,
            subtype=self._subtype,
            record_original=self._record_original,
            record_processed=self._record_processed,
            original_filename=self._orig_path.name if self._orig_path is not None else None,
            processed_filename=self._proc_path.name if self._proc_path is not None else None,
            dropped_blocks=self._dropped_blocks,
            last_error=self._last_error,
        )
