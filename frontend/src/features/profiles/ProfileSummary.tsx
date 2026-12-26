import {
  ArrowRight,
  Clock3,
  ShieldCheck,
  Target,
  UsersRound,
} from 'lucide-react'
import { Avatar } from '../../components/Avatar'
import { SkillChip } from '../../components/SkillChip'
import {
  formatMonthYear,
  labelForCommunity,
  labelForIntent,
  limitList,
  relativeActivity,
} from '../../lib/profile'
import type { DemoProfile } from '../../types'

interface ProfileSummaryProps {
  profile: DemoProfile
  variant?: 'compact' | 'full'
}

function SkillGroup({
  title,
  items,
  tone,
  limit,
}: {
  title: string
  items: string[]
  tone: 'offer' | 'need'
  limit?: number
}) {
  const { visible, remaining } =
    limit === undefined
      ? { visible: items, remaining: 0 }
      : limitList(items, limit)

  return (
    <div className="min-w-0">
      <p className="flex items-center gap-2 text-[0.68rem] font-semibold tracking-[0.16em] text-muted uppercase">
        <span
          aria-hidden="true"
          className={`h-1.5 w-1.5 rounded-full ${
            tone === 'offer' ? 'bg-brand-soft' : 'bg-[#FF8A3D]'
          }`}
        />
        {title}
      </p>
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        {visible.length > 0 ? (
          visible.map((item) => <SkillChip key={item} label={item} tone={tone} />)
        ) : (
          <span className="text-xs text-muted">Not listed</span>
        )}
        {remaining > 0 && (
          <span className="inline-flex items-center px-1 text-xs font-medium text-muted">
            +{remaining} more
          </span>
        )}
      </div>
    </div>
  )
}

export function ProfileSummary({
  profile,
  variant = 'compact',
}: ProfileSummaryProps) {
  const isFull = variant === 'full'
  const skillLimit = isFull ? undefined : 4

  return (
    <article
      aria-label={`${isFull ? 'Profile' : 'Demo profile'} for ${profile.display_name}`}
      className="relative overflow-hidden rounded-panel border border-line bg-card/80 p-6 shadow-card backdrop-blur-xl sm:p-7"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 -right-20 h-56 w-56 rounded-full bg-brand/20 blur-3xl"
      />

      <div className="relative">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3.5">
            <Avatar
              name={profile.display_name}
              community={profile.communities[0]}
              size={isFull ? 'xl' : 'lg'}
            />
            <div className="min-w-0">
              <p className="text-[0.68rem] font-semibold tracking-[0.18em] text-brand-soft uppercase">
                {isFull ? 'Your profile' : 'Exploring as'}
              </p>
              <h2 className="mt-1 font-display text-2xl leading-tight font-bold text-strong">
                {profile.display_name}
              </h2>
              <p className="mt-1.5 flex items-center gap-1.5 text-xs text-muted">
                <Clock3 className="h-3.5 w-3.5" aria-hidden="true" />
                {relativeActivity(profile.last_active_at)}
              </p>
            </div>
          </div>

          <span className="inline-flex items-center gap-1.5 rounded-full border border-accent/25 bg-accent/[0.08] px-2.5 py-1 text-[0.68rem] font-semibold tracking-[0.1em] text-[#B9F3FC] uppercase">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            {isFull ? 'Editable' : 'Demo'}
          </span>
        </div>

        <div className="mt-4 flex flex-wrap gap-1.5">
          {profile.communities.length > 0 ? (
            profile.communities.map((community) => (
              <span
                key={community}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.05] px-2.5 py-1 text-xs font-medium text-body"
              >
                <UsersRound className="h-3 w-3 text-muted" aria-hidden="true" />
                {labelForCommunity(community)}
              </span>
            ))
          ) : (
            <span className="text-xs text-muted">No communities selected</span>
          )}
        </div>

        <p className="mt-4 text-sm leading-6 text-body">{profile.bio}</p>

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <SkillGroup
            title="Can offer"
            items={profile.offered_skills}
            tone="offer"
            limit={skillLimit}
          />
          <SkillGroup
            title="Looking for"
            items={profile.seeking_skills}
            tone="need"
            limit={skillLimit}
          />
        </div>

        {isFull && (
          <>
            <div className="mt-6 rounded-card border border-line bg-panel/70 p-4">
              <h3 className="flex items-center gap-2 font-display text-sm font-semibold text-strong">
                <Target className="h-4 w-4 text-accent" aria-hidden="true" />
                What I&apos;m working toward
              </h3>
              <p className="mt-2 text-sm leading-6 text-body">
                {profile.goals || 'No goal listed.'}
              </p>
            </div>

            <div className="mt-6 grid gap-5 sm:grid-cols-2">
              <div className="min-w-0">
                <h3 className="text-[0.68rem] font-semibold tracking-[0.16em] text-muted uppercase">
                  Open to
                </h3>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {profile.intents.length > 0 ? (
                    profile.intents.map((intent) => (
                      <SkillChip
                        key={intent}
                        label={labelForIntent(intent)}
                        tone="offer"
                      />
                    ))
                  ) : (
                    <span className="text-xs text-muted">Not listed</span>
                  )}
                </div>
              </div>
              <div className="min-w-0">
                <h3 className="text-[0.68rem] font-semibold tracking-[0.16em] text-muted uppercase">
                  Interests
                </h3>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {profile.interests.length > 0 ? (
                    profile.interests.map((interest) => (
                      <SkillChip key={interest} label={interest} />
                    ))
                  ) : (
                    <span className="text-xs text-muted">Not listed</span>
                  )}
                </div>
              </div>
            </div>

            <dl className="mt-6 grid gap-3 rounded-card border border-line bg-panel/50 p-4 text-sm sm:grid-cols-3">
              <div>
                <dt className="text-xs text-muted">Discoverable</dt>
                <dd className="mt-0.5 font-medium text-strong">
                  {profile.discoverable ? 'Yes' : 'No'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Moderation</dt>
                <dd className="mt-0.5 font-medium text-strong">
                  {profile.moderation_state === 'allowed' ? 'Allowed' : 'Blocked'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Member since</dt>
                <dd className="mt-0.5 font-medium text-strong">
                  {formatMonthYear(profile.created_at)}
                </dd>
              </div>
            </dl>
          </>
        )}

        {!isFull && (
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
            <p className="min-w-0 text-xs leading-5 text-muted">
              <span className="text-body">Open to:</span>{' '}
              {profile.intents.length > 0
                ? profile.intents.map(labelForIntent).join(' · ')
                : 'No preferences listed'}
            </p>
            <a
              href="#/profile"
              className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-2 text-sm font-semibold text-[#B9C1FF] transition-colors hover:text-white"
              aria-label={`Open ${profile.display_name}'s profile`}
            >
              View profile
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </a>
          </div>
        )}
      </div>
    </article>
  )
}
