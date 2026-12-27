export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger'
export type ButtonSize = 'sm' | 'md'

const BASE_CLASSES =
  'inline-flex items-center justify-center gap-2 rounded-none font-semibold tracking-[0.01em] transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-40'

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'border border-action bg-action text-[#f8f1e8] hover:border-action-hover hover:bg-action-hover active:border-action-active active:bg-action-active',
  secondary:
    'border border-line-strong bg-transparent text-strong hover:border-strong hover:bg-panel/60',
  ghost:
    'border border-transparent text-body hover:bg-panel/60 hover:text-strong',
  danger:
    'border border-[#8c3b2e]/45 bg-[#8c3b2e]/[0.06] text-[#7e3327] hover:border-[#8c3b2e]/70 hover:bg-[#8c3b2e]/10 active:bg-[#8c3b2e]/15',
}

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'min-h-11 px-4 text-xs sm:text-sm',
  md: 'min-h-12 px-5 text-sm sm:px-6 sm:text-[0.9375rem]',
}

export function buttonClasses(
  variant: ButtonVariant = 'primary',
  size: ButtonSize = 'md',
  extraClasses = '',
): string {
  return [
    BASE_CLASSES,
    VARIANT_CLASSES[variant],
    SIZE_CLASSES[size],
    extraClasses,
  ]
    .filter(Boolean)
    .join(' ')
}
