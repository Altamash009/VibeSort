import {
  ArrowRight,
  Check,
  Clock,
  ExternalLink,
  FileText,
  Globe,
  Link2,
  ListTodo,
  LoaderCircle,
  Lock,
  Pencil,
  Plus,
  Target,
  Trash2,
  UserRound,
  UsersRound,
} from 'lucide-react'
import { AlertBanner } from '../../components/AlertBanner'
import { Avatar } from '../../components/Avatar'
import { Button } from '../../components/Button'
import {
  TASK_PRIORITY_META,
  TASK_STATUS_META,
  WORKSPACE_ROLE_META,
  WORKSPACE_TASK_STATUSES,
  formatRelativeTime,
  formatWorkspaceDate,
  formatWorkspaceDateTime,
  formatWorkspaceShortDate,
  resourceHostname,
} from '../../lib/workspaces'
import type { WorkspaceTab } from '../../lib/workspaces'
import type {
  WorkspaceActivity,
  WorkspaceDetail,
  WorkspaceNote,
  WorkspaceResource,
  WorkspaceTask,
  WorkspaceTaskStatus,
} from '../../types'
import { WorkspaceActivityList } from './WorkspaceActivityList'
import { WorkspaceAiPanel } from './WorkspaceAiPanel'

export function WorkspaceOverviewTab({
  workspace,
  onGoToTab,
}: {
  workspace: WorkspaceDetail
  onGoToTab: (tab: WorkspaceTab) => void
}) {
  const counts = workspace.task_counts
  const members = workspace.members

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="min-w-0 space-y-5 lg:col-span-2">
          <section className="rounded-none border border-line-strong bg-panel/70 p-5 sm:p-6">
            <div className="flex items-center gap-2 text-xs font-semibold tracking-[0.16em] text-[#7e432c] uppercase">
              <Target className="h-4 w-4" aria-hidden="true" />
              Shared objective
            </div>
            {workspace.objective ? (
              <p className="mt-3 text-base leading-7 break-words whitespace-pre-wrap text-strong">
                {workspace.objective}
              </p>
            ) : (
              <p className="mt-3 text-sm leading-6 text-muted">
                No shared objective has been written yet. Use “Edit details” to
                describe what success looks like for this workspace.
              </p>
            )}
          </section>

          <section className="rounded-none border border-line bg-card/75 p-5 sm:p-6">
            <h3 className="font-display text-lg font-bold text-strong">
              About this workspace
            </h3>
            {workspace.description ? (
              <p className="mt-3 text-sm leading-7 break-words whitespace-pre-wrap text-body">
                {workspace.description}
              </p>
            ) : (
              <p className="mt-3 text-sm leading-6 text-muted">
                No description yet. Add a short summary so both members know
                what you are working on.
              </p>
            )}
            <dl className="mt-5 grid grid-cols-1 gap-3 border-t border-line pt-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs text-muted">Created</dt>
                <dd className="mt-0.5 font-medium text-strong">
                  {formatWorkspaceDate(workspace.created_at)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Last updated</dt>
                <dd className="mt-0.5 font-medium text-strong">
                  {formatRelativeTime(workspace.updated_at)}
                </dd>
              </div>
            </dl>
          </section>

          <section className="rounded-none border border-line bg-card/75 p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="font-display text-lg font-bold text-strong">
                Recent activity
              </h3>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onGoToTab('activity')}
              >
                View all activity
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
            <div className="mt-4">
              <WorkspaceActivityList
                items={workspace.recent_activity.slice(0, 6)}
              />
            </div>
          </section>
        </div>

        <div className="min-w-0 space-y-5">
          <section className="rounded-none border border-line bg-card/75 p-5 sm:p-6">
            <div className="flex items-end justify-between gap-3">
              <div>
                <p className="text-xs font-semibold tracking-[0.14em] text-muted uppercase">
                  Task progress
                </p>
                <p className="mt-2 font-display text-4xl leading-none font-normal text-strong lining-nums tabular-nums">
                  {workspace.progress_percent}%
                </p>
              </div>
              <p className="pb-1 text-xs text-muted">
                {counts.done} of {counts.total} done
              </p>
            </div>
            <div
              role="progressbar"
              aria-label="Workspace task progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={workspace.progress_percent}
              className="mt-4 h-2.5 overflow-hidden rounded-none bg-elevated"
            >
              <div
                className="h-full rounded-none bg-accent transition-[width] duration-500"
                style={{ width: `${workspace.progress_percent}%` }}
              />
            </div>

            <div className="mt-5 grid grid-cols-1 gap-2">
              {WORKSPACE_TASK_STATUSES.map((status) => {
                const meta = TASK_STATUS_META[status]
                return (
                  <div
                    key={status}
                    className="flex items-center justify-between gap-3 rounded-none border border-line bg-panel/60 px-3.5 py-2.5"
                  >
                    <span className="flex items-center gap-2 text-sm text-body">
                      <span
                        aria-hidden="true"
                        className={`h-2 w-2 rounded-none ${meta.columnDot}`}
                      />
                      {meta.label}
                    </span>
                    <span className="text-sm font-semibold text-strong tabular-nums">
                      {counts[status]}
                    </span>
                  </div>
                )
              })}
            </div>
            <Button
              variant="secondary"
              size="sm"
              className="mt-4 w-full"
              onClick={() => onGoToTab('tasks')}
            >
              <ListTodo className="h-4 w-4" aria-hidden="true" />
              Open task board
            </Button>
          </section>

          <section className="rounded-none border border-line bg-card/75 p-5 sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-display text-lg font-bold text-strong">
                Members
              </h3>
              <span className="inline-flex items-center gap-1.5 text-xs text-muted">
                <UsersRound className="h-3.5 w-3.5" aria-hidden="true" />
                {members.length} {members.length === 1 ? 'member' : 'members'}
              </span>
            </div>
            <ul className="mt-4 space-y-3">
              {members.map((member) => {
                const name = member.profile?.display_name ?? 'Unknown member'
                const roleMeta = WORKSPACE_ROLE_META[member.role]
                return (
                  <li
                    key={member.id}
                    className="flex min-w-0 items-center gap-3"
                  >
                    {member.profile ? (
                      <Avatar
                        name={name}
                        community={member.profile.communities[0]}
                        size="sm"
                      />
                    ) : (
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-none border border-line bg-panel/60 text-muted">
                        <UserRound className="h-4 w-4" aria-hidden="true" />
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-strong">
                        {name}
                      </p>
                      <p className="truncate text-xs text-muted">
                        {member.profile?.goals || 'Workspace collaborator'}
                      </p>
                    </div>
                    <span
                      className={`inline-flex shrink-0 items-center rounded-none border px-2.5 py-1 text-[0.64rem] font-semibold tracking-[0.08em] uppercase ${roleMeta.badgeClasses}`}
                    >
                      {roleMeta.label}
                    </span>
                  </li>
                )
              })}
            </ul>
            <p className="mt-4 flex items-start gap-2 border-t border-line pt-4 text-xs leading-5 text-muted">
              <Lock
                className="mt-0.5 h-3.5 w-3.5 shrink-0"
                aria-hidden="true"
              />
              Private workspace. Only these members can view or edit its
              content.
            </p>
          </section>
        </div>
      </div>

      <WorkspaceAiPanel
        key={workspace.id}
        workspace={workspace}
        onGoToTab={onGoToTab}
      />
    </div>
  )
}

function TaskCard({
  task,
  readOnly,
  busy,
  onEdit,
  onDelete,
  onStatusChange,
}: {
  task: WorkspaceTask
  readOnly: boolean
  busy: boolean
  onEdit: () => void
  onDelete: () => void
  onStatusChange: (status: WorkspaceTaskStatus) => void
}) {
  const priorityMeta = TASK_PRIORITY_META[task.priority]
  const statusMeta = TASK_STATUS_META[task.status]
  const assignee = task.assigned_to_profile

  return (
    <li className="rounded-none border border-line bg-card/90 p-4">
      <div className="flex items-start justify-between gap-2">
        <span
          className={`inline-flex items-center gap-1.5 rounded-none border px-2.5 py-1 text-[0.64rem] font-semibold tracking-[0.08em] uppercase ${priorityMeta.badgeClasses}`}
        >
          <span
            aria-hidden="true"
            className={`h-1.5 w-1.5 rounded-none ${priorityMeta.dotClasses}`}
          />
          {priorityMeta.label} priority
        </span>
        {!readOnly && (
          <div className="flex shrink-0 items-center">
            <button
              type="button"
              onClick={onEdit}
              disabled={busy}
              aria-label={`Edit task: ${task.title}`}
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-none text-muted transition-colors hover:bg-panel/70 hover:text-strong disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Pencil className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onDelete}
              disabled={busy}
              aria-label={`Delete task: ${task.title}`}
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-none text-muted transition-colors hover:bg-[#9a5b3f]/10 hover:text-[#7e432c] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>

      <h4 className="mt-2 text-sm leading-6 font-semibold break-words text-strong">
        {task.title}
      </h4>
      {task.description && (
        <p className="mt-1.5 line-clamp-4 text-sm leading-6 break-words whitespace-pre-line text-body">
          {task.description}
        </p>
      )}

      <div className="mt-3 flex items-center gap-2 text-xs text-muted">
        {assignee ? (
          <>
            <Avatar
              name={assignee.display_name}
              community={assignee.communities[0]}
              size="sm"
              className="!h-6 !w-6 !text-[0.6rem]"
            />
            <span className="min-w-0 truncate">
              Assigned to{' '}
              <span className="font-medium text-body">
                {assignee.display_name}
              </span>
            </span>
          </>
        ) : (
          <>
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-none border border-dashed border-line-strong text-muted">
              <UserRound className="h-3 w-3" aria-hidden="true" />
            </span>
            <span>Unassigned</span>
          </>
        )}
      </div>

      {task.status === 'done' && task.completed_at && (
        <p className="mt-2 flex items-center gap-1.5 text-xs text-[#3f5239]">
          <Check className="h-3.5 w-3.5" aria-hidden="true" />
          Completed {formatWorkspaceShortDate(task.completed_at)}
        </p>
      )}

      <div className="mt-4 border-t border-line pt-3">
        {readOnly ? (
          <span
            className={`inline-flex items-center gap-1.5 rounded-none border px-2.5 py-1 text-xs font-semibold ${statusMeta.badgeClasses}`}
          >
            {statusMeta.label}
          </span>
        ) : (
          <label className="block">
            <span className="sr-only">Status for {task.title}</span>
            <select
              value={task.status}
              onChange={(event) =>
                onStatusChange(event.target.value as WorkspaceTaskStatus)
              }
              disabled={busy}
              aria-label={`Status for ${task.title}`}
              className="min-h-11 w-full cursor-pointer rounded-none border border-line bg-canvas/70 px-3 py-2 text-sm font-medium text-strong transition-colors hover:border-line-strong focus:border-accent/70 focus:ring-2 focus:ring-accent/20 focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
            >
              {WORKSPACE_TASK_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {TASK_STATUS_META[status].label}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
    </li>
  )
}

export function WorkspaceTasksTab({
  tasks,
  readOnly,
  busyTaskId,
  onAddTask,
  onEditTask,
  onDeleteTask,
  onStatusChange,
}: {
  tasks: WorkspaceTask[]
  readOnly: boolean
  busyTaskId: string | null
  onAddTask: (status: WorkspaceTaskStatus) => void
  onEditTask: (task: WorkspaceTask) => void
  onDeleteTask: (task: WorkspaceTask) => void
  onStatusChange: (task: WorkspaceTask, status: WorkspaceTaskStatus) => void
}) {
  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="font-display text-xl font-bold text-strong">
            Task board
          </h3>
          <p className="mt-1 text-sm leading-6 text-body">
            Track shared work across three simple stages. Update status from any
            task card.
          </p>
        </div>
        {!readOnly && (
          <Button size="sm" onClick={() => onAddTask('todo')}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add task
          </Button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        {WORKSPACE_TASK_STATUSES.map((status) => {
          const meta = TASK_STATUS_META[status]
          const columnTasks = tasks.filter((task) => task.status === status)
          return (
            <section
              key={status}
              aria-labelledby={`task-column-${status}`}
              className="min-w-0 rounded-none border border-line bg-panel/45 p-3.5 sm:p-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h4
                    id={`task-column-${status}`}
                    className="flex items-center gap-2 font-display text-base font-bold text-strong"
                  >
                    <span
                      aria-hidden="true"
                      className={`h-2 w-2 rounded-none ${meta.columnDot}`}
                    />
                    {meta.label}
                    <span
                      className={`inline-flex h-6 min-w-6 items-center justify-center rounded-none border px-1.5 text-xs font-semibold tabular-nums ${meta.countClasses}`}
                    >
                      {columnTasks.length}
                    </span>
                  </h4>
                  <p className="mt-1 text-xs text-muted">{meta.columnHint}</p>
                </div>
                {!readOnly && (
                  <button
                    type="button"
                    onClick={() => onAddTask(status)}
                    aria-label={`Add task to ${meta.label}`}
                    className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-none border border-line bg-panel/60 text-muted transition-colors hover:border-line-strong hover:text-strong"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </div>

              {columnTasks.length === 0 ? (
                <div className="mt-4 rounded-none border border-dashed border-line px-4 py-8 text-center">
                  <ListTodo
                    className="mx-auto h-5 w-5 text-muted/70"
                    aria-hidden="true"
                  />
                  <p className="mt-2 text-xs text-muted">
                    No tasks in {meta.label.toLowerCase()} yet.
                  </p>
                </div>
              ) : (
                <ul className="mt-4 space-y-3">
                  {columnTasks.map((task) => (
                    <TaskCard
                      key={task.id}
                      task={task}
                      readOnly={readOnly}
                      busy={busyTaskId === task.id}
                      onEdit={() => onEditTask(task)}
                      onDelete={() => onDeleteTask(task)}
                      onStatusChange={(nextStatus) =>
                        onStatusChange(task, nextStatus)
                      }
                    />
                  ))}
                </ul>
              )}
            </section>
          )
        })}
      </div>
    </div>
  )
}

export function WorkspaceNotesTab({
  notes,
  readOnly,
  busyNoteId,
  onAddNote,
  onEditNote,
  onDeleteNote,
}: {
  notes: WorkspaceNote[]
  readOnly: boolean
  busyNoteId: string | null
  onAddNote: () => void
  onEditNote: (note: WorkspaceNote) => void
  onDeleteNote: (note: WorkspaceNote) => void
}) {
  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="font-display text-xl font-bold text-strong">
            Shared notes
          </h3>
          <p className="mt-1 text-sm leading-6 text-body">
            Capture decisions, ideas, and context both members can revisit.
            Notes are plain text.
          </p>
        </div>
        {!readOnly && (
          <Button size="sm" onClick={onAddNote}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add note
          </Button>
        )}
      </div>

      {notes.length === 0 ? (
        <div className="rounded-none border border-dashed border-line bg-card/50 px-5 py-12 text-center">
          <FileText
            className="mx-auto h-8 w-8 text-muted/70"
            aria-hidden="true"
          />
          <h4 className="mt-4 font-display text-lg font-bold text-strong">
            No notes yet
          </h4>
          <p className="mx-auto mt-1 max-w-md text-sm leading-6 text-muted">
            {readOnly
              ? 'This workspace was completed before any notes were added.'
              : 'Write down the first decision, idea, or recap for your workspace.'}
          </p>
          {!readOnly && (
            <Button size="sm" className="mt-5" onClick={onAddNote}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add the first note
            </Button>
          )}
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {notes.map((note) => {
            const author =
              note.created_by_profile?.display_name ?? 'Unknown member'
            const community = note.created_by_profile?.communities[0]
            const edited = note.updated_at > note.created_at
            return (
              <li key={note.id} className="min-w-0">
                <article className="flex h-full flex-col rounded-none border border-line bg-card/75 p-5">
                  <p className="flex-1 text-sm leading-7 break-words whitespace-pre-wrap text-strong">
                    {note.content}
                  </p>
                  <div className="mt-5 flex items-center justify-between gap-3 border-t border-line pt-4">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <Avatar name={author} community={community} size="sm" />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-strong">
                          {author}
                        </p>
                        <p className="truncate text-[0.7rem] text-muted">
                          {edited ? 'Edited ' : 'Added '}
                          <time
                            dateTime={new Date(note.updated_at).toISOString()}
                            title={formatWorkspaceDateTime(note.updated_at)}
                          >
                            {formatRelativeTime(note.updated_at)}
                          </time>
                        </p>
                      </div>
                    </div>
                    {!readOnly && (
                      <div className="flex shrink-0 items-center">
                        <button
                          type="button"
                          onClick={() => onEditNote(note)}
                          disabled={busyNoteId === note.id}
                          aria-label={`Edit note by ${author}`}
                          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-none text-muted transition-colors hover:bg-panel/70 hover:text-strong disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <Pencil className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteNote(note)}
                          disabled={busyNoteId === note.id}
                          aria-label={`Delete note by ${author}`}
                          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-none text-muted transition-colors hover:bg-[#9a5b3f]/10 hover:text-[#7e432c] disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    )}
                  </div>
                </article>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

export function WorkspaceResourcesTab({
  resources,
  readOnly,
  busyResourceId,
  onAddResource,
  onDeleteResource,
}: {
  resources: WorkspaceResource[]
  readOnly: boolean
  busyResourceId: string | null
  onAddResource: () => void
  onDeleteResource: (resource: WorkspaceResource) => void
}) {
  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="font-display text-xl font-bold text-strong">
            Shared resources
          </h3>
          <p className="mt-1 text-sm leading-6 text-body">
            Links to docs, repositories, designs, and references. Only web links
            are supported — no file uploads.
          </p>
        </div>
        {!readOnly && (
          <Button size="sm" onClick={onAddResource}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add resource
          </Button>
        )}
      </div>

      {resources.length === 0 ? (
        <div className="rounded-none border border-dashed border-line bg-card/50 px-5 py-12 text-center">
          <Link2 className="mx-auto h-8 w-8 text-muted/70" aria-hidden="true" />
          <h4 className="mt-4 font-display text-lg font-bold text-strong">
            No resources yet
          </h4>
          <p className="mx-auto mt-1 max-w-md text-sm leading-6 text-muted">
            {readOnly
              ? 'This workspace was completed without any shared links.'
              : 'Share a link to a brief, repository, design, or any reference your collaborator needs.'}
          </p>
          {!readOnly && (
            <Button size="sm" className="mt-5" onClick={onAddResource}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add the first resource
            </Button>
          )}
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {resources.map((resource) => {
            const adder =
              resource.added_by_profile?.display_name ?? 'Unknown member'
            return (
              <li key={resource.id} className="min-w-0">
                <article className="flex h-full flex-col rounded-none border border-line bg-card/75 p-5">
                  <div className="flex items-start justify-between gap-3">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-none border border-accent/20 bg-accent/10 text-[#7e432c]">
                      <Globe className="h-5 w-5" aria-hidden="true" />
                    </span>
                    {!readOnly && (
                      <button
                        type="button"
                        onClick={() => onDeleteResource(resource)}
                        disabled={busyResourceId === resource.id}
                        aria-label={`Remove resource: ${resource.title}`}
                        className="-mt-1 -mr-1 inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-none text-muted transition-colors hover:bg-[#9a5b3f]/10 hover:text-[#7e432c] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>

                  <h4 className="mt-4 font-display text-lg leading-snug font-bold break-words text-strong">
                    <a
                      href={resource.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-start gap-1.5 rounded-none transition-colors hover:text-[#7e432c]"
                    >
                      <span className="break-words">{resource.title}</span>
                      <ExternalLink
                        className="mt-1.5 h-3.5 w-3.5 shrink-0"
                        aria-hidden="true"
                      />
                      <span className="sr-only">(opens in a new tab)</span>
                    </a>
                  </h4>
                  <p
                    className="mt-1.5 truncate text-xs text-accent"
                    title={resource.url}
                  >
                    {resourceHostname(resource.url)}
                  </p>
                  {resource.description && (
                    <p className="mt-3 flex-1 text-sm leading-6 break-words whitespace-pre-line text-body">
                      {resource.description}
                    </p>
                  )}

                  <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4 text-xs text-muted">
                    <span className="min-w-0 truncate">
                      Shared by{' '}
                      <span className="font-medium text-body">{adder}</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                      <time
                        dateTime={new Date(resource.created_at).toISOString()}
                        title={formatWorkspaceDateTime(resource.created_at)}
                      >
                        {formatRelativeTime(resource.created_at)}
                      </time>
                    </span>
                  </div>
                </article>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

export function WorkspaceActivityTab({
  activity,
  hasMore,
  loadingMore,
  loadError,
  onLoadMore,
}: {
  activity: WorkspaceActivity[]
  hasMore: boolean
  loadingMore: boolean
  loadError: string | null
  onLoadMore: () => void
}) {
  return (
    <div className="space-y-5">
      <div>
        <h3 className="font-display text-xl font-bold text-strong">Activity</h3>
        <p className="mt-1 text-sm leading-6 text-body">
          A shared history of workspace changes, newest first. Only members can
          see this activity.
        </p>
      </div>

      <section className="rounded-none border border-line bg-card/75 p-5 sm:p-6">
        <WorkspaceActivityList items={activity} />

        {loadError && (
          <div className="mt-4">
            <AlertBanner tone="error">{loadError}</AlertBanner>
          </div>
        )}

        {hasMore && (
          <div className="mt-5 flex justify-center border-t border-line pt-5">
            <Button
              variant="secondary"
              size="sm"
              onClick={onLoadMore}
              disabled={loadingMore}
            >
              {loadingMore && (
                <LoaderCircle
                  className="h-4 w-4 animate-spin"
                  aria-hidden="true"
                />
              )}
              {loadingMore ? 'Loading…' : 'Load older activity'}
            </Button>
          </div>
        )}
        {!hasMore && activity.length > 0 && (
          <p className="mt-5 border-t border-line pt-4 text-center text-xs text-muted">
            You have reached the beginning of this workspace’s history.
          </p>
        )}
      </section>

      <p className="flex items-center gap-2 text-xs text-muted">
        <Lock className="h-3.5 w-3.5" aria-hidden="true" />
        Activity is limited to workspace members.
      </p>
    </div>
  )
}
