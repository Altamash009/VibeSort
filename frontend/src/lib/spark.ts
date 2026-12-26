import type { SparkStatus } from '../types'

export interface SparkStatusMeta {
  label: string
  description: string
  badgeClasses: string
  dotClasses: string
}

export const SPARK_STATUS_META: Record<SparkStatus, SparkStatusMeta> = {
  draft: {
    label: 'Draft',
    description: 'Only you can see drafts. Publish when your ask is ready.',
    badgeClasses: 'border-white/15 bg-white/[0.06] text-body',
    dotClasses: 'bg-[#C8D0E8]',
  },
  published: {
    label: 'Published',
    description: 'Visible to others in published Sparks.',
    badgeClasses: 'border-accent/30 bg-accent/[0.09] text-[#B9F3FC]',
    dotClasses: 'bg-accent',
  },
  closed: {
    label: 'Closed',
    description: 'No longer active or visible in published Sparks.',
    badgeClasses: 'border-white/10 bg-white/[0.035] text-muted',
    dotClasses: 'bg-muted',
  },
}

export type SparkFilter = 'all' | SparkStatus

export const SPARK_FILTERS: ReadonlyArray<{
  value: SparkFilter
  label: string
}> = [
  { value: 'all', label: 'All' },
  { value: 'draft', label: 'Drafts' },
  { value: 'published', label: 'Published' },
  { value: 'closed', label: 'Closed' },
]

export function formatSparkDate(timestampMs: number): string {
  return new Intl.DateTimeFormat('en', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(timestampMs))
}

export function formatSparkDateTime(timestampMs: number): string {
  return new Intl.DateTimeFormat('en', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(timestampMs))
}
