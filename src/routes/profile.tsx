import { useEffect, useState } from 'react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { Check } from 'lucide-react'
import BuyerShell from '../components/BuyerShell'
import Avatar from '../components/Avatar'
import Toggle from '../components/Toggle'
import GhostButton from '../components/GhostButton'
import RelationshipManagerCard from '../components/RelationshipManagerCard'
import RequireBuyer from '../lib/require-buyer'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'

export const Route = createFileRoute('/profile')({ component: ProfileScreen })

const APP_VERSION = '2.0.0 · build 1'

type Units = 'metres' | 'yards'

interface BuyerRow {
  party_name: string | null
  fto_party_no: string | null
  linked_rep_id: string | null
}

function ProfileScreen() {
  return (
    <RequireBuyer>
      <ProfileView />
    </RequireBuyer>
  )
}

function ProfileView() {
  const navigate = useNavigate()
  const { identity, signOut, user } = useAuth()
  const buyerId = identity?.kind === 'buyer' ? identity.buyerId : null

  const [buyer, setBuyer] = useState<BuyerRow | null>(null)
  const [repName, setRepName] = useState<string | null>(null)
  const [units, setUnits] = useState<Units>('metres')
  const [pushEnabled, setPushEnabled] = useState(true)

  useEffect(() => {
    if (!buyerId) return
    let active = true

    const load = async () => {
      const { data: buyerRow } = await supabase
        .from('brixon_buyers')
        .select('party_name, fto_party_no, linked_rep_id')
        .eq('id', buyerId)
        .maybeSingle()

      if (!active) return
      const row = (buyerRow ?? null) as BuyerRow | null
      setBuyer(row)

      if (row?.linked_rep_id) {
        const { data: rep } = await supabase
          .from('brixon_admins')
          .select('name')
          .eq('id', row.linked_rep_id)
          .maybeSingle()
        if (active && rep) setRepName((rep.name as string) ?? null)
      }

      // Settings may not exist yet — fall back to defaults until first change.
      const { data: settings } = await supabase
        .from('brixon_buyer_settings')
        .select('units, push_enabled')
        .eq('buyer_id', buyerId)
        .maybeSingle()
      if (active && settings) {
        setUnits((settings.units as Units) ?? 'metres')
        setPushEnabled((settings.push_enabled as boolean) ?? true)
      }
    }

    void load()
    return () => {
      active = false
    }
  }, [buyerId])

  // Upsert the buyer's own settings row (RLS-scoped by buyer_id).
  const saveSettings = (next: { units: Units; pushEnabled: boolean }) => {
    if (!buyerId) return
    void supabase.from('brixon_buyer_settings').upsert(
      {
        buyer_id: buyerId,
        units: next.units,
        push_enabled: next.pushEnabled,
      },
      { onConflict: 'buyer_id' },
    )
  }

  const onPushChange = (next: boolean) => {
    // Stores the preference; native push delivery is wired in Phase 12.
    setPushEnabled(next)
    saveSettings({ units, pushEnabled: next })
  }

  const onUnitsChange = (next: Units) => {
    setUnits(next)
    saveSettings({ units: next, pushEnabled })
  }

  const handleSignOut = async () => {
    await signOut()
    void navigate({ to: '/login' })
  }

  const partyName = buyer?.party_name ?? 'Brixon buyer'
  const partyNo = buyer?.fto_party_no ?? '—'
  const contactEmail = user?.email ?? '—'

  return (
    <BuyerShell eyebrow="ACCOUNT" title="You" activeTab="you">
      <div className="space-y-10">
        {/* IDENTITY */}
        <section className="flex items-center gap-4">
          <Avatar name={partyName} size="lg" />
          <div className="min-w-0">
            <div className="truncate font-fraunces text-2xl text-ink">
              {partyName}
            </div>
            <div className="mt-0.5 font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
              Party {partyNo}
            </div>
          </div>
        </section>

        {/* ACCOUNT — mill-ticket label / value */}
        <section className="space-y-4 border-t border-selvedge pt-8">
          <h2 className="font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
            Account
          </h2>
          <dl className="border-t border-selvedge">
            <DetailRow label="Party account" value={partyNo} />
            <DetailRow label="Contact email" value={contactEmail} />
            <DetailRow label="Linked rep" value={repName ?? '—'} prose />
          </dl>
        </section>

        {/* PREFERENCES */}
        <section className="space-y-4 border-t border-selvedge pt-8">
          <h2 className="font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
            Preferences
          </h2>
          <div className="border-t border-selvedge">
            <div className="flex items-center justify-between gap-4 border-b border-selvedge py-3">
              <span className="font-grotesk text-sm text-ink">
                Push notifications
              </span>
              <Toggle
                on={pushEnabled}
                onChange={onPushChange}
                ariaLabel="Toggle push notifications"
              />
            </div>

            <div className="flex items-center justify-between gap-4 border-b border-selvedge py-3">
              <span className="font-grotesk text-sm text-ink">Units</span>
              <div className="inline-flex overflow-hidden rounded-lg border border-selvedge">
                {(['metres', 'yards'] as Units[]).map((u) => (
                  <button
                    key={u}
                    type="button"
                    onClick={() => onUnitsChange(u)}
                    className={`px-3 py-1.5 font-mono text-xs capitalize transition ${
                      units === u
                        ? 'bg-indigo text-cloth'
                        : 'bg-cloth text-ink-soft hover:bg-indigo-wash'
                    }`}
                  >
                    {u}
                  </button>
                ))}
              </div>
            </div>

            {/* Offline caching lands in a later phase; static indicator for now. */}
            <div className="flex items-center justify-between gap-4 border-b border-selvedge py-3">
              <span className="font-grotesk text-sm text-ink">
                Offline catalogue
              </span>
              <span className="inline-flex items-center gap-1.5 font-mono text-xs text-avail">
                <Check size={14} />
                Cached
              </span>
            </div>

            <div className="flex items-center justify-between gap-4 border-b border-selvedge py-3">
              <span className="font-grotesk text-sm text-ink">App version</span>
              <span className="font-mono text-xs text-ink">{APP_VERSION}</span>
            </div>
          </div>
        </section>

        {/* RELATIONSHIP MANAGER — global desk contact */}
        <RelationshipManagerCard />

        {/* SIGN OUT — a considered, secondary action */}
        <div className="border-t border-selvedge pt-8 [&>button]:w-full">
          <GhostButton onClick={() => void handleSignOut()}>
            Sign out
          </GhostButton>
        </div>
      </div>
    </BuyerShell>
  )
}

function DetailRow({
  label,
  value,
  prose,
}: {
  label: string
  value: string
  prose?: boolean
}) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-selvedge py-3">
      <dt className="font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
        {label}
      </dt>
      <dd
        className={`min-w-0 text-right text-sm text-ink [overflow-wrap:anywhere] ${
          prose ? 'font-grotesk' : 'font-mono'
        }`}
      >
        {value}
      </dd>
    </div>
  )
}
