import type { ReactNode } from 'react'

export default function InputField({
  label,
  value,
  onChange,
  type = 'text',
  placeholder,
  leadingIcon,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  type?: string
  placeholder?: string
  leadingIcon?: ReactNode
}) {
  return (
    <label className="block space-y-1.5">
      <span className="block font-grotesk text-sm text-ink-soft">{label}</span>
      <span className="relative block">
        {leadingIcon ? (
          <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-thread">
            {leadingIcon}
          </span>
        ) : null}
        <input
          type={type}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className={`w-full rounded-lg border border-selvedge bg-cloth py-3 pr-3 font-grotesk text-ink placeholder:text-thread focus:border-indigo focus:outline-none focus:ring-2 focus:ring-indigo/30 ${
            leadingIcon ? 'pl-10' : 'pl-3'
          }`}
        />
      </span>
    </label>
  )
}
