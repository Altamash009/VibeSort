import type {
  CommunityId,
  DemoProfile,
  IntentId,
  ProfileUpdateInput,
  Spark,
  SparkCreateInput,
} from '../types'
import { COMMUNITY_IDS, INTENT_IDS } from './profile'

export const PROFILE_LIMITS = {
  display_name: 80,
  bio: 600,
  goals: 600,
} as const

export const SPARK_LIMITS = {
  title: 120,
  description: 2000,
} as const

export const LIST_FIELD_MAX_ITEMS = 20
export const LIST_ITEM_MAX_LENGTH = 60

export type ProfileFormErrors = Partial<
  Record<keyof ProfileUpdateInput, string>
>

export type SparkFormValues = Omit<
  SparkCreateInput,
  'intent' | 'community'
> & {
  intent: IntentId | ''
  community: CommunityId | ''
}

export type SparkFormErrors = Partial<Record<keyof SparkFormValues, string>>

export interface ProfileFormValidation {
  errors: ProfileFormErrors
  payload: ProfileUpdateInput | null
}

export interface SparkFormValidation {
  errors: SparkFormErrors
  payload: SparkCreateInput | null
}

export type SparkPublishRequirement =
  | 'title'
  | 'description'
  | 'needed_skills'
  | 'offered_skills'
  | 'intent'
  | 'community'

export const SPARK_PUBLISH_REQUIREMENT_LABELS: Record<
  SparkPublishRequirement,
  string
> = {
  title: 'a title',
  description: 'a description',
  needed_skills: 'at least one needed skill',
  offered_skills: 'at least one offered skill',
  intent: 'a collaboration intent',
  community: 'a community',
}

export function cleanSingleLine(value: string): string {
  return value.trim().split(/\s+/).join(' ')
}

export function cleanMultiline(value: string): string {
  return value.trim()
}

export function cleanListItems(items: readonly string[]): string[] {
  const seen = new Set<string>()
  const cleaned: string[] = []

  for (const rawItem of items) {
    const item = cleanSingleLine(rawItem)
    if (!item) {
      continue
    }
    const key = item.toLowerCase()
    if (!seen.has(key)) {
      seen.add(key)
      cleaned.push(item)
    }
  }

  return cleaned
}

export function isCommunityId(value: string): value is CommunityId {
  return (COMMUNITY_IDS as readonly string[]).includes(value)
}

export function isIntentId(value: string): value is IntentId {
  return (INTENT_IDS as readonly string[]).includes(value)
}

export function profileToFormValues(profile: DemoProfile): ProfileUpdateInput {
  return {
    display_name: profile.display_name,
    bio: profile.bio,
    offered_skills: [...profile.offered_skills],
    seeking_skills: [...profile.seeking_skills],
    interests: [...profile.interests],
    goals: profile.goals,
    intents: [...profile.intents],
    communities: [...profile.communities],
    discoverable: profile.discoverable,
  }
}

export function sparkToFormValues(spark: Spark): SparkFormValues {
  return {
    title: spark.title,
    description: spark.description,
    needed_skills: [...spark.needed_skills],
    offered_skills: [...spark.offered_skills],
    topics: [...spark.topics],
    intent: spark.intent,
    community: spark.community,
  }
}

interface ListFieldResult {
  items: string[]
  error?: string
}

function validateListField(
  rawItems: readonly string[],
  label: string,
  isAllowed?: (value: string) => boolean,
): ListFieldResult {
  if (rawItems.length > LIST_FIELD_MAX_ITEMS) {
    return {
      items: [],
      error: `${label} can include at most ${LIST_FIELD_MAX_ITEMS} items.`,
    }
  }

  const seen = new Set<string>()
  const items: string[] = []

  for (const rawItem of rawItems) {
    const item = cleanSingleLine(rawItem)
    if (!item) {
      return { items: [], error: `${label} items cannot be empty.` }
    }
    if (item.length > LIST_ITEM_MAX_LENGTH) {
      return {
        items: [],
        error: `Each item in ${label} must be ${LIST_ITEM_MAX_LENGTH} characters or fewer.`,
      }
    }
    if (isAllowed && !isAllowed(item)) {
      return {
        items: [],
        error: `${label} includes an unsupported value.`,
      }
    }

    const key = item.toLowerCase()
    if (!seen.has(key)) {
      seen.add(key)
      items.push(item)
    }
  }

  return { items }
}

export function validateProfileForm(
  values: ProfileUpdateInput,
): ProfileFormValidation {
  const errors: ProfileFormErrors = {}

  const displayName = cleanSingleLine(values.display_name)
  if (!displayName) {
    errors.display_name = 'Display name is required.'
  } else if (displayName.length > PROFILE_LIMITS.display_name) {
    errors.display_name = `Display name must be ${PROFILE_LIMITS.display_name} characters or fewer.`
  }

  const bio = cleanMultiline(values.bio)
  if (bio.length > PROFILE_LIMITS.bio) {
    errors.bio = `Bio must be ${PROFILE_LIMITS.bio} characters or fewer.`
  }

  const goals = cleanMultiline(values.goals)
  if (goals.length > PROFILE_LIMITS.goals) {
    errors.goals = `Goals must be ${PROFILE_LIMITS.goals} characters or fewer.`
  }

  const offeredSkills = validateListField(
    values.offered_skills,
    'Offered skills',
  )
  if (offeredSkills.error) {
    errors.offered_skills = offeredSkills.error
  }

  const seekingSkills = validateListField(
    values.seeking_skills,
    'Seeking skills',
  )
  if (seekingSkills.error) {
    errors.seeking_skills = seekingSkills.error
  }

  const interests = validateListField(values.interests, 'Interests')
  if (interests.error) {
    errors.interests = interests.error
  }

  const intents = validateListField(values.intents, 'Intents', isIntentId)
  if (intents.error) {
    errors.intents = intents.error
  }

  const communities = validateListField(
    values.communities,
    'Communities',
    isCommunityId,
  )
  if (communities.error) {
    errors.communities = communities.error
  }

  const payload: ProfileUpdateInput = {
    display_name: displayName,
    bio,
    offered_skills: offeredSkills.items,
    seeking_skills: seekingSkills.items,
    interests: interests.items,
    goals,
    intents: intents.items as IntentId[],
    communities: communities.items as CommunityId[],
    discoverable: values.discoverable,
  }

  if (Object.keys(errors).length > 0) {
    return { errors, payload: null }
  }

  return { errors, payload }
}

export function validateSparkForm(
  values: SparkFormValues,
  options: { requirePublishReady?: boolean } = {},
): SparkFormValidation {
  const errors: SparkFormErrors = {}

  const title = cleanSingleLine(values.title)
  if (!title) {
    errors.title = 'Title is required.'
  } else if (title.length > SPARK_LIMITS.title) {
    errors.title = `Title must be ${SPARK_LIMITS.title} characters or fewer.`
  }

  const description = cleanMultiline(values.description)
  if (!description) {
    errors.description = 'Description is required.'
  } else if (description.length > SPARK_LIMITS.description) {
    errors.description = `Description must be ${SPARK_LIMITS.description} characters or fewer.`
  }

  const neededSkills = validateListField(
    values.needed_skills,
    'Needed skills',
  )
  if (neededSkills.error) {
    errors.needed_skills = neededSkills.error
  }

  const offeredSkills = validateListField(
    values.offered_skills,
    'Offered skills',
  )
  if (offeredSkills.error) {
    errors.offered_skills = offeredSkills.error
  }

  const topics = validateListField(values.topics, 'Topics')
  if (topics.error) {
    errors.topics = topics.error
  }

  const intent = isIntentId(values.intent) ? values.intent : null
  if (!intent) {
    errors.intent = values.intent
      ? 'Choose a valid collaboration intent.'
      : 'Choose a collaboration intent.'
  }

  const community = isCommunityId(values.community) ? values.community : null
  if (!community) {
    errors.community = values.community
      ? 'Choose a valid community.'
      : 'Choose a community.'
  }

  if (options.requirePublishReady) {
    const missing = getSparkPublishMissing(values)
    if (missing.includes('needed_skills')) {
      errors.needed_skills =
        'Published Sparks need at least one needed skill.'
    }
    if (missing.includes('offered_skills')) {
      errors.offered_skills =
        'Published Sparks need at least one offered skill.'
    }
  }

  if (
    Object.keys(errors).length > 0 ||
    intent === null ||
    community === null
  ) {
    return { errors, payload: null }
  }

  return {
    errors,
    payload: {
      title,
      description,
      needed_skills: neededSkills.items,
      offered_skills: offeredSkills.items,
      topics: topics.items,
      intent,
      community,
    },
  }
}

export function getSparkPublishMissing(
  values: SparkFormValues,
): SparkPublishRequirement[] {
  const missing: SparkPublishRequirement[] = []

  if (!cleanSingleLine(values.title)) {
    missing.push('title')
  }
  if (!cleanMultiline(values.description)) {
    missing.push('description')
  }
  if (cleanListItems(values.needed_skills).length === 0) {
    missing.push('needed_skills')
  }
  if (cleanListItems(values.offered_skills).length === 0) {
    missing.push('offered_skills')
  }
  if (!isIntentId(values.intent)) {
    missing.push('intent')
  }
  if (!isCommunityId(values.community)) {
    missing.push('community')
  }

  return missing
}

export function formatSparkPublishRequirements(
  missing: readonly SparkPublishRequirement[],
): string {
  const labels = missing.map((item) => SPARK_PUBLISH_REQUIREMENT_LABELS[item])
  if (labels.length <= 1) {
    return labels[0] ?? ''
  }
  if (labels.length === 2) {
    return `${labels[0]} and ${labels[1]}`
  }
  return `${labels.slice(0, -1).join(', ')}, and ${labels[labels.length - 1]}`
}
