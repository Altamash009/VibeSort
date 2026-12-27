import { getInitials } from '../lib/profile'

type AvatarSize = 'sm' | 'md' | 'lg' | 'xl'

interface AvatarProps {
  name: string
  community?: string
  size?: AvatarSize
  className?: string
}

const SIZE_CLASSES: Record<AvatarSize, string> = {
  sm: 'h-9 w-9 text-sm',
  md: 'h-11 w-11 text-base',
  lg: 'h-14 w-14 text-xl',
  xl: 'h-[4.5rem] w-[4.5rem] text-2xl',
}

const PALETTE_CLASSES: Record<string, string> = {
  coders: 'bg-[#7a5c4c] text-[#f8f1e8]',
  entrepreneurs: 'bg-[#9a5b3f] text-[#f8f1e8]',
  gamers: 'bg-[#463a33] text-[#f3eee6]',
  content_creators: 'bg-[#c9ae92] text-[#2b231f]',
  default: 'bg-[#9a5b3f] text-[#f8f1e8]',
}

export function Avatar({
  name,
  community,
  size = 'md',
  className = '',
}: AvatarProps) {
  const palette =
    (community && PALETTE_CLASSES[community]) || PALETTE_CLASSES.default

  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-none font-display font-medium tracking-[0.01em] ${palette} ${SIZE_CLASSES[size]} ${className}`}
    >
      {getInitials(name)}
    </span>
  )
}
