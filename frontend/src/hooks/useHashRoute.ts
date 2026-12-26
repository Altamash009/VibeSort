import { useEffect, useState } from 'react'

export const ROUTES = [
  'overview',
  'discover',
  'my-sparks',
  'connections',
  'messages',
  'workspaces',
  'profile',
] as const

export type Route = (typeof ROUTES)[number]

function isRoute(value: string): value is Route {
  return (ROUTES as readonly string[]).includes(value)
}

function parseHash(hash: string): Route {
  const match = /^#\/([a-z-]+)(?:\/[a-zA-Z0-9_-]+)?(?:\?[^#]*)?\/?$/.exec(hash)
  if (match) {
    const candidate = match[1]
    if (candidate && isRoute(candidate)) {
      return candidate
    }
  }
  return 'overview'
}

export function useHashRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parseHash(window.location.hash))

  useEffect(() => {
    const handleHashChange = () => {
      setRoute(parseHash(window.location.hash))
    }

    window.addEventListener('hashchange', handleHashChange)
    return () => window.removeEventListener('hashchange', handleHashChange)
  }, [])

  return route
}
