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
        className={`max-w-[80%] rounded-2xl px-4 py-2.5 font-grotesk text-sm ${
          isBuyer
            ? 'rounded-br-sm bg-indigo text-cloth'
            : 'rounded-bl-sm border border-selvedge bg-cloth text-ink'
        }`}
      >
        {body}
      </div>
      <div className="mt-1 px-1 font-mono text-[11px] tracking-wide text-thread">
        {isBuyer ? 'You' : 'Desk'} · {timestamp}
      </div>
    </div>
  )
}
