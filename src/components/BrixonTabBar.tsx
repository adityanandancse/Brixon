import { Search, Heart, ClipboardList, User } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

export type TabKey = 'search' | 'saved' | 'enquiries' | 'you'

const tabs: { key: TabKey; label: string; icon: LucideIcon }[] = [
  { key: 'search', label: 'Search', icon: Search },
  { key: 'saved', label: 'Saved', icon: Heart },
  { key: 'enquiries', label: 'Enquiries', icon: ClipboardList },
  { key: 'you', label: 'You', icon: User },
]

export default function BrixonTabBar({
  active,
  onTabChange,
}: {
  active: TabKey
  onTabChange: (tab: TabKey) => void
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
