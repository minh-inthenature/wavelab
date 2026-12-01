import { useCallback, useEffect, useState } from 'react';
import { ApiClientError, fetchHealth } from '../services/api';
import type { HealthResponse } from '../types/api';

export type BackendStatus = 'checking' | 'online' | 'offline';

export interface BackendHealthState {
  status: BackendStatus;
  health: HealthResponse | null;
  latencyMs: number | null;
  error: string | null;
  lastCheckedAt: string | null;
  refresh: () => Promise<void>;
}

export function useBackendHealth(pollIntervalMs = 15000): BackendHealthState {
  const [status, setStatus] = useState<BackendStatus>('checking');
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastCheckedAt, setLastCheckedAt] = useState<string | null>(null);

  const check = useCallback(async () => {
    const start = performance.now();
    try {
      const data = await fetchHealth();
      const elapsed = Math.round(performance.now() - start);
      setHealth(data);
      setLatencyMs(elapsed);
      setStatus('online');
      setError(null);
      setLastCheckedAt(new Date().toISOString());
    } catch (err) {
      const message =
        err instanceof ApiClientError
          ? err.message
          : 'Unable to connect to WaveLab backend';
      setStatus('offline');
      setLatencyMs(null);
      setError(message);
      setLastCheckedAt(new Date().toISOString());
    }
  }, []);

  useEffect(() => {
    void check();
    const id = window.setInterval(() => {
      void check();
    }, pollIntervalMs);
    return () => window.clearInterval(id);
  }, [check, pollIntervalMs]);

  return {
    status,
    health,
    latencyMs,
    error,
    lastCheckedAt,
    refresh: check,
  };
}
