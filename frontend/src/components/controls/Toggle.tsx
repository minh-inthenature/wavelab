import { useId } from 'react';
import { Tooltip } from '../common/Tooltip';

interface ToggleProps {
  label: string;
  description?: string;
  tooltip?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}

export function Toggle({
  label,
  description,
  tooltip,
  checked,
  onChange,
  disabled = false,
}: ToggleProps) {
  const labelId = useId();

  return (
    <div className="flex items-start justify-between gap-4 py-2.5">
      <div className="space-y-0.5">
        <div className="flex items-center gap-1.5">
          <span id={labelId} className="text-sm font-medium text-[#F4F4F5]">
            {label}
          </span>
          {tooltip && <Tooltip text={tooltip} label={`${label} info`} />}
        </div>
        {description && (
          <p className="text-xs leading-relaxed text-[#A1A1AA]">{description}</p>
        )}
      </div>

      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={labelId}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative mt-0.5 inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
          checked
            ? 'border-[#F59E0B] bg-[#F59E0B]'
            : 'border-[#2E2E36] bg-[#141418]'
        }`}
      >
        <span
          className={`inline-block h-3.5 w-3.5 rounded-full transition-transform ${
            checked
              ? 'translate-x-4 bg-[#09090B]'
              : 'translate-x-0.5 bg-[#71717A]'
          }`}
        />
      </button>
    </div>
  );
}
