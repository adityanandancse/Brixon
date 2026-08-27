export type MessageSender = 'buyer' | 'desk'

export default function MessageBubble({
  sender,
  body,
  timestamp,
}: {
  sender: MessageSender
  body: string
  timestamp: string
}) {
  const isBuyer = sender === 'buyer'
  return (
    <div className={`flex flex-col ${isBuyer ? 'items-end' : 'items-start'}`}>
      <div
        className={`max-w-[82%] whitespace-pre-line break-words [overflow-wrap:anywhere] rounded-xl px-4 py-3 font-grotesk text-sm leading-relaxed ${
          isBuyer
            ? 'rounded-br-sm bg-indigo text-cloth'
            : 'rounded-bl-sm border border-selvedge bg-cloth text-ink'
        }`}
      >
        {body}
      </div>
      <div className="mt-1.5 px-1 font-mono text-[11px] tracking-wide text-thread">
        {isBuyer ? 'You' : 'Desk'} · {timestamp}
      </div>
    </div>
  )
}
