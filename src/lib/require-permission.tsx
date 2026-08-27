import type { ReactNode } from 'react'
import { Lock } from 'lucide-react'
import AdminShell from '../components/AdminShell'
import type { AdminTabKey } from '../components/AdminTabBar'
import { useAdminPermissions } from './admin-permissions'
import type { AdminPermissions } from './admin-permissions'

/**
 * Route-level permission gate for admin sections. Renders the section only if
 * `has(permissions)` is true; otherwise it shows a calm "no access" message
 * inside the admin chrome (so the desk keeps its nav). While permissions load,
 * it shows a quiet loader rather than flashing either state.
 *
 * This is the defence layer: even a direct URL to a gated screen resolves to
 * the access message when the permission is missing.
 */
export function RequirePermission({
  has,
  tab,
  title,
  eyebrow = 'Brixon Admin',
  children,
}: {
  has: (permissions: AdminPermissions) => boolean
  tab: AdminTabKey
  title: string
  eyebrow?: string
  children: ReactNode
}) {
  const permissions = useAdminPermissions()

  if (permissions.loading) {
    return (
      <AdminShell eyebrow={eyebrow} title={title} activeTab={tab}>
        <div className="py-24 text-center">
          <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
            Loading…
          </p>
        </div>
      </AdminShell>
    )
  }

  if (!has(permissions)) {
    return (
      <AdminShell eyebrow={eyebrow} title={title} activeTab={tab}>
        <NoAccess />
      </AdminShell>
    )
  }

  return <>{children}</>
}

/** The shared, calm "you can't see this section" panel. */
function NoAccess() {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-24 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-indigo-wash text-indigo">
        <Lock size={22} />
      </div>
      <h2 className="font-fraunces text-xl text-ink">
        You don’t have access to this section
      </h2>
      <p className="max-w-sm font-grotesk text-sm text-thread">
        Your account doesn’t include permission for this area. Ask an owner to
        grant access if you need it.
      </p>
    </div>
  )
}
