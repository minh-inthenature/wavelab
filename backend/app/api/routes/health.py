"""Health, system diagnostics, dashboard overview, and settings endpoints."""

from datetime import datetime, timezone
import platform
import time

import fastapi
from fastapi import APIRouter, Request
import numpy
import scipy
try:
    import sounddevice as sd
except OSError:
    sd = None  # type: ignore[assignment]
try:
    import soundfile as sf
except OSError:
    sf = None  # type: ignore[assignment]
import sympy

from app.audio.recorder import list_recordings
from app.core.config import Settings
from app.core.experiment_store import ExperimentStore
from app.core.preferences_store import PreferencesStore
from app.models.schemas import (
    AudioSubsystemInfo,
    DashboardOverviewResponse,
    ExperimentSummary,
    HealthResponse,
    LibraryVersions,
    ModuleReadiness,
    RecordingSummary,
    SaveExperimentRequest,
    SystemInfoResponse,
    UserPreferences,
)

router = APIRouter(prefix="/api", tags=["system"])


def probe_audio_subsystem() -> AudioSubsystemInfo:
    """Safely inspect PortAudio devices without failing if audio hardware is absent."""
    if sd is None:
        return AudioSubsystemInfo(
            available=False,
            error="PortAudio library is not available in this environment.",
        )
    try:
        pa_raw = sd.get_portaudio_version()
        pa_version = str(pa_raw[1]) if isinstance(pa_raw, tuple) and len(pa_raw) > 1 else str(pa_raw)

        devices = list(sd.query_devices())
        input_count = sum(1 for dev in devices if dev.get("max_input_channels", 0) > 0)
        output_count = sum(1 for dev in devices if dev.get("max_output_channels", 0) > 0)

        default_in_name: str | None = None
        default_out_name: str | None = None
        defaults = sd.default.device
        if defaults is not None:
            in_idx = defaults[0]
            out_idx = defaults[1]
            if isinstance(in_idx, int) and 0 <= in_idx < len(devices):
                default_in_name = str(devices[in_idx].get("name", "")) or None
            if isinstance(out_idx, int) and 0 <= out_idx < len(devices):
                default_out_name = str(devices[out_idx].get("name", "")) or None

        return AudioSubsystemInfo(
            available=True,
            portaudio_version=pa_version,
            input_device_count=input_count,
            output_device_count=output_count,
            default_input_device=default_in_name,
            default_output_device=default_out_name,
            error=None,
        )
    except Exception as exc:  # pragma: no cover - hardware/driver dependent
        return AudioSubsystemInfo(
            available=False,
            portaudio_version=None,
            input_device_count=0,
            output_device_count=0,
            default_input_device=None,
            default_output_device=None,
            error=str(exc),
        )


def build_module_readiness() -> list[ModuleReadiness]:
    """Return accurate phase readiness metadata for all WaveLab modules."""
    return [
        ModuleReadiness(
            id="foundation",
            name="Core Platform & Settings",
            status="ready",
            planned_phase=1,
            description="Health diagnostics, workspace navigation, and persisted engineering defaults.",
        ),
        ModuleReadiness(
            id="signal-generator",
            name="Signal Generator & Operations",
            status="ready",
            planned_phase=2,
            description="Multi-component waveform synthesis and time/amplitude transformations.",
        ),
        ModuleReadiness(
            id="fourier",
            name="Fourier Analysis (DFT / FFT)",
            status="ready",
            planned_phase=2,
            description="Windowed FFT magnitude/phase spectra, frequency resolution, and dominant peak detection.",
        ),
        ModuleReadiness(
            id="symbolic-transforms",
            name="Laplace & Z-Transform",
            status="ready",
            planned_phase=3,
            description="SymPy symbolic transforms, inverse transforms, ROC, and pole-zero visualization.",
        ),
        ModuleReadiness(
            id="convolution-lti",
            name="Convolution & LTI Systems",
            status="ready",
            planned_phase=3,
            description="Step-by-step discrete convolution y[n] = x[n] * h[n] and LTI system presets.",
        ),
        ModuleReadiness(
            id="audio-acquisition",
            name="Microphone Acquisition",
            status="ready",
            planned_phase=4,
            description="Non-blocking SoundDevice capture, device selection, and WebSocket waveform telemetry.",
        ),
        ModuleReadiness(
            id="noise-suppression",
            name="Real-Time Noise Suppression",
            status="ready",
            planned_phase=5,
            description="Noise profile calibration, STFT spectral gating, overlap-add output, and live spectrograms.",
        ),
        ModuleReadiness(
            id="recording-export",
            name="Recording & WAV Export",
            status="ready",
            planned_phase=6,
            description="Dual-stream original/processed WAV recording and export management.",
        ),
    ]


def scan_recordings(settings: Settings) -> list[RecordingSummary]:
    """Return WAV recordings found on disk in recordings_dir."""
    return list_recordings(settings.recordings_dir, limit=20)


@router.get("/health", response_model=HealthResponse)
async def get_health(request: Request) -> HealthResponse:
    """Return backend liveness, current phase, and process uptime."""
    settings: Settings = request.app.state.settings
    started_monotonic: float = request.app.state.started_monotonic
    uptime = max(0.0, round(time.monotonic() - started_monotonic, 3))
    return HealthResponse(
        status="ok",
        app=settings.app_name,
        version=settings.app_version,
        phase=settings.current_phase,
        timestamp_utc=datetime.now(timezone.utc).isoformat(),
        uptime_seconds=uptime,
    )


@router.get("/system/info", response_model=SystemInfoResponse)
async def get_system_info(request: Request) -> SystemInfoResponse:
    """Return runtime library versions, audio subsystem probe, and module readiness."""
    settings: Settings = request.app.state.settings
    return SystemInfoResponse(
        app=settings.app_name,
        version=settings.app_version,
        phase=settings.current_phase,
        platform=platform.platform(),
        libraries=LibraryVersions(
            python=platform.python_version(),
            fastapi=fastapi.__version__,
            numpy=numpy.__version__,
            scipy=scipy.__version__,
            sympy=sympy.__version__,
            sounddevice=sd.__version__ if sd is not None else "unavailable",
            soundfile=sf.__version__ if sf is not None else "unavailable",
        ),
        audio_subsystem=probe_audio_subsystem(),
        modules=build_module_readiness(),
    )


@router.get("/dashboard/overview", response_model=DashboardOverviewResponse)
async def get_dashboard_overview(request: Request) -> DashboardOverviewResponse:
    """Return dashboard overview with genuine experiments, recordings, audio status, and module readiness."""
    settings: Settings = request.app.state.settings
    experiment_store: ExperimentStore = request.app.state.experiment_store
    return DashboardOverviewResponse(
        phase=settings.current_phase,
        recent_experiments=experiment_store.list_recent(),
        recent_recordings=scan_recordings(settings),
        audio_subsystem=probe_audio_subsystem(),
        modules=build_module_readiness(),
    )


@router.post("/experiments", response_model=ExperimentSummary, status_code=201)
async def save_experiment(
    payload: SaveExperimentRequest,
    request: Request,
) -> ExperimentSummary:
    """Record a saved Signal Learning Studio experiment for Dashboard history."""
    experiment_store: ExperimentStore = request.app.state.experiment_store
    return experiment_store.add(title=payload.title, module=payload.module)


@router.delete("/experiments")
async def clear_experiments(request: Request) -> dict[str, bool]:
    """Clear saved experiment history."""
    experiment_store: ExperimentStore = request.app.state.experiment_store
    experiment_store.clear()
    return {"cleared": True}


@router.get("/settings", response_model=UserPreferences)
async def get_preferences(request: Request) -> UserPreferences:
    """Return persisted workspace defaults."""
    store: PreferencesStore = request.app.state.preferences_store
    return store.load()


@router.put("/settings", response_model=UserPreferences)
async def update_preferences(
    payload: UserPreferences,
    request: Request,
) -> UserPreferences:
    """Validate and persist updated workspace defaults."""
    store: PreferencesStore = request.app.state.preferences_store
    return store.save(payload)


@router.post("/settings/reset", response_model=UserPreferences)
async def reset_preferences(request: Request) -> UserPreferences:
    """Reset workspace defaults back to factory values."""
    store: PreferencesStore = request.app.state.preferences_store
    return store.reset()
