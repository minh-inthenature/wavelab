import { NavLink } from 'react-router-dom';
import {
  AudioWaveform,
  LayoutDashboard,
  Mic,
  RefreshCw,
  Settings,
} from 'lucide-react';
import type { BackendHealthState } from '../../hooks/useBackendHealth';
import { StatusBadge } from '../common/StatusBadge';

interface SidebarProps {
  healthState: BackendHealthState;
}

interface NavItem {
  to: string;
  label: string;
  subtitle: string;
  icon: typeof LayoutDashboard;
  end?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  {
    to: '/',
    label: 'Dashboard',
    subtitle: 'Overview & telemetry',
    icon: LayoutDashboard,
    end: true,
  },
  {
    to: '/learning-studio',
    label: 'Signal Learning Studio',
    subtitle: 'Module A · Theory & DSP',
    icon: AudioWaveform,
  },
  {
    to: '/audio-lab',
    label: 'Real-Time Audio Lab',
    subtitle: 'Module B · Live Engine',
    icon: Mic,
  },
  {
    to: '/settings',
    label: 'Settings',
    subtitle: 'Defaults & diagnostics',
    icon: Settings,
  },
];

export function Sidebar({ healthState }: SidebarProps) {
  const badgeVariant =
    healthState.status === 'online'
      ? 'online'
      : healthState.status === 'offline'
        ? 'offline'
        : 'checking';

  const badgeLabel =
    healthState.status === 'online'
      ? 'Engine Online'
      : healthState.status === 'offline'
        ? 'Engine Offline'
        : 'Checking';

  return (
    <aside className="flex h-full w-64 shrink-0 flex-col border-r border-[#1F1F24] bg-[#0E0E11]">
      {/* Brand Header */}
      <div className="border-b border-[#1F1F24] px-5 py-4">
        <NavLink to="/" className="group flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-md border border-[#1F1F24] bg-[#141418] transition-colors group-hover:border-[#2E2E36]">
            <svg
              viewBox="0 0 28 20"
              className="h-5 w-6"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M1 10H5L7.5 4L11 16L14.5 2L18 17L20.5 7L23 10H27"
                stroke="#F4F4F5"
                strokeWidth="1.9"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="14.5" cy="2" r="1.4" fill="#F59E0B" />
            </svg>
          </div>
          <div>
            <div className="text-sm font-semibold tracking-[-0.02em] text-[#F4F4F5]">
              WaveLab
            </div>
            <div className="text-[11px] text-[#52525B]">
              Explore. Understand. Process.
            </div>
          </div>
        </NavLink>
      </div>

      {/* Primary Navigation */}
      <nav aria-label="Primary" className="flex-1 space-y-1 px-3 py-4">
        <div className="px-2 pb-1.5 text-[10px] font-medium uppercase tracking-widest text-[#52525B]">
          Workspaces
        </div>
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `group relative flex items-center gap-3 rounded-md px-3 py-2.5 transition-colors ${
                  isActive
                    ? 'bg-[#141418] text-[#F4F4F5]'
                    : 'text-[#A1A1AA] hover:bg-[#141418]/60 hover:text-[#F4F4F5]'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute left-0 top-2 bottom-2 w-0.5 rounded-r bg-[#F59E0B]"
                    />
                  )}
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      isActive
                        ? 'text-[#F59E0B]'
                        : 'text-[#71717A] group-hover:text-[#F4F4F5]'
                    }`}
                  />
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium leading-tight">
                      {item.label}
                    </div>
                    <div className="truncate text-[11px] text-[#52525B]">
                      {item.subtitle}
                    </div>
                  </div>
                </>
              )}
            </NavLink>
          );
        })}
      </nav>

      {/* Live Backend Status Footer (Flattened) */}
      <div className="border-t border-[#1F1F24] px-4 py-3.5">
        <div className="flex items-center justify-between gap-2">
          <StatusBadge variant={badgeVariant} label={badgeLabel} />
          <button
            type="button"
            onClick={() => void healthState.refresh()}
            title="Refresh backend health check"
            aria-label="Refresh backend health check"
            className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md border border-[#1F1F24] bg-[#141418] text-[#71717A] transition-colors hover:border-[#2E2E36] hover:text-[#F4F4F5]"
          >
            <RefreshCw
              className={`h-3 w-3 ${
                healthState.status === 'checking' ? 'animate-spin' : ''
              }`}
            />
          </button>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-3 text-[11px]">
          <div>
            <div className="text-[10px] font-medium uppercase tracking-wider text-[#52525B]">
              API Latency
            </div>
            <div className="tabular-nums-mono mt-0.5 text-xs font-medium text-[#F4F4F5]">
              {healthState.latencyMs !== null ? `${healthState.latencyMs} ms` : '—'}
            </div>
          </div>
          <div>
            <div className="text-[10px] font-medium uppercase tracking-wider text-[#52525B]">
              Version
            </div>
            <div className="tabular-nums-mono mt-0.5 text-xs font-medium text-[#F4F4F5]">
              {healthState.health ? `v${healthState.health.version}` : '—'}
            </div>
          </div>
        </div>

        {healthState.error && (
          <div className="mt-2 truncate text-[11px] text-red-400" title={healthState.error}>
            {healthState.error}
          </div>
        )}
      </div>
    </aside>
  );
}
