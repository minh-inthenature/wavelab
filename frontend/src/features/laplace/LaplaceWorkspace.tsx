import { useCallback, useEffect, useState } from 'react';
import { Calculator, Play } from 'lucide-react';
import { PoleZeroPlot } from '../../components/charts/PoleZeroPlot';
import { WaveformVisualizer } from '../../components/charts/WaveformVisualizer';
import { ErrorBanner } from '../../components/common/ErrorBanner';
import { StatusBadge } from '../../components/common/StatusBadge';
import { Button } from '../../components/controls/Button';
import { SaveExperimentButton } from '../../components/controls/SaveExperimentButton';
import { ApiClientError, computeLaplace } from '../../services/api';
import type { LaplaceResponse } from '../../types/api';

const FORWARD_PRESETS = [
  '1',
  't',
  'exp(-2*t)',
  'sin(3*t)',
  'cos(5*t)',
  'exp(-t)*sin(2*t)',
  'Heaviside(t - 2)',
];

const INVERSE_PRESETS = [
  '1/s',
  '1/(s + 2)',
  '3/(s^2 + 9)',
  's/(s^2 + 25)',
  '1/((s + 1)*(s + 2))',
  '1/(s + 1)^2',
];

interface LaplaceWorkspaceProps {
  showGrid?: boolean;
}

export function LaplaceWorkspace({ showGrid = true }: LaplaceWorkspaceProps) {
  const [direction, setDirection] = useState<'forward' | 'inverse'>('forward');
  const [expression, setExpression] = useState('exp(-2*t)');
  const [result, setResult] = useState<LaplaceResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const evaluate = useCallback(
    async (exprStr: string, dir: 'forward' | 'inverse') => {
      setLoading(true);
      setError(null);
      try {
        const data = await computeLaplace({
          expression: exprStr,
          direction: dir,
        });
        setResult(data);
      } catch (err) {
        setResult(null);
        setError(
          err instanceof ApiClientError
            ? err.message
            : 'Failed to evaluate symbolic Laplace transform.',
        );
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    void evaluate('exp(-2*t)', 'forward');
  }, [evaluate]);

  const handleDirectionChange = (nextDir: 'forward' | 'inverse') => {
    setDirection(nextDir);
    const defaultExpr = nextDir === 'forward' ? 'exp(-2*t)' : '3/(s^2 + 9)';
    setExpression(defaultExpr);
    void evaluate(defaultExpr, nextDir);
  };

  const handlePresetClick = (preset: string) => {
    setExpression(preset);
    void evaluate(preset, direction);
  };

  const presets = direction === 'forward' ? FORWARD_PRESETS : INVERSE_PRESETS;

  return (
    <div className="space-y-5">
      {/* Input & Direction Bar */}
      <section className="space-y-4 rounded-md border border-[#1F1F24] bg-[#0E0E11] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-md border border-[#1F1F24] bg-[#141418] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => handleDirectionChange('forward')}
              className={`cursor-pointer rounded px-3 py-1.5 font-medium transition-colors ${
                direction === 'forward'
                  ? 'bg-[#27272A] text-[#F4F4F5]'
                  : 'text-[#A1A1AA] hover:text-[#F4F4F5]'
              }`}
            >
              Forward L&#123;f(t)&#125; → F(s)
            </button>
            <button
              type="button"
              onClick={() => handleDirectionChange('inverse')}
              className={`cursor-pointer rounded px-3 py-1.5 font-medium transition-colors ${
                direction === 'inverse'
                  ? 'bg-[#27272A] text-[#F4F4F5]'
                  : 'text-[#A1A1AA] hover:text-[#F4F4F5]'
              }`}
            >
              Inverse L⁻¹&#123;F(s)&#125; → f(t)
            </button>
          </div>

          {result && (
            <SaveExperimentButton
              title={`${direction === 'forward' ? 'L' : 'L⁻¹'}{${result.input_expression}} = ${result.symbolic_result}`}
              module="Laplace Transform"
            />
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void evaluate(expression, direction);
          }}
          className="flex flex-col gap-3 sm:flex-row"
        >
          <div className="flex-1">
            <label
              htmlFor="laplace-expr-input"
              className="mb-1.5 block text-xs font-medium text-[#A1A1AA]"
            >
              {direction === 'forward'
                ? 'Time-domain expression f(t) in variable t'
                : 'Laplace-domain expression F(s) in variable s'}
            </label>
            <input
              id="laplace-expr-input"
              type="text"
              value={expression}
              onChange={(e) => setExpression(e.target.value)}
              placeholder={direction === 'forward' ? 'e.g. exp(-2*t)*sin(3*t)' : 'e.g. 1/((s + 1)*(s + 2))'}
              className="tabular-nums-mono h-10 w-full rounded-md border border-[#1F1F24] bg-[#141418] px-3 text-sm text-[#F4F4F5] transition-colors hover:border-[#2E2E36] focus:border-[#F59E0B]/70 focus:outline-none"
            />
          </div>

          <div className="flex items-end">
            <Button type="submit" variant="primary" loading={loading} className="h-10">
              <Play className="h-3.5 w-3.5" />
              Compute Symbolic
            </Button>
          </div>
        </form>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs text-[#A1A1AA]">Examples:</span>
          {presets.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => handlePresetClick(p)}
              className="tabular-nums-mono cursor-pointer rounded-md border border-[#1F1F24] bg-[#141418] px-2 py-1 text-xs text-[#A1A1AA] transition-colors hover:border-[#2E2E36] hover:text-[#F4F4F5]"
            >
              {p}
            </button>
          ))}
        </div>
      </section>

      {error && (
        <ErrorBanner
          title="Unsupported or Invalid Symbolic Expression"
          message={error}
        />
      )}

      {result && (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          {/* Left: Symbolic Output, ROC & Derivation */}
          <div className="space-y-4 xl:col-span-6">
            <section className="space-y-4 rounded-md border border-[#1F1F24] bg-[#0E0E11] p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Calculator className="h-4 w-4 text-[#A1A1AA]" />
                  <h3 className="text-sm font-semibold tracking-[-0.02em] text-[#F4F4F5]">
                    Symbolic Result
                  </h3>
                </div>
                <StatusBadge variant="ready" label="Symbolic · SymPy" />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-md border border-[#1F1F24] bg-[#141418] p-3">
                  <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                    {direction === 'forward' ? 'Input f(t)' : 'Input F(s)'}
                  </div>
                  <code className="tabular-nums-mono mt-1 block break-words text-sm text-[#F4F4F5]">
                    {result.input_expression}
                  </code>
                </div>

                <div className="rounded-md border border-[#F59E0B]/30 bg-[#141418] p-3">
                  <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                    {direction === 'forward' ? 'Transform F(s)' : 'Inverse f(t)'}
                  </div>
                  <code className="tabular-nums-mono mt-1 block break-words text-sm font-semibold text-[#F59E0B]">
                    {result.symbolic_result}
                  </code>
                </div>
              </div>

              <div className="rounded-md border border-[#1F1F24] bg-[#141418] p-3">
                <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                  Region of Convergence (ROC)
                </div>
                <div className="tabular-nums-mono mt-1 text-xs font-medium text-[#E4E4E7]">
                  {result.roc_description ?? 'Not determined analytically'}
                </div>
              </div>

              <div>
                <div className="mb-2 text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                  Step-by-Step Derivation
                </div>
                <ol className="divide-y divide-zinc-800/80 border-t border-zinc-800/80">
                  {result.derivation_steps.map((step, idx) => (
                    <li
                      key={`${idx}-${step}`}
                      className="flex items-start gap-2.5 py-2 text-xs text-[#F4F4F5] last:pb-0"
                    >
                      <span className="tabular-nums-mono mt-0.5 text-[#F59E0B]">
                        {idx + 1}.
                      </span>
                      <span className="tabular-nums-mono break-words">{step}</span>
                    </li>
                  ))}
                </ol>
              </div>

              {result.notes.length > 0 && (
                <div className="space-y-1 border-t border-zinc-800/80 pt-3 text-[11px] text-[#A1A1AA]">
                  {result.notes.map((n) => (
                    <div key={n}>• {n}</div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Right: s-Plane Pole-Zero & Numerical Time-Domain Preview */}
          <div className="space-y-4 xl:col-span-6">
            {result.is_rational && (
              <PoleZeroPlot
                plane="s"
                poles={result.poles}
                zeros={result.zeros}
                rocAbscissa={result.roc_abscissa}
                height={320}
                showGrid={showGrid}
              />
            )}

            {result.numerical_preview_t && result.numerical_preview_y && (
              <WaveformVisualizer
                title="Numerical Time-Domain Preview f(t) on [0, 5] s"
                continuousSeries={[
                  {
                    name: 'f(t) numeric eval',
                    t: result.numerical_preview_t,
                    y: result.numerical_preview_y,
                    color: '#F59E0B',
                    width: 2.2,
                  },
                ]}
                yLabel="f(t)"
                height={260}
                showGrid={showGrid}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
