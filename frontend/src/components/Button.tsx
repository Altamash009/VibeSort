import type { ButtonHTMLAttributes } from 'react'
import { buttonClasses } from '../lib/buttonStyles'
import type { ButtonSize, ButtonVariant } from '../lib/buttonStyles'

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: ButtonSize
}

export function Button({
  variant = 'primary',
  size = 'md',
  className = '',
  type = 'button',
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={buttonClasses(variant, size, className)}
      {...props}
    />
  )
}
