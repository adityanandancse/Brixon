import { useEffect, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { Mail } from 'lucide-react'
import AdminShell from '../../../components/AdminShell'
import Avatar from '../../../components/Avatar'
import InputField from '../../../components/InputField'
import PrimaryButton from '../../../components/PrimaryButton'
import RequireAdmin from '../../../lib/require-admin'
import { supabase } from '../../../lib/supabase'
import {
  forceReset,
  inviteBuyer,
  listBuyers,
  reactivateBuyer,
  suspendBuyer,
} from '../../../lib/admin-api'
import type { Buyer } from '../../../lib/admin-api'

export const Route = createFileRoute('/admin/buyers/')({
  component: AdminBuyersScreen,
})

function AdminBuyersScreen() {
  return (
    <RequireAdmin>
      <AdminBuyersView />
    </RequireAdmin>
  )
}

const STATUS_META: Record<string, { label: string; dot: string }> = {
  active: { label: 'Active', dot: 'bg-avail' },
  invited: { label: 'Invited', dot: 'bg-indigo' },
  suspended: { label: 'Suspended', dot: 'bg-out' },
}

function BuyerStatusBadge({ status }: { status: string }) {
  const meta = STATUS_META[status] ?? { label: status, dot: 'bg-thread' }
  return (
    <span className="inline-flex items-center gap-1.5 font-grotesk text-xs text-ink-soft">
      <span className={`h-2 w-2 rounded-full ${meta.dot}`} />
      {meta.label}
    </span>
  )
}

function AdminBuyersView() {
  const [buyers, setBuyers] = useState<Buyer[]>([])
  const [counts, setCounts] = useState<Record<string, number>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  // Invite form
  const [partyNo, setPartyNo] = useState('')
  const [partyName, setPartyName] = useState('')
  const [email, setEmail] = useState('')
  const [inviting, setInviting] = useState(false)
  const [inviteMsg, setInviteMsg] = useState<string | null>(null)
  const [inviteError, setInviteError] = useState<string | null>(null)

  const refresh = async () => {
    setLoading(true)
    setError(null)
    try {
      const list = await listBuyers()
      setBuyers(list)
      // Best-effort enquiry counts (admin RLS read); never blocks the list.
      const { data } = await supabase
        .from('brixon_enquiries')
        .select('buyer_id')
      const map: Record<string, number> = {}
      for (const row of (data ?? []) as { buyer_id: string }[]) {
        map[row.buyer_id] = (map[row.buyer_id] ?? 0) + 1
      }
      setCounts(map)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load buyers.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void refresh()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const runAction = async (
    buyer: Buyer,
    action: (id: string) => Promise<void>,
    successText: string,
  ) => {
    setBusyId(buyer.id)
    setNotice(null)
    try {
      await action(buyer.id)
      setNotice(successText)
      await refresh()
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Action failed.')
    } finally {
      setBusyId(null)
    }
  }

  const doInvite = async () => {
    if (inviting) return
    setInviteMsg(null)
    setInviteError(null)

    const cleanEmail = email.trim()
    const cleanNo = partyNo.trim()
    const cleanName = partyName.trim()
    if (!cleanNo || !cleanName || !cleanEmail) {
      setInviteError('Party number, party name and email are all required.')
      return
    }

    setInviting(true)
    try {
      await inviteBuyer({
        email: cleanEmail,
        fto_party_no: cleanNo,
        party_name: cleanName,
      })
      setInviteMsg(`Invite sent to ${cleanEmail}.`)
      setPartyNo('')
      setPartyName('')
      setEmail('')
      await refresh()
    } catch (err) {
      setInviteError(err instanceof Error ? err.message : 'Invite failed.')
    } finally {
      setInviting(false)
    }
  }

  return (
    <AdminShell eyebrow="Brixon Admin" title="Buyers" activeTab="buyers">
      <div className="space-y-6">
        <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
          {/* BUYERS LIST */}
          <div className="space-y-3">
            <h2 className="font-mono text-xs uppercase tracking-widest text-thread">
              Buyers · {loading ? '—' : buyers.length}
            </h2>

            {notice ? (
              <p className="rounded-lg border border-selvedge bg-cloth px-3 py-2 font-grotesk text-sm text-ink-soft">
                {notice}
              </p>
            ) : null}

            {loading ? (
              <p className="font-mono text-xs uppercase tracking-widest text-thread">
                Loading…
              </p>
            ) : error ? (
              <p className="rounded-xl border border-selvedge bg-cloth px-4 py-6 text-center font-grotesk text-sm text-out">
                {error}
              </p>
            ) : buyers.length === 0 ? (
              <p className="rounded-xl border border-dashed border-selvedge bg-cloth px-4 py-10 text-center font-grotesk text-sm text-thread">
                No buyers yet. Send the first invite.
              </p>
            ) : (
              buyers.map((buyer) => {
                const expanded = expandedId === buyer.id
                const busy = busyId === buyer.id
                const name = buyer.party_name ?? 'Unnamed party'
                return (
                  <div
                    key={buyer.id}
                    className="rounded-xl border border-selvedge bg-cloth"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedId(expanded ? null : buyer.id)
                      }
                      className="flex w-full items-center gap-3 p-4 text-left"
                    >
                      <Avatar name={name} size="md" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-fraunces text-base text-ink">
                          {name}
                        </div>
                        <div className="font-mono text-xs text-thread">
                          PTY-{buyer.fto_party_no ?? '—'} ·{' '}
                          {counts[buyer.id] ?? 0}{' '}
                          {(counts[buyer.id] ?? 0) === 1
                            ? 'enquiry'
                            : 'enquiries'}
                        </div>
                      </div>
                      <BuyerStatusBadge status={buyer.status} />
                    </button>

                    {expanded ? (
                      <div className="flex flex-wrap gap-2 border-t border-selvedge px-4 py-3">
                        {buyer.status === 'active' ? (
                          <ActionButton
                            disabled={busy}
                            onClick={() =>
                              void runAction(
                                buyer,
                                suspendBuyer,
                                `${name} suspended.`,
                              )
                            }
                          >
                            Suspend
                          </ActionButton>
                        ) : null}
                        {buyer.status === 'suspended' ? (
                          <ActionButton
                            disabled={busy}
                            onClick={() =>
                              void runAction(
                                buyer,
                                reactivateBuyer,
                                `${name} reactivated.`,
                              )
                            }
                          >
                            Reactivate
                          </ActionButton>
                        ) : null}
                        {buyer.status === 'invited' ? (
                          <ActionButton
                            disabled={busy}
                            onClick={() =>
                              void runAction(
                                buyer,
                                suspendBuyer,
                                `${name} suspended.`,
                              )
                            }
                          >
                            Suspend
                          </ActionButton>
                        ) : null}
                        <ActionButton
                          disabled={busy}
                          onClick={() =>
                            void runAction(
                              buyer,
                              forceReset,
                              `Password reset email sent to ${name}.`,
                            )
                          }
                        >
                          Force reset
                        </ActionButton>
                      </div>
                    ) : null}
                  </div>
                )
              })
            )}
          </div>

          {/* INVITE PANEL */}
          <div className="space-y-4 rounded-xl border border-selvedge bg-cloth p-5">
            <h2 className="font-mono text-xs uppercase tracking-widest text-thread">
              New buyer
            </h2>

            <div className="space-y-3">
              <div className="font-mono text-[11px] uppercase tracking-widest text-thread">
                Link to FTO party
              </div>
              {/* A live FTO party autocomplete is a later enhancement; for now
                  the desk types the party number and display name directly. */}
              <InputField
                label="Party number"
                value={partyNo}
                onChange={setPartyNo}
                placeholder="P051"
              />
              <InputField
                label="Party name"
                value={partyName}
                onChange={setPartyName}
                placeholder="Kapoor Textiles"
              />
            </div>

            <div className="space-y-3">
              <div className="font-mono text-[11px] uppercase tracking-widest text-thread">
                Contact email · invite link
              </div>
              <InputField
                label="Email"
                type="email"
                value={email}
                onChange={setEmail}
                placeholder="buyer@house.com"
                leadingIcon={<Mail size={18} />}
              />
            </div>

            {inviteError ? (
              <p className="font-grotesk text-sm text-out">{inviteError}</p>
            ) : null}
            {inviteMsg ? (
              <p className="font-grotesk text-sm text-avail">{inviteMsg}</p>
            ) : null}

            <div className="[&>button]:w-full">
              <PrimaryButton
                onClick={() => void doInvite()}
                disabled={inviting}
              >
                {inviting ? 'Sending…' : 'Send invite'}
              </PrimaryButton>
            </div>
          </div>
        </div>
      </div>
    </AdminShell>
  )
}

function ActionButton({
  children,
  onClick,
  disabled,
}: {
  children: string
  onClick: () => void
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="rounded-lg border border-selvedge bg-paper px-3 py-1.5 font-mono text-xs uppercase tracking-widest text-ink-soft transition hover:bg-indigo-wash disabled:cursor-not-allowed disabled:opacity-40"
    >
      {children}
    </button>
  )
}
