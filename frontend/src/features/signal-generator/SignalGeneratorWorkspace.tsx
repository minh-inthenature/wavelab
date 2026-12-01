import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, ArrowRight, Eye } from 'lucide-react';
import { WaveformVisualizer } from '../../components/charts/WaveformVisualizer';
import { ErrorBanner } from '../../components/common/ErrorBanner';
import { Button } from '../../components/controls/Button';
import { NumberInput } from '../../components/controls/NumberInput';
import { SaveExperimentButton } from '../../components/controls/SaveExperimentButton';
import {
  createDefaultComponent,
  SignalComponentEditor,
} from '../../components/controls/SignalComponentEditor';
import { ApiClientError, generateSignal } from '../../services/api';
import type { SignalComponent, SignalGenerateResponse } from '../../types/api';

const COMPONENT_PALETTE = ['#10B981', '#A1A1AA', '#FBBF24', '#FB7185', '#D4D4D8'];

interface GeneratorPreset {
  id: string;
  label: string;
  samplingRateHz: number;
  durationS: number;
  tStartS: number;
  components: () => SignalComponent[];
}

const PRESETS: GeneratorPreset[] = [
  {
    id: 'dual-sine',
    label: 'Dual Sine (5 + 10 Hz)',
    samplingRateHz: 200,
    durationS: 1.0,
    tStartS: 0.0,
    components: () => [
      createDefaultComponent({
        id: 'p-5hz',
        type: 'sine',
        amplitude: 2,
        frequency_hz: 5,
        phase_rad: 0,
      }),
      createDefaultComponent({
        id: 'p-10hz',
        type: 'sine',
        amplitude: 3,
        frequency_hz: 10,
        phase_rad: 0,
      }),
    ],
  },
  {
    id: 'square-wave',
    label: 'Square Wave (5 Hz)',
    samplingRateHz: 200,
    durationS: 1.0,
    tStartS: 0.0,
    components: () => [
      createDefaultComponent({
        id: 'p-sq',
        type: 'square',
        amplitude: 1.5,
        frequency_hz: 5,
      }),
    ],
  },
  {
    id: 'damped-exp',
    label: 'Damped Exponential',
    samplingRateHz: 100,
    durationS: 2.0,
    tStartS: -0.2,
    components: () => [
      createDefaultComponent({
        id: 'p-exp',
        type: 'exponential',
        amplitude: 2,
        decay_rate: -3,
        time_offset_s: 0,
        causal: true,
      }),
    ],
  },
  {
    id: 'aliasing-demo',
    label: 'Aliasing Demo (45 Hz @ 60 Hz)',
    samplingRateHz: 60,
    durationS: 0.5,
    tStartS: 0.0,
    components: () => [
      createDefaultComponent({
        id: 'p-alias',
        type: 'sine',
        amplitude: 1,
        frequency_hz: 45,
      }),
    ],
  },
  {
    id: 'impulse-step',
    label: 'Unit Impulse & Step',
    samplingRateHz: 40,
    durationS: 1.0,
    tStartS: 0.0,
    components: () => [
      createDefaultComponent({
        id: 'p-imp',
        type: 'unit_impulse',
        amplitude: 2,
        time_offset_s: 0.25,
      }),
      createDefaultComponent({
        id: 'p-step',
        type: 'unit_step',
        amplitude: 1,
        time_offset_s: 0.5,
      }),
    ],
  },
];

interface SignalGeneratorWorkspaceProps {
  showGrid?: boolean;
}

export function SignalGeneratorWorkspace({
  showGrid = true,
}: SignalGeneratorWorkspaceProps) {
  const navigate = useNavigate();

  const [components, setComponents] = useState<SignalComponent[]>(() =>
    PRESETS[0].components(),
  );
  const [samplingRateHz, setSamplingRateHz] = useState(200);
  const [durationS, setDurationS] = useState(1.0);
  const [tStartS, setTStartS] = useState(0.0);

  const [showContinuous, setShowContinuous] = useState(true);
  const [showDiscrete, setShowDiscrete] = useState(true);
  const [showComponents, setShowComponents] = useState(false);

  const [result, setResult] = useState<SignalGenerateResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const applyPreset = (preset: GeneratorPreset) => {
    setComponents(preset.components());
    setSamplingRateHz(preset.samplingRateHz);
    setDurationS(preset.durationS);
    setTStartS(preset.tStartS);
  };

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const data = await generateSignal(
          {
            components,
            sampling_rate_hz: samplingRateHz,
            duration_s: durationS,
            t_start_s: tStartS,
            include_individual_components: showComponents,
          },
          controller.signal,
        );
        setResult(data);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setError(
          err instanceof ApiClientError
            ? err.message
            : 'Failed to synthesize signal.',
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
  }, [components, samplingRateHz, durationS, tStartS, showComponents]);

  const continuousSeries = useMemo(() => {
    if (!result) return [];
    const list = [];
    if (showContinuous) {
      list.push({
        name: 'Continuous x(t)',
        t: result.continuous_time_s,
        y: result.continuous_values,
        color: '#F59E0B',
        width: 2.2,
      });
    }
    if (showComponents) {
      result.individual_components.forEach((comp, idx) => {
        list.push({
          name: comp.expression,
          t: result.continuous_time_s,
          y: comp.continuous_values,
          color: COMPONENT_PALETTE[idx % COMPONENT_PALETTE.length],
          dash: 'dash' as const,
          width: 1.4,
          opacity: 0.75,
        });
      });
    }
    return list;
  }, [result, showContinuous, showComponents]);

  const discreteSeries = useMemo(() => {
    if (!result || !showDiscrete) return [];
    return [
      {
        name: 'Discrete x[n]',
        t: result.discrete_time_s,
        y: result.discrete_values,
        color: '#E4E4E7',
        showStems: true,
      },
    ];
  }, [result, showDiscrete]);

  const handleAnalyzeInFFT = () => {
    navigate('/learning-studio/fourier', {
      state: {
        components,
        samplingRateHz,
        durationS,
        tStartS,
      },
    });
  };

  return (
    <div className="space-y-5">
      {/* Presets & Equation Bar */}
      <section className="space-y-3 rounded-md border border-[#1F1F24] bg-[#0E0E11] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-xs font-medium text-[#A1A1AA]">Presets:</span>
            {PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPreset(preset)}
                className="cursor-pointer rounded-md border border-[#1F1F24] bg-[#141418] px-2.5 py-1 text-xs text-[#A1A1AA] transition-colors hover:border-[#2E2E36] hover:text-[#F4F4F5]"
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {result && (
              <SaveExperimentButton
                title={result.expression}
                module="Signal Generator"
              />
            )}
            <Button variant="primary" size="sm" onClick={handleAnalyzeInFFT}>
              Analyze in FFT
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#1F1F24] bg-[#141418] px-3.5 py-2.5">
          <code className="tabular-nums-mono text-sm text-[#F4F4F5]">
            {result ? result.expression : 'Computing expression...'}
          </code>
          {loading && (
            <span className="tabular-nums-mono text-[11px] text-zinc-500">
              Updating...
            </span>
          )}
        </div>
      </section>

      {error && <ErrorBanner title="Signal Synthesis Error" message={error} />}

      {result?.metrics.aliasing_warning && (
        <div
          role="status"
          className="flex items-start gap-3 rounded-md border border-amber-500/20 bg-amber-500/5 px-4 py-3 text-xs text-amber-200/80"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#F59E0B]" />
          <div>
            <span className="font-semibold text-[#F4F4F5]">
              Nyquist Aliasing Condition Detected:{' '}
            </span>
            Highest periodic component frequency (
            <span className="tabular-nums-mono text-[#F4F4F5]">
              {result.metrics.max_component_frequency_hz} Hz
            </span>
            ) exceeds the Nyquist limit (
            <span className="tabular-nums-mono text-[#F4F4F5]">
              fs / 2 = {result.metrics.nyquist_frequency_hz} Hz
            </span>
            ). Notice how discrete samples x[n] trace a lower apparent frequency than the
            continuous curve x(t).
          </div>
        </div>
      )}

      {/* Main Split: Controls Left, Waveform & Metrics Right */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Controls Column */}
        <div className="space-y-5 xl:col-span-5">
          <section className="space-y-4 rounded-md border border-[#1F1F24] bg-[#0E0E11] p-4">
            <h3 className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
              Sampling &amp; Observation Window
            </h3>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <NumberInput
                label="Sampling Rate (fs)"
                value={samplingRateHz}
                min={2}
                max={20000}
                step={1}
                unit="Hz"
                tooltip="Discrete sampling frequency fs = 1 / Ts. Discrete instants are t[n] = t_start + n/fs."
                onChange={setSamplingRateHz}
              />
              <NumberInput
                label="Start Time"
                value={tStartS}
                min={-100}
                max={100}
                step={0.1}
                unit="s"
                onChange={setTStartS}
              />
              <NumberInput
                label="Duration (T)"
                value={durationS}
                min={0.01}
                max={20}
                step={0.05}
                unit="s"
                onChange={setDurationS}
              />
            </div>

            <div className="flex flex-wrap items-center gap-4 border-t border-zinc-800/80 pt-3 text-xs text-[#F4F4F5]">
              <span className="inline-flex items-center gap-1 text-[#A1A1AA]">
                <Eye className="h-3.5 w-3.5" />
                Layers:
              </span>
              <label className="inline-flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={showContinuous}
                  onChange={(e) => setShowContinuous(e.target.checked)}
                  className="accent-[#F59E0B]"
                />
                <span>Continuous x(t)</span>
              </label>
              <label className="inline-flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={showDiscrete}
                  onChange={(e) => setShowDiscrete(e.target.checked)}
                  className="accent-[#F59E0B]"
                />
                <span>Discrete x[n]</span>
              </label>
              <label className="inline-flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={showComponents}
                  onChange={(e) => setShowComponents(e.target.checked)}
                  className="accent-[#F59E0B]"
                />
                <span>Components</span>
              </label>
            </div>
          </section>

          <section className="rounded-md border border-[#1F1F24] bg-[#0E0E11] p-4">
            <SignalComponentEditor
              title="Signal Components"
              components={components}
              onChange={setComponents}
            />
          </section>
        </div>

        {/* Visualization & Metrics Column */}
        <div className="space-y-4 xl:col-span-7">
          <WaveformVisualizer
            title="Time-Domain Waveform (Continuous vs. Discrete)"
            continuousSeries={continuousSeries}
            discreteSeries={discreteSeries}
            impulseMarkers={result?.impulse_markers ?? []}
            height={420}
            showGrid={showGrid}
          />

          {result && (
            <section className="grid grid-cols-2 gap-3 rounded-md border border-[#1F1F24] bg-[#0E0E11] p-4 sm:grid-cols-3 lg:grid-cols-6">
              <div className="rounded-md border border-[#1F1F24] bg-[#141418] p-2.5">
                <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                  Samples (N)
                </div>
                <div className="tabular-nums-mono mt-1 text-base font-semibold text-[#F4F4F5]">
                  {result.metrics.sample_count}
                </div>
              </div>
              <div className="rounded-md border border-[#1F1F24] bg-[#141418] p-2.5">
                <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                  Period (Ts)
                </div>
                <div className="tabular-nums-mono mt-1 text-base font-semibold text-[#F4F4F5]">
                  {(result.metrics.sampling_period_s * 1000).toFixed(2)} ms
                </div>
              </div>
              <div className="rounded-md border border-[#1F1F24] bg-[#141418] p-2.5">
                <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                  Nyquist (fs/2)
                </div>
                <div className="tabular-nums-mono mt-1 text-base font-semibold text-[#F59E0B]">
                  {result.metrics.nyquist_frequency_hz.toFixed(1)} Hz
                </div>
              </div>
              <div className="rounded-md border border-[#1F1F24] bg-[#141418] p-2.5">
                <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                  Peak |x|
                </div>
                <div className="tabular-nums-mono mt-1 text-base font-semibold text-[#F4F4F5]">
                  {result.metrics.peak_amplitude.toFixed(3)}
                </div>
              </div>
              <div className="rounded-md border border-[#1F1F24] bg-[#141418] p-2.5">
                <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                  RMS
                </div>
                <div className="tabular-nums-mono mt-1 text-base font-semibold text-[#F4F4F5]">
                  {result.metrics.rms.toFixed(3)}
                </div>
              </div>
              <div className="rounded-md border border-[#1F1F24] bg-[#141418] p-2.5">
                <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                  Energy Σx[n]²
                </div>
                <div className="tabular-nums-mono mt-1 text-base font-semibold text-[#F4F4F5]">
                  {result.metrics.energy.toFixed(2)}
                </div>
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
