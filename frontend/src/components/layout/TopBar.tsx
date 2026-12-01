import { RefreshCw } from 'lucide-react';
import type { BackendHealthState } from '../../hooks/useBackendHealth';
import { formatUptime } from '../../utils/format';
import { StatusBadge } from '../common/StatusBadge';
import { Button } from '../controls/Button';

interface TopBarProps {
  title: string;
  subtitle: string;
  healthState: BackendHealthState;
}

export function TopBar({ title, subtitle, healthState }: TopBarProps) {
  const phaseNames: Record<number, string> = {
    1: 'Foundation',
    2: 'Signal Learning Studio',
    3: 'Advanced Math Tools',
    4: 'Audio Acquisition',
    5: 'Real-Time Suppression',
    6: 'Recording & Export',
    7: 'Complete',
  };
  const phaseNum = healthState.health?.phase ?? 2;
  const phaseLabel = `Phase ${phaseNum} · ${phaseNames[phaseNum] ?? 'Active'}`;

  return (
    <header className="flex h-16 shrink-0 items-center justify-between border-b border-[#1F1F24] bg-[#0E0E11]/90 px-6 backdrop-blur-sm">
      <div className="min-w-0">
        <h1 className="truncate text-base font-semibold tracking-[-0.02em] text-[#F4F4F5]">
          {title}
        </h1>
        <p className="truncate text-xs text-[#A1A1AA]">{subtitle}</p>
      </div>

      <div className="flex items-center gap-3">
        <span className="tabular-nums-mono hidden shrink-0 whitespace-nowrap rounded-md border border-[#1F1F24] bg-[#141418] px-2.5 py-1 text-[11px] text-[#A1A1AA] md:inline-flex">
          {phaseLabel}
        </span>

        {healthState.health && (
          <span className="tabular-nums-mono hidden text-xs text-zinc-500 lg:inline">
            Uptime {formatUptime(healthState.health.uptime_seconds)}
          </span>
        )}

        <StatusBadge
          variant={
            healthState.status === 'online'
              ? 'online'
              : healthState.status === 'offline'
                ? 'offline'
                : 'checking'
          }
          label={
            healthState.status === 'online'
              ? 'FastAPI Connected'
              : healthState.status === 'offline'
                ? 'Backend Disconnected'
                : 'Connecting...'
          }
        />

        <Button
          variant="secondary"
          size="sm"
          onClick={() => void healthState.refresh()}
          aria-label="Ping backend"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Ping</span>
        </Button>
      </div>
    </header>
  );
}
