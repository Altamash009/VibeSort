import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import {
  AlertCircle,
  LoaderCircle,
  RefreshCw,
} from 'lucide-react'
import {
  clearDemoSession,
  formatApiError,
  getHealth,
  getProfiles,
  getSession,
  getUnreadSummary,
  selectDemoProfile,
} from './api'
import { AppShell } from './components/AppShell'
import { BrandMark } from './components/BrandMark'
import { Button } from './components/Button'
import { ConnectionsView } from './features/connections/ConnectionsView'
import { DiscoverView } from './features/discover/DiscoverView'
import { MessagesView } from './features/messaging/MessagesView'
import { Overview } from './features/overview/Overview'
import { ProfileView } from './features/profiles/ProfileView'
import { MySparksView } from './features/sparks/MySparksView'
import { WorkspacesView } from './features/workspaces/WorkspacesView'
import { useHashRoute } from './hooks/useHashRoute'
import type { DemoProfile, HealthResponse, SessionResponse } from './types'

type FoundationState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | {
      status: 'ready'
      session: SessionResponse
      profiles: DemoProfile[]
      health: HealthResponse
    }



function LoadingScreen() {
  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden px-6">
      <div className="app-backdrop" aria-hidden="true" />
      <div className="relative z-10 flex flex-col items-center text-center">
        <BrandMark />
        <div
          role="status"
          aria-live="polite"
          className="mt-8 flex items-center gap-3 text-sm text-body"
        >
          <LoaderCircle
            className="h-5 w-5 animate-spin text-accent"
            aria-hidden="true"
          />
          Connecting to your workspace…
        </div>
        <p className="mt-2 text-xs text-muted">
          Checking the demo session and seeded SQLite data.
        </p>
      </div>
    </div>
  )
}

function ErrorScreen({
  message,
  onRetry,
}: {
  message: string
  onRetry: () => void
}) {
  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-12 sm:px-6">
      <div className="app-backdrop" aria-hidden="true" />
      <div className="relative z-10 w-full max-w-xl rounded-panel border border-line bg-card/80 p-6 shadow-card backdrop-blur-xl sm:p-9">
        <BrandMark />

        <span className="mt-8 flex h-12 w-12 items-center justify-center rounded-card border border-[#FF8A3D]/30 bg-[#FF8A3D]/10 text-[#FFC59E]">
          <AlertCircle className="h-6 w-6" aria-hidden="true" />
        </span>
        <p className="mt-6 text-[0.68rem] font-semibold tracking-[0.2em] text-[#FFC59E] uppercase">
          Connection problem
        </p>
        <h1 className="mt-2 font-display text-3xl leading-tight font-bold text-strong">
          We couldn&apos;t load the workspace.
        </h1>
        <p className="mt-3 text-sm leading-6 text-body">{message}</p>

        <div className="mt-6 rounded-card border border-line bg-panel/70 p-4 sm:p-5">
          <p className="text-sm font-medium text-strong">
            Check that the backend is running:
          </p>
          <div className="mt-4 space-y-3">
            <div>
              <p className="text-xs font-medium text-muted">
                1. Seed the local database
              </p>
              <pre className="mt-1.5 overflow-x-auto rounded-lg border border-line bg-canvas/70 px-3 py-2 text-xs leading-5 text-body">
                <code>uv run flask --app app setup-demo</code>
              </pre>
            </div>
            <div>
              <p className="text-xs font-medium text-muted">
                2. Start the API on port 5000
              </p>
              <pre className="mt-1.5 overflow-x-auto rounded-lg border border-line bg-canvas/70 px-3 py-2 text-xs leading-5 text-body">
                <code>uv run flask --app app run --debug --port 5000</code>
              </pre>
            </div>
          </div>
          <p className="mt-3 text-xs leading-5 text-muted">
            Run these from the{' '}
            <code className="rounded bg-white/[0.06] px-1.5 py-0.5 text-body">
              backend/
            </code>{' '}
            folder, keep the Vite dev server running, then try again.
          </p>
        </div>

        <div className="mt-6">
          <Button onClick={onRetry}>
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Try again
          </Button>
        </div>
      </div>
    </div>
  )
}

export default function App() {
  const route = useHashRoute()
  const [state, setState] = useState<FoundationState>({ status: 'loading' })
  const [reloadToken, setReloadToken] = useState(0)
  const [selectorOpen, setSelectorOpen] = useState(false)
  const [selectingId, setSelectingId] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [signingOut, setSigningOut] = useState(false)
  const [unreadCount, setUnreadCount] = useState(0)

  useEffect(() => {
    let cancelled = false

    Promise.all([getSession(), getProfiles(), getHealth()])
      .then(([session, profilesResponse, health]) => {
        if (!cancelled) {
          setState({
            status: 'ready',
            session,
            profiles: profilesResponse.profiles,
            health,
          })
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setState({
            status: 'error',
            message: formatApiError(
              error,
              'Could not load the VibeSort workspace.',
            ),
          })
        }
      })

    return () => {
      cancelled = true
    }
  }, [reloadToken])

  // Poll unread summary
  useEffect(() => {
    if (state.status !== 'ready' || !state.session.authenticated) {
      setUnreadCount(0)
      return
    }
    let cancelled = false
    const fetchUnread = () => {
      getUnreadSummary()
        .then((res) => {
          if (!cancelled) {
            setUnreadCount(res.unread_count)
          }
        })
        .catch(() => undefined)
    }
    fetchUnread()
    const interval = setInterval(fetchUnread, 6000)
    return () => {
      cancelled = true
      clearInterval(interval)
    }
  }, [state])

  useEffect(() => {
    if (window.location.hash.startsWith('#/')) {
      window.scrollTo(0, 0)
    }
  }, [route])

  useEffect(() => {
    if (state.status !== 'ready') {
      return
    }
    if (window.location.hash !== '#demo-profiles') {
      return
    }

    const frame = window.requestAnimationFrame(() => {
      document
        .getElementById('demo-profiles')
        ?.scrollIntoView({ block: 'start' })
    })
    return () => window.cancelAnimationFrame(frame)
  }, [state.status, route])

  const handleSelectProfile = async (profileId: string) => {
    setSelectingId(profileId)
    setActionError(null)
    try {
      const nextSession = await selectDemoProfile(profileId)
      setState((previous) =>
        previous.status === 'ready'
          ? { ...previous, session: nextSession }
          : previous,
      )
      setSelectorOpen(false)
    } catch (error) {
      setActionError(
        formatApiError(
          error,
          'Could not switch demo profiles. Please try again.',
        ),
      )
    } finally {
      setSelectingId(null)
    }
  }

  const handleToggleSelector = () => {
    setActionError(null)
    setSelectorOpen((previous) => !previous)
  }

  const handleProfileUpdated = (profile: DemoProfile) => {
    setState((previous) => {
      if (previous.status !== 'ready') {
        return previous
      }
      if (
        !previous.session.authenticated ||
        previous.session.profile.id !== profile.id
      ) {
        return previous
      }
      return {
        ...previous,
        session: { authenticated: true, profile },
        profiles: previous.profiles.map((item) =>
          item.id === profile.id ? profile : item,
        ),
      }
    })
  }

  const handleRefreshHealth = () => {
    getHealth()
      .then((health) => {
        setState((previous) =>
          previous.status === 'ready' ? { ...previous, health } : previous,
        )
      })
      .catch(() => undefined)
  }

  const handleSignOut = async () => {
    setSigningOut(true)
    setActionError(null)
    try {
      const nextSession = await clearDemoSession()
      setState((previous) =>
        previous.status === 'ready'
          ? { ...previous, session: nextSession }
          : previous,
      )
      setSelectorOpen(false)
      window.location.hash = '#/'
    } catch (error) {
      setActionError(
        formatApiError(error, 'Could not clear the demo session. Please try again.'),
      )
    } finally {
      setSigningOut(false)
    }
  }

  if (state.status === 'loading') {
    return <LoadingScreen />
  }

  if (state.status === 'error') {
    return (
      <ErrorScreen
        message={state.message}
        onRetry={() => {
          setState({ status: 'loading' })
          setReloadToken((token) => token + 1)
        }}
      />
    )
  }

  const { session, profiles, health } = state
  let content: ReactNode

  if (route === 'overview') {
    content = (
      <Overview
        session={session}
        profiles={profiles}
        health={health}
        selectingId={selectingId}
        selectorOpen={selectorOpen}
        actionError={actionError}
        signingOut={signingOut}
        onToggleSelector={handleToggleSelector}
        onSelectProfile={handleSelectProfile}
        onSignOut={handleSignOut}
      />
    )
  } else if (route === 'profile') {
    content = (
      <ProfileView
        session={session}
        signingOut={signingOut}
        actionError={actionError}
        onSignOut={handleSignOut}
        onProfileUpdated={handleProfileUpdated}
      />
    )
  } else if (route === 'my-sparks') {
    content = (
      <MySparksView
        session={session}
        onSparksChanged={handleRefreshHealth}
      />
    )
  } else if (route === 'discover') {
    content = <DiscoverView session={session} />
  } else if (route === 'connections') {
    content = (
      <ConnectionsView
        onSelectConversation={(convId) => {
          window.location.hash = `#/messages?conv=${convId}`
        }}
        onOpenWorkspace={(wsId) => {
          window.location.hash = `#/workspaces?ws=${wsId}`
        }}
      />
    )
  } else if (route === 'messages') {
    content = <MessagesView session={session} />
  } else if (route === 'workspaces') {
    content = <WorkspacesView session={session} />
  } else {
    content = null
  }

  return (
    <AppShell route={route} session={session} unreadCount={unreadCount}>
      {content}
    </AppShell>
  )
}
