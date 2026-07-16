import { statusMeta } from '../lib/enquiry-status'

/** A StatusPill-style badge for an enquiry's lifecycle status. */
export default function EnquiryStatusBadge({ status }: { status: string }) {
  const { label, dot } = statusMeta(status)
  return (
    <span className="inline-flex items-center gap-1.5 font-grotesk text-xs text-ink-soft">
      <span className={`h-2 w-2 rounded-full ${dot}`} />
      {label}
    </span>
  )
}
