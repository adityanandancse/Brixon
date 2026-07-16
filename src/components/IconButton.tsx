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
}: {
  icon: ReactNode
  onClick?: () => void
  ariaLabel: string
  variant?: IconButtonVariant
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      className={`inline-flex h-10 w-10 items-center justify-center rounded-lg transition ${variantClasses[variant]}`}
    >
      {icon}
    </button>
  )
}
