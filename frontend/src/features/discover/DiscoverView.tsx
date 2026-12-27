import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  BrainCircuit,
  Handshake,
  LoaderCircle,
  RefreshCw,
  Sparkles,
  UserSearch,
} from 'lucide-react'
import {
  formatApiError,
  getMySparks,
  getPeopleMatches,
  getSparkRecommendations,
} from '../../api'
import { AlertBanner } from '../../components/AlertBanner'
import { Button } from '../../components/Button'
import { buttonClasses } from '../../lib/buttonStyles'
import { labelForCommunity, labelForIntent } from '../../lib/profile'
import type {
  RecommendationPageResponse,
  SessionResponse,
  Spark,
} from '../../types'
import { MatchCard } from './MatchCard'

interface DiscoverViewProps {
  session: SessionResponse
}

type DiscoverTab = 'sparks' | 'people'

interface LLMReport {
  enabled?: boolean
  provider?: string
  model?: string
  status?: string
  message?: string | null
  top_k?: number
  evaluated?: number
  cache_hits?: number
  provider_calls?: number
  fallback_count?: number
}

function getLLMReport(page: RecommendationPageResponse): LLMReport | null {
  const llm = page.metadata?.llm
  if (typeof llm === 'object' && llm !== null) {
    return llm as LLMReport
  }
  return null
}

function llmStatusLabel(status?: string): string {
  switch (status) {
    case 'ok':
      return 'grounded'
    case 'cached':
      return 'cached grounded'
    case 'partial':
      return 'partially grounded'
    case 'not_configured':
    case 'disabled':
    case 'fallback':
      return 'deterministic fallback'
    case 'skipped':
      return 'not requested'
    default:
      return status ?? 'active'
  }
}

function readSparkParam(): string | null {
  const queryIndex = window.location.hash.indexOf('?')
  if (queryIndex === -1) {
    return null
  }
  const sparkId = new URLSearchParams(
    window.location.hash.slice(queryIndex + 1),
  ).get('spark')
  return sparkId || null
}

export function DiscoverView({ session }: DiscoverViewProps) {
  const [tab, setTab] = useState<DiscoverTab>(() =>
    readSparkParam() ? 'people' : 'sparks',
  )

  // Spark recommendations (User -> Sparks)
  const [community, setCommunity] = useState('')
  const [intent, setIntent] = useState('')
  const [limit, setLimit] = useState(10)
  const [sparkPage, setSparkPage] = useState<RecommendationPageResponse | null>(
    null,
  )
  const [sparkLoading, setSparkLoading] = useState(false)
  const [sparkError, setSparkError] = useState<string | null>(null)
  const [sparkReloadToken, setSparkReloadToken] = useState(0)

  // People matches (Spark -> People)
  const [ownSparks, setOwnSparks] = useState<Spark[]>([])
  const [ownSparksLoading, setOwnSparksLoading] = useState(false)
  const [ownSparksError, setOwnSparksError] = useState<string | null>(null)
  const [selectedSparkId, setSelectedSparkId] = useState(
    () => readSparkParam() ?? '',
  )
  const [peopleLimit, setPeopleLimit] = useState(10)
  const [peoplePage, setPeoplePage] =
    useState<RecommendationPageResponse | null>(null)
  const [peopleLoading, setPeopleLoading] = useState(false)
  const [peopleError, setPeopleError] = useState<string | null>(null)
  const [peopleReloadToken, setPeopleReloadToken] = useState(0)

  const authenticated = session.authenticated
  const profileId = session.authenticated ? session.profile.id : null

  useEffect(() => {
    const handleHashChange = () => {
      const sparkId = readSparkParam()
      if (sparkId) {
        setTab('people')
        setSelectedSparkId(sparkId)
      }
    }
    window.addEventListener('hashchange', handleHashChange)
    return () => window.removeEventListener('hashchange', handleHashChange)
  }, [])

  // Load User -> Sparks recommendations
  useEffect(() => {
    if (!authenticated || !profileId || tab !== 'sparks') {
      return
    }
    let cancelled = false
    Promise.resolve()
      .then(() => {
        if (cancelled) {
          return null
        }
        setSparkLoading(true)
        setSparkError(null)
        return getSparkRecommendations({
          limit,
          community: community || undefined,
          intent: intent || undefined,
        })
      })
      .then((page) => {
        if (!cancelled && page) {
          setSparkPage(page)
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setSparkError(
            formatApiError(
              error,
              'Could not load Spark recommendations. Please try again.',
            ),
          )
        }
      })
      .finally(() => {
        if (!cancelled) {
          setSparkLoading(false)
        }
      })
    return () => {
      cancelled = true
    }
  }, [
    authenticated,
    profileId,
    tab,
    community,
    intent,
    limit,
    sparkReloadToken,
  ])

  // Load user's own published Sparks for Spark -> People matching
  useEffect(() => {
    if (!authenticated || !profileId || tab !== 'people') {
      return
    }
    let cancelled = false
    Promise.resolve()
      .then(() => {
        if (cancelled) {
          return null
        }
        setOwnSparksLoading(true)
        setOwnSparksError(null)
        return getMySparks()
      })
      .then((response) => {
        if (cancelled || !response) {
          return
        }
        if (!cancelled) {
          const published = response.sparks.filter(
            (spark) => spark.status === 'published',
          )
          setOwnSparks(published)
          setSelectedSparkId((current) =>
            current && published.some((spark) => spark.id === current)
              ? current
              : (published[0]?.id ?? ''),
          )
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setOwnSparksError(
            formatApiError(
              error,
              'Could not load your Sparks. Please try again.',
            ),
          )
        }
      })
      .finally(() => {
        if (!cancelled) {
          setOwnSparksLoading(false)
        }
      })
    return () => {
      cancelled = true
    }
  }, [authenticated, profileId, tab])

  // Load Spark -> People matches
  useEffect(() => {
    if (!authenticated || !profileId || tab !== 'people' || !selectedSparkId) {
      return
    }
    let cancelled = false
    Promise.resolve()
      .then(() => {
        if (cancelled) {
          return null
        }
        setPeopleLoading(true)
        setPeopleError(null)
        return getPeopleMatches(selectedSparkId, { limit: peopleLimit })
      })
      .then((page) => {
        if (!cancelled && page) {
          setPeoplePage(page)
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setPeopleError(
            formatApiError(
              error,
              'Could not load people matches for this Spark. Please try again.',
            ),
          )
        }
      })
      .finally(() => {
        if (!cancelled) {
          setPeopleLoading(false)
        }
      })
    return () => {
      cancelled = true
    }
  }, [
    authenticated,
    profileId,
    tab,
    selectedSparkId,
    peopleLimit,
    peopleReloadToken,
  ])

  const retrySparks = useCallback(() => setSparkReloadToken((n) => n + 1), [])
  const retryPeople = useCallback(() => setPeopleReloadToken((n) => n + 1), [])

  const activePage = tab === 'sparks' ? sparkPage : peoplePage
  const activeLoading = tab === 'sparks' ? sparkLoading : peopleLoading
  const activeError = tab === 'sparks' ? sparkError : peopleError
  const activeRetry = tab === 'sparks' ? retrySparks : retryPeople
  const llmReport = useMemo(
    () => (activePage ? getLLMReport(activePage) : null),
    [activePage],
  )

  return (
    <section className="space-y-8" aria-labelledby="discover-heading">
      <header className="border-b border-line pb-8">
        <div className="flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-3xl">
            <p className="text-[0.68rem] font-semibold tracking-[0.22em] text-accent uppercase">
              Discover
            </p>
            <h1
              id="discover-heading"
              className="mt-4 font-display text-[clamp(2.7rem,5.4vw,4.6rem)] leading-[0.96] font-normal tracking-[-0.028em] text-strong"
            >
              Find people who <em className="text-mocha">complement</em> your
              next move.
            </h1>
            <p className="mt-5 max-w-2xl text-[0.95rem] leading-7 text-body">
              Ranked by deterministic hybrid compatibility: semantic
              similarity, complementary skills, collaboration intent, community
              and domain overlap, and freshness. Every explanation stays
              grounded in declared profile and Spark fields.
            </p>
          </div>
          <p className="max-w-xs border-l border-line pl-4 text-xs leading-6 text-muted lg:mb-1">
            Compatibility is a relative ranking signal out of 100 — never a
            probability of success.
          </p>
        </div>

        {!authenticated && (
          <div className="mt-6 max-w-2xl">
            <AlertBanner tone="info">
              Select a demo profile to see personalized Spark and people
              recommendations.{' '}
              <a
                href="#demo-profiles"
                className="font-semibold underline underline-offset-2"
              >
                Choose a demo profile
              </a>
            </AlertBanner>
          </div>
        )}
      </header>

      {authenticated && (
        <>
          <div
            role="tablist"
            aria-label="Discovery mode"
            className="flex gap-6 border-b border-line sm:gap-10"
          >
            <button
              type="button"
              role="tab"
              id="discover-tab-sparks"
              aria-selected={tab === 'sparks'}
              aria-controls="discover-panel"
              onClick={() => setTab('sparks')}
              className={`-mb-px inline-flex min-h-11 items-center gap-2 border-b-2 px-0.5 text-sm font-medium transition-colors ${
                tab === 'sparks'
                  ? 'border-accent text-strong'
                  : 'border-transparent text-muted hover:text-strong'
              }`}
            >
              <Sparkles
                className={`h-4 w-4 ${tab === 'sparks' ? 'text-accent' : ''}`}
                aria-hidden="true"
              />
              Recommended Sparks
            </button>
            <button
              type="button"
              role="tab"
              id="discover-tab-people"
              aria-selected={tab === 'people'}
              aria-controls="discover-panel"
              onClick={() => setTab('people')}
              className={`-mb-px inline-flex min-h-11 items-center gap-2 border-b-2 px-0.5 text-sm font-medium transition-colors ${
                tab === 'people'
                  ? 'border-accent text-strong'
                  : 'border-transparent text-muted hover:text-strong'
              }`}
            >
              <UserSearch
                className={`h-4 w-4 ${tab === 'people' ? 'text-accent' : ''}`}
                aria-hidden="true"
              />
              People for my Spark
            </button>
          </div>

          <div
            id="discover-panel"
            role="tabpanel"
            aria-labelledby={
              tab === 'sparks'
                ? 'discover-tab-sparks'
                : 'discover-tab-people'
            }
            className="space-y-7"
          >
            {tab === 'sparks' && (
              <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_0.8fr_auto] lg:items-end">
                <label className="flex min-w-0 flex-col gap-2">
                  <span className="text-[0.6rem] font-semibold tracking-[0.18em] text-muted uppercase">
                    Community
                  </span>
                  <select
                    value={community}
                    onChange={(event) => setCommunity(event.target.value)}
                    className="min-h-11 w-full min-w-0 cursor-pointer border-b border-line bg-transparent px-0 text-sm text-strong outline-none focus:border-accent"
                  >
                    <option value="">All communities</option>
                    <option value="coders">Coders</option>
                    <option value="entrepreneurs">Entrepreneurs</option>
                    <option value="gamers">Gamers</option>
                    <option value="content_creators">Content creators</option>
                  </select>
                </label>

                <label className="flex min-w-0 flex-col gap-2">
                  <span className="text-[0.6rem] font-semibold tracking-[0.18em] text-muted uppercase">
                    Intent
                  </span>
                  <select
                    value={intent}
                    onChange={(event) => setIntent(event.target.value)}
                    className="min-h-11 w-full min-w-0 cursor-pointer border-b border-line bg-transparent px-0 text-sm text-strong outline-none focus:border-accent"
                  >
                    <option value="">Any intent</option>
                    {(
                      [
                        'team_up',
                        'cofound',
                        'learn_together',
                        'seek_mentor',
                        'offer_mentorship',
                        'game_together',
                        'create_together',
                      ] as const
                    ).map((value) => (
                      <option key={value} value={value}>
                        {labelForIntent(value)}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex min-w-0 flex-col gap-2">
                  <span className="text-[0.6rem] font-semibold tracking-[0.18em] text-muted uppercase">
                    Result limit
                  </span>
                  <select
                    value={limit}
                    onChange={(event) => setLimit(Number(event.target.value))}
                    className="min-h-11 w-full min-w-0 cursor-pointer border-b border-line bg-transparent px-0 text-sm text-strong outline-none focus:border-accent"
                  >
                    <option value={5}>5 results</option>
                    <option value={10}>10 results</option>
                    <option value={20}>20 results</option>
                  </select>
                </label>

                <div className="flex items-end">
                  <Button
                    variant="secondary"
                    onClick={retrySparks}
                    disabled={sparkLoading}
                    className="w-full sm:w-auto"
                  >
                    <RefreshCw
                      className={`h-4 w-4 ${sparkLoading ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    Refresh
                  </Button>
                </div>
              </div>
            )}

            {tab === 'people' && (
              <div>
                {ownSparksLoading ? (
                  <p
                    role="status"
                    className="flex items-center gap-2 border-b border-line py-3 text-sm text-muted"
                  >
                    <LoaderCircle
                      className="h-4 w-4 animate-spin text-accent"
                      aria-hidden="true"
                    />
                    Loading your published Sparks…
                  </p>
                ) : ownSparksError ? (
                  <AlertBanner tone="error">{ownSparksError}</AlertBanner>
                ) : ownSparks.length === 0 ? (
                  <AlertBanner tone="info">
                    You have no published Sparks yet. Publish one from{' '}
                    <a
                      href="#/my-sparks"
                      className="font-semibold underline underline-offset-2"
                    >
                      My Sparks
                    </a>{' '}
                    to find complementary people.
                  </AlertBanner>
                ) : (
                  <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-[1.6fr_0.8fr]">
                    <label className="flex min-w-0 flex-col gap-2">
                      <span className="text-[0.6rem] font-semibold tracking-[0.18em] text-muted uppercase">
                        Choose one of your published Sparks
                      </span>
                      <select
                        value={selectedSparkId}
                        onChange={(event) => {
                          setSelectedSparkId(event.target.value)
                          setPeoplePage(null)
                        }}
                        className="min-h-11 w-full min-w-0 cursor-pointer border-b border-line bg-transparent px-0 text-sm text-strong outline-none focus:border-accent"
                      >
                        {ownSparks.map((spark) => (
                          <option key={spark.id} value={spark.id}>
                            {spark.title} —{' '}
                            {labelForCommunity(spark.community)}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="flex min-w-0 flex-col gap-2">
                      <span className="text-[0.6rem] font-semibold tracking-[0.18em] text-muted uppercase">
                        Result limit
                      </span>
                      <select
                        value={peopleLimit}
                        onChange={(event) => {
                          setPeopleLimit(Number(event.target.value))
                          setPeoplePage(null)
                        }}
                        className="min-h-11 w-full min-w-0 cursor-pointer border-b border-line bg-transparent px-0 text-sm text-strong outline-none focus:border-accent"
                      >
                        <option value={5}>5 results</option>
                        <option value={10}>10 results</option>
                        <option value={20}>20 results</option>
                      </select>
                    </label>
                  </div>
                )}
              </div>
            )}

            {!activeLoading && !activeError && activePage && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[0.62rem] font-medium tracking-[0.14em] text-muted uppercase">
                  <span className="text-body">
                    {activePage.items.length}{' '}
                    {activePage.items.length === 1 ? 'result' : 'results'}
                  </span>
                  <span>Ranking · {activePage.ranking_version}</span>
                  {activePage.embedding_version_id && (
                    <span className="normal-case tracking-normal">
                      Embedding ·{' '}
                      <span className="font-mono text-body">
                        {activePage.embedding_version_id}
                      </span>
                    </span>
                  )}
                  {llmReport && (
                    <span className="inline-flex items-center gap-1.5 text-accent">
                      <BrainCircuit className="h-3.5 w-3.5" aria-hidden="true" />
                      Gemma · {llmStatusLabel(llmReport.status)}
                    </span>
                  )}
                </div>

                {activePage.warnings.map((warning, index) => (
                  <AlertBanner key={`${warning}-${index}`} tone="info">
                    {warning}
                  </AlertBanner>
                ))}
              </div>
            )}

            {activeError && (
              <AlertBanner tone="error">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span>{activeError}</span>
                  <Button size="sm" variant="secondary" onClick={activeRetry}>
                    <RefreshCw className="h-4 w-4" aria-hidden="true" />
                    Try again
                  </Button>
                </div>
              </AlertBanner>
            )}

            {activeLoading && (
              <div
                role="status"
                aria-live="polite"
                className="flex items-center gap-3 border-y border-line py-10 text-sm text-muted"
              >
                <LoaderCircle
                  className="h-5 w-5 animate-spin text-accent"
                  aria-hidden="true"
                />
                Ranking compatible candidates…
              </div>
            )}

            {!activeLoading && !activeError && activePage && (
              <>
                {activePage.items.length === 0 ? (
                  <div className="border-y border-line py-14 text-center">
                    <AlertCircle
                      className="mx-auto h-8 w-8 text-accent"
                      aria-hidden="true"
                    />
                    <h2 className="mt-4 font-display text-3xl text-strong">
                      No compatible candidates yet
                    </h2>
                    <p className="mx-auto mt-3 max-w-lg text-sm leading-7 text-muted">
                      {activePage.ranking_mode === 'cold_start'
                        ? 'Add skills, interests, or goals to your profile to unlock personalized compatibility matching.'
                        : 'No eligible candidates match the current filters or connection exclusions. Try broadening filters or check back later.'}
                    </p>
                    <div className="mt-6 flex flex-wrap justify-center gap-3">
                      <a
                        href="#/profile"
                        className={buttonClasses('secondary', 'sm')}
                      >
                        Update profile
                      </a>
                      <a
                        href="#/my-sparks"
                        className={buttonClasses('ghost', 'sm')}
                      >
                        <Handshake className="h-4 w-4" aria-hidden="true" />
                        My Sparks
                      </a>
                    </div>
                  </div>
                ) : (
                  <div className="grid items-stretch gap-5 lg:grid-cols-2">
                    {activePage.items.map((item, index) => (
                      <MatchCard
                        key={`${item.target_ref.kind}-${item.target_ref.id}-${index}`}
                        item={item}
                        rankingMode={activePage.ranking_mode}
                        rank={index + 1}
                      />
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </>
      )}
    </section>
  )
}

