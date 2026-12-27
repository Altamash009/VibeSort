import { ArrowLeft, LoaderCircle, LogOut, UserRound } from 'lucide-react'
import { AlertBanner } from '../../components/AlertBanner'
import { Button } from '../../components/Button'
import { buttonClasses } from '../../lib/buttonStyles'
import type { DemoProfile, SessionResponse } from '../../types'
import { ProfileEditor } from './ProfileEditor'

interface ProfileViewProps {
  session: SessionResponse
  signingOut: boolean
  actionError: string | null
  onSignOut: () => void
  onProfileUpdated: (profile: DemoProfile) => void
}

export function ProfileView({
  session,
  signingOut,
  actionError,
  onSignOut,
  onProfileUpdated,
}: ProfileViewProps) {
  if (!session.authenticated) {
    return (
      <section className="rise-in mx-auto max-w-2xl py-4 sm:py-8">
        <div className="rounded-none border border-line bg-card/70 p-6 sm:p-10">
          <span className="flex h-12 w-12 items-center justify-center rounded-none border border-line bg-panel/70 text-brand-soft">
            <UserRound className="h-6 w-6" aria-hidden="true" />
          </span>
          <p className="mt-8 text-[0.68rem] font-semibold tracking-[0.22em] text-accent uppercase">
            Profile
          </p>
          <h1 className="mt-4 font-display text-[clamp(2.4rem,5vw,3.6rem)] leading-[0.98] font-normal tracking-[-0.025em] text-strong">
            Choose a demo profile first.
          </h1>
          <p className="mt-4 text-base leading-7 text-body">
            Profiles are editable once you enter the workspace with a demo
            identity. Pick a profile on the overview to update your details,
            skills, and collaboration preferences.
          </p>
          <a href="#/" className={buttonClasses('primary', 'md', 'mt-8')}>
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Go to demo selection
          </a>
        </div>
      </section>
    )
  }

  const profile = session.profile

  return (
    <section className="rise-in mx-auto max-w-4xl py-4 sm:py-8">
      <div className="mb-8 max-w-2xl border-b border-line pb-8">
        <p className="text-[0.68rem] font-semibold tracking-[0.22em] text-accent uppercase">
          Profile
        </p>
        <h1 className="mt-4 font-display text-[clamp(2.6rem,5vw,4.2rem)] leading-[0.96] font-normal tracking-[-0.028em] text-strong">
          Your profile, your words.
        </h1>
        <p className="mt-4 text-[0.95rem] leading-7 text-body">
          Update how you show up in the workspace. Your details, skills, and
          preferences save directly to the local SQLite database.
        </p>
      </div>

      <ProfileEditor
        key={profile.id}
        profile={profile}
        onProfileUpdated={onProfileUpdated}
      />

      {actionError && <AlertBanner className="mt-5">{actionError}</AlertBanner>}

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <a href="#/" className={buttonClasses('secondary')}>
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to overview
        </a>
        <Button variant="ghost" onClick={onSignOut} disabled={signingOut}>
          {signingOut ? (
            <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <LogOut className="h-4 w-4" aria-hidden="true" />
          )}
          {signingOut ? 'Clearing…' : 'Clear demo session'}
        </Button>
      </div>

      <p className="mt-6 text-xs leading-5 text-muted">
        Editable profile · your demo session stores only this profile&apos;s ID
        in a signed cookie.
      </p>
    </section>
  )
}
