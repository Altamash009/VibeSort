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
      className={`inline-flex shrink-0 items-center rounded-none border px-2.5 py-1 text-[0.66rem] font-semibold tracking-[0.08em] uppercase ${meta.badgeClasses}`}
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
          className="h-[310px] animate-pulse rounded-none border border-line bg-card/60"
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
    <div className="flex items-center gap-4 py-5 sm:px-6 sm:first:pl-0">
      <Icon className="h-5 w-5 shrink-0 text-accent" aria-hidden="true" />
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <p className="font-display text-4xl leading-none text-strong lining-nums tabular-nums">
          {value}
        </p>
        <p className="text-[0.62rem] font-semibold tracking-[0.18em] text-muted uppercase">
          {label}
        </p>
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
        className={`flex h-full flex-col border p-6 transition-colors sm:p-7 ${
          isCompleted
            ? 'border-line bg-panel/50'
            : 'border-line bg-card hover:border-line-strong'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-none border px-2.5 py-1 text-[0.66rem] font-semibold tracking-[0.1em] uppercase ${statusMeta.badgeClasses}`}
          >
            <span
              aria-hidden="true"
              className={`h-1.5 w-1.5 rounded-none ${statusMeta.dotClasses}`}
            />
            {statusMeta.label}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <WorkspaceRoleBadge role={workspace.role} />
          </div>
        </div>

        <h2
          id={`workspace-card-${workspace.id}`}
          className="mt-5 font-display text-[1.9rem] leading-[1.08] font-normal break-words text-strong"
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
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-none border border-line bg-panel/60 text-muted">
              <UsersRound className="h-4 w-4" aria-hidden="true" />
            </span>
          )}
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-strong">
              {otherName}
            </p>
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

        <div className="mt-6">
          <div className="flex items-end justify-between gap-3">
            <span className="text-[0.62rem] font-semibold tracking-[0.18em] text-muted uppercase">
              Task progress
            </span>
            <span className="font-display text-2xl leading-none text-strong lining-nums tabular-nums">
              {workspace.progress_percent}%
            </span>
          </div>
          <div
            role="progressbar"
            aria-label={`${workspace.name} task progress`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={workspace.progress_percent}
            className="mt-3 h-1 overflow-hidden bg-elevated"
          >
            <div
              className={`h-full transition-[width] duration-500 ${
                isCompleted ? 'bg-[#5f7355]' : 'bg-accent'
              }`}
              style={{ width: `${workspace.progress_percent}%` }}
            />
          </div>
          <div className="mt-4 grid grid-cols-3 gap-3">
            <div>
              <p className="text-[0.6rem] font-semibold tracking-[0.16em] text-muted uppercase">
                To do
              </p>
              <p className="mt-1 font-display text-xl leading-none text-strong lining-nums tabular-nums">
                {workspace.task_counts.todo}
              </p>
            </div>
            <div>
              <p className="text-[0.6rem] font-semibold tracking-[0.16em] text-muted uppercase">
                Doing
              </p>
              <p className="mt-1 font-display text-xl leading-none text-strong lining-nums tabular-nums">
                {workspace.task_counts.in_progress}
              </p>
            </div>
            <div>
              <p className="text-[0.6rem] font-semibold tracking-[0.16em] text-muted uppercase">
                Done
              </p>
              <p className="mt-1 font-display text-xl leading-none text-strong lining-nums tabular-nums">
                {workspace.task_counts.done}
              </p>
            </div>
          </div>
          {openTasks === 0 && workspace.task_counts.total > 0 && (
            <p className="mt-3 inline-flex items-center gap-1.5 text-xs text-[#3f5239]">
              <CircleCheck className="h-3.5 w-3.5" aria-hidden="true" />
              All tasks are done
            </p>
          )}
        </div>

        <div className="mt-auto">
          <div className="mt-6 flex min-w-0 items-start gap-2 border-t border-line pt-4 text-xs leading-5 text-muted">
            <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <p className="min-w-0 flex-1">
              {workspace.latest_activity ? (
                <>
                  <span className="line-clamp-2">
                    {workspace.latest_activity.description}
                  </span>
                  <span className="mt-0.5 block text-[0.7rem]">
                    {formatRelativeTime(
                      workspace.latest_activity.created_at,
                    )}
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
  const activeCount = workspaces.filter(
    (workspace) => workspace.status === 'active',
  ).length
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
      <header className="flex flex-col gap-6 border-b border-line pb-8 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-3xl">
          <p className="text-[0.68rem] font-semibold tracking-[0.22em] text-accent uppercase">
            Collaboration workspaces
          </p>
          <h1 className="mt-4 font-display text-[clamp(2.7rem,5.4vw,4.6rem)] leading-[0.96] font-normal tracking-[-0.028em] text-strong">
            Workspaces
          </h1>
          <p className="mt-4 max-w-2xl text-[0.95rem] leading-7 text-body">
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
      </header>

      {state.status === 'ready' && workspaces.length > 0 && (
        <div className="grid grid-cols-1 border-y border-line sm:grid-cols-3 sm:divide-x sm:divide-line">
          <StatPill
            label="Active workspaces"
            value={activeCount}
            icon={FolderKanban}
          />
          <StatPill label="Open tasks" value={openTaskCount} icon={ListTodo} />
          <StatPill
            label="Completed workspaces"
            value={completedCount}
            icon={CircleCheck}
          />
        </div>
      )}

      {state.status === 'loading' && (
        <div>
          <p
            role="status"
            className="mb-4 flex items-center gap-2 text-sm text-body"
          >
            <LoaderCircle
              className="h-4 w-4 animate-spin text-accent"
              aria-hidden="true"
            />
            Loading your workspaces…
          </p>
          <DashboardSkeleton />
        </div>
      )}

      {state.status === 'error' && (
        <div className="space-y-4 border-y border-line py-8">
          <AlertBanner tone="error">{state.message}</AlertBanner>
          <Button size="sm" onClick={handleRetry}>
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Try again
          </Button>
        </div>
      )}

      {state.status === 'ready' && workspaces.length === 0 && (
        <div className="border-y border-line px-4 py-14 text-center">
          <span className="mx-auto flex h-14 w-14 items-center justify-center border border-line bg-panel text-accent">
            <FolderKanban className="h-6 w-6" aria-hidden="true" />
          </span>
          <h2 className="mt-5 font-display text-3xl text-strong">
            No workspaces yet
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-sm leading-7 text-body">
            A workspace starts from an existing direct conversation. Once you
            and a collaborator are talking, create a workspace to plan tasks,
            capture notes, share links, and track activity together.
          </p>
          <div className="mt-7 flex flex-col items-center justify-center gap-3 sm:flex-row">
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
        <ul className="grid grid-cols-1 gap-5 md:grid-cols-2">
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
