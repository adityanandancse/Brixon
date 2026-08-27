import { useState } from 'react'
import { FileDown } from 'lucide-react'
import PrimaryButton from './PrimaryButton'
import GhostButton from './GhostButton'
import { fetchAndDownloadProforma } from '../lib/proforma-pdf'

type Variant = 'primary' | 'ghost' | 'compact'

/**
 * Downloads the proforma invoice for an order ref (the enquiry_ref). Holds its
 * own in-flight / error state so it can drop into list rows independently.
 * `compact` renders as a small inline control (a <span>, valid inside a row
 * <button>) and stops click propagation so it doesn't also open the row.
 */
export default function ProformaDownloadButton({
  orderRef,
  variant = 'ghost',
}: {
  orderRef: string
  variant?: Variant
}) {
  const [downloading, setDownloading] = useState(false)
  const [failed, setFailed] = useState(false)

  const run = async (e?: { stopPropagation?: () => void }) => {
    e?.stopPropagation?.()
    if (downloading) return
    setDownloading(true)
    setFailed(false)
    try {
      // The helper throws on failure; surface it calmly rather than crash.
      await fetchAndDownloadProforma(orderRef)
    } catch {
      setFailed(true)
    } finally {
      setDownloading(false)
    }
  }

  if (variant === 'compact') {
    return (
      <span
        role="button"
        tabIndex={0}
        aria-label={`Download proforma invoice for ${orderRef}`}
        onClick={(e) => void run(e)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            void run(e)
          }
        }}
        className={`inline-flex flex-shrink-0 cursor-pointer items-center gap-1 rounded-md px-2 py-1 font-mono text-[10px] uppercase tracking-widest transition-colors ${
          downloading
            ? 'text-thread'
            : failed
              ? 'text-out hover:bg-out/10'
              : 'text-indigo hover:bg-indigo-wash'
        }`}
      >
        <FileDown size={13} />
        {downloading ? '…' : failed ? 'Retry' : 'Invoice'}
      </span>
    )
  }

  const Button = variant === 'primary' ? PrimaryButton : GhostButton
  return (
    <div className="space-y-2">
      <div className="[&>button]:w-full">
        <Button
          onClick={() => void run()}
          disabled={downloading}
          icon={<FileDown size={16} />}
        >
          {downloading ? 'Preparing invoice…' : 'Download proforma invoice'}
        </Button>
      </div>
      {failed ? (
        <p className="font-grotesk text-xs text-thread">
          Couldn't generate the invoice. Please try again.
        </p>
      ) : null}
    </div>
  )
}
