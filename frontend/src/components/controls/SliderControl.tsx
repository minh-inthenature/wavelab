import { useId } from 'react';
import { Tooltip } from '../common/Tooltip';

interface SliderControlProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  tooltip?: string;
  disabled?: boolean;
}

export function SliderControl({
  label,
  value,
  onChange,
  min,
  max,
  step = 0.1,
  unit,
  tooltip,
  disabled = false,
}: SliderControlProps) {
  const rangeId = useId();
  const numId = useId();

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <label htmlFor={rangeId} className="text-xs font-medium text-[#A1A1AA]">
            {label}
          </label>
          {tooltip && <Tooltip text={tooltip} label={`${label} info`} />}
        </div>

        <div className="flex items-center gap-1">
          <input
            id={numId}
            aria-label={`${label} numeric value`}
            type="number"
            value={Number.isFinite(value) ? value : 0}
            min={min}
            max={max}
            step="any"
            disabled={disabled}
            onChange={(e) => {
              const parsed = Number(e.target.value);
              if (Number.isFinite(parsed)) {
                onChange(parsed);
              }
            }}
            className="tabular-nums-mono h-7 w-20 rounded-md border border-[#1F1F24] bg-[#141418] px-2 text-right text-xs text-[#F4F4F5] transition-colors hover:border-[#2E2E36] focus:border-[#F59E0B]/70 focus:outline-none disabled:opacity-45"
          />
          {unit && (
            <span className="tabular-nums-mono text-[11px] text-zinc-500">
              {unit}
            </span>
          )}
        </div>
      </div>

      <input
        id={rangeId}
        type="range"
        min={min}
        max={max}
        step={step}
        value={Math.min(max, Math.max(min, Number.isFinite(value) ? value : min))}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-1 w-full cursor-pointer appearance-none rounded-full bg-[#1F1F24] accent-[#F59E0B] disabled:cursor-not-allowed disabled:opacity-45"
      />
    </div>
  );
}
