export const FIELD_LABEL_CLASSES =
  'block text-[0.7rem] font-semibold tracking-[0.12em] text-strong uppercase'
export const FIELD_HINT_CLASSES = 'mt-1.5 text-xs leading-5 text-muted'
export const FIELD_ERROR_CLASSES =
  'mt-2 flex items-start gap-1.5 text-sm leading-5 text-[#8c3b2e]'
export const FIELD_COUNTER_CLASSES = 'text-xs tabular-nums text-muted'
export const FORM_CARD_CLASSES =
  'rounded-none border border-line bg-card/60 p-5 sm:p-8'
export const FORM_SECTION_CLASSES =
  'border-t border-line pt-7 first:border-t-0 first:pt-0'

const INPUT_BASE_CLASSES =
  'w-full rounded-none border bg-card/50 text-base text-strong placeholder:text-muted/70 transition-colors duration-200 focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:opacity-60'

const INPUT_VALID_CLASSES =
  'border-line hover:border-line-strong focus:border-accent focus:ring-accent/15'

const INPUT_INVALID_CLASSES =
  'border-[#8c3b2e]/60 focus:border-[#8c3b2e] focus:ring-[#8c3b2e]/15'

function inputStateClasses(hasError: boolean): string {
  return hasError ? INPUT_INVALID_CLASSES : INPUT_VALID_CLASSES
}

export function textInputClasses(hasError = false, extraClasses = ''): string {
  return [
    INPUT_BASE_CLASSES,
    'min-h-12 px-4 py-2.5',
    inputStateClasses(hasError),
    extraClasses,
  ]
    .filter(Boolean)
    .join(' ')
}

export function textAreaClasses(hasError = false, extraClasses = ''): string {
  return [
    INPUT_BASE_CLASSES,
    'min-h-32 resize-y px-4 py-3 leading-7',
    inputStateClasses(hasError),
    extraClasses,
  ]
    .filter(Boolean)
    .join(' ')
}

export function selectClasses(hasError = false, extraClasses = ''): string {
  return [
    INPUT_BASE_CLASSES,
    'min-h-12 cursor-pointer appearance-none py-2.5 pr-10 pl-4',
    inputStateClasses(hasError),
    extraClasses,
  ]
    .filter(Boolean)
    .join(' ')
}
