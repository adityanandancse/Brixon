import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { X } from 'lucide-react'
import RequireBuyer from '../lib/require-buyer'

export const Route = createFileRoute('/scan')({ component: ScanScreen })

/**
 * Visual placeholder for the tag scanner. Real camera access arrives in
 * Phase 12 — for now this frames the viewfinder and offers the manual
 * fallback of typing an article number back on the catalogue.
 */
function ScanScreen() {
  const navigate = useNavigate()
  const back = () => void navigate({ to: '/', search: {} })

  return (
    <RequireBuyer>
      <div className="relative flex min-h-screen flex-col items-center justify-center bg-ink px-6 text-paper">
        <button
          type="button"
          onClick={back}
          aria-label="Close scanner"
          className="absolute right-5 top-5 inline-flex h-10 w-10 items-center justify-center rounded-lg text-paper/70 transition hover:bg-white/10 hover:text-paper"
        >
          <X size={20} />
        </button>

        {/* Viewfinder frame — four corner brackets */}
        <div className="relative h-64 w-64">
          <Corner className="left-0 top-0 border-l-2 border-t-2" />
          <Corner className="right-0 top-0 border-r-2 border-t-2" />
          <Corner className="bottom-0 left-0 border-b-2 border-l-2" />
          <Corner className="bottom-0 right-0 border-b-2 border-r-2" />
        </div>

        <p className="mt-8 max-w-xs text-center font-grotesk text-sm text-paper/80">
          Point at the article tag QR
        </p>

        <button
          type="button"
          onClick={back}
          className="mt-10 rounded-lg border border-white/25 px-5 py-3 font-mono text-xs uppercase tracking-widest text-paper transition hover:bg-white/10"
        >
          Enter article number instead
        </button>
      </div>
    </RequireBuyer>
  )
}

function Corner({ className }: { className: string }) {
  return (
    <span
      className={`absolute h-8 w-8 rounded-sm border-indigo-wash/80 ${className}`}
    />
  )
}
