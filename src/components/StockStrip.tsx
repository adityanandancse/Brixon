// THE BOLT — the signature component. It renders sizes only.
// It MUST NOT accept or render lot labels (T1, T2) or prices; those stay with
// the desk. Props are strictly the total, the array of sizes, and nothing else.
export default function StockStrip({
  totalMetres,
  sizes,
}: {
  totalMetres: number
  sizes: number[]
}) {
  const lotCount = sizes.length

  return (
    <div className="rounded-xl border border-selvedge bg-cloth p-5">
      <div className="flex items-start justify-between">
        <div className="font-mono text-4xl text-ink">
          {totalMetres.toFixed(1)}
          <span className="text-2xl text-ink-soft">m</span>
        </div>
        <div className="text-right font-mono text-[11px] leading-tight tracking-widest text-thread">
          AVAILABLE
          <br />
          ACROSS {lotCount} LOTS
        </div>
      </div>

      <div className="mt-4 flex h-9 overflow-hidden rounded-md border border-selvedge">
        {sizes.map((size, i) => (
          <div
            key={i}
            className="flex items-center justify-center bg-indigo-wash font-mono text-xs text-indigo-ink"
            style={{
              width: `${(size / totalMetres) * 100}%`,
              borderRight:
                i < lotCount - 1 ? '1px solid var(--color-selvedge)' : 'none',
            }}
          >
            {size / totalMetres > 0.06 ? size : ''}
          </div>
        ))}
      </div>

      <div className="mt-3 font-mono text-sm text-ink">
        lots: {sizes.join(' + ')}
      </div>
      <div className="mt-1 font-grotesk text-xs text-thread">
        Sizes shown; lot numbers stay with the desk
      </div>
    </div>
  )
}
