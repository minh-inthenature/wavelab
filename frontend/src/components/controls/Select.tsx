import { useId } from 'react';
import { Tooltip } from '../common/Tooltip';

export interface SelectOption<T extends string | number> {
  value: T;
  label: string;
}

interface SelectProps<T extends string | number> {
  label: string;
  value: T;
  options: SelectOption<T>[];
  onChange: (value: T) => void;
  tooltip?: string;
  disabled?: boolean;
}

export function Select<T extends string | number>({
  label,
  value,
  options,
  onChange,
  tooltip,
  disabled = false,
}: SelectProps<T>) {
  const id = useId();

  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-1.5">
        <label htmlFor={id} className="text-xs font-medium text-[#A1A1AA]">
          {label}
        </label>
        {tooltip && <Tooltip text={tooltip} label={`${label} info`} />}
      </div>
      <select
        id={id}
        value={String(value)}
        disabled={disabled}
        onChange={(e) => {
          const matched = options.find((opt) => String(opt.value) === e.target.value);
          if (matched) onChange(matched.value);
        }}
        className="tabular-nums-mono h-9 w-full rounded-md border border-[#1F1F24] bg-[#141418] px-3 text-[13px] text-[#F4F4F5] transition-colors hover:border-[#2E2E36] focus:border-[#F59E0B]/70 focus:outline-none disabled:cursor-not-allowed disabled:opacity-45"
      >
        {options.map((opt) => (
          <option key={String(opt.value)} value={String(opt.value)}>
            {opt.label}
          </option>
        ))}
      </select>
    </div>
  );
}
