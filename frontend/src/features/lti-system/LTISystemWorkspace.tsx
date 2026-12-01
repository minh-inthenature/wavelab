import { useEffect, useState } from 'react';
import { Layers } from 'lucide-react';
import { DiscreteSignalVisualizer } from '../../components/charts/DiscreteSignalVisualizer';
import { SystemResponsePlot } from '../../components/charts/SystemResponsePlot';
import { ErrorBanner } from '../../components/common/ErrorBanner';
import { StatusBadge } from '../../components/common/StatusBadge';
import { SaveExperimentButton } from '../../components/controls/SaveExperimentButton';
import { Select, type SelectOption } from '../../components/controls/Select';
import { SliderControl } from '../../components/controls/SliderControl';
import { ApiClientError, analyzeLTISystem } from '../../services/api';
import type {
  LTIInputPreset,
  LTISystemPreset,
  LTISystemResponse,
} from '../../types/api';
import { parseNumberSequence } from '../../utils/format';

const SYSTEM_OPTIONS: SelectOption<LTISystemPreset>[] = [
  { value: 'moving_average', label: 'Moving Average Filter (FIR)' },
  { value: 'first_order_lowpass', label: 'First-Order Low-Pass (IIR)' },
  { value: 'first_difference', label: 'First Difference High-Pass (FIR)' },
  { value: 'echo', label: 'Single-Tap Echo System' },
  { value: 'custom', label: 'Custom Impulse Response h[n]' },
];

const INPUT_OPTIONS: SelectOption<LTIInputPreset>[] = [
  { value: 'noisy_sine', label: 'Noisy Low-Freq Sine (0.04 + 0.38 cyc/samp)' },
  { value: 'unit_step', label: 'Unit Step u[n]' },
  { value: 'unit_impulse', label: 'Unit Impulse δ[n]' },
  { value: 'square_pulse', label: 'Rectangular Pulse' },
  { value: 'custom', label: 'Custom Input x[n]' },
];

interface LTISystemWorkspaceProps {
  showGrid?: boolean;
}

export function LTISystemWorkspace({ showGrid = true }: LTISystemWorkspaceProps) {
  const [systemPreset, setSystemPreset] = useState<LTISystemPreset>('first_order_lowpass');
  const [inputPreset, setInputPreset] = useState<LTIInputPreset>('noisy_sine');
  const [maOrder, setMaOrder] = useState(5);
  const [lowpassAlpha, setLowpassAlpha] = useState(0.8);
  const [echoGain, setEchoGain] = useState(0.6);
  const [echoDelay, setEchoDelay] = useState(6);
  const [customHText, setCustomHText] = useState('0.25, 0.5, 0.25');
  const [customXText, setCustomXText] = useState('1, 0, -1, 0, 1, 0, -1, 0');
  const [magScale, setMagScale] = useState<'linear' | 'db'>('linear');

  const [result, setResult] = useState<LTISystemResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let customH: number[] | null = null;
    let customX: number[] | null = null;
    if (systemPreset === 'custom') {
      customH = parseNumberSequence(customHText);
      if (!customH) {
        setError('Enter valid comma-separated numbers for custom h[n].');
        return;
      }
    }
    if (inputPreset === 'custom') {
      customX = parseNumberSequence(customXText);
      if (!customX) {
        setError('Enter valid comma-separated numbers for custom x[n].');
        return;
      }
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setError(null);
      try {
        const data = await analyzeLTISystem(
          {
            system_preset: systemPreset,
            input_preset: inputPreset,
            ma_order: maOrder,
            lowpass_alpha: lowpassAlpha,
            echo_gain: echoGain,
            echo_delay: echoDelay,
            impulse_length: 32,
            input_length: 64,
            custom_h: customH,
            custom_x: customX,
          },
          controller.signal,
        );
        setResult(data);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setError(
          err instanceof ApiClientError ? err.message : 'Failed to analyze LTI system.',
        );
      }
    }, 120);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [
    systemPreset,
    inputPreset,
    maOrder,
    lowpassAlpha,
    echoGain,
    echoDelay,
    customHText,
    customXText,
  ]);

  return (
    <div className="space-y-5">
      {/* Controls & System Equation */}
      <section className="space-y-4 rounded-md border border-[#1F1F24] bg-[#0E0E11] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-[#A1A1AA]" />
            <span className="text-xs font-medium text-[#A1A1AA]">
              Fundamental LTI Relationship:{' '}
              <code className="tabular-nums-mono text-[#F4F4F5]">y[n] = x[n] * h[n]</code>
            </span>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-md border border-[#1F1F24] bg-[#141418] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setMagScale('linear')}
                className={`cursor-pointer rounded px-2.5 py-1 transition-colors ${
                  magScale === 'linear'
                    ? 'bg-[#27272A] font-medium text-[#F4F4F5]'
                    : 'text-[#A1A1AA] hover:text-[#F4F4F5]'
                }`}
              >
                |H| Linear
              </button>
              <button
                type="button"
                onClick={() => setMagScale('db')}
                className={`cursor-pointer rounded px-2.5 py-1 transition-colors ${
                  magScale === 'db'
                    ? 'bg-[#27272A] font-medium text-[#F4F4F5]'
                    : 'text-[#A1A1AA] hover:text-[#F4F4F5]'
                }`}
              >
                |H| dB
              </button>
            </div>

            {result && (
              <SaveExperimentButton
                title={`LTI: ${result.system_name} on ${inputPreset}`}
                module="LTI System Explorer"
              />
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
          <Select
            label="LTI System Preset"
            value={systemPreset}
            options={SYSTEM_OPTIONS}
            onChange={setSystemPreset}
          />

          <Select
            label="Input Signal x[n]"
            value={inputPreset}
            options={INPUT_OPTIONS}
            onChange={setInputPreset}
          />

          {systemPreset === 'moving_average' && (
            <SliderControl
              label="Window Length (M)"
              value={maOrder}
              min={2}
              max={24}
              step={1}
              unit="taps"
              onChange={(v) => setMaOrder(Math.round(v))}
            />
          )}

          {systemPreset === 'first_order_lowpass' && (
            <SliderControl
              label="Feedback Pole (α)"
              value={lowpassAlpha}
              min={-0.9}
              max={0.95}
              step={0.05}
              tooltip="Closer to +1 yields narrower low-pass bandwidth and longer impulse decay."
              onChange={setLowpassAlpha}
            />
          )}

          {systemPreset === 'echo' && (
            <>
              <SliderControl
                label="Echo Gain (g)"
                value={echoGain}
                min={-1.5}
                max={1.5}
                step={0.05}
                onChange={setEchoGain}
              />
              <SliderControl
                label="Echo Delay (D)"
                value={echoDelay}
                min={1}
                max={24}
                step={1}
                unit="samples"
                onChange={(v) => setEchoDelay(Math.round(v))}
              />
            </>
          )}

          {systemPreset === 'custom' && (
            <div className="lg:col-span-2">
              <label
                htmlFor="lti-custom-h"
                className="mb-1.5 block text-xs font-medium text-[#A1A1AA]"
              >
                Custom Impulse Response h[n]
              </label>
              <input
                id="lti-custom-h"
                type="text"
                value={customHText}
                onChange={(e) => setCustomHText(e.target.value)}
                className="tabular-nums-mono h-9 w-full rounded-md border border-[#1F1F24] bg-[#141418] px-3 text-sm text-[#F4F4F5] transition-colors hover:border-[#2E2E36] focus:border-[#F59E0B]/70 focus:outline-none"
              />
            </div>
          )}

          {inputPreset === 'custom' && (
            <div className="lg:col-span-2">
              <label
                htmlFor="lti-custom-x"
                className="mb-1.5 block text-xs font-medium text-[#A1A1AA]"
              >
                Custom Input x[n]
              </label>
              <input
                id="lti-custom-x"
                type="text"
                value={customXText}
                onChange={(e) => setCustomXText(e.target.value)}
                className="tabular-nums-mono h-9 w-full rounded-md border border-[#1F1F24] bg-[#141418] px-3 text-sm text-[#F4F4F5] transition-colors hover:border-[#2E2E36] focus:border-[#F59E0B]/70 focus:outline-none"
              />
            </div>
          )}
        </div>

        {result && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-800/80 pt-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold tracking-[-0.02em] text-[#F4F4F5]">
                  {result.system_name}
                </span>
                <code className="tabular-nums-mono text-xs text-[#F59E0B]">
                  {result.difference_equation}
                </code>
              </div>
              <p className="text-xs text-[#A1A1AA]">{result.description}</p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge
                variant={result.is_causal ? 'ready' : 'planned'}
                label={result.is_causal ? 'Causal' : 'Non-Causal'}
              />
              <StatusBadge
                variant={result.is_bibo_stable ? 'online' : 'error'}
                label={result.is_bibo_stable ? 'BIBO Stable' : 'Unstable'}
              />
              <span className="tabular-nums-mono rounded-md border border-[#27272A] bg-[#141418] px-2.5 py-0.5 text-[11px] text-[#F4F4F5]">
                DC Gain: {result.dc_gain.toFixed(2)}
              </span>
            </div>
          </div>
        )}
      </section>

      {error && <ErrorBanner title="LTI System Error" message={error} />}

      {result && (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          <div className="space-y-4 xl:col-span-6">
            <DiscreteSignalVisualizer
              title="Input Signal x[n]"
              indices={result.x_n}
              values={result.x_values}
              name="x[n]"
              color="#71717A"
              height={210}
              showGrid={showGrid}
            />
            <DiscreteSignalVisualizer
              title="Impulse Response h[n] = T{δ[n]}"
              indices={result.h_n}
              values={result.h_values}
              name="h[n]"
              color="#E4E4E7"
              height={210}
              showGrid={showGrid}
            />
            <DiscreteSignalVisualizer
              title="System Output y[n] = x[n] * h[n]"
              indices={result.y_n}
              values={result.y_values}
              name="y[n]"
              color="#F59E0B"
              height={220}
              showGrid={showGrid}
            />
          </div>

          <div className="space-y-4 xl:col-span-6">
            <SystemResponsePlot
              freqNormalized={result.freq_normalized}
              magLinear={result.mag_linear}
              magDb={result.mag_db}
              phaseRad={result.phase_rad}
              magnitudeScale={magScale}
              showGrid={showGrid}
            />

            <DiscreteSignalVisualizer
              title="Cumulative Step Response s[n] = Σ h[k]"
              indices={result.step_n}
              values={result.step_values}
              name="s[n]"
              color="#10B981"
              height={200}
              showGrid={showGrid}
            />
          </div>
        </div>
      )}
    </div>
  );
}
