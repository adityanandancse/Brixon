import type { ReactNode } from 'react'
import BrixonLogo from './BrixonLogo'

export default function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-paper px-6 py-16 sm:py-24">
      <div className="w-full max-w-sm">
        <div className="flex flex-col items-center gap-5">
          <BrixonLogo size="lg" />
          <span className="font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
            Fine Thread Overseas
          </span>
        </div>
        <div className="mt-12 border-t border-selvedge pt-12">
          {children}
        </div>
      </div>
    </div>
  )
}
