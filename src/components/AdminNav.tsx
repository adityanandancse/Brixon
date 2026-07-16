import { useNavigate } from '@tanstack/react-router'
import { ClipboardList, LayoutDashboard, Package, Users } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

export type AdminNavKey = 'dashboard' | 'enquiries' | 'buyers' | 'articles'

type LiveTo = '/admin' | '/admin/enquiries' | '/admin/buyers' | '/admin/articles'

interface NavItem {
  key: AdminNavKey
  label: string
  icon: LucideIcon
  to?: LiveTo
}

// Any item without a `to` renders disabled until its route lands.
const items: NavItem[] = [
  { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, to: '/admin' },
  {
    key: 'enquiries',
    label: 'Enquiries',
    icon: ClipboardList,
    to: '/admin/enquiries',
  },
  { key: 'buyers', label: 'Buyers', icon: Users, to: '/admin/buyers' },
  { key: 'articles', label: 'Articles', icon: Package, to: '/admin/articles' },
]

export default function AdminNav({ active }: { active: AdminNavKey }) {
  const navigate = useNavigate()

  return (
    <nav className="flex flex-wrap gap-1 rounded-xl border border-selvedge bg-cloth p-1">
      {items.map(({ key, label, icon: Icon, to }) => {
        const isActive = key === active
        return (
          <button
            key={key}
            type="button"
            disabled={!to}
            aria-current={isActive ? 'page' : undefined}
            onClick={to ? () => void navigate({ to }) : undefined}
            className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 font-grotesk text-sm transition ${
              isActive
                ? 'bg-indigo text-cloth'
                : to
                  ? 'text-ink-soft hover:bg-indigo-wash'
                  : 'cursor-default text-thread'
            }`}
          >
            <Icon size={16} strokeWidth={isActive ? 2.25 : 1.75} />
            {label}
          </button>
        )
      })}
    </nav>
  )
}
