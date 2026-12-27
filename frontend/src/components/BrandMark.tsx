interface BrandMarkProps {
  className?: string
  tone?: 'dark' | 'light'
}

export function BrandMark({ className = '', tone = 'dark' }: BrandMarkProps) {
  const isLight = tone === 'light'

  return (
    <a
      href="#/"
      aria-label="VibeSort home"
      className={`group inline-flex min-h-11 items-center gap-2.5 ${
        isLight ? 'text-[#f3eee6]' : 'text-strong'
      } ${className}`}
    >
      <span
        aria-hidden="true"
        className={`flex h-8 w-8 shrink-0 items-center justify-center border font-display text-[1.45rem] leading-none transition-colors duration-300 ${
          isLight
            ? 'border-[#f3eee6]/45 text-[#f3eee6] group-hover:border-[#f3eee6]'
            : 'border-strong/35 text-strong group-hover:border-strong'
        }`}
      >
        V
      </span>
      <span className="font-display text-[1.65rem] leading-none font-medium tracking-[-0.02em]">
        Vibe
        <span
          className={isLight ? 'italic text-[#d9a887]' : 'italic text-accent'}
        >
          Sort
        </span>
      </span>
    </a>
  )
}
