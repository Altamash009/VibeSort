import { CircleAlert } from 'lucide-react'
import { FIELD_ERROR_CLASSES } from '../lib/formStyles'

interface FieldErrorProps {
  id: string
  message?: string
}

export function FieldError({ id, message }: FieldErrorProps) {
  if (!message) {
    return null
  }

  return (
    <p id={id} className={FIELD_ERROR_CLASSES}>
      <CircleAlert
        className="mt-0.5 h-4 w-4 shrink-0"
        aria-hidden="true"
      />
      <span>{message}</span>
    </p>
  )
}
