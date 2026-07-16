import { Minus, Plus } from 'lucide-react'

export default function StepperInput({
  value,
  onChange,
  step = 0.5,
  min = 0,
}: {
  value: number
  onChange: (value: number) => void
  step?: number
  min?: number
}) {
  const clamp = (n: number) => Math.max(min, Math.round(n * 100) / 100)

  return (
    <div className="inline-flex items-center rounded-lg border border-selvedge bg-cloth">
      <button
        type="button"
        aria-label="Decrease"
        onClick={() => onChange(clamp(value - step))}
        className="flex h-11 w-11 items-center justify-center text-ink-soft transition hover:bg-indigo-wash disabled:opacity-40"
        disabled={value <= min}
      >
        <Minus size={18} />
      </button>
      <span className="min-w-[4rem] px-2 text-center font-mono text-lg text-ink">
        {value.toFixed(1)}
      </span>
      <button
        type="button"
        aria-label="Increase"
        onClick={() => onChange(clamp(value + step))}
        className="flex h-11 w-11 items-center justify-center text-ink-soft transition hover:bg-indigo-wash"
      >
        <Plus size={18} />
      </button>
    </div>
  )
}
