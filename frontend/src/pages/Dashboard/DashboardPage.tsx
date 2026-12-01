import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  AudioWaveform,
  CheckCircle2,
  Cpu,
  Download,
  FileAudio,
  FlaskConical,
  Mic,
  Settings,
  Sliders,
} from 'lucide-react';
import { EmptyState } from '../../components/common/EmptyState';
import { ErrorBanner } from '../../components/common/ErrorBanner';
import { LoadingState } from '../../components/common/LoadingState';
import { StatusBadge } from '../../components/common/StatusBadge';
import { Button } from '../../components/controls/Button';
import {
  ApiClientError,
  fetchDashboardOverview,
  fetchSystemInfo,
  getRecordingDownloadUrl,
} from '../../services/api';
import type {
  DashboardOverviewResponse,
  SystemInfoResponse,
  TrackType,
} from '../../types/api';
import { formatBytes, formatTimestamp } from '../../utils/format';

const QUICK_ACCESS_LINKS = [
  {
    label: 'Signal Generator',
    meta: 'Active · Module A',
    to: '/learning-studio/signal-generator',
    icon: AudioWaveform,
  },
  {
    label: 'Signal Operations',
    meta: 'Active · Module A',
    to: '/learning-studio/signal-operations',
    icon: Sliders,
  },
  {
    label: 'Fourier Transform',
    meta: 'Active · Module A',
    to: '/learning-studio/fourier',
    icon: Activity,
  },
  {
    label: 'Sampling & Aliasing',
    meta: 'Active · Module A',
    to: '/learning-studio/sampling',
    icon: AudioWaveform,
  },
  {
    label: 'Laplace & Z-Transform',
    meta: 'Active · Module A',
    to: '/learning-studio/laplace',
    icon: FlaskConical,
  },
  {
    label: 'Convolution & LTI',
    meta: 'Active · Module A',
    to: '/learning-studio/convolution',
    icon: AudioWaveform,
  },
  {
    label: 'Audio Lab',
    meta: 'Active · Module B',
    to: '/audio-lab',
    icon: Mic,
  },
  {
    label: 'Settings',
    meta: 'Active · Diagnostics',
    to: '/settings',
    icon: Settings,
  },
];

export function DashboardPage() {
  const navigate = useNavigate();
  const [overview, setOverview] = useState<DashboardOverviewResponse | null>(null);
  const [systemInfo, setSystemInfo] = useState<SystemInfoResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ message: string; code?: string } | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [ov, sys] = await Promise.all([
        fetchDashboardOverview(),
        fetchSystemInfo(),
      ]);
      setOverview(ov);
      setSystemInfo(sys);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError({ message: err.message, code: err.code });
      } else {
        setError({ message: 'Failed to load WaveLab dashboard telemetry.' });
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  return (
    <div className="space-y-6">
      {/* Studio Identity & Live Runtime Strip */}
      <section className="rounded-md border border-[#1F1F24] bg-[#0E0E11] p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="tabular-nums-mono rounded-md border border-[#27272A] bg-[#141418] px-2 py-0.5 text-[11px] font-medium text-[#A1A1AA]">
                WAVELAB DSP STUDIO
              </span>
              <span className="tabular-nums-mono text-xs text-[#52525B]">
                Explore. Understand. Process.
              </span>
            </div>
            <h2 className="mt-2.5 text-xl font-semibold tracking-[-0.02em] text-[#F4F4F5]">
              Scientific Signal Analysis &amp; Real-Time Audio Workbench
            </h2>
            <p className="mt-1 max-w-3xl text-sm text-[#A1A1AA]">
              Two independent engineering workspaces powered by a local Python DSP and
              PortAudio processing engine: mathematical Signal &amp; Systems experimentation
              on one side, real-time microphone noise suppression on the other.
            </p>
          </div>
        </div>

        {systemInfo && (
          <div className="mt-4 grid grid-cols-2 gap-3 border-t border-zinc-800/80 pt-4 sm:grid-cols-3 lg:grid-cols-6">
            <div className="rounded-md border border-[#1F1F24] bg-[#141418] px-3 py-2.5">
              <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                Python
              </div>
              <div className="tabular-nums-mono mt-0.5 text-sm font-semibold text-[#F4F4F5]">
                {systemInfo.libraries.python}
              </div>
            </div>
            <div className="rounded-md border border-[#1F1F24] bg-[#141418] px-3 py-2.5">
              <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                NumPy
              </div>
              <div className="tabular-nums-mono mt-0.5 text-sm font-semibold text-[#F4F4F5]">
                {systemInfo.libraries.numpy}
              </div>
            </div>
            <div className="rounded-md border border-[#1F1F24] bg-[#141418] px-3 py-2.5">
              <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                SciPy
              </div>
              <div className="tabular-nums-mono mt-0.5 text-sm font-semibold text-[#F4F4F5]">
                {systemInfo.libraries.scipy}
              </div>
            </div>
            <div className="rounded-md border border-[#1F1F24] bg-[#141418] px-3 py-2.5">
              <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                SymPy
              </div>
              <div className="tabular-nums-mono mt-0.5 text-sm font-semibold text-[#F4F4F5]">
                {systemInfo.libraries.sympy}
              </div>
            </div>
            <div className="rounded-md border border-[#1F1F24] bg-[#141418] px-3 py-2.5">
              <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                Audio Inputs
              </div>
              <div className="tabular-nums-mono mt-0.5 text-sm font-semibold text-[#F4F4F5]">
                {systemInfo.audio_subsystem.available
                  ? `${systemInfo.audio_subsystem.input_device_count} detected`
                  : 'Unavailable'}
              </div>
            </div>
            <div className="rounded-md border border-[#1F1F24] bg-[#141418] px-3 py-2.5">
              <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                Audio Outputs
              </div>
              <div className="tabular-nums-mono mt-0.5 text-sm font-semibold text-[#F4F4F5]">
                {systemInfo.audio_subsystem.available
                  ? `${systemInfo.audio_subsystem.output_device_count} detected`
                  : 'Unavailable'}
              </div>
            </div>
          </div>
        )}
      </section>

      {error && (
        <ErrorBanner
          title="Backend Telemetry Unavailable"
          message={error.message}
          code={error.code}
          onRetry={() => void loadData()}
        />
      )}

      {loading && !overview && <LoadingState label="Querying WaveLab backend runtime..." />}

      {/* Primary Two Workspace Cards (Part 7) */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Card 1: Signal Learning Studio */}
        <div className="flex flex-col justify-between rounded-md border border-[#1F1F24] bg-[#0E0E11] p-6">
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-md border border-[#1F1F24] bg-[#141418] text-[#F4F4F5]">
                  <AudioWaveform className="h-4.5 w-4.5" />
                </div>
                <div>
                  <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                    Module A · Educational Lab
                  </span>
                  <h3 className="text-lg font-semibold tracking-[-0.02em] text-[#F4F4F5]">
                    Signal Learning Studio
                  </h3>
                </div>
              </div>
              <StatusBadge variant="ready" label="Module A Complete" />
            </div>

            <p className="mt-4 text-sm leading-relaxed text-[#A1A1AA]">
              Explore mathematical signals, transformations, Fourier analysis, convolution,
              and system behavior through interactive experiments.
            </p>

            <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 border-t border-zinc-800/80 pt-4 text-xs text-[#F4F4F5]">
              {[
                'Signal Generator',
                'Signal Operations',
                'Fourier Transform (FFT)',
                'Laplace Transform',
                'Z-Transform',
                'Convolution & LTI Systems',
              ].map((item) => (
                <div key={item} className="flex items-center gap-2 py-0.5">
                  <span className="h-1 w-1 shrink-0 rounded-full bg-[#F59E0B]" />
                  <span className="truncate">{item}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-6 flex items-center justify-between border-t border-zinc-800/80 pt-4">
            <span className="text-xs text-[#52525B]">
              Powered by NumPy, SciPy &amp; SymPy
            </span>
            <Button
              variant="primary"
              onClick={() => navigate('/learning-studio')}
            >
              Open Learning Studio
              <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {/* Card 2: Real-Time Audio Lab */}
        <div className="flex flex-col justify-between rounded-md border border-[#1F1F24] bg-[#0E0E11] p-6">
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-md border border-[#1F1F24] bg-[#141418] text-[#F4F4F5]">
                  <Mic className="h-4.5 w-4.5" />
                </div>
                <div>
                  <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                    Module B · Real-Time Engine
                  </span>
                  <h3 className="text-lg font-semibold tracking-[-0.02em] text-[#F4F4F5]">
                    Real-Time Audio Lab
                  </h3>
                </div>
              </div>
              <StatusBadge variant="ready" label="Module B Complete" />
            </div>

            <p className="mt-4 text-sm leading-relaxed text-[#A1A1AA]">
              Capture microphone input, suppress background noise, analyze audio, and
              monitor processed sound in real time.
            </p>

            <div className="mt-4 space-y-2.5 border-t border-zinc-800/80 pt-4 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-[#A1A1AA]">Host Audio Engine (PortAudio)</span>
                {overview ? (
                  <StatusBadge
                    variant={overview.audio_subsystem.available ? 'online' : 'error'}
                    label={overview.audio_subsystem.available ? 'Detected' : 'Unavailable'}
                  />
                ) : (
                  <span className="text-[#52525B]">—</span>
                )}
              </div>
              <div className="grid grid-cols-2 gap-3 text-[11px]">
                <div>
                  <span className="text-zinc-500">Default Input: </span>
                  <span className="tabular-nums-mono text-[#F4F4F5]">
                    {overview?.audio_subsystem.default_input_device ?? '—'}
                  </span>
                </div>
                <div>
                  <span className="text-zinc-500">Pipeline: </span>
                  <span className="tabular-nums-mono text-[#F4F4F5]">
                    Callback + WebSocket
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-6 flex items-center justify-between border-t border-zinc-800/80 pt-4">
            <span className="text-xs text-[#52525B]">
              STFT spectral gating &amp; overlap-add
            </span>
            <Button
              variant="secondary"
              onClick={() => navigate('/audio-lab')}
            >
              Open Audio Lab
              <ArrowRight className="h-4 w-4 text-[#F59E0B]" />
            </Button>
          </div>
        </div>
      </section>

      {/* Quick Access Strip */}
      <section className="rounded-md border border-[#1F1F24] bg-[#0E0E11] p-4">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
            Quick Access
          </h3>
          <span className="text-xs text-[#52525B]">Direct workspace navigation</span>
        </div>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {QUICK_ACCESS_LINKS.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.to}
                to={item.to}
                className="group flex items-center gap-3 rounded-md border border-[#1F1F24] bg-[#141418] px-3 py-2.5 transition-colors hover:border-[#2E2E36] hover:bg-[#1A1A20]"
              >
                <Icon className="h-4 w-4 shrink-0 text-[#71717A] transition-colors group-hover:text-[#F59E0B]" />
                <div className="min-w-0">
                  <div className="truncate text-xs font-medium text-[#F4F4F5]">
                    {item.label}
                  </div>
                  <div className="truncate text-[11px] text-[#52525B]">{item.meta}</div>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Recent Experiments & Recent Recordings (Flattened Dividers) */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="rounded-md border border-[#1F1F24] bg-[#0E0E11] p-5">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sliders className="h-4 w-4 text-[#A1A1AA]" />
              <h3 className="text-sm font-semibold tracking-[-0.02em] text-[#F4F4F5]">
                Recent Experiments
              </h3>
            </div>
            <span className="tabular-nums-mono text-xs text-zinc-500">
              {overview ? `${overview.recent_experiments.length} items` : '—'}
            </span>
          </div>

          {overview && overview.recent_experiments.length > 0 ? (
            <ul className="divide-y divide-zinc-800/80 border-t border-zinc-800/80">
              {overview.recent_experiments.map((exp) => (
                <li
                  key={exp.id}
                  className="flex items-center justify-between gap-3 py-2.5 text-xs last:pb-0"
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium text-[#F4F4F5]">{exp.title}</div>
                    <div className="text-[#A1A1AA]">{exp.module}</div>
                  </div>
                  <span className="tabular-nums-mono shrink-0 text-[#52525B]">
                    {formatTimestamp(exp.created_at)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              icon={FlaskConical}
              title="No recorded experiments yet"
              description="Saved interactive experiments from Signal Generator, FFT Analysis, and Convolution Explorer will appear here."
            />
          )}
        </div>

        <div className="rounded-md border border-[#1F1F24] bg-[#0E0E11] p-5">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <FileAudio className="h-4 w-4 text-[#A1A1AA]" />
              <h3 className="text-sm font-semibold tracking-[-0.02em] text-[#F4F4F5]">
                Recent Audio Recordings
              </h3>
            </div>
            <span className="tabular-nums-mono text-xs text-zinc-500">
              {overview ? `${overview.recent_recordings.length} WAV files` : '—'}
            </span>
          </div>

          {overview && overview.recent_recordings.length > 0 ? (
            <ul className="divide-y divide-zinc-800/80 border-t border-zinc-800/80">
              {overview.recent_recordings.map((rec) => {
                const track: TrackType = rec.track_type ?? 'unknown';
                const dotClass =
                  track === 'processed'
                    ? 'bg-[#F59E0B]'
                    : track === 'original'
                      ? 'bg-[#71717A]'
                      : 'bg-[#52525B]';
                const trackLabel =
                  track === 'original'
                    ? 'Original'
                    : track === 'processed'
                      ? 'Processed'
                      : 'WAV';

                return (
                  <li
                    key={rec.filename}
                    className="flex items-center justify-between gap-3 py-2.5 text-xs last:pb-0"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-[#27272A] bg-[#141418] px-1.5 py-0.5 text-[10px] font-medium text-[#A1A1AA]">
                          <span className={`h-1.5 w-1.5 rounded-full ${dotClass}`} />
                          {trackLabel}
                        </span>
                        <span className="tabular-nums-mono truncate font-medium text-[#F4F4F5]">
                          {rec.filename}
                        </span>
                      </div>
                      <div className="tabular-nums-mono mt-0.5 text-[#52525B]">
                        {formatBytes(rec.size_bytes)}
                        {rec.duration_seconds !== null ? ` · ${rec.duration_seconds}s` : ''}
                        {rec.sample_rate_hz ? ` · ${rec.sample_rate_hz.toLocaleString()} Hz` : ''}
                        {` · ${formatTimestamp(rec.created_at)}`}
                      </div>
                    </div>
                    <a
                      href={getRecordingDownloadUrl(rec.filename)}
                      download={rec.filename}
                      title={`Download ${rec.filename}`}
                      className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#1F1F24] bg-[#141418] px-2 py-1 text-[11px] font-medium text-[#F4F4F5] transition-colors hover:border-[#2E2E36] hover:bg-[#1A1A20]"
                    >
                      <Download className="h-3 w-3" />
                      WAV
                    </a>
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyState
              icon={FileAudio}
              title="No WAV recordings on disk"
              description="Original and noise-suppressed WAV exports recorded in Real-Time Audio Lab are scanned directly from disk and listed here."
            />
          )}
        </div>
      </section>

      {/* Module Readiness Matrix */}
      {overview && (
        <section className="rounded-md border border-[#1F1F24] bg-[#0E0E11] p-5">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Cpu className="h-4 w-4 text-[#A1A1AA]" />
              <h3 className="text-sm font-semibold tracking-[-0.02em] text-[#F4F4F5]">
                Platform Module Readiness
              </h3>
            </div>
            <span className="tabular-nums-mono text-xs text-zinc-500">
              Phase {overview.phase} active
            </span>
          </div>
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
            {overview.modules.map((mod) => (
              <div
                key={mod.id}
                className="flex items-start justify-between gap-3 rounded-md border border-[#1F1F24] bg-[#141418] p-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    {mod.status === 'ready' && (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#10B981]" />
                    )}
                    <span className="truncate text-xs font-medium text-[#F4F4F5]">
                      {mod.name}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-[#A1A1AA]">
                    {mod.description}
                  </p>
                </div>
                <StatusBadge
                  variant={mod.status === 'ready' ? 'ready' : 'planned'}
                  label={mod.status === 'ready' ? 'Ready' : `Phase ${mod.planned_phase}`}
                  className="shrink-0"
                />
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
