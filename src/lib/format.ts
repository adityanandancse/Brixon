const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
]

function pad(n: number): string {
  return String(n).padStart(2, '0')
}

/** "14 Jul · 09:12" — used for timeline stamps. */
export function dateTimeLabel(iso: string): string {
  const d = new Date(iso)
  return `${d.getDate()} ${MONTHS[d.getMonth()]} · ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** "09:12" — used for chat message stamps. */
export function clockTime(iso: string): string {
  const d = new Date(iso)
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** "17 Jul 2026, 3:42 PM" — full date + time, used on detail timelines. */
export function fullDateTime(iso: string): string {
  const d = new Date(iso)
  const ampm = d.getHours() >= 12 ? 'PM' : 'AM'
  const hour12 = d.getHours() % 12 === 0 ? 12 : d.getHours() % 12
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}, ${hour12}:${pad(d.getMinutes())} ${ampm}`
}

/** "today" / "yesterday" / "3 days ago" / "14 Jul" — used on list cards. */
export function relativeDate(iso: string): string {
  const then = new Date(iso)
  const now = new Date()
  const startOfDay = (d: Date) =>
    new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const days = Math.round((startOfDay(now) - startOfDay(then)) / 86_400_000)

  if (days <= 0) return 'today'
  if (days === 1) return 'yesterday'
  if (days < 7) return `${days} days ago`
  return `${then.getDate()} ${MONTHS[then.getMonth()]}`
}
