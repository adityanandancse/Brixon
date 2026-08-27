import { useId } from 'react'

/**
 * Woven-selvedge motif — the site's signature accent. Thin repeating vertical
 * threads in indigo with a single gold hairline running along the middle, the
 * way a finished cloth reads at its selvedge edge. Used as a slim hero band and
 * as a section divider. Purely decorative, so it's hidden from assistive tech.
 */
export default function WovenSelvedge({
  className = '',
  height = 10,
}: {
  className?: string
  height?: number
}) {
  // A stable, collision-free pattern id even when several bands share a page.
  const patternId = `woven-${useId().replace(/[^a-zA-Z0-9]/g, '')}`
  const mid = height / 2

  return (
    <svg
      aria-hidden="true"
      focusable="false"
      width="100%"
      height={height}
      viewBox={`0 0 100 ${height}`}
      preserveAspectRatio="none"
      className={className}
    >
      <defs>
        <pattern
          id={patternId}
          width="6"
          height={height}
          patternUnits="userSpaceOnUse"
        >
          <rect x="0" width="1" height={height} fill="var(--color-indigo-ink)" opacity="0.5" />
          <rect x="2.5" width="0.6" height={height} fill="var(--color-indigo)" opacity="0.3" />
          <rect x="4.2" width="1" height={height} fill="var(--color-indigo)" opacity="0.42" />
        </pattern>
      </defs>
      <rect width="100" height={height} fill={`url(#${patternId})`} />
      <rect y={mid - 0.4} width="100" height="0.8" fill="var(--color-gold)" opacity="0.85" />
    </svg>
  )
}
