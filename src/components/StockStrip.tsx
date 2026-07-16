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

  // The single largest lot leads the eye in orange; every other lot stays indigo.
  const heroIndex = sizes.reduce(
    (best, size, i) => (size > sizes[best] ? i : best),
    0,
  )

  return (
    <div className="rounded-xl border border-selvedge bg-cloth p-5">
      <div className="flex items-start justify-between">
        <div className="font-mono text-5xl tracking-tight text-ink">
          {totalMetres.toFixed(1)}
          <span className="text-2xl text-ink-soft">m</span>
        </div>
        <div className="text-right font-mono text-[11px] uppercase leading-tight tracking-[0.15em] text-thread">
          Available
          <br />
          Across {lotCount} lots
        </div>
      </div>

      <div className="mt-4 flex h-10 items-stretch gap-[3px]">
        {sizes.map((size, i) => (
          <div
            key={i}
            className={`flex items-end justify-center rounded-[2px] pb-1 font-mono text-[11px] leading-none text-cloth ${
              i === heroIndex ? 'bg-orange' : 'bg-indigo'
            }`}
            style={{ width: `${(size / totalMetres) * 100}%` }}
          >
            {size / totalMetres > 0.06 ? size : ''}
          </div>
        ))}
      </div>

      <div className="mt-3 font-mono text-sm text-ink">
        lots: {sizes.join(' + ')}
      </div>
      <div className="mt-1 font-mono text-[10px] uppercase tracking-[0.15em] text-thread">
        Sizes shown; lot numbers stay with the desk
      </div>
    </div>
  )
}
