import { useState } from 'react'
import type { ReactNode } from 'react'
import { Link } from '@tanstack/react-router'
import { Menu, X } from 'lucide-react'

/**
 * Chrome for the public marketing site (home + about/fabrics/contact + the
 * legal pages). Deliberately separate from the app's BuyerShell/AdminShell —
 * these pages are public, unauthenticated, and carry their own header/footer.
 */
export default function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-paper text-ink">
      <SiteHeader />
      <main className="flex-1">{children}</main>
      <SiteFooter />
    </div>
  )
}

const NAV = [
  { to: '/about', label: 'About' },
  { to: '/fabrics', label: 'Fabrics' },
  { to: '/contact', label: 'Contact' },
] as const

function Wordmark() {
  return (
    <a
      href="/login"
      className="group inline-flex flex-col leading-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo/40"
      aria-label="Brixon Italy — sign in"
    >
      <span className="font-fraunces text-2xl tracking-[0.18em] text-ink">
        BRIXON
      </span>
      <span className="mt-1 font-mono text-[9px] uppercase tracking-[0.34em] text-thread">
        Italy · Fine Fabrics
      </span>
    </a>
  )
}

function SiteHeader() {
  const [open, setOpen] = useState(false)

  return (
    <header className="sticky top-0 z-40 border-b border-selvedge bg-paper/90 backdrop-blur-md">
      <div className="mx-auto flex w-full max-w-[1180px] items-center justify-between px-6 py-4">
        <Wordmark />

        {/* Desktop nav */}
        <nav
          aria-label="Primary"
          className="hidden items-center gap-8 md:flex"
        >
          {NAV.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className="font-grotesk text-sm text-ink-soft transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo/40 [&.active]:text-ink"
            >
              {item.label}
            </Link>
          ))}
          <a
            href="/login"
            className="inline-flex min-h-[44px] items-center rounded-lg bg-indigo px-5 font-grotesk text-sm font-semibold text-cloth transition-colors hover:bg-indigo-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo/40"
          >
            Sign in
          </a>
        </nav>

        {/* Mobile toggle */}
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-controls="mobile-menu"
          aria-label={open ? 'Close menu' : 'Open menu'}
          className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-ink transition-colors hover:bg-selvedge/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo/40 md:hidden"
        >
          {open ? <X size={22} /> : <Menu size={22} />}
        </button>
      </div>

      {/* Mobile menu */}
      {open ? (
        <nav
          id="mobile-menu"
          aria-label="Primary"
          className="border-t border-selvedge bg-paper md:hidden"
        >
          <div className="mx-auto flex w-full max-w-[1180px] flex-col px-6 py-2">
            {NAV.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setOpen(false)}
                className="flex min-h-[44px] items-center font-grotesk text-base text-ink-soft transition-colors hover:text-ink [&.active]:text-ink"
              >
                {item.label}
              </Link>
            ))}
            <a
              href="/login"
              className="mt-2 mb-3 inline-flex min-h-[44px] items-center justify-center rounded-lg bg-indigo px-5 font-grotesk text-sm font-semibold text-cloth transition-colors hover:bg-indigo-ink"
            >
              Sign in
            </a>
          </div>
        </nav>
      ) : null}
    </header>
  )
}

function SiteFooter() {
  return (
    <footer className="border-t border-selvedge bg-cloth">
      <div className="mx-auto grid w-full max-w-[1180px] gap-10 px-6 py-14 md:grid-cols-[1.4fr_1fr_1.4fr]">
        {/* Brand blurb */}
        <div className="space-y-4">
          <div className="flex flex-col leading-none">
            <span className="font-fraunces text-xl tracking-[0.18em] text-ink">
              BRIXON
            </span>
            <span className="mt-1 font-mono text-[9px] uppercase tracking-[0.34em] text-thread">
              Italy · Fine Fabrics
            </span>
          </div>
          <p className="max-w-xs font-grotesk text-sm leading-relaxed text-ink-soft">
            Premium suiting, shirting and fine fabrics — supplied at wholesale to
            the garment houses, tailors and retailers who set the standard.
          </p>
        </div>

        {/* Quick + legal links */}
        <nav aria-label="Footer" className="space-y-3">
          <p className="font-mono text-[10px] uppercase tracking-[0.28em] text-thread">
            Explore
          </p>
          <ul className="space-y-2 font-grotesk text-sm text-ink-soft">
            <li>
              <Link to="/about" className="hover:text-ink">
                About
              </Link>
            </li>
            <li>
              <Link to="/fabrics" className="hover:text-ink">
                Fabrics
              </Link>
            </li>
            <li>
              <Link to="/contact" className="hover:text-ink">
                Contact
              </Link>
            </li>
          </ul>
          <p className="pt-3 font-mono text-[10px] uppercase tracking-[0.28em] text-thread">
            Legal
          </p>
          <ul className="space-y-2 font-grotesk text-sm text-ink-soft">
            <li>
              <Link to="/terms" className="hover:text-ink">
                Terms
              </Link>
            </li>
            <li>
              <Link to="/privacy" className="hover:text-ink">
                Privacy
              </Link>
            </li>
            <li>
              <Link to="/refund" className="hover:text-ink">
                Refund &amp; Cancellation
              </Link>
            </li>
          </ul>
        </nav>

        {/* Contact block */}
        <div className="space-y-3">
          <p className="font-mono text-[10px] uppercase tracking-[0.28em] text-thread">
            Contact
          </p>
          <address className="space-y-2 font-grotesk text-sm not-italic leading-relaxed text-ink-soft">
            <p className="font-semibold text-ink">Fine Thread Overseas</p>
            <p>D-49, Third Floor, Defence Colony, New Delhi – 110024, India</p>
            <p>
              <a href="tel:+919873355999" className="font-mono hover:text-ink">
                +91 98733 55999
              </a>
            </p>
            <p>
              <a href="mailto:info@brixonitaly.com" className="hover:text-ink">
                info@brixonitaly.com
              </a>
            </p>
            <p>
              <a
                href="mailto:office@finethreadoverseas.com"
                className="hover:text-ink"
              >
                office@finethreadoverseas.com
              </a>
            </p>
            <p className="font-mono text-xs tracking-wide text-thread">
              GSTIN 07AAGFF6968C1ZA
            </p>
          </address>
        </div>
      </div>

      <div className="border-t border-selvedge">
        <div className="mx-auto flex w-full max-w-[1180px] flex-col gap-1 px-6 py-6 font-mono text-[11px] tracking-wide text-thread sm:flex-row sm:items-center sm:justify-between">
          <p>© 2026 Fine Thread Overseas. All rights reserved.</p>
          <p>Brixon · Brixon Italy are brands of Fine Thread Overseas.</p>
        </div>
      </div>
    </footer>
  )
}
