import {
  Archive,
  Handshake,
  History,
  LoaderCircle,
  Pencil,
  Send,
  UserSearch,
  UsersRound,
} from 'lucide-react'
import { Button } from '../../components/Button'
import { SkillChip } from '../../components/SkillChip'
import { buttonClasses } from '../../lib/buttonStyles'
import {
  formatSparkDate,
  SPARK_STATUS_META,
} from '../../lib/spark'
import {
  labelForCommunity,
  labelForIntent,
} from '../../lib/profile'
import type { Spark } from '../../types'
import { ModerationNotice, SparkStatusBadge } from './SparkStatusBadge'

interface SparkCardProps {
  spark: Spark
  confirmingClose: boolean
  busyAction: 'publish' | 'close' | null
  actionsDisabled: boolean
  onEdit: (spark: Spark) => void
  onPublish: (spark: Spark) => void
  onRequestClose: (spark: Spark) => void
  onConfirmClose: (spark: Spark) => void
  onCancelClose: () => void
}

export function SparkCard({
  spark,
  confirmingClose,
  busyAction,
  actionsDisabled,
  onEdit,
  onPublish,
  onRequestClose,
  onConfirmClose,
  onCancelClose,
}: SparkCardProps) {
  const statusMeta = SPARK_STATUS_META[spark.status]
  const isClosed = spark.status === 'closed'
  const titleId = `spark-title-${spark.id}`

  const dateLine =
    spark.status === 'published' && spark.published_at !== null
      ? `Published ${formatSparkDate(spark.published_at)}`
      : spark.status === 'closed'
        ? `Closed ${formatSparkDate(spark.updated_at)}`
        : `Created ${formatSparkDate(spark.created_at)}`

  return (
    <article
      id={`spark-card-${spark.id}`}
      tabIndex={-1}
      aria-labelledby={titleId}
      className={`flex h-full flex-col rounded-panel border p-5 shadow-card backdrop-blur-xl transition-colors sm:p-6 ${
        isClosed
          ? 'border-line bg-card/55'
          : 'border-line bg-card/75 hover:border-white/20'
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <SparkStatusBadge status={spark.status} />
          <span className="text-xs text-muted">
            {spark.status === 'published' && spark.published_at !== null
              ? `Updated ${formatSparkDate(spark.updated_at)}`
              : null}
          </span>
        </div>
        <span className="text-[0.68rem] font-medium tracking-[0.08em] text-muted uppercase">
          {spark.status === 'draft'
            ? 'Private'
            : spark.status === 'published'
              ? 'Live'
              : 'History'}
        </span>
      </div>

      {spark.moderation_state === 'blocked' && <ModerationNotice />}

      <h3
        id={titleId}
        className="mt-3 font-display text-xl leading-snug font-bold text-strong"
      >
        {spark.title}
      </h3>
      <p className="mt-2 whitespace-pre-line text-sm leading-6 text-body">
        {spark.description}
      </p>

      <div className="mt-4 flex flex-wrap gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-xs font-medium text-body">
          <Handshake className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
          {labelForIntent(spark.intent)}
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-xs font-medium text-body">
          <UsersRound className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
          {labelForCommunity(spark.community)}
        </span>
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        <div className="min-w-0 rounded-card border border-[#FF8A3D]/20 bg-[#FF8A3D]/[0.05] p-3.5">
          <p className="text-[0.64rem] font-semibold tracking-[0.14em] text-[#FFC59E] uppercase">
            Needed skills
          </p>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {spark.needed_skills.length > 0 ? (
              spark.needed_skills.map((skill) => (
                <SkillChip key={skill} label={skill} tone="need" />
              ))
            ) : (
              <span className="text-xs text-muted">None listed yet</span>
            )}
          </div>
        </div>

        <div className="min-w-0 rounded-card border border-brand/20 bg-brand/[0.06] p-3.5">
          <p className="text-[0.64rem] font-semibold tracking-[0.14em] text-[#C9CFFF] uppercase">
            Offered skills
          </p>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {spark.offered_skills.length > 0 ? (
              spark.offered_skills.map((skill) => (
                <SkillChip key={skill} label={skill} tone="offer" />
              ))
            ) : (
              <span className="text-xs text-muted">None listed yet</span>
            )}
          </div>
        </div>
      </div>

      {spark.topics.length > 0 && (
        <div className="mt-4">
          <p className="text-[0.64rem] font-semibold tracking-[0.14em] text-muted uppercase">
            Topics
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {spark.topics.map((topic) => (
              <SkillChip key={topic} label={topic} />
            ))}
          </div>
        </div>
      )}

      <div className="mt-5 border-t border-line pt-4">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs leading-5 text-muted">
          <span className="font-medium text-body">{dateLine}</span>
          <span aria-hidden="true">·</span>
          <span>{statusMeta.description}</span>
        </p>
      </div>

      <div className="mt-auto pt-4">
        {isClosed ? (
          <p className="inline-flex items-start gap-2 text-xs leading-5 text-muted">
            <History className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            Kept in your history. Closed Sparks cannot be edited, reopened, or
            published again.
          </p>
        ) : confirmingClose ? (
          <div
            role="group"
            aria-label="Confirm closing Spark"
            className="rounded-card border border-[#FF8A3D]/30 bg-[#FF8A3D]/[0.07] p-4"
          >
            <p className="text-sm font-semibold text-strong">
              Close this Spark?
            </p>
            <p className="mt-1.5 text-sm leading-6 text-body">
              It will stay in your history, but it cannot be edited, reopened,
              or published again. This cannot be undone.
            </p>
            <div className="mt-4 flex flex-col gap-2 min-[430px]:flex-row">
              <Button
                variant="secondary"
                size="sm"
                onClick={onCancelClose}
                disabled={busyAction === 'close'}
              >
                Keep it open
              </Button>
              <Button
                variant="danger"
                size="sm"
                onClick={() => onConfirmClose(spark)}
                disabled={busyAction === 'close'}
              >
                {busyAction === 'close' ? (
                  <LoaderCircle
                    className="h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <Archive className="h-4 w-4" aria-hidden="true" />
                )}
                {busyAction === 'close' ? 'Closing…' : 'Close Spark'}
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-2 min-[430px]:flex-row min-[430px]:items-center">
            <div className="flex flex-col gap-2 min-[430px]:flex-row">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => onEdit(spark)}
                disabled={actionsDisabled}
              >
                <Pencil className="h-4 w-4" aria-hidden="true" />
                Edit
              </Button>
              {spark.status === 'published' &&
                spark.moderation_state === 'allowed' && (
                  <a
                    href={`#/discover?spark=${encodeURIComponent(spark.id)}`}
                    className={buttonClasses('secondary', 'sm')}
                    aria-label={`Find people for ${spark.title}`}
                  >
                    <UserSearch className="h-4 w-4" aria-hidden="true" />
                    Find people
                  </a>
                )}
              {spark.status === 'draft' && (
                <Button
                  size="sm"
                  onClick={() => onPublish(spark)}
                  disabled={actionsDisabled}
                >
                  {busyAction === 'publish' ? (
                    <LoaderCircle
                      className="h-4 w-4 animate-spin"
                      aria-hidden="true"
                    />
                  ) : (
                    <Send className="h-4 w-4" aria-hidden="true" />
                  )}
                  {busyAction === 'publish' ? 'Publishing…' : 'Publish'}
                </Button>
              )}
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onRequestClose(spark)}
              disabled={actionsDisabled}
              className="min-[430px]:ml-auto"
            >
              <Archive className="h-4 w-4" aria-hidden="true" />
              Close
            </Button>
          </div>
        )}
      </div>
    </article>
  )
}
