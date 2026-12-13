import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useNavigate } from '@tanstack/react-router'
import {
  ClipboardList,
  Heart,
  LogOut,
  Menu,
  Search,
  User,
  X,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import BrixonLogo from './BrixonLogo'
import BrixonTabBar from './BrixonTabBar'
import type { TabKey } from './BrixonTabBar'
import Avatar from './Avatar'
import IconButton from './IconButton'
import { RelationshipManagerCompact } from './RelationshipManagerCard'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'
import { navigateTab } from '../lib/tab-nav'

const NAV: { key: TabKey; label: string; icon: LucideIcon }[] = [
  { key: 'search', label: 'Search', icon: Search },
  { key: 'saved', label: 'Saved', icon: Heart },
  { key: 'enquiries', label: 'Enquiries', icon: ClipboardList },
  { key: 'you', label: 'Profile', icon: User },
]

/**
 * The fixed chrome shared by the four primary buyer screens: a top app bar
 * (drawer + title + avatar menu), a scrollable content area, and a pinned
 * bottom tab bar. Screens supply their own eyebrow/title and content.
 */
export default function BuyerShell({
  title,
  activeTab,
  rightSlot,
  children,
}: {
  // Accepted for call-site compatibility but no longer rendered — the Brixon
  // logo now occupies the header slot where the eyebrow text used to sit.
  eyebrow?: string
  title: string
  activeTab: TabKey
  rightSlot?: ReactNode
  children: ReactNode
}) {
  const navigate = useNavigate()
  const { identity, signOut } = useAuth()
  const buyerId = identity?.kind === 'buyer' ? identity.buyerId : null

  const [partyName, setPartyName] = useState<string | null>(null)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

  // Resolve the buyer's party for the avatar initial.
  useEffect(() => {
    if (!buyerId) return
    let active = true
    supabase
      .from('brixon_buyers')
      .select('party_name')
      .eq('id', buyerId)
      .maybeSingle()
      .then(({ data }) => {
        if (active && data) setPartyName((data.party_name as string) ?? null)
      })
    return () => {
      active = false
    }
  }, [buyerId])

  // Close the avatar menu on any outside click.
  useEffect(() => {
    if (!menuOpen) return
    const onDown = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [menuOpen])

  const displayName = partyName ?? 'Brixon buyer'

  const goTab = (tab: TabKey) => {
    setDrawerOpen(false)
    setMenuOpen(false)
    navigateTab(navigate, tab)
  }

  const goProfile = () => {
    setMenuOpen(false)
    void navigate({ to: '/profile' })
  }

  const doSignOut = async () => {
    setDrawerOpen(false)
    setMenuOpen(false)
    await signOut()
    void navigate({ to: '/login' })
  }

  return (
    <div className="min-h-dvh bg-paper">
      {/* FIXED TOP BAR */}
      <header className="pt-safe fixed inset-x-0 top-0 z-30 border-b border-selvedge bg-paper pl-[env(safe-area-inset-left,0px)] pr-[env(safe-area-inset-right,0px)]">
        <div className="mx-auto flex max-w-md items-center gap-3 px-4 py-3">
          <IconButton
            icon={<Menu size={20} />}
            ariaLabel="Open menu"
            variant="ghost"
            onClick={() => setDrawerOpen(true)}
          />

          <div className="min-w-0 flex-1 text-center">
            <div className="flex justify-center">
              <BrixonLogo size="md" />
            </div>
            <h1 className="mt-1 truncate font-fraunces text-sm leading-tight text-ink-soft">
              {title}
            </h1>
          </div>

          {rightSlot ? <div className="flex-shrink-0">{rightSlot}</div> : null}

          <div ref={menuRef} className="relative flex-shrink-0">
            <button
              type="button"
              onClick={() => setMenuOpen((open) => !open)}
              aria-label="Account menu"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              className="-mr-1.5 flex items-center justify-center rounded-full p-1.5 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo/40 focus-visible:ring-offset-2 focus-visible:ring-offset-paper"
            >
              <Avatar name={displayName} size="sm" />
            </button>

            {menuOpen ? (
              <div
                role="menu"
                className="absolute right-0 top-full z-40 mt-2 w-40 overflow-hidden rounded-lg border border-selvedge bg-cloth shadow-lg"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={goProfile}
                  className="block w-full px-4 py-2.5 text-left font-grotesk text-sm text-ink transition hover:bg-indigo-wash"
                >
                  Profile
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => void doSignOut()}
                  className="block w-full border-t border-selvedge px-4 py-2.5 text-left font-grotesk text-sm text-out transition hover:bg-out/10"
                >
                  Sign out
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </header>

      {/* SCROLLABLE CONTENT */}
      <main className="mx-auto min-h-dvh max-w-md px-5 pb-24 pt-[calc(5rem+env(safe-area-inset-top,0px))]">
        {children}
      </main>

      {/* FIXED BOTTOM TAB BAR */}
      <div className="fixed inset-x-0 bottom-0 z-30">
        <div className="mx-auto max-w-md">
          <BrixonTabBar active={activeTab} onTabChange={goTab} />
        </div>
      </div>

      {/* SLIDE-OUT DRAWER */}
      <div
        className={`fixed inset-0 z-40 ${
          drawerOpen ? '' : 'pointer-events-none'
        }`}
        aria-hidden={!drawerOpen}
      >
        <button
          type="button"
          aria-label="Close menu"
          onClick={() => setDrawerOpen(false)}
          className={`absolute inset-0 bg-ink/40 transition-opacity duration-200 ${
            drawerOpen ? 'opacity-100' : 'opacity-0'
          }`}
        />
        <div
          className={`absolute inset-y-0 left-0 flex w-72 max-w-[80%] flex-col bg-paper shadow-xl transition-transform duration-200 ${
            drawerOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          <div className="flex items-center justify-between border-b border-selvedge px-5 py-4">
            <BrixonLogo size="sm" />
            <IconButton
              icon={<X size={18} />}
              ariaLabel="Close menu"
              variant="ghost"
              onClick={() => setDrawerOpen(false)}
            />
          </div>

          <nav className="flex-1 space-y-1 p-3">
            {NAV.map(({ key, label, icon: Icon }) => {
              const isActive = key === activeTab
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => goTab(key)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left font-grotesk text-sm transition ${
                    isActive
                      ? 'bg-indigo-wash text-indigo'
                      : 'text-ink-soft hover:bg-indigo-wash'
                  }`}
                >
                  <Icon size={18} strokeWidth={isActive ? 2.25 : 1.75} />
                  {label}
                </button>
              )
            })}
          </nav>

          <RelationshipManagerCompact />

          <div className="border-t border-selvedge p-3">
            <button
              type="button"
              onClick={() => void doSignOut()}
              className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left font-grotesk text-sm text-out transition hover:bg-out/10"
            >
              <LogOut size={18} />
              Sign out
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
