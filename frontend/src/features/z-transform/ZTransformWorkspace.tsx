import { useCallback, useEffect, useState } from 'react';
import { Play, Sigma } from 'lucide-react';
import { DiscreteSignalVisualizer } from '../../components/charts/DiscreteSignalVisualizer';
import { PoleZeroPlot } from '../../components/charts/PoleZeroPlot';
import { ErrorBanner } from '../../components/common/ErrorBanner';
import { StatusBadge } from '../../components/common/StatusBadge';
import { Button } from '../../components/controls/Button';
import { NumberInput } from '../../components/controls/NumberInput';
import { SaveExperimentButton } from '../../components/controls/SaveExperimentButton';
import { Select, type SelectOption } from '../../components/controls/Select';
import { ApiClientError, computeZTransform } from '../../services/api';
import type { ZSequenceType, ZTransformResponse } from '../../types/api';
import { parseNumberSequence } from '../../utils/format';

const SEQUENCE_OPTIONS: SelectOption<ZSequenceType>[] = [
  { value: 'exponential', label: 'Exponential — A·aⁿ·u[n] or A·n·aⁿ·u[n]' },
  { value: 'unit_impulse', label: 'Unit Impulse — A·δ[n − n₀]' },
  { value: 'unit_step', label: 'Unit Step — A·u[n − n₀]' },
  { value: 'finite_sequence', label: 'Finite-Length Sequence' },
];

const INVERSE_PRESETS = [
  'z/(z - 0.5)',
  'z/((z - 0.5)*(z - 0.25))',
  'z/(z - 0.5)^2',
  'z^2/(z^2 - z + 0.5)',
  '1 + 2*z^(-1) - 3*z^(-2)',
];

interface ZTransformWorkspaceProps {
  showGrid?: boolean;
}

export function ZTransformWorkspace({ showGrid = true }: ZTransformWorkspaceProps) {
  const [mode, setMode] = useState<'forward' | 'inverse'>('forward');
  const [sequenceType, setSequenceType] = useState<ZSequenceType>('exponential');
  const [amplitude, setAmplitude] = useState(1.0);
  const [baseA, setBaseA] = useState(0.7);
  const [delayN0, setDelayN0] = useState(0);
  const [nPower, setNPower] = useState(0);
  const [finiteText, setFiniteText] = useState('1, 2, -1, 0.5');
  const [nStart, setNStart] = useState(0);
  const [inverseExpr, setInverseExpr] = useState('z/(z - 0.5)');

  const [result, setResult] = useState<ZTransformResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const runForward = useCallback(async () => {
    setLoading(true);
    setError(null);
    let parsedFinite: number[] | undefined;
    if (sequenceType === 'finite_sequence') {
      const seq = parseNumberSequence(finiteText);
      if (!seq) {
        setLoading(false);
        setError('Enter comma-separated finite numbers for finite sequence.');
        return;
      }
      parsedFinite = seq;
    }

    try {
      const data = await computeZTransform({
        mode: 'forward',
        sequence_type: sequenceType,
        amplitude,
        base_a: baseA,
        delay_n0: delayN0,
        n_power: nPower,
        finite_values: parsedFinite,
        n_start: nStart,
        preview_length: 20,
      });
      setResult(data);
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Z-transform evaluation failed.',
      );
    } finally {
      setLoading(false);
    }
  }, [sequenceType, amplitude, baseA, delayN0, nPower, finiteText, nStart]);

  const runInverse = useCallback(async (expr: string) => {
    setLoading(true);
    setError(null);
    try {
      const data = await computeZTransform({
        mode: 'inverse',
        expression: expr,
        preview_length: 20,
      });
      setResult(data);
    } catch (err) {
      setResult(null);
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Inverse Z-transform evaluation failed.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (mode === 'forward') {
      const timer = window.setTimeout(() => {
        void runForward();
      }, 120);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [mode, runForward]);

  const handleModeSwitch = (nextMode: 'forward' | 'inverse') => {
    setMode(nextMode);
    if (nextMode === 'inverse') {
      void runInverse(inverseExpr);
    }
  };

  return (
    <div className="space-y-5">
      {/* Mode & Input Controls */}
      <section className="space-y-4 rounded-md border border-[#1F1F24] bg-[#0E0E11] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-md border border-[#1F1F24] bg-[#141418] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => handleModeSwitch('forward')}
              className={`cursor-pointer rounded px-3 py-1.5 font-medium transition-colors ${
                mode === 'forward'
                  ? 'bg-[#27272A] text-[#F4F4F5]'
                  : 'text-[#A1A1AA] hover:text-[#F4F4F5]'
              }`}
            >
              Forward Z&#123;x[n]&#125; → X(z)
            </button>
            <button
              type="button"
              onClick={() => handleModeSwitch('inverse')}
              className={`cursor-pointer rounded px-3 py-1.5 font-medium transition-colors ${
                mode === 'inverse'
                  ? 'bg-[#27272A] text-[#F4F4F5]'
                  : 'text-[#A1A1AA] hover:text-[#F4F4F5]'
              }`}
            >
              Inverse Z⁻¹&#123;X(z)&#125; → x[n]
            </button>
          </div>

          {result && (
            <SaveExperimentButton
              title={`Z-Transform: ${result.input_description}`}
              module="Z-Transform"
            />
          )}
        </div>

        {mode === 'forward' ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="sm:col-span-2">
              <Select
                label="Sequence Family"
                value={sequenceType}
                options={SEQUENCE_OPTIONS}
                onChange={setSequenceType}
              />
            </div>

            {sequenceType !== 'finite_sequence' && (
              <NumberInput
                label="Amplitude (A)"
                value={amplitude}
                min={-100}
                max={100}
                step={0.5}
                onChange={setAmplitude}
              />
            )}

            {sequenceType === 'exponential' && (
              <>
                <NumberInput
                  label="Base (a)"
                  value={baseA}
                  min={-5}
                  max={5}
                  step={0.05}
                  tooltip="Controls pole radius |a|. BIBO stability holds when |a| < 1."
                  onChange={setBaseA}
                />
                <Select
                  label="Factor n^p"
                  value={nPower}
                  options={[
                    { value: 0, label: 'p = 0 (aⁿ·u[n])' },
                    { value: 1, label: 'p = 1 (n·aⁿ·u[n])' },
                  ]}
                  onChange={setNPower}
                />
              </>
            )}

            {(sequenceType === 'unit_impulse' || sequenceType === 'unit_step') && (
              <NumberInput
                label="Delay (n₀)"
                value={delayN0}
                min={0}
                max={16}
                step={1}
                onChange={setDelayN0}
              />
            )}

            {sequenceType === 'finite_sequence' && (
              <>
                <div className="sm:col-span-2">
                  <label
                    htmlFor="z-finite-seq"
                    className="mb-1.5 block text-xs font-medium text-[#A1A1AA]"
                  >
                    Sequence Values (comma-separated)
                  </label>
                  <input
                    id="z-finite-seq"
                    type="text"
                    value={finiteText}
                    onChange={(e) => setFiniteText(e.target.value)}
                    className="tabular-nums-mono h-9 w-full rounded-md border border-[#1F1F24] bg-[#141418] px-3 text-sm text-[#F4F4F5] transition-colors hover:border-[#2E2E36] focus:border-[#F59E0B]/70 focus:outline-none"
                  />
                </div>
                <NumberInput
                  label="Start Index (n₀)"
                  value={nStart}
                  min={-16}
                  max={16}
                  step={1}
                  onChange={setNStart}
                />
              </>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runInverse(inverseExpr);
              }}
              className="flex flex-col gap-3 sm:flex-row"
            >
              <div className="flex-1">
                <label
                  htmlFor="z-inverse-input"
                  className="mb-1.5 block text-xs font-medium text-[#A1A1AA]"
                >
                  Proper rational expression X(z) in variable z
                </label>
                <input
                  id="z-inverse-input"
                  type="text"
                  value={inverseExpr}
                  onChange={(e) => setInverseExpr(e.target.value)}
                  className="tabular-nums-mono h-10 w-full rounded-md border border-[#1F1F24] bg-[#141418] px-3 text-sm text-[#F4F4F5] transition-colors hover:border-[#2E2E36] focus:border-[#F59E0B]/70 focus:outline-none"
                />
              </div>
              <div className="flex items-end">
                <Button type="submit" variant="primary" loading={loading} className="h-10">
                  <Play className="h-3.5 w-3.5" />
                  Compute Inverse
                </Button>
              </div>
            </form>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-xs text-[#A1A1AA]">Examples:</span>
              {INVERSE_PRESETS.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => {
                    setInverseExpr(p);
                    void runInverse(p);
                  }}
                  className="tabular-nums-mono cursor-pointer rounded-md border border-[#1F1F24] bg-[#141418] px-2 py-1 text-xs text-[#A1A1AA] transition-colors hover:border-[#2E2E36] hover:text-[#F4F4F5]"
                >
                  {p}
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      {error && <ErrorBanner title="Z-Transform Error" message={error} />}

      {result && (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          {/* Left: Symbolic Transform, ROC, Stability & Sequence */}
          <div className="space-y-4 xl:col-span-6">
            <section className="space-y-4 rounded-md border border-[#1F1F24] bg-[#0E0E11] p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sigma className="h-4 w-4 text-[#A1A1AA]" />
                  <h3 className="text-sm font-semibold tracking-[-0.02em] text-[#F4F4F5]">
                    {mode === 'forward' ? 'Z-Domain Representation' : 'Time-Domain Sequence'}
                  </h3>
                </div>
                {result.is_bibo_stable !== null && (
                  <StatusBadge
                    variant={result.is_bibo_stable ? 'online' : 'error'}
                    label={result.is_bibo_stable ? 'BIBO Stable' : 'Unstable / Margin'}
                  />
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-md border border-[#1F1F24] bg-[#141418] p-3">
                  <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                    Input
                  </div>
                  <code className="tabular-nums-mono mt-1 block break-words text-xs text-[#F4F4F5]">
                    {result.input_description}
                  </code>
                </div>

                <div className="rounded-md border border-[#F59E0B]/30 bg-[#141418] p-3">
                  <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                    {mode === 'forward' ? 'Symbolic X(z)' : 'Closed-Form x[n]'}
                  </div>
                  <code className="tabular-nums-mono mt-1 block break-words text-xs font-semibold text-[#F59E0B]">
                    {result.symbolic_result ?? 'Numerical sequence only (see notes)'}
                  </code>
                </div>
              </div>

              <div className="rounded-md border border-[#1F1F24] bg-[#141418] p-3">
                <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                  Region of Convergence (ROC)
                </div>
                <div className="tabular-nums-mono mt-1 text-xs font-medium text-[#E4E4E7]">
                  {result.roc_description ?? 'Unknown'}
                </div>
              </div>

              <ol className="divide-y divide-zinc-800/80 border-t border-zinc-800/80">
                {result.derivation_steps.map((step, idx) => (
                  <li
                    key={`${idx}-${step}`}
                    className="tabular-nums-mono py-2 text-xs text-[#F4F4F5] last:pb-0"
                  >
                    <span className="text-[#F59E0B]">{idx + 1}.</span> {step}
                  </li>
                ))}
              </ol>

              {result.notes.length > 0 && (
                <div className="space-y-1 border-t border-zinc-800/80 pt-3 text-[11px] text-[#A1A1AA]">
                  {result.notes.map((n) => (
                    <div key={n}>• {n}</div>
                  ))}
                </div>
              )}
            </section>

            <DiscreteSignalVisualizer
              title="Discrete-Time Sequence x[n]"
              indices={result.sequence_n}
              values={result.sequence_values}
              name="x[n]"
              color="#F59E0B"
              height={250}
              showGrid={showGrid}
            />
          </div>

          {/* Right: z-Plane Pole-Zero Plot & Table */}
          <div className="space-y-4 xl:col-span-6">
            <PoleZeroPlot
              plane="z"
              poles={result.poles}
              zeros={result.zeros}
              rocType={result.roc_type}
              rocInnerRadius={result.roc_inner_radius}
              height={370}
              showGrid={showGrid}
            />

            <section className="grid grid-cols-1 gap-5 rounded-md border border-[#1F1F24] bg-[#0E0E11] p-4 sm:grid-cols-2">
              <div>
                <h4 className="mb-2 text-[11px] font-medium uppercase tracking-wider text-[#F59E0B]">
                  Poles ({result.poles.length})
                </h4>
                {result.poles.length === 0 ? (
                  <p className="text-xs text-[#A1A1AA]">No finite poles.</p>
                ) : (
                  <ul className="tabular-nums-mono divide-y divide-zinc-800/80 border-t border-zinc-800/80 text-xs text-[#F4F4F5]">
                    {result.poles.map((p, i) => (
                      <li key={`p-${i}`} className="py-1.5 last:pb-0">
                        {p.re.toFixed(3)} {p.im >= 0 ? '+' : '−'} j{Math.abs(p.im).toFixed(3)}{' '}
                        <span className="text-[#A1A1AA]">
                          (|p|={p.magnitude.toFixed(3)}, m={p.multiplicity})
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div>
                <h4 className="mb-2 text-[11px] font-medium uppercase tracking-wider text-[#10B981]">
                  Zeros ({result.zeros.length})
                </h4>
                {result.zeros.length === 0 ? (
                  <p className="text-xs text-[#A1A1AA]">No finite zeros.</p>
                ) : (
                  <ul className="tabular-nums-mono divide-y divide-zinc-800/80 border-t border-zinc-800/80 text-xs text-[#F4F4F5]">
                    {result.zeros.map((z, i) => (
                      <li key={`z-${i}`} className="py-1.5 last:pb-0">
                        {z.re.toFixed(3)} {z.im >= 0 ? '+' : '−'} j{Math.abs(z.im).toFixed(3)}{' '}
                        <span className="text-[#A1A1AA]">
                          (|z|={z.magnitude.toFixed(3)}, m={z.multiplicity})
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
