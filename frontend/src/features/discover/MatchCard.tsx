import {
  BrainCircuit,
  CheckCircle2,
  Compass,
  Handshake,
  Info,
  Layers,
  MessageSquare,
  ShieldCheck,
  Sparkles,
  UsersRound,
} from 'lucide-react'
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

const COMPONENT_META: Record<
  string,
  { label: string; description: string }
> = {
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

function scoreTone(score: number): string {
  if (score >= 75) return 'border-[#4ADE80]/30 bg-[#4ADE80]/10 text-[#C8F7DD]'
  if (score >= 50) return 'border-accent/30 bg-accent/[0.08] text-[#B9F3FC]'
  return 'border-[#FF8A3D]/30 bg-[#FF8A3D]/10 text-[#FFD7BD]'
}

function sourceLabel(source: string): string {
  if (source === 'semantic') return 'Semantic retrieval'
  if (source === 'skills') return 'Skill/structured retrieval'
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
    <div className="rounded-card border border-line bg-white/[0.02] p-3">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-medium text-strong">
          {code} · {meta.label}
        </span>
        <span className="font-mono text-[0.7rem] text-body">
          {component.available ? `${component.value.toFixed(0)}/100` : 'Unavailable'}
        </span>
      </div>
      <div
        className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/[0.08]"
        role="meter"
        aria-label={`${meta.label}${component.available ? ` ${component.value.toFixed(0)} out of 100` : ' unavailable'}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={component.available ? Math.round(component.value) : undefined}
      >
        <div
          className={`h-full rounded-full transition-all ${
            component.available
              ? 'bg-gradient-to-r from-brand to-accent'
              : 'bg-white/10'
          }`}
          style={{ width: `${width}%` }}
        />
      </div>
      {component.evidence.length > 0 && (
        <p className="mt-2 text-xs leading-5 text-muted">
          {component.evidence[0]}
        </p>
      )}
      {component.note && (
        <p className="mt-1 text-[0.7rem] leading-4 text-muted">{component.note}</p>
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
    <div className="mt-4 rounded-card border border-brand/20 bg-brand/[0.05] p-3.5 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wide text-[#C9CFFF] uppercase">
          <BrainCircuit className="h-4 w-4" aria-hidden="true" />
          Gemma 4 grounded assessment
        </span>
        <span className="rounded-full border border-white/15 bg-white/[0.05] px-2.5 py-0.5 text-xs font-medium text-strong capitalize">
          {assessment.compatibility_level} compatibility
        </span>
      </div>
      <p className="mt-2 text-sm leading-6 text-body">
        {assessment.alignment_summary}
      </p>

      {(assessment.shared_skills.length > 0 ||
        assessment.complementary_skills.length > 0) && (
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {assessment.shared_skills.length > 0 && (
            <div>
              <p className="text-[0.68rem] font-semibold tracking-wide text-muted uppercase">
                Shared skills
              </p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {assessment.shared_skills.map((skill) => (
                  <SkillChip key={skill} label={skill} />
                ))}
              </div>
            </div>
          )}
          {assessment.complementary_skills.length > 0 && (
            <div>
              <p className="text-[0.68rem] font-semibold tracking-wide text-muted uppercase">
                Complementary skills
              </p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {assessment.complementary_skills.map((skill) => (
                  <SkillChip key={skill} label={skill} tone="offer" />
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <dl className="mt-3 space-y-2 text-xs leading-5">
        <div>
          <dt className="font-semibold text-strong">Intent alignment</dt>
          <dd className="text-body">{assessment.intent_alignment}</dd>
        </div>
        <div>
          <dt className="font-semibold text-strong">Community alignment</dt>
          <dd className="text-body">{assessment.community_alignment}</dd>
        </div>
        <div>
          <dt className="font-semibold text-strong">Potential collaboration</dt>
          <dd className="text-body">{assessment.potential_collaboration}</dd>
        </div>
        {assessment.risks.length > 0 && (
          <div>
            <dt className="font-semibold text-[#FFD7BD]">Risks / gaps</dt>
            <dd>
              <ul className="mt-1 list-disc space-y-1 pl-4 text-body">
                {assessment.risks.map((risk, index) => (
                  <li key={`${risk}-${index}`}>{risk}</li>
                ))}
              </ul>
            </dd>
          </div>
        )}
        {assessment.missing_information.length > 0 && (
          <div>
            <dt className="font-semibold text-strong">Missing information</dt>
            <dd>
              <ul className="mt-1 list-disc space-y-1 pl-4 text-muted">
                {assessment.missing_information.map((item, index) => (
                  <li key={`${item}-${index}`}>{item}</li>
                ))}
              </ul>
            </dd>
          </div>
        )}
        {assessment.evidence.length > 0 && (
          <div>
            <dt className="font-semibold text-strong">Evidence cited</dt>
            <dd>
              <ul className="mt-1 list-disc space-y-1 pl-4 text-muted">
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
  const target = item.target
  const sparkTarget = isSpark(target) ? target : null
  const profileTarget = !sparkTarget ? (target as DemoProfile) : null
  const title = sparkTarget ? sparkTarget.title : profileTarget!.display_name
  const description = sparkTarget
    ? sparkTarget.description
    : profileTarget!.bio || profileTarget!.goals || 'No bio shared yet.'

  const score = item.compatibility_score
  const isColdStart = rankingMode === 'cold_start' || score === null

  return (
    <article
      className="flex h-full flex-col rounded-panel border border-line bg-card/75 p-5 shadow-card backdrop-blur-xl transition-colors hover:border-white/20 sm:p-6"
      aria-label={`Match ${rank}: ${title}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex h-7 min-w-7 items-center justify-center rounded-full border border-white/15 bg-white/[0.05] px-2 text-xs font-semibold text-body">
            #{rank}
          </span>
          {rankingMode === 'hybrid' && (
            <span className="inline-flex items-center gap-1 rounded-full border border-accent/30 bg-accent/[0.08] px-2.5 py-1 text-[0.68rem] font-semibold tracking-wide text-[#B9F3FC] uppercase">
              <Layers className="h-3.5 w-3.5" aria-hidden="true" />
              Hybrid ranking
            </span>
          )}
          {rankingMode === 'structured' && (
            <span className="inline-flex items-center gap-1 rounded-full border border-[#FF8A3D]/30 bg-[#FF8A3D]/10 px-2.5 py-1 text-[0.68rem] font-semibold tracking-wide text-[#FFD7BD] uppercase">
              <Info className="h-3.5 w-3.5" aria-hidden="true" />
              Structured fallback
            </span>
          )}
          {rankingMode === 'cold_start' && (
            <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/[0.05] px-2.5 py-1 text-[0.68rem] font-semibold tracking-wide text-body uppercase">
              <Compass className="h-3.5 w-3.5" aria-hidden="true" />
              Cold-start discovery
            </span>
          )}
        </div>

        {isColdStart ? (
          <span className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-xs font-medium text-muted">
            Unscored
          </span>
        ) : (
          <div className="text-right">
            <span
              className={`inline-flex items-center rounded-full border px-3 py-1 text-sm font-bold ${scoreTone(score!)}`}
            >
              Compatibility: {score}/100
            </span>
            {item.llm_adjustment !== 0 && item.base_compatibility_score !== null && (
              <p className="mt-1 text-[0.7rem] text-muted">
                Base {item.base_compatibility_score}/100 · Gemma{' '}
                {item.llm_adjustment > 0 ? '+' : ''}
                {item.llm_adjustment} adjustment
              </p>
            )}
          </div>
        )}
      </div>

      <div className="mt-4">
        <h3 className="font-display text-xl leading-snug font-bold text-strong">
          {title}
        </h3>
        <p className="mt-1.5 whitespace-pre-line text-sm leading-6 text-body">
          {description}
        </p>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        {sparkTarget ? (
          <>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-xs font-medium text-body">
              <Handshake className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
              {labelForIntent(sparkTarget.intent)}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-xs font-medium text-body">
              <UsersRound className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
              {labelForCommunity(sparkTarget.community)}
            </span>
          </>
        ) : (
          <>
            {profileTarget!.communities.map((community) => (
              <span
                key={community}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-xs font-medium text-body"
              >
                <UsersRound className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                {labelForCommunity(community)}
              </span>
            ))}
            {profileTarget!.intents.map((intent) => (
              <span
                key={intent}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-xs font-medium text-body"
              >
                <Handshake className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                {labelForIntent(intent)}
              </span>
            ))}
          </>
        )}
      </div>

      {sparkTarget && (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="min-w-0 rounded-card border border-[#FF8A3D]/20 bg-[#FF8A3D]/[0.05] p-3">
            <p className="text-[0.64rem] font-semibold tracking-[0.14em] text-[#FFC59E] uppercase">
              Needed skills
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {sparkTarget.needed_skills.length > 0 ? (
                sparkTarget.needed_skills.map((skill) => (
                  <SkillChip key={skill} label={skill} tone="need" />
                ))
              ) : (
                <span className="text-xs text-muted">None listed</span>
              )}
            </div>
          </div>
          <div className="min-w-0 rounded-card border border-brand/20 bg-brand/[0.06] p-3">
            <p className="text-[0.64rem] font-semibold tracking-[0.14em] text-[#C9CFFF] uppercase">
              Offered skills
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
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
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="min-w-0 rounded-card border border-brand/20 bg-brand/[0.06] p-3">
            <p className="text-[0.64rem] font-semibold tracking-[0.14em] text-[#C9CFFF] uppercase">
              Offers
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {profileTarget.offered_skills.length > 0 ? (
                profileTarget.offered_skills.map((skill) => (
                  <SkillChip key={skill} label={skill} tone="offer" />
                ))
              ) : (
                <span className="text-xs text-muted">None listed</span>
              )}
            </div>
          </div>
          <div className="min-w-0 rounded-card border border-[#FF8A3D]/20 bg-[#FF8A3D]/[0.05] p-3">
            <p className="text-[0.64rem] font-semibold tracking-[0.14em] text-[#FFC59E] uppercase">
              Seeking
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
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

      {item.retrieval_sources.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {item.retrieval_sources.map((source) => (
            <span
              key={source}
              className="rounded-full border border-white/10 bg-white/[0.03] px-2 py-0.5 text-[0.68rem] text-muted"
            >
              {sourceLabel(source)}
            </span>
          ))}
        </div>
      )}

      {Object.keys(item.components).length > 0 && (
        <div className="mt-4">
          <div className="flex items-center gap-1.5">
            <Sparkles className="h-4 w-4 text-accent" aria-hidden="true" />
            <h4 className="text-xs font-semibold tracking-wide text-strong uppercase">
              Deterministic components
            </h4>
          </div>
          <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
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

      {item.reasons.length > 0 && (
        <div className="mt-4">
          <h4 className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-strong uppercase">
            <CheckCircle2 className="h-4 w-4 text-[#86EFAC]" aria-hidden="true" />
            Why this match
          </h4>
          <ul className="mt-2 space-y-1.5 text-sm leading-6 text-body">
            {item.reasons.map((reason, index) => (
              <li key={`${reason}-${index}`} className="flex gap-2">
                <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" aria-hidden="true" />
                <span>{reason}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {item.llm_assessment && (
        <LLMAssessmentDetails assessment={item.llm_assessment} />
      )}

      {item.llm_status === 'fallback' && (
        <p className="mt-3 inline-flex items-center gap-1.5 text-xs text-muted">
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
          Deterministic score shown; Gemma assessment unavailable for this candidate.
        </p>
      )}

      {isColdStart && (
        <p className="mt-4 rounded-card border border-line bg-white/[0.02] p-3 text-xs leading-5 text-muted">
          Cold-start suggestions are unscored and distributed across communities.
          Add your skills, interests, or goals in your profile to unlock personalized
          compatibility ranking.
        </p>
      )}

      <div className="mt-5 flex items-center justify-between border-t border-line/60 pt-4">
        <span className="text-xs text-muted">
          {sparkTarget ? `Spark ID: ${sparkTarget.id}` : 'Candidate profile'}
        </span>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            const recipientId = sparkTarget ? sparkTarget.owner_id : profileTarget?.id
            if (recipientId) {
              handleStartConversation(recipientId)
            }
          }}
        >
          <MessageSquare className="h-4 w-4" aria-hidden="true" />
          {sparkTarget ? 'Message creator' : 'Message'}
        </Button>
      </div>
    </article>
  )
}
