import { useEffect, useState } from 'react';
import { BookmarkPlus, Check } from 'lucide-react';
import { ApiClientError, saveExperiment } from '../../services/api';
import { Button } from './Button';

interface SaveExperimentButtonProps {
  title: string;
  module: string;
  disabled?: boolean;
}

export function SaveExperimentButton({
  title,
  module,
  disabled = false,
}: SaveExperimentButtonProps) {
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSaved(false);
    setError(null);
  }, [title, module]);

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    try {
      await saveExperiment(title.slice(0, 118), module);
      setSaved(true);
      window.setTimeout(() => setSaved(false), 3000);
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Unable to save experiment',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="inline-flex items-center gap-2">
      <Button
        variant="secondary"
        size="sm"
        loading={saving}
        disabled={disabled || saving}
        onClick={() => void handleSave()}
      >
        {saved ? (
          <Check className="h-3.5 w-3.5 text-[#10B981]" />
        ) : (
          <BookmarkPlus className="h-3.5 w-3.5 text-[#A1A1AA]" />
        )}
        {saved ? 'Saved to Dashboard' : 'Save Experiment'}
      </Button>
      {error && <span className="text-xs text-red-300">{error}</span>}
    </div>
  );
}
