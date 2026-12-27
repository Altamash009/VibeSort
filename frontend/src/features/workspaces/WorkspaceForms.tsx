import { useState } from 'react'
import type { FormEvent } from 'react'
import {
  ArrowUpRight,
  FolderKanban,
  LoaderCircle,
  Lock,
  UsersRound,
} from 'lucide-react'
import {
  ApiRequestError,
  createWorkspace,
  createWorkspaceNote,
  createWorkspaceResource,
  createWorkspaceTask,
  formatApiError,
  getConversationWorkspace,
  updateWorkspace,
  updateWorkspaceNote,
  updateWorkspaceTask,
} from '../../api'
import { AlertBanner } from '../../components/AlertBanner'
import { Avatar } from '../../components/Avatar'
import { Button } from '../../components/Button'
import { FieldError } from '../../components/FieldError'
import { Modal } from '../../components/Modal'
import {
  FIELD_COUNTER_CLASSES,
  FIELD_HINT_CLASSES,
  FIELD_LABEL_CLASSES,
  selectClasses,
  textAreaClasses,
  textInputClasses,
} from '../../lib/formStyles'
import {
  TASK_PRIORITY_META,
  TASK_STATUS_META,
  WORKSPACE_LIMITS,
  WORKSPACE_TASK_PRIORITIES,
  WORKSPACE_TASK_STATUSES,
  isValidResourceUrl,
} from '../../lib/workspaces'
import type {
  Conversation,
  WorkspaceDetail,
  WorkspaceNote,
  WorkspaceResource,
  WorkspaceTask,
  WorkspaceTaskPriority,
  WorkspaceTaskStatus,
} from '../../types'

function counterClasses(length: number, maximum: number): string {
  return `${FIELD_COUNTER_CLASSES} ${length > maximum ? 'text-[#7e432c]' : ''}`.trim()
}

function ServerError({ message }: { message: string | null }) {
  if (!message) {
    return null
  }
  return <AlertBanner tone="error">{message}</AlertBanner>
}

export function CreateWorkspaceModal({
  conversations,
  initialConversationId = null,
  lockConversation = false,
  onClose,
  onCreated,
}: {
  conversations: Conversation[]
  initialConversationId?: string | null
  lockConversation?: boolean
  onClose: () => void
  onCreated: (workspace: WorkspaceDetail) => void
}) {
  const [selectedId, setSelectedId] = useState(
    initialConversationId ?? conversations[0]?.id ?? '',
  )
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [objective, setObjective] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [serverError, setServerError] = useState<string | null>(null)
  const [existingWorkspaceId, setExistingWorkspaceId] = useState<string | null>(
    null,
  )
  const [submitting, setSubmitting] = useState(false)

  const selectedConversation = conversations.find(
    (conversation) => conversation.id === selectedId,
  )
  const other = selectedConversation?.other_participant ?? null

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (submitting) {
      return
    }
    const nextErrors: Record<string, string> = {}
    const cleanedName = name.trim()
    const cleanedDescription = description.trim()
    const cleanedObjective = objective.trim()

    if (!selectedConversation) {
      nextErrors.conversation = 'Choose a conversation for this workspace.'
    }
    if (!cleanedName) {
      nextErrors.name = 'Workspace name is required.'
    } else if (cleanedName.length > WORKSPACE_LIMITS.name) {
      nextErrors.name = `Keep the name to ${WORKSPACE_LIMITS.name} characters or fewer.`
    }
    if (cleanedDescription.length > WORKSPACE_LIMITS.description) {
      nextErrors.description = `Keep the description to ${WORKSPACE_LIMITS.description} characters or fewer.`
    }
    if (cleanedObjective.length > WORKSPACE_LIMITS.objective) {
      nextErrors.objective = `Keep the objective to ${WORKSPACE_LIMITS.objective} characters or fewer.`
    }
    setErrors(nextErrors)
    setServerError(null)
    setExistingWorkspaceId(null)
    if (Object.keys(nextErrors).length > 0 || !selectedConversation) {
      return
    }

    setSubmitting(true)
    try {
      const response = await createWorkspace({
        conversation_id: selectedConversation.id,
        name: cleanedName,
        description: cleanedDescription,
        objective: cleanedObjective,
      })
      onCreated(response.workspace)
    } catch (error: unknown) {
      if (
        error instanceof ApiRequestError &&
        error.code === 'workspace_exists'
      ) {
        try {
          const workspaceResponse = await getConversationWorkspace(
            selectedConversation.id,
          )
          setExistingWorkspaceId(workspaceResponse.workspace?.id ?? null)
        } catch {
          setExistingWorkspaceId(null)
        }
      }
      setServerError(
        formatApiError(
          error,
          'Could not create the workspace. Please try again.',
        ),
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Modal
      title="Create workspace"
      description="Turn a conversation into a shared space for tasks, notes, and resources."
      onClose={onClose}
      closeDisabled={submitting}
      initialFocusId="workspace-create-name"
      footer={
        conversations.length > 0 ? (
          <>
            <Button
              variant="secondary"
              size="sm"
              onClick={onClose}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="create-workspace-form"
              size="sm"
              disabled={submitting}
            >
              {submitting && (
                <LoaderCircle
                  className="h-4 w-4 animate-spin"
                  aria-hidden="true"
                />
              )}
              {submitting ? 'Creating…' : 'Create workspace'}
            </Button>
          </>
        ) : (
          <Button variant="secondary" size="sm" onClick={onClose}>
            Close
          </Button>
        )
      }
    >
      {conversations.length === 0 ? (
        <div className="space-y-4">
          <AlertBanner tone="info">
            Workspaces grow out of existing conversations. Start a direct
            message with someone from Discover first, then return here to create
            a workspace together.
          </AlertBanner>
          <a
            href="#/discover"
            onClick={onClose}
            className="inline-flex min-h-11 items-center gap-2 rounded-none bg-action px-5 text-sm font-semibold text-accent-fg transition-colors hover:bg-action-hover"
          >
            Go to Discover
            <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
          </a>
        </div>
      ) : (
        <form
          id="create-workspace-form"
          onSubmit={handleSubmit}
          noValidate
          className="space-y-5"
        >
          <ServerError message={serverError} />
          {existingWorkspaceId && (
            <a
              href={`#/workspaces/${existingWorkspaceId}`}
              onClick={onClose}
              className="inline-flex min-h-11 items-center gap-2 rounded-none border border-accent/30 bg-accent/10 px-4 text-sm font-semibold text-[#7e432c] transition-colors hover:bg-accent/15"
            >
              <FolderKanban className="h-4 w-4" aria-hidden="true" />
              Open existing workspace
            </a>
          )}

          {lockConversation && selectedConversation ? (
            <div className="rounded-none border border-line bg-panel/60 px-4 py-3">
              <p className="text-xs font-semibold tracking-[0.14em] text-muted uppercase">
                Conversation
              </p>
              <div className="mt-2 flex min-w-0 items-center gap-3">
                {other && (
                  <Avatar
                    name={other.display_name}
                    community={other.communities[0]}
                    size="sm"
                  />
                )}
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-strong">
                    You and {other?.display_name ?? 'your collaborator'}
                  </p>
                  <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted">
                    <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    Private workspace · both participants become members
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <div>
              <label
                htmlFor="workspace-create-conversation"
                className={FIELD_LABEL_CLASSES}
              >
                Conversation
              </label>
              <select
                id="workspace-create-conversation"
                value={selectedId}
                onChange={(event) => {
                  setSelectedId(event.target.value)
                  setServerError(null)
                  setExistingWorkspaceId(null)
                  setErrors((previous) => {
                    if (!('conversation' in previous)) {
                      return previous
                    }
                    const next = { ...previous }
                    delete next.conversation
                    return next
                  })
                }}
                aria-invalid={Boolean(errors.conversation)}
                aria-describedby={
                  errors.conversation
                    ? 'workspace-create-conversation-error'
                    : undefined
                }
                className={selectClasses(Boolean(errors.conversation))}
              >
                {conversations.map((conversation) => (
                  <option key={conversation.id} value={conversation.id}>
                    {conversation.other_participant?.display_name ??
                      'Unknown participant'}
                  </option>
                ))}
              </select>
              <FieldError
                id="workspace-create-conversation-error"
                message={errors.conversation}
              />
              {other && (
                <p className={FIELD_HINT_CLASSES}>
                  {other.display_name} and you will be added automatically. You
                  will be the workspace owner.
                </p>
              )}
            </div>
          )}

          <div>
            <div className="flex items-center justify-between gap-3">
              <label
                htmlFor="workspace-create-name"
                className={FIELD_LABEL_CLASSES}
              >
                Workspace name
              </label>
              <span
                className={counterClasses(
                  name.trim().length,
                  WORKSPACE_LIMITS.name,
                )}
              >
                {name.trim().length}/{WORKSPACE_LIMITS.name}
              </span>
            </div>
            <input
              id="workspace-create-name"
              type="text"
              value={name}
              onChange={(event) => {
                setName(event.target.value)
                setServerError(null)
                setExistingWorkspaceId(null)
                setErrors((previous) => {
                  if (!('name' in previous)) {
                    return previous
                  }
                  const next = { ...previous }
                  delete next.name
                  return next
                })
              }}
              placeholder="e.g. VibeSort launch squad"
              autoComplete="off"
              aria-invalid={Boolean(errors.name)}
              aria-describedby={
                errors.name ? 'workspace-create-name-error' : undefined
              }
              className={textInputClasses(Boolean(errors.name), 'mt-2')}
            />
            <FieldError
              id="workspace-create-name-error"
              message={errors.name}
            />
          </div>

          <div>
            <div className="flex items-center justify-between gap-3">
              <label
                htmlFor="workspace-create-description"
                className={FIELD_LABEL_CLASSES}
              >
                Description{' '}
                <span className="font-normal text-muted">(optional)</span>
              </label>
              <span
                className={counterClasses(
                  description.trim().length,
                  WORKSPACE_LIMITS.description,
                )}
              >
                {description.trim().length}/{WORKSPACE_LIMITS.description}
              </span>
            </div>
            <textarea
              id="workspace-create-description"
              rows={3}
              value={description}
              onChange={(event) => {
                setDescription(event.target.value)
                setServerError(null)
                setExistingWorkspaceId(null)
                setErrors((previous) => {
                  if (!('description' in previous)) {
                    return previous
                  }
                  const next = { ...previous }
                  delete next.description
                  return next
                })
              }}
              placeholder="What are you building together?"
              aria-invalid={Boolean(errors.description)}
              aria-describedby={
                errors.description
                  ? 'workspace-create-description-error'
                  : undefined
              }
              className={textAreaClasses(
                Boolean(errors.description),
                'mt-2 min-h-24',
              )}
            />
            <FieldError
              id="workspace-create-description-error"
              message={errors.description}
            />
          </div>

          <div>
            <div className="flex items-center justify-between gap-3">
              <label
                htmlFor="workspace-create-objective"
                className={FIELD_LABEL_CLASSES}
              >
                Shared objective{' '}
                <span className="font-normal text-muted">(optional)</span>
              </label>
              <span
                className={counterClasses(
                  objective.trim().length,
                  WORKSPACE_LIMITS.objective,
                )}
              >
                {objective.trim().length}/{WORKSPACE_LIMITS.objective}
              </span>
            </div>
            <textarea
              id="workspace-create-objective"
              rows={3}
              value={objective}
              onChange={(event) => {
                setObjective(event.target.value)
                setServerError(null)
                setExistingWorkspaceId(null)
                setErrors((previous) => {
                  if (!('objective' in previous)) {
                    return previous
                  }
                  const next = { ...previous }
                  delete next.objective
                  return next
                })
              }}
              placeholder="e.g. Ship a working prototype by the end of the month."
              aria-invalid={Boolean(errors.objective)}
              aria-describedby={
                errors.objective
                  ? 'workspace-create-objective-error'
                  : undefined
              }
              className={textAreaClasses(
                Boolean(errors.objective),
                'mt-2 min-h-24',
              )}
            />
            <FieldError
              id="workspace-create-objective-error"
              message={errors.objective}
            />
          </div>
        </form>
      )}
    </Modal>
  )
}

export function WorkspaceSettingsModal({
  workspace,
  onClose,
  onSaved,
}: {
  workspace: WorkspaceDetail
  onClose: () => void
  onSaved: (workspace: WorkspaceDetail) => void
}) {
  const [name, setName] = useState(workspace.name)
  const [description, setDescription] = useState(workspace.description)
  const [objective, setObjective] = useState(workspace.objective)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [serverError, setServerError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (submitting) {
      return
    }
    const cleanedName = name.trim()
    const cleanedDescription = description.trim()
    const cleanedObjective = objective.trim()
    const nextErrors: Record<string, string> = {}
    if (!cleanedName) {
      nextErrors.name = 'Workspace name is required.'
    } else if (cleanedName.length > WORKSPACE_LIMITS.name) {
      nextErrors.name = `Keep the name to ${WORKSPACE_LIMITS.name} characters or fewer.`
    }
    if (cleanedDescription.length > WORKSPACE_LIMITS.description) {
      nextErrors.description = `Keep the description to ${WORKSPACE_LIMITS.description} characters or fewer.`
    }
    if (cleanedObjective.length > WORKSPACE_LIMITS.objective) {
      nextErrors.objective = `Keep the objective to ${WORKSPACE_LIMITS.objective} characters or fewer.`
    }
    setErrors(nextErrors)
    setServerError(null)
    if (Object.keys(nextErrors).length > 0) {
      return
    }
    setSubmitting(true)
    try {
      const response = await updateWorkspace(workspace.id, {
        name: cleanedName,
        description: cleanedDescription,
        objective: cleanedObjective,
      })
      onSaved(response.workspace)
    } catch (error: unknown) {
      setServerError(
        formatApiError(
          error,
          'Could not save workspace details. Please try again.',
        ),
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Modal
      title="Edit workspace details"
      description="Keep the name, description, and shared objective clear for both members."
      onClose={onClose}
      closeDisabled={submitting}
      initialFocusId="workspace-edit-name"
      footer={
        <>
          <Button
            variant="secondary"
            size="sm"
            onClick={onClose}
            disabled={submitting}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            form="edit-workspace-form"
            size="sm"
            disabled={submitting}
          >
            {submitting && (
              <LoaderCircle
                className="h-4 w-4 animate-spin"
                aria-hidden="true"
              />
            )}
            {submitting ? 'Saving…' : 'Save changes'}
          </Button>
        </>
      }
    >
      <form
        id="edit-workspace-form"
        onSubmit={handleSubmit}
        noValidate
        className="space-y-5"
      >
        <ServerError message={serverError} />
        <div>
          <div className="flex items-center justify-between gap-3">
            <label
              htmlFor="workspace-edit-name"
              className={FIELD_LABEL_CLASSES}
            >
              Workspace name
            </label>
            <span
              className={counterClasses(
                name.trim().length,
                WORKSPACE_LIMITS.name,
              )}
            >
              {name.trim().length}/{WORKSPACE_LIMITS.name}
            </span>
          </div>
          <input
            id="workspace-edit-name"
            type="text"
            value={name}
            onChange={(event) => {
              setName(event.target.value)
              setServerError(null)
              setErrors((previous) => {
                if (!('name' in previous)) {
                  return previous
                }
                const next = { ...previous }
                delete next.name
                return next
              })
            }}
            aria-invalid={Boolean(errors.name)}
            aria-describedby={
              errors.name ? 'workspace-edit-name-error' : undefined
            }
            className={textInputClasses(Boolean(errors.name), 'mt-2')}
          />
          <FieldError id="workspace-edit-name-error" message={errors.name} />
        </div>
        <div>
          <div className="flex items-center justify-between gap-3">
            <label
              htmlFor="workspace-edit-description"
              className={FIELD_LABEL_CLASSES}
            >
              Description
            </label>
            <span
              className={counterClasses(
                description.trim().length,
                WORKSPACE_LIMITS.description,
              )}
            >
              {description.trim().length}/{WORKSPACE_LIMITS.description}
            </span>
          </div>
          <textarea
            id="workspace-edit-description"
            rows={3}
            value={description}
            onChange={(event) => {
              setDescription(event.target.value)
              setServerError(null)
              setErrors((previous) => {
                if (!('description' in previous)) {
                  return previous
                }
                const next = { ...previous }
                delete next.description
                return next
              })
            }}
            placeholder="What are you building together?"
            aria-invalid={Boolean(errors.description)}
            aria-describedby={
              errors.description
                ? 'workspace-edit-description-error'
                : undefined
            }
            className={textAreaClasses(
              Boolean(errors.description),
              'mt-2 min-h-24',
            )}
          />
          <FieldError
            id="workspace-edit-description-error"
            message={errors.description}
          />
        </div>
        <div>
          <div className="flex items-center justify-between gap-3">
            <label
              htmlFor="workspace-edit-objective"
              className={FIELD_LABEL_CLASSES}
            >
              Shared objective
            </label>
            <span
              className={counterClasses(
                objective.trim().length,
                WORKSPACE_LIMITS.objective,
              )}
            >
              {objective.trim().length}/{WORKSPACE_LIMITS.objective}
            </span>
          </div>
          <textarea
            id="workspace-edit-objective"
            rows={3}
            value={objective}
            onChange={(event) => {
              setObjective(event.target.value)
              setServerError(null)
              setErrors((previous) => {
                if (!('objective' in previous)) {
                  return previous
                }
                const next = { ...previous }
                delete next.objective
                return next
              })
            }}
            placeholder="What does success look like for this collaboration?"
            aria-invalid={Boolean(errors.objective)}
            aria-describedby={
              errors.objective ? 'workspace-edit-objective-error' : undefined
            }
            className={textAreaClasses(
              Boolean(errors.objective),
              'mt-2 min-h-24',
            )}
          />
          <FieldError
            id="workspace-edit-objective-error"
            message={errors.objective}
          />
        </div>
      </form>
    </Modal>
  )
}

export function TaskEditorModal({
  workspaceId,
  members,
  task = null,
  defaultStatus = 'todo',
  onClose,
  onSaved,
}: {
  workspaceId: string
  members: WorkspaceDetail['members']
  task?: WorkspaceTask | null
  defaultStatus?: WorkspaceTaskStatus
  onClose: () => void
  onSaved: (task: WorkspaceTask) => void
}) {
  const isEditing = task !== null
  const [title, setTitle] = useState(task?.title ?? '')
  const [description, setDescription] = useState(task?.description ?? '')
  const [status, setStatus] = useState<WorkspaceTaskStatus>(
    task?.status ?? defaultStatus,
  )
  const [priority, setPriority] = useState<WorkspaceTaskPriority>(
    task?.priority ?? 'medium',
  )
  const [assignedTo, setAssignedTo] = useState(task?.assigned_to ?? '')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [serverError, setServerError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (submitting) {
      return
    }
    const cleanedTitle = title.trim()
    const cleanedDescription = description.trim()
    const nextErrors: Record<string, string> = {}
    if (!cleanedTitle) {
      nextErrors.title = 'Task title is required.'
    } else if (cleanedTitle.length > WORKSPACE_LIMITS.taskTitle) {
      nextErrors.title = `Keep the title to ${WORKSPACE_LIMITS.taskTitle} characters or fewer.`
    }
    if (cleanedDescription.length > WORKSPACE_LIMITS.taskDescription) {
      nextErrors.description = `Keep the description to ${WORKSPACE_LIMITS.taskDescription} characters or fewer.`
    }
    setErrors(nextErrors)
    setServerError(null)
    if (Object.keys(nextErrors).length > 0) {
      return
    }

    const payload = {
      title: cleanedTitle,
      description: cleanedDescription,
      status,
      priority,
      assigned_to: assignedTo || null,
    }
    setSubmitting(true)
    try {
      const response = isEditing
        ? await updateWorkspaceTask(workspaceId, task.id, payload)
        : await createWorkspaceTask(workspaceId, payload)
      onSaved(response.task)
    } catch (error: unknown) {
      setServerError(
        formatApiError(error, 'Could not save the task. Please try again.'),
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Modal
      title={isEditing ? 'Edit task' : 'New task'}
      description={
        isEditing
          ? 'Update the details, assignment, or status of this task.'
          : 'Add a clear next step for the workspace.'
      }
      onClose={onClose}
      closeDisabled={submitting}
      initialFocusId="task-title"
      footer={
        <>
          <Button
            variant="secondary"
            size="sm"
            onClick={onClose}
            disabled={submitting}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            form="task-editor-form"
            size="sm"
            disabled={submitting}
          >
            {submitting && (
              <LoaderCircle
                className="h-4 w-4 animate-spin"
                aria-hidden="true"
              />
            )}
            {submitting ? 'Saving…' : isEditing ? 'Save task' : 'Add task'}
          </Button>
        </>
      }
    >
      <form
        id="task-editor-form"
        onSubmit={handleSubmit}
        noValidate
        className="space-y-5"
      >
        <ServerError message={serverError} />
        <div>
          <div className="flex items-center justify-between gap-3">
            <label htmlFor="task-title" className={FIELD_LABEL_CLASSES}>
              Title
            </label>
            <span
              className={counterClasses(
                title.trim().length,
                WORKSPACE_LIMITS.taskTitle,
              )}
            >
              {title.trim().length}/{WORKSPACE_LIMITS.taskTitle}
            </span>
          </div>
          <input
            id="task-title"
            type="text"
            value={title}
            onChange={(event) => {
              setTitle(event.target.value)
              setServerError(null)
              setErrors((previous) => {
                if (!('title' in previous)) {
                  return previous
                }
                const next = { ...previous }
                delete next.title
                return next
              })
            }}
            placeholder="e.g. Draft the launch checklist"
            autoComplete="off"
            aria-invalid={Boolean(errors.title)}
            aria-describedby={errors.title ? 'task-title-error' : undefined}
            className={textInputClasses(Boolean(errors.title), 'mt-2')}
          />
          <FieldError id="task-title-error" message={errors.title} />
        </div>

        <div>
          <div className="flex items-center justify-between gap-3">
            <label htmlFor="task-description" className={FIELD_LABEL_CLASSES}>
              Description{' '}
              <span className="font-normal text-muted">(optional)</span>
            </label>
            <span
              className={counterClasses(
                description.trim().length,
                WORKSPACE_LIMITS.taskDescription,
              )}
            >
              {description.trim().length}/{WORKSPACE_LIMITS.taskDescription}
            </span>
          </div>
          <textarea
            id="task-description"
            rows={4}
            value={description}
            onChange={(event) => {
              setDescription(event.target.value)
              setServerError(null)
              setErrors((previous) => {
                if (!('description' in previous)) {
                  return previous
                }
                const next = { ...previous }
                delete next.description
                return next
              })
            }}
            placeholder="Add context, links, or acceptance criteria."
            aria-invalid={Boolean(errors.description)}
            aria-describedby={
              errors.description ? 'task-description-error' : undefined
            }
            className={textAreaClasses(
              Boolean(errors.description),
              'mt-2 min-h-28',
            )}
          />
          <FieldError
            id="task-description-error"
            message={errors.description}
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="task-status" className={FIELD_LABEL_CLASSES}>
              Status
            </label>
            <select
              id="task-status"
              value={status}
              onChange={(event) =>
                setStatus(event.target.value as WorkspaceTaskStatus)
              }
              className={selectClasses(false, 'mt-2')}
            >
              {WORKSPACE_TASK_STATUSES.map((value) => (
                <option key={value} value={value}>
                  {TASK_STATUS_META[value].label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="task-priority" className={FIELD_LABEL_CLASSES}>
              Priority
            </label>
            <select
              id="task-priority"
              value={priority}
              onChange={(event) =>
                setPriority(event.target.value as WorkspaceTaskPriority)
              }
              className={selectClasses(false, 'mt-2')}
            >
              {WORKSPACE_TASK_PRIORITIES.map((value) => (
                <option key={value} value={value}>
                  {TASK_PRIORITY_META[value].label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="task-assignee" className={FIELD_LABEL_CLASSES}>
            Assign to
          </label>
          <select
            id="task-assignee"
            value={assignedTo}
            onChange={(event) => setAssignedTo(event.target.value)}
            className={selectClasses(false, 'mt-2')}
          >
            <option value="">Unassigned</option>
            {members.map((member) => (
              <option key={member.user_id} value={member.user_id}>
                {member.profile?.display_name ?? 'Unknown member'}
                {member.role === 'owner' ? ' (Owner)' : ''}
              </option>
            ))}
          </select>
          <p className={FIELD_HINT_CLASSES}>
            <UsersRound
              className="mr-1 inline h-3.5 w-3.5"
              aria-hidden="true"
            />
            Only workspace members can be assigned.
          </p>
        </div>
      </form>
    </Modal>
  )
}

export function NoteEditorModal({
  workspaceId,
  note = null,
  onClose,
  onSaved,
}: {
  workspaceId: string
  note?: WorkspaceNote | null
  onClose: () => void
  onSaved: (note: WorkspaceNote) => void
}) {
  const isEditing = note !== null
  const [content, setContent] = useState(note?.content ?? '')
  const [error, setError] = useState<string | null>(null)
  const [serverError, setServerError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (submitting) {
      return
    }
    const cleaned = content.trim()
    if (!cleaned) {
      setError('Write something before saving the note.')
      return
    }
    if (cleaned.length > WORKSPACE_LIMITS.note) {
      setError(`Keep the note to ${WORKSPACE_LIMITS.note} characters or fewer.`)
      return
    }
    setError(null)
    setServerError(null)
    setSubmitting(true)
    try {
      const response = isEditing
        ? await updateWorkspaceNote(workspaceId, note.id, { content: cleaned })
        : await createWorkspaceNote(workspaceId, { content: cleaned })
      onSaved(response.note)
    } catch (caught: unknown) {
      setServerError(
        formatApiError(caught, 'Could not save the note. Please try again.'),
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Modal
      title={isEditing ? 'Edit note' : 'Add note'}
      description="Shared notes keep decisions and context in one place."
      onClose={onClose}
      closeDisabled={submitting}
      initialFocusId="note-content"
      footer={
        <>
          <Button
            variant="secondary"
            size="sm"
            onClick={onClose}
            disabled={submitting}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            form="note-editor-form"
            size="sm"
            disabled={submitting}
          >
            {submitting && (
              <LoaderCircle
                className="h-4 w-4 animate-spin"
                aria-hidden="true"
              />
            )}
            {submitting ? 'Saving…' : isEditing ? 'Save note' : 'Add note'}
          </Button>
        </>
      }
    >
      <form
        id="note-editor-form"
        onSubmit={handleSubmit}
        noValidate
        className="space-y-4"
      >
        <ServerError message={serverError} />
        <div>
          <div className="flex items-center justify-between gap-3">
            <label htmlFor="note-content" className={FIELD_LABEL_CLASSES}>
              Note
            </label>
            <span
              className={counterClasses(
                content.trim().length,
                WORKSPACE_LIMITS.note,
              )}
            >
              {content.trim().length}/{WORKSPACE_LIMITS.note}
            </span>
          </div>
          <textarea
            id="note-content"
            rows={8}
            value={content}
            onChange={(event) => {
              setContent(event.target.value)
              setError(null)
              setServerError(null)
            }}
            placeholder="Write a decision, idea, meeting recap, or next step…"
            aria-invalid={Boolean(error)}
            aria-describedby={error ? 'note-content-error' : undefined}
            className={textAreaClasses(Boolean(error), 'mt-2 min-h-44')}
          />
          <FieldError id="note-content-error" message={error ?? undefined} />
        </div>
      </form>
    </Modal>
  )
}

export function ResourceEditorModal({
  workspaceId,
  onClose,
  onSaved,
}: {
  workspaceId: string
  onClose: () => void
  onSaved: (resource: WorkspaceResource) => void
}) {
  const [title, setTitle] = useState('')
  const [url, setUrl] = useState('')
  const [description, setDescription] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [serverError, setServerError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (submitting) {
      return
    }
    const cleanedTitle = title.trim()
    const cleanedUrl = url.trim()
    const cleanedDescription = description.trim()
    const nextErrors: Record<string, string> = {}
    if (!cleanedTitle) {
      nextErrors.title = 'Resource title is required.'
    } else if (cleanedTitle.length > WORKSPACE_LIMITS.resourceTitle) {
      nextErrors.title = `Keep the title to ${WORKSPACE_LIMITS.resourceTitle} characters or fewer.`
    }
    if (!cleanedUrl) {
      nextErrors.url = 'Resource URL is required.'
    } else if (!isValidResourceUrl(cleanedUrl)) {
      nextErrors.url =
        'Enter a valid http:// or https:// link without spaces or credentials.'
    }
    if (cleanedDescription.length > WORKSPACE_LIMITS.resourceDescription) {
      nextErrors.description = `Keep the description to ${WORKSPACE_LIMITS.resourceDescription} characters or fewer.`
    }
    setErrors(nextErrors)
    setServerError(null)
    if (Object.keys(nextErrors).length > 0) {
      return
    }
    setSubmitting(true)
    try {
      const response = await createWorkspaceResource(workspaceId, {
        title: cleanedTitle,
        url: cleanedUrl,
        description: cleanedDescription,
      })
      onSaved(response.resource)
    } catch (error: unknown) {
      setServerError(
        formatApiError(error, 'Could not add the resource. Please try again.'),
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Modal
      title="Add resource"
      description="Share a link to a document, repository, design, or reference."
      onClose={onClose}
      closeDisabled={submitting}
      initialFocusId="resource-title"
      footer={
        <>
          <Button
            variant="secondary"
            size="sm"
            onClick={onClose}
            disabled={submitting}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            form="resource-editor-form"
            size="sm"
            disabled={submitting}
          >
            {submitting && (
              <LoaderCircle
                className="h-4 w-4 animate-spin"
                aria-hidden="true"
              />
            )}
            {submitting ? 'Adding…' : 'Add resource'}
          </Button>
        </>
      }
    >
      <form
        id="resource-editor-form"
        onSubmit={handleSubmit}
        noValidate
        className="space-y-5"
      >
        <ServerError message={serverError} />
        <div>
          <label htmlFor="resource-title" className={FIELD_LABEL_CLASSES}>
            Title
          </label>
          <input
            id="resource-title"
            type="text"
            value={title}
            onChange={(event) => {
              setTitle(event.target.value)
              setServerError(null)
              setErrors((previous) => {
                if (!('title' in previous)) {
                  return previous
                }
                const next = { ...previous }
                delete next.title
                return next
              })
            }}
            placeholder="e.g. Product brief"
            autoComplete="off"
            aria-invalid={Boolean(errors.title)}
            aria-describedby={errors.title ? 'resource-title-error' : undefined}
            className={textInputClasses(Boolean(errors.title), 'mt-2')}
          />
          <FieldError id="resource-title-error" message={errors.title} />
        </div>

        <div>
          <label htmlFor="resource-url" className={FIELD_LABEL_CLASSES}>
            URL
          </label>
          <input
            id="resource-url"
            type="url"
            inputMode="url"
            value={url}
            onChange={(event) => {
              setUrl(event.target.value)
              setServerError(null)
              setErrors((previous) => {
                if (!('url' in previous)) {
                  return previous
                }
                const next = { ...previous }
                delete next.url
                return next
              })
            }}
            placeholder="https://example.com/brief"
            autoComplete="url"
            aria-invalid={Boolean(errors.url)}
            aria-describedby={
              errors.url ? 'resource-url-error' : 'resource-url-hint'
            }
            className={textInputClasses(Boolean(errors.url), 'mt-2')}
          />
          <FieldError id="resource-url-error" message={errors.url} />
          {!errors.url && (
            <p id="resource-url-hint" className={FIELD_HINT_CLASSES}>
              Only http and https links are accepted. File uploads are not
              supported.
            </p>
          )}
        </div>

        <div>
          <div className="flex items-center justify-between gap-3">
            <label
              htmlFor="resource-description"
              className={FIELD_LABEL_CLASSES}
            >
              Description{' '}
              <span className="font-normal text-muted">(optional)</span>
            </label>
            <span
              className={counterClasses(
                description.trim().length,
                WORKSPACE_LIMITS.resourceDescription,
              )}
            >
              {description.trim().length}/{WORKSPACE_LIMITS.resourceDescription}
            </span>
          </div>
          <textarea
            id="resource-description"
            rows={3}
            value={description}
            onChange={(event) => {
              setDescription(event.target.value)
              setServerError(null)
              setErrors((previous) => {
                if (!('description' in previous)) {
                  return previous
                }
                const next = { ...previous }
                delete next.description
                return next
              })
            }}
            placeholder="Why is this link useful for the workspace?"
            aria-invalid={Boolean(errors.description)}
            aria-describedby={
              errors.description ? 'resource-description-error' : undefined
            }
            className={textAreaClasses(
              Boolean(errors.description),
              'mt-2 min-h-24',
            )}
          />
          <FieldError
            id="resource-description-error"
            message={errors.description}
          />
        </div>
      </form>
    </Modal>
  )
}
