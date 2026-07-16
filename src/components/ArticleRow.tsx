import Swatch from './Swatch'
import StatusPill from './StatusPill'
import type { StockStatus } from './StatusPill'

export default function ArticleRow({
  articleNo,
  name,
  totalMetres,
  status,
  lotCount,
  swatchSeed,
  onClick,
}: {
  articleNo: string
  name: string
  totalMetres: number
  status: StockStatus
  lotCount?: number
  swatchSeed?: string
  onClick?: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center gap-3 rounded-xl border border-selvedge bg-cloth p-3 text-left transition hover:border-indigo/40"
    >
      <Swatch seed={swatchSeed ?? articleNo} size="md" />

      <div className="min-w-0 flex-1">
        <div className="font-mono text-sm font-bold text-ink">{articleNo}</div>
        <div className="truncate font-grotesk text-sm text-ink-soft">{name}</div>
        <div className="mt-1">
          <StatusPill status={status} />
        </div>
      </div>

      <div className="flex flex-col items-end gap-0.5 text-right">
        <div className="font-mono text-base text-ink">
          {totalMetres.toFixed(1)}
          <span className="text-xs text-ink-soft">m</span>
        </div>
        {lotCount !== undefined ? (
          <div className="font-mono text-[11px] tracking-widest text-thread">
            {lotCount} LOTS
          </div>
        ) : null}
      </div>
    </button>
  )
}
