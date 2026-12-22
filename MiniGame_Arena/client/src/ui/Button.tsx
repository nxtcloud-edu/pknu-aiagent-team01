import type { ButtonHTMLAttributes } from 'react';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
type Size = 'xs' | 'sm' | 'md' | 'lg';

const VARIANT: Record<Variant, string> = {
  primary:
    'bg-accent text-navy-950 shadow-[0_5px_0_0_#a87f00] hover:brightness-110 active:translate-y-[3px] active:shadow-[0_2px_0_0_#a87f00]',
  secondary:
    'bg-navy-700 text-white ring-1 ring-inset ring-white/15 shadow-[0_5px_0_0_#03050f] hover:bg-navy-600 active:translate-y-[3px] active:shadow-[0_2px_0_0_#03050f]',
  ghost: 'text-white/70 hover:bg-white/5 hover:text-white',
  danger: 'text-danger ring-1 ring-inset ring-danger/50 hover:bg-danger/10',
};

const SIZE: Record<Size, string> = {
  xs: 'h-7 rounded-lg px-2.5 text-xs',
  sm: 'h-9 rounded-xl px-3.5 text-sm',
  md: 'h-12 rounded-2xl px-6 text-lg',
  lg: 'h-14 rounded-2xl px-8 text-xl',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
}

/** 아케이드 스타일 버튼 (눌리는 3D 그림자) */
export function Button({ variant = 'primary', size = 'md', className = '', type = 'button', ...rest }: ButtonProps) {
  return (
    <button
      type={type}
      className={`inline-flex select-none items-center justify-center gap-2 font-display tracking-wide transition duration-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:pointer-events-none disabled:opacity-40 ${SIZE[size]} ${VARIANT[variant]} ${className}`}
      {...rest}
    />
  );
}
