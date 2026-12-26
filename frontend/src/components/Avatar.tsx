import { getInitials } from '../lib/profile'

type AvatarSize = 'sm' | 'md' | 'lg' | 'xl'

interface AvatarProps {
  name: string
  community?: string
  size?: AvatarSize
  className?: string
}

const SIZE_CLASSES: Record<AvatarSize, string> = {
  sm: 'h-9 w-9 text-xs',
  md: 'h-11 w-11 text-sm',
  lg: 'h-14 w-14 text-base',
  xl: 'h-[4.5rem] w-[4.5rem] text-xl',
}

const PALETTE_CLASSES: Record<string, string> = {
  coders: 'from-[#5B6CFF] to-[#22D3EE]',
  entrepreneurs: 'from-[#FF8A3D] to-[#FFD08A]',
  gamers: 'from-[#A855F7] to-[#F472B6]',
  content_creators: 'from-[#2DD4BF] to-[#A3E635]',
  default: 'from-[#5B6CFF] to-[#7F8CFF]',
}

export function Avatar({
  name,
  community,
  size = 'md',
  className = '',
}: AvatarProps) {
  const palette = (community && PALETTE_CLASSES[community]) || PALETTE_CLASSES.default

  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br ${palette} font-display font-bold tracking-[-0.03em] text-[#070B1A] ring-1 ring-white/20 ${SIZE_CLASSES[size]} ${className}`}
    >
      {getInitials(name)}
    </span>
  )
}
