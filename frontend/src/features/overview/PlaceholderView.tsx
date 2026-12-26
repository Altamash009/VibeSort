import type { LucideIcon } from 'lucide-react'
import { ArrowLeft, CircleDot } from 'lucide-react'
import { buttonClasses } from '../../lib/buttonStyles'

interface PlaceholderViewProps {
  eyebrow: string
  title: string
  description: string
  icon: LucideIcon
  planned: string[]
  authenticated: boolean
}

export function PlaceholderView({
  eyebrow,
  title,
  description,
  icon: Icon,
  planned,
  authenticated,
}: PlaceholderViewProps) {
  return (
    <section className="rise-in mx-auto max-w-3xl py-4 sm:py-8">
      <div className="rounded-panel border border-line bg-card/70 p-6 shadow-card backdrop-blur-xl sm:p-10">
        <div className="flex flex-wrap items-center gap-3">
          <span className="flex h-12 w-12 items-center justify-center rounded-card border border-white/10 bg-white/[0.05] text-brand-soft">
            <Icon className="h-6 w-6" aria-hidden="true" />
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-[0.68rem] font-semibold tracking-[0.14em] text-muted uppercase">
            <CircleDot className="h-3.5 w-3.5" aria-hidden="true" />
            Planned module
          </span>
        </div>

        <p className="mt-8 text-[0.68rem] font-semibold tracking-[0.2em] text-brand-soft uppercase">
          {eyebrow}
        </p>
        <h1 className="mt-3 font-display text-3xl leading-tight font-bold text-strong sm:text-4xl">
          {title}
        </h1>
        <p className="mt-4 text-base leading-7 text-body">{description}</p>

        {!authenticated && (
          <div
            role="note"
            className="mt-6 flex flex-col gap-3 rounded-card border border-accent/25 bg-accent/[0.06] px-4 py-3 text-sm leading-6 text-[#B9F3FC] sm:flex-row sm:items-center sm:justify-between"
          >
            <span>
              Choose a demo profile first so the workspace knows who you are
              exploring as.
            </span>
            <a
              href="#/"
              className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-full border border-accent/30 px-4 font-semibold text-strong transition-colors hover:bg-white/[0.06]"
            >
              Go to demo selection
            </a>
          </div>
        )}

        <div className="mt-8 rounded-card border border-line bg-panel/60 p-5 sm:p-6">
          <h2 className="font-display text-base font-semibold text-strong">
            What this module will do
          </h2>
          <ul className="mt-4 space-y-3">
            {planned.map((item) => (
              <li
                key={item}
                className="flex items-start gap-3 text-sm leading-6 text-body"
              >
                <span
                  aria-hidden="true"
                  className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-accent"
                />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="mt-8 flex flex-wrap items-center gap-3">
          <a href="#/" className={buttonClasses('secondary')}>
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to overview
          </a>
        </div>

        <p className="mt-6 text-xs leading-5 text-muted">
          This is an intentional placeholder. No connection requests or
          messages are being faked.
        </p>
      </div>
    </section>
  )
}
