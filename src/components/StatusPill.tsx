export type StockStatus = 'in_stock' | 'held' | 'sold_out'

const config: Record<StockStatus, { label: string; dot: string }> = {
  in_stock: { label: 'In Stock', dot: 'bg-avail' },
  held: { label: 'Held', dot: 'bg-low' },
  sold_out: { label: 'Sold Out', dot: 'bg-out' },
}

// Legacy values ('low'/'out') from older cached data resolve to their successors.
const legacy: Record<string, StockStatus> = { low: 'held', out: 'sold_out' }

export default function StatusPill({ status }: { status: StockStatus }) {
  const resolved = config[status] ? status : legacy[status] ?? 'sold_out'
  const { label, dot } = config[resolved]
  return (
    <span className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.15em] text-ink-soft">
      <span className={`h-[7px] w-[7px] rounded-full ${dot}`} />
      {label}
    </span>
  )
}
