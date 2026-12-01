import { useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  RotateCcw,
} from 'lucide-react';
import { DiscreteSignalVisualizer } from '../../components/charts/DiscreteSignalVisualizer';
import { ErrorBanner } from '../../components/common/ErrorBanner';
import { Button } from '../../components/controls/Button';
import { NumberInput } from '../../components/controls/NumberInput';
import { SaveExperimentButton } from '../../components/controls/SaveExperimentButton';
import { ApiClientError, computeConvolution } from '../../services/api';
import type { ConvolutionResponse } from '../../types/api';
import { parseNumberSequence } from '../../utils/format';

interface ConvPreset {
  id: string;
  label: string;
  xText: string;
  xStart: number;
  hText: string;
  hStart: number;
}

const PRESETS: ConvPreset[] = [
  {
    id: 'box-box',
    label: 'Box * Box → Triangle',
    xText: '1, 1, 1, 1',
    xStart: 0,
    hText: '1, 1, 1, 1',
    hStart: 0,
  },
  {
    id: 'exp-pulse',
    label: 'Exponential * Pulse',
    xText: '1, 1, 1',
    xStart: 0,
    hText: '1, 0.7, 0.49, 0.34, 0.24',
    hStart: 0,
  },
  {
    id: 'impulse-shift',
    label: 'Shifted Impulse',
    xText: '1, 2, 3, 2',
    xStart: -1,
    hText: '0, 0, 1',
    hStart: 0,
  },
  {
    id: 'ramp-ma',
    label: 'Ramp * Moving Avg',
    xText: '1, 2, 3, 4, 3, 2, 1',
    xStart: 0,
    hText: '0.333, 0.333, 0.333',
    hStart: 0,
  },
];

interface ConvolutionWorkspaceProps {
  showGrid?: boolean;
}

export function ConvolutionWorkspace({ showGrid = true }: ConvolutionWorkspaceProps) {
  const [xText, setXText] = useState(PRESETS[0].xText);
  const [xStart, setXStart] = useState(PRESETS[0].xStart);
  const [hText, setHText] = useState(PRESETS[0].hText);
  const [hStart, setHStart] = useState(PRESETS[0].hStart);

  const [result, setResult] = useState<ConvolutionResponse | null>(null);
  const [stepIdx, setStepIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const xVals = parseNumberSequence(xText);
    const hVals = parseNumberSequence(hText);
    if (!xVals || !hVals) {
      setError('Enter valid comma-separated finite numbers for both x[n] and h[n].');
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setError(null);
      try {
        const data = await computeConvolution(
          {
            x_values: xVals,
            x_start: xStart,
            h_values: hVals,
            h_start: hStart,
          },
          controller.signal,
        );
        setResult(data);
        setStepIdx((prev) => Math.min(prev, Math.max(0, data.steps.length - 1)));
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setError(
          err instanceof ApiClientError
            ? err.message
            : 'Failed to compute discrete convolution.',
        );
      }
    }, 100);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [xText, xStart, hText, hStart]);

  useEffect(() => {
    if (!playing || !result) return undefined;
    const id = window.setInterval(() => {
      setStepIdx((prev) => {
        if (prev >= result.steps.length - 1) {
          setPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, 650);
    return () => window.clearInterval(id);
  }, [playing, result]);

  const applyPreset = (preset: ConvPreset) => {
    setPlaying(false);
    setXText(preset.xText);
    setXStart(preset.xStart);
    setHText(preset.hText);
    setHStart(preset.hStart);
    setStepIdx(0);
  };

  const currentStep = result?.steps[stepIdx] ?? null;

  return (
    <div className="space-y-5">
      {/* Presets & Sequence Inputs */}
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
              title={`Convolution (${xText}) * (${hText})`}
              module="Convolution Explorer"
            />
          )}
        </div>

        <div className="grid grid-cols-1 gap-5 border-t border-zinc-800/80 pt-4 lg:grid-cols-2">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label
                htmlFor="conv-x-input"
                className="mb-1.5 block text-xs font-medium text-[#A1A1AA]"
              >
                Input Sequence x[n]
              </label>
              <input
                id="conv-x-input"
                type="text"
                value={xText}
                onChange={(e) => {
                  setPlaying(false);
                  setXText(e.target.value);
                }}
                className="tabular-nums-mono h-9 w-full rounded-md border border-[#1F1F24] bg-[#141418] px-3 text-sm text-[#F4F4F5] transition-colors hover:border-[#2E2E36] focus:border-[#F59E0B]/70 focus:outline-none"
              />
            </div>
            <NumberInput
              label="x Start Index"
              value={xStart}
              min={-32}
              max={32}
              step={1}
              onChange={(val) => {
                setPlaying(false);
                setXStart(val);
              }}
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label
                htmlFor="conv-h-input"
                className="mb-1.5 block text-xs font-medium text-[#A1A1AA]"
              >
                Impulse Response h[n]
              </label>
              <input
                id="conv-h-input"
                type="text"
                value={hText}
                onChange={(e) => {
                  setPlaying(false);
                  setHText(e.target.value);
                }}
                className="tabular-nums-mono h-9 w-full rounded-md border border-[#1F1F24] bg-[#141418] px-3 text-sm text-[#F4F4F5] transition-colors hover:border-[#2E2E36] focus:border-[#F59E0B]/70 focus:outline-none"
              />
            </div>
            <NumberInput
              label="h Start Index"
              value={hStart}
              min={-32}
              max={32}
              step={1}
              onChange={(val) => {
                setPlaying(false);
                setHStart(val);
              }}
            />
          </div>
        </div>
      </section>

      {error && <ErrorBanner title="Convolution Input Error" message={error} />}

      {result && currentStep && (
        <>
          {/* Step Controls & Equation Breakdown */}
          <section className="space-y-3 rounded-md border border-[#1F1F24] bg-[#0E0E11] p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={stepIdx <= 0}
                  onClick={() => {
                    setPlaying(false);
                    setStepIdx((i) => Math.max(0, i - 1));
                  }}
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Prev Step
                </Button>

                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    if (!playing && stepIdx >= result.steps.length - 1) {
                      setStepIdx(0);
                    }
                    setPlaying((p) => !p);
                  }}
                >
                  {playing ? (
                    <>
                      <Pause className="h-3.5 w-3.5" />
                      Pause
                    </>
                  ) : (
                    <>
                      <Play className="h-3.5 w-3.5" />
                      Play Steps
                    </>
                  )}
                </Button>

                <Button
                  variant="secondary"
                  size="sm"
                  disabled={stepIdx >= result.steps.length - 1}
                  onClick={() => {
                    setPlaying(false);
                    setStepIdx((i) => Math.min(result.steps.length - 1, i + 1));
                  }}
                >
                  Next Step
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>

                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setPlaying(false);
                    setStepIdx(0);
                  }}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset
                </Button>
              </div>

              <div className="flex items-center gap-3">
                <span className="tabular-nums-mono text-xs text-[#A1A1AA]">
                  Step {stepIdx + 1} / {result.steps.length} · Shift{' '}
                  <strong className="text-[#F59E0B]">n = {currentStep.n}</strong>
                </span>
                <input
                  aria-label="Convolution shift step"
                  type="range"
                  min={0}
                  max={result.steps.length - 1}
                  value={stepIdx}
                  onChange={(e) => {
                    setPlaying(false);
                    setStepIdx(Number(e.target.value));
                  }}
                  className="h-1 w-32 cursor-pointer appearance-none rounded-full bg-[#1F1F24] accent-[#F59E0B]"
                />
              </div>
            </div>

            <div className="rounded-md border border-[#1F1F24] bg-[#141418] px-3.5 py-2.5">
              <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                Pointwise Sum at n = {currentStep.n}: y[n] = Σ x[k]·h[n − k]
              </div>
              <code className="tabular-nums-mono mt-1 block break-words text-sm text-[#F59E0B]">
                {currentStep.equation_breakdown}
              </code>
            </div>
          </section>

          {/* 4-Panel Synchronized Visualization */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <DiscreteSignalVisualizer
              title="1. Reference Impulse Response h[n]"
              indices={result.h_n}
              values={result.h_values}
              name="h[n]"
              color="#71717A"
              xLabel="Index n"
              height={220}
              showGrid={showGrid}
            />

            <DiscreteSignalVisualizer
              title="2. Input Sequence x[k] (Stationary)"
              indices={result.k_axis}
              values={result.x_aligned}
              name="x[k]"
              color="#E4E4E7"
              xLabel="Dummy index k"
              height={220}
              showGrid={showGrid}
            />

            <DiscreteSignalVisualizer
              title={`3. Flipped & Shifted h[${currentStep.n} − k]`}
              indices={result.k_axis}
              values={currentStep.h_flipped_shifted}
              name={`h[${currentStep.n} - k]`}
              color="#A1A1AA"
              xLabel="Dummy index k"
              height={220}
              showGrid={showGrid}
            />

            <DiscreteSignalVisualizer
              title={`4. Product Term x[k] · h[${currentStep.n} − k]`}
              indices={result.k_axis}
              values={currentStep.product}
              name="x[k]·h[n-k]"
              color="#10B981"
              xLabel="Dummy index k"
              height={220}
              showGrid={showGrid}
            />
          </div>

          <DiscreteSignalVisualizer
            title={`5. Convolution Output y[n] = x[n] * h[n] (Active n = ${currentStep.n} highlighted)`}
            indices={result.y_n}
            values={result.y_values}
            name="y[n]"
            color="#E4E4E7"
            highlightIndex={currentStep.n}
            highlightColor="#F59E0B"
            xLabel="Output index n"
            height={260}
            showGrid={showGrid}
          />
        </>
      )}
    </div>
  );
}
