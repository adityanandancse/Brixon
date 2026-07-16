/** A small on/off switch in the brand palette. */
export default function Toggle({
  on,
  onChange,
  ariaLabel,
}: {
  on: boolean
  onChange: (next: boolean) => void
  ariaLabel: string
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={ariaLabel}
      onClick={() => onChange(!on)}
      className={`relative inline-flex h-6 w-11 flex-shrink-0 items-center rounded-full transition ${
        on ? 'bg-indigo' : 'bg-selvedge'
      }`}
    >
      <span
        className={`inline-block h-5 w-5 transform rounded-full bg-cloth shadow transition ${
          on ? 'translate-x-5' : 'translate-x-0.5'
        }`}
      />
    </button>
  )
}
