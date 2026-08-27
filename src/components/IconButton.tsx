import type { ReactNode } from 'react'

type IconButtonVariant = 'ghost' | 'outline'

const variantClasses: Record<IconButtonVariant, string> = {
  ghost: 'text-ink-soft hover:bg-indigo-wash',
  outline: 'border border-selvedge text-ink-soft hover:bg-indigo-wash',
}

export default function IconButton({
  icon,
  onClick,
  ariaLabel,
  variant = 'ghost',
  disabled = false,
}: {
  icon: ReactNode
  onClick?: () => void
  ariaLabel: string
  variant?: IconButtonVariant
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      disabled={disabled}
      className={`inline-flex h-11 w-11 items-center justify-center rounded-lg transition active:scale-[.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo/40 focus-visible:ring-offset-2 focus-visible:ring-offset-paper disabled:cursor-not-allowed disabled:opacity-40 disabled:active:scale-100 ${variantClasses[variant]}`}
    >
      {icon}
    </button>
  )
}
