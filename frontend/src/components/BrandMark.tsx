import { useId } from 'react'

interface BrandMarkProps {
  className?: string
}

export function BrandMark({ className = '' }: BrandMarkProps) {
  const gradientId = useId().replace(/:/g, '')

  return (
    <a
      href="#/"
      aria-label="VibeSort home"
      className={`group inline-flex min-h-11 items-center gap-2 rounded-xl ${className}`}
    >
      <svg
        viewBox="0 0 36 36"
        className="h-8 w-8 shrink-0 transition-transform duration-200 group-hover:scale-105 sm:h-9 sm:w-9"
        aria-hidden="true"
      >
        <defs>
          <linearGradient
            id={gradientId}
            x1="6"
            y1="4"
            x2="30"
            y2="32"
            gradientUnits="userSpaceOnUse"
          >
            <stop stopColor="#5B6CFF" />
            <stop offset="1" stopColor="#22D3EE" />
          </linearGradient>
        </defs>
        <rect
          x="2"
          y="2"
          width="32"
          height="32"
          rx="10"
          fill={`url(#${gradientId})`}
        />
        <path
          d="M18 6.5c.8 6.1 4.3 9.6 10.4 10.4-6.1.8-9.6 4.3-10.4 10.4-.8-6.1-4.3-9.6-10.4-10.4 6.1-.8 9.6-4.3 10.4-10.4Z"
          fill="#FFFFFF"
        />
        <circle cx="26.4" cy="9.6" r="2.1" fill="#FFFFFF" fillOpacity="0.92" />
      </svg>
      <span className="font-display text-xl font-bold tracking-[-0.035em] text-strong sm:text-2xl">
        Vibe<span className="text-brand-soft">Sort</span>
      </span>
    </a>
  )
}
