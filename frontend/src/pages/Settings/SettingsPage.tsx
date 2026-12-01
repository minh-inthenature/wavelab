import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  RotateCcw,
  Save,
  Server,
} from 'lucide-react';
import { ErrorBanner } from '../../components/common/ErrorBanner';
import { LoadingState } from '../../components/common/LoadingState';
import { StatusBadge } from '../../components/common/StatusBadge';
import { Button } from '../../components/controls/Button';
import { NumberInput } from '../../components/controls/NumberInput';
import { Select, type SelectOption } from '../../components/controls/Select';
import { Toggle } from '../../components/controls/Toggle';
import type { BackendHealthState } from '../../hooks/useBackendHealth';
import { useSettings } from '../../hooks/useSettings';
import { ApiClientError, fetchSystemInfo } from '../../services/api';
import type { SystemInfoResponse, WindowFunction } from '../../types/api';
import { formatUptime } from '../../utils/format';

interface SettingsPageProps {
  healthState: BackendHealthState;
}

const FFT_SIZE_OPTIONS: SelectOption<number>[] = [
  64, 128, 256, 512, 1024, 2048, 4096, 8192, 16384,
].map((n) => ({ value: n, label: `${n} points` }));

const WINDOW_OPTIONS: SelectOption<WindowFunction>[] = [
  { value: 'hann', label: 'Hann' },
  { value: 'hamming', label: 'Hamming' },
  { value: 'blackman', label: 'Blackman' },
  { value: 'rectangular', label: 'Rectangular (Boxcar)' },
];

const AUDIO_RATE_OPTIONS: SelectOption<number>[] = [
  { value: 48000, label: '48,000 Hz (Studio Default)' },
  { value: 44100, label: '44,100 Hz (CD Audio)' },
  { value: 22050, label: '22,050 Hz' },
  { value: 16000, label: '16,000 Hz (Wideband Speech)' },
];

const AUDIO_BLOCK_OPTIONS: SelectOption<number>[] = [
  { value: 256, label: '256 samples (~5.3 ms @ 48 kHz)' },
  { value: 512, label: '512 samples (~10.7 ms @ 48 kHz)' },
  { value: 1024, label: '1024 samples (~21.3 ms @ 48 kHz)' },
  { value: 2048, label: '2048 samples (~42.7 ms @ 48 kHz)' },
];

const LIBRARY_DISPLAY_NAMES: Record<string, string> = {
  python: 'Python',
  fastapi: 'FastAPI',
  numpy: 'NumPy',
  scipy: 'SciPy',
  sympy: 'SymPy',
  sounddevice: 'SoundDevice',
  soundfile: 'SoundFile',
};

export function SettingsPage({ healthState }: SettingsPageProps) {
  const {
    draft,
    loading,
    saving,
    dirty,
    error,
    savedNotice,
    setDraftField,
    reload,
    save,
    reset,
  } = useSettings();

  const [systemInfo, setSystemInfo] = useState<SystemInfoResponse | null>(null);
  const [diagLoading, setDiagLoading] = useState(false);
  const [diagError, setDiagError] = useState<string | null>(null);

  const { refresh } = healthState;

  const runConnectionTest = useCallback(async () => {
    setDiagLoading(true);
    setDiagError(null);
    try {
      await refresh();
      const info = await fetchSystemInfo();
      setSystemInfo(info);
    } catch (err) {
      setDiagError(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to retrieve backend diagnostics.',
      );
    } finally {
      setDiagLoading(false);
    }
  }, [refresh]);

  useEffect(() => {
    void runConnectionTest();
  }, [runConnectionTest]);

  const invalidNumbers =
    draft !== null &&
    (draft.default_sample_rate_hz < 100 ||
      draft.default_sample_rate_hz > 192000 ||
      draft.default_signal_duration_s < 0.01 ||
      draft.default_signal_duration_s > 60);

  return (
    <div className="space-y-6">
      {/* Backend Connection & Runtime Diagnostics */}
      <section className="rounded-md border border-[#1F1F24] bg-[#0E0E11] p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <Server className="h-4 w-4 text-[#A1A1AA]" />
              <h2 className="text-base font-semibold tracking-[-0.02em] text-[#F4F4F5]">
                Backend Connection &amp; Runtime Diagnostics
              </h2>
              <StatusBadge
                variant={
                  healthState.status === 'online'
                    ? 'online'
                    : healthState.status === 'offline'
                      ? 'offline'
                      : 'checking'
                }
                label={
                  healthState.status === 'online'
                    ? 'Connected'
                    : healthState.status === 'offline'
                      ? 'Offline'
                      : 'Checking'
                }
              />
            </div>
            <p className="mt-1 text-xs text-[#A1A1AA]">
              Verifies live communication with the FastAPI DSP server via Vite proxy (
              <code className="tabular-nums-mono text-[#F4F4F5]">/api/*</code>) and reports
              actual host library versions.
            </p>
          </div>

          <Button
            variant="secondary"
            size="sm"
            loading={diagLoading}
            onClick={() => void runConnectionTest()}
          >
            Test Connection
          </Button>
        </div>

        {diagError && (
          <div className="mt-4">
            <ErrorBanner
              title="Diagnostic Probe Error"
              message={diagError}
              onRetry={() => void runConnectionTest()}
            />
          </div>
        )}

        <div className="mt-4 grid grid-cols-2 gap-3 border-t border-zinc-800/80 pt-4 sm:grid-cols-4">
          <div className="rounded-md border border-[#1F1F24] bg-[#141418] p-3">
            <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
              API Endpoint
            </div>
            <div className="tabular-nums-mono mt-1 text-sm font-semibold text-[#F4F4F5]">
              /api (proxy → :8000)
            </div>
          </div>
          <div className="rounded-md border border-[#1F1F24] bg-[#141418] p-3">
            <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
              Round-Trip Latency
            </div>
            <div className="tabular-nums-mono mt-1 text-sm font-semibold text-[#F4F4F5]">
              {healthState.latencyMs !== null ? `${healthState.latencyMs} ms` : '—'}
            </div>
          </div>
          <div className="rounded-md border border-[#1F1F24] bg-[#141418] p-3">
            <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
              Server Uptime
            </div>
            <div className="tabular-nums-mono mt-1 text-sm font-semibold text-[#F4F4F5]">
              {healthState.health ? formatUptime(healthState.health.uptime_seconds) : '—'}
            </div>
          </div>
          <div className="rounded-md border border-[#1F1F24] bg-[#141418] p-3">
            <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
              Host Platform
            </div>
            <div
              className="tabular-nums-mono mt-1 truncate text-sm font-semibold text-[#F4F4F5]"
              title={systemInfo?.platform}
            >
              {systemInfo?.platform ?? '—'}
            </div>
          </div>
        </div>

        {systemInfo && (
          <div className="mt-4 border-t border-zinc-800/80 pt-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-[11px] font-medium uppercase tracking-wider text-zinc-500">
              <div className="flex items-center gap-2">
                <Cpu className="h-3.5 w-3.5 text-[#A1A1AA]" />
                <span>Python Scientific &amp; Audio Stack</span>
              </div>
              <span className="tabular-nums-mono text-[#F4F4F5]">
                v{systemInfo.version}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7">
              {Object.entries(systemInfo.libraries).map(([name, version]) => (
                <div
                  key={name}
                  className="min-w-0 rounded-md border border-[#1F1F24] bg-[#141418] px-3 py-2"
                >
                  <div className="truncate text-[10px] font-medium uppercase tracking-wider text-zinc-500">
                    {LIBRARY_DISPLAY_NAMES[name] ?? name}
                  </div>
                  <div className="tabular-nums-mono mt-0.5 text-xs font-medium text-[#F4F4F5]">
                    {version}
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-3 text-[11px] text-[#A1A1AA]">
              PortAudio:{' '}
              <span className="tabular-nums-mono text-[#F4F4F5]">
                {systemInfo.audio_subsystem.available
                  ? systemInfo.audio_subsystem.portaudio_version ?? 'Available'
                  : `Unavailable (${systemInfo.audio_subsystem.error ?? 'Unknown error'})`}
              </span>
            </div>
          </div>
        )}
      </section>

      {/* Persisted Preferences Form */}
      {loading && !draft && <LoadingState label="Loading persisted preferences..." />}

      {error && (
        <ErrorBanner
          title="Settings Operation Failed"
          message={error}
          onRetry={() => void reload()}
        />
      )}

      {savedNotice && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-md border border-emerald-500/20 bg-emerald-500/5 px-4 py-2.5 text-xs text-emerald-200/90"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />
          <span>{savedNotice}</span>
        </div>
      )}

      {draft && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
          className="space-y-6"
        >
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {/* Signal Learning Studio Defaults */}
            <section className="space-y-4 rounded-md border border-[#1F1F24] bg-[#0E0E11] p-5">
              <div>
                <h3 className="text-sm font-semibold tracking-[-0.02em] text-[#F4F4F5]">
                  Signal Learning Studio Defaults
                </h3>
                <p className="mt-0.5 text-xs text-[#A1A1AA]">
                  Initial numerical parameters used when opening educational DSP modules.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 border-t border-zinc-800/80 pt-4 sm:grid-cols-2">
                <NumberInput
                  label="Default Sampling Rate"
                  value={draft.default_sample_rate_hz}
                  min={100}
                  max={192000}
                  step={1}
                  unit="Hz"
                  tooltip="Default discrete sampling frequency fs (Hz) for synthetic signals in Module A."
                  onChange={(val) => setDraftField('default_sample_rate_hz', val)}
                />

                <NumberInput
                  label="Default Duration"
                  value={draft.default_signal_duration_s}
                  min={0.01}
                  max={60}
                  step={0.01}
                  unit="s"
                  tooltip="Default signal observation window length T in seconds."
                  onChange={(val) => setDraftField('default_signal_duration_s', val)}
                />

                <Select
                  label="Default FFT Size"
                  value={draft.default_fft_size}
                  options={FFT_SIZE_OPTIONS}
                  tooltip="Power-of-two DFT point count N. Frequency resolution equals fs / N."
                  onChange={(val) => setDraftField('default_fft_size', val)}
                />

                <Select
                  label="Default Window Function"
                  value={draft.default_window_function}
                  options={WINDOW_OPTIONS}
                  tooltip="Taper window applied prior to DFT computation to manage spectral leakage."
                  onChange={(val) => setDraftField('default_window_function', val)}
                />
              </div>

              <div className="divide-y divide-zinc-800/80 border-t border-zinc-800/80 pt-1">
                <Toggle
                  label="Show Chart Gridlines"
                  description="Display subtle coordinate gridlines across Plotly waveform and spectrum plots."
                  checked={draft.show_plot_grid}
                  onChange={(checked) => setDraftField('show_plot_grid', checked)}
                />
                <Toggle
                  label="Show Parameter Tooltips"
                  description="Display inline mathematical parameter guidance icons on technical controls."
                  checked={draft.show_parameter_tooltips}
                  onChange={(checked) => setDraftField('show_parameter_tooltips', checked)}
                />
              </div>
            </section>

            {/* Real-Time Audio Lab Defaults */}
            <section className="flex flex-col justify-between space-y-4 rounded-md border border-[#1F1F24] bg-[#0E0E11] p-5">
              <div className="space-y-4">
                <div>
                  <h3 className="text-sm font-semibold tracking-[-0.02em] text-[#F4F4F5]">
                    Real-Time Audio Lab Defaults
                  </h3>
                  <p className="mt-0.5 text-xs text-[#A1A1AA]">
                    Target hardware sample rate and audio callback block size for Module B.
                  </p>
                </div>

                <div className="space-y-4 border-t border-zinc-800/80 pt-4">
                  <Select
                    label="Target Audio Sample Rate"
                    value={draft.audio_target_sample_rate_hz}
                    options={AUDIO_RATE_OPTIONS}
                    tooltip="Preferred SoundDevice capture/output rate (falls back gracefully if hardware rejects it)."
                    onChange={(val) => setDraftField('audio_target_sample_rate_hz', val)}
                  />

                  <Select
                    label="Audio Callback Block Size"
                    value={draft.audio_block_size}
                    options={AUDIO_BLOCK_OPTIONS}
                    tooltip="Frames per PortAudio callback. Smaller blocks reduce latency; larger blocks improve stability."
                    onChange={(val) => setDraftField('audio_block_size', val)}
                  />
                </div>
              </div>

              <div className="border-t border-zinc-800/80 pt-3.5 text-xs text-[#A1A1AA]">
                Preferences are validated by Pydantic on the FastAPI backend and stored
                locally in{' '}
                <code className="tabular-nums-mono text-[#F4F4F5]">
                  backend/app_state/preferences.json
                </code>
                .
              </div>
            </section>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[#1F1F24] bg-[#0E0E11] px-5 py-3.5">
            <div className="text-xs text-[#A1A1AA]">
              {dirty ? (
                <span className="text-[#F59E0B]">Unsaved changes ready to persist.</span>
              ) : (
                <span>Preferences match persisted backend state.</span>
              )}
            </div>

            <div className="flex items-center gap-3">
              <Button
                variant="secondary"
                disabled={saving}
                onClick={() => void reset()}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset to Defaults
              </Button>

              <Button
                type="submit"
                variant="primary"
                loading={saving}
                disabled={saving || !dirty || invalidNumbers}
              >
                <Save className="h-3.5 w-3.5" />
                Save Preferences
              </Button>
            </div>
          </div>
        </form>
      )}
    </div>
  );
}
