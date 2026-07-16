import type { ReactNode } from 'react'

export default function GhostButton({
  children,
  onClick,
  disabled = false,
  icon,
}: {
  children: ReactNode
  onClick?: () => void
  disabled?: boolean
  icon?: ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="inline-flex items-center justify-center gap-2 rounded-lg border border-ink bg-transparent px-5 py-3 font-grotesk font-semibold tracking-tight text-ink transition hover:bg-ink/5 disabled:cursor-not-allowed disabled:opacity-40"
    >
      {icon ? <span className="flex-shrink-0">{icon}</span> : null}
      {children}
    </button>
  )
}
