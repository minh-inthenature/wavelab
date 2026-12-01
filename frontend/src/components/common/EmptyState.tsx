import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: ReactNode;
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center rounded-md border border-dashed border-[#1F1F24] bg-[#09090B]/50 px-6 py-8 text-center">
      <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-md border border-[#1F1F24] bg-[#141418] text-[#71717A]">
        <Icon className="h-5 w-5" />
      </div>
      <h4 className="text-sm font-medium tracking-[-0.02em] text-[#F4F4F5]">{title}</h4>
      <p className="mt-1 max-w-md text-xs leading-relaxed text-[#A1A1AA]">
        {description}
      </p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
