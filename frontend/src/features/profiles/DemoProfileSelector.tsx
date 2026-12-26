import {
  ArrowRight,
  Check,
  CircleAlert,
  LoaderCircle,
  UsersRound,
} from 'lucide-react'
import { Avatar } from '../../components/Avatar'
import { Button } from '../../components/Button'
import { SkillChip } from '../../components/SkillChip'
import {
  labelForCommunity,
  labelForIntent,
  limitList,
  relativeActivity,
} from '../../lib/profile'
import type { DemoProfile } from '../../types'

interface DemoProfileSelectorProps {
  profiles: DemoProfile[]
  activeProfileId: string | null
  selectingId: string | null
  error: string | null
  onSelect: (profileId: string) => void
}

function CardSkillGroup({
  title,
  items,
  tone,
}: {
  title: string
  items: string[]
  tone: 'offer' | 'need'
}) {
  const { visible, remaining } = limitList(items, 3)

  return (
    <div className="min-w-0">
      <p className="text-[0.66rem] font-semibold tracking-[0.15em] text-muted uppercase">
        {title}
      </p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {visible.length > 0 ? (
          visible.map((item) => <SkillChip key={item} label={item} tone={tone} />)
        ) : (
          <span className="text-xs text-muted">Not listed</span>
        )}
        {remaining > 0 && (
          <span className="inline-flex items-center px-1 text-xs text-muted">
            +{remaining}
          </span>
        )}
      </div>
    </div>
  )
}

export function DemoProfileSelector({
  profiles,
  activeProfileId,
  selectingId,
  error,
  onSelect,
}: DemoProfileSelectorProps) {
  const isBusy = selectingId !== null

  if (profiles.length === 0) {
    return (
      <div
        role="status"
        className="rounded-panel border border-line bg-card/70 p-6 text-sm leading-6 text-body"
      >
        No demo profiles are available yet. Run{' '}
        <code className="rounded bg-white/[0.06] px-1.5 py-0.5 text-xs text-strong">
          uv run flask --app app setup-demo
        </code>{' '}
        in the backend folder, then reload this page.
      </div>
    )
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="inline-flex items-center gap-2 text-sm text-body">
          <UsersRound className="h-4 w-4 text-brand-soft" aria-hidden="true" />
          <span>
            <span className="font-semibold text-strong">{profiles.length}</span>{' '}
            synthetic profiles in this workspace
          </span>
        </p>
        <p className="text-xs text-muted">
          No passwords · stored in a signed cookie for 7 days
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2.5 rounded-card border border-[#FF8A3D]/30 bg-[#FF8A3D]/10 px-4 py-3 text-sm leading-6 text-[#FFD7BD]"
        >
          <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {profiles.map((profile) => {
          const isActive = profile.id === activeProfileId
          const isSelecting = selectingId === profile.id

          return (
            <li key={profile.id} className="min-w-0">
              <article
                aria-label={`${profile.display_name} demo profile`}
                className={`lift-card flex h-full flex-col rounded-card border p-5 ${
                  isActive
                    ? 'border-brand/60 bg-brand/[0.08]'
                    : 'border-line bg-card/65'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar
                      name={profile.display_name}
                      community={profile.communities[0]}
                      size="md"
                    />
                    <div className="min-w-0">
                      <h3 className="truncate font-display text-lg leading-tight font-semibold text-strong">
                        {profile.display_name}
                      </h3>
                      <p className="mt-1 truncate text-xs text-muted">
                        {profile.communities
                          .map(labelForCommunity)
                          .join(' · ')}
                      </p>
                    </div>
                  </div>

                  {isActive && (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-brand/40 bg-brand/[0.15] px-2.5 py-1 text-[0.66rem] font-semibold tracking-[0.1em] text-[#E0E4FF] uppercase">
                      <Check className="h-3 w-3" aria-hidden="true" />
                      Active
                    </span>
                  )}
                </div>

                <p className="mt-3 text-xs text-muted">
                  {relativeActivity(profile.last_active_at)}
                </p>

                <p className="mt-3 line-clamp-3 text-sm leading-6 text-body">
                  {profile.bio}
                </p>

                <div className="mt-4 grid gap-3 min-[440px]:grid-cols-2">
                  <CardSkillGroup
                    title="Can offer"
                    items={profile.offered_skills}
                    tone="offer"
                  />
                  <CardSkillGroup
                    title="Looking for"
                    items={profile.seeking_skills}
                    tone="need"
                  />
                </div>

                <p className="mt-4 text-xs leading-5 text-muted">
                  <span className="text-body">Open to:</span>{' '}
                  {profile.intents.map(labelForIntent).join(' · ')}
                </p>

                <div className="mt-auto pt-5">
                  {isActive ? (
                    <div
                      role="status"
                      className="flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-brand/40 bg-brand/10 px-4 text-sm font-semibold text-[#E0E4FF]"
                    >
                      <Check className="h-4 w-4" aria-hidden="true" />
                      Active demo profile
                    </div>
                  ) : (
                    <Button
                      variant="primary"
                      size="sm"
                      className="w-full"
                      onClick={() => onSelect(profile.id)}
                      disabled={isBusy}
                      aria-label={
                        isSelecting
                          ? `Selecting ${profile.display_name} as the demo profile`
                          : `Use ${profile.display_name} as the demo profile`
                      }
                    >
                      {isSelecting ? (
                        <>
                          <LoaderCircle
                            className="h-4 w-4 animate-spin"
                            aria-hidden="true"
                          />
                          Selecting…
                        </>
                      ) : (
                        <>
                          Use this profile
                          <ArrowRight className="h-4 w-4" aria-hidden="true" />
                        </>
                      )}
                    </Button>
                  )}
                </div>
              </article>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
