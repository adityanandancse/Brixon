import { useState } from 'react'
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
  imageUrl,
  onClick,
  variant = 'default',
}: {
  articleNo: string
  name: string
  totalMetres: number
  status: StockStatus
  lotCount?: number
  swatchSeed?: string
  imageUrl?: string | null
  onClick?: () => void
  variant?: 'default' | 'search'
}) {
  const isSearch = variant === 'search'
  const [imageFailed, setImageFailed] = useState(false)

  // Show the real FTO photo when the RPC hands back a usable URL; fall back to
  // the woven Swatch when it's absent or the image fails to load.
  const url = imageUrl?.trim() ?? ''
  const showImage = url !== '' && !imageFailed

  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center gap-3 border-b border-selvedge bg-cloth px-2 py-3 text-left transition-colors hover:bg-indigo-wash"
    >
      {showImage ? (
        <img
          src={url}
          alt={name}
          className="h-16 w-16 flex-shrink-0 rounded-lg border border-selvedge object-cover"
          onError={() => setImageFailed(true)}
        />
      ) : (
        <Swatch seed={swatchSeed ?? articleNo} size="md" />
      )}

      {isSearch ? (
        <>
          <div className="min-w-0 flex-1">
            <div className="truncate font-mono text-lg font-medium leading-snug text-ink">
              {articleNo}
            </div>
          </div>

          <div className="flex flex-shrink-0 items-center">
            <StatusPill status={status} />
          </div>
        </>
      ) : (
        <>
          <div className="min-w-0 flex-1">
            <div className="truncate font-fraunces text-lg font-medium leading-snug text-ink">
              {name}
            </div>
            <div className="mt-0.5 truncate font-mono text-[11px] uppercase tracking-[0.15em] text-thread">
              {articleNo}
            </div>
            <div className="mt-1.5">
              <StatusPill status={status} />
            </div>
          </div>

          <div className="flex flex-col items-end gap-0.5 text-right">
            <div className="font-mono text-base text-ink">
              {totalMetres.toFixed(1)}
              <span className="text-xs text-ink-soft">m</span>
            </div>
            {lotCount !== undefined ? (
              <div className="font-mono text-[11px] uppercase tracking-[0.15em] text-thread">
                {lotCount} lots
              </div>
            ) : null}
          </div>
        </>
      )}
    </button>
  )
}
