import { useEffect, useState } from 'react'
import { ArrowLeft, FolderKanban } from 'lucide-react'
import type { SessionResponse } from '../../types'
import { buttonClasses } from '../../lib/buttonStyles'
import { WORKSPACE_TABS } from '../../lib/workspaces'
import type { WorkspaceTab } from '../../lib/workspaces'
import { WorkspaceDashboard } from './WorkspaceDashboard'
import { WorkspaceDetail } from './WorkspaceDetail'

interface WorkspaceLocation {
  workspaceId: string | null
  tab: WorkspaceTab
}

function parseWorkspaceLocation(hash: string): WorkspaceLocation {
  const match = /^#\/workspaces(?:\/([a-zA-Z0-9_-]+))?\/?(?:\?([^#]*))?$/.exec(
    hash,
  )
  if (!match) {
    return { workspaceId: null, tab: 'overview' }
  }
  const params = new URLSearchParams(match[2] ?? '')
  const workspaceId =
    match[1] ?? params.get('ws') ?? null
  if (!workspaceId) {
    return { workspaceId: null, tab: 'overview' }
  }
  const requested = params.get('tab') ?? 'overview'
  const tab = (WORKSPACE_TABS as readonly string[]).includes(requested)
    ? (requested as WorkspaceTab)
    : 'overview'
  return { workspaceId, tab }
}

function useWorkspaceLocation() {
  const [location, setLocation] = useState<WorkspaceLocation>(() =>
    parseWorkspaceLocation(window.location.hash),
  )

  useEffect(() => {
    const handleHashChange = () => {
      setLocation(parseWorkspaceLocation(window.location.hash))
    }
    window.addEventListener('hashchange', handleHashChange)
    return () => window.removeEventListener('hashchange', handleHashChange)
  }, [])

  useEffect(() => {
    if (location.workspaceId) {
      window.scrollTo(0, 0)
    }
  }, [location.workspaceId])

  const setTab = (tab: WorkspaceTab) => {
    if (!location.workspaceId) {
      return
    }
    const nextHash =
      tab === 'overview'
        ? `#/workspaces/${location.workspaceId}`
        : `#/workspaces/${location.workspaceId}?tab=${tab}`
    window.history.replaceState(null, '', nextHash)
    setLocation((previous) => ({ ...previous, tab }))
  }

  return { location, setTab }
}

function WorkspacesSignedOut() {
  return (
    <section className="rise-in mx-auto max-w-2xl py-4 sm:py-8">
      <div className="rounded-none border border-line bg-card/70 p-6 sm:p-10">
        <span className="flex h-12 w-12 items-center justify-center rounded-none border border-line bg-panel/70 text-brand-soft">
          <FolderKanban className="h-6 w-6" aria-hidden="true" />
        </span>
        <p className="mt-8 text-[0.68rem] font-semibold tracking-[0.22em] text-accent uppercase">
          Collaboration Workspaces
        </p>
        <h1 className="mt-4 font-display text-[clamp(2.4rem,5vw,3.6rem)] leading-[0.98] font-normal tracking-[-0.025em] text-strong">
          Choose a demo profile to collaborate.
        </h1>
        <p className="mt-4 text-base leading-7 text-body">
          Workspaces are private to their two members. Pick a demo profile on
          the overview to turn a conversation into a shared plan with tasks,
          notes, resources, and activity.
        </p>
        <a href="#/" className={buttonClasses('primary', 'md', 'mt-8')}>
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Go to demo selection
        </a>
      </div>
    </section>
  )
}

export function WorkspacesView({ session }: { session: SessionResponse }) {
  const { location, setTab } = useWorkspaceLocation()

  if (!session.authenticated) {
    return <WorkspacesSignedOut />
  }

  if (!location.workspaceId) {
    return <WorkspaceDashboard />
  }

  return (
    <WorkspaceDetail
      key={location.workspaceId}
      workspaceId={location.workspaceId}
      tab={location.tab}
      onTabChange={setTab}
    />
  )
}
