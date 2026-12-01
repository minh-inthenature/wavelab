import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { BookOpen, Info } from 'lucide-react';
import { FrequencySpectrum } from '../../components/charts/FrequencySpectrum';
import { WaveformVisualizer } from '../../components/charts/WaveformVisualizer';
import { ErrorBanner } from '../../components/common/ErrorBanner';
import { NumberInput } from '../../components/controls/NumberInput';
import { SaveExperimentButton } from '../../components/controls/SaveExperimentButton';
import { Select, type SelectOption } from '../../components/controls/Select';
import {
  createDefaultComponent,
  SignalComponentEditor,
} from '../../components/controls/SignalComponentEditor';
import { ApiClientError, computeFFT } from '../../services/api';
import type {
  FFTResponse,
  SignalComponent,
  WindowFunction,
} from '../../types/api';

interface FourierLocationState {
  components?: SignalComponent[];
  samplingRateHz?: number;
  durationS?: number;
  tStartS?: number;
}

interface FourierPreset {
  id: string;
  label: string;
  samplingRateHz: number;
  durationS: number;
  window: WindowFunction;
  components: () => SignalComponent[];
}

const PRESETS: FourierPreset[] = [
  {
    id: 'dual-tone',
    label: 'Dual Tone (5 + 10 Hz)',
    samplingRateHz: 200,
    durationS: 1.0,
    window: 'hann',
    components: () => [
      createDefaultComponent({ id: 'f-1', type: 'sine', amplitude: 2, frequency_hz: 5 }),
      createDefaultComponent({ id: 'f-2', type: 'sine', amplitude: 3, frequency_hz: 10 }),
    ],
  },
  {
    id: 'leakage',
    label: 'Spectral Leakage (10.5 Hz)',
    samplingRateHz: 200,
    durationS: 1.0,
    window: 'rectangular',
    components: () => [
      createDefaultComponent({ id: 'f-leak', type: 'sine', amplitude: 2, frequency_hz: 10.5 }),
    ],
  },
  {
    id: 'square-harmonics',
    label: 'Square Harmonics (5 Hz)',
    samplingRateHz: 256,
    durationS: 1.0,
    window: 'hann',
    components: () => [
      createDefaultComponent({ id: 'f-sq', type: 'square', amplitude: 1.5, frequency_hz: 5 }),
    ],
  },
  {
    id: 'cosine-phase',
    label: 'Cosine Phase (8 Hz, π/4)',
    samplingRateHz: 128,
    durationS: 1.0,
    window: 'rectangular',
    components: () => [
      createDefaultComponent({
        id: 'f-cos',
        type: 'cosine',
        amplitude: 2,
        frequency_hz: 8,
        phase_rad: Number((Math.PI / 4).toFixed(6)),
      }),
    ],
  },
];

const WINDOW_OPTIONS: SelectOption<WindowFunction>[] = [
  { value: 'hann', label: 'Hann Window' },
  { value: 'hamming', label: 'Hamming Window' },
  { value: 'blackman', label: 'Blackman Window' },
  { value: 'rectangular', label: 'Rectangular (No Taper)' },
];

const FFT_SIZE_OPTIONS: SelectOption<number>[] = [
  { value: 0, label: 'Auto (= N samples)' },
  { value: 256, label: '256 points' },
  { value: 512, label: '512 points' },
  { value: 1024, label: '1024 points' },
  { value: 2048, label: '2048 points' },
  { value: 4096, label: '4096 points' },
  { value: 8192, label: '8192 points' },
];

interface FourierWorkspaceProps {
  showGrid?: boolean;
}

export function FourierWorkspace({ showGrid = true }: FourierWorkspaceProps) {
  const location = useLocation();
  const handoff = (location.state as FourierLocationState | null) ?? null;

  const [components, setComponents] = useState<SignalComponent[]>(() =>
    handoff?.components?.length ? handoff.components : PRESETS[0].components(),
  );
  const [samplingRateHz, setSamplingRateHz] = useState(
    () => handoff?.samplingRateHz ?? 200,
  );
  const [durationS, setDurationS] = useState(() => handoff?.durationS ?? 1.0);
  const [tStartS, setTStartS] = useState(() => handoff?.tStartS ?? 0.0);

  const [windowFn, setWindowFn] = useState<WindowFunction>('hann');
  const [fftSizeChoice, setFftSizeChoice] = useState<number>(0);
  const [removeDc, setRemoveDc] = useState(false);
  const [magnitudeScale, setMagnitudeScale] = useState<'linear' | 'db'>('linear');
  const [phaseUnit, setPhaseUnit] = useState<'rad' | 'deg'>('rad');
  const [showWindowedTime, setShowWindowedTime] = useState(false);

  const [result, setResult] = useState<FFTResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const applyPreset = (preset: FourierPreset) => {
    setComponents(preset.components());
    setSamplingRateHz(preset.samplingRateHz);
    setDurationS(preset.durationS);
    setTStartS(0.0);
    setWindowFn(preset.window);
    setFftSizeChoice(0);
  };

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const data = await computeFFT(
          {
            components,
            sampling_rate_hz: samplingRateHz,
            duration_s: durationS,
            t_start_s: tStartS,
            window: windowFn,
            fft_size: fftSizeChoice > 0 ? fftSizeChoice : null,
            remove_dc: removeDc,
          },
          controller.signal,
        );
        setResult(data);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setError(
          err instanceof ApiClientError
            ? err.message
            : 'Failed to compute FFT spectrum.',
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
  }, [components, samplingRateHz, durationS, tStartS, windowFn, fftSizeChoice, removeDc]);

  return (
    <div className="space-y-5">
      {/* Presets & Scale Controls */}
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
            {/* Magnitude Scale Toggle */}
            <div className="inline-flex rounded-md border border-[#1F1F24] bg-[#141418] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setMagnitudeScale('linear')}
                className={`cursor-pointer rounded px-2.5 py-1 transition-colors ${
                  magnitudeScale === 'linear'
                    ? 'bg-[#27272A] font-medium text-[#F4F4F5]'
                    : 'text-[#A1A1AA] hover:text-[#F4F4F5]'
                }`}
              >
                Linear
              </button>
              <button
                type="button"
                onClick={() => setMagnitudeScale('db')}
                className={`cursor-pointer rounded px-2.5 py-1 transition-colors ${
                  magnitudeScale === 'db'
                    ? 'bg-[#27272A] font-medium text-[#F4F4F5]'
                    : 'text-[#A1A1AA] hover:text-[#F4F4F5]'
                }`}
              >
                dB
              </button>
            </div>

            {/* Phase Unit Toggle */}
            <div className="inline-flex rounded-md border border-[#1F1F24] bg-[#141418] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setPhaseUnit('rad')}
                className={`cursor-pointer rounded px-2.5 py-1 transition-colors ${
                  phaseUnit === 'rad'
                    ? 'bg-[#27272A] font-medium text-[#F4F4F5]'
                    : 'text-[#A1A1AA] hover:text-[#F4F4F5]'
                }`}
              >
                Rad
              </button>
              <button
                type="button"
                onClick={() => setPhaseUnit('deg')}
                className={`cursor-pointer rounded px-2.5 py-1 transition-colors ${
                  phaseUnit === 'deg'
                    ? 'bg-[#27272A] font-medium text-[#F4F4F5]'
                    : 'text-[#A1A1AA] hover:text-[#F4F4F5]'
                }`}
              >
                Deg
              </button>
            </div>

            {result && (
              <SaveExperimentButton
                title={`FFT (${windowFn}): ${result.expression ?? 'Custom Signal'}`}
                module="Fourier Transform"
              />
            )}
          </div>
        </div>

        {result?.expression && (
          <div className="flex items-center justify-between rounded-md border border-[#1F1F24] bg-[#141418] px-3.5 py-2.5">
            <code className="tabular-nums-mono text-xs text-[#F4F4F5]">
              {result.expression}
            </code>
            {loading && (
              <span className="tabular-nums-mono text-[11px] text-zinc-500">
                Computing FFT...
              </span>
            )}
          </div>
        )}
      </section>

      {error && <ErrorBanner title="FFT Computation Error" message={error} />}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Left Controls */}
        <div className="space-y-4 xl:col-span-5">
          <section className="space-y-4 rounded-md border border-[#1F1F24] bg-[#0E0E11] p-4">
            <h3 className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
              DFT / FFT Parameters
            </h3>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <NumberInput
                label="Sampling Rate (fs)"
                value={samplingRateHz}
                min={8}
                max={20000}
                step={1}
                unit="Hz"
                onChange={setSamplingRateHz}
              />
              <NumberInput
                label="Capture Duration (T)"
                value={durationS}
                min={0.05}
                max={20}
                step={0.05}
                unit="s"
                tooltip="Longer capture T improves true frequency resolution Δf = 1/T = fs/N."
                onChange={setDurationS}
              />
              <Select
                label="Window Function"
                value={windowFn}
                options={WINDOW_OPTIONS}
                tooltip="Tapering reduces spectral leakage for non-periodic segments at the cost of main-lobe width."
                onChange={setWindowFn}
              />
              <Select
                label="FFT Size (N_fft)"
                value={fftSizeChoice}
                options={FFT_SIZE_OPTIONS}
                tooltip="Values larger than N append zeros (zero-padding) to interpolate spectrum bins without increasing true resolution."
                onChange={setFftSizeChoice}
              />
            </div>

            <div className="flex flex-wrap gap-4 border-t border-zinc-800/80 pt-3 text-xs text-[#F4F4F5]">
              <label className="inline-flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={removeDc}
                  onChange={(e) => setRemoveDc(e.target.checked)}
                  className="accent-[#F59E0B]"
                />
                <span>Remove DC Mean</span>
              </label>
              <label className="inline-flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={showWindowedTime}
                  onChange={(e) => setShowWindowedTime(e.target.checked)}
                  className="accent-[#F59E0B]"
                />
                <span>Overlay Windowed Signal</span>
              </label>
            </div>
          </section>

          <section className="rounded-md border border-[#1F1F24] bg-[#0E0E11] p-4">
            <SignalComponentEditor
              title="Input Signal Components"
              components={components}
              onChange={setComponents}
              maxComponents={6}
            />
          </section>

          {/* Dominant Peaks Table */}
          {result && (
            <section className="rounded-md border border-[#1F1F24] bg-[#0E0E11] p-4">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                  Dominant Frequency Components
                </h3>
                <span className="tabular-nums-mono text-[11px] text-zinc-500">
                  {result.dominant_peaks.length} detected
                </span>
              </div>
              {result.dominant_peaks.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-zinc-800/80 text-[11px] uppercase tracking-wider text-zinc-500">
                        <th className="py-1.5 pr-2 font-medium">Freq (Hz)</th>
                        <th className="py-1.5 pr-2 font-medium">|X(f)|</th>
                        <th className="py-1.5 pr-2 font-medium">Mag (dB)</th>
                        <th className="py-1.5 font-medium">Phase ({phaseUnit})</th>
                      </tr>
                    </thead>
                    <tbody className="tabular-nums-mono divide-y divide-zinc-800/80">
                      {result.dominant_peaks.map((peak) => (
                        <tr key={peak.bin_index}>
                          <td className="py-1.5 pr-2 font-medium text-[#F59E0B]">
                            {peak.frequency_hz.toFixed(2)}
                          </td>
                          <td className="py-1.5 pr-2 text-[#F4F4F5]">
                            {peak.magnitude_linear.toFixed(4)}
                          </td>
                          <td className="py-1.5 pr-2 text-[#A1A1AA]">
                            {peak.magnitude_db.toFixed(1)}
                          </td>
                          <td className="py-1.5 text-[#A1A1AA]">
                            {phaseUnit === 'rad'
                              ? peak.phase_rad.toFixed(3)
                              : `${peak.phase_deg.toFixed(1)}°`}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-xs text-[#A1A1AA]">
                  No dominant peaks detected above noise threshold.
                </p>
              )}
            </section>
          )}
        </div>

        {/* Right Visualizations & Resolution Metrics */}
        <div className="space-y-4 xl:col-span-7">
          {result && (
            <>
              <WaveformVisualizer
                title="Sampled Time-Domain Input x[n]"
                continuousSeries={[
                  {
                    name: 'x[n] Input',
                    t: result.time_s,
                    y: result.time_values,
                    color: '#E4E4E7',
                    width: 1.6,
                  },
                  ...(showWindowedTime
                    ? [
                        {
                          name: `w[n]·x[n] (${result.metrics.window})`,
                          t: result.time_s,
                          y: result.windowed_values,
                          color: '#F59E0B',
                          width: 1.8,
                        },
                      ]
                    : []),
                ]}
                height={220}
                showGrid={showGrid}
              />

              <FrequencySpectrum
                frequenciesHz={result.frequencies_hz}
                magnitudeLinear={result.magnitude_linear}
                magnitudeDb={result.magnitude_db}
                phaseRad={result.phase_rad}
                phaseDeg={result.phase_deg}
                dominantPeaks={result.dominant_peaks}
                magnitudeScale={magnitudeScale}
                phaseUnit={phaseUnit}
                showGrid={showGrid}
              />

              {/* Frequency Resolution Readout */}
              <section className="space-y-3 rounded-md border border-[#1F1F24] bg-[#0E0E11] p-4">
                <div className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                  <Info className="h-3.5 w-3.5 text-[#A1A1AA]" />
                  Frequency Resolution &amp; Window Metrics
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                  <div className="rounded-md border border-[#1F1F24] bg-[#141418] p-2.5">
                    <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                      Samples (N)
                    </div>
                    <div className="tabular-nums-mono mt-1 text-sm font-semibold text-[#F4F4F5]">
                      {result.metrics.sample_count}
                    </div>
                  </div>
                  <div className="rounded-md border border-[#1F1F24] bg-[#141418] p-2.5">
                    <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                      FFT Points
                    </div>
                    <div className="tabular-nums-mono mt-1 text-sm font-semibold text-[#F4F4F5]">
                      {result.metrics.fft_size}
                    </div>
                  </div>
                  <div className="rounded-md border border-[#1F1F24] bg-[#141418] p-2.5">
                    <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                      True Δf
                    </div>
                    <div className="tabular-nums-mono mt-1 text-sm font-semibold text-[#F59E0B]">
                      {result.metrics.true_resolution_hz.toFixed(3)} Hz
                    </div>
                  </div>
                  <div className="rounded-md border border-[#1F1F24] bg-[#141418] p-2.5">
                    <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                      Bin Δf
                    </div>
                    <div className="tabular-nums-mono mt-1 text-sm font-semibold text-[#F4F4F5]">
                      {result.metrics.bin_spacing_hz.toFixed(3)} Hz
                    </div>
                  </div>
                  <div className="rounded-md border border-[#1F1F24] bg-[#141418] p-2.5">
                    <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                      Nyquist
                    </div>
                    <div className="tabular-nums-mono mt-1 text-sm font-semibold text-[#F4F4F5]">
                      {result.metrics.nyquist_hz.toFixed(1)} Hz
                    </div>
                  </div>
                  <div className="rounded-md border border-[#1F1F24] bg-[#141418] p-2.5">
                    <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                      ENBW
                    </div>
                    <div className="tabular-nums-mono mt-1 text-sm font-semibold text-[#F4F4F5]">
                      {result.metrics.window_enbw_bins.toFixed(2)} bins
                    </div>
                  </div>
                </div>
                <p className="text-xs leading-relaxed text-[#A1A1AA]">
                  True frequency resolution depends on the observation duration{' '}
                  <code className="tabular-nums-mono text-[#F4F4F5]">
                    Δf = fs / N = 1 / T = {result.metrics.true_resolution_hz.toFixed(3)} Hz
                  </code>
                  . Increasing <code className="text-[#F4F4F5]">N_fft</code> beyond{' '}
                  <code className="text-[#F4F4F5]">N</code> zero-pads the signal to
                  interpolate bin spacing without separating closer sinusoids.
                </p>
              </section>

              {/* CFT vs DFT vs FFT Educational Notes (Flattened) */}
              <section className="space-y-3 rounded-md border border-[#1F1F24] bg-[#0E0E11] p-4">
                <div className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                  <BookOpen className="h-3.5 w-3.5 text-[#A1A1AA]" />
                  CFT vs. DFT vs. FFT — Conceptual Distinction
                </div>
                <div className="grid grid-cols-1 gap-4 border-t border-zinc-800/80 pt-3 md:grid-cols-3 md:divide-x md:divide-zinc-800/80">
                  {result.theory_notes.map((note, idx) => (
                    <div key={note.id} className={idx > 0 ? 'md:pl-4' : ''}>
                      <div className="text-xs font-semibold text-[#F4F4F5]">
                        {note.title}
                      </div>
                      <code className="tabular-nums-mono mt-1 block text-[11px] text-[#F59E0B]">
                        {note.equation}
                      </code>
                      <p className="mt-1.5 text-[11px] leading-relaxed text-[#A1A1AA]">
                        {note.description}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
