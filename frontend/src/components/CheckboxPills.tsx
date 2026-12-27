import { useId } from 'react'
import { Check } from 'lucide-react'
import { FieldError } from './FieldError'
import { FIELD_HINT_CLASSES, FIELD_LABEL_CLASSES } from '../lib/formStyles'

interface CheckboxPillOption<T extends string> {
  value: T
  label: string
}

interface CheckboxPillsProps<T extends string> {
  legend: string
  hint?: string
  name?: string
  options: ReadonlyArray<CheckboxPillOption<T>>
  selected: readonly T[]
  onChange: (next: T[]) => void
  error?: string
  disabled?: boolean
  columns?: 2 | 3
}

export function CheckboxPills<T extends string>({
  legend,
  hint,
  name,
  options,
  selected,
  onChange,
  error,
  disabled = false,
  columns = 2,
}: CheckboxPillsProps<T>) {
  const id = useId()
  const hintId = `${id}-hint`
  const errorId = `${id}-error`
  const describedBy = error ? `${hintId} ${errorId}` : hintId
  const selectedSet = new Set(selected)

  const toggle = (value: T, checked: boolean) => {
    const nextSelected = new Set(selected)
    if (checked) {
      nextSelected.add(value)
    } else {
      nextSelected.delete(value)
    }
    onChange(
      options
        .filter((option) => nextSelected.has(option.value))
        .map((option) => option.value),
    )
  }

  return (
    <fieldset
      className="min-w-0"
      aria-describedby={hint ? describedBy : error ? errorId : undefined}
    >
      <legend className={FIELD_LABEL_CLASSES}>{legend}</legend>
      {hint && (
        <p id={hintId} className={FIELD_HINT_CLASSES}>
          {hint}
        </p>
      )}
      <div
        className={`mt-3 grid gap-2 ${
          columns === 3 ? 'sm:grid-cols-2 lg:grid-cols-3' : 'sm:grid-cols-2'
        }`}
      >
        {options.map((option) => {
          const checked = selectedSet.has(option.value)
          return (
            <label
              key={option.value}
              className={
                disabled ? 'relative block' : 'relative block cursor-pointer'
              }
            >
              <input
                type="checkbox"
                name={name}
                value={option.value}
                checked={checked}
                onChange={(event) => toggle(option.value, event.target.checked)}
                disabled={disabled}
                className="peer sr-only"
              />
              <span className="flex min-h-11 items-start gap-2.5 rounded-none border border-line bg-canvas/40 px-3.5 py-2.5 text-sm leading-5 text-body transition-colors hover:border-line-strong hover:bg-panel/70 peer-checked:border-brand/55 peer-checked:bg-brand/[0.12] peer-checked:text-strong peer-focus-visible:ring-2 peer-focus-visible:ring-accent peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-canvas peer-disabled:cursor-not-allowed peer-disabled:opacity-60">
                <span
                  aria-hidden="true"
                  className={`mt-0.5 flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-none border transition-colors ${
                    checked
                      ? 'border-brand bg-brand text-accent-fg'
                      : 'border-line-strong bg-panel/60 text-transparent'
                  }`}
                >
                  <Check className="h-3 w-3" strokeWidth={3} />
                </span>
                <span className="min-w-0">{option.label}</span>
              </span>
            </label>
          )
        })}
      </div>
      <FieldError id={errorId} message={error} />
    </fieldset>
  )
}
