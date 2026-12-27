import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import {
  Activity,
  ArrowLeft,
  Check,
  Clock,
  FileText,
  FolderKanban,
  Link2,
  ListTodo,
  LoaderCircle,
  Pencil,
  RefreshCw,
  RotateCcw,
} from 'lucide-react'
import {
  ApiRequestError,
  deleteWorkspaceNote,
  deleteWorkspaceResource,
  deleteWorkspaceTask,
  formatApiError,
  getWorkspace,
  listWorkspaceActivity,
  listWorkspaceNotes,
  listWorkspaceResources,
  listWorkspaceTasks,
  updateWorkspace,
  updateWorkspaceTask,
} from '../../api'
import { AlertBanner } from '../../components/AlertBanner'
import { Avatar } from '../../components/Avatar'
import { Button } from '../../components/Button'
import { ConfirmDialog } from '../../components/Modal'
import { buttonClasses } from '../../lib/buttonStyles'
import {
  WORKSPACE_ROLE_META,
  WORKSPACE_STATUS_META,
  WORKSPACE_TABS,
  formatRelativeTime,
} from '../../lib/workspaces'
import type { WorkspaceTab } from '../../lib/workspaces'
import type {
  WorkspaceActivityResponse,
  WorkspaceDetail as WorkspaceDetailData,
  WorkspaceNote,
  WorkspaceResource,
  WorkspaceTask,
  WorkspaceTaskStatus,
} from '../../types'
import {
  NoteEditorModal,
  ResourceEditorModal,
  TaskEditorModal,
  WorkspaceSettingsModal,
} from './WorkspaceForms'
import {
  WorkspaceActivityTab,
  WorkspaceNotesTab,
  WorkspaceOverviewTab,
  WorkspaceResourcesTab,
  WorkspaceTasksTab,
} from './WorkspaceTabs'

interface Bundle {
  workspace: WorkspaceDetailData
  tasks: WorkspaceTask[]
  notes: WorkspaceNote[]
  resources: WorkspaceResource[]
  activity: WorkspaceActivityResponse
}

type DetailState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; bundle: Bundle }

type EditorModal =
  | { type: 'edit-workspace' }
  | {
      type: 'task'
      task: WorkspaceTask | null
      defaultStatus: WorkspaceTaskStatus
    }
  | { type: 'note'; note: WorkspaceNote | null }
  | { type: 'resource' }
  | null

type ConfirmAction =
  | { type: 'delete-task'; task: WorkspaceTask }
  | { type: 'delete-note'; note: WorkspaceNote }
  | { type: 'delete-resource'; resource: WorkspaceResource }
  | { type: 'complete' }
  | { type: 'reopen' }
  | null

type Banner = {
  tone: 'error' | 'success' | 'info'
  message: string
} | null

const TAB_META: Record<
  WorkspaceTab,
  { label: string; icon: typeof FolderKanban }
> = {
  overview: { label: 'Overview', icon: FolderKanban },
  tasks: { label: 'Tasks', icon: ListTodo },
  notes: { label: 'Notes', icon: FileText },
  resources: { label: 'Resources', icon: Link2 },
  activity: { label: 'Activity', icon: Activity },
}

function ConfirmMessage({ children }: { children: ReactNode }) {
  return <p className="text-sm leading-6 text-body">{children}</p>
}

export function WorkspaceDetail({
  workspaceId,
  tab,
  onTabChange,
}: {
  workspaceId: string
  tab: WorkspaceTab
  onTabChange: (tab: WorkspaceTab) => void
}) {
  const [state, setState] = useState<DetailState>({ status: 'loading' })
  const [reloadToken, setReloadToken] = useState(0)

  const [modal, setModal] = useState<EditorModal>(null)
  const [confirm, setConfirm] = useState<ConfirmAction>(null)
  const [confirmPending, setConfirmPending] = useState(false)
  const [confirmError, setConfirmError] = useState<string | null>(null)
  const [banner, setBanner] = useState<Banner>(null)
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null)
  const [loadingMoreActivity, setLoadingMoreActivity] = useState(false)
  const [activityLoadError, setActivityLoadError] = useState<string | null>(
    null,
  )

  useEffect(() => {
    let cancelled = false

    Promise.all([
      getWorkspace(workspaceId),
      listWorkspaceTasks(workspaceId),
      listWorkspaceNotes(workspaceId),
      listWorkspaceResources(workspaceId),
      listWorkspaceActivity(workspaceId, { limit: 50 }),
    ])
      .then(
        ([
          workspaceResponse,
          tasksResponse,
          notesResponse,
          resourcesResponse,
          activityResponse,
        ]) => {
          if (cancelled) {
            return
          }
          setState({
            status: 'ready',
            bundle: {
              workspace: workspaceResponse.workspace,
              tasks: tasksResponse.tasks,
              notes: notesResponse.notes,
              resources: resourcesResponse.resources,
              activity: activityResponse,
            },
          })
        },
      )
      .catch((error: unknown) => {
        if (!cancelled) {
          setState({
            status: 'error',
            message: formatApiError(
              error,
              'Could not load this workspace. Please try again.',
            ),
          })
        }
      })

    return () => {
      cancelled = true
    }
  }, [workspaceId, reloadToken])

  const refreshMeta = async () => {
    try {
      const [workspaceResponse, activityResponse] = await Promise.all([
        getWorkspace(workspaceId),
        listWorkspaceActivity(workspaceId, { limit: 50 }),
      ])
      setState((previous) =>
        previous.status === 'ready'
          ? {
              status: 'ready',
              bundle: {
                ...previous.bundle,
                workspace: workspaceResponse.workspace,
                activity: activityResponse,
              },
            }
          : previous,
      )
      setActivityLoadError(null)
    } catch {
      return
    }
  }

  const handleMutationError = (error: unknown, fallback: string) => {
    if (
      error instanceof ApiRequestError &&
      error.code === 'workspace_completed'
    ) {
      setBanner({
        tone: 'error',
        message: formatApiError(error, fallback),
      })
      setReloadToken((token) => token + 1)
      return
    }
    setBanner({ tone: 'error', message: formatApiError(error, fallback) })
  }

  if (state.status === 'loading') {
    return (
      <div className="space-y-5">
        <a
          href="#/workspaces"
          className={buttonClasses('ghost', 'sm', '-ml-2')}
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          All workspaces
        </a>
        <div className="rounded-none border border-line bg-card/75 p-6 sm:p-8">
          <p
            role="status"
            className="flex items-center gap-3 text-sm text-body"
          >
            <LoaderCircle
              className="h-5 w-5 animate-spin text-accent"
              aria-hidden="true"
            />
            Loading workspace…
          </p>
          <div
            className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-3"
            aria-hidden="true"
          >
            <div className="h-40 animate-pulse rounded-none border border-line bg-panel/50 lg:col-span-2" />
            <div className="h-40 animate-pulse rounded-none border border-line bg-panel/50" />
          </div>
        </div>
      </div>
    )
  }

  if (state.status === 'error') {
    return (
      <div className="mx-auto max-w-xl space-y-5 py-4">
        <a
          href="#/workspaces"
          className={buttonClasses('ghost', 'sm', '-ml-2')}
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          All workspaces
        </a>
        <div className="rounded-none border border-line bg-card/75 p-6 sm:p-8">
          <span className="flex h-12 w-12 items-center justify-center rounded-none border border-[#9a5b3f]/30 bg-[#9a5b3f]/10 text-[#7e432c]">
            <FolderKanban className="h-6 w-6" aria-hidden="true" />
          </span>
          <h1 className="mt-5 font-display text-2xl font-bold text-strong">
            Workspace unavailable
          </h1>
          <p className="mt-2 text-sm leading-6 text-body">{state.message}</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Button
              size="sm"
              onClick={() => {
                setState({ status: 'loading' })
                setReloadToken((token) => token + 1)
              }}
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Try again
            </Button>
            <a href="#/workspaces" className={buttonClasses('secondary', 'sm')}>
              Back to workspaces
            </a>
          </div>
        </div>
      </div>
    )
  }

  const bundle = state.bundle
  const workspace = bundle.workspace
  const readOnly = workspace.status === 'completed'
  const isOwner = workspace.role === 'owner'
  const statusMeta = WORKSPACE_STATUS_META[workspace.status]
  const roleMeta = workspace.role ? WORKSPACE_ROLE_META[workspace.role] : null
  const other = workspace.other_participant

  const tabCounts: Partial<Record<WorkspaceTab, number>> = {
    tasks: bundle.tasks.length,
    notes: bundle.notes.length,
    resources: bundle.resources.length,
  }

  const openModal = (next: Exclude<EditorModal, null>) => {
    if (readOnly) {
      return
    }
    setBanner(null)
    setModal(next)
  }

  const openConfirm = (next: Exclude<ConfirmAction, null>) => {
    setConfirmError(null)
    setConfirm(next)
  }

  const handleStatusChange = async (
    task: WorkspaceTask,
    status: WorkspaceTaskStatus,
  ) => {
    if (readOnly || busyTaskId || task.status === status) {
      return
    }
    setBusyTaskId(task.id)
    setBanner(null)
    try {
      const response = await updateWorkspaceTask(workspaceId, task.id, {
        status,
      })
      setState((previous) =>
        previous.status === 'ready'
          ? {
              status: 'ready',
              bundle: {
                ...previous.bundle,
                tasks: previous.bundle.tasks.map((item) =>
                  item.id === response.task.id ? response.task : item,
                ),
              },
            }
          : previous,
      )
      await refreshMeta()
    } catch (error: unknown) {
      handleMutationError(error, 'Could not update the task status.')
    } finally {
      setBusyTaskId(null)
    }
  }

  const handleTaskSaved = (saved: WorkspaceTask) => {
    const isNew = !bundle.tasks.some((task) => task.id === saved.id)
    setState((previous) =>
      previous.status === 'ready'
        ? {
            status: 'ready',
            bundle: {
              ...previous.bundle,
              tasks: isNew
                ? [...previous.bundle.tasks, saved]
                : previous.bundle.tasks.map((task) =>
                    task.id === saved.id ? saved : task,
                  ),
            },
          }
        : previous,
    )
    setModal(null)
    setBanner({
      tone: 'success',
      message: isNew ? 'Task added to the board.' : 'Task updated.',
    })
    void refreshMeta()
  }

  const handleNoteSaved = (saved: WorkspaceNote) => {
    const isNew = !bundle.notes.some((note) => note.id === saved.id)
    setState((previous) =>
      previous.status === 'ready'
        ? {
            status: 'ready',
            bundle: {
              ...previous.bundle,
              notes: isNew
                ? [saved, ...previous.bundle.notes]
                : previous.bundle.notes.map((note) =>
                    note.id === saved.id ? saved : note,
                  ),
            },
          }
        : previous,
    )
    setModal(null)
    setBanner({
      tone: 'success',
      message: isNew ? 'Note added.' : 'Note updated.',
    })
    void refreshMeta()
  }

  const handleResourceSaved = (saved: WorkspaceResource) => {
    setState((previous) =>
      previous.status === 'ready'
        ? {
            status: 'ready',
            bundle: {
              ...previous.bundle,
              resources: [saved, ...previous.bundle.resources],
            },
          }
        : previous,
    )
    setModal(null)
    setBanner({ tone: 'success', message: 'Resource added.' })
    void refreshMeta()
  }

  const handleSettingsSaved = (saved: WorkspaceDetailData) => {
    setState((previous) =>
      previous.status === 'ready'
        ? { status: 'ready', bundle: { ...previous.bundle, workspace: saved } }
        : previous,
    )
    setModal(null)
    setBanner({ tone: 'success', message: 'Workspace details updated.' })
    void refreshMeta()
  }

  const handleConfirm = async () => {
    if (!confirm || confirmPending) {
      return
    }
    const action = confirm
    setConfirmPending(true)
    setConfirmError(null)
    setBanner(null)

    try {
      if (action.type === 'delete-task') {
        await deleteWorkspaceTask(workspaceId, action.task.id)
        setState((previous) =>
          previous.status === 'ready'
            ? {
                status: 'ready',
                bundle: {
                  ...previous.bundle,
                  tasks: previous.bundle.tasks.filter(
                    (task) => task.id !== action.task.id,
                  ),
                },
              }
            : previous,
        )
        setConfirm(null)
        setBanner({ tone: 'success', message: 'Task deleted.' })
        void refreshMeta()
      } else if (action.type === 'delete-note') {
        await deleteWorkspaceNote(workspaceId, action.note.id)
        setState((previous) =>
          previous.status === 'ready'
            ? {
                status: 'ready',
                bundle: {
                  ...previous.bundle,
                  notes: previous.bundle.notes.filter(
                    (note) => note.id !== action.note.id,
                  ),
                },
              }
            : previous,
        )
        setConfirm(null)
        setBanner({ tone: 'success', message: 'Note deleted.' })
        void refreshMeta()
      } else if (action.type === 'delete-resource') {
        await deleteWorkspaceResource(workspaceId, action.resource.id)
        setState((previous) =>
          previous.status === 'ready'
            ? {
                status: 'ready',
                bundle: {
                  ...previous.bundle,
                  resources: previous.bundle.resources.filter(
                    (resource) => resource.id !== action.resource.id,
                  ),
                },
              }
            : previous,
        )
        setConfirm(null)
        setBanner({ tone: 'success', message: 'Resource removed.' })
        void refreshMeta()
      } else {
        const nextStatus = action.type === 'complete' ? 'completed' : 'active'
        const response = await updateWorkspace(workspaceId, {
          status: nextStatus,
        })
        setState((previous) =>
          previous.status === 'ready'
            ? {
                status: 'ready',
                bundle: { ...previous.bundle, workspace: response.workspace },
              }
            : previous,
        )
        setConfirm(null)
        setBanner({
          tone: 'success',
          message:
            nextStatus === 'completed'
              ? 'Workspace marked completed. It is now read-only.'
              : 'Workspace reopened. Members can edit again.',
        })
        await refreshMeta()
      }
    } catch (error: unknown) {
      setConfirmError(
        formatApiError(
          error,
          'Could not complete this action. Please try again.',
        ),
      )
      if (
        error instanceof ApiRequestError &&
        error.code === 'workspace_completed'
      ) {
        setConfirm(null)
        setReloadToken((token) => token + 1)
      }
    } finally {
      setConfirmPending(false)
    }
  }

  const handleLoadMoreActivity = async () => {
    if (
      loadingMoreActivity ||
      !bundle.activity.has_more ||
      !bundle.activity.next_cursor
    ) {
      return
    }
    setLoadingMoreActivity(true)
    setActivityLoadError(null)
    try {
      const response = await listWorkspaceActivity(workspaceId, {
        limit: 50,
        before_created_at: bundle.activity.next_cursor.before_created_at,
        before_id: bundle.activity.next_cursor.before_id,
      })
      setState((previous) => {
        if (previous.status !== 'ready') {
          return previous
        }
        const seen = new Set(
          previous.bundle.activity.activity.map((item) => item.id),
        )
        const merged = [
          ...previous.bundle.activity.activity,
          ...response.activity.filter((item) => !seen.has(item.id)),
        ]
        return {
          status: 'ready',
          bundle: {
            ...previous.bundle,
            activity: {
              activity: merged,
              count: merged.length,
              has_more: response.has_more,
              next_cursor: response.next_cursor,
            },
          },
        }
      })
    } catch (error: unknown) {
      setActivityLoadError(
        formatApiError(
          error,
          'Could not load older activity. Please try again.',
        ),
      )
    } finally {
      setLoadingMoreActivity(false)
    }
  }

  let confirmTitle = ''
  let confirmLabel = ''
  let confirmTone: 'primary' | 'danger' = 'primary'
  let confirmMessage: ReactNode = null
  if (confirm?.type === 'delete-task') {
    confirmTitle = 'Delete task?'
    confirmLabel = 'Delete task'
    confirmTone = 'danger'
    confirmMessage = (
      <ConfirmMessage>
        Delete{' '}
        <span className="font-semibold text-strong">
          “{confirm.task.title}”
        </span>
        ? It will be removed for both members and cannot be undone.
      </ConfirmMessage>
    )
  } else if (confirm?.type === 'delete-note') {
    confirmTitle = 'Delete note?'
    confirmLabel = 'Delete note'
    confirmTone = 'danger'
    confirmMessage = (
      <ConfirmMessage>
        Delete this note by{' '}
        <span className="font-semibold text-strong">
          {confirm.note.created_by_profile?.display_name ?? 'a member'}
        </span>
        ? This cannot be undone.
      </ConfirmMessage>
    )
  } else if (confirm?.type === 'delete-resource') {
    confirmTitle = 'Remove resource?'
    confirmLabel = 'Remove resource'
    confirmTone = 'danger'
    confirmMessage = (
      <ConfirmMessage>
        Remove{' '}
        <span className="font-semibold text-strong">
          “{confirm.resource.title}”
        </span>{' '}
        from shared resources? The link itself will not be affected.
      </ConfirmMessage>
    )
  } else if (confirm?.type === 'complete') {
    confirmTitle = 'Mark workspace completed?'
    confirmLabel = 'Mark completed'
    confirmMessage = (
      <ConfirmMessage>
        This workspace becomes read-only for both members. Tasks, notes,
        resources, and workspace details cannot be changed until you reopen it.
      </ConfirmMessage>
    )
  } else if (confirm?.type === 'reopen') {
    confirmTitle = 'Reopen workspace?'
    confirmLabel = 'Reopen workspace'
    confirmMessage = (
      <ConfirmMessage>
        Both members will be able to add and edit tasks, notes, resources, and
        workspace details again.
      </ConfirmMessage>
    )
  }

  return (
    <div className="space-y-6">
      <div>
        <a
          href="#/workspaces"
          className={buttonClasses('ghost', 'sm', '-ml-2')}
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          All workspaces
        </a>
      </div>

      {banner && (
        <AlertBanner tone={banner.tone} onDismiss={() => setBanner(null)}>
          {banner.message}
        </AlertBanner>
      )}

      <header className="border-b border-line pb-8">
        <div className="flex flex-col gap-5 xl:flex-row xl:items-start xl:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-none border px-2.5 py-1 text-[0.66rem] font-semibold tracking-[0.1em] uppercase ${statusMeta.badgeClasses}`}
              >
                <span
                  aria-hidden="true"
                  className={`h-1.5 w-1.5 rounded-none ${statusMeta.dotClasses}`}
                />
                {statusMeta.label}
              </span>
              {roleMeta && (
                <span
                  className={`inline-flex items-center rounded-none border px-2.5 py-1 text-[0.66rem] font-semibold tracking-[0.08em] uppercase ${roleMeta.badgeClasses}`}
                >
                  You are {isOwner ? 'the owner' : 'a member'}
                </span>
              )}
              <span className="inline-flex items-center gap-1.5 text-xs text-muted">
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                Updated {formatRelativeTime(workspace.updated_at)}
              </span>
            </div>

            <h1 className="mt-5 font-display text-[clamp(2.6rem,4.8vw,4rem)] leading-[0.98] font-normal tracking-[-0.025em] break-words text-strong">
              {workspace.name}
            </h1>
            {workspace.description && (
              <p className="mt-4 max-w-3xl text-base leading-7 break-words text-body">
                {workspace.description}
              </p>
            )}

            <div className="mt-5 flex min-w-0 items-center gap-2.5 text-sm">
              {other ? (
                <Avatar
                  name={other.display_name}
                  community={other.communities[0]}
                  size="sm"
                />
              ) : (
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-none border border-line bg-panel/60 text-muted">
                  <FolderKanban className="h-4 w-4" aria-hidden="true" />
                </span>
              )}
              <p className="min-w-0 text-muted">
                With{' '}
                <span className="font-medium text-strong">
                  {other?.display_name ?? 'your collaborator'}
                </span>
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap xl:shrink-0">
            {isOwner && !readOnly && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => openConfirm({ type: 'complete' })}
              >
                <Check className="h-4 w-4" aria-hidden="true" />
                Mark completed
              </Button>
            )}
            {isOwner && readOnly && (
              <Button size="sm" onClick={() => openConfirm({ type: 'reopen' })}>
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                Reopen workspace
              </Button>
            )}
            <Button
              size="sm"
              variant="secondary"
              disabled={readOnly}
              title={
                readOnly
                  ? isOwner
                    ? 'Reopen the workspace to edit its details.'
                    : 'Ask the workspace owner to reopen the workspace.'
                  : undefined
              }
              onClick={() => openModal({ type: 'edit-workspace' })}
            >
              <Pencil className="h-4 w-4" aria-hidden="true" />
              Edit details
            </Button>
          </div>
        </div>

        {readOnly && (
          <AlertBanner tone="info" className="mt-5">
            {isOwner
              ? 'This workspace is completed and read-only. Reopen it to edit details, tasks, notes, or resources.'
              : 'This workspace is completed and read-only. Ask the workspace owner to reopen it before making changes.'}
          </AlertBanner>
        )}
      </header>

      <div className="scrollbar-none -mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <div
          role="tablist"
          aria-label="Workspace sections"
          className="inline-flex min-w-max items-center gap-1 rounded-none border border-line bg-card/70 p-1.5"
        >
          {WORKSPACE_TABS.map((value) => {
            const meta = TAB_META[value]
            const Icon = meta.icon
            const isSelected = tab === value
            const count = tabCounts[value]
            return (
              <button
                key={value}
                id={`workspace-tab-${value}`}
                type="button"
                role="tab"
                aria-selected={isSelected}
                aria-controls={`workspace-panel-${value}`}
                onClick={() => {
                  setBanner(null)
                  onTabChange(value)
                }}
                className={`inline-flex min-h-11 items-center gap-2 rounded-none px-3.5 text-sm font-semibold transition-colors sm:px-4 ${
                  isSelected
                    ? 'bg-action text-accent-fg '
                    : 'text-body hover:bg-panel/70 hover:text-strong'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                {meta.label}
                {typeof count === 'number' && count > 0 && (
                  <span
                    className={`inline-flex h-5 min-w-5 items-center justify-center rounded-none px-1.5 text-[0.68rem] font-semibold tabular-nums ${
                      isSelected
                        ? 'bg-line-strong text-accent-fg'
                        : 'bg-elevated text-body'
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            )
          })}
        </div>
      </div>

      <div
        id={`workspace-panel-${tab}`}
        role="tabpanel"
        aria-labelledby={`workspace-tab-${tab}`}
        tabIndex={-1}
        className="outline-none"
      >
        {tab === 'overview' && (
          <WorkspaceOverviewTab workspace={workspace} onGoToTab={onTabChange} />
        )}
        {tab === 'tasks' && (
          <WorkspaceTasksTab
            tasks={bundle.tasks}
            readOnly={readOnly}
            busyTaskId={busyTaskId}
            onAddTask={(defaultStatus) =>
              openModal({ type: 'task', task: null, defaultStatus })
            }
            onEditTask={(task) =>
              openModal({ type: 'task', task, defaultStatus: task.status })
            }
            onDeleteTask={(task) => openConfirm({ type: 'delete-task', task })}
            onStatusChange={handleStatusChange}
          />
        )}
        {tab === 'notes' && (
          <WorkspaceNotesTab
            notes={bundle.notes}
            readOnly={readOnly}
            busyNoteId={null}
            onAddNote={() => openModal({ type: 'note', note: null })}
            onEditNote={(note) => openModal({ type: 'note', note })}
            onDeleteNote={(note) => openConfirm({ type: 'delete-note', note })}
          />
        )}
        {tab === 'resources' && (
          <WorkspaceResourcesTab
            resources={bundle.resources}
            readOnly={readOnly}
            busyResourceId={null}
            onAddResource={() => openModal({ type: 'resource' })}
            onDeleteResource={(resource) =>
              openConfirm({ type: 'delete-resource', resource })
            }
          />
        )}
        {tab === 'activity' && (
          <WorkspaceActivityTab
            activity={bundle.activity.activity}
            hasMore={bundle.activity.has_more}
            loadingMore={loadingMoreActivity}
            loadError={activityLoadError}
            onLoadMore={handleLoadMoreActivity}
          />
        )}
      </div>

      {modal?.type === 'edit-workspace' && (
        <WorkspaceSettingsModal
          workspace={workspace}
          onClose={() => setModal(null)}
          onSaved={handleSettingsSaved}
        />
      )}

      {modal?.type === 'task' && (
        <TaskEditorModal
          workspaceId={workspaceId}
          members={workspace.members}
          task={modal.task}
          defaultStatus={modal.defaultStatus}
          onClose={() => setModal(null)}
          onSaved={handleTaskSaved}
        />
      )}

      {modal?.type === 'note' && (
        <NoteEditorModal
          workspaceId={workspaceId}
          note={modal.note}
          onClose={() => setModal(null)}
          onSaved={handleNoteSaved}
        />
      )}

      {modal?.type === 'resource' && (
        <ResourceEditorModal
          workspaceId={workspaceId}
          onClose={() => setModal(null)}
          onSaved={handleResourceSaved}
        />
      )}

      {confirm && (
        <ConfirmDialog
          title={confirmTitle}
          message={confirmMessage}
          confirmLabel={confirmLabel}
          tone={confirmTone}
          pending={confirmPending}
          error={confirmError}
          onConfirm={handleConfirm}
          onClose={() => {
            if (!confirmPending) {
              setConfirm(null)
              setConfirmError(null)
            }
          }}
        />
      )}
    </div>
  )
}
