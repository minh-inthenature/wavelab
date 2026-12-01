import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Button } from '../controls/Button';

interface ErrorBannerProps {
  title?: string;
  message: string;
  code?: string;
  onRetry?: () => void;
}

export function ErrorBanner({
  title = 'Service Error',
  message,
  code,
  onRetry,
}: ErrorBannerProps) {
  return (
    <div
      role="alert"
      className="flex flex-col justify-between gap-3 rounded-md border border-red-500/25 bg-red-500/5 px-4 py-3 sm:flex-row sm:items-center"
    >
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium text-red-200">{title}</span>
            {code && (
              <span className="tabular-nums-mono rounded border border-red-500/25 bg-[#141418] px-1.5 py-0.5 text-[11px] text-red-300">
                {code}
              </span>
            )}
          </div>
          <p className="text-xs leading-relaxed text-red-200/80">{message}</p>
        </div>
      </div>
      {onRetry && (
        <Button
          variant="secondary"
          size="sm"
          onClick={onRetry}
          className="shrink-0"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Retry
        </Button>
      )}
    </div>
  );
}
