export type TimelineState = 'done' | 'current' | 'pending'

export interface TimelineEvent {
  label: string
  timestamp?: string
  state: TimelineState
}

export default function Timeline({ events }: { events: TimelineEvent[] }) {
  return (
    <ol className="space-y-0">
      {events.map((event, i) => {
        const isLast = i === events.length - 1
        const filled = event.state === 'done' || event.state === 'current'
        return (
          <li key={i} className="flex gap-3">
            <div className="flex flex-col items-center">
              <span
                className={`mt-0.5 h-3 w-3 flex-shrink-0 rounded-full border-2 ${
                  filled
                    ? 'border-indigo bg-indigo'
                    : 'border-selvedge bg-cloth'
                }`}
              />
              {!isLast ? (
                <span className="w-px flex-1 bg-selvedge" style={{ minHeight: '1.5rem' }} />
              ) : null}
            </div>
            <div className={isLast ? '' : 'pb-5'}>
              <div
                className={`font-mono text-[13px] ${
                  event.state === 'pending' ? 'text-thread' : 'text-ink'
                } ${event.state === 'current' ? 'font-semibold' : ''}`}
              >
                {event.label}
              </div>
              {event.timestamp ? (
                <div className="font-mono text-xs text-thread">{event.timestamp}</div>
              ) : null}
            </div>
          </li>
        )
      })}
    </ol>
  )
}
