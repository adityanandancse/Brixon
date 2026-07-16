import { Search, ScanLine } from 'lucide-react'

export default function SearchScanInput({
  value,
  onChange,
  onScanClick,
  placeholder = 'Search article no.',
}: {
  value: string
  onChange: (value: string) => void
  onScanClick?: () => void
  placeholder?: string
}) {
  return (
    <div className="space-y-2">
      <div className="relative">
        <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-thread">
          <Search size={18} />
        </span>
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="w-full rounded-lg border border-selvedge bg-cloth py-3 pl-10 pr-3 font-grotesk text-ink placeholder:text-thread focus:border-indigo focus:outline-none focus:ring-2 focus:ring-indigo/30"
        />
      </div>
      <button
        type="button"
        onClick={onScanClick}
        className="flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-selvedge bg-cloth py-3 font-mono text-xs uppercase tracking-widest text-ink-soft transition hover:bg-indigo-wash"
      >
        <ScanLine size={16} />
        Scan article tag
      </button>
    </div>
  )
}
