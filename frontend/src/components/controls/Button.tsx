import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Loader2 } from 'lucide-react';

export type ButtonVariant = 'primary' | 'contrast' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  children: ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'border-[#F59E0B] bg-[#F59E0B] text-[#09090B] font-semibold hover:bg-[#FBBF24] hover:border-[#FBBF24] active:bg-[#D97706] disabled:bg-[#F59E0B]/30 disabled:border-[#F59E0B]/20 disabled:text-[#09090B]/60',
  contrast:
    'border-[#F4F4F5] bg-[#F4F4F5] text-[#09090B] font-semibold hover:bg-white hover:border-white disabled:bg-[#F4F4F5]/25 disabled:border-[#F4F4F5]/15 disabled:text-[#09090B]/60',
  secondary:
    'border-[#1F1F24] bg-[#141418] text-[#F4F4F5] hover:border-[#2E2E36] hover:bg-[#1A1A20] disabled:opacity-45',
  ghost:
    'border-transparent bg-transparent text-[#A1A1AA] hover:bg-[#141418] hover:text-[#F4F4F5] disabled:opacity-45',
  danger:
    'border-red-500/30 bg-red-500/10 text-red-300 hover:border-red-500/45 hover:bg-red-500/20 disabled:opacity-45',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'h-8 px-3 text-xs gap-1.5',
  md: 'h-9 px-4 text-sm gap-2',
};

export function Button({
  variant = 'secondary',
  size = 'md',
  loading = false,
  disabled,
  className = '',
  type = 'button',
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`inline-flex cursor-pointer items-center justify-center rounded-md border font-medium transition-colors disabled:cursor-not-allowed ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
      {...rest}
    >
      {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
      {children}
    </button>
  );
}
