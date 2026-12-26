import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  BrainCircuit,
  Compass,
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
    <section className="space-y-6" aria-labelledby="discover-heading">
      <header className="rounded-panel border border-line bg-card/60 p-6 shadow-card backdrop-blur-xl sm:p-8">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-accent/30 bg-accent/[0.08] px-3 py-1 text-[0.68rem] font-semibold tracking-[0.16em] text-[#B9F3FC] uppercase">
            <Compass className="h-3.5 w-3.5" aria-hidden="true" />
            Discover
          </span>
          <span className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-[0.68rem] font-medium text-muted">
            Compatibility out of 100 — never a probability
          </span>
        </div>
        <h1
          id="discover-heading"
          className="mt-4 font-display text-3xl leading-tight font-bold text-strong sm:text-4xl"
        >
          Find people who complement your next move.
        </h1>
        <p className="mt-3 max-w-3xl text-sm leading-6 text-body sm:text-base">
          Ranked with deterministic hybrid compatibility: semantic similarity,
          complementary skills, collaboration intent, community/domain overlap,
          and freshness. Explanations are grounded in declared profile and Spark
          fields.
        </p>

        {!authenticated && (
          <div className="mt-5">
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
            className="flex flex-col gap-2 rounded-panel border border-line bg-card/50 p-2 backdrop-blur-xl sm:flex-row sm:flex-wrap"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'sparks'}
              onClick={() => setTab('sparks')}
              className={`inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-card px-4 text-sm font-medium transition-colors sm:w-auto sm:flex-none ${
                tab === 'sparks'
                  ? 'bg-white/[0.1] text-strong'
                  : 'text-muted hover:bg-white/[0.04] hover:text-strong'
              }`}
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              Recommended Sparks
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'people'}
              onClick={() => setTab('people')}
              className={`inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-card px-4 text-sm font-medium transition-colors sm:w-auto sm:flex-none ${
                tab === 'people'
                  ? 'bg-white/[0.1] text-strong'
                  : 'text-muted hover:bg-white/[0.04] hover:text-strong'
              }`}
            >
              <UserSearch className="h-4 w-4" aria-hidden="true" />
              People for my Spark
            </button>
          </div>

          {tab === 'sparks' && (
            <div className="rounded-panel border border-line bg-card/50 p-4 backdrop-blur-xl sm:p-5">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <label className="flex min-w-0 flex-col gap-1.5 text-xs font-medium text-muted">
                  Community
                  <select
                    value={community}
                    onChange={(event) => setCommunity(event.target.value)}
                    className="min-h-11 w-full min-w-0 rounded-card border border-line bg-canvas/80 px-3 text-sm text-strong outline-none focus:border-accent"
                  >
                    <option value="">All communities</option>
                    <option value="coders">Coders</option>
                    <option value="entrepreneurs">Entrepreneurs</option>
                    <option value="gamers">Gamers</option>
                    <option value="content_creators">Content creators</option>
                  </select>
                </label>

                <label className="flex min-w-0 flex-col gap-1.5 text-xs font-medium text-muted">
                  Intent
                  <select
                    value={intent}
                    onChange={(event) => setIntent(event.target.value)}
                    className="min-h-11 w-full min-w-0 rounded-card border border-line bg-canvas/80 px-3 text-sm text-strong outline-none focus:border-accent"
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

                <label className="flex min-w-0 flex-col gap-1.5 text-xs font-medium text-muted">
                  Result limit
                  <select
                    value={limit}
                    onChange={(event) => setLimit(Number(event.target.value))}
                    className="min-h-11 w-full min-w-0 rounded-card border border-line bg-canvas/80 px-3 text-sm text-strong outline-none focus:border-accent"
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
                    className="w-full"
                  >
                    <RefreshCw
                      className={`h-4 w-4 ${sparkLoading ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    Refresh
                  </Button>
                </div>
              </div>
            </div>
          )}

          {tab === 'people' && (
            <div className="rounded-panel border border-line bg-card/50 p-4 backdrop-blur-xl sm:p-5">
              {ownSparksLoading ? (
                <p
                  role="status"
                  className="flex items-center gap-2 text-sm text-muted"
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
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <label className="flex min-w-0 flex-col gap-1.5 text-xs font-medium text-muted sm:col-span-2">
                    Choose one of your published Sparks
                    <select
                      value={selectedSparkId}
                      onChange={(event) => {
                        setSelectedSparkId(event.target.value)
                        setPeoplePage(null)
                      }}
                      className="min-h-11 w-full min-w-0 rounded-card border border-line bg-canvas/80 px-3 text-sm text-strong outline-none focus:border-accent"
                    >
                      {ownSparks.map((spark) => (
                        <option key={spark.id} value={spark.id}>
                          {spark.title} · {labelForCommunity(spark.community)}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="flex min-w-0 flex-col gap-1.5 text-xs font-medium text-muted">
                    Result limit
                    <select
                      value={peopleLimit}
                      onChange={(event) => {
                        setPeopleLimit(Number(event.target.value))
                        setPeoplePage(null)
                      }}
                      className="min-h-11 w-full min-w-0 rounded-card border border-line bg-canvas/80 px-3 text-sm text-strong outline-none focus:border-accent"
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

          {/* Summary / warnings / LLM status */}
          {!activeLoading && !activeError && activePage && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 font-medium text-body">
                  {activePage.items.length}{' '}
                  {activePage.items.length === 1 ? 'result' : 'results'}
                </span>
                {activePage.embedding_version_id && (
                  <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1">
                    Embedding version:{' '}
                    <span className="font-mono text-body">
                      {activePage.embedding_version_id}
                    </span>
                  </span>
                )}
                <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1">
                  Ranking: {activePage.ranking_version}
                </span>
                {llmReport && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-brand/25 bg-brand/[0.06] px-2.5 py-1 text-[#C9CFFF]">
                    <BrainCircuit className="h-3.5 w-3.5" aria-hidden="true" />
                    Gemma: {llmStatusLabel(llmReport.status)}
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

          {/* Error state */}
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

          {/* Loading state */}
          {activeLoading && (
            <div
              role="status"
              aria-live="polite"
              className="flex items-center justify-center gap-3 rounded-panel border border-line bg-card/50 p-10 text-sm text-muted"
            >
              <LoaderCircle
                className="h-5 w-5 animate-spin text-accent"
                aria-hidden="true"
              />
              Ranking compatible candidates…
            </div>
          )}

          {/* Results */}
          {!activeLoading && !activeError && activePage && (
            <>
              {activePage.items.length === 0 ? (
                <div className="rounded-panel border border-line bg-card/50 p-8 text-center backdrop-blur-xl">
                  <AlertCircle
                    className="mx-auto h-8 w-8 text-muted"
                    aria-hidden="true"
                  />
                  <h2 className="mt-3 font-display text-xl font-bold text-strong">
                    No compatible candidates yet
                  </h2>
                  <p className="mx-auto mt-2 max-w-lg text-sm leading-6 text-muted">
                    {activePage.ranking_mode === 'cold_start'
                      ? 'Add skills, interests, or goals to your profile to unlock personalized compatibility matching.'
                      : 'No eligible candidates match the current filters or connection exclusions. Try broadening filters or check back later.'}
                  </p>
                  <div className="mt-5 flex flex-wrap justify-center gap-2">
                    <a href="#/profile" className="inline-flex">
                      <Button variant="secondary" size="sm">
                        Update profile
                      </Button>
                    </a>
                    <a href="#/my-sparks" className="inline-flex">
                      <Button variant="ghost" size="sm">
                        <Handshake className="h-4 w-4" aria-hidden="true" />
                        My Sparks
                      </Button>
                    </a>
                  </div>
                </div>
              ) : (
                <div className="grid gap-4 lg:grid-cols-2">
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
        </>
      )}
    </section>
  )
}
