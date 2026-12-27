import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { AlertCircle, LoaderCircle, RefreshCw } from 'lucide-react'
import {
  clearDemoSession,
  formatApiError,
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
import type { DemoProfile, SessionResponse } from './types'

type FoundationState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | {
      status: 'ready'
      session: SessionResponse
      profiles: DemoProfile[]
    }

function LoadingScreen() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas px-6">
      <div className="flex flex-col items-center text-center">
        <BrandMark />
        <div
          role="status"
          aria-live="polite"
          className="mt-10 flex items-center gap-3 text-[0.66rem] font-semibold tracking-[0.18em] text-body uppercase"
        >
          <LoaderCircle
            className="h-4 w-4 animate-spin text-accent"
            aria-hidden="true"
          />
          Connecting to your workspace
        </div>
        <p className="mt-3 text-xs text-muted">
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
    <div className="flex min-h-screen items-center justify-center bg-canvas px-5 py-16">
      <div className="w-full max-w-xl border border-line-strong bg-card p-7 sm:p-10">
        <BrandMark />

        <p className="mt-10 flex items-center gap-2 text-[0.66rem] font-semibold tracking-[0.2em] text-accent uppercase">
          <AlertCircle className="h-4 w-4" aria-hidden="true" />
          Connection problem
        </p>
        <h1 className="mt-3 font-display text-4xl leading-[0.95] font-normal tracking-[-0.02em] text-strong sm:text-5xl">
          We couldn&apos;t load the workspace.
        </h1>
        <p className="mt-4 text-sm leading-6 text-body">{message}</p>

        <div className="mt-7 border border-line bg-panel p-4 sm:p-5">
          <p className="text-sm font-medium text-strong">
            Check that the backend is running:
          </p>
          <div className="mt-4 space-y-4">
            <div>
              <p className="text-xs font-medium text-muted">
                1. Seed the local database
              </p>
              <pre className="mt-1.5 overflow-x-auto border border-line bg-canvas px-3 py-2 font-mono text-xs leading-5 text-body">
                <code>uv run flask --app app setup-demo</code>
              </pre>
            </div>
            <div>
              <p className="text-xs font-medium text-muted">
                2. Start the API on port 5000
              </p>
              <pre className="mt-1.5 overflow-x-auto border border-line bg-canvas px-3 py-2 font-mono text-xs leading-5 text-body">
                <code>uv run flask --app app run --debug --port 5000</code>
              </pre>
            </div>
          </div>
          <p className="mt-4 text-xs leading-5 text-muted">
            Run these from the{' '}
            <code className="bg-elevated px-1.5 py-0.5 text-xs text-strong">
              backend/
            </code>{' '}
            folder, keep the Vite dev server running, then try again.
          </p>
        </div>

        <div className="mt-7">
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

    Promise.all([getSession(), getProfiles()])
      .then(([session, profilesResponse]) => {
        if (!cancelled) {
          setState({
            status: 'ready',
            session,
            profiles: profilesResponse.profiles,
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
        formatApiError(
          error,
          'Could not clear the demo session. Please try again.',
        ),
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

  const { session, profiles } = state
  let content: ReactNode

  if (route === 'overview') {
    content = (
      <Overview
        session={session}
        profiles={profiles}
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
      <MySparksView session={session} onSparksChanged={() => undefined} />
    )
  } else if (route === 'discover') {
    content = <DiscoverView session={session} />
  } else if (route === 'connections') {
    content = (
      <ConnectionsView
        onSelectConversation={(convId) => {
          window.location.hash = `#/messages/${convId}`
        }}
        onOpenWorkspace={(wsId) => {
          window.location.hash = `#/workspaces/${wsId}`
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
