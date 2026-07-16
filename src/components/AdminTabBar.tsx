import { ClipboardList, LayoutDashboard, Package, Users } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

export type AdminTabKey = 'dashboard' | 'enquiries' | 'buyers' | 'articles'

const tabs: { key: AdminTabKey; label: string; icon: LucideIcon }[] = [
  { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { key: 'enquiries', label: 'Enquiries', icon: ClipboardList },
  { key: 'buyers', label: 'Buyers', icon: Users },
  { key: 'articles', label: 'Catalogue', icon: Package },
]

export default function AdminTabBar({
  active,
  onTabChange,
}: {
  active: AdminTabKey
  onTabChange: (tab: AdminTabKey) => void
}) {
  return (
    <nav className="flex items-stretch border-t border-selvedge bg-cloth">
      {tabs.map(({ key, label, icon: Icon }) => {
        const isActive = key === active
        return (
          <button
            key={key}
            type="button"
            onClick={() => onTabChange(key)}
            aria-current={isActive ? 'page' : undefined}
            className={`flex flex-1 flex-col items-center gap-1 py-2.5 font-grotesk text-[11px] ${
              isActive ? 'text-indigo' : 'text-thread'
            }`}
          >
            <Icon size={20} strokeWidth={isActive ? 2.25 : 1.75} />
            {label}
          </button>
        )
      })}
    </nav>
  )
}
