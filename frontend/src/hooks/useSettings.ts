import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ApiClientError,
  fetchSettings,
  resetSettings as apiResetSettings,
  updateSettings as apiUpdateSettings,
} from '../services/api';
import type { UserPreferences } from '../types/api';

export interface UseSettingsResult {
  preferences: UserPreferences | null;
  draft: UserPreferences | null;
  loading: boolean;
  saving: boolean;
  dirty: boolean;
  error: string | null;
  savedNotice: string | null;
  setDraftField: <K extends keyof UserPreferences>(
    key: K,
    value: UserPreferences[K],
  ) => void;
  reload: () => Promise<void>;
  save: () => Promise<boolean>;
  reset: () => Promise<boolean>;
}

export function useSettings(): UseSettingsResult {
  const [preferences, setPreferences] = useState<UserPreferences | null>(null);
  const [draft, setDraft] = useState<UserPreferences | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchSettings();
      setPreferences(data);
      setDraft(data);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to load workspace settings',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const dirty = useMemo(() => {
    if (!preferences || !draft) return false;
    return JSON.stringify(preferences) !== JSON.stringify(draft);
  }, [preferences, draft]);

  const setDraftField = useCallback(
    <K extends keyof UserPreferences>(key: K, value: UserPreferences[K]) => {
      setSavedNotice(null);
      setDraft((prev) => (prev ? { ...prev, [key]: value } : prev));
    },
    [],
  );

  const save = useCallback(async () => {
    if (!draft) return false;
    setSaving(true);
    setError(null);
    setSavedNotice(null);
    try {
      const updated = await apiUpdateSettings(draft);
      setPreferences(updated);
      setDraft(updated);
      setSavedNotice('Workspace defaults saved to backend state.');
      return true;
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to save workspace settings',
      );
      return false;
    } finally {
      setSaving(false);
    }
  }, [draft]);

  const reset = useCallback(async () => {
    setSaving(true);
    setError(null);
    setSavedNotice(null);
    try {
      const defaults = await apiResetSettings();
      setPreferences(defaults);
      setDraft(defaults);
      setSavedNotice('Settings restored to engineering defaults.');
      return true;
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to reset workspace settings',
      );
      return false;
    } finally {
      setSaving(false);
    }
  }, []);

  return {
    preferences,
    draft,
    loading,
    saving,
    dirty,
    error,
    savedNotice,
    setDraftField,
    reload,
    save,
    reset,
  };
}
