import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Check, LoaderCircle, RotateCcw, Save, UserRound } from 'lucide-react'
import { AlertBanner } from '../../components/AlertBanner'
import { Avatar } from '../../components/Avatar'
import { Button } from '../../components/Button'
import { CheckboxPills } from '../../components/CheckboxPills'
import { FieldError } from '../../components/FieldError'
import { TagListInput } from '../../components/TagListInput'
import { formatApiError, updateMyProfile } from '../../api'
import {
  FIELD_COUNTER_CLASSES,
  FIELD_HINT_CLASSES,
  FIELD_LABEL_CLASSES,
  FORM_CARD_CLASSES,
  textAreaClasses,
  textInputClasses,
} from '../../lib/formStyles'
import {
  COMMUNITY_IDS,
  COMMUNITY_LABELS,
  INTENT_IDS,
  INTENT_LABELS,
  relativeActivity,
} from '../../lib/profile'
import {
  cleanMultiline,
  cleanSingleLine,
  PROFILE_LIMITS,
  profileToFormValues,
  validateProfileForm,
} from '../../lib/validation'
import type { ProfileFormErrors } from '../../lib/validation'
import type { DemoProfile, ProfileUpdateInput } from '../../types'

interface ProfileEditorProps {
  profile: DemoProfile
  onProfileUpdated: (profile: DemoProfile) => void
}

const FIELD_IDS: Partial<Record<keyof ProfileUpdateInput, string>> = {
  display_name: 'profile-display-name',
  bio: 'profile-bio',
  goals: 'profile-goals',
  offered_skills: 'profile-offered-skills',
  seeking_skills: 'profile-seeking-skills',
  interests: 'profile-interests',
}

function focusFirstError(errors: ProfileFormErrors) {
  const field = Object.keys(errors).find(
    (key) => FIELD_IDS[key as keyof ProfileUpdateInput] !== undefined,
  ) as keyof ProfileUpdateInput | undefined
  const id = field ? FIELD_IDS[field] : undefined
  if (!id) {
    return
  }

  window.requestAnimationFrame(() => {
    const element = document.getElementById(id)
    element?.focus()
    element?.scrollIntoView({ block: 'center' })
  })
}

function counterClasses(length: number, maximum: number): string {
  return `${FIELD_COUNTER_CLASSES} ${
    length > maximum ? 'text-[#7e432c]' : ''
  }`.trim()
}

export function ProfileEditor({
  profile,
  onProfileUpdated,
}: ProfileEditorProps) {
  const [values, setValues] = useState<ProfileUpdateInput>(() =>
    profileToFormValues(profile),
  )
  const [savedValues, setSavedValues] = useState<ProfileUpdateInput>(() =>
    profileToFormValues(profile),
  )
  const [errors, setErrors] = useState<ProfileFormErrors>({})
  const [saveError, setSaveError] = useState<string | null>(null)
  const [savedNotice, setSavedNotice] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const [resetVersion, setResetVersion] = useState(0)

  const isDirty = JSON.stringify(values) !== JSON.stringify(savedValues)

  useEffect(() => {
    if (!savedNotice) {
      return
    }
    const frame = window.requestAnimationFrame(() => {
      document
        .getElementById('profile-saved-notice')
        ?.scrollIntoView({ block: 'center' })
    })
    return () => window.cancelAnimationFrame(frame)
  }, [savedNotice])

  const displayNameLength = cleanSingleLine(values.display_name).length
  const bioLength = cleanMultiline(values.bio).length
  const goalsLength = cleanMultiline(values.goals).length

  function updateField<K extends keyof ProfileUpdateInput>(
    field: K,
    value: ProfileUpdateInput[K],
  ) {
    setValues((previous) => ({ ...previous, [field]: value }))
    setErrors((previous) => {
      if (!(field in previous)) {
        return previous
      }
      const next = { ...previous }
      delete next[field]
      return next
    })
    setSaveError(null)
    setSavedNotice(null)
  }

  const handleReset = () => {
    setValues(savedValues)
    setErrors({})
    setSaveError(null)
    setSavedNotice(null)
    setResetVersion((version) => version + 1)
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (isSaving) {
      return
    }

    const validation = validateProfileForm(values)
    if (!validation.payload) {
      setErrors(validation.errors)
      setSaveError(null)
      setSavedNotice(null)
      focusFirstError(validation.errors)
      return
    }

    setIsSaving(true)
    setSaveError(null)
    setSavedNotice(null)

    try {
      const response = await updateMyProfile(validation.payload)
      const normalized = profileToFormValues(response.profile)
      setValues(normalized)
      setSavedValues(normalized)
      setErrors({})
      setSavedNotice('Profile saved to the local database.')
      setResetVersion((version) => version + 1)
      onProfileUpdated(response.profile)
    } catch (error) {
      setSaveError(
        formatApiError(error, 'Could not save your profile. Please try again.'),
      )
      window.requestAnimationFrame(() => {
        document
          .getElementById('profile-save-error')
          ?.scrollIntoView({ block: 'center' })
      })
    } finally {
      setIsSaving(false)
    }
  }

  const statusLabel = isSaving
    ? 'Saving…'
    : isDirty
      ? 'Unsaved changes'
      : 'Saved'
  const statusClasses =
    isSaving || isDirty
      ? 'border-[#9a5b3f]/30 bg-[#9a5b3f]/10 text-[#7e432c]'
      : 'border-accent/25 bg-accent/[0.08] text-[#7e432c]'

  const intentOptions = INTENT_IDS.map((value) => ({
    value,
    label: INTENT_LABELS[value],
  }))
  const communityOptions = COMMUNITY_IDS.map((value) => ({
    value,
    label: COMMUNITY_LABELS[value],
  }))

  return (
    <form
      noValidate
      onSubmit={handleSubmit}
      aria-label="Edit demo profile"
      className={FORM_CARD_CLASSES}
    >
      <div className="flex flex-col gap-4 border-b border-line pb-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-3.5">
          <Avatar
            name={values.display_name || profile.display_name}
            community={values.communities[0]}
            size="lg"
          />
          <div className="min-w-0">
            <p className="text-[0.68rem] font-semibold tracking-[0.2em] text-accent uppercase">
              Demo identity
            </p>
            <h2 className="mt-1 truncate font-display text-2xl leading-tight font-bold text-strong">
              {values.display_name.trim() || profile.display_name}
            </h2>
            <p className="mt-1 text-xs text-muted">
              {relativeActivity(profile.last_active_at)}
            </p>
          </div>
        </div>

        <span
          aria-live="polite"
          className={`inline-flex w-fit shrink-0 items-center gap-1.5 rounded-none border px-2.5 py-1 text-[0.68rem] font-semibold tracking-[0.1em] uppercase ${statusClasses}`}
        >
          <span
            aria-hidden="true"
            className={`h-1.5 w-1.5 rounded-none ${
              isSaving || isDirty ? 'bg-[#7e432c]' : 'bg-accent'
            }`}
          />
          {statusLabel}
        </span>
      </div>

      {saveError && (
        <AlertBanner
          id="profile-save-error"
          className="mt-6 scroll-mt-36 lg:scroll-mt-28"
          onDismiss={() => setSaveError(null)}
        >
          {saveError}
        </AlertBanner>
      )}
      {savedNotice && (
        <AlertBanner
          id="profile-saved-notice"
          tone="success"
          className="mt-6 scroll-mt-36 lg:scroll-mt-28"
          onDismiss={() => setSavedNotice(null)}
        >
          {savedNotice}
        </AlertBanner>
      )}

      <div className="mt-7 space-y-9">
        <fieldset
          disabled={isSaving}
          className="min-w-0 space-y-5 border-0 p-0"
        >
          <legend className="sr-only">Basics</legend>
          <div>
            <h3 className="flex items-center gap-2 font-display text-lg font-semibold text-strong">
              <UserRound
                className="h-[18px] w-[18px] text-accent"
                aria-hidden="true"
              />
              Basics
            </h3>
            <p className="mt-1 text-sm leading-6 text-body">
              Your name and the context people see when they meet you.
            </p>
          </div>

          <div>
            <div className="flex items-baseline justify-between gap-3">
              <label
                htmlFor="profile-display-name"
                className={FIELD_LABEL_CLASSES}
              >
                Display name
              </label>
              <span
                className={counterClasses(
                  displayNameLength,
                  PROFILE_LIMITS.display_name,
                )}
              >
                {displayNameLength} / {PROFILE_LIMITS.display_name}
              </span>
            </div>
            <input
              id="profile-display-name"
              name="display_name"
              type="text"
              value={values.display_name}
              onChange={(event) =>
                updateField('display_name', event.target.value)
              }
              autoComplete="name"
              aria-invalid={Boolean(errors.display_name)}
              aria-describedby={
                errors.display_name ? 'profile-display-name-error' : undefined
              }
              className={textInputClasses(Boolean(errors.display_name), 'mt-2')}
            />
            <FieldError
              id="profile-display-name-error"
              message={errors.display_name}
            />
          </div>

          <div>
            <div className="flex items-baseline justify-between gap-3">
              <label htmlFor="profile-bio" className={FIELD_LABEL_CLASSES}>
                Bio
              </label>
              <span className={counterClasses(bioLength, PROFILE_LIMITS.bio)}>
                {bioLength} / {PROFILE_LIMITS.bio}
              </span>
            </div>
            <p id="profile-bio-hint" className={FIELD_HINT_CLASSES}>
              A short introduction to what you do and what you care about.
            </p>
            <textarea
              id="profile-bio"
              name="bio"
              rows={4}
              value={values.bio}
              onChange={(event) => updateField('bio', event.target.value)}
              aria-invalid={Boolean(errors.bio)}
              aria-describedby={
                errors.bio
                  ? 'profile-bio-hint profile-bio-error'
                  : 'profile-bio-hint'
              }
              className={textAreaClasses(Boolean(errors.bio), 'mt-2')}
            />
            <FieldError id="profile-bio-error" message={errors.bio} />
          </div>

          <div>
            <div className="flex items-baseline justify-between gap-3">
              <label htmlFor="profile-goals" className={FIELD_LABEL_CLASSES}>
                What I&apos;m working toward
              </label>
              <span
                className={counterClasses(goalsLength, PROFILE_LIMITS.goals)}
              >
                {goalsLength} / {PROFILE_LIMITS.goals}
              </span>
            </div>
            <p id="profile-goals-hint" className={FIELD_HINT_CLASSES}>
              The outcomes you want to make happen right now.
            </p>
            <textarea
              id="profile-goals"
              name="goals"
              rows={4}
              value={values.goals}
              onChange={(event) => updateField('goals', event.target.value)}
              aria-invalid={Boolean(errors.goals)}
              aria-describedby={
                errors.goals
                  ? 'profile-goals-hint profile-goals-error'
                  : 'profile-goals-hint'
              }
              className={textAreaClasses(Boolean(errors.goals), 'mt-2')}
            />
            <FieldError id="profile-goals-error" message={errors.goals} />
          </div>

          <label className="flex cursor-pointer items-start gap-3 rounded-none border border-line bg-canvas/40 p-4 transition-colors hover:border-line-strong hover:bg-panel/70">
            <input
              type="checkbox"
              name="discoverable"
              checked={values.discoverable}
              onChange={(event) =>
                updateField('discoverable', event.target.checked)
              }
              className="peer sr-only"
            />
            <span
              aria-hidden="true"
              className={`mt-0.5 flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-none border transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-accent peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-canvas ${
                values.discoverable
                  ? 'border-brand bg-brand text-accent-fg'
                  : 'border-line-strong bg-panel/60 text-transparent'
              }`}
            >
              <Check className="h-3 w-3" strokeWidth={3} />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-strong">
                Discoverable
              </span>
              <span className="mt-0.5 block text-xs leading-5 text-muted">
                Store this profile as open to discovery and matching when those
                features arrive. Turning it off keeps your profile editable but
                marks you as not looking to be discovered.
              </span>
            </span>
          </label>
        </fieldset>

        <fieldset
          disabled={isSaving}
          className="min-w-0 space-y-5 border-t border-line pt-7"
        >
          <legend className="sr-only">Skills and interests</legend>
          <div>
            <h3 className="font-display text-lg font-semibold text-strong">
              Skills &amp; interests
            </h3>
            <p className="mt-1 text-sm leading-6 text-body">
              Be specific. These tags help explain what you bring and what you
              want to learn.
            </p>
          </div>

          <TagListInput
            key={`offered-skills-${resetVersion}`}
            id="profile-offered-skills"
            label="Skills you can offer"
            hint="What you can help someone else with."
            placeholder="e.g. React, user research"
            items={values.offered_skills}
            onChange={(items) => updateField('offered_skills', items)}
            tone="offer"
            error={errors.offered_skills}
            disabled={isSaving}
          />
          <TagListInput
            key={`seeking-skills-${resetVersion}`}
            id="profile-seeking-skills"
            label="Skills you want to learn or find"
            hint="What you hope someone else can bring."
            placeholder="e.g. product strategy, game design"
            items={values.seeking_skills}
            onChange={(items) => updateField('seeking_skills', items)}
            tone="need"
            error={errors.seeking_skills}
            disabled={isSaving}
          />
          <TagListInput
            key={`interests-${resetVersion}`}
            id="profile-interests"
            label="Interests"
            hint="Topics, causes, or crafts you enjoy."
            placeholder="e.g. civic tech, indie games"
            items={values.interests}
            onChange={(items) => updateField('interests', items)}
            error={errors.interests}
            disabled={isSaving}
          />
        </fieldset>

        <fieldset
          disabled={isSaving}
          className="min-w-0 space-y-5 border-t border-line pt-7"
        >
          <legend className="sr-only">Collaboration preferences</legend>
          <div>
            <h3 className="font-display text-lg font-semibold text-strong">
              Collaboration preferences
            </h3>
            <p className="mt-1 text-sm leading-6 text-body">
              Choose the ways you want to work with others and the communities
              you feel at home in.
            </p>
          </div>

          <CheckboxPills
            legend="Open to"
            hint="Select every collaboration style that fits."
            name="intents"
            options={intentOptions}
            selected={values.intents}
            onChange={(next) => updateField('intents', next)}
            error={errors.intents}
            disabled={isSaving}
          />
          <CheckboxPills
            legend="Communities"
            hint="Choose any that apply."
            name="communities"
            options={communityOptions}
            selected={values.communities}
            onChange={(next) => updateField('communities', next)}
            error={errors.communities}
            disabled={isSaving}
          />
        </fieldset>
      </div>

      <div className="mt-8 flex flex-col gap-4 border-t border-line pt-6 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs leading-5 text-muted">
          Changes save to the local SQLite database and update this demo
          session&apos;s profile.
        </p>
        <div className="flex flex-col-reverse gap-3 sm:flex-row">
          <Button
            variant="secondary"
            onClick={handleReset}
            disabled={isSaving || !isDirty}
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            Reset changes
          </Button>
          <Button type="submit" disabled={isSaving || !isDirty}>
            {isSaving ? (
              <LoaderCircle
                className="h-4 w-4 animate-spin"
                aria-hidden="true"
              />
            ) : (
              <Save className="h-4 w-4" aria-hidden="true" />
            )}
            {isSaving ? 'Saving…' : 'Save changes'}
          </Button>
        </div>
      </div>
    </form>
  )
}
