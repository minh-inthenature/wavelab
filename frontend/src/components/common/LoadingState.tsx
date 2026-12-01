import { Loader2 } from 'lucide-react';

interface LoadingStateProps {
  label?: string;
}

export function LoadingState({ label = 'Loading workspace data...' }: LoadingStateProps) {
  return (
    <div className="flex items-center gap-2.5 rounded-md border border-[#1F1F24] bg-[#0E0E11] px-4 py-3 text-xs text-[#A1A1AA]">
      <Loader2 className="h-4 w-4 animate-spin text-[#F59E0B]" />
      <span>{label}</span>
    </div>
  );
}
