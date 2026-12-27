import { CircleAlert } from 'lucide-react'
import type { SparkStatus } from '../../types'
import { SPARK_STATUS_META } from '../../lib/spark'

interface SparkStatusBadgeProps {
  status: SparkStatus
}

export function SparkStatusBadge({ status }: SparkStatusBadgeProps) {
  const meta = SPARK_STATUS_META[status]

  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-none border px-2.5 py-1 text-[0.66rem] font-semibold tracking-[0.1em] uppercase ${meta.badgeClasses}`}
    >
      <span
        aria-hidden="true"
        className={`h-1.5 w-1.5 rounded-none ${meta.dotClasses}`}
      />
      {meta.label}
    </span>
  )
}

export function ModerationNotice() {
  return (
    <p className="mt-3 inline-flex items-center gap-1.5 rounded-none border border-[#9a5b3f]/30 bg-[#9a5b3f]/10 px-2.5 py-1 text-xs font-medium text-[#7e432c]">
      <CircleAlert className="h-3.5 w-3.5" aria-hidden="true" />
      Blocked by moderation — not visible to others
    </p>
  )
}
