import type { ReactNode } from 'react'
import BrixonLogo from './BrixonLogo'

export default function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-paper px-6 py-12">
      <div className="w-full max-w-sm space-y-6">
        <div className="flex flex-col items-center gap-1.5">
          <BrixonLogo size="lg" />
          <span className="font-mono text-[11px] uppercase tracking-widest text-thread">
            Fine Thread Overseas
          </span>
        </div>
        <div className="rounded-xl border border-selvedge bg-cloth p-6">
          {children}
        </div>
      </div>
    </div>
  )
}
