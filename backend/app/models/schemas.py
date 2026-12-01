"""Shared API schemas for WaveLab."""

from typing import Literal

from pydantic import BaseModel, Field, field_validator, model_validator

ALLOWED_FFT_SIZES = frozenset({64, 128, 256, 512, 1024, 2048, 4096, 8192, 16384})
ALLOWED_AUDIO_SAMPLE_RATES = frozenset({16000, 22050, 44100, 48000})
ALLOWED_AUDIO_BLOCK_SIZES = frozenset({256, 512, 1024, 2048})

WindowFunction = Literal["hann", "hamming", "blackman", "rectangular"]
SignalType = Literal[
    "sine",
    "cosine",
    "square",
    "triangle",
    "sawtooth",
    "unit_impulse",
    "unit_step",
    "exponential",
]
SignalOperationType = Literal[
    "add",
    "subtract",
    "multiply",
    "time_shift",
    "time_scale",
    "time_reversal",
    "amplitude_scale",
]


class HealthResponse(BaseModel):
    """Health check payload returned by GET /api/health."""

    status: Literal["ok"]
    app: str
    version: str
    phase: int
    timestamp_utc: str
    uptime_seconds: float


class LibraryVersions(BaseModel):
    """Installed Python and scientific/audio library versions."""

    python: str
    fastapi: str
    numpy: str
    scipy: str
    sympy: str
    sounddevice: str
    soundfile: str


class AudioSubsystemInfo(BaseModel):
    """Real-time probe status of the host PortAudio subsystem."""

    available: bool
    portaudio_version: str | None = None
    input_device_count: int = 0
    output_device_count: int = 0
    default_input_device: str | None = None
    default_output_device: str | None = None
    error: str | None = None


class ModuleReadiness(BaseModel):
    """Readiness status for each major WaveLab workspace or capability."""

    id: str
    name: str
    status: Literal["ready", "planned"]
    planned_phase: int
    description: str


class SystemInfoResponse(BaseModel):
    """System diagnostics payload returned by GET /api/system/info."""

    app: str
    version: str
    phase: int
    platform: str
    libraries: LibraryVersions
    audio_subsystem: AudioSubsystemInfo
    modules: list[ModuleReadiness]


class UserPreferences(BaseModel):
    """Persisted workspace defaults for Learning Studio and Audio Lab."""

    default_sample_rate_hz: int = Field(default=1000, ge=100, le=192000)
    default_signal_duration_s: float = Field(default=1.0, ge=0.01, le=60.0)
    default_fft_size: int = Field(default=1024)
    default_window_function: WindowFunction = "hann"
    audio_target_sample_rate_hz: int = Field(default=48000)
    audio_block_size: int = Field(default=1024)
    show_plot_grid: bool = True
    show_parameter_tooltips: bool = True

    @field_validator("default_fft_size")
    @classmethod
    def validate_fft_size(cls, value: int) -> int:
        if value not in ALLOWED_FFT_SIZES:
            allowed = ", ".join(str(v) for v in sorted(ALLOWED_FFT_SIZES))
            raise ValueError(f"default_fft_size must be one of: {allowed}")
        return value

    @field_validator("audio_target_sample_rate_hz")
    @classmethod
    def validate_audio_sample_rate(cls, value: int) -> int:
        if value not in ALLOWED_AUDIO_SAMPLE_RATES:
            allowed = ", ".join(str(v) for v in sorted(ALLOWED_AUDIO_SAMPLE_RATES))
            raise ValueError(f"audio_target_sample_rate_hz must be one of: {allowed}")
        return value

    @field_validator("audio_block_size")
    @classmethod
    def validate_audio_block_size(cls, value: int) -> int:
        if value not in ALLOWED_AUDIO_BLOCK_SIZES:
            allowed = ", ".join(str(v) for v in sorted(ALLOWED_AUDIO_BLOCK_SIZES))
            raise ValueError(f"audio_block_size must be one of: {allowed}")
        return value


class ExperimentSummary(BaseModel):
    """Summary entry for a recent Signal Learning Studio experiment."""

    id: str
    title: str
    module: str
    created_at: str


class SaveExperimentRequest(BaseModel):
    """Request payload to record a recent experiment on the Dashboard."""

    title: str = Field(..., min_length=1, max_length=120)
    module: str = Field(..., min_length=1, max_length=80)


RecordingSubtype = Literal["PCM_16", "FLOAT"]
TrackType = Literal["original", "processed", "unknown"]


class RecordingSummary(BaseModel):
    """Summary entry for a WAV recording saved on disk."""

    filename: str
    size_bytes: int
    created_at: str
    duration_seconds: float | None = None
    sample_rate_hz: int | None = None
    subtype: str | None = None
    track_type: TrackType = "unknown"


class DashboardOverviewResponse(BaseModel):
    """Aggregated overview payload returned by GET /api/dashboard/overview."""

    phase: int
    recent_experiments: list[ExperimentSummary]
    recent_recordings: list[RecordingSummary]
    audio_subsystem: AudioSubsystemInfo
    modules: list[ModuleReadiness]


# ---------------------------------------------------------------------------
# Phase 2: Signal Generator, Signal Operations, and Fourier Analysis Schemas
# ---------------------------------------------------------------------------


class SignalComponent(BaseModel):
    """Single mathematical signal component in a superposition."""

    id: str = Field(default="comp-1", min_length=1, max_length=64)
    type: SignalType = "sine"
    amplitude: float = Field(default=1.0, ge=-1000.0, le=1000.0)
    frequency_hz: float = Field(default=5.0, ge=0.0, le=100000.0)
    phase_rad: float = Field(default=0.0, ge=-100.0, le=100.0)
    time_offset_s: float = Field(default=0.0, ge=-1000.0, le=1000.0)
    decay_rate: float = Field(default=-2.0, ge=-100.0, le=100.0)
    causal: bool = True
    enabled: bool = True
    label: str | None = Field(default=None, max_length=64)


class ImpulseMarker(BaseModel):
    """Analytical location and weight of a theoretical Dirac/Kronecker impulse."""

    t: float
    amplitude: float
    label: str


class ComponentOutput(BaseModel):
    """Evaluated continuous and discrete arrays for an individual signal term."""

    id: str
    label: str
    expression: str
    continuous_values: list[float]
    discrete_values: list[float]


class SignalMetrics(BaseModel):
    """Quantitative signal and sampling diagnostics."""

    sample_count: int
    sampling_rate_hz: float
    sampling_period_s: float
    nyquist_frequency_hz: float
    max_component_frequency_hz: float
    aliasing_warning: bool
    peak_amplitude: float
    rms: float
    mean: float
    energy: float


class SignalGenerateRequest(BaseModel):
    """Request payload for POST /api/signals/generate."""

    components: list[SignalComponent] = Field(..., min_length=1, max_length=16)
    sampling_rate_hz: float = Field(default=200.0, gt=0.0, le=500000.0)
    duration_s: float = Field(default=1.0, gt=0.0, le=120.0)
    t_start_s: float = Field(default=0.0, ge=-1000.0, le=1000.0)
    include_individual_components: bool = False


class SignalGenerateResponse(BaseModel):
    """Response payload containing separate continuous and discrete traces."""

    expression: str
    continuous_time_s: list[float]
    continuous_values: list[float]
    discrete_time_s: list[float]
    discrete_values: list[float]
    impulse_markers: list[ImpulseMarker]
    individual_components: list[ComponentOutput]
    metrics: SignalMetrics


class SignalOperationRequest(BaseModel):
    """Request payload for POST /api/signals/operate."""

    operation: SignalOperationType
    primary_components: list[SignalComponent] = Field(..., min_length=1, max_length=16)
    secondary_components: list[SignalComponent] = Field(default_factory=list, max_length=16)
    sampling_rate_hz: float = Field(default=200.0, gt=0.0, le=500000.0)
    duration_s: float = Field(default=2.0, gt=0.0, le=120.0)
    t_start_s: float = Field(default=-1.0, ge=-1000.0, le=1000.0)
    time_shift_s: float = Field(default=0.25, ge=-1000.0, le=1000.0)
    time_scale: float = Field(default=2.0, ge=-100.0, le=100.0)
    amplitude_scale: float = Field(default=1.5, ge=-1000.0, le=1000.0)


class OperationMetrics(BaseModel):
    """Before/after quantitative comparison for a signal operation."""

    original_peak: float
    result_peak: float
    original_rms: float
    result_rms: float
    original_energy: float
    result_energy: float
    sample_count: int
    sampling_rate_hz: float


class SignalOperationResponse(BaseModel):
    """Response payload for POST /api/signals/operate."""

    operation: SignalOperationType
    formula: str
    explanation: str
    primary_expression: str
    secondary_expression: str | None = None
    continuous_time_s: list[float]
    original_continuous: list[float]
    secondary_continuous: list[float] | None = None
    result_continuous: list[float]
    discrete_time_s: list[float]
    original_discrete: list[float]
    secondary_discrete: list[float] | None = None
    result_discrete: list[float]
    original_impulse_markers: list[ImpulseMarker]
    result_impulse_markers: list[ImpulseMarker]
    metrics: OperationMetrics


class FFTRequest(BaseModel):
    """Request payload for POST /api/transforms/fft."""

    components: list[SignalComponent] | None = Field(default=None, max_length=16)
    samples: list[float] | None = Field(default=None, max_length=32768)
    sampling_rate_hz: float = Field(default=200.0, gt=0.0, le=500000.0)
    duration_s: float = Field(default=1.0, gt=0.0, le=120.0)
    t_start_s: float = Field(default=0.0, ge=-1000.0, le=1000.0)
    window: WindowFunction = "hann"
    fft_size: int | None = Field(default=None, ge=4, le=65536)
    remove_dc: bool = False


class DominantPeak(BaseModel):
    """Detected spectral peak in the single-sided magnitude spectrum."""

    bin_index: int
    frequency_hz: float
    magnitude_linear: float
    magnitude_db: float
    phase_rad: float
    phase_deg: float


class FourierTheoryNote(BaseModel):
    """Educational distinction between CFT, DFT, and FFT."""

    id: str
    title: str
    equation: str
    description: str


class FFTMetrics(BaseModel):
    """Windowed DFT/FFT frequency resolution and scaling metrics."""

    sample_count: int
    fft_size: int
    sampling_rate_hz: float
    nyquist_hz: float
    bin_spacing_hz: float
    true_resolution_hz: float
    window: WindowFunction
    window_coherent_gain: float
    window_enbw_bins: float
    zero_padded: bool
    dc_removed: bool


class FFTResponse(BaseModel):
    """Response payload for POST /api/transforms/fft."""

    expression: str | None = None
    time_s: list[float]
    time_values: list[float]
    windowed_values: list[float]
    frequencies_hz: list[float]
    magnitude_linear: list[float]
    magnitude_db: list[float]
    phase_rad: list[float]
    phase_deg: list[float]
    dominant_peaks: list[DominantPeak]
    metrics: FFTMetrics
    theory_notes: list[FourierTheoryNote]


# ---------------------------------------------------------------------------
# Phase 3: Laplace, Z-Transform, Convolution, LTI Systems & Sampling Schemas
# ---------------------------------------------------------------------------


ZSequenceType = Literal["unit_impulse", "unit_step", "exponential", "finite_sequence"]
LTISystemPreset = Literal[
    "moving_average",
    "first_order_lowpass",
    "first_difference",
    "echo",
    "custom",
]
LTIInputPreset = Literal[
    "noisy_sine",
    "unit_step",
    "unit_impulse",
    "square_pulse",
    "custom",
]


class ComplexPoint(BaseModel):
    """Pole or zero location in the complex s-plane or z-plane."""

    re: float
    im: float
    magnitude: float
    angle_rad: float
    multiplicity: int = 1


class LaplaceRequest(BaseModel):
    """Request payload for POST /api/transforms/laplace."""

    expression: str = Field(..., min_length=1, max_length=200)
    direction: Literal["forward", "inverse"] = "forward"


class LaplaceResponse(BaseModel):
    """Response payload for symbolic forward/inverse Laplace transforms."""

    direction: Literal["forward", "inverse"]
    input_expression: str
    input_latex: str
    symbolic_result: str
    result_latex: str
    roc_description: str | None = None
    roc_abscissa: float | None = None
    is_rational: bool
    poles: list[ComplexPoint]
    zeros: list[ComplexPoint]
    derivation_steps: list[str]
    numerical_preview_t: list[float] | None = None
    numerical_preview_y: list[float] | None = None
    notes: list[str]


class ZTransformRequest(BaseModel):
    """Request payload for POST /api/transforms/z-transform."""

    mode: Literal["forward", "inverse"] = "forward"
    sequence_type: ZSequenceType = "exponential"
    amplitude: float = Field(default=1.0, ge=-1000.0, le=1000.0)
    base_a: float = Field(default=0.7, ge=-100.0, le=100.0)
    delay_n0: int = Field(default=0, ge=0, le=16)
    n_power: int = Field(default=0, ge=0, le=1)
    finite_values: list[float] = Field(
        default_factory=lambda: [1.0, 2.0, -1.0, 0.5],
        max_length=32,
    )
    n_start: int = Field(default=0, ge=-16, le=16)
    expression: str | None = Field(default=None, max_length=200)
    preview_length: int = Field(default=20, ge=4, le=64)


class ZTransformResponse(BaseModel):
    """Response payload for forward and inverse Z-transform analysis."""

    mode: Literal["forward", "inverse"]
    input_description: str
    symbolic_result: str | None = None
    result_latex: str | None = None
    roc_description: str | None = None
    roc_type: Literal["all", "exterior", "all_except_zero", "finite_nonzero", "unknown"]
    roc_inner_radius: float | None = None
    is_bibo_stable: bool | None = None
    sequence_n: list[int]
    sequence_values: list[float]
    poles: list[ComplexPoint]
    zeros: list[ComplexPoint]
    derivation_steps: list[str]
    notes: list[str]


class ConvolutionRequest(BaseModel):
    """Request payload for POST /api/systems/convolution."""

    x_values: list[float] = Field(..., min_length=1, max_length=64)
    x_start: int = Field(default=0, ge=-64, le=64)
    h_values: list[float] = Field(..., min_length=1, max_length=64)
    h_start: int = Field(default=0, ge=-64, le=64)


class ConvolutionStep(BaseModel):
    """Single shift step n in y[n] = sum_k x[k] * h[n - k]."""

    n: int
    h_flipped_shifted: list[float]
    product: list[float]
    y_value: float
    equation_breakdown: str


class ConvolutionResponse(BaseModel):
    """Full step-by-step discrete-time convolution response."""

    k_axis: list[int]
    x_aligned: list[float]
    x_n: list[int]
    x_values: list[float]
    h_n: list[int]
    h_values: list[float]
    y_n: list[int]
    y_values: list[float]
    steps: list[ConvolutionStep]
    total_energy_y: float


class LTISystemRequest(BaseModel):
    """Request payload for POST /api/systems/lti."""

    system_preset: LTISystemPreset = "moving_average"
    input_preset: LTIInputPreset = "noisy_sine"
    ma_order: int = Field(default=5, ge=2, le=32)
    lowpass_alpha: float = Field(default=0.8, gt=-0.99, lt=0.999)
    echo_gain: float = Field(default=0.6, ge=-2.0, le=2.0)
    echo_delay: int = Field(default=6, ge=1, le=32)
    impulse_length: int = Field(default=32, ge=8, le=128)
    input_length: int = Field(default=64, ge=8, le=256)
    custom_h: list[float] | None = Field(default=None, max_length=64)
    custom_x: list[float] | None = Field(default=None, max_length=256)


class LTISystemResponse(BaseModel):
    """Response payload for LTI system time & frequency characterization."""

    system_name: str
    difference_equation: str
    description: str
    is_causal: bool
    is_bibo_stable: bool
    dc_gain: float
    x_n: list[int]
    x_values: list[float]
    h_n: list[int]
    h_values: list[float]
    y_n: list[int]
    y_values: list[float]
    step_n: list[int]
    step_values: list[float]
    freq_normalized: list[float]
    freq_rad: list[float]
    mag_linear: list[float]
    mag_db: list[float]
    phase_rad: list[float]


class SamplingRequest(BaseModel):
    """Request payload for POST /api/systems/sampling."""

    signal_frequency_hz: float = Field(default=45.0, gt=0.0, le=100000.0)
    amplitude: float = Field(default=1.0, gt=0.0, le=1000.0)
    phase_rad: float = Field(default=0.0, ge=-100.0, le=100.0)
    sampling_rate_hz: float = Field(default=60.0, gt=0.0, le=500000.0)
    duration_s: float = Field(default=0.5, gt=0.0, le=60.0)
    reconstruction: Literal["sinc", "zoh"] = "sinc"


class SamplingResponse(BaseModel):
    """Response payload for Nyquist sampling, aliasing, and reconstruction experiments."""

    signal_frequency_hz: float
    sampling_rate_hz: float
    nyquist_frequency_hz: float
    nyquist_rate_hz: float
    nyquist_ratio: float
    is_aliased: bool
    apparent_frequency_hz: float
    phase_inverted: bool
    reconstruction_method: Literal["sinc", "zoh"]
    continuous_time_s: list[float]
    original_continuous: list[float]
    aliased_continuous: list[float]
    reconstructed_continuous: list[float]
    discrete_time_s: list[float]
    discrete_values: list[float]
    spectrum_freqs_hz: list[float]
    spectrum_magnitude: list[float]
    reconstruction_rmse: float
    explanation: str


# ---------------------------------------------------------------------------
# Phases 4-5: Real-Time Audio Lab Acquisition & Spectral Gating Schemas
# ---------------------------------------------------------------------------


class AudioDeviceInfo(BaseModel):
    """Metadata describing a host audio input or output device."""

    id: int
    name: str
    max_input_channels: int
    max_output_channels: int
    default_samplerate: float
    hostapi_name: str
    is_default_input: bool
    is_default_output: bool


class AudioDevicesResponse(BaseModel):
    """Enumerated audio input and output devices from PortAudio."""

    available: bool
    input_devices: list[AudioDeviceInfo]
    output_devices: list[AudioDeviceInfo]
    default_input_id: int | None = None
    default_output_id: int | None = None
    error: str | None = None


class NoiseSuppressionParams(BaseModel):
    """Real-time STFT spectral gating parameters."""

    enabled: bool = True
    strength: float = Field(default=0.75, ge=0.0, le=1.0)
    noise_floor_db: float = Field(default=-24.0, ge=-60.0, le=0.0)
    smoothing: float = Field(default=0.65, ge=0.0, le=0.95)
    freq_min_hz: float = Field(default=60.0, ge=0.0, le=23900.0)
    freq_max_hz: float = Field(default=20000.0, gt=0.0, le=24000.0)

    @model_validator(mode="after")
    def validate_frequency_band(self) -> "NoiseSuppressionParams":
        if self.freq_min_hz >= self.freq_max_hz:
            raise ValueError("freq_min_hz must be strictly less than freq_max_hz.")
        return self


class AudioMonitoringConfig(BaseModel):
    """Opt-in processed audio playback monitoring configuration."""

    enabled: bool = False
    output_device_id: int | None = None
    volume: float = Field(default=1.0, ge=0.0, le=2.0)
    muted: bool = False


class AudioStartRequest(BaseModel):
    """Request payload for POST /api/audio/start."""

    input_device_id: int | None = None
    output_device_id: int | None = None
    sample_rate_hz: int = Field(default=48000, ge=8000, le=192000)
    block_size: int = Field(default=512)
    monitoring_enabled: bool = False

    @field_validator("block_size")
    @classmethod
    def validate_block_size(cls, value: int) -> int:
        if value not in ALLOWED_AUDIO_BLOCK_SIZES:
            allowed = ", ".join(str(v) for v in sorted(ALLOWED_AUDIO_BLOCK_SIZES))
            raise ValueError(f"block_size must be one of: {allowed}")
        return value


class AudioCalibrateRequest(BaseModel):
    """Request payload for POST /api/audio/calibrate."""

    duration_s: float = Field(default=1.5, ge=0.5, le=5.0)


class CalibrationStatus(BaseModel):
    """Background noise profile calibration state."""

    state: Literal["uncalibrated", "calibrating", "calibrated"]
    progress: float = Field(default=0.0, ge=0.0, le=1.0)
    frames_collected: int = 0
    frames_target: int = 0
    noise_floor_db: float | None = None
    calibrated_at_utc: str | None = None


class AudioPipelineMetrics(BaseModel):
    """Measured DSP timing, latency, buffer health, and audio levels."""

    processing_time_ms: float = 0.0
    algorithmic_latency_ms: float = 0.0
    input_overflows: int = 0
    output_underflows: int = 0
    frames_processed: int = 0
    input_rms_db: float = -80.0
    output_rms_db: float = -80.0
    input_peak_db: float = -80.0
    output_peak_db: float = -80.0


class RecordingStartRequest(BaseModel):
    """Request payload for POST /api/audio/record/start."""

    record_original: bool = True
    record_processed: bool = True
    subtype: RecordingSubtype = "PCM_16"
    label: str | None = Field(default=None, max_length=40)

    @model_validator(mode="after")
    def validate_selected_tracks(self) -> "RecordingStartRequest":
        if not self.record_original and not self.record_processed:
            raise ValueError("Select at least one track (original or processed) to record.")
        return self


class RecordingStatus(BaseModel):
    """Live state of dual-stream original/processed WAV recording."""

    recording: bool = False
    session_id: str | None = None
    duration_seconds: float = 0.0
    frames_written: int = 0
    sample_rate_hz: int = 48000
    subtype: RecordingSubtype = "PCM_16"
    record_original: bool = True
    record_processed: bool = True
    original_filename: str | None = None
    processed_filename: str | None = None
    dropped_blocks: int = 0
    last_error: str | None = None


class RecordingStopResponse(BaseModel):
    """Response payload returned after finalizing active WAV recording(s)."""

    recording: RecordingStatus
    files: list[RecordingSummary]


class RecordingListResponse(BaseModel):
    """Response payload for GET /api/audio/recordings."""

    recordings: list[RecordingSummary]
    recordings_dir: str


class AudioSessionStatus(BaseModel):
    """Live state of the real-time audio acquisition and suppression pipeline."""

    running: bool
    input_device_id: int | None = None
    input_device_name: str | None = None
    output_device_id: int | None = None
    output_device_name: str | None = None
    sample_rate_hz: int = 48000
    sample_rate_fallback_used: bool = False
    block_size: int = 512
    fft_size: int = 1024
    hop_size: int = 256
    suppression: NoiseSuppressionParams = Field(default_factory=NoiseSuppressionParams)
    monitoring: AudioMonitoringConfig = Field(default_factory=AudioMonitoringConfig)
    calibration: CalibrationStatus = Field(
        default_factory=lambda: CalibrationStatus(state="uncalibrated")
    )
    metrics: AudioPipelineMetrics = Field(default_factory=AudioPipelineMetrics)
    recording: RecordingStatus = Field(default_factory=RecordingStatus)
    last_error: str | None = None
