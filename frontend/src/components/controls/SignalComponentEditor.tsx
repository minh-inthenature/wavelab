import { Plus, Trash2 } from 'lucide-react';
import type { SignalComponent, SignalType } from '../../types/api';
import { Button } from './Button';
import { NumberInput } from './NumberInput';
import { Select, type SelectOption } from './Select';
import { SliderControl } from './SliderControl';

const SIGNAL_TYPE_OPTIONS: SelectOption<SignalType>[] = [
  { value: 'sine', label: 'Sine wave — A·sin(2πft + φ)' },
  { value: 'cosine', label: 'Cosine wave — A·cos(2πft + φ)' },
  { value: 'square', label: 'Square wave' },
  { value: 'triangle', label: 'Triangle wave' },
  { value: 'sawtooth', label: 'Sawtooth wave' },
  { value: 'unit_impulse', label: 'Unit impulse — A·δ(t − t₀)' },
  { value: 'unit_step', label: 'Unit step — A·u(t − t₀)' },
  { value: 'exponential', label: 'Exponential — A·exp(α(t − t₀))' },
];

const PERIODIC_TYPES = new Set<SignalType>([
  'sine',
  'cosine',
  'square',
  'triangle',
  'sawtooth',
]);

const PHASE_PRESETS = [
  { label: '0', value: 0 },
  { label: 'π/4', value: Number((Math.PI / 4).toFixed(6)) },
  { label: 'π/2', value: Number((Math.PI / 2).toFixed(6)) },
  { label: 'π', value: Number(Math.PI.toFixed(6)) },
];

export function createDefaultComponent(
  overrides: Partial<SignalComponent> = {},
): SignalComponent {
  return {
    id: `comp-${Math.random().toString(36).slice(2, 8)}`,
    type: 'sine',
    amplitude: 1,
    frequency_hz: 5,
    phase_rad: 0,
    time_offset_s: 0,
    decay_rate: -2,
    causal: true,
    enabled: true,
    ...overrides,
  };
}

interface SignalComponentEditorProps {
  title: string;
  components: SignalComponent[];
  onChange: (next: SignalComponent[]) => void;
  maxComponents?: number;
  addLabel?: string;
}

export function SignalComponentEditor({
  title,
  components,
  onChange,
  maxComponents = 8,
  addLabel = 'Add Component',
}: SignalComponentEditorProps) {
  const updateAt = (index: number, patch: Partial<SignalComponent>) => {
    onChange(
      components.map((item, idx) => (idx === index ? { ...item, ...patch } : item)),
    );
  };

  const removeAt = (index: number) => {
    if (components.length <= 1) return;
    onChange(components.filter((_, idx) => idx !== index));
  };

  const addComponent = () => {
    if (components.length >= maxComponents) return;
    const nextFreq = 5 * (components.length + 1);
    onChange([
      ...components,
      createDefaultComponent({
        type: 'sine',
        amplitude: 1,
        frequency_hz: nextFreq,
      }),
    ]);
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
          {title} ({components.length})
        </h3>
        <Button
          variant="secondary"
          size="sm"
          disabled={components.length >= maxComponents}
          onClick={addComponent}
        >
          <Plus className="h-3.5 w-3.5 text-[#F59E0B]" />
          {addLabel}
        </Button>
      </div>

      <div className="divide-y divide-zinc-800/80 border-t border-zinc-800/80">
        {components.map((comp, idx) => {
          const isPeriodic = PERIODIC_TYPES.has(comp.type);
          const isImpulseOrStep =
            comp.type === 'unit_impulse' || comp.type === 'unit_step';
          const isExponential = comp.type === 'exponential';

          return (
            <div
              key={comp.id}
              className={`py-4 last:pb-0 transition-opacity ${
                comp.enabled ? 'opacity-100' : 'opacity-55'
              }`}
            >
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="tabular-nums-mono rounded border border-[#1F1F24] bg-[#141418] px-1.5 py-0.5 text-[11px] text-[#F4F4F5]">
                    #{idx + 1}
                  </span>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-[#A1A1AA]">
                    <input
                      type="checkbox"
                      checked={comp.enabled}
                      onChange={(e) => updateAt(idx, { enabled: e.target.checked })}
                      className="h-3.5 w-3.5 accent-[#F59E0B]"
                    />
                    <span>Enabled</span>
                  </label>
                </div>

                <Button
                  variant="ghost"
                  size="sm"
                  disabled={components.length <= 1}
                  aria-label={`Remove component ${idx + 1}`}
                  onClick={() => removeAt(idx)}
                  className="h-7 px-2 text-xs text-[#71717A] hover:text-red-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Select
                  label="Waveform"
                  value={comp.type}
                  options={SIGNAL_TYPE_OPTIONS}
                  onChange={(val) => updateAt(idx, { type: val })}
                />

                <SliderControl
                  label="Amplitude (A)"
                  value={comp.amplitude}
                  min={-10}
                  max={10}
                  step={0.1}
                  onChange={(val) => updateAt(idx, { amplitude: val })}
                />

                {isPeriodic && (
                  <>
                    <SliderControl
                      label="Frequency (f)"
                      value={comp.frequency_hz}
                      min={0}
                      max={100}
                      step={0.5}
                      unit="Hz"
                      tooltip="Oscillation frequency in Hertz. Sampling theorem requires f <= fs / 2 to avoid aliasing."
                      onChange={(val) => updateAt(idx, { frequency_hz: val })}
                    />

                    <div className="space-y-1.5">
                      <SliderControl
                        label="Phase (φ)"
                        value={comp.phase_rad}
                        min={-3.141593}
                        max={3.141593}
                        step={0.05}
                        unit="rad"
                        onChange={(val) => updateAt(idx, { phase_rad: val })}
                      />
                      <div className="flex items-center gap-1">
                        {PHASE_PRESETS.map((preset) => (
                          <button
                            key={preset.label}
                            type="button"
                            onClick={() => updateAt(idx, { phase_rad: preset.value })}
                            className="tabular-nums-mono cursor-pointer rounded-md border border-[#1F1F24] bg-[#141418] px-1.5 py-0.5 text-[10px] text-[#A1A1AA] transition-colors hover:border-[#2E2E36] hover:text-[#F4F4F5]"
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </>
                )}

                {(isImpulseOrStep || isExponential) && (
                  <NumberInput
                    label="Time Offset (t₀)"
                    value={comp.time_offset_s}
                    min={-10}
                    max={10}
                    step={0.05}
                    unit="s"
                    tooltip="Horizontal time origin t₀ for step, impulse, or exponential shift."
                    onChange={(val) => updateAt(idx, { time_offset_s: val })}
                  />
                )}

                {isExponential && (
                  <div className="space-y-2">
                    <SliderControl
                      label="Decay / Growth (α)"
                      value={comp.decay_rate}
                      min={-15}
                      max={10}
                      step={0.2}
                      unit="s⁻¹"
                      tooltip="Negative α produces exponential decay; positive α produces exponential growth."
                      onChange={(val) => updateAt(idx, { decay_rate: val })}
                    />
                    <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-[#A1A1AA]">
                      <input
                        type="checkbox"
                        checked={comp.causal}
                        onChange={(e) => updateAt(idx, { causal: e.target.checked })}
                        className="h-3.5 w-3.5 accent-[#F59E0B]"
                      />
                      <span>Multiply by u(t − t₀) (Causal)</span>
                    </label>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
