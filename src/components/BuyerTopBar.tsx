import type { ReactNode } from 'react'

export default function BuyerTopBar({
  eyebrow,
  title,
  right,
}: {
  eyebrow: string
  title: string
  right?: ReactNode
}) {
  return (
    <header className="flex items-end justify-between border-b border-selvedge bg-paper px-5 py-4">
      <div className="space-y-1">
        <div className="font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
          {eyebrow}
        </div>
        <h1 className="font-fraunces text-2xl leading-none text-ink">{title}</h1>
      </div>
      {right ? <div className="flex-shrink-0">{right}</div> : null}
    </header>
  )
}
