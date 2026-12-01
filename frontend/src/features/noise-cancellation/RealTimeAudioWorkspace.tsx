import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Headphones,
  Mic,
  MicOff,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { Data, Layout } from 'plotly.js';
import { PlotlyChart } from '../../components/charts/PlotlyChart';
import { SpectrogramVisualizer } from '../../components/charts/SpectrogramVisualizer';
import { ErrorBanner } from '../../components/common/ErrorBanner';
import { StatusBadge } from '../../components/common/StatusBadge';
import { Button } from '../../components/controls/Button';
import { Select, type SelectOption } from '../../components/controls/Select';
import { SliderControl } from '../../components/controls/SliderControl';
import { Toggle } from '../../components/controls/Toggle';
import {
  ApiClientError,
  fetchAudioDevices,
  fetchAudioStatus,
  fetchSettings,
  resetNoiseCalibration,
  startAudioSession,
  startNoiseCalibration,
  stopAudioSession,
  updateAudioMonitoring,
  updateAudioParams,
} from '../../services/api';
import {
  WaveLabWebSocket,
  type WebSocketConnectionState,
} from '../../services/websocket';
import type {
  AudioDevicesResponse,
  AudioMonitoringConfig,
  AudioSessionStatus,
  AudioTelemetryFrame,
  NoiseSuppressionParams,
} from '../../types/api';
import { formatRecordingTimer } from '../../utils/format';
import { RecordingPanel } from '../recording/RecordingPanel';
import { AudioLevelMeter } from './AudioLevelMeter';

const SAMPLE_RATE_OPTIONS: SelectOption<number>[] = [
  { value: 48000, label: '48,000 Hz' },
  { value: 44100, label: '44,100 Hz' },
  { value: 22050, label: '22,050 Hz' },
  { value: 16000, label: '16,000 Hz' },
];

const BLOCK_SIZE_OPTIONS: SelectOption<number>[] = [
  { value: 256, label: '256 samples' },
  { value: 512, label: '512 samples' },
  { value: 1024, label: '1024 samples' },
  { value: 2048, label: '2048 samples' },
];

const MAX_SPEC_FRAMES = 64;
const SPEC_BINS = 64;
const WAVEFORM_X_AXIS = Array.from({ length: 256 }, (_, idx) => idx);
const EMPTY_WAVEFORM = Array.from({ length: 256 }, () => 0);
const EMPTY_FREQS = Array.from({ length: SPEC_BINS }, (_, i) => i * 125);
const EMPTY_SPEC_RING: number[][] = Array.from({ length: 16 }, () =>
  Array.from({ length: SPEC_BINS }, () => -80),
);

function buildWaveformPlotData(
  name: string,
  samples: number[],
  color: string,
): Data[] {
  const x =
    samples.length === WAVEFORM_X_AXIS.length
      ? WAVEFORM_X_AXIS
      : Array.from({ length: samples.length }, (_, idx) => idx);
  return [
    {
      type: 'scatter',
      mode: 'lines',
      name,
      x,
      y: samples,
      line: { color, width: 1.6 },
      hovertemplate: 'Sample %{x}<br>%{y:.4f}<extra></extra>',
    },
  ];
}

export function RealTimeAudioWorkspace() {
  const [devices, setDevices] = useState<AudioDevicesResponse | null>(null);
  const [selectedInputId, setSelectedInputId] = useState<number>(-1);
  const [selectedOutputId, setSelectedOutputId] = useState<number>(-1);
  const [sampleRateHz, setSampleRateHz] = useState<number>(48000);
  const [blockSize, setBlockSize] = useState<number>(512);
  const [showGrid, setShowGrid] = useState<boolean>(true);

  const [sessionStatus, setSessionStatus] = useState<AudioSessionStatus | null>(null);
  const [suppression, setSuppression] = useState<NoiseSuppressionParams>({
    enabled: true,
    strength: 0.75,
    noise_floor_db: -24,
    smoothing: 0.65,
    freq_min_hz: 60,
    freq_max_hz: 20000,
  });
  const [monitoring, setMonitoring] = useState<AudioMonitoringConfig>({
    enabled: false,
    output_device_id: null,
    volume: 1.0,
    muted: false,
  });

  const [wsState, setWsState] = useState<WebSocketConnectionState>('disconnected');
  const [origWave, setOrigWave] = useState<number[]>(EMPTY_WAVEFORM);
  const [procWave, setProcWave] = useState<number[]>(EMPTY_WAVEFORM);
  const [specFreqs, setSpecFreqs] = useState<number[]>(EMPTY_FREQS);
  const [origSpecRing, setOrigSpecRing] = useState<number[][]>(EMPTY_SPEC_RING);
  const [procSpecRing, setProcSpecRing] = useState<number[][]>(EMPTY_SPEC_RING);

  const [busy, setBusy] = useState(false);
  const [devicesLoading, setDevicesLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const lastSeqRef = useRef<number>(-1);
  const specTickRef = useRef<number>(0);
  const paramsInteractedRef = useRef<boolean>(false);

  const loadDevicesAndStatus = useCallback(async () => {
    setDevicesLoading(true);
    setError(null);
    try {
      const [devs, st, prefs] = await Promise.all([
        fetchAudioDevices(),
        fetchAudioStatus(),
        fetchSettings().catch(() => null),
      ]);
      setDevices(devs);
      setSessionStatus(st);

      if (devs.input_devices.length > 0) {
        setSelectedInputId((prev) =>
          prev >= 0 && devs.input_devices.some((d) => d.id === prev)
            ? prev
            : (devs.default_input_id ?? devs.input_devices[0].id),
        );
      }
      if (devs.output_devices.length > 0) {
        setSelectedOutputId((prev) =>
          prev >= 0 && devs.output_devices.some((d) => d.id === prev)
            ? prev
            : (devs.default_output_id ?? devs.output_devices[0].id),
        );
      }

      if (!st.running && prefs) {
        setSampleRateHz(prefs.audio_target_sample_rate_hz);
      } else {
        setSampleRateHz(st.sample_rate_hz);
        setBlockSize(st.block_size);
      }

      if (!paramsInteractedRef.current) {
        setSuppression(st.suppression);
        setMonitoring(st.monitoring);
      }
      if (devs.error) {
        setError(devs.error);
      }
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to inspect audio devices.',
      );
    } finally {
      setDevicesLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDevicesAndStatus();
  }, [loadDevicesAndStatus]);

  // Real-time WebSocket stream for decimated waveforms, spectra, and metrics
  useEffect(() => {
    const ws = new WaveLabWebSocket<AudioTelemetryFrame>({
      path: '/ws/audio/stream',
      autoReconnect: true,
      onStateChange: (state) => {
        setWsState(state);
      },
      onMessage: (frame) => {
        if (frame.type !== 'telemetry') return;
        setSessionStatus(frame.status);

        if (frame.status.running && frame.seq !== lastSeqRef.current) {
          lastSeqRef.current = frame.seq;
          setOrigWave(frame.original_waveform);
          setProcWave(frame.processed_waveform);
          if (frame.spectrum_frequencies_hz.length > 0) {
            setSpecFreqs((prev) => {
              const next = frame.spectrum_frequencies_hz;
              if (
                prev.length === next.length &&
                prev[0] === next[0] &&
                prev[prev.length - 1] === next[next.length - 1]
              ) {
                return prev;
              }
              return next;
            });
          }
          // Throttle spectrogram heatmap matrix updates (~10 Hz) while waveforms render at ~20 Hz
          specTickRef.current += 1;
          if (specTickRef.current % 2 === 1) {
            setOrigSpecRing((prev) =>
              [...prev, frame.original_spectrum_db].slice(-MAX_SPEC_FRAMES),
            );
            setProcSpecRing((prev) =>
              [...prev, frame.processed_spectrum_db].slice(-MAX_SPEC_FRAMES),
            );
          }
        }
      },
    });

    ws.connect();
    return () => {
      ws.disconnect();
    };
  }, []);

  // Sync suppression params live (debounced)
  useEffect(() => {
    if (!paramsInteractedRef.current) return undefined;
    const timer = window.setTimeout(async () => {
      try {
        const updated = await updateAudioParams(suppression);
        setSessionStatus(updated);
      } catch (err) {
        setError(
          err instanceof ApiClientError
            ? err.message
            : 'Failed to update spectral gating parameters.',
        );
      }
    }, 80);
    return () => window.clearTimeout(timer);
  }, [suppression]);

  const handleStartCapture = async () => {
    setBusy(true);
    setError(null);
    try {
      setOrigSpecRing(EMPTY_SPEC_RING);
      setProcSpecRing(EMPTY_SPEC_RING);
      lastSeqRef.current = -1;
      const st = await startAudioSession({
        input_device_id: selectedInputId >= 0 ? selectedInputId : null,
        output_device_id: selectedOutputId >= 0 ? selectedOutputId : null,
        sample_rate_hz: sampleRateHz,
        block_size: blockSize,
        monitoring_enabled: monitoring.enabled,
      });
      setSessionStatus(st);
      setMonitoring(st.monitoring);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to start microphone capture.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleStopCapture = async () => {
    setBusy(true);
    setError(null);
    try {
      const st = await stopAudioSession();
      setSessionStatus(st);
      setMonitoring(st.monitoring);
      setOrigWave(EMPTY_WAVEFORM);
      setProcWave(EMPTY_WAVEFORM);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to stop microphone capture.',
      );
    } finally {
      setBusy(false);
    }
  };

  const applyMonitoring = async (next: AudioMonitoringConfig) => {
    setMonitoring(next);
    try {
      const st = await updateAudioMonitoring(next);
      setSessionStatus(st);
      setMonitoring(st.monitoring);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to update monitoring playback.',
      );
    }
  };

  const handleCalibrate = async () => {
    setError(null);
    try {
      const cal = await startNoiseCalibration(1.5);
      setSessionStatus((prev) => (prev ? { ...prev, calibration: cal } : prev));
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to start noise calibration.',
      );
    }
  };

  const handleResetCalibration = async () => {
    setError(null);
    try {
      const cal = await resetNoiseCalibration();
      setSessionStatus((prev) => (prev ? { ...prev, calibration: cal } : prev));
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to reset noise profile.',
      );
    }
  };

  const inputOptions: SelectOption<number>[] = useMemo(() => {
    if (!devices || devices.input_devices.length === 0) {
      return [{ value: -1, label: 'No input microphone detected' }];
    }
    return devices.input_devices.map((d) => ({
      value: d.id,
      label: d.is_default_input ? `${d.name} (Default)` : d.name,
    }));
  }, [devices]);

  const outputOptions: SelectOption<number>[] = useMemo(() => {
    if (!devices || devices.output_devices.length === 0) {
      return [{ value: -1, label: 'No output device detected' }];
    }
    return devices.output_devices.map((d) => ({
      value: d.id,
      label: d.is_default_output ? `${d.name} (Default)` : d.name,
    }));
  }, [devices]);

  const running = sessionStatus?.running ?? false;
  const cal = sessionStatus?.calibration;
  const metrics = sessionStatus?.metrics;

  const origWaveData = useMemo(
    () => buildWaveformPlotData('Microphone Input', origWave, '#D4D4D8'),
    [origWave],
  );
  const procWaveData = useMemo(
    () => buildWaveformPlotData('Processed Output', procWave, '#F59E0B'),
    [procWave],
  );

  const origWaveLayout = useMemo<Partial<Layout>>(
    () => ({
      title: {
        text: 'Original Microphone Waveform',
        font: { family: 'Geist, system-ui, sans-serif', size: 13, color: '#F4F4F5' },
        x: 0.01,
        xanchor: 'left',
      },
      xaxis: { title: { text: 'Recent Decimated Samples' }, showgrid: showGrid },
      yaxis: { title: { text: 'Amplitude' }, range: [-1.05, 1.05], showgrid: showGrid },
    }),
    [showGrid],
  );

  const procWaveLayout = useMemo<Partial<Layout>>(
    () => ({
      title: {
        text: 'Processed Output Waveform (Spectral Gate)',
        font: { family: 'Geist, system-ui, sans-serif', size: 13, color: '#F4F4F5' },
        x: 0.01,
        xanchor: 'left',
      },
      xaxis: { title: { text: 'Recent Decimated Samples' }, showgrid: showGrid },
      yaxis: { title: { text: 'Amplitude' }, range: [-1.05, 1.05], showgrid: showGrid },
    }),
    [showGrid],
  );

  const suppressionBadge = !suppression.enabled
    ? { variant: 'planned' as const, label: 'Bypassed' }
    : cal?.state === 'calibrated'
      ? { variant: 'online' as const, label: 'Gating Active' }
      : { variant: 'planned' as const, label: 'Uncalibrated Pass-Through' };

  return (
    <div className="space-y-5">
      {/* Status Strip & Acquisition Controls */}
      <section className="space-y-4 rounded-md border border-[#1F1F24] bg-[#0E0E11] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge
              variant={running ? 'online' : 'planned'}
              label={`Capture: ${running ? 'Active' : 'Idle'}`}
            />
            <StatusBadge
              variant={suppressionBadge.variant}
              label={`Suppression: ${suppressionBadge.label}`}
            />
            <StatusBadge
              variant={monitoring.enabled ? (monitoring.muted ? 'warning' : 'online') : 'planned'}
              label={
                monitoring.enabled
                  ? monitoring.muted
                    ? 'Monitor: Muted'
                    : 'Monitor: Active'
                  : 'Monitor: Off'
              }
            />
            <StatusBadge
              variant={wsState === 'connected' ? 'online' : wsState === 'error' ? 'error' : 'checking'}
              label={`WS: ${wsState}`}
            />
            {sessionStatus?.recording?.recording && (
              <StatusBadge
                variant="error"
                label={`Rec: ${formatRecordingTimer(sessionStatus.recording.duration_seconds)}`}
              />
            )}
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              loading={devicesLoading}
              disabled={running}
              onClick={() => void loadDevicesAndStatus()}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh Devices
            </Button>

            {running ? (
              <Button
                variant="danger"
                size="md"
                loading={busy}
                onClick={() => void handleStopCapture()}
              >
                <MicOff className="h-4 w-4" />
                Stop Capture
              </Button>
            ) : (
              <Button
                variant="primary"
                size="md"
                loading={busy}
                disabled={!devices?.available || devices.input_devices.length === 0}
                onClick={() => void handleStartCapture()}
              >
                <Mic className="h-4 w-4" />
                Start Capture
              </Button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 border-t border-zinc-800/80 pt-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="lg:col-span-2">
            <Select
              label="Microphone Input Device"
              value={selectedInputId}
              options={inputOptions}
              disabled={running}
              onChange={setSelectedInputId}
            />
          </div>

          <Select
            label="Sample Rate"
            value={sampleRateHz}
            options={SAMPLE_RATE_OPTIONS}
            disabled={running}
            tooltip="Target capture rate (48 kHz default; falls back automatically if unsupported by hardware)."
            onChange={setSampleRateHz}
          />

          <Select
            label="Buffer Block Size"
            value={blockSize}
            options={BLOCK_SIZE_OPTIONS}
            disabled={running}
            tooltip="PortAudio frame size. Smaller blocks lower latency at slightly higher callback rate."
            onChange={setBlockSize}
          />
        </div>

        {sessionStatus?.sample_rate_fallback_used && (
          <div className="rounded-md border border-amber-500/20 bg-amber-500/5 px-3.5 py-2.5 text-xs text-amber-200/80">
            Requested sample rate fell back to hardware-supported{' '}
            <span className="tabular-nums-mono font-semibold">
              {sessionStatus.sample_rate_hz} Hz
            </span>
            .
          </div>
        )}

        {/* Real-Time Pipeline Latency & Health Telemetry (Hardware LCD Readouts) */}
        {sessionStatus && metrics && (
          <div className="grid grid-cols-2 gap-3 border-t border-zinc-800/80 pt-4 sm:grid-cols-3 lg:grid-cols-5">
            <div className="min-w-0 rounded-md border border-[#1F1F24] bg-[#141418] px-3.5 py-3">
              <div className="truncate text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                Active Rate
              </div>
              <div className="tabular-nums-mono mt-1 truncate text-[18px] leading-tight font-semibold text-[#F4F4F5]">
                {sessionStatus.sample_rate_hz.toLocaleString()} Hz
              </div>
            </div>
            <div className="min-w-0 rounded-md border border-[#1F1F24] bg-[#141418] px-3.5 py-3">
              <div className="truncate text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                DSP Time
              </div>
              <div
                className={`tabular-nums-mono mt-1 truncate text-[18px] leading-tight font-semibold ${
                  running ? 'text-[#F59E0B]' : 'text-[#F4F4F5]'
                }`}
              >
                {metrics.processing_time_ms.toFixed(2)} ms
              </div>
            </div>
            <div className="min-w-0 rounded-md border border-[#1F1F24] bg-[#141418] px-3.5 py-3">
              <div className="truncate text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                STFT Lookahead
              </div>
              <div className="tabular-nums-mono mt-1 truncate text-[18px] leading-tight font-semibold text-[#F4F4F5]">
                {metrics.algorithmic_latency_ms.toFixed(1)} ms
              </div>
            </div>
            <div className="min-w-0 rounded-md border border-[#1F1F24] bg-[#141418] px-3.5 py-3">
              <div className="truncate text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                Blocks
              </div>
              <div className="tabular-nums-mono mt-1 truncate text-[18px] leading-tight font-semibold text-[#F4F4F5]">
                {metrics.frames_processed.toLocaleString()}
              </div>
            </div>
            <div className="min-w-0 rounded-md border border-[#1F1F24] bg-[#141418] px-3.5 py-3">
              <div className="truncate text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                In / Out Drops
              </div>
              <div className="tabular-nums-mono mt-1 truncate text-[18px] leading-tight font-semibold text-[#F4F4F5]">
                {metrics.input_overflows} / {metrics.output_underflows}
              </div>
            </div>
          </div>
        )}
      </section>

      {(error || sessionStatus?.last_error) && (
        <ErrorBanner
          title="Audio Pipeline Alert"
          message={error ?? sessionStatus?.last_error ?? ''}
        />
      )}

      {/* Calibration & Spectral Gating + Monitoring Grid */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Noise Calibration & Suppression Controls */}
        <section className="space-y-4 rounded-md border border-[#1F1F24] bg-[#0E0E11] p-5 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="h-4 w-4 text-[#A1A1AA]" />
              <h3 className="text-sm font-semibold tracking-[-0.02em] text-[#F4F4F5]">
                Noise Calibration &amp; STFT Spectral Gate
              </h3>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="contrast"
                size="sm"
                disabled={!running || cal?.state === 'calibrating'}
                onClick={() => void handleCalibrate()}
              >
                {cal?.state === 'calibrated'
                  ? 'Recalibrate Noise'
                  : cal?.state === 'calibrating'
                    ? 'Calibrating...'
                    : 'Calibrate Background Noise'}
              </Button>

              <Button
                variant="secondary"
                size="sm"
                disabled={cal?.state === 'uncalibrated'}
                onClick={() => void handleResetCalibration()}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </Button>
            </div>
          </div>

          {/* Calibration Progress & Profile Status (Flattened) */}
          <div className="space-y-2 border-t border-zinc-800/80 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-[#A1A1AA]">
                Noise Profile:{' '}
                <strong className="font-medium capitalize text-[#F4F4F5]">
                  {cal?.state ?? 'uncalibrated'}
                </strong>
                {cal?.noise_floor_db !== null && cal?.noise_floor_db !== undefined && (
                  <span className="tabular-nums-mono ml-2 text-[#F59E0B]">
                    ({cal.noise_floor_db.toFixed(1)} dBFS)
                  </span>
                )}
              </span>
              <span className="tabular-nums-mono text-[11px] text-zinc-500">
                {cal ? `${Math.round(cal.progress * 100)}%` : '0%'}
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full border border-[#1F1F24] bg-[#141418]">
              <div
                className={`h-full transition-[width] duration-100 ${
                  cal?.state === 'calibrated' ? 'bg-[#10B981]' : 'bg-[#F59E0B]'
                }`}
                style={{ width: `${(cal?.progress ?? 0) * 100}%` }}
              />
            </div>
            {!running && cal?.state === 'uncalibrated' && (
              <p className="text-[11px] text-[#52525B]">
                Start microphone capture, stay quiet for ~1.5 s, and press &ldquo;Calibrate
                Background Noise&rdquo; to profile ambient noise.
              </p>
            )}
          </div>

          <div className="border-y border-zinc-800/80 py-1">
            <Toggle
              label="Enable Spectral Noise Suppression"
              description="Applies STFT spectral gating when calibrated; disable to compare unprocessed pass-through."
              checked={suppression.enabled}
              onChange={(checked) => {
                paramsInteractedRef.current = true;
                setSuppression((prev) => ({ ...prev, enabled: checked }));
              }}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <SliderControl
              label="Noise Reduction Strength"
              value={suppression.strength}
              min={0}
              max={1}
              step={0.05}
              tooltip="Oversubtraction aggressiveness (0 = none, 1 = strong suppression)."
              onChange={(val) => {
                paramsInteractedRef.current = true;
                setSuppression((prev) => ({ ...prev, strength: val }));
              }}
            />
            <SliderControl
              label="Noise Floor Attenuation"
              value={suppression.noise_floor_db}
              min={-60}
              max={0}
              step={1}
              unit="dB"
              tooltip="Minimum spectral gain floor. Higher values (-18 to -24 dB) preserve natural ambience."
              onChange={(val) => {
                paramsInteractedRef.current = true;
                setSuppression((prev) => ({ ...prev, noise_floor_db: val }));
              }}
            />
            <div className="sm:col-span-2">
              <SliderControl
                label="Temporal Smoothing"
                value={suppression.smoothing}
                min={0}
                max={0.95}
                step={0.05}
                tooltip="Smooths gain transitions across STFT hops to suppress musical-noise artifacts."
                onChange={(val) => {
                  paramsInteractedRef.current = true;
                  setSuppression((prev) => ({ ...prev, smoothing: val }));
                }}
              />
            </div>
            <div className="grid grid-cols-1 gap-4 sm:col-span-2 sm:grid-cols-2">
              <SliderControl
                label="Min Freq"
                value={suppression.freq_min_hz}
                min={0}
                max={4000}
                step={20}
                unit="Hz"
                onChange={(val) => {
                  paramsInteractedRef.current = true;
                  setSuppression((prev) => ({
                    ...prev,
                    freq_min_hz: Math.min(val, prev.freq_max_hz - 100),
                  }));
                }}
              />
              <SliderControl
                label="Max Freq"
                value={suppression.freq_max_hz}
                min={1000}
                max={24000}
                step={250}
                unit="Hz"
                onChange={(val) => {
                  paramsInteractedRef.current = true;
                  setSuppression((prev) => ({
                    ...prev,
                    freq_max_hz: Math.max(val, prev.freq_min_hz + 100),
                  }));
                }}
              />
            </div>
          </div>
        </section>

        {/* Opt-In Processed Audio Monitoring */}
        <section className="space-y-4 rounded-md border border-[#1F1F24] bg-[#0E0E11] p-5 lg:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Headphones className="h-4 w-4 text-[#A1A1AA]" />
              <h3 className="text-sm font-semibold tracking-[-0.02em] text-[#F4F4F5]">
                Opt-In Audio Monitoring
              </h3>
            </div>
            <Button
              variant={monitoring.muted ? 'danger' : 'secondary'}
              size="sm"
              onClick={() =>
                void applyMonitoring({ ...monitoring, muted: !monitoring.muted })
              }
            >
              {monitoring.muted ? (
                <>
                  <VolumeX className="h-3.5 w-3.5" />
                  Muted
                </>
              ) : (
                <>
                  <Volume2 className="h-3.5 w-3.5" />
                  Unmuted
                </>
              )}
            </Button>
          </div>

          <div className="rounded-md border border-amber-500/20 bg-amber-500/5 px-3.5 py-2.5 text-xs leading-relaxed text-amber-200/80">
            Monitoring is disabled by default. Use headphones before enabling output
            monitoring to prevent microphone-to-speaker feedback loops.
          </div>

          <div className="border-y border-zinc-800/80 py-1">
            <Toggle
              label="Monitor Processed Audio"
              description="Streams noise-suppressed audio to the selected playback device."
              checked={monitoring.enabled}
              disabled={!devices?.available || devices.output_devices.length === 0}
              onChange={(checked) =>
                void applyMonitoring({
                  ...monitoring,
                  enabled: checked,
                  output_device_id: selectedOutputId >= 0 ? selectedOutputId : null,
                })
              }
            />
          </div>

          <Select
            label="Output Playback Device"
            value={selectedOutputId}
            options={outputOptions}
            onChange={(val) => {
              setSelectedOutputId(val);
              if (monitoring.enabled) {
                void applyMonitoring({
                  ...monitoring,
                  output_device_id: val >= 0 ? val : null,
                });
              }
            }}
          />

          <SliderControl
            label="Output Volume"
            value={Math.round(monitoring.volume * 100)}
            min={0}
            max={200}
            step={5}
            unit="%"
            onChange={(pct) => {
              const vol = Math.max(0, Math.min(2, pct / 100));
              void applyMonitoring({ ...monitoring, volume: vol });
            }}
          />

          <div className="flex items-center justify-between border-t border-zinc-800/80 pt-3 text-xs text-[#A1A1AA]">
            <span>Plot Gridlines</span>
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-[#F4F4F5]">
              <input
                type="checkbox"
                checked={showGrid}
                onChange={(e) => setShowGrid(e.target.checked)}
                className="accent-[#F59E0B]"
              />
              <span>Show Grid</span>
            </label>
          </div>
        </section>
      </div>

      {/* Live Level Meters */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <AudioLevelMeter
          label="Input Microphone Level"
          rmsDb={metrics?.input_rms_db ?? -80}
          peakDb={metrics?.input_peak_db ?? -80}
          accent="neutral"
        />
        <AudioLevelMeter
          label="Processed Output Level"
          rmsDb={metrics?.output_rms_db ?? -80}
          peakDb={metrics?.output_peak_db ?? -80}
          accent="amber"
        />
      </section>

      {/* Live Original vs Processed Waveforms */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <PlotlyChart data={origWaveData} layout={origWaveLayout} height={260} />
        <PlotlyChart data={procWaveData} layout={procWaveLayout} height={260} />
      </section>

      {/* Live Original vs Processed Spectrograms */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <SpectrogramVisualizer
          title="Original Microphone Spectrogram (dBFS)"
          frequenciesHz={specFreqs}
          framesDb={origSpecRing}
          height={260}
          showGrid={showGrid}
        />
        <SpectrogramVisualizer
          title="Processed Output Spectrogram (dBFS)"
          frequenciesHz={specFreqs}
          framesDb={procSpecRing}
          height={260}
          showGrid={showGrid}
        />
      </section>

      {/* Dual-Stream WAV Recording & Export */}
      <RecordingPanel
        captureRunning={running}
        recordingStatus={sessionStatus?.recording}
      />
    </div>
  );
}
