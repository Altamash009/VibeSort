import { useEffect, useState } from 'react'
import {
  ArrowRight,
  CircleCheck,
  Clock,
  FolderKanban,
  ListTodo,
  LoaderCircle,
  MessageSquare,
  Plus,
  RefreshCw,
  UsersRound,
} from 'lucide-react'
import { formatApiError, listConversations, listWorkspaces } from '../../api'
import { AlertBanner } from '../../components/AlertBanner'
import { Avatar } from '../../components/Avatar'
import { Button } from '../../components/Button'
import { buttonClasses } from '../../lib/buttonStyles'
import {
  WORKSPACE_ROLE_META,
  WORKSPACE_STATUS_META,
  formatRelativeTime,
} from '../../lib/workspaces'
import type {
  Conversation,
  WorkspaceDetail,
  WorkspaceSummary,
} from '../../types'
import { CreateWorkspaceModal } from './WorkspaceForms'

type DashboardState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | {
      status: 'ready'
      workspaces: WorkspaceSummary[]
      eligibleConversations: Conversation[]
    }

function WorkspaceRoleBadge({ role }: { role: WorkspaceSummary['role'] }) {
  if (!role) {
    return null
  }
  const meta = WORKSPACE_ROLE_META[role]
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full border px-2.5 py-1 text-[0.66rem] font-semibold tracking-[0.08em] uppercase ${meta.badgeClasses}`}
    >
      {meta.label}
    </span>
  )
}

function DashboardSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2" aria-hidden="true">
      {[0, 1].map((item) => (
        <div
          key={item}
          className="h-[310px] animate-pulse rounded-panel border border-line bg-card/60"
        />
      ))}
    </div>
  )
}

function StatPill({
  label,
  value,
  icon: Icon,
}: {
  label: string
  value: number
  icon: typeof FolderKanban
}) {
  return (
    <div className="flex min-w-0 items-center gap-3 rounded-card border border-line bg-card/65 px-4 py-3">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-card border border-white/10 bg-white/[0.04] text-brand-soft">
        <Icon className="h-4 w-4" aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <p className="font-display text-2xl leading-none font-bold text-strong tabular-nums">
          {value}
        </p>
        <p className="mt-1 truncate text-xs text-muted">{label}</p>
      </div>
    </div>
  )
}

function WorkspaceCard({ workspace }: { workspace: WorkspaceSummary }) {
  const statusMeta = WORKSPACE_STATUS_META[workspace.status]
  const other = workspace.other_participant
  const otherName = other?.display_name ?? 'Former participant'
  const openTasks =
    workspace.task_counts.todo + workspace.task_counts.in_progress
  const isCompleted = workspace.status === 'completed'

  return (
    <li className="min-w-0">
      <article
        aria-labelledby={`workspace-card-${workspace.id}`}
        className={`lift-card flex h-full flex-col rounded-panel border p-5 sm:p-6 ${
          isCompleted
            ? 'border-accent/20 bg-card/60'
            : 'border-line bg-card/75'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[0.66rem] font-semibold tracking-[0.1em] uppercase ${statusMeta.badgeClasses}`}
          >
            <span
              aria-hidden="true"
              className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClasses}`}
            />
            {statusMeta.label}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <WorkspaceRoleBadge role={workspace.role} />
          </div>
        </div>

        <h2
          id={`workspace-card-${workspace.id}`}
          className="mt-4 font-display text-xl leading-snug font-bold break-words text-strong sm:text-2xl"
        >
          {workspace.name}
        </h2>

        <div className="mt-3 flex min-w-0 items-center gap-2.5">
          {other ? (
            <Avatar
              name={other.display_name}
              community={other.communities[0]}
              size="sm"
            />
          ) : (
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-line bg-white/[0.04] text-muted">
              <UsersRound className="h-4 w-4" aria-hidden="true" />
            </span>
          )}
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-strong">{otherName}</p>
            <p className="text-xs text-muted">Collaborator in this workspace</p>
          </div>
        </div>

        {workspace.description ? (
          <p className="mt-4 line-clamp-2 text-sm leading-6 text-body">
            {workspace.description}
          </p>
        ) : workspace.objective ? (
          <p className="mt-4 line-clamp-2 text-sm leading-6 text-body">
            {workspace.objective}
          </p>
        ) : (
          <p className="mt-4 text-sm leading-6 text-muted italic">
            No description yet.
          </p>
        )}

        <div className="mt-5">
          <div className="flex items-center justify-between gap-3 text-xs">
            <span className="font-medium text-body">Task progress</span>
            <span className="font-semibold text-strong tabular-nums">
              {workspace.progress_percent}%
            </span>
          </div>
          <div
            role="progressbar"
            aria-label={`${workspace.name} task progress`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={workspace.progress_percent}
            className="mt-2 h-2 overflow-hidden rounded-full bg-white/[0.08]"
          >
            <div
              className={`h-full rounded-full transition-[width] duration-500 ${
                isCompleted
                  ? 'bg-accent'
                  : 'bg-gradient-to-r from-brand to-accent'
              }`}
              style={{ width: `${workspace.progress_percent}%` }}
            />
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2">
            <div className="rounded-card border border-white/10 bg-white/[0.03] px-2.5 py-2">
              <p className="text-[0.65rem] font-semibold tracking-[0.08em] text-muted uppercase">
                To do
              </p>
              <p className="mt-0.5 text-sm font-semibold text-strong tabular-nums">
                {workspace.task_counts.todo}
              </p>
            </div>
            <div className="rounded-card border border-white/10 bg-white/[0.03] px-2.5 py-2">
              <p className="text-[0.65rem] font-semibold tracking-[0.08em] text-muted uppercase">
                Doing
              </p>
              <p className="mt-0.5 text-sm font-semibold text-strong tabular-nums">
                {workspace.task_counts.in_progress}
              </p>
            </div>
            <div className="rounded-card border border-white/10 bg-white/[0.03] px-2.5 py-2">
              <p className="text-[0.65rem] font-semibold tracking-[0.08em] text-muted uppercase">
                Done
              </p>
              <p className="mt-0.5 text-sm font-semibold text-strong tabular-nums">
                {workspace.task_counts.done}
              </p>
            </div>
          </div>
          {openTasks === 0 && workspace.task_counts.total > 0 && (
            <p className="mt-2.5 inline-flex items-center gap-1.5 text-xs text-[#C8F7DD]">
              <CircleCheck className="h-3.5 w-3.5" aria-hidden="true" />
              All tasks are done
            </p>
          )}
        </div>

        <div className="mt-5 flex min-w-0 items-start gap-2 border-t border-line pt-4 text-xs leading-5 text-muted">
          <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <p className="min-w-0 flex-1">
            {workspace.latest_activity ? (
              <>
                <span className="line-clamp-2">{workspace.latest_activity.description}</span>
                <span className="mt-0.5 block text-[0.7rem]">
                  {formatRelativeTime(workspace.latest_activity.created_at)}
                </span>
              </>
            ) : (
              <>Updated {formatRelativeTime(workspace.updated_at)}</>
            )}
          </p>
        </div>

        <div className="mt-4 flex">
          <a
            href={`#/workspaces/${workspace.id}`}
            aria-label={`Open workspace ${workspace.name}`}
            className={buttonClasses('secondary', 'sm', 'w-full')}
          >
            Open workspace
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </a>
        </div>
      </article>
    </li>
  )
}

export function WorkspaceDashboard() {
  const [state, setState] = useState<DashboardState>({ status: 'loading' })
  const [reloadToken, setReloadToken] = useState(0)
  const [createOpen, setCreateOpen] = useState(false)

  useEffect(() => {
    let cancelled = false
    Promise.all([listWorkspaces(), listConversations()])
      .then(([workspacesResponse, conversationsResponse]) => {
        if (!cancelled) {
          setState({
            status: 'ready',
            workspaces: workspacesResponse.workspaces,
            eligibleConversations: conversationsResponse.conversations.filter(
              (conversation) => conversation.workspace === null,
            ),
          })
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setState({
            status: 'error',
            message: formatApiError(
              error,
              'Could not load your workspaces. Please try again.',
            ),
          })
        }
      })
    return () => {
      cancelled = true
    }
  }, [reloadToken])

  const workspaces = state.status === 'ready' ? state.workspaces : []
  const activeCount = workspaces.filter((workspace) => workspace.status === 'active').length
  const completedCount = workspaces.filter(
    (workspace) => workspace.status === 'completed',
  ).length
  const openTaskCount = workspaces.reduce(
    (total, workspace) =>
      total + workspace.task_counts.todo + workspace.task_counts.in_progress,
    0,
  )

  const handleRetry = () => {
    setState({ status: 'loading' })
    setReloadToken((token) => token + 1)
  }

  const handleCreated = (workspace: WorkspaceDetail) => {
    setCreateOpen(false)
    window.location.hash = `#/workspaces/${workspace.id}`
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl">
          <span className="inline-flex items-center gap-2 rounded-full border border-brand/30 bg-brand/10 px-3 py-1 text-xs font-semibold tracking-wider text-[#C9D0FF] uppercase">
            <FolderKanban className="h-3.5 w-3.5" aria-hidden="true" />
            Collaboration Workspaces
          </span>
          <h1 className="mt-3 font-display text-3xl font-bold tracking-tight text-strong sm:text-4xl">
            Workspaces
          </h1>
          <p className="mt-2 text-base leading-7 text-body">
            Private spaces for you and a collaborator to turn a conversation
            into shared tasks, notes, resources, and progress.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <a href="#/messages" className={buttonClasses('secondary', 'sm')}>
            <MessageSquare className="h-4 w-4" aria-hidden="true" />
            Messages
          </a>
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            New workspace
          </Button>
        </div>
      </div>

      {state.status === 'ready' && workspaces.length > 0 && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <StatPill label="Active workspaces" value={activeCount} icon={FolderKanban} />
          <StatPill label="Open tasks" value={openTaskCount} icon={ListTodo} />
          <StatPill label="Completed workspaces" value={completedCount} icon={CircleCheck} />
        </div>
      )}

      {state.status === 'loading' && (
        <div>
          <p role="status" className="mb-4 flex items-center gap-2 text-sm text-body">
            <LoaderCircle className="h-4 w-4 animate-spin text-accent" aria-hidden="true" />
            Loading your workspaces…
          </p>
          <DashboardSkeleton />
        </div>
      )}

      {state.status === 'error' && (
        <div className="rounded-panel border border-line bg-card/75 p-6 shadow-card sm:p-8">
          <AlertBanner tone="error">{state.message}</AlertBanner>
          <Button className="mt-5" size="sm" onClick={handleRetry}>
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Try again
          </Button>
        </div>
      )}

      {state.status === 'ready' && workspaces.length === 0 && (
        <div className="rounded-panel border border-dashed border-white/15 bg-card/55 p-6 text-center sm:p-12">
          <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-panel border border-brand/25 bg-brand/10 text-brand-soft">
            <FolderKanban className="h-8 w-8" aria-hidden="true" />
          </span>
          <h2 className="mt-5 font-display text-2xl font-bold text-strong">
            No workspaces yet
          </h2>
          <p className="mx-auto mt-2 max-w-xl text-sm leading-6 text-body">
            A workspace starts from an existing direct conversation. Once you
            and a collaborator are talking, create a workspace to plan tasks,
            capture notes, share links, and track activity together.
          </p>
          <div className="mt-6 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Create a workspace
            </Button>
            <a href="#/messages" className={buttonClasses('secondary', 'md')}>
              <MessageSquare className="h-4 w-4" aria-hidden="true" />
              Open messages
            </a>
          </div>
          {state.eligibleConversations.length === 0 && (
            <p className="mt-4 text-xs text-muted">
              No eligible conversations yet. Start one from Discover or a
              profile first.
            </p>
          )}
        </div>
      )}

      {state.status === 'ready' && workspaces.length > 0 && (
    <ul className="grid grid-cols-1 gap-4 md:grid-cols-2">
      {workspaces.map((workspace) => (
            <WorkspaceCard key={workspace.id} workspace={workspace} />
          ))}
        </ul>
      )}

      {createOpen && (
        <CreateWorkspaceModal
          conversations={
            state.status === 'ready' ? state.eligibleConversations : []
          }
          onClose={() => setCreateOpen(false)}
          onCreated={handleCreated}
        />
      )}

    </div>
  )
}

