import { useEffect, useState } from 'react'
import {
  ArrowLeft,
  LoaderCircle,
  Plus,
  RefreshCw,
  Sparkles,
} from 'lucide-react'
import {
  createSpark,
  formatApiError,
  getMySparks,
  updateSpark,
} from '../../api'
import { AlertBanner } from '../../components/AlertBanner'
import { Button } from '../../components/Button'
import { buttonClasses } from '../../lib/buttonStyles'
import {
  SPARK_FILTERS,
  SPARK_STATUS_META,
} from '../../lib/spark'
import type { SparkFilter } from '../../lib/spark'
import type {
  DemoProfile,
  SessionResponse,
  Spark,
  SparkCreateInput,
} from '../../types'
import { SparkCard } from './SparkCard'
import { SparkEditor } from './SparkEditor'

interface MySparksViewProps {
  session: SessionResponse
  onSparksChanged: () => void
}

type LoadState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; sparks: Spark[] }

type EditorState =
  | { mode: 'create' }
  | { mode: 'edit'; spark: Spark }

type PendingAction = {
  id: string
  type: 'publish' | 'close'
}

function focusAfterUpdate(sparkId?: string) {
  window.requestAnimationFrame(() => {
    const card = sparkId
      ? document.getElementById(`spark-card-${sparkId}`)
      : null
    if (card) {
      card.focus({ preventScroll: true })
      card.scrollIntoView({ block: 'center' })
      return
    }
    document
      .getElementById('my-sparks-list')
      ?.scrollIntoView({ block: 'start' })
  })
}

function scrollToFeedback() {
  window.requestAnimationFrame(() => {
    const feedback = document.getElementById('my-sparks-feedback')
    if (feedback) {
      feedback.scrollIntoView({ block: 'start' })
      return
    }
    document
      .getElementById('my-sparks-list')
      ?.scrollIntoView({ block: 'start' })
  })
}

function MySparksSignedOut() {
  return (
    <section className="rise-in mx-auto max-w-2xl py-4 sm:py-8">
      <div className="rounded-panel border border-line bg-card/70 p-6 shadow-card backdrop-blur-xl sm:p-10">
        <span className="flex h-12 w-12 items-center justify-center rounded-card border border-white/10 bg-white/[0.05] text-brand-soft">
          <Sparkles className="h-6 w-6" aria-hidden="true" />
        </span>
        <p className="mt-8 text-[0.68rem] font-semibold tracking-[0.2em] text-brand-soft uppercase">
          My Sparks
        </p>
        <h1 className="mt-3 font-display text-3xl leading-tight font-bold text-strong sm:text-4xl">
          Choose a demo profile first.
        </h1>
        <p className="mt-4 text-base leading-7 text-body">
          Sparks belong to the signed-in demo profile. Pick an identity on the
          overview to create, publish, and manage your own Sparks.
        </p>
        <a href="#/" className={buttonClasses('primary', 'md', 'mt-8')}>
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Go to demo selection
        </a>
      </div>
    </section>
  )
}

function MySparksWorkspace({
  profile,
  onSparksChanged,
}: {
  profile: DemoProfile
  onSparksChanged: () => void
}) {
  const [loadState, setLoadState] = useState<LoadState>({ status: 'loading' })
  const [reloadToken, setReloadToken] = useState(0)
  const [filter, setFilter] = useState<SparkFilter>('all')
  const [editor, setEditor] = useState<EditorState | null>(null)
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null)
  const [confirmCloseId, setConfirmCloseId] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false

    getMySparks()
      .then((response) => {
        if (!cancelled) {
          setLoadState({ status: 'ready', sparks: response.sparks })
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setLoadState({
            status: 'error',
            message: formatApiError(
              error,
              'Could not load your Sparks. Please try again.',
            ),
          })
        }
      })

    return () => {
      cancelled = true
    }
  }, [reloadToken])

  useEffect(() => {
    if (!editor) {
      return
    }
    const frame = window.requestAnimationFrame(() => {
      document
        .getElementById('spark-editor')
        ?.scrollIntoView({ block: 'start' })
    })
    return () => window.cancelAnimationFrame(frame)
  }, [editor])

  const sparks = loadState.status === 'ready' ? loadState.sparks : []
  const counts: Record<SparkFilter, number> = {
    all: sparks.length,
    draft: 0,
    published: 0,
    closed: 0,
  }
  for (const spark of sparks) {
    counts[spark.status] += 1
  }
  const visibleSparks =
    filter === 'all'
      ? sparks
      : sparks.filter((spark) => spark.status === filter)

  function updateSparks(updater: (previous: Spark[]) => Spark[]) {
    setLoadState((previous) =>
      previous.status === 'ready'
        ? { status: 'ready', sparks: updater(previous.sparks) }
        : previous,
    )
  }

  const clearFeedback = () => {
    setActionError(null)
    setNotice(null)
  }

  const handleRetry = () => {
    setLoadState({ status: 'loading' })
    setReloadToken((token) => token + 1)
  }

  const handleOpenCreate = () => {
    if (loadState.status !== 'ready') {
      return
    }
    clearFeedback()
    setConfirmCloseId(null)
    setEditor({ mode: 'create' })
  }

  const handleEditSpark = (spark: Spark) => {
    if (pendingAction) {
      return
    }
    clearFeedback()
    setConfirmCloseId(null)
    setEditor({ mode: 'edit', spark })
  }

  const handleCancelEditor = () => {
    setEditor(null)
  }

  const handleCreateSubmit = async (payload: SparkCreateInput) => {
    const response = await createSpark(payload)
    updateSparks((previous) => [response.spark, ...previous])
    setEditor(null)
    setFilter('all')
    setNotice('Draft saved. It is private until you publish it.')
    onSparksChanged()
    focusAfterUpdate(response.spark.id)
  }

  const handleEditSubmit = async (payload: SparkCreateInput) => {
    if (!editor || editor.mode !== 'edit') {
      return
    }
    const sparkId = editor.spark.id
    const wasPublished = editor.spark.status === 'published'
    const response = await updateSpark(sparkId, payload)
    updateSparks((previous) =>
      previous.map((spark) =>
        spark.id === sparkId ? response.spark : spark,
      ),
    )
    setEditor(null)
    setNotice(
      wasPublished
        ? 'Published Spark updated. Changes are live.'
        : 'Draft updated.',
    )
    onSparksChanged()
    focusAfterUpdate(sparkId)
  }

  const handlePublish = async (spark: Spark) => {
    if (pendingAction) {
      return
    }
    const sparkId = spark.id
    clearFeedback()
    setConfirmCloseId(null)
    setPendingAction({ id: sparkId, type: 'publish' })

    try {
      const response = await updateSpark(sparkId, { status: 'published' })
      updateSparks((previous) =>
        previous.map((item) =>
          item.id === sparkId ? response.spark : item,
        ),
      )
      setNotice(
        response.spark.moderation_state === 'allowed'
          ? 'Spark published. It is now visible to others.'
          : 'Spark published, but it remains blocked by moderation and is not visible to others.',
      )
      onSparksChanged()
      focusAfterUpdate(sparkId)
    } catch (error) {
      setActionError(
        formatApiError(
          error,
          'Could not publish this Spark. Please try again.',
        ),
      )
      scrollToFeedback()
    } finally {
      setPendingAction(null)
    }
  }

  const handleRequestClose = (spark: Spark) => {
    if (pendingAction) {
      return
    }
    clearFeedback()
    setConfirmCloseId(spark.id)
  }

  const handleCancelClose = () => {
    setConfirmCloseId(null)
  }

  const handleConfirmClose = async (spark: Spark) => {
    if (pendingAction) {
      return
    }
    const sparkId = spark.id
    clearFeedback()
    setPendingAction({ id: sparkId, type: 'close' })

    try {
      const response = await updateSpark(sparkId, { status: 'closed' })
      updateSparks((previous) =>
        previous.map((item) =>
          item.id === sparkId ? response.spark : item,
        ),
      )
      setConfirmCloseId(null)
      setNotice('Spark closed and kept in your history.')
      onSparksChanged()
      focusAfterUpdate(sparkId)
    } catch (error) {
      setActionError(
        formatApiError(error, 'Could not close this Spark. Please try again.'),
      )
      scrollToFeedback()
    } finally {
      setPendingAction(null)
    }
  }

  return (
    <section className="rise-in mx-auto max-w-5xl py-4 sm:py-8">
      <header className="mb-8 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="max-w-2xl">
          <p className="text-[0.68rem] font-semibold tracking-[0.2em] text-brand-soft uppercase">
            My Sparks
          </p>
          <h1 className="mt-2 font-display text-3xl leading-tight font-bold text-strong sm:text-4xl">
            Turn a goal into a Spark.
          </h1>
          <p className="mt-3 text-base leading-7 text-body">
            Draft a specific ask, publish it when it is ready, and close it once
            you have found the right people. Every change saves to the local
            SQLite database.
          </p>
        </div>

        {editor === null && (
          <Button
            onClick={handleOpenCreate}
            disabled={loadState.status !== 'ready'}
            className="w-fit shrink-0"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            New Spark
          </Button>
        )}
      </header>

      {editor && loadState.status === 'ready' && (
        <div className="mx-auto mb-9 max-w-3xl">
          {editor.mode === 'create' ? (
            <SparkEditor
              key="create-spark"
              mode="create"
              profile={profile}
              onSubmit={handleCreateSubmit}
              onCancel={handleCancelEditor}
            />
          ) : (
            <SparkEditor
              key={`edit-${editor.spark.id}`}
              mode="edit"
              initialSpark={editor.spark}
              profile={profile}
              onSubmit={handleEditSubmit}
              onCancel={handleCancelEditor}
            />
          )}
        </div>
      )}

      <div
        id="my-sparks-list"
        className="scroll-mt-36 lg:scroll-mt-28"
      >
        {actionError && (
          <AlertBanner
            id="my-sparks-feedback"
            className="mb-4 scroll-mt-36 lg:scroll-mt-28"
            onDismiss={() => setActionError(null)}
          >
            {actionError}
          </AlertBanner>
        )}
        {notice && (
          <AlertBanner
            id="my-sparks-feedback"
            tone="success"
            className="mb-4 scroll-mt-36 lg:scroll-mt-28"
            onDismiss={() => setNotice(null)}
          >
            {notice}
          </AlertBanner>
        )}

        {loadState.status === 'loading' && (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center gap-3 rounded-panel border border-line bg-card/60 p-6 text-sm text-body"
          >
            <LoaderCircle
              className="h-5 w-5 animate-spin text-accent"
              aria-hidden="true"
            />
            Loading your Sparks…
          </div>
        )}

        {loadState.status === 'error' && (
          <div
            role="alert"
            className="rounded-panel border border-[#FF8A3D]/30 bg-[#FF8A3D]/[0.06] p-6 sm:p-8"
          >
            <p className="font-display text-xl font-semibold text-strong">
              We couldn&apos;t load your Sparks.
            </p>
            <p className="mt-2 text-sm leading-6 text-body">
              {loadState.message}
            </p>
            <Button
              variant="secondary"
              size="sm"
              className="mt-5"
              onClick={handleRetry}
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Try again
            </Button>
          </div>
        )}

        {loadState.status === 'ready' && (
          <>
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div
                role="group"
                aria-label="Filter Sparks by status"
                className="flex flex-wrap gap-2"
              >
                {SPARK_FILTERS.map((option) => {
                  const isActive = filter === option.value
                  return (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => {
                        setFilter(option.value)
                        setConfirmCloseId(null)
                      }}
                      className={`inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm font-medium transition-colors ${
                        isActive
                          ? 'border-brand/60 bg-brand/[0.16] text-strong'
                          : 'border-white/12 bg-white/[0.03] text-body hover:border-white/25 hover:bg-white/[0.06] hover:text-strong'
                      }`}
                    >
                      {option.label}
                      <span
                        className={`inline-flex min-w-6 items-center justify-center rounded-full px-1.5 py-0.5 text-xs font-semibold tabular-nums ${
                          isActive
                            ? 'bg-white/15 text-strong'
                            : 'bg-white/[0.06] text-muted'
                        }`}
                      >
                        {counts[option.value]}
                      </span>
                    </button>
                  )
                })}
              </div>
              <p className="text-xs text-muted">
                {sparks.length} {sparks.length === 1 ? 'Spark' : 'Sparks'} in
                your workspace
              </p>
            </div>

            {sparks.length === 0 ? (
              <div className="mt-6 rounded-panel border border-dashed border-white/15 bg-card/50 p-8 text-center sm:p-12">
                <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-card border border-white/10 bg-white/[0.05] text-accent">
                  <Sparkles className="h-6 w-6" aria-hidden="true" />
                </span>
                <h2 className="mt-5 font-display text-2xl font-bold text-strong">
                  No Sparks yet.
                </h2>
                <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-body">
                  A Spark is a concrete thing you want to make happen. Draft your
                  first one — it stays private until you choose to publish it.
                </p>
                <Button className="mt-6" onClick={handleOpenCreate}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Create your first Spark
                </Button>
              </div>
            ) : visibleSparks.length === 0 ? (
              <div className="mt-6 rounded-panel border border-line bg-card/55 p-8 text-center">
                <p className="text-sm leading-6 text-body">
                  No {SPARK_STATUS_META[filter === 'all' ? 'draft' : filter].label.toLowerCase()}{' '}
                  Sparks right now.
                </p>
                <Button
                  variant="secondary"
                  size="sm"
                  className="mt-4"
                  onClick={() => {
                    setFilter('all')
                    setConfirmCloseId(null)
                  }}
                >
                  Show all Sparks
                </Button>
              </div>
            ) : (
              <ul
                aria-label="Your Sparks"
                className="mt-6 grid items-stretch gap-4 xl:grid-cols-2"
              >
                {visibleSparks.map((spark) => (
                  <li key={spark.id} className="min-w-0">
                    <SparkCard
                      spark={spark}
                      confirmingClose={confirmCloseId === spark.id}
                      busyAction={
                        pendingAction?.id === spark.id
                          ? pendingAction.type
                          : null
                      }
                      actionsDisabled={
                        pendingAction !== null || editor !== null
                      }
                      onEdit={handleEditSpark}
                      onPublish={handlePublish}
                      onRequestClose={handleRequestClose}
                      onConfirmClose={handleConfirmClose}
                      onCancelClose={handleCancelClose}
                    />
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </section>
  )
}

export function MySparksView({
  session,
  onSparksChanged,
}: MySparksViewProps) {
  if (!session.authenticated) {
    return <MySparksSignedOut />
  }

  return (
    <MySparksWorkspace
      key={session.profile.id}
      profile={session.profile}
      onSparksChanged={onSparksChanged}
    />
  )
}
