import type { ReactNode } from 'react'
import WovenSelvedge from './WovenSelvedge'
import Reveal from './Reveal'

/** Shared action styles for the public site. */
export const btnPrimary =
  'inline-flex min-h-[44px] items-center rounded-lg bg-indigo px-6 font-grotesk text-sm font-semibold text-cloth transition-colors hover:bg-indigo-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo/40'

export const btnGhost =
  'inline-flex min-h-[44px] items-center rounded-lg border border-indigo/30 bg-transparent px-6 font-grotesk text-sm font-semibold text-indigo transition-colors hover:bg-indigo-wash focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo/40'

/** Centered content column, ~1180px, consistent gutters. */
export function Container({
  children,
  className = '',
}: {
  children: ReactNode
  className?: string
}) {
  return (
    <div className={`mx-auto w-full max-w-[1180px] px-6 ${className}`.trim()}>
      {children}
    </div>
  )
}

/** The standard top-of-page masthead: mono eyebrow, Fraunces title, lead. */
export function PageHeader({
  eyebrow,
  title,
  lead,
}: {
  eyebrow: string
  title: string
  lead: string
}) {
  return (
    <section>
      <Container className="pb-10 pt-16 md:pt-20">
        <Reveal>
          <p className="font-mono text-[11px] uppercase tracking-[0.3em] text-thread">
            {eyebrow}
          </p>
          <h1 className="mt-5 max-w-3xl font-fraunces text-4xl leading-tight tracking-tight text-ink md:text-5xl">
            {title}
          </h1>
          <p className="mt-6 max-w-2xl font-grotesk text-lg leading-relaxed text-ink-soft">
            {lead}
          </p>
        </Reveal>
      </Container>
      <WovenSelvedge height={10} />
    </section>
  )
}

/**
 * Shared frame for the three legal documents (terms/privacy/refund): a titled
 * masthead with a "Last updated" stamp and a readable prose column.
 */
export function LegalLayout({
  title,
  updated,
  children,
}: {
  title: string
  updated: string
  children: ReactNode
}) {
  return (
    <>
      <section>
        <Container className="pb-8 pt-16 md:pt-20">
          <h1 className="font-fraunces text-4xl tracking-tight text-ink md:text-5xl">
            {title}
          </h1>
          <p className="mt-4 font-mono text-[11px] uppercase tracking-[0.24em] text-thread">
            {updated}
          </p>
        </Container>
        <WovenSelvedge height={10} />
      </section>
      <Container className="py-14">
        <div className="max-w-3xl space-y-10">{children}</div>
      </Container>
    </>
  )
}

/** One numbered clause within a legal document. */
export function LegalSection({
  n,
  heading,
  children,
}: {
  n: number
  heading: string
  children: ReactNode
}) {
  return (
    <section className="space-y-3">
      <h2 className="font-fraunces text-xl text-ink">
        <span className="mr-3 font-mono text-sm text-indigo">
          {String(n).padStart(2, '0')}
        </span>
        {heading}
      </h2>
      <div className="space-y-3 font-grotesk text-[15px] leading-relaxed text-ink-soft">
        {children}
      </div>
    </section>
  )
}
