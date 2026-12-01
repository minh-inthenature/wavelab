import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import type { Data } from 'plotly.js';
import { PlotlyChart } from '../../components/charts/PlotlyChart';
import { WaveformVisualizer } from '../../components/charts/WaveformVisualizer';
import { ErrorBanner } from '../../components/common/ErrorBanner';
import { StatusBadge } from '../../components/common/StatusBadge';
import { NumberInput } from '../../components/controls/NumberInput';
import { SaveExperimentButton } from '../../components/controls/SaveExperimentButton';
import { Select } from '../../components/controls/Select';
import { SliderControl } from '../../components/controls/SliderControl';
import { ApiClientError, analyzeSampling } from '../../services/api';
import type { SamplingResponse } from '../../types/api';

interface SamplingPreset {
  id: string;
  label: string;
  f0: number;
  fs: number;
  duration: number;
}

const PRESETS: SamplingPreset[] = [
  { id: 'oversampled', label: 'Oversampled (5 Hz @ 50 Hz)', f0: 5, fs: 50, duration: 0.6 },
  { id: 'nyquist', label: 'Near Nyquist (25 Hz @ 55 Hz)', f0: 25, fs: 55, duration: 0.4 },
  { id: 'aliased-45', label: 'Aliased (45 Hz @ 60 Hz)', f0: 45, fs: 60, duration: 0.3 },
  { id: 'severe', label: 'Severe Folding (55 Hz @ 60 Hz)', f0: 55, fs: 60, duration: 0.4 },
];

interface SamplingAliasingWorkspaceProps {
  showGrid?: boolean;
}

export function SamplingAliasingWorkspace({
  showGrid = true,
}: SamplingAliasingWorkspaceProps) {
  const [f0, setF0] = useState(45);
  const [fs, setFs] = useState(60);
  const [amplitude, setAmplitude] = useState(1.0);
  const [durationS, setDurationS] = useState(0.3);
  const [reconstruction, setReconstruction] = useState<'sinc' | 'zoh'>('sinc');
  const [showReconstructed, setShowReconstructed] = useState(false);

  const [result, setResult] = useState<SamplingResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setError(null);
      try {
        const data = await analyzeSampling(
          {
            signal_frequency_hz: f0,
            amplitude,
            phase_rad: 0,
            sampling_rate_hz: fs,
            duration_s: durationS,
            reconstruction,
          },
          controller.signal,
        );
        setResult(data);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setError(
          err instanceof ApiClientError
            ? err.message
            : 'Failed to analyze sampling parameters.',
        );
      }
    }, 100);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [f0, fs, amplitude, durationS, reconstruction]);

  const applyPreset = (p: SamplingPreset) => {
    setF0(p.f0);
    setFs(p.fs);
    setDurationS(p.duration);
  };

  const spectrumData = useMemo<Data[]>(() => {
    if (!result) return [];
    return [
      {
        type: 'scatter',
        mode: 'lines+markers',
        name: 'Sampled DFT |X(f)|',
        x: result.spectrum_freqs_hz,
        y: result.spectrum_magnitude,
        fill: 'tozeroy',
        fillcolor: 'rgba(245, 158, 11, 0.10)',
        line: { color: '#F59E0B', width: 2 },
        marker: { color: '#F4F4F5', size: 5 },
      },
    ];
  }, [result]);

  return (
    <div className="space-y-5">
      {/* Presets & Controls */}
      <section className="space-y-4 rounded-md border border-[#1F1F24] bg-[#0E0E11] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-xs font-medium text-[#A1A1AA]">Presets:</span>
            {PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => applyPreset(p)}
                className="cursor-pointer rounded-md border border-[#1F1F24] bg-[#141418] px-2.5 py-1 text-xs text-[#A1A1AA] transition-colors hover:border-[#2E2E36] hover:text-[#F4F4F5]"
              >
                {p.label}
              </button>
            ))}
          </div>

          {result && (
            <SaveExperimentButton
              title={`Sampling ${f0} Hz @ ${fs} Hz (${result.is_aliased ? 'Aliased' : 'Valid'})`}
              module="Sampling & Aliasing"
            />
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <SliderControl
            label="Signal Frequency (f₀)"
            value={f0}
            min={1}
            max={120}
            step={0.5}
            unit="Hz"
            onChange={setF0}
          />
          <SliderControl
            label="Sampling Rate (fs)"
            value={fs}
            min={4}
            max={200}
            step={1}
            unit="Hz"
            tooltip="Nyquist theorem requires fs >= 2·f₀ to prevent frequency folding."
            onChange={setFs}
          />
          <NumberInput
            label="Duration (T)"
            value={durationS}
            min={0.05}
            max={5}
            step={0.05}
            unit="s"
            onChange={setDurationS}
          />
          <Select
            label="Reconstruction"
            value={reconstruction}
            options={[
              { value: 'sinc', label: 'Whittaker-Shannon Sinc' },
              { value: 'zoh', label: 'Zero-Order Hold (ZOH)' },
            ]}
            onChange={setReconstruction}
          />
        </div>

        <div className="flex flex-wrap items-center gap-4 border-t border-zinc-800/80 pt-3 text-xs text-[#F4F4F5]">
          <NumberInput
            label="Amplitude"
            value={amplitude}
            min={0.1}
            max={10}
            step={0.1}
            onChange={setAmplitude}
          />
          <label className="inline-flex cursor-pointer items-center gap-1.5 pt-4">
            <input
              type="checkbox"
              checked={showReconstructed}
              onChange={(e) => setShowReconstructed(e.target.checked)}
              className="accent-[#F59E0B]"
            />
            <span>Overlay {reconstruction.toUpperCase()} Reconstruction</span>
          </label>
        </div>
      </section>

      {error && <ErrorBanner title="Sampling Parameter Error" message={error} />}

      {result && (
        <>
          {/* Nyquist Diagnostic Banner */}
          <div
            role="status"
            className={`flex flex-wrap items-center justify-between gap-3 rounded-md border px-4 py-3 text-xs ${
              result.is_aliased
                ? 'border-amber-500/20 bg-amber-500/5 text-amber-200/80'
                : 'border-emerald-500/20 bg-emerald-500/5 text-emerald-200/80'
            }`}
          >
            <div className="flex items-start gap-2.5">
              {result.is_aliased ? (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#F59E0B]" />
              ) : (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981]" />
              )}
              <span>{result.explanation}</span>
            </div>
            <StatusBadge
              variant={result.is_aliased ? 'warning' : 'online'}
              label={result.is_aliased ? 'Aliased' : 'Nyquist Satisfied'}
            />
          </div>

          <div className="grid grid-cols-2 gap-3 rounded-md border border-[#1F1F24] bg-[#0E0E11] p-4 sm:grid-cols-3 lg:grid-cols-5">
            <div className="rounded-md border border-[#1F1F24] bg-[#141418] p-3">
              <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                Nyquist Limit (fs/2)
              </div>
              <div className="tabular-nums-mono mt-1 text-base font-semibold text-[#F4F4F5]">
                {result.nyquist_frequency_hz.toFixed(1)} Hz
              </div>
            </div>
            <div className="rounded-md border border-[#1F1F24] bg-[#141418] p-3">
              <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                Min Nyquist Rate
              </div>
              <div className="tabular-nums-mono mt-1 text-base font-semibold text-[#F4F4F5]">
                {result.nyquist_rate_hz.toFixed(1)} Hz
              </div>
            </div>
            <div className="rounded-md border border-[#1F1F24] bg-[#141418] p-3">
              <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                Apparent Freq
              </div>
              <div className="tabular-nums-mono mt-1 text-base font-semibold text-[#F59E0B]">
                {result.apparent_frequency_hz.toFixed(2)} Hz
              </div>
            </div>
            <div className="rounded-md border border-[#1F1F24] bg-[#141418] p-3">
              <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                Phase Inversion
              </div>
              <div className="tabular-nums-mono mt-1 text-base font-semibold text-[#F4F4F5]">
                {result.phase_inverted ? 'Yes (180°)' : 'No'}
              </div>
            </div>
            <div className="rounded-md border border-[#1F1F24] bg-[#141418] p-3">
              <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                Recon. RMSE
              </div>
              <div className="tabular-nums-mono mt-1 text-base font-semibold text-[#F4F4F5]">
                {result.reconstruction_rmse.toFixed(4)}
              </div>
            </div>
          </div>

          <WaveformVisualizer
            title="Continuous Signal vs. Discrete Samples & Folded Alias"
            continuousSeries={[
              {
                name: `True Input (${result.signal_frequency_hz} Hz)`,
                t: result.continuous_time_s,
                y: result.original_continuous,
                color: '#E4E4E7',
                width: 2.1,
              },
              ...(result.is_aliased
                ? [
                    {
                      name: `Aliased Sinusoid (${result.apparent_frequency_hz.toFixed(2)} Hz${result.phase_inverted ? ' inv' : ''})`,
                      t: result.continuous_time_s,
                      y: result.aliased_continuous,
                      color: '#FB7185',
                      dash: 'dash' as const,
                      width: 2,
                    },
                  ]
                : []),
              ...(showReconstructed
                ? [
                    {
                      name: `${result.reconstruction_method.toUpperCase()} Reconstructed`,
                      t: result.continuous_time_s,
                      y: result.reconstructed_continuous,
                      color: '#10B981',
                      dash: 'dot' as const,
                      width: 2,
                    },
                  ]
                : []),
            ]}
            discreteSeries={[
              {
                name: `Sampled x[n] (${result.sampling_rate_hz} Hz)`,
                t: result.discrete_time_s,
                y: result.discrete_values,
                color: '#F59E0B',
                showStems: true,
              },
            ]}
            height={360}
            showGrid={showGrid}
          />

          <PlotlyChart
            data={spectrumData}
            layout={{
              title: {
                text: 'Discrete Spectrum in [0, fs/2] (Shows Folded Peak)',
                font: { family: 'Geist, system-ui, sans-serif', size: 13, color: '#F4F4F5' },
                x: 0.01,
                xanchor: 'left',
              },
              xaxis: {
                title: { text: 'Frequency (Hz)' },
                showgrid: showGrid,
              },
              yaxis: {
                title: { text: 'Magnitude' },
                showgrid: showGrid,
                rangemode: 'tozero',
              },
            }}
            height={250}
          />
        </>
      )}
    </div>
  );
}
