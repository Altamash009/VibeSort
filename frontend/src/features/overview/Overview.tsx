import {
  ArrowDown,
  ArrowUpRight,
  CircleAlert,
  Compass,
  Handshake,
  Lightbulb,
  LoaderCircle,
  LogOut,
  Plus,
  ShieldCheck,
  Sparkles,
  UserRound,
  UsersRound,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { Button } from '../../components/Button'
import { buttonClasses } from '../../lib/buttonStyles'
import { SkillChip } from '../../components/SkillChip'
import type { Route } from '../../hooks/useHashRoute'
import type {
  DemoProfile,
  HealthResponse,
  SessionResponse,
} from '../../types'
import { DemoProfileSelector } from '../profiles/DemoProfileSelector'
import { ProfileSummary } from '../profiles/ProfileSummary'

interface OverviewProps {
  session: SessionResponse
  profiles: DemoProfile[]
  health: HealthResponse
  selectingId: string | null
  selectorOpen: boolean
  actionError: string | null
  signingOut: boolean
  onToggleSelector: () => void
  onSelectProfile: (profileId: string) => void
  onSignOut: () => void
}

interface WorkspaceModule {
  route: Exclude<Route, 'overview'>
  title: string
  status: 'Planned' | 'Ready'
  description: string
  icon: LucideIcon
}

const STEPS: Array<{ title: string; body: string; icon: LucideIcon }> = [
  {
    title: 'Say what you want to make happen',
    body: 'A Spark captures a concrete goal, the skills you need, and what you can offer in return.',
    icon: Lightbulb,
  },
  {
    title: 'Find complementary people',
    body: 'Matching combines semantic relevance with explicit skills, intent, and community context.',
    icon: UsersRound,
  },
  {
    title: 'Start with context',
    body: 'Connect through a specific Spark and keep the conversation grounded in what you both want to build.',
    icon: Handshake,
  },
]

const WORKSPACE_MODULES: WorkspaceModule[] = [
  {
    route: 'discover',
    title: 'Discover',
    status: 'Ready',
    description:
      'See Sparks and people ranked by deterministic hybrid compatibility, with factual reasons and optional Gemma explanations.',
    icon: Compass,
  },
  {
    route: 'my-sparks',
    title: 'My Sparks',
    status: 'Ready',
    description:
      'Draft a concrete ask, publish it when it is ready, and close it when the right people are found.',
    icon: Sparkles,
  },
  {
    route: 'connections',
    title: 'Connections',
    status: 'Planned',
    description:
      'Send Spark-specific requests and keep conversations tied to the thing you are making.',
    icon: Handshake,
  },
  {
    route: 'profile',
    title: 'Profile',
    status: 'Ready',
    description:
      'Edit your name, bio, skills, goals, collaboration preferences, and discoverability. Changes save directly to SQLite.',
    icon: UserRound,
  },
]

function SparkPatternPreview() {
  return (
    <div className="relative">
      <div
        aria-hidden="true"
        className="absolute -inset-6 rounded-[2.5rem] bg-brand/10 blur-2xl"
      />
      <div className="relative overflow-hidden rounded-panel border border-line bg-card/80 p-6 shadow-card backdrop-blur-xl sm:p-7">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 -right-16 h-48 w-48 rounded-full bg-accent/10 blur-3xl"
        />
        <div className="relative">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[0.68rem] font-semibold tracking-[0.2em] text-muted uppercase">
              The Spark pattern
            </span>
            <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[0.66rem] font-medium text-muted">
              Example
            </span>
          </div>

          <p className="mt-5 font-display text-2xl leading-snug font-semibold text-strong">
            “Find a React teammate for a civic-tech hackathon.”
          </p>

          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            <div className="rounded-card border border-[#FF8A3D]/25 bg-[#FF8A3D]/[0.07] p-4">
              <p className="text-[0.66rem] font-semibold tracking-[0.16em] text-[#FFC59E] uppercase">
                Looking for
              </p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                <SkillChip label="Product strategy" tone="need" />
                <SkillChip label="User research" tone="need" />
                <SkillChip label="Storytelling" tone="need" />
              </div>
            </div>
            <div className="rounded-card border border-brand/25 bg-brand/[0.08] p-4">
              <p className="text-[0.66rem] font-semibold tracking-[0.16em] text-[#C9CFFF] uppercase">
                Can offer
              </p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                <SkillChip label="React" tone="offer" />
                <SkillChip label="TypeScript" tone="offer" />
                <SkillChip label="UI/UX design" tone="offer" />
              </div>
            </div>
          </div>

          <div className="mt-5 flex items-start gap-2.5 rounded-card border border-line bg-panel/60 px-4 py-3 text-sm leading-6 text-body">
            <Sparkles
              className="mt-0.5 h-4 w-4 shrink-0 text-accent"
              aria-hidden="true"
            />
            <p>
              Matched on complementary skills, shared intent, and community
              context — not job titles.
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}

export function Overview({
  session,
  profiles,
  health,
  selectingId,
  selectorOpen,
  actionError,
  signingOut,
  onToggleSelector,
  onSelectProfile,
  onSignOut,
}: OverviewProps) {
  const profile = session.authenticated ? session.profile : null
  const communityCount = new Set(
    profiles.flatMap((item) => item.communities),
  ).size
  const encoderStatus = health.encoder.status.replace(/_/g, ' ')
  const vectorStatus = health.vector_search.status.replace(/_/g, ' ')

  const stats = [
    {
      value: health.database.profiles,
      label: 'Demo profiles',
      detail: 'Synthetic identities in SQLite',
    },
    {
      value: health.database.published_sparks,
      label: 'Published Sparks',
      detail: 'Concrete things people want to make happen',
    },
    {
      value: communityCount,
      label: 'Communities',
      detail: 'Represented across demo profiles',
    },
  ]

  return (
    <div>
      <section
        aria-labelledby="hero-heading"
        className="grid items-center gap-10 py-4 sm:py-8 lg:grid-cols-[1.08fr_0.92fr] lg:gap-12"
      >
        <div className="rise-in">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-2 rounded-full border border-accent/25 bg-accent/[0.07] px-3 py-1 text-[0.68rem] font-semibold tracking-[0.16em] text-[#B9F3FC] uppercase">
              <span
                aria-hidden="true"
                className="status-dot h-1.5 w-1.5 rounded-full bg-accent"
              />
              Local workspace
            </span>
            <span className="text-xs text-muted">
              Local prototype · SQLite-backed
            </span>
          </div>

          <h1
            id="hero-heading"
            className="mt-6 max-w-[13ch] font-display text-[clamp(2.5rem,5.4vw,4.35rem)] leading-[1.03] font-bold tracking-[-0.035em] text-strong"
          >
            What do you want to make happen?
          </h1>

          {profile ? (
            <p className="mt-6 max-w-xl text-base leading-7 text-body sm:text-lg sm:leading-8">
              You&apos;re exploring as{' '}
              <span className="font-semibold text-strong">
                {profile.display_name}
              </span>
              . Your profile, Sparks, and Discover matches are live in local
              SQLite — update your details, draft a Spark, or explore compatible
              people and Sparks. Connections arrive next.
            </p>
          ) : (
            <p className="mt-6 max-w-xl text-base leading-7 text-body sm:text-lg sm:leading-8">
              VibeSort connects coders, entrepreneurs, gamers, and creators
              around a Spark — a specific thing you want to build, learn, or
              play. Start with a demo profile to edit your profile, publish
              Sparks, and explore personalized matches.
            </p>
          )}

          <div className="mt-8 flex flex-wrap items-center gap-3">
            {profile ? (
              <>
                <a href="#/my-sparks" className={buttonClasses('primary')}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Create a Spark
                </a>
                <a href="#/discover" className={buttonClasses('secondary')}>
                  <Compass className="h-4 w-4" aria-hidden="true" />
                  Discover matches
                </a>
                <a href="#/profile" className={buttonClasses('secondary')}>
                  <UserRound className="h-4 w-4" aria-hidden="true" />
                  Edit my profile
                </a>
              </>
            ) : (
              <>
                <a href="#demo-profiles" className={buttonClasses('primary')}>
                  <ArrowDown className="h-4 w-4" aria-hidden="true" />
                  Choose a demo profile
                </a>
                <a href="#how-it-works" className={buttonClasses('secondary')}>
                  How it works
                </a>
              </>
            )}
          </div>

          <p className="mt-5 flex items-center gap-2 text-xs text-muted">
            <ShieldCheck className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
            Local demo session · no password required
          </p>
        </div>

        <div className="rise-in" style={{ animationDelay: '90ms' }}>
          {profile ? (
            <ProfileSummary profile={profile} variant="compact" />
          ) : (
            <SparkPatternPreview />
          )}
        </div>
      </section>

      <section aria-label="Workspace summary" className="mt-12 sm:mt-16">
        <div className="grid gap-3 sm:grid-cols-3">
          {stats.map((stat) => (
            <div
              key={stat.label}
              className="rounded-card border border-line bg-white/[0.03] px-5 py-4 backdrop-blur-sm"
            >
              <p className="font-display text-3xl font-bold tracking-[-0.03em] text-strong">
                {stat.value}
              </p>
              <p className="mt-1 text-sm font-medium text-body">{stat.label}</p>
              <p className="mt-0.5 text-xs leading-5 text-muted">
                {stat.detail}
              </p>
            </div>
          ))}
        </div>
        <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="status-dot h-1.5 w-1.5 rounded-full bg-accent"
            />
            Local SQLite data
          </span>
          <span aria-hidden="true">·</span>
          <span>Encoder: {encoderStatus}</span>
          <span aria-hidden="true">·</span>
          <span>Vector search: {vectorStatus}</span>
        </p>
      </section>

      {profile ? (
        <section
          aria-labelledby="demo-identity-heading"
          className="mt-14 scroll-mt-36 sm:mt-20 lg:scroll-mt-28"
        >
          <div className="rounded-panel border border-line bg-panel/60 p-6 backdrop-blur-sm sm:p-8">
            <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
              <div className="max-w-2xl">
                <p className="text-[0.68rem] font-semibold tracking-[0.2em] text-brand-soft uppercase">
                  Demo identity
                </p>
                <h2
                  id="demo-identity-heading"
                  className="mt-2 font-display text-2xl font-bold text-strong sm:text-3xl"
                >
                  You&apos;re exploring as {profile.display_name}
                </h2>
                <p className="mt-3 text-sm leading-6 text-body">
                  Switch demo profiles to see VibeSort through another synthetic
                  participant. Your choice is stored in a signed cookie and
                  restored when you refresh.
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap gap-2.5">
                <Button
                  variant="secondary"
                  onClick={onToggleSelector}
                  aria-expanded={selectorOpen}
                  aria-controls="demo-profile-selector"
                >
                  {selectorOpen ? 'Hide profile switcher' : 'Switch demo profile'}
                </Button>
                <Button
                  variant="ghost"
                  onClick={onSignOut}
                  disabled={signingOut}
                >
                  {signingOut ? (
                    <LoaderCircle
                      className="h-4 w-4 animate-spin"
                      aria-hidden="true"
                    />
                  ) : (
                    <LogOut className="h-4 w-4" aria-hidden="true" />
                  )}
                  {signingOut ? 'Clearing…' : 'Clear session'}
                </Button>
              </div>
            </div>

            {actionError && !selectorOpen && (
              <div
                role="alert"
                className="mt-5 flex items-start gap-2.5 rounded-card border border-[#FF8A3D]/30 bg-[#FF8A3D]/10 px-4 py-3 text-sm leading-6 text-[#FFD7BD]"
              >
                <CircleAlert
                  className="mt-0.5 h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                <span>{actionError}</span>
              </div>
            )}
          </div>

          {selectorOpen && (
            <div
              id="demo-profile-selector"
              className="mt-6 scroll-mt-36 lg:scroll-mt-28"
            >
              <DemoProfileSelector
                profiles={profiles}
                activeProfileId={profile.id}
                selectingId={selectingId}
                error={actionError}
                onSelect={onSelectProfile}
              />
            </div>
          )}
        </section>
      ) : (
        <section
          id="demo-profiles"
          aria-labelledby="demo-profiles-heading"
          className="mt-14 scroll-mt-36 sm:mt-20 lg:scroll-mt-28"
        >
          <div className="mb-6 max-w-2xl">
            <p className="text-[0.68rem] font-semibold tracking-[0.2em] text-brand-soft uppercase">
              Start here
            </p>
            <h2
              id="demo-profiles-heading"
              className="mt-2 font-display text-3xl font-bold text-strong sm:text-4xl"
            >
              Choose a demo profile
            </h2>
            <p className="mt-3 text-base leading-7 text-body">
              Pick a seeded identity to enter the workspace. VibeSort stores your
              choice in a signed cookie, so a refresh keeps you in the same demo
              session.
            </p>
          </div>
          <DemoProfileSelector
            profiles={profiles}
            activeProfileId={null}
            selectingId={selectingId}
            error={actionError}
            onSelect={onSelectProfile}
          />
        </section>
      )}

      <section
        id="how-it-works"
        aria-labelledby="how-it-works-heading"
        className="mt-16 scroll-mt-36 sm:mt-24 lg:scroll-mt-28"
      >
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <p className="text-[0.68rem] font-semibold tracking-[0.2em] text-brand-soft uppercase">
              How it works
            </p>
            <h2
              id="how-it-works-heading"
              className="mt-2 font-display text-3xl font-bold text-strong sm:text-4xl"
            >
              From a goal to the right people.
            </h2>
            <p className="mt-3 text-base leading-7 text-body">
              A Spark is a concrete ask. VibeSort looks beyond job titles to find
              people who complement what you can already do.
            </p>
          </div>
          <span className="inline-flex w-fit items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs text-muted">
            Matching and connections are next
          </span>
        </div>

        <ol className="mt-8 grid gap-4 md:grid-cols-3">
          {STEPS.map((step, index) => {
            const StepIcon = step.icon
            return (
              <li
                key={step.title}
                className="lift-card rounded-panel border border-line bg-card/60 p-6"
              >
                <div className="flex items-center justify-between">
                  <span className="font-display text-sm font-bold tracking-[0.08em] text-brand-soft">
                    0{index + 1}
                  </span>
                  <span className="flex h-10 w-10 items-center justify-center rounded-card border border-white/10 bg-white/[0.04] text-accent">
                    <StepIcon className="h-5 w-5" aria-hidden="true" />
                  </span>
                </div>
                <h3 className="mt-6 font-display text-xl leading-snug font-semibold text-strong">
                  {step.title}
                </h3>
                <p className="mt-2 text-sm leading-6 text-body">{step.body}</p>
              </li>
            )
          })}
        </ol>
      </section>

      <section
        aria-labelledby="workspace-heading"
        className="mt-16 sm:mt-24"
      >
        <div className="max-w-2xl">
          <p className="text-[0.68rem] font-semibold tracking-[0.2em] text-brand-soft uppercase">
            Inside the workspace
          </p>
          <h2
            id="workspace-heading"
            className="mt-2 font-display text-3xl font-bold text-strong sm:text-4xl"
          >
            {profile ? 'Where to next?' : 'What you will be able to do'}
          </h2>
          <p className="mt-3 text-base leading-7 text-body">
            Four spaces keep discovery, action, and follow-through separate —
            and every module tells you honestly what is ready today.
          </p>
        </div>

        <div className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {WORKSPACE_MODULES.map((module) => {
            const ModuleIcon = module.icon
            const isReady = module.status === 'Ready'
            return (
              <a
                key={module.route}
                href={`#/${module.route}`}
                className="lift-card group flex h-full flex-col rounded-panel border border-line bg-card/60 p-6"
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="flex h-11 w-11 items-center justify-center rounded-card border border-white/10 bg-white/[0.05] text-brand-soft">
                    <ModuleIcon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <span
                    className={`rounded-full border px-2.5 py-1 text-[0.66rem] font-semibold tracking-[0.1em] uppercase ${
                      isReady
                        ? 'border-accent/25 bg-accent/[0.08] text-[#B9F3FC]'
                        : 'border-white/10 bg-white/[0.04] text-muted'
                    }`}
                  >
                    {module.status}
                  </span>
                </div>
                <h3 className="mt-5 font-display text-xl font-semibold text-strong">
                  {module.title}
                </h3>
                <p className="mt-2 flex-1 text-sm leading-6 text-body">
                  {module.description}
                </p>
                <span className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-[#B9C1FF] transition-colors group-hover:text-white">
                  Open {module.title}
                  <ArrowUpRight
                    className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                    aria-hidden="true"
                  />
                </span>
              </a>
            )
          })}
        </div>
      </section>
    </div>
  )
}
