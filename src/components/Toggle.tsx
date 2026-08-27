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
    // The button is the ≥44px tap target (min-h + horizontal padding); the
    // visual switch is an inner span kept at its original size.
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={ariaLabel}
      onClick={() => onChange(!on)}
      className="group inline-flex min-h-[44px] flex-shrink-0 items-center justify-center px-1 focus-visible:outline-none"
    >
      <span
        className={`relative inline-flex h-6 w-11 items-center rounded-full transition group-focus-visible:ring-2 group-focus-visible:ring-indigo/40 group-focus-visible:ring-offset-2 group-focus-visible:ring-offset-paper ${
          on ? 'bg-indigo' : 'bg-selvedge'
        }`}
      >
        <span
          className={`inline-block h-5 w-5 transform rounded-full bg-cloth shadow transition ${
            on ? 'translate-x-5' : 'translate-x-0.5'
          }`}
        />
      </span>
    </button>
  )
}
