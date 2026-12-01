import type { ReactNode } from 'react';
import { motion } from 'framer-motion';
import { useLocation } from 'react-router-dom';
import type { BackendHealthState } from '../../hooks/useBackendHealth';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';

interface AppLayoutProps {
  healthState: BackendHealthState;
  children: ReactNode;
}

interface RouteMeta {
  title: string;
  subtitle: string;
}

function getRouteMeta(pathname: string): RouteMeta {
  if (pathname.startsWith('/learning-studio')) {
    return {
      title: 'Signal Learning Studio',
      subtitle: 'Module A · Interactive Signal & Systems mathematical experimentation',
    };
  }
  if (pathname.startsWith('/audio-lab')) {
    return {
      title: 'Real-Time Audio Lab',
      subtitle: 'Module B · Low-latency microphone capture and STFT noise suppression',
    };
  }
  if (pathname.startsWith('/settings')) {
    return {
      title: 'Settings & System Diagnostics',
      subtitle: 'Persisted laboratory defaults, Python DSP runtime, and PortAudio telemetry',
    };
  }
  return {
    title: 'WaveLab Studio Dashboard',
    subtitle: 'Digital Signal Processing Studio · Independent Learning & Real-Time Workspaces',
  };
}

export function AppLayout({ healthState, children }: AppLayoutProps) {
  const location = useLocation();
  const meta = getRouteMeta(location.pathname);

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#09090B] text-[#F4F4F5]">
      <Sidebar healthState={healthState} />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar
          title={meta.title}
          subtitle={meta.subtitle}
          healthState={healthState}
        />
        <main className="flex-1 overflow-y-auto px-6 py-6">
          <motion.div
            key={location.pathname.split('/')[1] || 'dashboard'}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            className="mx-auto max-w-6xl space-y-6"
          >
            {children}
          </motion.div>
        </main>
      </div>
    </div>
  );
}
