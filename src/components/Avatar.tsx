type AvatarSize = 'sm' | 'md' | 'lg'

const sizeClasses: Record<AvatarSize, string> = {
  sm: 'h-8 w-8 text-sm',
  md: 'h-11 w-11 text-lg',
  lg: 'h-16 w-16 text-2xl',
}

export default function Avatar({
  name,
  size = 'md',
}: {
  name: string
  size?: AvatarSize
}) {
  const initial = name.trim().charAt(0).toUpperCase() || '?'
  return (
    <span
      aria-hidden="true"
      className={`inline-flex items-center justify-center rounded-full bg-indigo font-fraunces font-semibold text-cloth ${sizeClasses[size]}`}
    >
      {initial}
    </span>
  )
}
