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
    <nav className="pb-safe flex items-stretch border-t border-selvedge bg-cloth">
      {tabs.map(({ key, label, icon: Icon }) => {
        const isActive = key === active
        return (
          <button
            key={key}
            type="button"
            onClick={() => onTabChange(key)}
            aria-current={isActive ? 'page' : undefined}
            className={`relative flex flex-1 flex-col items-center gap-1 py-2.5 font-grotesk text-[11px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo/40 ${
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
