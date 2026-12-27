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
import {
  formatRelativeTime,
  formatWorkspaceDateTime,
} from '../../lib/workspaces'
import type { WorkspaceActivity } from '../../types'

const ACTIVITY_META: Record<
  string,
  { icon: LucideIcon; iconClasses: string; bubbleClasses: string }
> = {
  workspace_created: {
    icon: FolderKanban,
    iconClasses: 'text-[#7e432c]',
    bubbleClasses: 'border-accent/25 bg-accent/10',
  },
  workspace_updated: {
    icon: Pencil,
    iconClasses: 'text-brand-soft',
    bubbleClasses: 'border-brand/25 bg-brand/10',
  },
  workspace_completed: {
    icon: Check,
    iconClasses: 'text-[#3f5239]',
    bubbleClasses: 'border-[#5f7355]/25 bg-[#5f7355]/10',
  },
  workspace_reopened: {
    icon: RefreshCw,
    iconClasses: 'text-[#7e432c]',
    bubbleClasses: 'border-accent/25 bg-accent/10',
  },
  task_created: {
    icon: Plus,
    iconClasses: 'text-brand-soft',
    bubbleClasses: 'border-brand/25 bg-brand/10',
  },
  task_updated: {
    icon: Pencil,
    iconClasses: 'text-[#7a5722]',
    bubbleClasses: 'border-[#a67c3d]/25 bg-[#a67c3d]/10',
  },
  task_completed: {
    icon: Check,
    iconClasses: 'text-[#3f5239]',
    bubbleClasses: 'border-[#5f7355]/25 bg-[#5f7355]/10',
  },
  task_deleted: {
    icon: Trash2,
    iconClasses: 'text-[#7e432c]',
    bubbleClasses: 'border-[#9a5b3f]/25 bg-[#9a5b3f]/10',
  },
  note_added: {
    icon: FileText,
    iconClasses: 'text-brand-soft',
    bubbleClasses: 'border-brand/25 bg-brand/10',
  },
  note_updated: {
    icon: FileText,
    iconClasses: 'text-[#7a5722]',
    bubbleClasses: 'border-[#a67c3d]/25 bg-[#a67c3d]/10',
  },
  note_deleted: {
    icon: Trash2,
    iconClasses: 'text-[#7e432c]',
    bubbleClasses: 'border-[#9a5b3f]/25 bg-[#9a5b3f]/10',
  },
  resource_added: {
    icon: Link2,
    iconClasses: 'text-[#7e432c]',
    bubbleClasses: 'border-accent/25 bg-accent/10',
  },
  resource_removed: {
    icon: Trash2,
    iconClasses: 'text-[#7e432c]',
    bubbleClasses: 'border-[#9a5b3f]/25 bg-[#9a5b3f]/10',
  },
}

const FALLBACK_META = {
  icon: Activity,
  iconClasses: 'text-body',
  bubbleClasses: 'border-line bg-panel/60',
}

export function WorkspaceActivityList({
  items,
}: {
  items: WorkspaceActivity[]
}) {
  if (items.length === 0) {
    return (
      <p className="rounded-none border border-dashed border-line px-4 py-6 text-center text-sm text-muted">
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
              className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-none border ${meta.bubbleClasses} ${meta.iconClasses}`}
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
