import brixonDark from '../assets/brixon-wordmark-dark.svg'
import brixonLight from '../assets/brixon-wordmark-light.svg'

type LogoSize = 'sm' | 'md' | 'lg'
type LogoVariant = 'dark' | 'light'

const sizeClasses: Record<LogoSize, string> = {
  sm: 'h-5 w-auto',
  md: 'h-[30px] w-auto',
  lg: 'h-12 w-auto',
}

const variantSrc: Record<LogoVariant, string> = {
  dark: brixonDark,
  light: brixonLight,
}

export default function BrixonLogo({
  size = 'md',
  variant = 'dark',
}: {
  size?: LogoSize
  variant?: LogoVariant
}) {
  return (
    <img
      src={variantSrc[variant]}
      alt="Brixon"
      className={sizeClasses[size]}
    />
  )
}
