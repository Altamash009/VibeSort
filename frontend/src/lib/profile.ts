import type { CommunityId, IntentId } from '../types'

export const COMMUNITY_IDS: readonly CommunityId[] = [
  'coders',
  'entrepreneurs',
  'gamers',
  'content_creators',
]

export const INTENT_IDS: readonly IntentId[] = [
  'team_up',
  'cofound',
  'learn_together',
  'seek_mentor',
  'offer_mentorship',
  'game_together',
  'create_together',
]

export const COMMUNITY_LABELS: Record<CommunityId, string> = {
  coders: 'Coders',
  entrepreneurs: 'Entrepreneurs',
  gamers: 'Gamers',
  content_creators: 'Content creators',
}

export const INTENT_LABELS: Record<IntentId, string> = {
  team_up: 'Team up',
  cofound: 'Co-found',
  learn_together: 'Learn together',
  seek_mentor: 'Find a mentor',
  offer_mentorship: 'Mentor others',
  game_together: 'Play together',
  create_together: 'Create together',
}

function humanize(value: string): string {
  return value
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (character) => character.toUpperCase())
}

export function labelForCommunity(value: string): string {
  return COMMUNITY_LABELS[value as CommunityId] ?? humanize(value)
}

export function labelForIntent(value: string): string {
  return INTENT_LABELS[value as IntentId] ?? humanize(value)
}

export function getInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) {
    return 'VS'
  }
  return words
    .slice(0, 2)
    .map((word) => word.charAt(0).toUpperCase())
    .join('')
}

export function limitList<T>(
  items: T[],
  maximum: number,
): { visible: T[]; remaining: number } {
  return {
    visible: items.slice(0, maximum),
    remaining: Math.max(items.length - maximum, 0),
  }
}

export function relativeActivity(
  timestampMs: number | null,
  nowMs: number = Date.now(),
): string {
  if (timestampMs === null) {
    return 'Activity unknown'
  }

  const minute = 60_000
  const hour = 60 * minute
  const day = 24 * hour
  const difference = Math.max(0, nowMs - timestampMs)

  if (difference < minute) {
    return 'Active just now'
  }
  if (difference < hour) {
    return `Active ${Math.floor(difference / minute)}m ago`
  }
  if (difference < day) {
    return `Active ${Math.floor(difference / hour)}h ago`
  }
  return `Active ${Math.floor(difference / day)}d ago`
}

export function formatMonthYear(timestampMs: number): string {
  return new Intl.DateTimeFormat('en', {
    month: 'short',
    year: 'numeric',
  }).format(new Date(timestampMs))
}
