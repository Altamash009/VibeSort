import { useState } from 'react'
import type { KeyboardEvent } from 'react'
import { Plus, X } from 'lucide-react'
import { Button } from './Button'
import { FieldError } from './FieldError'
import {
  FIELD_HINT_CLASSES,
  FIELD_LABEL_CLASSES,
  textInputClasses,
} from '../lib/formStyles'
import {
  cleanSingleLine,
  LIST_FIELD_MAX_ITEMS,
  LIST_ITEM_MAX_LENGTH,
} from '../lib/validation'

type TagTone = 'offer' | 'need' | 'neutral'

interface TagListInputProps {
  id: string
  label: string
  hint?: string
  items: string[]
  onChange: (items: string[]) => void
  tone?: TagTone
  placeholder?: string
  error?: string
  disabled?: boolean
}

const CHIP_CLASSES: Record<TagTone, string> = {
  offer: 'border-[#5B6CFF]/35 bg-[#5B6CFF]/[0.14] text-[#E0E4FF]',
  need: 'border-[#FF8A3D]/30 bg-[#FF8A3D]/10 text-[#FFD7BD]',
  neutral: 'border-white/10 bg-white/[0.05] text-body',
}

export function TagListInput({
  id,
  label,
  hint,
  items,
  onChange,
  tone = 'neutral',
  placeholder,
  error,
  disabled = false,
}: TagListInputProps) {
  const [draft, setDraft] = useState('')
  const [localError, setLocalError] = useState<string | null>(null)

  const atLimit = items.length >= LIST_FIELD_MAX_ITEMS
  const inputDisabled = disabled || atLimit
  const shownError = error ?? localError
  const hintId = `${id}-hint`
  const errorId = `${id}-error`
  const describedBy = shownError ? `${hintId} ${errorId}` : hintId
  const hintText =
    hint ?? 'Add items one at a time or paste a comma-separated list.'

  const commitDraft = () => {
    if (disabled) {
      return
    }

    const parts = draft
      .split(',')
      .map(cleanSingleLine)
      .filter((part) => part.length > 0)

    if (parts.length === 0) {
      setDraft('')
      setLocalError(null)
      return
    }

    if (parts.some((part) => part.length > LIST_ITEM_MAX_LENGTH)) {
      setLocalError(
        `Each item must be ${LIST_ITEM_MAX_LENGTH} characters or fewer.`,
      )
      return
    }

    const seen = new Set(items.map((item) => item.toLowerCase()))
    const additions: string[] = []
    for (const part of parts) {
      const key = part.toLowerCase()
      if (!seen.has(key)) {
        seen.add(key)
        additions.push(part)
      }
    }

    if (additions.length > LIST_FIELD_MAX_ITEMS - items.length) {
      setLocalError(`You can add up to ${LIST_FIELD_MAX_ITEMS} items.`)
      return
    }

    if (additions.length > 0) {
      onChange([...items, ...additions])
    }
    setDraft('')
    setLocalError(null)
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) {
      return
    }
    if (event.key === 'Enter' || event.key === ',') {
      event.preventDefault()
      commitDraft()
    }
  }

  const removeItem = (index: number) => {
    onChange(items.filter((_, itemIndex) => itemIndex !== index))
    setLocalError(null)
  }

  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className={FIELD_LABEL_CLASSES}>
          {label}
        </label>
        <span className="text-xs tabular-nums text-muted">
          {items.length} / {LIST_FIELD_MAX_ITEMS}
        </span>
      </div>
      <p id={hintId} className={FIELD_HINT_CLASSES}>
        {hintText}
      </p>

      {items.length > 0 && (
        <ul
          aria-label={`${label} added`}
          className="mt-3 flex flex-wrap gap-2"
        >
          {items.map((item, index) => (
            <li key={item} className="min-w-0 max-w-full">
              <span
                className={`inline-flex max-w-full items-center gap-0.5 rounded-chip border py-0.5 pr-0.5 pl-2.5 text-xs font-medium leading-5 ${CHIP_CLASSES[tone]}`}
              >
                <span className="min-w-0 break-words">{item}</span>
                <button
                  type="button"
                  onClick={() => removeItem(index)}
                  disabled={disabled}
                  aria-label={`Remove ${item} from ${label}`}
                  className="relative inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-current opacity-75 transition-colors after:absolute after:-inset-1.5 after:content-[''] hover:bg-white/10 hover:opacity-100 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <input
          id={id}
          type="text"
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value)
            setLocalError(null)
          }}
          onKeyDown={handleKeyDown}
          onBlur={commitDraft}
          placeholder={
            atLimit
              ? `${LIST_FIELD_MAX_ITEMS}-item limit reached`
              : (placeholder ?? `Add ${label.toLowerCase()}`)
          }
          disabled={inputDisabled}
          autoComplete="off"
          aria-invalid={Boolean(shownError)}
          aria-describedby={describedBy || undefined}
          className={textInputClasses(Boolean(shownError), 'sm:flex-1')}
        />
        <Button
          variant="secondary"
          onClick={commitDraft}
          disabled={inputDisabled || !draft.trim()}
          className="w-full sm:w-auto sm:shrink-0"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add
        </Button>
      </div>

      <FieldError id={errorId} message={shownError ?? undefined} />
    </div>
  )
}
