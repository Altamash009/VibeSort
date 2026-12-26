import {
  Activity,
  Check,
  FileText,
  FolderKanban,
  Link2,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { formatRelativeTime, formatWorkspaceDateTime } from '../../lib/workspaces'
import type { WorkspaceActivity } from '../../types'

const ACTIVITY_META: Record<
  string,
  { icon: LucideIcon; iconClasses: string; bubbleClasses: string }
> = {
  workspace_created: {
    icon: FolderKanban,
    iconClasses: 'text-[#B9F3FC]',
    bubbleClasses: 'border-accent/25 bg-accent/10',
  },
  workspace_updated: {
    icon: Pencil,
    iconClasses: 'text-brand-soft',
    bubbleClasses: 'border-brand/25 bg-brand/10',
  },
  workspace_completed: {
    icon: Check,
    iconClasses: 'text-[#C8F7DD]',
    bubbleClasses: 'border-[#4ADE80]/25 bg-[#4ADE80]/10',
  },
  workspace_reopened: {
    icon: RefreshCw,
    iconClasses: 'text-[#B9F3FC]',
    bubbleClasses: 'border-accent/25 bg-accent/10',
  },
  task_created: {
    icon: Plus,
    iconClasses: 'text-brand-soft',
    bubbleClasses: 'border-brand/25 bg-brand/10',
  },
  task_updated: {
    icon: Pencil,
    iconClasses: 'text-[#FDE68A]',
    bubbleClasses: 'border-[#FBBF24]/25 bg-[#FBBF24]/10',
  },
  task_completed: {
    icon: Check,
    iconClasses: 'text-[#C8F7DD]',
    bubbleClasses: 'border-[#4ADE80]/25 bg-[#4ADE80]/10',
  },
  task_deleted: {
    icon: Trash2,
    iconClasses: 'text-[#FFC59E]',
    bubbleClasses: 'border-[#FF8A3D]/25 bg-[#FF8A3D]/10',
  },
  note_added: {
    icon: FileText,
    iconClasses: 'text-brand-soft',
    bubbleClasses: 'border-brand/25 bg-brand/10',
  },
  note_updated: {
    icon: FileText,
    iconClasses: 'text-[#FDE68A]',
    bubbleClasses: 'border-[#FBBF24]/25 bg-[#FBBF24]/10',
  },
  note_deleted: {
    icon: Trash2,
    iconClasses: 'text-[#FFC59E]',
    bubbleClasses: 'border-[#FF8A3D]/25 bg-[#FF8A3D]/10',
  },
  resource_added: {
    icon: Link2,
    iconClasses: 'text-[#B9F3FC]',
    bubbleClasses: 'border-accent/25 bg-accent/10',
  },
  resource_removed: {
    icon: Trash2,
    iconClasses: 'text-[#FFC59E]',
    bubbleClasses: 'border-[#FF8A3D]/25 bg-[#FF8A3D]/10',
  },
}

const FALLBACK_META = {
  icon: Activity,
  iconClasses: 'text-body',
  bubbleClasses: 'border-white/10 bg-white/[0.04]',
}

export function WorkspaceActivityList({
  items,
}: {
  items: WorkspaceActivity[]
}) {
  if (items.length === 0) {
    return (
      <p className="rounded-card border border-dashed border-white/12 px-4 py-6 text-center text-sm text-muted">
        No activity has been recorded yet.
      </p>
    )
  }

  return (
    <ol className="divide-y divide-line/60">
      {items.map((item) => {
        const meta = ACTIVITY_META[item.activity_type] ?? FALLBACK_META
        const Icon = meta.icon
        return (
          <li key={item.id} className="flex gap-3 py-3.5 first:pt-0 last:pb-0">
            <span
              className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border ${meta.bubbleClasses} ${meta.iconClasses}`}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm leading-6 break-words text-body">
                {item.description}
              </p>
              <p className="mt-0.5 text-xs text-muted">
                <time
                  dateTime={new Date(item.created_at).toISOString()}
                  title={formatWorkspaceDateTime(item.created_at)}
                >
                  {formatRelativeTime(item.created_at)}
                </time>
              </p>
            </div>
          </li>
        )
      })}
    </ol>
  )
}
