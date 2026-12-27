import { useId, useState } from 'react'
import type { FormEvent } from 'react'
import {
  AlertCircle,
  BrainCircuit,
  ListTodo,
  LoaderCircle,
  MessageSquare,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  UserRound,
} from 'lucide-react'
import {
  formatApiError,
  listWorkspaceTasks,
  workspaceAssignment,
  workspaceAssistant,
  workspaceOverview,
  workspaceProgress,
  workspaceTaskPlan,
} from '../../api'
import { AlertBanner } from '../../components/AlertBanner'
import { Button } from '../../components/Button'
import { selectClasses } from '../../lib/formStyles'
import { TASK_PRIORITY_META } from '../../lib/workspaces'
import type { WorkspaceTab } from '../../lib/workspaces'
import type {
  WorkspaceAIAssignmentResponse,
  WorkspaceAIAssistantResponse,
  WorkspaceAIOverviewResponse,
  WorkspaceAIProgressResponse,
  WorkspaceAITaskPlanResponse,
  WorkspaceDetail,
  WorkspaceTask,
} from '../../types'

interface WorkspaceAiPanelProps {
  workspace: WorkspaceDetail
  onGoToTab: (tab: WorkspaceTab) => void
}

type AiMode = 'overview' | 'plan' | 'progress' | 'assign' | 'ask'

const MODES: ReadonlyArray<{ value: AiMode; label: string }> = [
  { value: 'overview', label: 'Overview' },
  { value: 'plan', label: 'Task ideas' },
  { value: 'progress', label: 'Progress check' },
  { value: 'assign', label: 'Assignment' },
  { value: 'ask', label: 'Ask' },
]

const EXAMPLE_QUESTIONS = [
  'What should we focus on next?',
  'Who has the most open tasks?',
  'What decisions are still unresolved?',
]

const SUITABILITY_CLASSES: Record<string, string> = {
  high: 'border-[#5f7355]/30 bg-[#5f7355]/10 text-[#3f5239]',
  medium: 'border-[#a67c3d]/30 bg-[#a67c3d]/10 text-[#7a5722]',
  low: 'border-line bg-panel/60 text-muted',
}

function RunButton({
  onClick,
  loading,
  hasResult,
  disabled,
  label,
  refreshLabel,
  busyLabel,
}: {
  onClick: () => void
  loading: boolean
  hasResult: boolean
  disabled?: boolean
  label: string
  refreshLabel: string
  busyLabel: string
}) {
  return (
    <Button
      size="sm"
      variant={hasResult ? 'secondary' : 'primary'}
      onClick={onClick}
      disabled={disabled || loading}
      className="w-full shrink-0 sm:w-auto"
    >
      {loading ? (
        <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
      ) : hasResult ? (
        <RefreshCw className="h-4 w-4" aria-hidden="true" />
      ) : (
        <Sparkles className="h-4 w-4" aria-hidden="true" />
      )}
      {loading ? busyLabel : hasResult ? refreshLabel : label}
    </Button>
  )
}

function ResultMeta({
  source,
  llmStatus,
  message,
}: {
  source: string
  llmStatus: string
  message: string | null
}) {
  const label =
    source === 'gemma'
      ? llmStatus === 'cached'
        ? 'Gemma · cached'
        : 'Gemma-grounded'
      : 'Deterministic signals'

  return (
    <div className="mt-5 flex flex-col gap-1.5 border-t border-line pt-4 text-xs leading-5 text-muted sm:flex-row sm:items-start sm:justify-between sm:gap-6">
      <span className="shrink-0">
        Source: <span className="font-semibold text-body">{label}</span>
      </span>
      {message && <span className="max-w-xl sm:text-right">{message}</span>}
    </div>
  )
}

function BulletList({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) {
    return null
  }

  return (
    <div>
      <h4 className="text-[0.64rem] font-semibold tracking-[0.16em] text-muted uppercase">
        {title}
      </h4>
      <ul className="mt-2.5 space-y-2">
        {items.map((item, index) => (
          <li
            key={`${item}-${index}`}
            className="flex gap-2.5 text-sm leading-6 text-body"
          >
            <span
              aria-hidden="true"
              className="mt-2.5 h-1 w-1 shrink-0 bg-accent"
            />
            <span>{item}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function ResultSkeleton({ label }: { label: string }) {
  return (
    <div
      role="status"
      className="mt-5 flex items-center gap-3 border border-line bg-panel/40 p-5 text-sm text-muted"
    >
      <LoaderCircle
        className="h-4 w-4 animate-spin text-accent"
        aria-hidden="true"
      />
      {label}
    </div>
  )
}

export function WorkspaceAiPanel({
  workspace,
  onGoToTab,
}: WorkspaceAiPanelProps) {
  const questionId = useId()
  const [mode, setMode] = useState<AiMode>('overview')
  const [loadingMode, setLoadingMode] = useState<AiMode | null>(null)
  const [errors, setErrors] = useState<Partial<Record<AiMode, string>>>({})

  const [overviewResult, setOverviewResult] =
    useState<WorkspaceAIOverviewResponse | null>(null)
  const [planResult, setPlanResult] =
    useState<WorkspaceAITaskPlanResponse | null>(null)
  const [progressResult, setProgressResult] =
    useState<WorkspaceAIProgressResponse | null>(null)
  const [assignmentResult, setAssignmentResult] =
    useState<WorkspaceAIAssignmentResponse | null>(null)

  const [tasks, setTasks] = useState<WorkspaceTask[] | null>(null)
  const [tasksLoading, setTasksLoading] = useState(false)
  const [tasksError, setTasksError] = useState<string | null>(null)
  const [assignmentTaskId, setAssignmentTaskId] = useState('')

  const [question, setQuestion] = useState('')
  const [turns, setTurns] = useState<
    Array<{ question: string; response: WorkspaceAIAssistantResponse }>
  >([])

  const isCompleted = workspace.status === 'completed'

  const clearError = (target: AiMode) => {
    setErrors((previous) => ({ ...previous, [target]: undefined }))
  }

  const setError = (target: AiMode, message: string) => {
    setErrors((previous) => ({ ...previous, [target]: message }))
  }

  const memberName = (memberId: string | null | undefined): string | null => {
    if (!memberId) {
      return null
    }
    return (
      workspace.members.find((member) => member.user_id === memberId)?.profile
        ?.display_name ?? null
    )
  }

  const generateOverview = async (refresh: boolean) => {
    setLoadingMode('overview')
    clearError('overview')
    try {
      const result = await workspaceOverview(workspace.id, refresh)
      setOverviewResult(result)
    } catch (error: unknown) {
      setError(
        'overview',
        formatApiError(error, 'Could not generate a workspace overview.'),
      )
    } finally {
      setLoadingMode(null)
    }
  }

  const generatePlan = async (refresh: boolean) => {
    setLoadingMode('plan')
    clearError('plan')
    try {
      const result = await workspaceTaskPlan(workspace.id, refresh)
      setPlanResult(result)
    } catch (error: unknown) {
      setError(
        'plan',
        formatApiError(error, 'Could not draft task suggestions.'),
      )
    } finally {
      setLoadingMode(null)
    }
  }

  const generateProgress = async (refresh: boolean) => {
    setLoadingMode('progress')
    clearError('progress')
    try {
      const result = await workspaceProgress(workspace.id, refresh)
      setProgressResult(result)
    } catch (error: unknown) {
      setError(
        'progress',
        formatApiError(error, 'Could not review workspace progress.'),
      )
    } finally {
      setLoadingMode(null)
    }
  }

  const loadAssignmentTasks = async () => {
    setTasksLoading(true)
    setTasksError(null)
    try {
      const response = await listWorkspaceTasks(workspace.id)
      setTasks(response.tasks)
      setAssignmentTaskId((current) => {
        if (current && response.tasks.some((task) => task.id === current)) {
          return current
        }
        return (
          response.tasks.find((task) => task.status !== 'done')?.id ??
          response.tasks[0]?.id ??
          ''
        )
      })
    } catch (error: unknown) {
      setTasksError(formatApiError(error, 'Could not load workspace tasks.'))
    } finally {
      setTasksLoading(false)
    }
  }

  const openAssignMode = () => {
    setMode('assign')
    if (tasks === null && !tasksLoading) {
      void loadAssignmentTasks()
    }
  }

  const generateAssignment = async (refresh: boolean) => {
    if (!assignmentTaskId) {
      return
    }
    setLoadingMode('assign')
    clearError('assign')
    try {
      const result = await workspaceAssignment(
        workspace.id,
        assignmentTaskId,
        refresh,
      )
      setAssignmentResult(result)
    } catch (error: unknown) {
      setError(
        'assign',
        formatApiError(error, 'Could not suggest an assignee.'),
      )
    } finally {
      setLoadingMode(null)
    }
  }

  const submitQuestion = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const trimmed = question.trim()
    if (!trimmed || loadingMode === 'ask') {
      return
    }

    const history = turns
      .flatMap((turn) => [
        { role: 'user', content: turn.question },
        { role: 'assistant', content: turn.response.answer },
      ])
      .slice(-6)

    setLoadingMode('ask')
    clearError('ask')
    try {
      const response = await workspaceAssistant(workspace.id, trimmed, history)
      setTurns((previous) => [...previous, { question: trimmed, response }])
      setQuestion('')
    } catch (error: unknown) {
      setError(
        'ask',
        formatApiError(error, 'Could not answer that workspace question.'),
      )
    } finally {
      setLoadingMode(null)
    }
  }

  const activeError = errors[mode]

  return (
    <section
      aria-labelledby="workspace-ai-heading"
      className="border border-line-strong bg-card"
    >
      <header className="border-b border-line p-5 sm:p-6">
        <div className="flex items-start gap-4">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center border border-accent/30 bg-accent/[0.08] text-accent">
            <BrainCircuit className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-[0.64rem] font-semibold tracking-[0.2em] text-accent uppercase">
              Workspace intelligence
            </p>
            <h3
              id="workspace-ai-heading"
              className="mt-2 font-display text-[clamp(1.9rem,3vw,2.6rem)] leading-none font-normal text-strong"
            >
              A second set of eyes on the work.
            </h3>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-body">
              Advisory suggestions grounded only in this workspace&rsquo;s
              recorded tasks, notes, resources, and activity. Nothing is
              created, assigned, or changed without you.
            </p>
          </div>
        </div>

        <div
          role="tablist"
          aria-label="Workspace intelligence modes"
          className="mt-5 flex flex-wrap gap-2"
        >
          {MODES.map((option) => {
            const isActive = mode === option.value
            return (
              <button
                key={option.value}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => {
                  if (option.value === 'assign') {
                    openAssignMode()
                  } else {
                    setMode(option.value)
                  }
                }}
                className={`inline-flex min-h-10 items-center gap-2 border px-3.5 text-xs font-semibold transition-colors ${
                  isActive
                    ? 'border-strong bg-strong text-canvas'
                    : 'border-line bg-transparent text-body hover:border-strong hover:bg-panel/60 hover:text-strong'
                }`}
              >
                {option.value === 'ask' && (
                  <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {option.label}
              </button>
            )
          })}
        </div>
      </header>

      <div
        role="tabpanel"
        aria-label={`${MODES.find((item) => item.value === mode)?.label ?? ''} panel`}
        className="p-5 sm:p-6"
      >
        {activeError && (
          <div className="mb-5">
            <AlertBanner tone="error">{activeError}</AlertBanner>
          </div>
        )}

        {mode === 'overview' && (
          <div>
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="max-w-2xl text-sm leading-6 text-body">
                Turn the recorded objective, tasks, and open questions into a
                concise shared brief.
              </p>
              <RunButton
                onClick={() => void generateOverview(Boolean(overviewResult))}
                loading={loadingMode === 'overview'}
                hasResult={Boolean(overviewResult)}
                label="Generate overview"
                refreshLabel="Refresh overview"
                busyLabel="Reading workspace…"
              />
            </div>

            {loadingMode === 'overview' && !overviewResult && (
              <ResultSkeleton label="Summarizing the workspace brief…" />
            )}

            {overviewResult && (
              <div className="mt-5 border border-line bg-panel/40 p-5 sm:p-6">
                <div className="space-y-5">
                  <div>
                    <h4 className="text-[0.64rem] font-semibold tracking-[0.16em] text-accent uppercase">
                      Project summary
                    </h4>
                    <p className="mt-2 text-sm leading-7 text-body">
                      {overviewResult.project_summary}
                    </p>
                  </div>

                  {overviewResult.objective_summary && (
                    <div className="border-l border-accent/50 pl-4">
                      <h4 className="text-[0.64rem] font-semibold tracking-[0.16em] text-muted uppercase">
                        Objective
                      </h4>
                      <p className="mt-2 text-sm leading-6 text-body">
                        {overviewResult.objective_summary}
                      </p>
                    </div>
                  )}

                  <div className="grid gap-6 md:grid-cols-2">
                    <BulletList
                      title="Suggested milestones"
                      items={overviewResult.suggested_milestones}
                    />
                    <BulletList
                      title="Collaboration considerations"
                      items={overviewResult.collaboration_considerations}
                    />
                    <BulletList title="Risks" items={overviewResult.risks} />
                    <BulletList
                      title="Missing information"
                      items={overviewResult.missing_information}
                    />
                  </div>
                </div>
                <ResultMeta
                  source={overviewResult.source}
                  llmStatus={overviewResult.llm_status}
                  message={overviewResult.message}
                />
              </div>
            )}
          </div>
        )}

        {mode === 'plan' && (
          <div>
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="max-w-2xl text-sm leading-6 text-body">
                Draft a short list of next tasks from the objective and current
                board. Proposals are for review only — add them yourself if they
                are useful.
              </p>
              <RunButton
                onClick={() => void generatePlan(Boolean(planResult))}
                loading={loadingMode === 'plan'}
                hasResult={Boolean(planResult)}
                disabled={isCompleted}
                label="Draft task ideas"
                refreshLabel="Refresh ideas"
                busyLabel="Drafting ideas…"
              />
            </div>

            {isCompleted && (
              <p className="mt-4 border border-line bg-panel/50 p-4 text-sm leading-6 text-muted">
                This workspace is completed and read-only. Reopen it from
                workspace settings before planning new tasks.
              </p>
            )}

            {loadingMode === 'plan' && !planResult && (
              <ResultSkeleton label="Looking for the next useful tasks…" />
            )}

            {planResult && (
              <div className="mt-5 border border-line bg-panel/40 p-5 sm:p-6">
                {planResult.tasks.length === 0 ? (
                  <p className="text-sm leading-6 text-body">
                    No additional task ideas were suggested. The current board
                    already covers the obvious next steps.
                  </p>
                ) : (
                  <ol className="divide-y divide-line">
                    {planResult.tasks.map((task, index) => {
                      const priority = TASK_PRIORITY_META[task.priority]
                      const assignee = memberName(task.suggested_assignee_id)
                      return (
                        <li
                          key={`${task.title}-${index}`}
                          className="py-4 first:pt-0 last:pb-0"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <h4 className="font-display text-xl leading-tight text-strong">
                              <span className="mr-2 font-body text-xs font-semibold text-muted">
                                {String(index + 1).padStart(2, '0')}
                              </span>
                              {task.title}
                            </h4>
                            <span
                              className={`inline-flex shrink-0 items-center border px-2.5 py-1 text-[0.62rem] font-semibold tracking-[0.08em] uppercase ${priority.badgeClasses}`}
                            >
                              {priority.label}
                            </span>
                          </div>
                          <p className="mt-2 text-sm leading-6 text-body">
                            {task.description}
                          </p>
                          <p className="mt-2 text-xs leading-5 text-muted">
                            <span className="font-semibold text-body">
                              Why:
                            </span>{' '}
                            {task.reason}
                            {assignee ? ` Suggested owner: ${assignee}.` : ''}
                          </p>
                        </li>
                      )
                    })}
                  </ol>
                )}

                <div className="mt-5 flex flex-wrap items-center gap-3">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => onGoToTab('tasks')}
                  >
                    <ListTodo className="h-4 w-4" aria-hidden="true" />
                    Open task board
                  </Button>
                  <p className="text-xs leading-5 text-muted">
                    {planResult.disclaimer}
                  </p>
                </div>
                <ResultMeta
                  source={planResult.source}
                  llmStatus={planResult.llm_status}
                  message={planResult.message}
                />
              </div>
            )}
          </div>
        )}

        {mode === 'progress' && (
          <div>
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="max-w-2xl text-sm leading-6 text-body">
                Review completion, workload balance, and potential bottlenecks
                from the recorded task board.
              </p>
              <RunButton
                onClick={() => void generateProgress(Boolean(progressResult))}
                loading={loadingMode === 'progress'}
                hasResult={Boolean(progressResult)}
                label="Review progress"
                refreshLabel="Refresh check"
                busyLabel="Checking progress…"
              />
            </div>

            {loadingMode === 'progress' && !progressResult && (
              <ResultSkeleton label="Reading tasks, priority, and workload…" />
            )}

            {progressResult && (
              <div className="mt-5 border border-line bg-panel/40 p-5 sm:p-6">
                <div className="grid grid-cols-2 gap-px border border-line bg-line sm:grid-cols-4">
                  {[
                    {
                      label: 'Completed',
                      value: `${progressResult.facts.completion_percent}%`,
                    },
                    {
                      label: 'Open tasks',
                      value: String(progressResult.facts.open_tasks),
                    },
                    {
                      label: 'In progress',
                      value: String(progressResult.facts.in_progress_tasks),
                    },
                    {
                      label: 'Unassigned open',
                      value: String(progressResult.facts.unassigned_open_tasks),
                    },
                  ].map((item) => (
                    <div key={item.label} className="bg-card p-4">
                      <p className="text-[0.6rem] font-semibold tracking-[0.14em] text-muted uppercase">
                        {item.label}
                      </p>
                      <p className="mt-2 font-display text-3xl leading-none text-strong">
                        {item.value}
                      </p>
                    </div>
                  ))}
                </div>

                <p className="mt-5 text-sm leading-7 text-body">
                  {progressResult.summary}
                </p>

                {progressResult.facts.workload.length > 0 && (
                  <div className="mt-5">
                    <h4 className="text-[0.64rem] font-semibold tracking-[0.16em] text-muted uppercase">
                      Workload
                    </h4>
                    <ul className="mt-2 divide-y divide-line border-y border-line">
                      {progressResult.facts.workload.map((item) => (
                        <li
                          key={item.user_id}
                          className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm"
                        >
                          <span className="font-medium text-strong">
                            {item.display_name}
                          </span>
                          <span className="text-xs text-muted">
                            {item.open} open · {item.in_progress} in progress
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="mt-5 grid gap-6 md:grid-cols-2">
                  <BulletList
                    title="Observations"
                    items={progressResult.observations}
                  />
                  <BulletList
                    title="Bottlenecks"
                    items={progressResult.bottlenecks}
                  />
                  <BulletList
                    title="Next steps"
                    items={progressResult.next_steps}
                  />
                </div>

                <p className="mt-5 border-l border-line-strong pl-4 text-xs leading-5 text-muted">
                  {progressResult.note}
                </p>
                <ResultMeta
                  source={progressResult.source}
                  llmStatus={progressResult.llm_status}
                  message={progressResult.message}
                />
              </div>
            )}
          </div>
        )}

        {mode === 'assign' && (
          <div>
            <p className="max-w-2xl text-sm leading-6 text-body">
              Pick an existing task to see who may be best placed to own it,
              based on declared skills and current workload. The task is not
              changed.
            </p>

            {tasksError && (
              <div className="mt-4">
                <AlertBanner tone="error">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span>{tasksError}</span>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => void loadAssignmentTasks()}
                    >
                      Try again
                    </Button>
                  </div>
                </AlertBanner>
              </div>
            )}

            <div className="mt-4 flex flex-col gap-4 lg:flex-row lg:items-end">
              <label className="block min-w-0 flex-1 text-[0.66rem] font-semibold tracking-[0.14em] text-strong uppercase">
                Task
                <select
                  value={assignmentTaskId}
                  onChange={(event) => {
                    setAssignmentTaskId(event.target.value)
                    setAssignmentResult(null)
                    clearError('assign')
                  }}
                  disabled={
                    tasksLoading ||
                    loadingMode === 'assign' ||
                    !tasks ||
                    tasks.length === 0
                  }
                  className={`${selectClasses(false)} mt-2 text-sm`}
                >
                  {tasksLoading ? (
                    <option value="">Loading tasks…</option>
                  ) : !tasks || tasks.length === 0 ? (
                    <option value="">No tasks in this workspace</option>
                  ) : (
                    tasks.map((task) => (
                      <option key={task.id} value={task.id}>
                        {task.title}
                        {task.status === 'done' ? ' (done)' : ''}
                      </option>
                    ))
                  )}
                </select>
              </label>

              <Button
                onClick={() =>
                  void generateAssignment(Boolean(assignmentResult))
                }
                disabled={
                  !assignmentTaskId || tasksLoading || loadingMode !== null
                }
                className="w-full shrink-0 lg:w-auto"
              >
                {loadingMode === 'assign' ? (
                  <LoaderCircle
                    className="h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                ) : assignmentResult ? (
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <UserRound className="h-4 w-4" aria-hidden="true" />
                )}
                {loadingMode === 'assign'
                  ? 'Weighing workload…'
                  : assignmentResult
                    ? 'Refresh suggestion'
                    : 'Suggest an assignee'}
              </Button>
            </div>

            {!tasksLoading && !tasksError && tasks && tasks.length === 0 && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border border-line bg-panel/50 p-4 text-sm leading-6 text-body">
                <span>
                  Add a task first, then return here for an assignment
                  suggestion.
                </span>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => onGoToTab('tasks')}
                >
                  Open task board
                </Button>
              </div>
            )}

            {loadingMode === 'assign' && !assignmentResult && (
              <ResultSkeleton label="Comparing task needs with member skills and workload…" />
            )}

            {assignmentResult && (
              <div className="mt-5 border border-line bg-panel/40 p-5 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-4">
                  <div className="min-w-0">
                    <p className="text-[0.64rem] font-semibold tracking-[0.16em] text-muted uppercase">
                      Task
                    </p>
                    <h4 className="mt-1 font-display text-2xl leading-tight text-strong">
                      {assignmentResult.task.title}
                    </h4>
                  </div>
                  <p className="text-xs leading-5 text-muted">
                    Current owner:{' '}
                    <span className="font-semibold text-body">
                      {assignmentResult.task.assignee_name ?? 'Unassigned'}
                    </span>
                  </p>
                </div>

                <div className="mt-4">
                  {assignmentResult.recommended_assignee_id ? (
                    <p className="text-sm leading-6 text-body">
                      Recommended:{' '}
                      <span className="font-semibold text-strong">
                        {assignmentResult.recommendations.find(
                          (item) =>
                            item.assignee_id ===
                            assignmentResult.recommended_assignee_id,
                        )?.assignee_name ??
                          memberName(
                            assignmentResult.recommended_assignee_id,
                          ) ??
                          'Team member'}
                      </span>
                      {assignmentResult.insufficient_information && (
                        <span className="text-muted">
                          {' '}
                          — limited information; treat as a starting point.
                        </span>
                      )}
                    </p>
                  ) : (
                    <p className="text-sm leading-6 text-body">
                      {assignmentResult.suggestion_message}
                    </p>
                  )}
                  {assignmentResult.insufficient_information && (
                    <p className="mt-2 text-xs leading-5 text-muted">
                      {assignmentResult.suggestion_message}
                    </p>
                  )}
                </div>

                {assignmentResult.recommendations.length > 0 && (
                  <ul className="mt-4 space-y-3">
                    {assignmentResult.recommendations.map((recommendation) => {
                      const name =
                        recommendation.assignee_name ??
                        memberName(recommendation.assignee_id) ??
                        'Team member'
                      return (
                        <li
                          key={recommendation.assignee_id}
                          className="border border-line bg-card/80 p-4"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <h5 className="font-display text-xl leading-none text-strong">
                              {name}
                            </h5>
                            <span
                              className={`border px-2.5 py-1 text-[0.6rem] font-semibold tracking-[0.1em] uppercase ${
                                SUITABILITY_CLASSES[
                                  recommendation.suitability
                                ] ?? SUITABILITY_CLASSES.low
                              }`}
                            >
                              {recommendation.suitability} suitability
                            </span>
                          </div>
                          {recommendation.reasons.length > 0 && (
                            <ul className="mt-3 space-y-1.5">
                              {recommendation.reasons.map((reason, index) => (
                                <li
                                  key={`${reason}-${index}`}
                                  className="flex gap-2.5 text-sm leading-6 text-body"
                                >
                                  <span
                                    aria-hidden="true"
                                    className="mt-2.5 h-1 w-1 shrink-0 bg-accent"
                                  />
                                  {reason}
                                </li>
                              ))}
                            </ul>
                          )}
                          {recommendation.considerations.length > 0 && (
                            <p className="mt-3 border-t border-line pt-2.5 text-xs leading-5 text-muted">
                              Consider:{' '}
                              {recommendation.considerations.join(' ')}
                            </p>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                )}

                <p className="mt-4 flex items-start gap-2 text-xs leading-5 text-muted">
                  <ShieldCheck
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent"
                    aria-hidden="true"
                  />
                  {assignmentResult.disclaimer}
                </p>
                <ResultMeta
                  source={assignmentResult.source}
                  llmStatus={assignmentResult.llm_status}
                  message={assignmentResult.message}
                />
              </div>
            )}
          </div>
        )}

        {mode === 'ask' && (
          <div>
            <p className="max-w-2xl text-sm leading-6 text-body">
              Ask a question about this workspace. Answers use only its recorded
              data and say so when the information is not there.
            </p>

            {turns.length > 0 && (
              <ol className="mt-5 space-y-4">
                {turns.map((turn, index) => (
                  <li
                    key={`${turn.question}-${index}`}
                    className="border border-line bg-panel/40 p-5"
                  >
                    <p className="text-sm font-semibold text-strong">
                      {turn.question}
                    </p>
                    <p className="mt-3 text-sm leading-7 whitespace-pre-wrap text-body">
                      {turn.response.answer}
                    </p>
                    {turn.response.grounded_in.length > 0 && (
                      <div className="mt-4 flex flex-wrap items-center gap-1.5">
                        <span className="mr-1 text-[0.6rem] font-semibold tracking-[0.14em] text-muted uppercase">
                          Grounded in
                        </span>
                        {turn.response.grounded_in.map((item) => (
                          <span
                            key={item}
                            className="border border-line bg-card px-2 py-0.5 text-[0.66rem] text-body"
                          >
                            {item}
                          </span>
                        ))}
                      </div>
                    )}
                    {turn.response.suggested_follow_up.length > 0 && (
                      <div className="mt-4 flex flex-wrap gap-2">
                        {turn.response.suggested_follow_up.map((followUp) => (
                          <button
                            key={followUp}
                            type="button"
                            onClick={() => setQuestion(followUp)}
                            className="inline-flex min-h-9 items-center border border-line px-3 py-1.5 text-left text-xs text-body transition-colors hover:border-strong hover:bg-card hover:text-strong"
                          >
                            {followUp}
                          </button>
                        ))}
                      </div>
                    )}
                    <ResultMeta
                      source={turn.response.source}
                      llmStatus={turn.response.llm_status}
                      message={turn.response.message}
                    />
                  </li>
                ))}
              </ol>
            )}

            {turns.length === 0 && (
              <div className="mt-5">
                <p className="text-[0.64rem] font-semibold tracking-[0.16em] text-muted uppercase">
                  Try asking
                </p>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {EXAMPLE_QUESTIONS.map((example) => (
                    <button
                      key={example}
                      type="button"
                      onClick={() => setQuestion(example)}
                      className="inline-flex min-h-10 items-center border border-line bg-transparent px-3.5 text-left text-xs font-medium text-body transition-colors hover:border-strong hover:bg-panel/60 hover:text-strong"
                    >
                      {example}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {loadingMode === 'ask' && (
              <ResultSkeleton label="Reading the workspace for an answer…" />
            )}

            <form onSubmit={submitQuestion} className="mt-5">
              <label
                htmlFor={questionId}
                className="block text-[0.66rem] font-semibold tracking-[0.14em] text-strong uppercase"
              >
                Your question
              </label>
              <textarea
                id={questionId}
                value={question}
                onChange={(event) => {
                  setQuestion(event.target.value)
                  clearError('ask')
                }}
                rows={3}
                maxLength={500}
                disabled={loadingMode === 'ask'}
                placeholder="For example: What should we focus on next?"
                className="mt-2 min-h-24 w-full resize-y border border-line bg-canvas/70 px-4 py-3 text-sm leading-6 text-strong transition-colors placeholder:text-muted/80 focus:border-accent focus:ring-2 focus:ring-accent/15 focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
              />
              <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs leading-5 text-muted">
                  {question.length} / 500 · never share sensitive data in a
                  workspace question
                </p>
                <Button
                  type="submit"
                  size="sm"
                  disabled={!question.trim() || loadingMode === 'ask'}
                  className="w-full shrink-0 sm:w-auto"
                >
                  {loadingMode === 'ask' ? (
                    <LoaderCircle
                      className="h-4 w-4 animate-spin"
                      aria-hidden="true"
                    />
                  ) : (
                    <Send className="h-4 w-4" aria-hidden="true" />
                  )}
                  {loadingMode === 'ask' ? 'Thinking…' : 'Ask workspace'}
                </Button>
              </div>
            </form>

            <p className="mt-5 flex items-start gap-2 border-t border-line pt-4 text-xs leading-5 text-muted">
              <AlertCircle
                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent"
                aria-hidden="true"
              />
              Workspace answers are advisory and grounded only in this
              workspace&rsquo;s recorded data. They never update tasks, members,
              or notes.
            </p>
          </div>
        )}
      </div>
    </section>
  )
}
