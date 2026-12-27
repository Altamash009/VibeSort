import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import {
  ArrowUpRight,
  Briefcase,
  Flame,
  Handshake,
  LoaderCircle,
  MessageSquare,
  RefreshCw,
  Search,
  Sparkles,
  Users,
} from 'lucide-react'
import {
  formatApiError,
  getConnections,
  getConnectionsSummary,
  getSimilarPeople,
  startConversation,
} from '../../api'
import { AlertBanner } from '../../components/AlertBanner'
import { Avatar } from '../../components/Avatar'
import { Button } from '../../components/Button'
import type {
  ConnectionItem,
  ConnectionsSummaryResponse,
  SimilarPersonItem,
} from '../../types'

interface ConnectionsViewProps {
  onSelectConversation?: (conversationId: string) => void
  onOpenWorkspace?: (workspaceId: string) => void
}

type TabType = 'all' | 'active' | 'collaborators' | 'similar'

const TABS: ReadonlyArray<{ value: TabType; label: string }> = [
  { value: 'all', label: 'All connections' },
  { value: 'active', label: 'Active' },
  { value: 'collaborators', label: 'Collaborators' },
  { value: 'similar', label: 'Similar people' },
]

function explanationSourceLabel(source: string): string {
  switch (source) {
    case 'gemma':
      return 'Gemma-grounded'
    case 'fallback':
      return 'Deterministic fallback'
    case 'deterministic':
      return 'Deterministic signals'
    default:
      return source
  }
}

function TabButton({
  active,
  onClick,
  children,
}: {
  active: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={`inline-flex min-h-11 items-center gap-2 border px-4 text-sm font-medium transition-colors ${
        active
          ? 'border-strong bg-strong text-canvas'
          : 'border-line bg-transparent text-body hover:border-strong hover:bg-panel/60 hover:text-strong'
      }`}
    >
      {children}
    </button>
  )
}

function SummaryCard({
  label,
  value,
  icon: Icon,
}: {
  label: string
  value: number
  icon: LucideIcon
}) {
  return (
    <div className="bg-card p-5 sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <span className="text-[0.64rem] font-semibold tracking-[0.16em] text-muted uppercase">
          {label}
        </span>
        <Icon className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
      </div>
      <p className="mt-4 font-display text-4xl leading-none text-strong sm:text-5xl">
        {value}
      </p>
    </div>
  )
}

function LoadingBlock({ label }: { label: string }) {
  return (
    <div
      role="status"
      className="flex min-h-56 items-center justify-center gap-3 border border-line bg-card/50 text-sm text-muted"
    >
      <LoaderCircle
        className="h-5 w-5 animate-spin text-accent"
        aria-hidden="true"
      />
      {label}
    </div>
  )
}

export function ConnectionsView({
  onSelectConversation,
  onOpenWorkspace,
}: ConnectionsViewProps) {
  const [tab, setTab] = useState<TabType>('all')
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [connections, setConnections] = useState<ConnectionItem[]>([])
  const [summary, setSummary] = useState<ConnectionsSummaryResponse | null>(
    null,
  )
  const [similarPeople, setSimilarPeople] = useState<SimilarPersonItem[]>([])
  const [similarLoading, setSimilarLoading] = useState(false)
  const [similarError, setSimilarError] = useState<string | null>(null)
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null)
  const [reloadToken, setReloadToken] = useState(0)

  const loadData = async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const [sumRes, connRes] = await Promise.all([
        getConnectionsSummary(),
        getConnections({
          filter: tab === 'similar' ? 'all' : tab,
          q: search.trim() || undefined,
        }),
      ])
      setSummary(sumRes)
      setConnections(connRes.items)
    } catch (err: unknown) {
      setLoadError(formatApiError(err, 'Could not load connections.'))
    } finally {
      setLoading(false)
    }
  }

  const loadSimilar = async () => {
    setSimilarLoading(true)
    setSimilarError(null)
    try {
      const res = await getSimilarPeople({
        q: search.trim() || undefined,
      })
      setSimilarPeople(res.items)
    } catch (err: unknown) {
      setSimilarError(formatApiError(err, 'Could not load similar people.'))
      setSimilarPeople([])
    } finally {
      setSimilarLoading(false)
    }
  }

  useEffect(() => {
    if (tab === 'similar') {
      void loadSimilar()
    } else {
      void loadData()
    }
  }, [tab, search, reloadToken])

  useEffect(() => {
    setActionError(null)
  }, [tab])

  const openConversation = (conversationId: string) => {
    if (onSelectConversation) {
      onSelectConversation(conversationId)
    } else {
      window.location.hash = `#/messages/${conversationId}`
    }
  }

  const handleMessageUser = async (profileId: string) => {
    setActionLoadingId(profileId)
    setActionError(null)
    try {
      const conv = await startConversation(profileId)
      openConversation(conv.id)
    } catch (err: unknown) {
      setActionError(
        formatApiError(
          err,
          'Could not start the conversation. Please try again.',
        ),
      )
    } finally {
      setActionLoadingId(null)
    }
  }

  const retry = () => setReloadToken((token) => token + 1)

  return (
    <section aria-labelledby="connections-heading" className="space-y-10">
      <header className="border-b border-line pb-8">
        <p className="flex items-center gap-2 text-[0.66rem] font-semibold tracking-[0.24em] text-accent uppercase">
          <Handshake className="h-4 w-4" aria-hidden="true" />
          Connections hub
        </p>
        <div className="mt-4 flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-3xl">
            <h1
              id="connections-heading"
              className="font-display text-[clamp(2.6rem,5.2vw,4.8rem)] leading-[0.95] font-normal tracking-[-0.028em] text-strong"
            >
              Your professional
              <br />
              <em className="text-mocha">network.</em>
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-7 text-body">
              Keep track of active conversations, collaborators, and compatible
              people you have not met yet.
            </p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={retry}
            disabled={loading || similarLoading}
            className="self-start lg:self-auto"
          >
            <RefreshCw
              className={`h-4 w-4 ${loading || similarLoading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            Refresh
          </Button>
        </div>
      </header>

      {summary && (
        <div className="grid grid-cols-2 gap-px border border-line bg-line lg:grid-cols-4">
          <SummaryCard
            label="Total connections"
            value={summary.total_connections}
            icon={Users}
          />
          <SummaryCard
            label="Active · 30 days"
            value={summary.active_conversations}
            icon={Flame}
          />
          <SummaryCard
            label="Collaborators"
            value={summary.collaborators}
            icon={Briefcase}
          />
          <SummaryCard
            label="Unread messages"
            value={summary.unread_messages}
            icon={MessageSquare}
          />
        </div>
      )}

      <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
        <div
          role="tablist"
          aria-label="Filter connections"
          className="flex flex-wrap gap-2"
        >
          {TABS.map((option) => (
            <TabButton
              key={option.value}
              active={tab === option.value}
              onClick={() => setTab(option.value)}
            >
              {option.value === 'similar' && (
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {option.label}
            </TabButton>
          ))}
        </div>

        <div className="relative w-full lg:w-80">
          <label htmlFor="connections-search" className="sr-only">
            Search connections or skills
          </label>
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-muted"
            aria-hidden="true"
          />
          <input
            id="connections-search"
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search connections or skills"
            className="min-h-11 w-full border border-line bg-card/70 pr-4 pl-10 text-sm text-strong transition-colors placeholder:text-muted/80 focus:border-accent focus:outline-none"
          />
        </div>
      </div>

      {actionError && (
        <AlertBanner tone="error" onDismiss={() => setActionError(null)}>
          {actionError}
        </AlertBanner>
      )}

      {tab === 'similar' ? (
        <div aria-live="polite">
          {similarLoading ? (
            <LoadingBlock label="Finding compatible people…" />
          ) : similarError ? (
            <AlertBanner tone="error">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span>{similarError}</span>
                <Button size="sm" variant="secondary" onClick={retry}>
                  Try again
                </Button>
              </div>
            </AlertBanner>
          ) : similarPeople.length === 0 ? (
            <div className="border border-line bg-card/50 px-6 py-16 text-center">
              <Sparkles
                className="mx-auto h-7 w-7 text-accent"
                aria-hidden="true"
              />
              <h2 className="mt-4 font-display text-3xl text-strong">
                No similar profiles yet
              </h2>
              <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-body">
                Complete your skills, goals, and interests in your profile to
                improve similar-people suggestions.
              </p>
            </div>
          ) : (
            <>
              <div className="mb-5 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                <p>
                  Similarity blends your profile with declared skills, goals,
                  and communities.
                </p>
                <p>Signals are ranked out of 100 — never a probability.</p>
              </div>
              <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
                {similarPeople.map((item) => (
                  <article
                    key={item.id}
                    className="flex flex-col justify-between border border-line bg-card/70 p-6 transition-colors hover:border-line-strong"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex min-w-0 items-center gap-3">
                          <Avatar
                            name={item.profile.display_name}
                            community={item.profile.communities[0]}
                            size="md"
                          />
                          <div className="min-w-0">
                            <h2 className="truncate font-display text-xl leading-tight text-strong">
                              {item.profile.display_name}
                            </h2>
                            <p className="mt-1 truncate text-xs text-muted">
                              {item.profile.communities[0] ||
                                'Community member'}
                            </p>
                          </div>
                        </div>
                        {item.compatibility_score !== null && (
                          <div className="shrink-0 border-l border-line pl-3 text-right">
                            <p className="font-display text-2xl leading-none text-accent">
                              {item.compatibility_score}
                              <span className="text-sm text-muted"> / 100</span>
                            </p>
                            <p className="mt-1 text-[0.58rem] font-semibold tracking-[0.12em] text-muted uppercase">
                              Signal
                            </p>
                          </div>
                        )}
                      </div>

                      <p className="mt-5 line-clamp-3 text-sm leading-6 text-body">
                        {item.profile.bio || item.profile.goals}
                      </p>

                      {item.shared_skills.length > 0 && (
                        <ul
                          aria-label="Shared skills"
                          className="mt-5 flex flex-wrap gap-1.5"
                        >
                          {item.shared_skills.slice(0, 4).map((skill) => (
                            <li
                              key={skill}
                              className="border border-line bg-panel/60 px-2.5 py-1 text-xs text-body"
                            >
                              {skill}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <div className="mt-6 flex items-center justify-between gap-3 border-t border-line pt-4">
                      <span className="text-[0.64rem] tracking-[0.12em] text-muted uppercase">
                        {explanationSourceLabel(item.explanation_source)}
                      </span>
                      <Button
                        size="sm"
                        onClick={() => handleMessageUser(item.id)}
                        disabled={actionLoadingId !== null}
                      >
                        {actionLoadingId === item.id ? (
                          <LoaderCircle
                            className="h-4 w-4 animate-spin"
                            aria-hidden="true"
                          />
                        ) : (
                          <MessageSquare
                            className="h-4 w-4"
                            aria-hidden="true"
                          />
                        )}
                        Message
                      </Button>
                    </div>
                  </article>
                ))}
              </div>
            </>
          )}
        </div>
      ) : (
        <div aria-live="polite">
          {loading ? (
            <LoadingBlock label="Loading your connections…" />
          ) : loadError ? (
            <AlertBanner tone="error">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span>{loadError}</span>
                <Button size="sm" variant="secondary" onClick={retry}>
                  Try again
                </Button>
              </div>
            </AlertBanner>
          ) : connections.length === 0 ? (
            <div className="border border-line bg-card/50 px-6 py-16 text-center">
              <Users
                className="mx-auto h-7 w-7 text-accent"
                aria-hidden="true"
              />
              <h2 className="mt-4 font-display text-3xl text-strong">
                No connections found
              </h2>
              <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-body">
                Start a conversation from Discover or Similar People to build
                your network.
              </p>
              <a
                href="#/discover"
                className="mt-6 inline-flex min-h-11 items-center gap-2 border-b border-accent/50 pb-1 text-[0.68rem] font-semibold tracking-[0.16em] text-accent uppercase hover:border-strong hover:text-strong"
              >
                Explore Discover
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </a>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              {connections.map((item) => (
                <article
                  key={item.conversation_id}
                  className="flex flex-col justify-between border border-line bg-card/70 p-6 transition-colors hover:border-line-strong"
                >
                  <div>
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex min-w-0 items-center gap-3.5">
                        <Avatar
                          name={item.profile.display_name}
                          community={item.profile.communities[0]}
                          size="md"
                        />
                        <div className="min-w-0">
                          <h2 className="truncate font-display text-xl leading-tight text-strong">
                            {item.profile.display_name}
                          </h2>
                          <div className="mt-2 flex flex-wrap items-center gap-1.5">
                            {item.is_active && (
                              <span className="border border-[#5f7355]/30 bg-[#5f7355]/10 px-2 py-0.5 text-[0.62rem] font-semibold tracking-[0.08em] text-[#3f5239] uppercase">
                                Active
                              </span>
                            )}
                            {item.is_collaborator && (
                              <span className="border border-accent/30 bg-accent/10 px-2 py-0.5 text-[0.62rem] font-semibold tracking-[0.08em] text-[#7e432c] uppercase">
                                Collaborator
                              </span>
                            )}
                            {item.unread_count > 0 && (
                              <span className="bg-accent px-2 py-0.5 text-[0.62rem] font-semibold text-accent-fg">
                                {item.unread_count} unread
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>

                    <p className="mt-5 border-l border-line-strong pl-4 font-display text-xl leading-snug text-body italic">
                      &ldquo;
                      {item.last_message_preview ||
                        item.profile.bio ||
                        'No messages yet.'}
                      &rdquo;
                    </p>

                    {item.workspace && (
                      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border border-line bg-panel/60 p-4">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-strong">
                            {item.workspace.name}
                          </p>
                          <p className="mt-1 text-xs text-muted capitalize">
                            {item.workspace.role || 'Member'} ·{' '}
                            {item.workspace.status}
                          </p>
                        </div>
                        {onOpenWorkspace && (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => onOpenWorkspace(item.workspace!.id)}
                          >
                            Open workspace
                            <ArrowUpRight
                              className="h-4 w-4"
                              aria-hidden="true"
                            />
                          </Button>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="mt-6 flex items-center justify-end gap-2 border-t border-line pt-4">
                    <Button
                      size="sm"
                      onClick={() => openConversation(item.conversation_id)}
                    >
                      <MessageSquare className="h-4 w-4" aria-hidden="true" />
                      Open conversation
                    </Button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  )
}
