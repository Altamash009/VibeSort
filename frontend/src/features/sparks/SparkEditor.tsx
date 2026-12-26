import { useState } from 'react'
import type { FormEvent } from 'react'
import { ChevronDown, LoaderCircle, Save } from 'lucide-react'
import { formatApiError } from '../../api'
import { AlertBanner } from '../../components/AlertBanner'
import { Button } from '../../components/Button'
import { FieldError } from '../../components/FieldError'
import { TagListInput } from '../../components/TagListInput'
import {
  FIELD_COUNTER_CLASSES,
  FIELD_HINT_CLASSES,
  FIELD_LABEL_CLASSES,
  FORM_CARD_CLASSES,
  selectClasses,
  textAreaClasses,
  textInputClasses,
} from '../../lib/formStyles'
import {
  COMMUNITY_IDS,
  COMMUNITY_LABELS,
  INTENT_IDS,
  INTENT_LABELS,
} from '../../lib/profile'
import {
  cleanMultiline,
  cleanSingleLine,
  formatSparkPublishRequirements,
  getSparkPublishMissing,
  isCommunityId,
  isIntentId,
  sparkToFormValues,
  SPARK_LIMITS,
  validateSparkForm,
} from '../../lib/validation'
import type {
  SparkFormErrors,
  SparkFormValues,
} from '../../lib/validation'
import type { DemoProfile, Spark, SparkCreateInput } from '../../types'
import { SparkStatusBadge } from './SparkStatusBadge'

type SparkEditorProps = {
  profile: DemoProfile
  onSubmit: (payload: SparkCreateInput) => Promise<void>
  onCancel: () => void
} & (
  | { mode: 'create'; initialSpark?: undefined }
  | { mode: 'edit'; initialSpark: Spark }
)

const FIELD_IDS: Record<keyof SparkFormValues, string> = {
  title: 'spark-title',
  description: 'spark-description',
  needed_skills: 'spark-needed-skills',
  offered_skills: 'spark-offered-skills',
  topics: 'spark-topics',
  intent: 'spark-intent',
  community: 'spark-community',
}

function focusFirstError(errors: SparkFormErrors) {
  const field = Object.keys(errors).find(
    (key) => key in FIELD_IDS,
  ) as keyof SparkFormValues | undefined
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
    length > maximum ? 'text-[#FFC59E]' : ''
  }`.trim()
}

export function SparkEditor(props: SparkEditorProps) {
  const { profile, onSubmit, onCancel } = props
  const mode = props.mode
  const editingSpark = props.mode === 'edit' ? props.initialSpark : null
  const isEditingPublished = editingSpark?.status === 'published'

  const [values, setValues] = useState<SparkFormValues>(() => {
    if (editingSpark) {
      return sparkToFormValues(editingSpark)
    }
    return {
      title: '',
      description: '',
      needed_skills: [],
      offered_skills: [],
      topics: [],
      intent: profile.intents[0] ?? '',
      community: profile.communities[0] ?? '',
    }
  })
  const [errors, setErrors] = useState<SparkFormErrors>({})
  const [serverError, setServerError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const titleLength = cleanSingleLine(values.title).length
  const descriptionLength = cleanMultiline(values.description).length
  const publishMissing = getSparkPublishMissing(values)

  let readinessText: string
  if (publishMissing.length > 0) {
    const requirements = formatSparkPublishRequirements(publishMissing)
    readinessText = isEditingPublished
      ? `Published Sparks must stay publish-ready. Before saving, add ${requirements}.`
      : `To publish this Spark later, add ${requirements}. You can still save it as a draft now.`
  } else {
    readinessText = isEditingPublished
      ? 'This Spark meets all publishing requirements.'
      : 'Publish-ready: save it, then publish it from My Sparks.'
  }

  function updateField<K extends keyof SparkFormValues>(
    field: K,
    value: SparkFormValues[K],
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
    setServerError(null)
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (isSubmitting) {
      return
    }

    const validation = validateSparkForm(values, {
      requirePublishReady: isEditingPublished,
    })
    if (!validation.payload) {
      setErrors(validation.errors)
      setServerError(null)
      focusFirstError(validation.errors)
      return
    }

    setIsSubmitting(true)
    setServerError(null)

    try {
      await onSubmit(validation.payload)
    } catch (error) {
      setServerError(
        formatApiError(
          error,
          mode === 'create'
            ? 'Could not save this draft. Please try again.'
            : 'Could not update this Spark. Please try again.',
        ),
      )
      window.requestAnimationFrame(() => {
        document
          .getElementById('spark-save-error')
          ?.scrollIntoView({ block: 'center' })
      })
    } finally {
      setIsSubmitting(false)
    }
  }

  const heading = mode === 'create' ? 'Draft a Spark' : 'Edit Spark'
  const description =
    mode === 'create'
      ? 'Describe a concrete goal, the skills you need, and what you can offer in return. New Sparks start as private drafts.'
      : editingSpark?.status === 'published'
        ? 'Changes to a published Spark are visible immediately. Keep the ask clear and publish-ready.'
        : 'Update your draft. It stays private until you choose to publish it from My Sparks.'
  const submitLabel = mode === 'create' ? 'Save draft' : isEditingPublished ? 'Save changes' : 'Save draft'

  return (
    <form
      id="spark-editor"
      noValidate
      onSubmit={handleSubmit}
      aria-labelledby="spark-editor-heading"
      className={`${FORM_CARD_CLASSES} scroll-mt-36 lg:scroll-mt-28`}
    >
      <div className="flex flex-col gap-4 border-b border-line pb-5 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="text-[0.68rem] font-semibold tracking-[0.2em] text-brand-soft uppercase">
            {mode === 'create' ? 'New Spark' : 'Edit Spark'}
          </p>
          <h2
            id="spark-editor-heading"
            className="mt-1.5 font-display text-2xl leading-tight font-bold text-strong"
          >
            {heading}
          </h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-body">
            {description}
          </p>
        </div>
        <div className="self-start sm:self-auto">
          <SparkStatusBadge status={editingSpark?.status ?? 'draft'} />
        </div>
      </div>

      {serverError && (
        <AlertBanner
          id="spark-save-error"
          className="mt-5 scroll-mt-36 lg:scroll-mt-28"
          onDismiss={() => setServerError(null)}
        >
          {serverError}
        </AlertBanner>
      )}

      <fieldset disabled={isSubmitting} className="mt-6 min-w-0 space-y-5 border-0 p-0">
        <legend className="sr-only">Spark details</legend>

        <div>
          <div className="flex items-baseline justify-between gap-3">
            <label htmlFor="spark-title" className={FIELD_LABEL_CLASSES}>
              Title
            </label>
            <span
              className={counterClasses(titleLength, SPARK_LIMITS.title)}
            >
              {titleLength} / {SPARK_LIMITS.title}
            </span>
          </div>
          <p id="spark-title-hint" className={FIELD_HINT_CLASSES}>
            One clear sentence that says what you want to make happen.
          </p>
          <input
            id="spark-title"
            name="title"
            type="text"
            value={values.title}
            onChange={(event) => updateField('title', event.target.value)}
            placeholder="e.g. Find a React teammate for a civic-tech hackathon"
            autoFocus
            autoComplete="off"
            aria-invalid={Boolean(errors.title)}
            aria-describedby={
              errors.title
                ? 'spark-title-hint spark-title-error'
                : 'spark-title-hint'
            }
            className={textInputClasses(Boolean(errors.title), 'mt-2')}
          />
          <FieldError id="spark-title-error" message={errors.title} />
        </div>

        <div>
          <div className="flex items-baseline justify-between gap-3">
            <label htmlFor="spark-description" className={FIELD_LABEL_CLASSES}>
              Description
            </label>
            <span
              className={counterClasses(
                descriptionLength,
                SPARK_LIMITS.description,
              )}
            >
              {descriptionLength} / {SPARK_LIMITS.description}
            </span>
          </div>
          <p id="spark-description-hint" className={FIELD_HINT_CLASSES}>
            What are you trying to build, learn, or start? Include enough
            context for the right person to know if they can help.
          </p>
          <textarea
            id="spark-description"
            name="description"
            rows={6}
            value={values.description}
            onChange={(event) =>
              updateField('description', event.target.value)
            }
            placeholder="Describe the goal, the context, and what a good collaboration could look like."
            aria-invalid={Boolean(errors.description)}
            aria-describedby={
              errors.description
                ? 'spark-description-hint spark-description-error'
                : 'spark-description-hint'
            }
            className={textAreaClasses(Boolean(errors.description), 'mt-2')}
          />
          <FieldError
            id="spark-description-error"
            message={errors.description}
          />
        </div>

        <AlertBanner tone="info">{readinessText}</AlertBanner>

        <TagListInput
          id="spark-needed-skills"
          label="Needed skills"
          hint="What you need someone else to bring."
          placeholder="e.g. backend development, product design"
          items={values.needed_skills}
          onChange={(items) => updateField('needed_skills', items)}
          tone="need"
          error={errors.needed_skills}
          disabled={isSubmitting}
        />
        <TagListInput
          id="spark-offered-skills"
          label="Offered skills"
          hint="What you bring to the collaboration."
          placeholder="e.g. React, community building"
          items={values.offered_skills}
          onChange={(items) => updateField('offered_skills', items)}
          tone="offer"
          error={errors.offered_skills}
          disabled={isSubmitting}
        />
        <TagListInput
          id="spark-topics"
          label="Topics"
          hint="Keywords that describe the project or subject. Optional."
          placeholder="e.g. civic tech, hackathon"
          items={values.topics}
          onChange={(items) => updateField('topics', items)}
          error={errors.topics}
          disabled={isSubmitting}
        />

        <div className="grid gap-5 sm:grid-cols-2">
          <div className="min-w-0">
            <label htmlFor="spark-intent" className={FIELD_LABEL_CLASSES}>
              Collaboration intent
            </label>
            <p id="spark-intent-hint" className={FIELD_HINT_CLASSES}>
              How you want to work together.
            </p>
            <div className="relative mt-2">
              <select
                id="spark-intent"
                name="intent"
                value={values.intent}
                onChange={(event) =>
                  updateField(
                    'intent',
                    isIntentId(event.target.value)
                      ? event.target.value
                      : '',
                  )
                }
                aria-invalid={Boolean(errors.intent)}
                aria-describedby={
                  errors.intent
                    ? 'spark-intent-hint spark-intent-error'
                    : 'spark-intent-hint'
                }
                className={selectClasses(Boolean(errors.intent))}
              >
                <option value="" disabled>
                  Select an intent
                </option>
                {INTENT_IDS.map((intent) => (
                  <option key={intent} value={intent}>
                    {INTENT_LABELS[intent]}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="pointer-events-none absolute top-1/2 right-4 h-4 w-4 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />
            </div>
            <FieldError id="spark-intent-error" message={errors.intent} />
          </div>

          <div className="min-w-0">
            <label htmlFor="spark-community" className={FIELD_LABEL_CLASSES}>
              Community
            </label>
            <p id="spark-community-hint" className={FIELD_HINT_CLASSES}>
              Where this Spark belongs.
            </p>
            <div className="relative mt-2">
              <select
                id="spark-community"
                name="community"
                value={values.community}
                onChange={(event) =>
                  updateField(
                    'community',
                    isCommunityId(event.target.value)
                      ? event.target.value
                      : '',
                  )
                }
                aria-invalid={Boolean(errors.community)}
                aria-describedby={
                  errors.community
                    ? 'spark-community-hint spark-community-error'
                    : 'spark-community-hint'
                }
                className={selectClasses(Boolean(errors.community))}
              >
                <option value="" disabled>
                  Select a community
                </option>
                {COMMUNITY_IDS.map((community) => (
                  <option key={community} value={community}>
                    {COMMUNITY_LABELS[community]}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="pointer-events-none absolute top-1/2 right-4 h-4 w-4 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />
            </div>
            <FieldError id="spark-community-error" message={errors.community} />
          </div>
        </div>
      </fieldset>

      <div className="mt-7 flex flex-col gap-4 border-t border-line pt-6 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs leading-5 text-muted">
          {isEditingPublished
            ? 'Saving updates the published Spark immediately.'
            : 'Drafts are visible only to you until you publish.'}
        </p>
        <div className="flex flex-col-reverse gap-3 sm:flex-row">
          <Button
            variant="secondary"
            onClick={onCancel}
            disabled={isSubmitting}
          >
            Cancel
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? (
              <LoaderCircle
                className="h-4 w-4 animate-spin"
                aria-hidden="true"
              />
            ) : (
              <Save className="h-4 w-4" aria-hidden="true" />
            )}
            {isSubmitting ? 'Saving…' : submitLabel}
          </Button>
        </div>
      </div>
    </form>
  )
}
