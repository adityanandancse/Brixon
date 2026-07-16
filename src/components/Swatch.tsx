type SwatchSize = 'sm' | 'md' | 'lg' | 'hero'

const sizeClasses: Record<SwatchSize, string> = {
  sm: 'h-10 w-10 rounded-md',
  md: 'h-16 w-16 rounded-lg',
  lg: 'h-24 w-24 rounded-lg',
  hero: 'h-56 w-full rounded-xl',
}

// Derive a stable hue offset from the seed so different articles read differently
// while staying within the indigo/cloth family (no new tokens introduced).
function seedShift(seed: string): number {
  let acc = 0
  for (let i = 0; i < seed.length; i += 1) acc = (acc + seed.charCodeAt(i)) % 24
  return acc
}

export default function Swatch({
  seed = 'brixon',
  size = 'md',
}: {
  seed?: string
  size?: SwatchSize
}) {
  const shift = seedShift(seed)
  const isHero = size === 'hero'

  // Diagonal woven texture built from layered repeating gradients over an
  // indigo-wash base; the seed nudges the weave spacing so swatches vary.
  const weave = `
    repeating-linear-gradient(45deg, rgba(28,43,73,0.16) 0, rgba(28,43,73,0.16) 1px, transparent 1px, transparent ${3 + (shift % 3)}px),
    repeating-linear-gradient(-45deg, rgba(28,43,73,0.10) 0, rgba(28,43,73,0.10) 1px, transparent 1px, transparent ${3 + (shift % 3)}px),
    repeating-linear-gradient(0deg, rgba(255,255,255,0.20) 0, rgba(255,255,255,0.20) 1px, transparent 1px, transparent ${2 + (shift % 2)}px)
  `

  return (
    <div
      aria-hidden="true"
      className={`relative overflow-hidden border border-selvedge bg-indigo-wash ${sizeClasses[size]}`}
      style={{ backgroundImage: weave }}
    >
      {isHero ? (
        <div className="absolute inset-x-0 bottom-3 flex items-center justify-center gap-1.5">
          {[0, 1, 2, 3].map((i) => (
            <span
              key={i}
              className={`h-1.5 rounded-full ${
                i === 0 ? 'w-4 bg-indigo' : 'w-1.5 bg-thread'
              }`}
            />
          ))}
        </div>
      ) : null}
    </div>
  )
}
