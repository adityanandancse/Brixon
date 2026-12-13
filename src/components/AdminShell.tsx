import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useNavigate } from '@tanstack/react-router'
import {
  BarChart3,
  ClipboardList,
  IndianRupee,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  PlusCircle,
  ShieldCheck,
  ShoppingCart,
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
import { useAdminPermissions } from '../lib/admin-permissions'
import type { AdminPermissions } from '../lib/admin-permissions'

type AdminTo =
  | '/admin'
  | '/admin/enquiries'
  | '/admin/orders'
  | '/admin/create-order'
  | '/admin/buyers'
  | '/admin/articles'
  | '/admin/pricing'
  | '/admin/reports'
  | '/admin/admins'

// `perm` gates a nav entry behind a permission; entries without one (dashboard,
// enquiries) are core and always shown. Buyers is a mix, so any of its three
// sub-permissions is enough to reach the screen.
const NAV: {
  key: AdminTabKey
  label: string
  icon: LucideIcon
  perm?: (p: AdminPermissions) => boolean
}[] = [
  { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { key: 'enquiries', label: 'Enquiries', icon: ClipboardList },
  { key: 'orders', label: 'Orders', icon: ShoppingCart, perm: (p) => p.manage_orders },
  {
    key: 'create-order',
    label: 'Create order',
    icon: PlusCircle,
    perm: (p) => p.manage_orders,
  },
  {
    key: 'buyers',
    label: 'Buyers',
    icon: Users,
    perm: (p) => p.manage_buyers || p.edit_billing || p.manage_discounts,
  },
  { key: 'articles', label: 'Catalogue', icon: Package, perm: (p) => p.manage_catalogue },
  { key: 'pricing', label: 'Pricing', icon: IndianRupee, perm: (p) => p.manage_pricing },
  { key: 'reports', label: 'Reports', icon: BarChart3, perm: (p) => p.view_reports },
  { key: 'admins', label: 'Admins', icon: ShieldCheck, perm: (p) => p.manage_admins },
]

const TAB_TO: Record<AdminTabKey, AdminTo> = {
  dashboard: '/admin',
  enquiries: '/admin/enquiries',
  orders: '/admin/orders',
  'create-order': '/admin/create-order',
  buyers: '/admin/buyers',
  articles: '/admin/articles',
  pricing: '/admin/pricing',
  reports: '/admin/reports',
  admins: '/admin/admins',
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
  const permissions = useAdminPermissions()
  const role = identity?.kind === 'admin' ? identity.role : 'admin'
  const email = user?.email ?? 'Desk'

  // Only show nav entries the admin is permitted for. While permissions load
  // everything gated reads false, so restricted tabs never flash into view.
  const visibleNav = NAV.filter((item) => !item.perm || item.perm(permissions))
  const visibleKeys = visibleNav.map((item) => item.key)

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
      <header className="pt-safe fixed inset-x-0 top-0 z-30 border-b border-selvedge bg-paper pl-[env(safe-area-inset-left,0px)] pr-[env(safe-area-inset-right,0px)]">
        <div className="mx-auto flex max-w-4xl items-center gap-3 px-4 py-3">
          <IconButton
            icon={<Menu size={20} />}
            ariaLabel="Open menu"
            variant="ghost"
            onClick={() => setDrawerOpen(true)}
          />

          <div className="min-w-0 flex-1 text-center">
            {eyebrow ? (
              <div className="font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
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
              className="-mr-1.5 flex items-center justify-center rounded-full p-1.5 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo/40 focus-visible:ring-offset-2 focus-visible:ring-offset-paper"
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
                  <div className="mt-0.5 font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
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
      <main className="mx-auto min-h-dvh max-w-4xl px-5 pb-24 pt-[calc(5rem+env(safe-area-inset-top,0px))]">
        {children}
      </main>

      {/* FIXED BOTTOM TAB BAR */}
      <div className="fixed inset-x-0 bottom-0 z-30">
        <div className="mx-auto max-w-4xl">
          <AdminTabBar
            active={activeTab}
            onTabChange={goTab}
            visibleKeys={visibleKeys}
          />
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
              <span className="rounded-lg bg-indigo px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.2em] text-cloth">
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
            {visibleNav.map(({ key, label, icon: Icon }) => {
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
