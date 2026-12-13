import type { ReactNode } from 'react'
import BrixonLogo from './BrixonLogo'

export default function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-paper px-6 pb-16 pt-[calc(4rem+env(safe-area-inset-top,0px))] sm:pb-24 sm:pt-[calc(6rem+env(safe-area-inset-top,0px))]">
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
