import type { ReactNode } from 'react'
import { CircleAlert, CircleCheck, Info, X } from 'lucide-react'

type AlertTone = 'error' | 'success' | 'info'

interface AlertBannerProps {
  id?: string
  tone?: AlertTone
  children: ReactNode
  onDismiss?: () => void
  className?: string
}

const TONE_CLASSES: Record<AlertTone, string> = {
  error:
    'border-[#8c3b2e]/35 bg-[#8c3b2e]/[0.06] text-[#7e3327] [&_svg]:text-[#7e3327]',
  success:
    'border-[#5f7355]/30 bg-[#5f7355]/[0.08] text-[#3f5239] [&_svg]:text-[#4f6547]',
  info: 'border-accent/25 bg-accent/[0.06] text-[#6d3a26] [&_svg]:text-accent',
}

const TONE_ICONS = {
  error: CircleAlert,
  success: CircleCheck,
  info: Info,
} as const

export function AlertBanner({
  id,
  tone = 'error',
  children,
  onDismiss,
  className = '',
}: AlertBannerProps) {
  const Icon = TONE_ICONS[tone]

  return (
    <div
      id={id}
      role={tone === 'error' ? 'alert' : 'status'}
      className={`flex items-start gap-2.5 rounded-none border px-4 py-3 text-sm leading-6 ${TONE_CLASSES[tone]} ${className}`}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1">{children}</div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss message"
          className="-my-2 -mr-2 inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-none text-current transition-colors hover:bg-panel"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
    </div>
  )
}
