import { useState } from 'react'
import {
  BrainCircuit,
  ChevronDown,
  Compass,
  Handshake,
  Info,
  Layers,
  MessageSquare,
  ShieldCheck,
  Sparkles,
  UsersRound,
} from 'lucide-react'
import { AlertBanner } from '../../components/AlertBanner'
import { SkillChip } from '../../components/SkillChip'
import { Button } from '../../components/Button'
import { handleStartConversation } from '../../lib/messaging'
import { labelForCommunity, labelForIntent } from '../../lib/profile'
import type {
  ComponentScoreData,
  DemoProfile,
  LLMAssessment,
  RecommendationItem,
  Spark,
} from '../../types'

interface MatchCardProps {
  item: RecommendationItem
  rankingMode: 'hybrid' | 'structured' | 'cold_start'
  rank: number
}

const COMPONENT_META: Record<string, { label: string; description: string }> = {
  S: {
    label: 'Semantic similarity',
    description: 'Cosine similarity between stored profile and Spark vectors.',
  },
  C: {
    label: 'Complementary skills',
    description: 'Skill coverage between needs and offers in both directions.',
  },
  I: {
    label: 'Collaboration intent',
    description: 'Alignment between declared collaboration intents.',
  },
  D: {
    label: 'Community & domain',
    description: 'Shared communities and interest/topic overlap.',
  },
  F: {
    label: 'Freshness',
    description: 'Recency decay based on publication or last activity.',
  },
}

function isSpark(target: DemoProfile | Spark): target is Spark {
  return 'title' in target
}

function scoreTextTone(score: number): string {
  if (score >= 75) return 'text-[#4f6547]'
  if (score >= 50) return 'text-accent'
  return 'text-strong'
}

function sourceLabel(source: string): string {
  if (source === 'semantic') return 'Semantic retrieval'
  if (source === 'skills') return 'Skill / structured retrieval'
  if (source === 'both') return 'Semantic + skills'
  return source
}

function ComponentRow({
  code,
  component,
}: {
  code: string
  component: ComponentScoreData
}) {
  const meta = COMPONENT_META[code] ?? { label: code, description: '' }
  const width = component.available
    ? Math.max(0, Math.min(100, component.value))
    : 0

  return (
    <div className="bg-panel/70 p-4">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[0.68rem] font-semibold tracking-[0.12em] text-body uppercase">
          {code} · {meta.label}
        </span>
        <span className="shrink-0 font-mono text-[0.7rem] text-strong">
          {component.available
            ? `${component.value.toFixed(0)}/100`
            : 'Unavailable'}
        </span>
      </div>
      <div
        className="mt-2.5 h-1 overflow-hidden bg-elevated"
        role="meter"
        aria-label={`${meta.label}${component.available ? ` ${component.value.toFixed(0)} out of 100` : ' unavailable'}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={
          component.available ? Math.round(component.value) : undefined
        }
      >
        <div
          className={`h-full transition-all ${
            component.available ? 'bg-accent' : 'bg-elevated'
          }`}
          style={{ width: `${width}%` }}
        />
      </div>
      {component.evidence.length > 0 && (
        <p className="mt-2.5 text-xs leading-5 text-muted">
          {component.evidence[0]}
        </p>
      )}
      {component.note && (
        <p className="mt-1 text-[0.7rem] leading-4 text-muted">
          {component.note}
        </p>
      )}
    </div>
  )
}

function LLMAssessmentDetails({
  assessment,
}: {
  assessment: LLMAssessment
}) {
  return (
    <div className="border border-line bg-panel/50 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="inline-flex items-center gap-2 text-[0.64rem] font-semibold tracking-[0.18em] text-accent uppercase">
            <BrainCircuit className="h-4 w-4" aria-hidden="true" />
            Gemma 4 grounded assessment
          </p>
          <p className="mt-2 max-w-xl text-sm leading-7 text-body">
            {assessment.alignment_summary}
          </p>
        </div>
        <span className="shrink-0 border border-line bg-canvas px-2.5 py-1 text-[0.62rem] font-semibold tracking-[0.12em] text-body uppercase">
          {assessment.compatibility_level} compatibility
        </span>
      </div>

      {(assessment.shared_skills.length > 0 ||
        assessment.complementary_skills.length > 0) && (
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          {assessment.shared_skills.length > 0 && (
            <div>
              <p className="text-[0.62rem] font-semibold tracking-[0.16em] text-muted uppercase">
                Shared skills
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {assessment.shared_skills.map((skill) => (
                  <SkillChip key={skill} label={skill} />
                ))}
              </div>
            </div>
          )}
          {assessment.complementary_skills.length > 0 && (
            <div>
              <p className="text-[0.62rem] font-semibold tracking-[0.16em] text-muted uppercase">
                Complementary skills
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {assessment.complementary_skills.map((skill) => (
                  <SkillChip key={skill} label={skill} tone="offer" />
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <dl className="mt-5 space-y-4 border-t border-line pt-5 text-xs leading-5">
        <div>
          <dt className="font-semibold tracking-[0.08em] text-strong uppercase">
            Intent alignment
          </dt>
          <dd className="mt-1 text-body">{assessment.intent_alignment}</dd>
        </div>
        <div>
          <dt className="font-semibold tracking-[0.08em] text-strong uppercase">
            Community alignment
          </dt>
          <dd className="mt-1 text-body">{assessment.community_alignment}</dd>
        </div>
        <div>
          <dt className="font-semibold tracking-[0.08em] text-strong uppercase">
            Potential collaboration
          </dt>
          <dd className="mt-1 text-body">
            {assessment.potential_collaboration}
          </dd>
        </div>
        {assessment.risks.length > 0 && (
          <div>
            <dt className="font-semibold tracking-[0.08em] text-[#8c3b2e] uppercase">
              Risks / gaps
            </dt>
            <dd>
              <ul className="mt-1.5 list-disc space-y-1 pl-4 text-body marker:text-[#8c3b2e]">
                {assessment.risks.map((risk, index) => (
                  <li key={`${risk}-${index}`}>{risk}</li>
                ))}
              </ul>
            </dd>
          </div>
        )}
        {assessment.missing_information.length > 0 && (
          <div>
            <dt className="font-semibold tracking-[0.08em] text-strong uppercase">
              Missing information
            </dt>
            <dd>
              <ul className="mt-1.5 list-disc space-y-1 pl-4 text-muted">
                {assessment.missing_information.map((item, index) => (
                  <li key={`${item}-${index}`}>{item}</li>
                ))}
              </ul>
            </dd>
          </div>
        )}
        {assessment.evidence.length > 0 && (
          <div>
            <dt className="font-semibold tracking-[0.08em] text-strong uppercase">
              Evidence cited
            </dt>
            <dd>
              <ul className="mt-1.5 list-disc space-y-1 pl-4 text-muted">
                {assessment.evidence.map((item, index) => (
                  <li key={`${item}-${index}`}>{item}</li>
                ))}
              </ul>
            </dd>
          </div>
        )}
      </dl>
    </div>
  )
}

export function MatchCard({ item, rankingMode, rank }: MatchCardProps) {
  const [messageError, setMessageError] = useState<string | null>(null)
  const [startingConversation, setStartingConversation] = useState(false)
  const target = item.target
  const sparkTarget = isSpark(target) ? target : null
  const profileTarget = !sparkTarget ? (target as DemoProfile) : null
  const recipientId = sparkTarget ? sparkTarget.owner_id : profileTarget?.id
  const title = sparkTarget ? sparkTarget.title : profileTarget!.display_name
  const description = sparkTarget
    ? sparkTarget.description
    : profileTarget!.bio || profileTarget!.goals || 'No bio shared yet.'

  const handleMessage = async () => {
    if (!recipientId || startingConversation) {
      return
    }
    setMessageError(null)
    setStartingConversation(true)
    await handleStartConversation(recipientId, setMessageError)
    setStartingConversation(false)
  }

  const score = item.compatibility_score
  const isColdStart = rankingMode === 'cold_start' || score === null
  const hasDetails =
    Object.keys(item.components).length > 0 ||
    item.retrieval_sources.length > 0 ||
    Boolean(item.llm_assessment) ||
    item.llm_status === 'fallback' ||
    isColdStart

  return (
    <article
      className="flex h-full flex-col border border-line bg-card p-6 transition-colors hover:border-line-strong sm:p-7"
      aria-label={`Match ${rank}: ${title}`}
    >
      <div className="flex min-h-[78px] items-start justify-between gap-5">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <span className="font-display text-3xl leading-none text-accent italic">
            {String(rank).padStart(2, '0')}
          </span>
          <span className="h-4 w-px bg-line" aria-hidden="true" />
          {rankingMode === 'hybrid' && (
            <span className="inline-flex items-center gap-1.5 text-[0.62rem] font-semibold tracking-[0.16em] text-muted uppercase">
              <Layers className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
              Hybrid ranking
            </span>
          )}
          {rankingMode === 'structured' && (
            <span className="inline-flex items-center gap-1.5 text-[0.62rem] font-semibold tracking-[0.16em] text-muted uppercase">
              <Info className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
              Structured fallback
            </span>
          )}
          {rankingMode === 'cold_start' && (
            <span className="inline-flex items-center gap-1.5 text-[0.62rem] font-semibold tracking-[0.16em] text-muted uppercase">
              <Compass className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
              Cold-start discovery
            </span>
          )}
        </div>

        <div className="shrink-0 text-right">
          {isColdStart ? (
            <span className="text-[0.64rem] font-semibold tracking-[0.16em] text-muted uppercase">
              Unscored
            </span>
          ) : (
            <>
              <div className="flex items-baseline justify-end gap-1">
                <span
                  className={`font-display text-4xl leading-none lining-nums tabular-nums ${scoreTextTone(score!)}`}
                >
                  {score}
                </span>
                <span className="text-xs text-muted">/100</span>
              </div>
              <p className="mt-1.5 text-[0.58rem] font-semibold tracking-[0.18em] text-muted uppercase">
                Compatibility
              </p>
              {item.llm_adjustment !== 0 &&
                item.base_compatibility_score !== null && (
                  <p className="mt-1 text-[0.68rem] text-muted">
                    Base {item.base_compatibility_score} · Gemma{' '}
                    {item.llm_adjustment > 0 ? '+' : ''}
                    {item.llm_adjustment}
                  </p>
                )}
            </>
          )}
        </div>
      </div>

      <div className="mt-5">
        <h3 className="font-display text-[1.8rem] leading-[1.08] text-strong">
          {title}
        </h3>
        <p className="mt-3 line-clamp-4 whitespace-pre-line text-[0.93rem] leading-7 text-body">
          {description}
        </p>
      </div>

      <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-[0.66rem] font-medium tracking-[0.12em] text-muted uppercase">
        {sparkTarget ? (
          <>
            <span className="inline-flex items-center gap-1.5">
              <Handshake
                className="h-3.5 w-3.5 text-accent"
                aria-hidden="true"
              />
              {labelForIntent(sparkTarget.intent)}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <UsersRound
                className="h-3.5 w-3.5 text-accent"
                aria-hidden="true"
              />
              {labelForCommunity(sparkTarget.community)}
            </span>
          </>
        ) : (
          <>
            {profileTarget!.communities.map((community) => (
              <span
                key={community}
                className="inline-flex items-center gap-1.5"
              >
                <UsersRound
                  className="h-3.5 w-3.5 text-accent"
                  aria-hidden="true"
                />
                {labelForCommunity(community)}
              </span>
            ))}
            {profileTarget!.intents.map((intent) => (
              <span key={intent} className="inline-flex items-center gap-1.5">
                <Handshake
                  className="h-3.5 w-3.5 text-accent"
                  aria-hidden="true"
                />
                {labelForIntent(intent)}
              </span>
            ))}
          </>
        )}
      </div>

      {sparkTarget && (
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <div className="min-w-0 bg-panel/70 p-4">
            <p className="text-[0.6rem] font-semibold tracking-[0.18em] text-muted uppercase">
              Needed skills
            </p>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {sparkTarget.needed_skills.length > 0 ? (
                sparkTarget.needed_skills.map((skill) => (
                  <SkillChip key={skill} label={skill} tone="need" />
                ))
              ) : (
                <span className="text-xs text-muted">None listed</span>
              )}
            </div>
          </div>
          <div className="min-w-0 bg-panel/70 p-4">
            <p className="text-[0.6rem] font-semibold tracking-[0.18em] text-muted uppercase">
              Offered skills
            </p>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {sparkTarget.offered_skills.length > 0 ? (
                sparkTarget.offered_skills.map((skill) => (
                  <SkillChip key={skill} label={skill} tone="offer" />
                ))
              ) : (
                <span className="text-xs text-muted">None listed</span>
              )}
            </div>
          </div>
        </div>
      )}

      {profileTarget && (
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <div className="min-w-0 bg-panel/70 p-4">
            <p className="text-[0.6rem] font-semibold tracking-[0.18em] text-muted uppercase">
              Offers
            </p>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {profileTarget.offered_skills.length > 0 ? (
                profileTarget.offered_skills.map((skill) => (
                  <SkillChip key={skill} label={skill} tone="offer" />
                ))
              ) : (
                <span className="text-xs text-muted">None listed</span>
              )}
            </div>
          </div>
          <div className="min-w-0 bg-panel/70 p-4">
            <p className="text-[0.6rem] font-semibold tracking-[0.18em] text-muted uppercase">
              Seeking
            </p>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {profileTarget.seeking_skills.length > 0 ? (
                profileTarget.seeking_skills.map((skill) => (
                  <SkillChip key={skill} label={skill} tone="need" />
                ))
              ) : (
                <span className="text-xs text-muted">None listed</span>
              )}
            </div>
          </div>
        </div>
      )}

      {item.reasons.length > 0 && (
        <div className="mt-6 border-t border-line pt-5">
          <h4 className="text-[0.62rem] font-semibold tracking-[0.2em] text-muted uppercase">
            Why this match
          </h4>
          <ul className="mt-3 space-y-2 text-sm leading-6 text-body">
            {item.reasons.map((reason, index) => (
              <li key={`${reason}-${index}`} className="flex gap-3">
                <span
                  className="mt-2.5 h-1 w-1 shrink-0 bg-accent"
                  aria-hidden="true"
                />
                <span>{reason}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {hasDetails && (
        <details className="group mt-5 border-t border-line pt-4">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-[0.66rem] font-semibold tracking-[0.16em] text-strong uppercase outline-none focus-visible:text-accent [&::-webkit-details-marker]:hidden">
            <span className="inline-flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-accent" aria-hidden="true" />
              Score breakdown &amp; grounding
            </span>
            <ChevronDown
              className="h-4 w-4 shrink-0 text-muted transition-transform group-open:rotate-180"
              aria-hidden="true"
            />
          </summary>

          <div className="mt-5 space-y-5">
            {Object.keys(item.components).length > 0 && (
              <div>
                <h4 className="text-[0.62rem] font-semibold tracking-[0.18em] text-muted uppercase">
                  Deterministic components
                </h4>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {(['S', 'C', 'I', 'D', 'F'] as const).map((code) =>
                    item.components[code] ? (
                      <ComponentRow
                        key={code}
                        code={code}
                        component={item.components[code]}
                      />
                    ) : null,
                  )}
                </div>
              </div>
            )}

            {item.retrieval_sources.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 text-[0.68rem] text-muted">
                <span className="font-semibold tracking-[0.14em] uppercase">
                  Retrieved via
                </span>
                {item.retrieval_sources.map((source) => (
                  <span
                    key={source}
                    className="border border-line bg-panel/70 px-2 py-0.5"
                  >
                    {sourceLabel(source)}
                  </span>
                ))}
              </div>
            )}

            {item.llm_assessment && (
              <LLMAssessmentDetails assessment={item.llm_assessment} />
            )}

            {item.llm_status === 'fallback' && (
              <p className="inline-flex items-start gap-2 text-xs leading-5 text-muted">
                <ShieldCheck
                  className="mt-0.5 h-3.5 w-3.5 shrink-0"
                  aria-hidden="true"
                />
                Deterministic score shown; Gemma assessment unavailable for this
                candidate.
              </p>
            )}

            {isColdStart && (
              <p className="bg-panel/70 p-4 text-xs leading-6 text-muted">
                Cold-start suggestions are unscored and distributed across
                communities. Add your skills, interests, or goals in your
                profile to unlock personalized compatibility ranking.
              </p>
            )}
          </div>
        </details>
      )}

      <div className="mt-auto pt-6">
        {messageError && (
          <AlertBanner
            tone="error"
            className="mb-4"
            onDismiss={() => setMessageError(null)}
          >
            {messageError}
          </AlertBanner>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
          <span className="font-mono text-[0.64rem] break-all text-muted">
            {sparkTarget ? sparkTarget.id : 'Profile match'}
          </span>
          <Button
            variant="primary"
            size="sm"
            disabled={startingConversation || !recipientId}
            onClick={handleMessage}
          >
            <MessageSquare className="h-4 w-4" aria-hidden="true" />
            {startingConversation
              ? 'Opening conversation…'
              : sparkTarget
                ? 'Message creator'
                : 'Message'}
          </Button>
        </div>
      </div>
    </article>
  )
}
