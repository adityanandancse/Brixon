type LogoSize = 'sm' | 'md' | 'lg'

const sizeClasses: Record<LogoSize, string> = {
  sm: 'text-xl',
  md: 'text-3xl',
  lg: 'text-5xl',
}

export default function BrixonLogo({ size = 'md' }: { size?: LogoSize }) {
  return (
    <span
      className={`font-fraunces font-semibold leading-none text-ink ${sizeClasses[size]}`}
    >
      Brixon<span className="text-indigo">.</span>
    </span>
  )
}
