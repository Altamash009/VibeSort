import { useEffect, useState } from 'react'
import {
  Briefcase,
  Flame,
  Handshake,
  LoaderCircle,
  MessageSquare,
  Search,
  Sparkles,
  Users,
} from 'lucide-react'
import {
  getConnections,
  getConnectionsSummary,
  getSimilarPeople,
  startConversation,
} from '../../api'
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

export function ConnectionsView({
  onSelectConversation,
  onOpenWorkspace,
}: ConnectionsViewProps) {
  const [tab, setTab] = useState<TabType>('all')
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [connections, setConnections] = useState<ConnectionItem[]>([])
  const [summary, setSummary] = useState<ConnectionsSummaryResponse | null>(null)
  const [similarPeople, setSimilarPeople] = useState<SimilarPersonItem[]>([])
  const [similarLoading, setSimilarLoading] = useState(false)
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null)

  const loadData = async () => {
    setLoading(true)
    setError(null)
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
      setError(
        err instanceof Error ? err.message : 'Could not load connections.',
      )
    } finally {
      setLoading(false)
    }
  }

  const loadSimilar = async () => {
    setSimilarLoading(true)
    try {
      const res = await getSimilarPeople({
        q: search.trim() || undefined,
      })
      setSimilarPeople(res.items)
    } catch {
      setSimilarPeople([])
    } finally {
      setSimilarLoading(false)
    }
  }

  useEffect(() => {
    if (tab === 'similar') {
      loadSimilar()
    } else {
      loadData()
    }
  }, [tab, search])

  const handleMessageUser = async (profileId: string) => {
    setActionLoadingId(profileId)
    try {
      const conv = await startConversation(profileId)
      if (onSelectConversation) {
        onSelectConversation(conv.id)
      } else {
        window.location.hash = '#messages'
      }
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Could not start conversation.')
    } finally {
      setActionLoadingId(null)
    }
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-accent">
            <Handshake className="h-5 w-5" aria-hidden="true" />
            <span className="text-xs font-semibold tracking-wider uppercase">
              Connections Hub
            </span>
          </div>
          <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-strong">
            Your Professional Network
          </h1>
          <p className="mt-1 text-sm text-body">
            Manage your active conversations, collaborations, and discover compatible
            community members.
          </p>
        </div>
      </div>

      {/* Summary Cards */}
      {summary && (
        <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div className="rounded-card border border-line bg-card/60 p-4 shadow-card backdrop-blur-md">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted">Total Connections</span>
              <Users className="h-4 w-4 text-accent" aria-hidden="true" />
            </div>
            <p className="mt-2 font-display text-2xl font-bold text-strong">
              {summary.total_connections}
            </p>
          </div>
          <div className="rounded-card border border-line bg-card/60 p-4 shadow-card backdrop-blur-md">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted">Active (30 Days)</span>
              <Flame className="h-4 w-4 text-[#FF8A3D]" aria-hidden="true" />
            </div>
            <p className="mt-2 font-display text-2xl font-bold text-strong">
              {summary.active_conversations}
            </p>
          </div>
          <div className="rounded-card border border-line bg-card/60 p-4 shadow-card backdrop-blur-md">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted">Collaborators</span>
              <Briefcase className="h-4 w-4 text-[#3DDB8A]" aria-hidden="true" />
            </div>
            <p className="mt-2 font-display text-2xl font-bold text-strong">
              {summary.collaborators}
            </p>
          </div>
          <div className="rounded-card border border-line bg-card/60 p-4 shadow-card backdrop-blur-md">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted">Unread Messages</span>
              <MessageSquare className="h-4 w-4 text-[#3DB9DB]" aria-hidden="true" />
            </div>
            <p className="mt-2 font-display text-2xl font-bold text-strong">
              {summary.unread_messages}
            </p>
          </div>
        </div>
      )}

      {/* Controls & Tabs */}
      <div className="mt-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setTab('all')}
            className={`rounded-pill px-4 py-2 text-xs font-semibold transition-colors ${
              tab === 'all'
                ? 'bg-accent text-accent-fg shadow-sm'
                : 'border border-line bg-card/60 text-body hover:bg-white/5'
            }`}
          >
            All Connections
          </button>
          <button
            type="button"
            onClick={() => setTab('active')}
            className={`rounded-pill px-4 py-2 text-xs font-semibold transition-colors ${
              tab === 'active'
                ? 'bg-accent text-accent-fg shadow-sm'
                : 'border border-line bg-card/60 text-body hover:bg-white/5'
            }`}
          >
            Active
          </button>
          <button
            type="button"
            onClick={() => setTab('collaborators')}
            className={`rounded-pill px-4 py-2 text-xs font-semibold transition-colors ${
              tab === 'collaborators'
                ? 'bg-accent text-accent-fg shadow-sm'
                : 'border border-line bg-card/60 text-body hover:bg-white/5'
            }`}
          >
            Collaborators
          </button>
          <button
            type="button"
            onClick={() => setTab('similar')}
            className={`flex items-center gap-1.5 rounded-pill px-4 py-2 text-xs font-semibold transition-colors ${
              tab === 'similar'
                ? 'bg-accent text-accent-fg shadow-sm'
                : 'border border-line bg-card/60 text-body hover:bg-white/5'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            Similar People AI
          </button>
        </div>

        {/* Search */}
        <div className="relative w-full sm:w-72">
          <Search
            className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted"
            aria-hidden="true"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search connections or skills..."
            className="w-full rounded-pill border border-line bg-card/70 pr-4 pl-9 py-2 text-xs text-strong placeholder:text-muted focus:border-accent focus:outline-none"
          />
        </div>
      </div>

      {/* Error / Loading */}
      {error && (
        <div className="mt-6 rounded-card border border-[#FF8A3D]/30 bg-[#FF8A3D]/10 p-4 text-sm text-[#FFC59E]">
          {error}
        </div>
      )}

      {/* Content Lists */}
      {tab === 'similar' ? (
        <div className="mt-6">
          {similarLoading ? (
            <div className="flex h-64 items-center justify-center">
              <LoaderCircle className="h-8 w-8 animate-spin text-accent" />
            </div>
          ) : similarPeople.length === 0 ? (
            <div className="rounded-card border border-line bg-card/60 p-12 text-center">
              <Sparkles className="mx-auto h-8 w-8 text-muted" aria-hidden="true" />
              <h3 className="mt-3 font-display text-lg font-semibold text-strong">
                No similar profiles found
              </h3>
              <p className="mt-1 text-xs text-body">
                Try completing your profile skills, goals, and interests to improve discovery matches.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {similarPeople.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-col justify-between rounded-card border border-line bg-card/70 p-6 shadow-card backdrop-blur-md transition-all hover:border-accent/40"
                >
                  <div>
                    <div className="flex items-start justify-between">
                      <div className="flex items-center gap-3">
                        <span className="flex h-11 w-11 items-center justify-center rounded-pill border border-accent/30 bg-accent/10 font-display text-sm font-bold text-accent">
                          {item.profile.display_name
                            .split(' ')
                            .map((w) => w[0])
                            .join('')
                            .slice(0, 2)
                            .toUpperCase()}
                        </span>
                        <div>
                          <h3 className="font-display font-semibold text-strong">
                            {item.profile.display_name}
                          </h3>
                          <p className="text-xs text-muted">
                            {item.profile.communities[0] || 'Community Member'}
                          </p>
                        </div>
                      </div>
                      {item.compatibility_score !== null && (
                        <span className="rounded-pill border border-accent/30 bg-accent/10 px-2.5 py-1 font-display text-xs font-bold text-accent">
                          {item.compatibility_score}% match
                        </span>
                      )}
                    </div>

                    <p className="mt-4 line-clamp-3 text-xs leading-relaxed text-body">
                      {item.profile.bio || item.profile.goals}
                    </p>

                    {item.shared_skills.length > 0 && (
                      <div className="mt-4 flex flex-wrap gap-1.5">
                        {item.shared_skills.slice(0, 4).map((skill) => (
                          <span
                            key={skill}
                            className="rounded-pill bg-white/[0.04] px-2 py-0.5 text-[0.68rem] text-body border border-line"
                          >
                            {skill}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="mt-6 pt-4 border-t border-line/60 flex items-center justify-between">
                    <span className="text-[0.68rem] font-medium text-muted capitalize">
                      {item.explanation_source} AI Insights
                    </span>
                    <Button
                      size="sm"
                      onClick={() => handleMessageUser(item.id)}
                      disabled={actionLoadingId === item.id}
                    >
                      <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                      Message
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="mt-6">
          {loading ? (
            <div className="flex h-64 items-center justify-center">
              <LoaderCircle className="h-8 w-8 animate-spin text-accent" />
            </div>
          ) : connections.length === 0 ? (
            <div className="rounded-card border border-line bg-card/60 p-12 text-center">
              <Users className="mx-auto h-8 w-8 text-muted" aria-hidden="true" />
              <h3 className="mt-3 font-display text-lg font-semibold text-strong">
                No connections found
              </h3>
              <p className="mt-1 text-xs text-body">
                Start conversations from Discover or Similar People to build your network.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {connections.map((item) => (
                <div
                  key={item.conversation_id}
                  className="flex flex-col justify-between rounded-card border border-line bg-card/70 p-6 shadow-card backdrop-blur-md transition-all hover:border-accent/40"
                >
                  <div>
                    <div className="flex items-start justify-between">
                      <div className="flex items-center gap-3">
                        <span className="flex h-11 w-11 items-center justify-center rounded-pill border border-line bg-panel font-display text-sm font-bold text-strong">
                          {item.profile.display_name
                            .split(' ')
                            .map((w) => w[0])
                            .join('')
                            .slice(0, 2)
                            .toUpperCase()}
                        </span>
                        <div>
                          <h3 className="font-display font-semibold text-strong">
                            {item.profile.display_name}
                          </h3>
                          <div className="flex items-center gap-2 mt-0.5">
                            {item.is_active && (
                              <span className="inline-flex items-center gap-1 rounded-pill bg-[#FF8A3D]/10 border border-[#FF8A3D]/30 px-2 py-0.5 text-[0.65rem] font-medium text-[#FFC59E]">
                                Active
                              </span>
                            )}
                            {item.is_collaborator && (
                              <span className="inline-flex items-center gap-1 rounded-pill bg-[#3DDB8A]/10 border border-[#3DDB8A]/30 px-2 py-0.5 text-[0.65rem] font-medium text-[#3DDB8A]">
                                Collaborator
                              </span>
                            )}
                            {item.unread_count > 0 && (
                              <span className="rounded-pill bg-accent px-2 py-0.5 text-[0.65rem] font-bold text-accent-fg">
                                {item.unread_count} unread
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>

                    <p className="mt-4 text-xs italic text-muted">
                      &ldquo;{item.last_message_preview || item.profile.bio || 'No messages yet.'}&rdquo;
                    </p>

                    {item.workspace && (
                      <div className="mt-4 rounded-card border border-line bg-panel/50 p-3 flex items-center justify-between">
                        <div>
                          <p className="text-xs font-semibold text-strong">
                            {item.workspace.name}
                          </p>
                          <p className="text-[0.68rem] text-muted capitalize">
                            Role: {item.workspace.role || 'Member'} • Status: {item.workspace.status}
                          </p>
                        </div>
                        {onOpenWorkspace && (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => onOpenWorkspace(item.workspace!.id)}
                          >
                            Open Workspace
                          </Button>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="mt-6 pt-4 border-t border-line/60 flex items-center justify-end gap-2">
                    <Button
                      size="sm"
                      onClick={() => {
                        if (onSelectConversation) {
                          onSelectConversation(item.conversation_id)
                        } else {
                          window.location.hash = '#messages'
                        }
                      }}
                    >
                      <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                      Open Chat
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
