export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger'
export type ButtonSize = 'sm' | 'md'

const BASE_CLASSES =
  'inline-flex items-center justify-center gap-2 rounded-full font-semibold transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-50'

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-action text-white shadow-action hover:bg-action-hover active:bg-action-active',
  secondary:
    'border border-white/15 bg-white/[0.04] text-strong hover:border-white/30 hover:bg-white/[0.08]',
  ghost: 'text-body hover:bg-white/[0.06] hover:text-strong',
  danger:
    'border border-[#FF8A3D]/40 bg-[#FF8A3D]/15 text-[#FFE0CC] hover:border-[#FF8A3D]/60 hover:bg-[#FF8A3D]/25 active:bg-[#FF8A3D]/30',
}

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'min-h-11 px-4 text-sm',
  md: 'min-h-12 px-5 text-sm sm:px-6 sm:text-[0.95rem]',
}

export function buttonClasses(
  variant: ButtonVariant = 'primary',
  size: ButtonSize = 'md',
  extraClasses = '',
): string {
  return [BASE_CLASSES, VARIANT_CLASSES[variant], SIZE_CLASSES[size], extraClasses]
    .filter(Boolean)
    .join(' ')
}
