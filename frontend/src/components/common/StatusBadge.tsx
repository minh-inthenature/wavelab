import type { ReactNode } from 'react';

export type BadgeVariant =
  | 'online'
  | 'offline'
  | 'checking'
  | 'planned'
  | 'ready'
  | 'error'
  | 'idle'
  | 'warning';

interface StatusBadgeProps {
  variant: BadgeVariant;
  label: string;
  children?: ReactNode;
  className?: string;
}

const VARIANT_STYLES: Record<BadgeVariant, { text: string; dot: string }> = {
  online: {
    text: 'text-[#F4F4F5]',
    dot: 'bg-[#10B981] shadow-[0_0_6px_rgba(16,185,129,0.75)]',
  },
  ready: {
    text: 'text-[#E4E4E7]',
    dot: 'bg-[#10B981] shadow-[0_0_6px_rgba(16,185,129,0.75)]',
  },
  checking: {
    text: 'text-[#F4F4F5]',
    dot: 'bg-[#F59E0B] shadow-[0_0_6px_rgba(245,158,11,0.75)] animate-pulse',
  },
  warning: {
    text: 'text-[#F4F4F5]',
    dot: 'bg-[#F59E0B] shadow-[0_0_6px_rgba(245,158,11,0.75)]',
  },
  planned: {
    text: 'text-[#A1A1AA]',
    dot: 'bg-[#71717A]',
  },
  idle: {
    text: 'text-[#A1A1AA]',
    dot: 'bg-[#71717A]',
  },
  offline: {
    text: 'text-[#F4F4F5]',
    dot: 'bg-[#EF4444] shadow-[0_0_6px_rgba(239,68,68,0.75)]',
  },
  error: {
    text: 'text-[#F4F4F5]',
    dot: 'bg-[#EF4444] shadow-[0_0_6px_rgba(239,68,68,0.75)]',
  },
};

export function StatusBadge({
  variant,
  label,
  children,
  className = '',
}: StatusBadgeProps) {
  const styles = VARIANT_STYLES[variant];
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-[#27272A] bg-[#141418] px-2.5 py-0.5 text-[11px] font-medium tracking-tight ${styles.text} ${className}`}
    >
      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${styles.dot}`} aria-hidden="true" />
      <span>{label}</span>
      {children}
    </span>
  );
}
