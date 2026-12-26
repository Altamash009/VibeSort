import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import {
  Compass,
  FolderKanban,
  Handshake,
  LayoutDashboard,
  MessageSquare,
  Sparkles,
  UserRound,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { Route } from '../hooks/useHashRoute'
import type { SessionResponse } from '../types'
import { buttonClasses } from '../lib/buttonStyles'
import { Avatar } from './Avatar'
import { BrandMark } from './BrandMark'

interface AppShellProps {
  route: Route
  session: SessionResponse
  unreadCount?: number
  children: ReactNode
}

interface NavItem {
  route: Route
  label: string
  href: string
  icon: LucideIcon
}

const NAV_ITEMS: NavItem[] = [
  { route: 'overview', label: 'Overview', href: '#/', icon: LayoutDashboard },
  { route: 'discover', label: 'Discover', href: '#/discover', icon: Compass },
  { route: 'my-sparks', label: 'My Sparks', href: '#/my-sparks', icon: Sparkles },
  {
    route: 'messages',
    label: 'Messages',
    href: '#/messages',
    icon: MessageSquare,
  },
  {
    route: 'workspaces',
    label: 'Workspaces',
    href: '#/workspaces',
    icon: FolderKanban,
  },
  {
    route: 'connections',
    label: 'Connections',
    href: '#/connections',
    icon: Handshake,
  },
  { route: 'profile', label: 'Profile', href: '#/profile', icon: UserRound },
]

function navLinkClasses(isActive: boolean): string {
  return [
    'inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-3 text-[0.8125rem] font-medium transition-colors 2xl:gap-2 2xl:px-3.5 2xl:text-sm',
    isActive
      ? 'bg-white/[0.08] text-strong'
      : 'text-muted hover:bg-white/[0.04] hover:text-strong',
  ].join(' ')
}

function IdentityControl({ session }: { session: SessionResponse }) {
  if (session.authenticated) {
    return (
      <a
        href="#/profile"
        aria-label={`Open ${session.profile.display_name}'s demo profile`}
        className="inline-flex min-h-11 items-center gap-2.5 rounded-full border border-white/10 bg-white/[0.04] p-1.5 pr-2 transition-colors hover:border-white/25 hover:bg-white/[0.07] sm:pr-3.5"
      >
        <Avatar
          name={session.profile.display_name}
          community={session.profile.communities[0]}
          size="sm"
        />
        <span className="hidden max-w-[9rem] truncate text-sm font-medium text-strong sm:inline">
          {session.profile.display_name}
        </span>
      </a>
    )
  }

  return (
    <a href="#demo-profiles" className={buttonClasses('primary', 'sm')}>
      <UserRound className="h-4 w-4" aria-hidden="true" />
      <span className="sm:hidden">Choose profile</span>
      <span className="hidden sm:inline">Choose demo profile</span>
    </a>
  )
}

export function AppShell({ route, session, unreadCount, children }: AppShellProps) {
  const mobileNavRef = useRef<HTMLElement>(null)

  useEffect(() => {
    const scroller = mobileNavRef.current
    const active = scroller?.querySelector<HTMLElement>(
      '[aria-current="page"]',
    )
    if (!scroller || !active) {
      return
    }
    const scrollerRect = scroller.getBoundingClientRect()
    const activeRect = active.getBoundingClientRect()
    const target =
      activeRect.left -
      scrollerRect.left -
      (scrollerRect.width - activeRect.width) / 2
    scroller.scrollLeft = Math.max(0, scroller.scrollLeft + target)
  }, [route])

  return (
    <div className="relative min-h-screen overflow-x-clip">
      <div className="app-backdrop" aria-hidden="true" />

      <div className="relative z-10 flex min-h-screen flex-col">
        <a href="#main-content" className="skip-link">
          Skip to content
        </a>

        <header className="sticky top-0 z-40 border-b border-line bg-canvas/90 backdrop-blur-xl">
          <div className="mx-auto flex h-[72px] w-full max-w-[1280px] items-center justify-between gap-3 px-4 sm:px-6 md:px-10 xl:px-16">
            <BrandMark />

            <nav aria-label="Primary" className="hidden items-center gap-0.5 xl:flex">
              {NAV_ITEMS.map((item) => {
                const isActive = route === item.route
                const NavIcon = item.icon
                const showBadge = item.route === 'messages' && typeof unreadCount === 'number' && unreadCount > 0
                return (
                  <a
                    key={item.route}
                    href={item.href}
                    aria-current={isActive ? 'page' : undefined}
                    className={navLinkClasses(isActive)}
                  >
                    <NavIcon className="h-4 w-4" aria-hidden="true" />
                    <span>{item.label}</span>
                    {showBadge && (
                      <span className="ml-0.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1.5 text-[0.68rem] font-semibold text-canvas">
                        {unreadCount > 99 ? '99+' : unreadCount}
                      </span>
                    )}
                  </a>
                )
              })}
            </nav>

            <div className="flex items-center gap-2">
              <IdentityControl session={session} />
            </div>
          </div>

          <nav
            ref={mobileNavRef}
            aria-label="Primary mobile"
            className="scrollbar-none overflow-x-auto border-t border-line xl:hidden"
          >
            <div className="flex w-max items-center gap-1 px-4 py-2 sm:px-6">
              {NAV_ITEMS.map((item) => {
                const isActive = route === item.route
                const NavIcon = item.icon
                const showBadge = item.route === 'messages' && typeof unreadCount === 'number' && unreadCount > 0
                return (
                  <a
                    key={item.route}
                    href={item.href}
                    aria-current={isActive ? 'page' : undefined}
                    className={navLinkClasses(isActive)}
                  >
                    <NavIcon className="h-4 w-4" aria-hidden="true" />
                    <span>{item.label}</span>
                    {showBadge && (
                      <span className="ml-0.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1.5 text-[0.68rem] font-semibold text-canvas">
                        {unreadCount > 99 ? '99+' : unreadCount}
                      </span>
                    )}
                  </a>
                )
              })}
            </div>
          </nav>
        </header>

        <main id="main-content" tabIndex={-1} className="flex-1 outline-none">
          <div className="mx-auto w-full max-w-[1280px] px-4 py-8 sm:px-6 sm:py-12 md:px-10 xl:px-16">
            {children}
          </div>
        </main>

        <footer className="mt-16 border-t border-line py-8">
          <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-4 px-4 text-sm text-muted sm:px-6 md:flex-row md:items-center md:justify-between md:px-10 xl:px-16">
            <BrandMark />
            <p>Local-first prototype · local SQLite data · optional Gemma grounding.</p>
            <p className="text-xs">Profile, Sparks, Discover, Messages &amp; Workspaces live · connections next</p>
          </div>
        </footer>
      </div>
    </div>
  )
}
