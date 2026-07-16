import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useNavigate } from '@tanstack/react-router'
import {
  ClipboardList,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Users,
  X,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import BrixonLogo from './BrixonLogo'
import AdminTabBar from './AdminTabBar'
import type { AdminTabKey } from './AdminTabBar'
import Avatar from './Avatar'
import IconButton from './IconButton'
import { useAuth } from '../lib/auth'

type AdminTo = '/admin' | '/admin/enquiries' | '/admin/buyers' | '/admin/articles'

const NAV: { key: AdminTabKey; label: string; icon: LucideIcon }[] = [
  { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { key: 'enquiries', label: 'Enquiries', icon: ClipboardList },
  { key: 'buyers', label: 'Buyers', icon: Users },
  { key: 'articles', label: 'Catalogue', icon: Package },
]

const TAB_TO: Record<AdminTabKey, AdminTo> = {
  dashboard: '/admin',
  enquiries: '/admin/enquiries',
  buyers: '/admin/buyers',
  articles: '/admin/articles',
}

/**
 * The fixed chrome shared by the admin desk screens: a top app bar (drawer +
 * title + avatar menu), a scrollable content area, and a pinned bottom tab bar.
 * Mirrors BuyerShell, but wider for desktop-leaning desk work and pointed at
 * the four admin destinations.
 */
export default function AdminShell({
  eyebrow,
  title,
  activeTab,
  rightSlot,
  children,
}: {
  eyebrow?: string
  title: string
  activeTab: AdminTabKey
  rightSlot?: ReactNode
  children: ReactNode
}) {
  const navigate = useNavigate()
  const { user, identity, signOut } = useAuth()
  const role = identity?.kind === 'admin' ? identity.role : 'admin'
  const email = user?.email ?? 'Desk'

  const [drawerOpen, setDrawerOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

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

  const goTab = (tab: AdminTabKey) => {
    setDrawerOpen(false)
    setMenuOpen(false)
    void navigate({ to: TAB_TO[tab] })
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
      <header className="fixed inset-x-0 top-0 z-30 border-b border-selvedge bg-paper">
        <div className="mx-auto flex max-w-4xl items-center gap-3 px-4 py-3">
          <IconButton
            icon={<Menu size={20} />}
            ariaLabel="Open menu"
            variant="ghost"
            onClick={() => setDrawerOpen(true)}
          />

          <div className="min-w-0 flex-1 text-center">
            {eyebrow ? (
              <div className="font-mono text-[10px] uppercase tracking-widest text-thread">
                {eyebrow}
              </div>
            ) : null}
            <h1 className="truncate font-fraunces text-lg leading-tight text-ink">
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
            >
              <Avatar name={email} size="sm" />
            </button>

            {menuOpen ? (
              <div
                role="menu"
                className="absolute right-0 top-full z-40 mt-2 w-56 overflow-hidden rounded-lg border border-selvedge bg-cloth shadow-lg"
              >
                <div className="border-b border-selvedge px-4 py-3">
                  <div className="truncate font-grotesk text-sm text-ink">
                    {email}
                  </div>
                  <div className="mt-0.5 font-mono text-[10px] uppercase tracking-widest text-thread">
                    {role}
                  </div>
                </div>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => void doSignOut()}
                  className="block w-full px-4 py-2.5 text-left font-grotesk text-sm text-out transition hover:bg-out/10"
                >
                  Sign out
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </header>

      {/* SCROLLABLE CONTENT */}
      <main className="mx-auto min-h-dvh max-w-4xl px-5 pb-24 pt-20">
        {children}
      </main>

      {/* FIXED BOTTOM TAB BAR */}
      <div className="fixed inset-x-0 bottom-0 z-30">
        <div className="mx-auto max-w-4xl">
          <AdminTabBar active={activeTab} onTabChange={goTab} />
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
            <div className="flex items-center gap-2">
              <BrixonLogo size="sm" />
              <span className="rounded-md bg-indigo px-2 py-0.5 font-mono text-[10px] uppercase tracking-widest text-cloth">
                Desk
              </span>
            </div>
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
