import { useId } from 'react';
import { Tooltip } from '../common/Tooltip';

interface NumberInputProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number | 'any';
  unit?: string;
  tooltip?: string;
  disabled?: boolean;
}

export function NumberInput({
  label,
  value,
  onChange,
  min,
  max,
  step = 'any',
  unit,
  tooltip,
  disabled = false,
}: NumberInputProps) {
  const id = useId();
  const outOfRange =
    !Number.isFinite(value) ||
    (min !== undefined && value < min) ||
    (max !== undefined && value > max);

  return (
    <div className="min-w-0 space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <label htmlFor={id} className="truncate text-xs font-medium text-[#A1A1AA]">
            {label}
          </label>
          {tooltip && <Tooltip text={tooltip} label={`${label} info`} />}
        </div>
        {min !== undefined && max !== undefined && (
          <span className="tabular-nums-mono whitespace-nowrap text-[10px] text-[#52525B]">
            [{min} – {max}]
          </span>
        )}
      </div>

      <div className="relative flex items-center">
        <input
          id={id}
          type="number"
          value={Number.isFinite(value) ? value : ''}
          min={min}
          max={max}
          step={step}
          disabled={disabled}
          onChange={(e) => {
            const parsed = Number(e.target.value);
            if (!Number.isNaN(parsed)) {
              onChange(parsed);
            }
          }}
          className={`tabular-nums-mono h-9 w-full rounded-md border bg-[#141418] px-3 text-sm text-[#F4F4F5] transition-colors focus:outline-none disabled:cursor-not-allowed disabled:opacity-45 ${
            unit ? 'pr-12' : ''
          } ${
            outOfRange
              ? 'border-red-500/60 focus:border-red-400'
              : 'border-[#1F1F24] hover:border-[#2E2E36] focus:border-[#F59E0B]/70'
          }`}
        />
        {unit && (
          <span className="tabular-nums-mono pointer-events-none absolute right-3 text-xs text-zinc-500">
            {unit}
          </span>
        )}
      </div>
    </div>
  );
}
