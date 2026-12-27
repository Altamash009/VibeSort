import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Menu, UserRound, X } from 'lucide-react'
import type { Route } from '../hooks/useHashRoute'
import type { SessionResponse } from '../types'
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
}

const NAV_ITEMS: NavItem[] = [
  { route: 'overview', label: 'Home', href: '#/' },
  { route: 'discover', label: 'Discover', href: '#/discover' },
  { route: 'my-sparks', label: 'My Sparks', href: '#/my-sparks' },
  { route: 'connections', label: 'Connections', href: '#/connections' },
  { route: 'messages', label: 'Messages', href: '#/messages' },
  { route: 'workspaces', label: 'Workspaces', href: '#/workspaces' },
  { route: 'profile', label: 'Profile', href: '#/profile' },
]

const FOOTER_EXPLORE = [
  { label: 'Discover', href: '#/discover' },
  { label: 'My Sparks', href: '#/my-sparks' },
  { label: 'Connections', href: '#/connections' },
  { label: 'Messages', href: '#/messages' },
]

const FOOTER_SPACE = [
  { label: 'Workspaces', href: '#/workspaces' },
  { label: 'Profile', href: '#/profile' },
  { label: 'Overview', href: '#/' },
]

function navLinkClasses(isActive: boolean, transparent: boolean): string {
  const base =
    'relative inline-flex min-h-11 items-center gap-1.5 text-[0.68rem] font-semibold tracking-[0.14em] uppercase transition-colors duration-200 after:absolute after:bottom-2 after:left-0 after:h-px after:bg-current after:transition-all after:duration-300'
  const color = transparent
    ? isActive
      ? 'text-[#f8f1e8]'
      : 'text-[#f3eee6]/70 hover:text-[#f8f1e8]'
    : isActive
      ? 'text-strong'
      : 'text-muted hover:text-strong'

  return `${base} ${color} ${isActive ? 'after:w-full' : 'after:w-0 hover:after:w-full'}`
}

function UnreadBadge({
  count,
  transparent,
}: {
  count: number
  transparent: boolean
}) {
  return (
    <span
      className={`ml-0.5 inline-flex h-4 min-w-4 items-center justify-center px-1 text-[0.58rem] font-semibold tracking-normal ${
        transparent ? 'bg-[#f3eee6] text-[#2b231f]' : 'bg-accent text-[#f8f1e8]'
      }`}
    >
      {count > 99 ? '99+' : count}
    </span>
  )
}

function IdentityControl({
  session,
  transparent,
}: {
  session: SessionResponse
  transparent: boolean
}) {
  if (session.authenticated) {
    return (
      <a
        href="#/profile"
        aria-label={`Open ${session.profile.display_name}'s demo profile`}
        className={`inline-flex min-h-11 items-center gap-2 border-b pb-0.5 transition-colors duration-200 ${
          transparent
            ? 'border-[#f3eee6]/35 text-[#f3eee6] hover:border-[#f3eee6]'
            : 'border-line text-strong hover:border-strong'
        }`}
      >
        <Avatar
          name={session.profile.display_name}
          community={session.profile.communities[0]}
          size="sm"
        />
        <span className="hidden max-w-[9rem] truncate text-[0.68rem] font-semibold tracking-[0.1em] uppercase sm:inline">
          {session.profile.display_name}
        </span>
      </a>
    )
  }

  return (
    <a
      href="#demo-profiles"
      className={`inline-flex min-h-11 items-center justify-center gap-2 border px-4 text-[0.65rem] font-semibold tracking-[0.12em] uppercase transition-colors duration-200 ${
        transparent
          ? 'border-[#f3eee6]/45 text-[#f8f1e8] hover:border-[#f3eee6] hover:bg-[#f3eee6]/10'
          : 'border-action bg-action text-[#f8f1e8] hover:border-action-hover hover:bg-action-hover'
      }`}
    >
      <UserRound className="h-4 w-4" aria-hidden="true" />
      <span className="hidden sm:inline">Choose demo profile</span>
      <span className="sm:hidden">Profile</span>
    </a>
  )
}

export function AppShell({
  route,
  session,
  unreadCount,
  children,
}: AppShellProps) {
  const mobileNavRef = useRef<HTMLElement>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const isHome = route === 'overview'
  const isTransparent = isHome && !scrolled && !menuOpen

  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 24)
    handleScroll()
    window.addEventListener('scroll', handleScroll, { passive: true })
    return () => window.removeEventListener('scroll', handleScroll)
  }, [])

  useEffect(() => {
    setMenuOpen(false)
  }, [route])

  useEffect(() => {
    if (!menuOpen) {
      return
    }
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [menuOpen])

  return (
    <div className="relative flex min-h-screen flex-col overflow-x-clip bg-canvas text-body">
      <a href="#main-content" className="skip-link">
        Skip to content
      </a>

      <header
        className={`fixed inset-x-0 top-0 z-50 transition-colors duration-300 ${
          isTransparent
            ? 'border-b border-transparent bg-transparent'
            : 'border-b border-line bg-canvas'
        }`}
      >
        <div
          className={`mx-auto flex h-20 w-full max-w-[1440px] items-center justify-between gap-4 px-5 sm:px-8 lg:px-16 ${
            isTransparent ? 'text-[#f3eee6]' : 'text-strong'
          }`}
        >
          <BrandMark tone={isTransparent ? 'light' : 'dark'} />

          <nav
            aria-label="Primary"
            className="hidden items-center gap-7 xl:flex"
          >
            {NAV_ITEMS.map((item) => {
              const isActive = route === item.route
              const showBadge =
                item.route === 'messages' &&
                typeof unreadCount === 'number' &&
                unreadCount > 0
              return (
                <a
                  key={item.route}
                  href={item.href}
                  aria-current={isActive ? 'page' : undefined}
                  className={navLinkClasses(isActive, isTransparent)}
                >
                  <span>{item.label}</span>
                  {showBadge && (
                    <UnreadBadge
                      count={unreadCount}
                      transparent={isTransparent}
                    />
                  )}
                </a>
              )
            })}
          </nav>

          <div className="flex items-center gap-2.5">
            <IdentityControl session={session} transparent={isTransparent} />
            <button
              type="button"
              onClick={() => setMenuOpen((open) => !open)}
              aria-expanded={menuOpen}
              aria-controls="mobile-menu"
              aria-label={menuOpen ? 'Close menu' : 'Open menu'}
              className={`inline-flex h-11 w-11 items-center justify-center border transition-colors xl:hidden ${
                isTransparent
                  ? 'border-[#f3eee6]/40 text-[#f3eee6] hover:border-[#f3eee6]'
                  : 'border-line-strong text-strong hover:border-strong'
              }`}
            >
              {menuOpen ? (
                <X className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Menu className="h-5 w-5" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </header>

      {menuOpen && (
        <div
          id="mobile-menu"
          className="fixed inset-x-0 top-20 bottom-0 z-40 overflow-y-auto bg-canvas xl:hidden"
        >
          <nav
            ref={mobileNavRef}
            aria-label="Primary mobile"
            className="mx-auto flex w-full max-w-[1440px] flex-col px-5 py-4 sm:px-8"
          >
            {NAV_ITEMS.map((item, index) => {
              const isActive = route === item.route
              const showBadge =
                item.route === 'messages' &&
                typeof unreadCount === 'number' &&
                unreadCount > 0
              return (
                <a
                  key={item.route}
                  href={item.href}
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => setMenuOpen(false)}
                  className={`flex min-h-16 items-center justify-between gap-4 border-b border-line font-display text-[1.75rem] leading-none transition-colors ${
                    isActive ? 'text-accent' : 'text-strong hover:text-accent'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    {item.label}
                    {showBadge && (
                      <UnreadBadge count={unreadCount} transparent={false} />
                    )}
                  </span>
                  <span className="font-body text-[0.6rem] font-semibold tracking-[0.2em] text-muted">
                    0{index + 1}
                  </span>
                </a>
              )
            })}
            <p className="mt-8 max-w-xs text-sm leading-6 text-muted">
              A quieter way to find the people who make the next thing possible.
            </p>
          </nav>
        </div>
      )}

      <main id="main-content" tabIndex={-1} className="flex-1 outline-none">
        {isHome ? (
          children
        ) : (
          <div className="mx-auto w-full max-w-[1440px] px-5 pt-28 pb-20 sm:px-8 sm:pt-32 lg:px-16 lg:pb-28">
            {children}
          </div>
        )}
      </main>

      <footer className="bg-[#2b231f] text-[#f3eee6]">
        <div className="mx-auto w-full max-w-[1440px] px-5 py-14 sm:px-8 lg:px-16 lg:py-20">
          <div className="grid gap-12 lg:grid-cols-[1.3fr_0.7fr_0.7fr]">
            <div className="max-w-sm">
              <BrandMark tone="light" />
              <p className="mt-6 text-sm leading-7 text-[#f3eee6]/65">
                A quieter way to find the people who make the next thing
                possible.
              </p>
            </div>
            <div>
              <p className="text-[0.65rem] font-semibold tracking-[0.22em] text-[#d9a887] uppercase">
                Explore
              </p>
              <ul className="mt-3">
                {FOOTER_EXPLORE.map((item) => (
                  <li key={item.href}>
                    <a
                      href={item.href}
                      className="inline-flex min-h-11 items-center text-sm text-[#f3eee6]/75 transition-colors hover:text-[#f3eee6] hover:underline hover:underline-offset-4"
                    >
                      {item.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <p className="text-[0.65rem] font-semibold tracking-[0.22em] text-[#d9a887] uppercase">
                Your space
              </p>
              <ul className="mt-3">
                {FOOTER_SPACE.map((item) => (
                  <li key={item.href}>
                    <a
                      href={item.href}
                      className="inline-flex min-h-11 items-center text-sm text-[#f3eee6]/75 transition-colors hover:text-[#f3eee6] hover:underline hover:underline-offset-4"
                    >
                      {item.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="mt-12 flex flex-col gap-3 border-t border-[#f3eee6]/15 pt-6 text-xs leading-5 text-[#f3eee6]/50 sm:flex-row sm:items-center sm:justify-between">
            <p>© 2026 VibeSort. Built for people who make things together.</p>
            <p>Local-first prototype · SQLite · optional Gemma grounding</p>
          </div>
        </div>
      </footer>
    </div>
  )
}
