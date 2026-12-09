import { useEffect, useRef, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { Check, Mail, ShieldCheck, Trash2, UserPlus, X } from 'lucide-react'
import AdminShell from '../../../components/AdminShell'
import Avatar from '../../../components/Avatar'
import InputField from '../../../components/InputField'
import PrimaryButton from '../../../components/PrimaryButton'
import GhostButton from '../../../components/GhostButton'
import IconButton from '../../../components/IconButton'
import RequireAdmin from '../../../lib/require-admin'
import { RequirePermission } from '../../../lib/require-permission'
import { supabase } from '../../../lib/supabase'
import { inviteAdmin } from '../../../lib/admin-api'
import type { AdminPermissionFlags } from '../../../lib/admin-api'

export const Route = createFileRoute('/admin/admins/')({
  component: AdminAdminsScreen,
})

function AdminAdminsScreen() {
  return (
    <RequireAdmin>
      <RequirePermission has={(p) => p.manage_admins} tab="admins" title="Admins">
        <AdminAdminsView />
      </RequirePermission>
    </RequireAdmin>
  )
}

// ---- SHAPES + CONSTANTS ----------------------------------------------------

interface AdminRow {
  id: string
  email: string | null
  name: string | null
  role: string | null
  is_owner: boolean
  permissions: AdminPermissionFlags
  created_at: string
  last_active_at: string | null
}

/** The nine permissions in display order, with their checklist labels. */
const PERMISSION_ITEMS: { key: keyof AdminPermissionFlags; label: string }[] = [
  { key: 'view_reports', label: 'View reports' },
  { key: 'manage_orders', label: 'Manage orders' },
  { key: 'manage_pricing', label: 'Manage pricing' },
  { key: 'manage_discounts', label: 'Manage discounts' },
  { key: 'manage_buyers', label: 'Manage buyers' },
  { key: 'edit_billing', label: 'Edit billing' },
  { key: 'manage_catalogue', label: 'Manage catalogue' },
  { key: 'manage_rm', label: 'Manage RM' },
  { key: 'manage_admins', label: 'Manage admins' },
]

const EMPTY_PERMISSIONS: AdminPermissionFlags = {
  view_reports: false,
  manage_orders: false,
  manage_pricing: false,
  manage_discounts: false,
  manage_buyers: false,
  edit_billing: false,
  manage_catalogue: false,
  manage_rm: false,
  manage_admins: false,
}

/** Turn the admin-management RPCs' coded errors into a readable line. */
function adminMgmtErrorMessage(raw: string): string {
  if (raw.includes('no_permission')) {
    return 'You do not have permission to manage admins.'
  }
  if (raw.includes('cannot_edit_owner')) {
    return 'The owner’s permissions can’t be changed here.'
  }
  if (raw.includes('cannot_remove_owner')) {
    return 'The owner account can’t be removed.'
  }
  if (raw.includes('cannot_edit_self')) {
    return 'You can’t change your own permissions.'
  }
  if (raw.includes('cannot_remove_self')) {
    return 'You can’t remove your own account.'
  }
  if (raw.includes('admin_not_found')) {
    return 'That admin was not found — the list may have changed.'
  }
  if (raw.includes('user_already_exists')) {
    return 'That email is already registered but couldn’t be linked. Please check the account.'
  }
  return 'Something went wrong. Please try again.'
}

// ---- MAIN VIEW -------------------------------------------------------------

function AdminAdminsView() {
  const [admins, setAdmins] = useState<AdminRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<AdminRow | null>(null)
  const [removingId, setRemovingId] = useState<string | null>(null)

  const refresh = async () => {
    setLoading(true)
    setError(null)
    try {
      const { data, error: rpcError } = await supabase.rpc('brixon_list_admins')
      if (rpcError) throw new Error(rpcError.message)
      setAdmins((data ?? []) as AdminRow[])
    } catch (err) {
      console.error('brixon_list_admins failed', err)
      setError('Couldn’t load admins. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void refresh()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const removeAdmin = async (admin: AdminRow) => {
    if (removingId) return
    const label = admin.name ?? admin.email ?? 'this admin'
    if (
      !window.confirm(
        `Remove ${label}? They’ll lose desk access immediately. This can’t be undone.`,
      )
    ) {
      return
    }
    setRemovingId(admin.id)
    setNotice(null)
    try {
      const { error: rpcError } = await supabase.rpc('brixon_remove_admin', {
        p_admin_id: admin.id,
      })
      if (rpcError) throw new Error(rpcError.message)
      setNotice(`${label} removed.`)
      await refresh()
    } catch (err) {
      console.error('brixon_remove_admin failed', err)
      setNotice(
        adminMgmtErrorMessage(err instanceof Error ? err.message : String(err)),
      )
    } finally {
      setRemovingId(null)
    }
  }

  return (
    <AdminShell
      eyebrow="Brixon Admin"
      title="Admins"
      activeTab="admins"
      rightSlot={
        <IconButton
          icon={<UserPlus size={20} />}
          ariaLabel="Add staff admin"
          variant="ghost"
          onClick={() => setAdding(true)}
        />
      }
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
            Admins · {loading ? '—' : admins.length}
          </h2>
          <div className="[&>button]:w-auto">
            <PrimaryButton onClick={() => setAdding(true)} icon={<UserPlus size={16} />}>
              Add staff
            </PrimaryButton>
          </div>
        </div>

        {notice ? (
          <p className="rounded-lg border border-selvedge bg-cloth px-3 py-2 font-grotesk text-sm text-ink-soft">
            {notice}
          </p>
        ) : null}

        {loading ? (
          <div className="py-16 text-center">
            <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
              Loading…
            </p>
          </div>
        ) : error ? (
          <div className="py-16 text-center">
            <p className="font-grotesk text-sm text-out">{error}</p>
          </div>
        ) : admins.length === 0 ? (
          <div className="py-16 text-center">
            <p className="font-grotesk text-sm text-thread">
              No admins yet. Add the first staff account.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {admins.map((admin) => (
              <AdminCard
                key={admin.id}
                admin={admin}
                busy={removingId === admin.id}
                onEdit={() => setEditing(admin)}
                onRemove={() => void removeAdmin(admin)}
              />
            ))}
          </div>
        )}
      </div>

      {adding ? (
        <AddStaffModal
          onClose={() => setAdding(false)}
          onDone={(msg) => {
            setNotice(msg)
            setAdding(false)
            void refresh()
          }}
        />
      ) : null}

      {editing ? (
        <EditPermissionsModal
          admin={editing}
          onClose={() => setEditing(null)}
          onSaved={(msg) => {
            setNotice(msg)
            setEditing(null)
            void refresh()
          }}
        />
      ) : null}
    </AdminShell>
  )
}

// ---- ADMIN CARD ------------------------------------------------------------

function AdminCard({
  admin,
  busy,
  onEdit,
  onRemove,
}: {
  admin: AdminRow
  busy: boolean
  onEdit: () => void
  onRemove: () => void
}) {
  const name = admin.name ?? 'Unnamed admin'
  return (
    <div className="space-y-3 rounded-xl border border-selvedge bg-cloth p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        {/* IDENTITY — avatar + name/badge/email; truncates rather than squeezing. */}
        <div className="flex min-w-0 items-center gap-3">
          <Avatar name={name} size="md" />
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
              <span className="min-w-0 max-w-full truncate font-fraunces text-base text-ink">
                {name}
              </span>
              {admin.is_owner ? (
                <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-orange/40 bg-orange/10 px-2 py-0.5 font-mono text-[10px] uppercase tracking-widest text-orange">
                  <ShieldCheck size={11} />
                  Owner
                </span>
              ) : (
                <span className="inline-flex shrink-0 whitespace-nowrap rounded-full border border-selvedge bg-paper px-2 py-0.5 font-mono text-[10px] uppercase tracking-widest text-thread">
                  {admin.role ?? 'staff'}
                </span>
              )}
            </div>
            <div className="truncate font-mono text-xs text-thread">
              {admin.email ?? '—'}
            </div>
          </div>
        </div>

        {/* ACTIONS — their own row on mobile; beside the identity from sm up. */}
        {!admin.is_owner ? (
          <div className="flex items-center gap-2 sm:flex-shrink-0">
            <button
              type="button"
              onClick={onEdit}
              disabled={busy}
              className="min-h-[44px] flex-1 whitespace-nowrap rounded-lg border border-selvedge bg-paper px-3 py-2 font-mono text-xs uppercase tracking-widest text-ink-soft transition hover:bg-indigo-wash disabled:cursor-not-allowed disabled:opacity-40 sm:flex-none"
            >
              Edit permissions
            </button>
            <button
              type="button"
              onClick={onRemove}
              disabled={busy}
              aria-label="Remove admin"
              className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-lg border border-selvedge bg-paper text-out transition hover:bg-out/10 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Trash2 size={15} />
            </button>
          </div>
        ) : null}
      </div>

      <PermissionChips permissions={admin.permissions} isOwner={admin.is_owner} />
    </div>
  )
}

/** Compact view of the nine permissions — granted ones are highlighted. */
function PermissionChips({
  permissions,
  isOwner,
}: {
  permissions: AdminPermissionFlags
  isOwner: boolean
}) {
  if (isOwner) {
    return (
      <p className="font-grotesk text-xs text-thread">
        Full access — the owner holds every permission.
      </p>
    )
  }
  return (
    <div className="flex flex-wrap gap-1.5">
      {PERMISSION_ITEMS.map(({ key, label }) => {
        const on = permissions[key]
        return (
          <span
            key={key}
            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] uppercase tracking-widest ${
              on
                ? 'border-indigo/30 bg-indigo-wash text-indigo'
                : 'border-selvedge bg-paper text-thread/60'
            }`}
          >
            {on ? <Check size={10} /> : null}
            {label}
          </span>
        )
      })}
    </div>
  )
}

// ---- PERMISSION CHECKLIST --------------------------------------------------

function PermissionChecklist({
  value,
  onChange,
  disabled,
}: {
  value: AdminPermissionFlags
  onChange: (next: AdminPermissionFlags) => void
  disabled?: boolean
}) {
  return (
    <fieldset className="space-y-1" disabled={disabled}>
      <legend className="mb-2 font-mono text-[11px] uppercase tracking-widest text-thread">
        Permissions
      </legend>
      <div className="divide-y divide-selvedge rounded-lg border border-selvedge bg-paper">
        {PERMISSION_ITEMS.map(({ key, label }) => (
          <label
            key={key}
            className="flex cursor-pointer items-center gap-3 px-3 py-2.5"
          >
            <input
              type="checkbox"
              checked={value[key]}
              onChange={(e) => onChange({ ...value, [key]: e.target.checked })}
              className="h-4 w-4 flex-shrink-0 accent-indigo"
            />
            <span className="font-grotesk text-sm text-ink">{label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

// ---- ADD STAFF MODAL -------------------------------------------------------

function AddStaffModal({
  onClose,
  onDone,
}: {
  onClose: () => void
  onDone: (message: string) => void
}) {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [permissions, setPermissions] =
    useState<AdminPermissionFlags>(EMPTY_PERMISSIONS)
  const [saving, setSaving] = useState(false)
  // Synchronous lock: `saving` state flips only on re-render, so a fast
  // double-click can pass `if (saving)` twice and fire two invites, minting
  // two tokens (the second invalidates the first email's link). The ref blocks
  // the second call in the same tick, before React re-renders.
  const savingRef = useRef(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async () => {
    if (savingRef.current) return
    savingRef.current = true
    setError(null)

    const cleanName = name.trim()
    const cleanEmail = email.trim()
    if (!cleanName) {
      setError('Name is required.')
      savingRef.current = false
      return
    }
    if (!cleanEmail) {
      setError('Email is required.')
      savingRef.current = false
      return
    }

    setSaving(true)
    try {
      await inviteAdmin({ email: cleanEmail, name: cleanName, permissions })
      onDone('Invitation sent — they’ll set their password by email.')
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err)
      // The Worker returns its own readable errors (e.g. 'valid email
      // required'); fall back to the shared mapping for coded ones.
      setError(
        raw.includes('_') && !raw.includes(' ')
          ? adminMgmtErrorMessage(raw)
          : raw,
      )
      setSaving(false)
      savingRef.current = false
    }
  }

  return (
    <ModalShell title="Add staff admin" subtitle="New desk account" onClose={onClose} busy={saving}>
      <div className="space-y-5 overflow-y-auto px-5 py-5">
        <div className="space-y-3">
          <InputField
            label="Name"
            value={name}
            onChange={setName}
            placeholder="Rahul Mehta"
          />
          <InputField
            label="Email"
            type="email"
            value={email}
            onChange={setEmail}
            placeholder="staff@brixonitaly.com"
            leadingIcon={<Mail size={18} />}
          />
        </div>

        <PermissionChecklist
          value={permissions}
          onChange={setPermissions}
          disabled={saving}
        />

        <p className="font-grotesk text-xs text-thread">
          The staff member receives an email to set their password. They can only
          see the sections you tick here.
        </p>

        {error ? (
          <p className="font-grotesk text-sm text-out">{error}</p>
        ) : null}
      </div>

      <div className="flex items-center gap-3 border-t border-selvedge px-5 py-4 [&>*]:flex-1 [&_button]:w-full">
        <GhostButton onClick={onClose} disabled={saving}>
          Cancel
        </GhostButton>
        <PrimaryButton onClick={() => void submit()} disabled={saving}>
          {saving ? 'Sending…' : 'Send invitation'}
        </PrimaryButton>
      </div>
    </ModalShell>
  )
}

// ---- EDIT PERMISSIONS MODAL ------------------------------------------------

function EditPermissionsModal({
  admin,
  onClose,
  onSaved,
}: {
  admin: AdminRow
  onClose: () => void
  onSaved: (message: string) => void
}) {
  const [permissions, setPermissions] = useState<AdminPermissionFlags>({
    ...EMPTY_PERMISSIONS,
    ...admin.permissions,
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const save = async () => {
    if (saving) return
    setSaving(true)
    setError(null)
    try {
      const { error: rpcError } = await supabase.rpc(
        'brixon_update_admin_permissions',
        {
          p_admin_id: admin.id,
          p_permissions: permissions,
        },
      )
      if (rpcError) throw new Error(rpcError.message)
      onSaved(`Permissions updated for ${admin.name ?? admin.email ?? 'admin'}.`)
    } catch (err) {
      console.error('brixon_update_admin_permissions failed', err)
      setError(
        adminMgmtErrorMessage(err instanceof Error ? err.message : String(err)),
      )
      setSaving(false)
    }
  }

  return (
    <ModalShell
      title="Edit permissions"
      subtitle={admin.name ?? admin.email ?? 'Admin'}
      onClose={onClose}
      busy={saving}
    >
      <div className="space-y-5 overflow-y-auto px-5 py-5">
        <PermissionChecklist
          value={permissions}
          onChange={setPermissions}
          disabled={saving}
        />

        {error ? (
          <p className="font-grotesk text-sm text-out">{error}</p>
        ) : null}
      </div>

      <div className="flex items-center gap-3 border-t border-selvedge px-5 py-4 [&>*]:flex-1 [&_button]:w-full">
        <GhostButton onClick={onClose} disabled={saving}>
          Cancel
        </GhostButton>
        <PrimaryButton onClick={() => void save()} disabled={saving} icon={<Check size={18} />}>
          {saving ? 'Saving…' : 'Save permissions'}
        </PrimaryButton>
      </div>
    </ModalShell>
  )
}

// ---- SHARED MODAL CHROME ---------------------------------------------------

function ModalShell({
  title,
  subtitle,
  busy,
  onClose,
  children,
}: {
  title: string
  subtitle: string
  busy: boolean
  onClose: () => void
  children: React.ReactNode
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <button
        type="button"
        aria-label="Cancel"
        onClick={() => (busy ? undefined : onClose())}
        className="absolute inset-0 bg-ink/40"
      />
      <div className="relative z-10 flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl border border-selvedge bg-paper shadow-xl sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-selvedge px-5 py-4">
          <div>
            <h2 className="font-fraunces text-lg text-ink">{title}</h2>
            <div className="mt-0.5 font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
              {subtitle}
            </div>
          </div>
          <IconButton
            icon={<X size={18} />}
            ariaLabel="Cancel"
            variant="ghost"
            onClick={onClose}
            disabled={busy}
          />
        </div>
        {children}
      </div>
    </div>
  )
}
