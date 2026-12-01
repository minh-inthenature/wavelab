import { memo } from 'react';

interface AudioLevelMeterProps {
  label: string;
  rmsDb: number;
  peakDb: number;
  accent?: 'amber' | 'neutral' | 'cyan' | 'violet';
}

function dbToPercent(db: number): number {
  const clamped = Math.max(-60, Math.min(0, db));
  return ((clamped + 60) / 60) * 100;
}

export const AudioLevelMeter = memo(function AudioLevelMeter({
  label,
  rmsDb,
  peakDb,
  accent = 'amber',
}: AudioLevelMeterProps) {
  const rmsPct = dbToPercent(rmsDb);
  const peakPct = dbToPercent(peakDb);
  const isHot = peakDb > -3;

  const isAmber = accent === 'amber' || accent === 'cyan';
  const fillClass = isHot
    ? 'bg-red-500'
    : isAmber
      ? 'bg-[#F59E0B]'
      : 'bg-[#D4D4D8]';

  return (
    <div className="space-y-2.5 rounded-md border border-[#1F1F24] bg-[#0E0E11] p-3.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
          {label}
        </span>
        <span className="tabular-nums-mono text-[11px] text-[#A1A1AA]">
          RMS <strong className="font-semibold text-[#F4F4F5]">{rmsDb.toFixed(1)}</strong> · Peak{' '}
          <strong className={`font-semibold ${isHot ? 'text-red-400' : 'text-[#F4F4F5]'}`}>
            {peakDb.toFixed(1)}
          </strong>{' '}
          dBFS
        </span>
      </div>

      <div className="relative h-2 w-full overflow-hidden rounded-sm border border-[#1F1F24] bg-[#141418]">
        <div
          className={`h-full transition-[width] duration-75 ${fillClass}`}
          style={{ width: `${rmsPct}%` }}
        />
        <div
          aria-hidden="true"
          className="absolute top-0 bottom-0 w-0.5 bg-[#F4F4F5]"
          style={{ left: `calc(${peakPct}% - 1px)` }}
        />
      </div>
    </div>
  );
});
