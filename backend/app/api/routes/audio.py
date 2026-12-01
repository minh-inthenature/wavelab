"""Real-Time Audio Lab API routes and WebSocket telemetry stream (Phases 4-6)."""

import asyncio

from fastapi import APIRouter, Query, Request, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse

from app.audio.audio_manager import AudioManager
from app.models.schemas import (
    AudioCalibrateRequest,
    AudioDevicesResponse,
    AudioMonitoringConfig,
    AudioSessionStatus,
    AudioStartRequest,
    CalibrationStatus,
    NoiseSuppressionParams,
    RecordingListResponse,
    RecordingStartRequest,
    RecordingStatus,
    RecordingStopResponse,
)

router = APIRouter(tags=["audio"])


def _get_manager(request: Request) -> AudioManager:
    return request.app.state.audio_manager


@router.get("/api/audio/status", response_model=AudioSessionStatus)
async def audio_status(request: Request) -> AudioSessionStatus:
    """Return current real-time audio acquisition and suppression pipeline state."""
    return _get_manager(request).get_status()


@router.get("/api/audio/devices", response_model=AudioDevicesResponse)
async def list_audio_devices(request: Request) -> AudioDevicesResponse:
    """Enumerate available host input and output audio devices."""
    return _get_manager(request).list_devices()


@router.post("/api/audio/start", response_model=AudioSessionStatus)
async def start_audio_session(
    payload: AudioStartRequest,
    request: Request,
) -> AudioSessionStatus:
    """Start non-blocking SoundDevice microphone capture and STFT processing worker."""
    return _get_manager(request).start(payload)


@router.post("/api/audio/stop", response_model=AudioSessionStatus)
async def stop_audio_session(request: Request) -> AudioSessionStatus:
    """Stop active microphone capture and monitoring playback."""
    return _get_manager(request).stop()


@router.put("/api/audio/params", response_model=AudioSessionStatus)
async def update_audio_params(
    payload: NoiseSuppressionParams,
    request: Request,
) -> AudioSessionStatus:
    """Update STFT spectral gating parameters in real time."""
    return _get_manager(request).update_params(payload)


@router.put("/api/audio/monitoring", response_model=AudioSessionStatus)
async def update_audio_monitoring(
    payload: AudioMonitoringConfig,
    request: Request,
) -> AudioSessionStatus:
    """Configure opt-in processed audio playback monitoring."""
    return _get_manager(request).update_monitoring(payload)


@router.post("/api/audio/calibrate", response_model=CalibrationStatus)
async def start_noise_calibration(
    request: Request,
    payload: AudioCalibrateRequest | None = None,
) -> CalibrationStatus:
    """Begin background noise profile calibration over the active audio stream."""
    duration_s = payload.duration_s if payload is not None else 1.5
    return _get_manager(request).start_calibration(duration_s=duration_s)


@router.post("/api/audio/calibrate/reset", response_model=CalibrationStatus)
async def reset_noise_calibration(request: Request) -> CalibrationStatus:
    """Clear the calibrated noise profile."""
    return _get_manager(request).reset_calibration()


@router.post("/api/audio/record/start", response_model=RecordingStatus)
async def start_recording(
    request: Request,
    payload: RecordingStartRequest | None = None,
) -> RecordingStatus:
    """Start non-blocking dual-stream original/processed WAV recording."""
    resolved = payload or RecordingStartRequest()
    return _get_manager(request).start_recording(resolved)


@router.post("/api/audio/record/stop", response_model=RecordingStopResponse)
async def stop_recording(request: Request) -> RecordingStopResponse:
    """Stop active WAV recording and finalize RIFF headers on disk."""
    return _get_manager(request).stop_recording()


@router.get("/api/audio/recordings", response_model=RecordingListResponse)
async def list_audio_recordings(request: Request) -> RecordingListResponse:
    """List finalized WAV recordings stored in backend recordings_dir."""
    return _get_manager(request).list_recordings()


@router.get("/api/audio/recordings/{filename}")
async def get_audio_recording(
    filename: str,
    request: Request,
    download: bool = Query(default=False),
) -> FileResponse:
    """Stream or download a saved WAV recording."""
    path = _get_manager(request).get_recording_path(filename)
    if download:
        return FileResponse(path=path, media_type="audio/wav", filename=path.name)
    return FileResponse(path=path, media_type="audio/wav")


@router.delete("/api/audio/recordings/{filename}")
async def delete_audio_recording(
    filename: str,
    request: Request,
) -> dict[str, object]:
    """Delete a saved WAV recording from disk."""
    return _get_manager(request).delete_recording(filename)


@router.websocket("/ws/audio/stream")
async def audio_stream_socket(websocket: WebSocket) -> None:
    """Stream decimated real-time waveforms, spectra, and status over WebSocket (~20 Hz)."""
    await websocket.accept()
    manager: AudioManager = websocket.app.state.audio_manager
    try:
        while True:
            frame = await asyncio.to_thread(manager.get_telemetry_frame)
            await websocket.send_json(frame)
            try:
                await asyncio.wait_for(websocket.receive_text(), timeout=0.05)
            except asyncio.TimeoutError:
                pass
    except WebSocketDisconnect:
        return
    except Exception:
        return
