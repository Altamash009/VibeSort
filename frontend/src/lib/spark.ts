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
    badgeClasses: 'border-line bg-panel/70 text-body',
    dotClasses: 'bg-[#6b5f57]',
  },
  published: {
    label: 'Published',
    description: 'Visible to others in published Sparks.',
    badgeClasses: 'border-accent/30 bg-accent/[0.09] text-[#7e432c]',
    dotClasses: 'bg-accent',
  },
  closed: {
    label: 'Closed',
    description: 'No longer active or visible in published Sparks.',
    badgeClasses: 'border-line bg-panel/70 text-muted',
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
