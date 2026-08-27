import { useEffect, useRef } from 'react'
import {
  BarChart3,
  ClipboardList,
  IndianRupee,
  LayoutDashboard,
  Package,
  PlusCircle,
  ShieldCheck,
  ShoppingCart,
  Users,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

export type AdminTabKey =
  | 'dashboard'
  | 'enquiries'
  | 'orders'
  | 'create-order'
  | 'buyers'
  | 'articles'
  | 'pricing'
  | 'reports'
  | 'admins'

// Short labels for the compact bottom bar; the drawer nav keeps the full words.
const tabs: { key: AdminTabKey; label: string; icon: LucideIcon }[] = [
  { key: 'dashboard', label: 'Home', icon: LayoutDashboard },
  { key: 'enquiries', label: 'Enquiry', icon: ClipboardList },
  { key: 'orders', label: 'Orders', icon: ShoppingCart },
  { key: 'create-order', label: 'Create', icon: PlusCircle },
  { key: 'buyers', label: 'Buyers', icon: Users },
  { key: 'articles', label: 'Catalog', icon: Package },
  { key: 'pricing', label: 'Pricing', icon: IndianRupee },
  { key: 'reports', label: 'Reports', icon: BarChart3 },
  { key: 'admins', label: 'Admins', icon: ShieldCheck },
]

export default function AdminTabBar({
  active,
  onTabChange,
  visibleKeys,
}: {
  active: AdminTabKey
  onTabChange: (tab: AdminTabKey) => void
  /** When set, only these tab keys are rendered (permission-gated nav). */
  visibleKeys?: AdminTabKey[]
}) {
  const shown = visibleKeys
    ? tabs.filter((tab) => visibleKeys.includes(tab.key))
    : tabs

  // Keep the active tab visible: nudge it into view when the route changes.
  const activeRef = useRef<HTMLButtonElement | null>(null)
  useEffect(() => {
    const el = activeRef.current
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ inline: 'center', block: 'nearest' })
    }
  }, [active])

  return (
    <nav className="pb-safe flex flex-nowrap items-stretch overflow-x-auto overscroll-x-contain border-t border-selvedge bg-cloth [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {shown.map(({ key, label, icon: Icon }) => {
        const isActive = key === active
        return (
          <button
            key={key}
            ref={isActive ? activeRef : undefined}
            type="button"
            onClick={() => onTabChange(key)}
            aria-current={isActive ? 'page' : undefined}
            className={`relative flex min-w-[72px] shrink-0 flex-col items-center gap-1 whitespace-nowrap px-2 py-2.5 font-grotesk text-[11px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo/40 ${
              isActive ? 'text-indigo' : 'text-thread hover:text-ink-soft'
            }`}
          >
            <span
              className={`absolute inset-x-0 top-0 mx-auto h-0.5 w-8 rounded-full bg-indigo transition-opacity ${
                isActive ? 'opacity-100' : 'opacity-0'
              }`}
            />
            <Icon size={20} strokeWidth={isActive ? 2.25 : 1.75} />
            {label}
          </button>
        )
      })}
    </nav>
  )
}
