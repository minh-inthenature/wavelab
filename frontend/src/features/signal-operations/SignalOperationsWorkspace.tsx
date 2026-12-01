import { useEffect, useState } from 'react';
import { Layers } from 'lucide-react';
import { WaveformVisualizer } from '../../components/charts/WaveformVisualizer';
import { ErrorBanner } from '../../components/common/ErrorBanner';
import { NumberInput } from '../../components/controls/NumberInput';
import { SaveExperimentButton } from '../../components/controls/SaveExperimentButton';
import { Select, type SelectOption } from '../../components/controls/Select';
import {
  createDefaultComponent,
  SignalComponentEditor,
} from '../../components/controls/SignalComponentEditor';
import { SliderControl } from '../../components/controls/SliderControl';
import { ApiClientError, applySignalOperation } from '../../services/api';
import type {
  SignalComponent,
  SignalOperationResponse,
  SignalOperationType,
} from '../../types/api';

const OPERATION_OPTIONS: SelectOption<SignalOperationType>[] = [
  { value: 'time_shift', label: 'Time Shifting — y(t) = x(t − t₀)' },
  { value: 'time_scale', label: 'Time Scaling — y(t) = x(a·t)' },
  { value: 'time_reversal', label: 'Time Reversal — y(t) = x(−t)' },
  { value: 'amplitude_scale', label: 'Amplitude Scaling — y(t) = k·x(t)' },
  { value: 'add', label: 'Addition — y(t) = x₁(t) + x₂(t)' },
  { value: 'subtract', label: 'Subtraction — y(t) = x₁(t) − x₂(t)' },
  { value: 'multiply', label: 'Multiplication — y(t) = x₁(t) · x₂(t)' },
];

const BINARY_OPS = new Set<SignalOperationType>(['add', 'subtract', 'multiply']);

interface SignalOperationsWorkspaceProps {
  showGrid?: boolean;
}

export function SignalOperationsWorkspace({
  showGrid = true,
}: SignalOperationsWorkspaceProps) {
  const [operation, setOperation] = useState<SignalOperationType>('time_shift');
  const [primaryComponents, setPrimaryComponents] = useState<SignalComponent[]>(() => [
    createDefaultComponent({
      id: 'op-x1',
      type: 'sine',
      amplitude: 2,
      frequency_hz: 2,
    }),
  ]);
  const [secondaryComponents, setSecondaryComponents] = useState<SignalComponent[]>(
    () => [
      createDefaultComponent({
        id: 'op-x2',
        type: 'cosine',
        amplitude: 1,
        frequency_hz: 5,
      }),
    ],
  );

  const [samplingRateHz, setSamplingRateHz] = useState(200);
  const [tStartS, setTStartS] = useState(-1.0);
  const [durationS, setDurationS] = useState(2.0);
  const [timeShiftS, setTimeShiftS] = useState(0.25);
  const [timeScale, setTimeScale] = useState(2.0);
  const [amplitudeScale, setAmplitudeScale] = useState(1.5);

  const [viewMode, setViewMode] = useState<'overlay' | 'stacked'>('overlay');
  const [showDiscrete, setShowDiscrete] = useState(false);

  const [result, setResult] = useState<SignalOperationResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isBinary = BINARY_OPS.has(operation);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const data = await applySignalOperation(
          {
            operation,
            primary_components: primaryComponents,
            secondary_components: secondaryComponents,
            sampling_rate_hz: samplingRateHz,
            duration_s: durationS,
            t_start_s: tStartS,
            time_shift_s: timeShiftS,
            time_scale: timeScale,
            amplitude_scale: amplitudeScale,
          },
          controller.signal,
        );
        setResult(data);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setError(
          err instanceof ApiClientError
            ? err.message
            : 'Failed to apply signal operation.',
        );
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }, 120);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [
    operation,
    primaryComponents,
    secondaryComponents,
    samplingRateHz,
    durationS,
    tStartS,
    timeShiftS,
    timeScale,
    amplitudeScale,
  ]);

  return (
    <div className="space-y-5">
      {/* Mathematical Expression Header */}
      <section className="space-y-3 rounded-md border border-[#1F1F24] bg-[#0E0E11] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-72 flex-1">
            <Select
              label="Signal Operation"
              value={operation}
              options={OPERATION_OPTIONS}
              onChange={setOperation}
            />
          </div>

          <div className="flex items-center gap-2 pt-4 sm:pt-0">
            <div className="inline-flex rounded-md border border-[#1F1F24] bg-[#141418] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setViewMode('overlay')}
                className={`cursor-pointer rounded px-2.5 py-1 transition-colors ${
                  viewMode === 'overlay'
                    ? 'bg-[#27272A] font-medium text-[#F4F4F5]'
                    : 'text-[#A1A1AA] hover:text-[#F4F4F5]'
                }`}
              >
                Overlay
              </button>
              <button
                type="button"
                onClick={() => setViewMode('stacked')}
                className={`cursor-pointer rounded px-2.5 py-1 transition-colors ${
                  viewMode === 'stacked'
                    ? 'bg-[#27272A] font-medium text-[#F4F4F5]'
                    : 'text-[#A1A1AA] hover:text-[#F4F4F5]'
                }`}
              >
                Stacked Split
              </button>
            </div>

            {result && (
              <SaveExperimentButton
                title={`${result.formula} (${result.primary_expression})`}
                module="Signal Operations"
              />
            )}
          </div>
        </div>

        {result && (
          <div className="space-y-1.5 rounded-md border border-[#1F1F24] bg-[#141418] p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <code className="tabular-nums-mono text-sm font-semibold text-[#F59E0B]">
                {result.formula}
              </code>
              {loading && (
                <span className="tabular-nums-mono text-[11px] text-zinc-500">
                  Updating...
                </span>
              )}
            </div>
            <p className="text-xs text-[#A1A1AA]">{result.explanation}</p>
            <div className="tabular-nums-mono flex flex-wrap gap-4 pt-1 text-[11px] text-[#F4F4F5]">
              <span>{result.primary_expression}</span>
              {result.secondary_expression && (
                <span className="text-[#A1A1AA]">{result.secondary_expression}</span>
              )}
            </div>
          </div>
        )}
      </section>

      {error && <ErrorBanner title="Operation Error" message={error} />}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Left Controls */}
        <div className="space-y-4 xl:col-span-5">
          {/* Operation Parameters */}
          <section className="space-y-4 rounded-md border border-[#1F1F24] bg-[#0E0E11] p-4">
            <h3 className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
              Operation Parameters &amp; Grid
            </h3>

            {operation === 'time_shift' && (
              <SliderControl
                label="Time Shift (t₀)"
                value={timeShiftS}
                min={-2.0}
                max={2.0}
                step={0.05}
                unit="s"
                tooltip="y(t) = x(t - t₀). Positive t₀ delays right; negative t₀ advances left."
                onChange={setTimeShiftS}
              />
            )}

            {operation === 'time_scale' && (
              <SliderControl
                label="Time Scale Factor (a)"
                value={timeScale}
                min={0.2}
                max={4.0}
                step={0.1}
                tooltip="y(t) = x(a·t) with a > 0. a > 1 compresses time; a < 1 expands time."
                onChange={setTimeScale}
              />
            )}

            {operation === 'amplitude_scale' && (
              <SliderControl
                label="Amplitude Factor (k)"
                value={amplitudeScale}
                min={-5.0}
                max={5.0}
                step={0.1}
                tooltip="y(t) = k·x(t). Negative k inverts polarity."
                onChange={setAmplitudeScale}
              />
            )}

            {operation === 'time_reversal' && (
              <div className="border-t border-zinc-800/80 pt-3 text-xs text-[#A1A1AA]">
                Time reversal reflects <code className="text-[#F4F4F5]">x(t)</code> across{' '}
                <code className="text-[#F4F4F5]">t = 0</code> using no extra scalar parameter.
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <NumberInput
                label="Start Time"
                value={tStartS}
                min={-50}
                max={50}
                step={0.1}
                unit="s"
                onChange={setTStartS}
              />
              <NumberInput
                label="Duration"
                value={durationS}
                min={0.1}
                max={20}
                step={0.1}
                unit="s"
                onChange={setDurationS}
              />
              <NumberInput
                label="Sampling Rate"
                value={samplingRateHz}
                min={10}
                max={5000}
                step={10}
                unit="Hz"
                onChange={setSamplingRateHz}
              />
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 border-t border-zinc-800/80 pt-3 text-xs text-[#F4F4F5]">
              <input
                type="checkbox"
                checked={showDiscrete}
                onChange={(e) => setShowDiscrete(e.target.checked)}
                className="accent-[#F59E0B]"
              />
              <span>Show discrete sample stems x[n], y[n]</span>
            </label>
          </section>

          <section className="rounded-md border border-[#1F1F24] bg-[#0E0E11] p-4">
            <SignalComponentEditor
              title={isBinary ? 'Primary Signal x₁(t)' : 'Original Signal x(t)'}
              components={primaryComponents}
              onChange={setPrimaryComponents}
              maxComponents={4}
            />
          </section>

          {isBinary && (
            <section className="rounded-md border border-[#1F1F24] bg-[#0E0E11] p-4">
              <SignalComponentEditor
                title="Secondary Signal x₂(t)"
                components={secondaryComponents}
                onChange={setSecondaryComponents}
                maxComponents={4}
              />
            </section>
          )}
        </div>

        {/* Right Charts & Comparison Metrics */}
        <div className="space-y-4 xl:col-span-7">
          {result && viewMode === 'overlay' && (
            <WaveformVisualizer
              title={`Comparison — ${result.formula}`}
              continuousSeries={[
                {
                  name: isBinary ? 'x₁(t) Original' : 'x(t) Original',
                  t: result.continuous_time_s,
                  y: result.original_continuous,
                  color: '#71717A',
                  dash: 'dash',
                  width: 1.8,
                },
                ...(result.secondary_continuous
                  ? [
                      {
                        name: 'x₂(t) Secondary',
                        t: result.continuous_time_s,
                        y: result.secondary_continuous,
                        color: '#10B981',
                        dash: 'dot' as const,
                        width: 1.6,
                      },
                    ]
                  : []),
                {
                  name: 'y(t) Result',
                  t: result.continuous_time_s,
                  y: result.result_continuous,
                  color: '#F59E0B',
                  width: 2.4,
                },
              ]}
              discreteSeries={
                showDiscrete
                  ? [
                      {
                        name: 'x[n]',
                        t: result.discrete_time_s,
                        y: result.original_discrete,
                        color: '#71717A',
                        showStems: false,
                        markerSize: 4,
                      },
                      {
                        name: 'y[n]',
                        t: result.discrete_time_s,
                        y: result.result_discrete,
                        color: '#F59E0B',
                        showStems: true,
                      },
                    ]
                  : []
              }
              impulseMarkers={result.result_impulse_markers}
              height={440}
              showGrid={showGrid}
            />
          )}

          {result && viewMode === 'stacked' && (
            <div className="space-y-4">
              <WaveformVisualizer
                title={isBinary ? 'Input Signals x₁(t), x₂(t)' : 'Original Signal x(t)'}
                continuousSeries={[
                  {
                    name: isBinary ? 'x₁(t)' : 'x(t)',
                    t: result.continuous_time_s,
                    y: result.original_continuous,
                    color: '#E4E4E7',
                    width: 2,
                  },
                  ...(result.secondary_continuous
                    ? [
                        {
                          name: 'x₂(t)',
                          t: result.continuous_time_s,
                          y: result.secondary_continuous,
                          color: '#10B981',
                          dash: 'dash' as const,
                          width: 1.6,
                        },
                      ]
                    : []),
                ]}
                discreteSeries={
                  showDiscrete
                    ? [
                        {
                          name: 'x[n]',
                          t: result.discrete_time_s,
                          y: result.original_discrete,
                          color: '#E4E4E7',
                          showStems: true,
                        },
                      ]
                    : []
                }
                impulseMarkers={result.original_impulse_markers}
                height={250}
                showGrid={showGrid}
              />

              <WaveformVisualizer
                title={`Resulting Signal — ${result.formula}`}
                continuousSeries={[
                  {
                    name: 'y(t)',
                    t: result.continuous_time_s,
                    y: result.result_continuous,
                    color: '#F59E0B',
                    width: 2.3,
                  },
                ]}
                discreteSeries={
                  showDiscrete
                    ? [
                        {
                          name: 'y[n]',
                          t: result.discrete_time_s,
                          y: result.result_discrete,
                          color: '#F59E0B',
                          showStems: true,
                        },
                      ]
                    : []
                }
                impulseMarkers={result.result_impulse_markers}
                height={250}
                showGrid={showGrid}
              />
            </div>
          )}

          {result && (
            <section className="rounded-md border border-[#1F1F24] bg-[#0E0E11] p-4">
              <div className="mb-3 flex items-center gap-2 text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                <Layers className="h-3.5 w-3.5 text-[#A1A1AA]" />
                Original vs. Transformed Metrics
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-md border border-[#1F1F24] bg-[#141418] p-3">
                  <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                    Peak Amplitude
                  </div>
                  <div className="tabular-nums-mono mt-1 text-sm font-medium text-[#F4F4F5]">
                    {result.metrics.original_peak.toFixed(3)} →{' '}
                    <span className="font-semibold text-[#F59E0B]">
                      {result.metrics.result_peak.toFixed(3)}
                    </span>
                  </div>
                </div>
                <div className="rounded-md border border-[#1F1F24] bg-[#141418] p-3">
                  <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                    RMS Level
                  </div>
                  <div className="tabular-nums-mono mt-1 text-sm font-medium text-[#F4F4F5]">
                    {result.metrics.original_rms.toFixed(3)} →{' '}
                    <span className="font-semibold text-[#F59E0B]">
                      {result.metrics.result_rms.toFixed(3)}
                    </span>
                  </div>
                </div>
                <div className="rounded-md border border-[#1F1F24] bg-[#141418] p-3">
                  <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                    Discrete Energy
                  </div>
                  <div className="tabular-nums-mono mt-1 text-sm font-medium text-[#F4F4F5]">
                    {result.metrics.original_energy.toFixed(2)} →{' '}
                    <span className="font-semibold text-[#F59E0B]">
                      {result.metrics.result_energy.toFixed(2)}
                    </span>
                  </div>
                </div>
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
