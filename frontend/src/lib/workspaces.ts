import type {
  WorkspaceRole,
  WorkspaceStatus,
  WorkspaceTaskPriority,
  WorkspaceTaskStatus,
} from '../types'

export const WORKSPACE_TABS = [
  'overview',
  'tasks',
  'notes',
  'resources',
  'activity',
] as const

export type WorkspaceTab = (typeof WORKSPACE_TABS)[number]

export const WORKSPACE_LIMITS = {
  name: 120,
  description: 2000,
  objective: 2000,
  taskTitle: 160,
  taskDescription: 2000,
  note: 5000,
  resourceTitle: 160,
  resourceDescription: 1000,
  resourceUrl: 2048,
} as const

export const WORKSPACE_TASK_STATUSES: readonly WorkspaceTaskStatus[] = [
  'todo',
  'in_progress',
  'done',
]

export const WORKSPACE_TASK_PRIORITIES: readonly WorkspaceTaskPriority[] = [
  'low',
  'medium',
  'high',
]

export interface EnumMeta {
  label: string
  badgeClasses: string
  dotClasses?: string
}

export const WORKSPACE_STATUS_META: Record<
  WorkspaceStatus,
  EnumMeta & { description: string }
> = {
  active: {
    label: 'Active',
    description: 'Members can plan, edit, and complete work.',
    badgeClasses: 'border-[#5f7355]/30 bg-[#5f7355]/10 text-[#3f5239]',
    dotClasses: 'bg-[#5f7355]',
  },
  completed: {
    label: 'Completed',
    description: 'Read-only. The owner can reopen it if work continues.',
    badgeClasses: 'border-accent/30 bg-accent/10 text-[#7e432c]',
    dotClasses: 'bg-accent',
  },
}

export const WORKSPACE_ROLE_META: Record<WorkspaceRole, EnumMeta> = {
  owner: {
    label: 'Owner',
    badgeClasses: 'border-brand/40 bg-brand/15 text-[#7e432c]',
  },
  member: {
    label: 'Member',
    badgeClasses: 'border-line bg-panel/70 text-body',
  },
}

export const TASK_STATUS_META: Record<
  WorkspaceTaskStatus,
  EnumMeta & { columnHint: string; columnDot: string; countClasses: string }
> = {
  todo: {
    label: 'To do',
    badgeClasses: 'border-line bg-panel/70 text-body',
    columnHint: 'Ready to pick up',
    columnDot: 'bg-[#6b5f57]',
    countClasses: 'border-line bg-panel/60 text-body',
  },
  in_progress: {
    label: 'In progress',
    badgeClasses: 'border-[#a67c3d]/30 bg-[#a67c3d]/10 text-[#7a5722]',
    columnHint: 'Actively being worked on',
    columnDot: 'bg-[#a67c3d]',
    countClasses: 'border-[#a67c3d]/25 bg-[#a67c3d]/10 text-[#7a5722]',
  },
  done: {
    label: 'Done',
    badgeClasses: 'border-[#5f7355]/30 bg-[#5f7355]/10 text-[#3f5239]',
    columnHint: 'Completed work',
    columnDot: 'bg-[#5f7355]',
    countClasses: 'border-[#5f7355]/25 bg-[#5f7355]/10 text-[#3f5239]',
  },
}

export const TASK_PRIORITY_META: Record<WorkspaceTaskPriority, EnumMeta> = {
  low: {
    label: 'Low',
    badgeClasses: 'border-line bg-panel/60 text-muted',
    dotClasses: 'bg-[#6b5f57]',
  },
  medium: {
    label: 'Medium',
    badgeClasses: 'border-[#a67c3d]/35 bg-[#a67c3d]/10 text-[#7a5722]',
    dotClasses: 'bg-[#a67c3d]',
  },
  high: {
    label: 'High',
    badgeClasses: 'border-[#8c3b2e]/40 bg-[#8c3b2e]/[0.08] text-[#7e3327]',
    dotClasses: 'bg-[#8c3b2e]',
  },
}

export function formatRelativeTime(
  timestampMs: number,
  nowMs: number = Date.now(),
): string {
  const difference = Math.max(0, nowMs - timestampMs)
  const minute = 60_000
  const hour = 60 * minute
  const day = 24 * hour

  if (difference < minute) {
    return 'just now'
  }
  if (difference < hour) {
    return `${Math.floor(difference / minute)}m ago`
  }
  if (difference < day) {
    return `${Math.floor(difference / hour)}h ago`
  }
  if (difference < 2 * day) {
    return 'yesterday'
  }
  if (difference < 7 * day) {
    return `${Math.floor(difference / day)}d ago`
  }
  return formatWorkspaceDate(timestampMs)
}

export function formatWorkspaceDate(timestampMs: number): string {
  return new Intl.DateTimeFormat('en', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(timestampMs))
}

export function formatWorkspaceDateTime(timestampMs: number): string {
  return new Intl.DateTimeFormat('en', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(timestampMs))
}

export function formatWorkspaceShortDate(timestampMs: number): string {
  const date = new Date(timestampMs)
  const now = new Date()
  const sameYear = date.getFullYear() === now.getFullYear()
  return new Intl.DateTimeFormat('en', {
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
  }).format(date)
}

export function isValidResourceUrl(value: string): boolean {
  const trimmed = value.trim()
  if (!trimmed || trimmed.length > WORKSPACE_LIMITS.resourceUrl) {
    return false
  }
  if (/\s/.test(trimmed)) {
    return false
  }
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false
    }
    if (parsed.username || parsed.password) {
      return false
    }
    return parsed.hostname === 'localhost' || parsed.hostname.includes('.')
  } catch {
    return false
  }
}

export function resourceHostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}
