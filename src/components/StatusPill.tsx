export type StockStatus = 'in_stock' | 'low' | 'out'

const config: Record<StockStatus, { label: string; dot: string }> = {
  in_stock: { label: 'In stock', dot: 'bg-avail' },
  low: { label: 'Low', dot: 'bg-low' },
  out: { label: 'Out of stock', dot: 'bg-out' },
}

export default function StatusPill({ status }: { status: StockStatus }) {
  const { label, dot } = config[status]
  return (
    <span className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.15em] text-ink-soft">
      <span className={`h-[7px] w-[7px] rounded-full ${dot}`} />
      {label}
    </span>
  )
}
