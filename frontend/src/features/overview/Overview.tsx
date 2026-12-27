import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  CircleAlert,
  FolderKanban,
  LoaderCircle,
  LogOut,
  MessageSquare,
  Sparkles,
} from 'lucide-react'
import { Avatar } from '../../components/Avatar'
import { Button } from '../../components/Button'
import { buttonClasses } from '../../lib/buttonStyles'
import type { DemoProfile, SessionResponse } from '../../types'
import { DemoProfileSelector } from '../profiles/DemoProfileSelector'

interface OverviewProps {
  session: SessionResponse
  profiles: DemoProfile[]
  selectingId: string | null
  selectorOpen: boolean
  actionError: string | null
  signingOut: boolean
  onToggleSelector: () => void
  onSelectProfile: (profileId: string) => void
  onSignOut: () => void
}

interface Community {
  id: string
  number: string
  name: string
  image: string
  imageAlt: string
  description: string
}

const SHELL = 'mx-auto w-full max-w-[1440px] px-5 sm:px-8 lg:px-16'
const EYEBROW = 'text-[0.66rem] font-semibold tracking-[0.24em] uppercase'

const COMMUNITIES: Community[] = [
  {
    id: 'coders',
    number: '01',
    name: 'Coders',
    image: '/images/community-coders.webp',
    imageAlt: 'A laptop open to source code in warm studio light.',
    description:
      'Engineers and designers who want to build something real with people who complement their craft.',
  },
  {
    id: 'startup',
    number: '02',
    name: 'Startup Enthusiasts',
    image: '/images/community-startup.webp',
    imageAlt: 'Two founders talking over a laptop at a wooden table.',
    description:
      'Founders and early collaborators looking for a co-builder, a fresh perspective, or the first step.',
  },
  {
    id: 'gamers',
    number: '03',
    name: 'Gamers',
    image: '/images/community-gamers.webp',
    imageAlt: 'Gamers wearing headsets at a row of computers.',
    description:
      'Players and teams looking for people to compete with, learn from, and build communities around.',
  },
  {
    id: 'creators',
    number: '04',
    name: 'Content Creators',
    image: '/images/community-creators.webp',
    imageAlt: 'A creator recording a video at home with a camera on a tripod.',
    description:
      'Filmmakers, writers, and streamers looking for collaborators who bring another craft to the frame.',
  },
]

const STEPS = [
  {
    title: 'Shape your profile',
    body: 'Name what you can offer, what you want to learn, the communities you belong to, and the goals that matter.',
  },
  {
    title: 'Publish a Spark',
    body: 'Describe one concrete thing you want to build, learn, play, or create — and the skills you need to get there.',
  },
  {
    title: 'Discover with context',
    body: 'Hybrid matching combines meaning, skills, intent, and community so the strongest fits rise above the noise.',
  },
  {
    title: 'Begin the conversation',
    body: 'Start with a specific reason to talk, then carry the momentum into a shared workspace.',
  },
]

const EXPLANATION_SIGNALS = [
  {
    number: '01',
    title: 'Shared intent',
    body: 'You are both looking to build, learn, play, or create in a similar way.',
  },
  {
    number: '02',
    title: 'Complementary skills',
    body: 'What one person offers lines up with what the other is looking for.',
  },
  {
    number: '03',
    title: 'Community and context',
    body: 'Common ground in communities, interests, and goals gives the conversation a place to start.',
  },
]

const AI_CAPABILITIES = [
  {
    number: '01',
    title: 'Semantic vector search',
    body: 'Embeddings retrieve people and Sparks by meaning and context, not just keyword overlap.',
  },
  {
    number: '02',
    title: 'Hybrid ranking',
    body: 'Deterministic signals — skills, intent, community, goals, and freshness — balance semantic relevance for a grounded shortlist.',
  },
  {
    number: '03',
    title: 'Grounded explanations',
    body: 'Optional Gemma assessments explain shared ground, complementary strengths, and gaps using available profile and Spark data. When the model is unavailable, deterministic reasons remain.',
  },
]

const COLLABORATION_FEATURES = [
  {
    icon: MessageSquare,
    title: 'Conversations with a reason',
    body: 'Every thread can stay tied to the Spark that started it.',
  },
  {
    icon: FolderKanban,
    title: 'A shared place to follow through',
    body: 'Tasks, notes, resources, and activity keep the work visible to both people.',
  },
  {
    icon: Sparkles,
    title: 'Optional AI that stays on the record',
    body: 'Grounded workspace summaries help clarify progress and next steps without replacing the facts.',
  },
]

function EntrySection({
  session,
  profiles,
  selectingId,
  selectorOpen,
  actionError,
  signingOut,
  onToggleSelector,
  onSelectProfile,
  onSignOut,
}: OverviewProps) {
  const profile = session.authenticated ? session.profile : null

  return (
    <section
      id="demo-profiles"
      aria-labelledby="demo-profiles-heading"
      className="scroll-mt-24 border-y border-line bg-panel"
    >
      <div className={`${SHELL} py-16 lg:py-24`}>
        {profile ? (
          <>
            <div className="flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
              <div className="max-w-2xl">
                <p className={`${EYEBROW} text-accent`}>Demo identity</p>
                <div className="mt-5 flex items-center gap-4">
                  <Avatar
                    name={profile.display_name}
                    community={profile.communities[0]}
                    size="lg"
                  />
                  <div>
                    <h2
                      id="demo-profiles-heading"
                      className="font-display text-[clamp(2rem,3.4vw,3rem)] leading-none text-strong"
                    >
                      You&rsquo;re exploring as {profile.display_name}.
                    </h2>
                    <p className="mt-2 text-sm leading-6 text-body">
                      Switch identities to see VibeSort through another
                      synthetic participant.
                    </p>
                  </div>
                </div>
              </div>
              <div className="flex shrink-0 flex-wrap gap-3">
                <a href="#/profile" className={buttonClasses('primary')}>
                  Edit my profile
                </a>
                <Button
                  variant="secondary"
                  onClick={onToggleSelector}
                  aria-expanded={selectorOpen}
                  aria-controls="demo-profile-selector"
                >
                  {selectorOpen
                    ? 'Hide profile switcher'
                    : 'Switch demo profile'}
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
                className="mt-6 flex items-start gap-2.5 border border-[#8c3b2e]/35 bg-[#8c3b2e]/[0.06] px-4 py-3 text-sm leading-6 text-[#7e3327]"
              >
                <CircleAlert
                  className="mt-0.5 h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                <span>{actionError}</span>
              </div>
            )}

            {selectorOpen && (
              <div id="demo-profile-selector" className="mt-10">
                <DemoProfileSelector
                  profiles={profiles}
                  activeProfileId={profile.id}
                  selectingId={selectingId}
                  error={actionError}
                  onSelect={onSelectProfile}
                />
              </div>
            )}
          </>
        ) : (
          <>
            <div className="max-w-3xl">
              <p className={`${EYEBROW} text-accent`}>Enter the workspace</p>
              <h2
                id="demo-profiles-heading"
                className="mt-3 font-display text-[clamp(2.4rem,4.8vw,4.25rem)] leading-[0.98] tracking-[-0.025em] text-strong"
              >
                Start with a demo profile.
              </h2>
              <p className="mt-4 max-w-2xl text-base leading-7 text-body">
                Choose one of {profiles.length} seeded identities to explore
                VibeSort end to end. No password is needed; your choice is
                stored in a signed cookie and restored when you refresh.
              </p>
            </div>
            <div className="mt-10">
              <DemoProfileSelector
                profiles={profiles}
                activeProfileId={null}
                selectingId={selectingId}
                error={actionError}
                onSelect={onSelectProfile}
              />
            </div>
          </>
        )}
      </div>
    </section>
  )
}

export function Overview(props: OverviewProps) {
  const { session } = props
  const profile = session.authenticated ? session.profile : null
  const entryHref = profile ? '#/discover' : '#demo-profiles'
  const primaryHeroCta = profile ? '#/discover' : '#demo-profiles'

  return (
    <div className="bg-canvas">
      <section
        aria-labelledby="hero-heading"
        className="relative isolate flex min-h-[100svh] overflow-hidden bg-[#1b1411] text-[#f3eee6]"
      >
        <picture className="absolute inset-0 -z-20 block h-full w-full">
          <source
            media="(max-width: 767px)"
            srcSet="/images/hero-community-mobile.webp"
            type="image/webp"
          />
          <img
            src="/images/hero-community.webp"
            alt="An editorial collage of four communities: a coder at work, a founder pitching to a team, a gamer at a competition desk, and a content creator filming with a camera and ring light."
            className="h-full w-full object-cover object-center"
            width={2400}
            height={1350}
            fetchPriority="high"
            decoding="async"
          />
        </picture>
        <div
          aria-hidden="true"
          className="absolute inset-0 -z-10 bg-[#1b1411]/60 md:bg-[#1b1411]/25 lg:hidden"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 -z-10 hidden bg-gradient-to-r from-[#1b1411]/80 via-[#1b1411]/30 to-transparent lg:block"
        />

        <div
          className={`${SHELL} relative z-10 flex min-h-[100svh] w-full flex-col justify-end pt-32 pb-14 sm:pt-36 sm:pb-16 lg:justify-center lg:pt-32 lg:pb-24`}
        >
          <div className="rise-in max-w-[700px]">
            <p className={`${EYEBROW} flex items-center gap-3 text-[#e3c1a7]`}>
              <span
                aria-hidden="true"
                className="inline-block h-px w-8 bg-[#e3c1a7]"
              />
              Four communities, one room
            </p>

            <h1
              id="hero-heading"
              className="mt-6 font-display text-[clamp(2.9rem,8.2vw,7.75rem)] leading-[0.91] font-normal tracking-[-0.03em] text-[#f8f1e8]"
            >
              Find Your People.
              <br />
              <em className="font-light text-[#d9a887]">
                Build What&rsquo;s Next.
              </em>
            </h1>

            <p className="mt-7 max-w-[34rem] text-[0.98rem] leading-7 text-[#f3eee6]/85 sm:text-lg sm:leading-8">
              An intelligent space where coders, founders, gamers, and creators
              discover people who share their ambition.
            </p>

            <div className="mt-9 flex flex-wrap items-center gap-3">
              <a
                href={primaryHeroCta}
                className="inline-flex min-h-12 items-center justify-center gap-2 bg-[#f3eee6] px-6 text-sm font-semibold text-[#2b231f] transition-colors duration-200 hover:bg-[#f8f1e8] focus-visible:outline-[#f3eee6]"
              >
                Explore VibeSort
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </a>
              <a
                href="#communities"
                className="inline-flex min-h-12 items-center justify-center gap-2 border border-[#f3eee6]/45 px-6 text-sm font-semibold text-[#f8f1e8] transition-colors duration-200 hover:border-[#f3eee6] hover:bg-[#f3eee6]/10 focus-visible:outline-[#f3eee6]"
              >
                Discover Communities
                <ArrowDown className="h-4 w-4" aria-hidden="true" />
              </a>
            </div>

            <ol
              aria-label="Communities on VibeSort"
              className="mt-12 grid max-w-[620px] grid-cols-2 gap-x-6 gap-y-3 border-t border-[#f3eee6]/20 pt-5 sm:grid-cols-4 sm:gap-x-4"
            >
              {COMMUNITIES.map((community) => (
                <li
                  key={community.id}
                  className="text-[0.62rem] font-semibold tracking-[0.14em] text-[#f3eee6]/85 uppercase"
                >
                  <span className="mr-2 text-[#d9a887]">
                    {community.number}
                  </span>
                  {community.name}
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      <section
        id="communities"
        aria-labelledby="communities-heading"
        className="scroll-mt-20 bg-canvas py-24 lg:py-36"
      >
        <div className={SHELL}>
          <div className="flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-3xl">
              <p className={`${EYEBROW} text-accent`}>Built for the curious</p>
              <h2
                id="communities-heading"
                className="mt-4 font-display text-[clamp(2.6rem,5.4vw,5rem)] leading-[0.96] font-normal tracking-[-0.028em] text-strong"
              >
                Four communities.
                <br />
                <em className="text-mocha">One place to build.</em>
              </h2>
            </div>
            <p className="max-w-sm text-sm leading-7 text-body lg:pb-2">
              Different disciplines, shared ambition. VibeSort helps each find
              the people who complete the picture.
            </p>
          </div>

          <div className="mt-12 grid gap-x-5 gap-y-12 sm:grid-cols-2 lg:mt-16 xl:grid-cols-4">
            {COMMUNITIES.map((community) => (
              <a
                key={community.id}
                href="#/discover"
                aria-label={`Explore ${community.name} on Discover`}
                className="group block"
              >
                <article>
                  <div className="relative aspect-[4/3] overflow-hidden bg-elevated sm:aspect-[4/5]">
                    <img
                      src={community.image}
                      alt={community.imageAlt}
                      loading="lazy"
                      decoding="async"
                      width={1000}
                      height={1250}
                      className="h-full w-full object-cover object-[center_35%] transition-transform duration-700 ease-out group-hover:scale-[1.03] sm:object-center"
                    />
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 bg-gradient-to-t from-[#1b1411]/80 via-[#1b1411]/10 to-transparent"
                    />
                    <span className="absolute top-4 left-4 font-display text-2xl leading-none text-[#f3eee6]">
                      {community.number}
                    </span>
                    <div className="absolute inset-x-0 bottom-0 p-5">
                      <p className="text-[0.6rem] font-semibold tracking-[0.22em] text-[#e8d8c7]/80 uppercase">
                        Community
                      </p>
                      <h3 className="mt-1.5 font-display text-[1.9rem] leading-[0.95] text-[#f8f1e8]">
                        {community.name}
                      </h3>
                    </div>
                  </div>
                  <p className="mt-4 text-sm leading-6 text-body">
                    {community.description}
                  </p>
                  <span className="mt-4 inline-flex min-h-11 items-center gap-2 border-b border-accent/40 pb-1 text-[0.66rem] font-semibold tracking-[0.16em] text-accent uppercase transition-colors group-hover:border-strong group-hover:text-strong">
                    Explore community
                    <ArrowRight
                      className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1"
                      aria-hidden="true"
                    />
                  </span>
                </article>
              </a>
            ))}
          </div>
        </div>
      </section>

      <section
        aria-labelledby="connections-heading"
        className="bg-panel py-24 lg:py-36"
      >
        <div
          className={`${SHELL} grid items-center gap-14 lg:grid-cols-[0.9fr_1.1fr] lg:gap-24`}
        >
          <div>
            <p className={`${EYEBROW} text-accent`}>Meaningful connections</p>
            <h2
              id="connections-heading"
              className="mt-4 font-display text-[clamp(2.6rem,5.2vw,4.8rem)] leading-[0.96] font-normal tracking-[-0.028em] text-strong"
            >
              Discover meaningful
              <br />
              <em className="text-mocha">connections.</em>
            </h2>
            <p className="mt-6 max-w-lg text-base leading-7 text-body">
              Not a feed of faces. A focused view of people who fit the thing
              you are trying to make — and a clear explanation of why.
            </p>
            <p className="mt-4 max-w-lg text-base leading-7 text-body">
              VibeSort looks past job titles and surface keywords to understand
              what you bring, what you need, and where you want to go next.
            </p>
            <a href="#/discover" className="editorial-link mt-8">
              Explore Discover
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </a>
          </div>

          <div className="border border-line-strong bg-card p-7 sm:p-10 lg:p-12">
            <div className="flex items-center justify-between gap-4 border-b border-line pb-4 text-[0.62rem] font-semibold tracking-[0.18em] uppercase">
              <span className="text-muted">How a match is explained</span>
              <span className="text-accent">VibeSort</span>
            </div>

            <p className="mt-9 text-[0.62rem] font-semibold tracking-[0.2em] text-accent uppercase">
              Why this fits
            </p>
            <p className="mt-3 font-display text-[clamp(2.2rem,3.8vw,3.4rem)] leading-[1.02] text-strong italic">
              &ldquo;Shared direction,
              <br />
              different strengths.&rdquo;
            </p>

            <ol className="mt-9 border-t border-line">
              {EXPLANATION_SIGNALS.map((signal) => (
                <li
                  key={signal.number}
                  className="grid grid-cols-[2.25rem_1fr] gap-3 border-b border-line py-5"
                >
                  <span className="font-display text-xl leading-none text-accent">
                    {signal.number}
                  </span>
                  <div>
                    <h3 className="font-display text-[1.4rem] leading-none text-strong">
                      {signal.title}
                    </h3>
                    <p className="mt-2 text-sm leading-6 text-body">
                      {signal.body}
                    </p>
                  </div>
                </li>
              ))}
            </ol>

            <div className="mt-7 flex items-start gap-3 bg-panel/70 p-4 text-xs leading-5 text-muted">
              <Sparkles
                className="mt-0.5 h-4 w-4 shrink-0 text-accent"
                aria-hidden="true"
              />
              <p>
                Explanations are drawn from declared profile and Spark
                information — never from invented credentials.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section
        aria-labelledby="how-it-works-heading"
        className="bg-canvas py-24 lg:py-36"
      >
        <div className={SHELL}>
          <div className="max-w-3xl">
            <p className={`${EYEBROW} text-accent`}>How VibeSort works</p>
            <h2
              id="how-it-works-heading"
              className="mt-4 font-display text-[clamp(2.6rem,5.2vw,4.8rem)] leading-[0.96] font-normal tracking-[-0.028em] text-strong"
            >
              From first thought
              <br />
              <em className="text-mocha">to first message.</em>
            </h2>
            <p className="mt-5 max-w-xl text-base leading-7 text-body">
              Built around concrete intents, not endless browsing. Each step
              gives the next conversation a stronger place to begin.
            </p>
          </div>

          <ol className="mt-12 grid gap-x-6 gap-y-12 sm:grid-cols-2 lg:mt-16 lg:grid-cols-4">
            {STEPS.map((step, index) => (
              <li key={step.title} className="border-t border-line-strong pt-5">
                <span className="font-display text-5xl leading-none text-accent">
                  {String(index + 1).padStart(2, '0')}
                </span>
                <h3 className="mt-7 font-display text-[1.75rem] leading-tight text-strong">
                  {step.title}
                </h3>
                <p className="mt-3 text-sm leading-6 text-body">{step.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <EntrySection {...props} />

      <section
        aria-labelledby="ai-discovery-heading"
        className="bg-[#2b231f] text-[#f3eee6]"
      >
        <div
          className={`${SHELL} grid gap-14 py-24 lg:grid-cols-[0.95fr_1.05fr] lg:gap-24 lg:py-36`}
        >
          <div>
            <p className={`${EYEBROW} text-[#d9a887]`}>AI-powered discovery</p>
            <h2
              id="ai-discovery-heading"
              className="mt-4 font-display text-[clamp(2.6rem,5.2vw,4.8rem)] leading-[0.96] font-normal tracking-[-0.028em] text-[#f8f1e8]"
            >
              Less noise.
              <br />
              <em className="text-[#d9a887]">More signal.</em>
            </h2>
            <p className="mt-6 max-w-lg text-base leading-7 text-[#f3eee6]/70">
              VibeSort combines semantic search, structured compatibility, and
              optional Gemma assessment to bring the right people into view.
              Every ranking stays anchored in declared skills, intents,
              communities, and goals.
            </p>
            <a
              href="#/discover"
              className="mt-9 inline-flex min-h-11 items-center gap-2 border-b border-[#f3eee6]/40 pb-1 text-[0.7rem] font-semibold tracking-[0.16em] text-[#f8f1e8] uppercase transition-colors hover:border-[#f8f1e8] focus-visible:outline-[#f3eee6]"
            >
              See discovery in action
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </a>

            <div className="mt-12 max-w-lg border-l border-[#d9a887]/70 pl-5 text-xs leading-5 text-[#f3eee6]/60">
              Compatibility scores are relative signals for ranking and
              explanation — never probabilities of success.
            </div>
          </div>

          <ol className="border-t border-[#f3eee6]/15">
            {AI_CAPABILITIES.map((capability) => (
              <li
                key={capability.number}
                className="grid gap-4 border-b border-[#f3eee6]/15 py-7 sm:grid-cols-[3.5rem_1fr] sm:gap-6 lg:py-9"
              >
                <span className="font-display text-4xl leading-none text-[#d9a887]">
                  {capability.number}
                </span>
                <div>
                  <h3 className="font-display text-[1.9rem] leading-none text-[#f8f1e8]">
                    {capability.title}
                  </h3>
                  <p className="mt-3 max-w-xl text-sm leading-7 text-[#f3eee6]/65">
                    {capability.body}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section
        aria-labelledby="collaboration-heading"
        className="bg-canvas py-24 lg:py-36"
      >
        <div
          className={`${SHELL} grid items-center gap-14 lg:grid-cols-2 lg:gap-20`}
        >
          <div>
            <div className="aspect-[3/2] overflow-hidden bg-elevated">
              <img
                src="/images/collaboration.webp"
                alt="A small team talking through a project around a shared desk."
                loading="lazy"
                decoding="async"
                width={1500}
                height={1000}
                className="h-full w-full object-cover"
              />
            </div>
            <p className="mt-3 text-[0.68rem] tracking-[0.14em] text-muted uppercase">
              A shared table. A shared objective.
            </p>
          </div>

          <div>
            <p className={`${EYEBROW} text-accent`}>From match to momentum</p>
            <h2
              id="collaboration-heading"
              className="mt-4 font-display text-[clamp(2.6rem,5.2vw,4.8rem)] leading-[0.96] font-normal tracking-[-0.028em] text-strong"
            >
              Great conversations
              <br />
              deserve a place to
              <br />
              <em className="text-mocha">become work.</em>
            </h2>
            <p className="mt-6 max-w-lg text-base leading-7 text-body">
              A good introduction is only the beginning. VibeSort keeps the
              reason for talking in view while giving both people a calm space
              to plan, share, and follow through.
            </p>

            <ul className="mt-8 border-t border-line">
              {COLLABORATION_FEATURES.map((feature) => {
                const Icon = feature.icon
                return (
                  <li
                    key={feature.title}
                    className="grid grid-cols-[2rem_1fr] gap-4 border-b border-line py-5"
                  >
                    <Icon
                      className="mt-1 h-5 w-5 text-accent"
                      aria-hidden="true"
                    />
                    <div>
                      <h3 className="font-display text-[1.45rem] leading-tight text-strong">
                        {feature.title}
                      </h3>
                      <p className="mt-1.5 text-sm leading-6 text-body">
                        {feature.body}
                      </p>
                    </div>
                  </li>
                )
              })}
            </ul>

            <div className="mt-8 flex flex-wrap gap-3">
              <a href="#/workspaces" className={buttonClasses('primary')}>
                Open workspaces
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </a>
              <a href="#/connections" className={buttonClasses('secondary')}>
                View connections
              </a>
            </div>
          </div>
        </div>
      </section>

      <section
        aria-labelledby="final-cta-heading"
        className="bg-[#7a5c4c] text-[#f8f1e8]"
      >
        <div
          className={`${SHELL} grid gap-10 py-24 lg:grid-cols-[1.2fr_0.8fr] lg:items-end lg:gap-20 lg:py-36`}
        >
          <div>
            <p className={`${EYEBROW} text-[#f0d6bf]`}>
              Start something together
            </p>
            <h2
              id="final-cta-heading"
              className="mt-4 font-display text-[clamp(3rem,6.4vw,6.2rem)] leading-[0.92] font-normal tracking-[-0.03em] text-[#f8f1e8]"
            >
              Your Next Collaboration
              <br />
              <em className="text-[#f0d6bf]">Starts Here.</em>
            </h2>
          </div>

          <div className="lg:pb-2">
            <p className="max-w-sm text-base leading-7 text-[#f8f1e8]/85">
              Bring the thing you want to make. Find the people who make it
              possible.
            </p>
            <a
              href={entryHref}
              className="mt-7 inline-flex min-h-12 items-center justify-center gap-2 bg-[#f8f1e8] px-7 text-sm font-semibold text-[#2b231f] transition-colors duration-200 hover:bg-[#f3eee6] focus-visible:outline-[#f8f1e8]"
            >
              Start Exploring
              <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
            </a>
            <p className="mt-4 text-xs leading-5 text-[#f8f1e8]/65">
              Coders · Startup Enthusiasts · Gamers · Content Creators
            </p>
          </div>
        </div>
      </section>
    </div>
  )
}
