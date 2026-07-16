/**
 * The enquiry lifecycle, as the buyer sees it. Kept in one place so the list
 * badge and the thread timeline speak the same language.
 */
export type EnquiryStatus =
  | 'new'
  | 'review'
  | 'quoted'
  | 'ordered'
  | 'cancelled'
  | 'closed'

interface StatusMeta {
  /** Short label for the badge. */
  label: string
  /** Tailwind background class for the status dot. */
  dot: string
}

const META: Record<EnquiryStatus, StatusMeta> = {
  new: { label: 'New', dot: 'bg-indigo' },
  review: { label: 'In review', dot: 'bg-low' },
  quoted: { label: 'Quoted', dot: 'bg-avail' },
  ordered: { label: 'Ordered', dot: 'bg-indigo' },
  cancelled: { label: 'Cancelled', dot: 'bg-out' },
  closed: { label: 'Closed', dot: 'bg-thread' },
}

const FALLBACK: StatusMeta = { label: 'Pending', dot: 'bg-thread' }

export function statusMeta(status: string): StatusMeta {
  return (META as Record<string, StatusMeta>)[status] ?? FALLBACK
}

/** Human phrasing for a status-event entry in the timeline. */
const EVENT_LABELS: Record<EnquiryStatus, string> = {
  new: 'Enquiry received',
  review: 'In review with desk',
  quoted: 'Quoted by the desk',
  ordered: 'Order placed',
  cancelled: 'Cancelled',
  closed: 'Closed',
}

export function statusEventLabel(status: string): string {
  return (EVENT_LABELS as Record<string, string>)[status] ?? 'Updated'
}
