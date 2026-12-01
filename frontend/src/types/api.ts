export interface HealthResponse {
  status: 'ok';
  app: string;
  version: string;
  phase: number;
  timestamp_utc: string;
  uptime_seconds: number;
}

export interface LibraryVersions {
  python: string;
  fastapi: string;
  numpy: string;
  scipy: string;
  sympy: string;
  sounddevice: string;
  soundfile: string;
}

export interface AudioSubsystemInfo {
  available: boolean;
  portaudio_version: string | null;
  input_device_count: number;
  output_device_count: number;
  default_input_device: string | null;
  default_output_device: string | null;
  error: string | null;
}

export interface ModuleReadiness {
  id: string;
  name: string;
  status: 'ready' | 'planned';
  planned_phase: number;
  description: string;
}

export interface SystemInfoResponse {
  app: string;
  version: string;
  phase: number;
  platform: string;
  libraries: LibraryVersions;
  audio_subsystem: AudioSubsystemInfo;
  modules: ModuleReadiness[];
}

export type WindowFunction = 'hann' | 'hamming' | 'blackman' | 'rectangular';

export type SignalType =
  | 'sine'
  | 'cosine'
  | 'square'
  | 'triangle'
  | 'sawtooth'
  | 'unit_impulse'
  | 'unit_step'
  | 'exponential';

export type SignalOperationType =
  | 'add'
  | 'subtract'
  | 'multiply'
  | 'time_shift'
  | 'time_scale'
  | 'time_reversal'
  | 'amplitude_scale';

export interface UserPreferences {
  default_sample_rate_hz: number;
  default_signal_duration_s: number;
  default_fft_size: number;
  default_window_function: WindowFunction;
  audio_target_sample_rate_hz: number;
  audio_block_size: number;
  show_plot_grid: boolean;
  show_parameter_tooltips: boolean;
}

export interface ExperimentSummary {
  id: string;
  title: string;
  module: string;
  created_at: string;
}

export type RecordingSubtype = 'PCM_16' | 'FLOAT';
export type TrackType = 'original' | 'processed' | 'unknown';

export interface RecordingSummary {
  filename: string;
  size_bytes: number;
  created_at: string;
  duration_seconds: number | null;
  sample_rate_hz?: number | null;
  subtype?: string | null;
  track_type?: TrackType;
}

export interface DashboardOverviewResponse {
  phase: number;
  recent_experiments: ExperimentSummary[];
  recent_recordings: RecordingSummary[];
  audio_subsystem: AudioSubsystemInfo;
  modules: ModuleReadiness[];
}

export interface ModuleStatusResponse {
  module: string;
  implemented: boolean;
  implemented_phase?: number;
  implemented_endpoints?: string[];
  planned_phase?: number;
  planned_phases?: Record<string, number>;
  planned_endpoints?: string[];
  endpoints?: string[];
  audio_subsystem?: AudioSubsystemInfo;
}

export interface ApiErrorBody {
  error?: {
    code?: string;
    message?: string;
    details?: Record<string, unknown>;
  };
  detail?: unknown;
}

// ---------------------------------------------------------------------------
// Phase 2: Signal Generator, Signal Operations, and FFT Analysis Types
// ---------------------------------------------------------------------------

export interface SignalComponent {
  id: string;
  type: SignalType;
  amplitude: number;
  frequency_hz: number;
  phase_rad: number;
  time_offset_s: number;
  decay_rate: number;
  causal: boolean;
  enabled: boolean;
  label?: string | null;
}

export interface ImpulseMarker {
  t: number;
  amplitude: number;
  label: string;
}

export interface ComponentOutput {
  id: string;
  label: string;
  expression: string;
  continuous_values: number[];
  discrete_values: number[];
}

export interface SignalMetrics {
  sample_count: number;
  sampling_rate_hz: number;
  sampling_period_s: number;
  nyquist_frequency_hz: number;
  max_component_frequency_hz: number;
  aliasing_warning: boolean;
  peak_amplitude: number;
  rms: number;
  mean: number;
  energy: number;
}

export interface SignalGenerateRequest {
  components: SignalComponent[];
  sampling_rate_hz: number;
  duration_s: number;
  t_start_s: number;
  include_individual_components: boolean;
}

export interface SignalGenerateResponse {
  expression: string;
  continuous_time_s: number[];
  continuous_values: number[];
  discrete_time_s: number[];
  discrete_values: number[];
  impulse_markers: ImpulseMarker[];
  individual_components: ComponentOutput[];
  metrics: SignalMetrics;
}

export interface SignalOperationRequest {
  operation: SignalOperationType;
  primary_components: SignalComponent[];
  secondary_components: SignalComponent[];
  sampling_rate_hz: number;
  duration_s: number;
  t_start_s: number;
  time_shift_s: number;
  time_scale: number;
  amplitude_scale: number;
}

export interface OperationMetrics {
  original_peak: number;
  result_peak: number;
  original_rms: number;
  result_rms: number;
  original_energy: number;
  result_energy: number;
  sample_count: number;
  sampling_rate_hz: number;
}

export interface SignalOperationResponse {
  operation: SignalOperationType;
  formula: string;
  explanation: string;
  primary_expression: string;
  secondary_expression: string | null;
  continuous_time_s: number[];
  original_continuous: number[];
  secondary_continuous: number[] | null;
  result_continuous: number[];
  discrete_time_s: number[];
  original_discrete: number[];
  secondary_discrete: number[] | null;
  result_discrete: number[];
  original_impulse_markers: ImpulseMarker[];
  result_impulse_markers: ImpulseMarker[];
  metrics: OperationMetrics;
}

export interface FFTRequest {
  components?: SignalComponent[] | null;
  samples?: number[] | null;
  sampling_rate_hz: number;
  duration_s: number;
  t_start_s: number;
  window: WindowFunction;
  fft_size?: number | null;
  remove_dc: boolean;
}

export interface DominantPeak {
  bin_index: number;
  frequency_hz: number;
  magnitude_linear: number;
  magnitude_db: number;
  phase_rad: number;
  phase_deg: number;
}

export interface FourierTheoryNote {
  id: string;
  title: string;
  equation: string;
  description: string;
}

export interface FFTMetrics {
  sample_count: number;
  fft_size: number;
  sampling_rate_hz: number;
  nyquist_hz: number;
  bin_spacing_hz: number;
  true_resolution_hz: number;
  window: WindowFunction;
  window_coherent_gain: number;
  window_enbw_bins: number;
  zero_padded: boolean;
  dc_removed: boolean;
}

export interface FFTResponse {
  expression: string | null;
  time_s: number[];
  time_values: number[];
  windowed_values: number[];
  frequencies_hz: number[];
  magnitude_linear: number[];
  magnitude_db: number[];
  phase_rad: number[];
  phase_deg: number[];
  dominant_peaks: DominantPeak[];
  metrics: FFTMetrics;
  theory_notes: FourierTheoryNote[];
}

// ---------------------------------------------------------------------------
// Phase 3: Laplace, Z-Transform, Convolution, LTI Systems & Sampling Types
// ---------------------------------------------------------------------------

export type ZSequenceType =
  | 'unit_impulse'
  | 'unit_step'
  | 'exponential'
  | 'finite_sequence';

export type LTISystemPreset =
  | 'moving_average'
  | 'first_order_lowpass'
  | 'first_difference'
  | 'echo'
  | 'custom';

export type LTIInputPreset =
  | 'noisy_sine'
  | 'unit_step'
  | 'unit_impulse'
  | 'square_pulse'
  | 'custom';

export interface ComplexPoint {
  re: number;
  im: number;
  magnitude: number;
  angle_rad: number;
  multiplicity: number;
}

export interface LaplaceRequest {
  expression: string;
  direction: 'forward' | 'inverse';
}

export interface LaplaceResponse {
  direction: 'forward' | 'inverse';
  input_expression: string;
  input_latex: string;
  symbolic_result: string;
  result_latex: string;
  roc_description: string | null;
  roc_abscissa: number | null;
  is_rational: boolean;
  poles: ComplexPoint[];
  zeros: ComplexPoint[];
  derivation_steps: string[];
  numerical_preview_t: number[] | null;
  numerical_preview_y: number[] | null;
  notes: string[];
}

export interface ZTransformRequest {
  mode: 'forward' | 'inverse';
  sequence_type?: ZSequenceType;
  amplitude?: number;
  base_a?: number;
  delay_n0?: number;
  n_power?: number;
  finite_values?: number[];
  n_start?: number;
  expression?: string | null;
  preview_length?: number;
}

export interface ZTransformResponse {
  mode: 'forward' | 'inverse';
  input_description: string;
  symbolic_result: string | null;
  result_latex: string | null;
  roc_description: string | null;
  roc_type: 'all' | 'exterior' | 'all_except_zero' | 'finite_nonzero' | 'unknown';
  roc_inner_radius: number | null;
  is_bibo_stable: boolean | null;
  sequence_n: number[];
  sequence_values: number[];
  poles: ComplexPoint[];
  zeros: ComplexPoint[];
  derivation_steps: string[];
  notes: string[];
}

export interface ConvolutionRequest {
  x_values: number[];
  x_start: number;
  h_values: number[];
  h_start: number;
}

export interface ConvolutionStep {
  n: number;
  h_flipped_shifted: number[];
  product: number[];
  y_value: number;
  equation_breakdown: string;
}

export interface ConvolutionResponse {
  k_axis: number[];
  x_aligned: number[];
  x_n: number[];
  x_values: number[];
  h_n: number[];
  h_values: number[];
  y_n: number[];
  y_values: number[];
  steps: ConvolutionStep[];
  total_energy_y: number;
}

export interface LTISystemRequest {
  system_preset: LTISystemPreset;
  input_preset: LTIInputPreset;
  ma_order: number;
  lowpass_alpha: number;
  echo_gain: number;
  echo_delay: number;
  impulse_length: number;
  input_length: number;
  custom_h?: number[] | null;
  custom_x?: number[] | null;
}

export interface LTISystemResponse {
  system_name: string;
  difference_equation: string;
  description: string;
  is_causal: boolean;
  is_bibo_stable: boolean;
  dc_gain: number;
  x_n: number[];
  x_values: number[];
  h_n: number[];
  h_values: number[];
  y_n: number[];
  y_values: number[];
  step_n: number[];
  step_values: number[];
  freq_normalized: number[];
  freq_rad: number[];
  mag_linear: number[];
  mag_db: number[];
  phase_rad: number[];
}

export interface SamplingRequest {
  signal_frequency_hz: number;
  amplitude: number;
  phase_rad: number;
  sampling_rate_hz: number;
  duration_s: number;
  reconstruction: 'sinc' | 'zoh';
}

export interface SamplingResponse {
  signal_frequency_hz: number;
  sampling_rate_hz: number;
  nyquist_frequency_hz: number;
  nyquist_rate_hz: number;
  nyquist_ratio: number;
  is_aliased: boolean;
  apparent_frequency_hz: number;
  phase_inverted: boolean;
  reconstruction_method: 'sinc' | 'zoh';
  continuous_time_s: number[];
  original_continuous: number[];
  aliased_continuous: number[];
  reconstructed_continuous: number[];
  discrete_time_s: number[];
  discrete_values: number[];
  spectrum_freqs_hz: number[];
  spectrum_magnitude: number[];
  reconstruction_rmse: number;
  explanation: string;
}

// ---------------------------------------------------------------------------
// Phases 4-5: Real-Time Audio Lab Types
// ---------------------------------------------------------------------------

export interface AudioDeviceInfo {
  id: number;
  name: string;
  max_input_channels: number;
  max_output_channels: number;
  default_samplerate: number;
  hostapi_name: string;
  is_default_input: boolean;
  is_default_output: boolean;
}

export interface AudioDevicesResponse {
  available: boolean;
  input_devices: AudioDeviceInfo[];
  output_devices: AudioDeviceInfo[];
  default_input_id: number | null;
  default_output_id: number | null;
  error: string | null;
}

export interface NoiseSuppressionParams {
  enabled: boolean;
  strength: number;
  noise_floor_db: number;
  smoothing: number;
  freq_min_hz: number;
  freq_max_hz: number;
}

export interface AudioMonitoringConfig {
  enabled: boolean;
  output_device_id: number | null;
  volume: number;
  muted: boolean;
}

export interface AudioStartRequest {
  input_device_id: number | null;
  output_device_id: number | null;
  sample_rate_hz: number;
  block_size: number;
  monitoring_enabled: boolean;
}

export interface CalibrationStatus {
  state: 'uncalibrated' | 'calibrating' | 'calibrated';
  progress: number;
  frames_collected: number;
  frames_target: number;
  noise_floor_db: number | null;
  calibrated_at_utc: string | null;
}

export interface AudioPipelineMetrics {
  processing_time_ms: number;
  algorithmic_latency_ms: number;
  input_overflows: number;
  output_underflows: number;
  frames_processed: number;
  input_rms_db: number;
  output_rms_db: number;
  input_peak_db: number;
  output_peak_db: number;
}

export interface RecordingStartRequest {
  record_original: boolean;
  record_processed: boolean;
  subtype: RecordingSubtype;
  label?: string | null;
}

export interface RecordingStatus {
  recording: boolean;
  session_id: string | null;
  duration_seconds: number;
  frames_written: number;
  sample_rate_hz: number;
  subtype: RecordingSubtype;
  record_original: boolean;
  record_processed: boolean;
  original_filename: string | null;
  processed_filename: string | null;
  dropped_blocks: number;
  last_error: string | null;
}

export interface RecordingStopResponse {
  recording: RecordingStatus;
  files: RecordingSummary[];
}

export interface RecordingListResponse {
  recordings: RecordingSummary[];
  recordings_dir: string;
}

export interface AudioSessionStatus {
  running: boolean;
  input_device_id: number | null;
  input_device_name: string | null;
  output_device_id: number | null;
  output_device_name: string | null;
  sample_rate_hz: number;
  sample_rate_fallback_used: boolean;
  block_size: number;
  fft_size: number;
  hop_size: number;
  suppression: NoiseSuppressionParams;
  monitoring: AudioMonitoringConfig;
  calibration: CalibrationStatus;
  metrics: AudioPipelineMetrics;
  recording?: RecordingStatus;
  last_error: string | null;
}

export interface AudioTelemetryFrame {
  type: 'telemetry';
  seq: number;
  status: AudioSessionStatus;
  original_waveform: number[];
  processed_waveform: number[];
  spectrum_frequencies_hz: number[];
  original_spectrum_db: number[];
  processed_spectrum_db: number[];
}
