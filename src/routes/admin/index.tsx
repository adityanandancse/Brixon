import { useEffect, useMemo, useState } from 'react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import {
  BarChart3,
  IndianRupee,
  PlusCircle,
  ShieldCheck,
  ShoppingCart,
} from 'lucide-react'
import AdminShell from '../../components/AdminShell'
import EnquiryStatusBadge from '../../components/EnquiryStatusBadge'
import RequireAdmin from '../../lib/require-admin'
import { useAdminPermissions } from '../../lib/admin-permissions'
import { navigateToPath } from '../../lib/nav'
import { fetchAdminEnquiries } from '../../lib/admin-enquiries'
import type { AdminEnquiry } from '../../lib/admin-enquiries'

export const Route = createFileRoute('/admin/')({ component: AdminDashboardScreen })

const OPEN_STATUSES = new Set(['new', 'review', 'quoted'])

function AdminDashboardScreen() {
  return (
    <RequireAdmin>
      <AdminDashboardView />
    </RequireAdmin>
  )
}

function AdminDashboardView() {
  const navigate = useNavigate()
  const permissions = useAdminPermissions()
  const [enquiries, setEnquiries] = useState<AdminEnquiry[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError(null)
    fetchAdminEnquiries()
      .then((rows) => {
        if (!active) return
        setEnquiries(rows)
        setLoading(false)
      })
      .catch(() => {
        if (!active) return
        setError("Couldn't load the desk. Please try again.")
        setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  const kpis = useMemo(() => {
    const open = enquiries.filter((e) => OPEN_STATUSES.has(e.status))
    return {
      newCount: enquiries.filter((e) => e.status === 'new').length,
      awaitingQuote: enquiries.filter(
        (e) => e.status === 'new' || e.status === 'review',
      ).length,
      openMetres: open.reduce((sum, e) => sum + e.totalMetres, 0),
      openParties: new Set(open.map((e) => e.buyer_id)).size,
    }
  }, [enquiries])

  const newest = enquiries.slice(0, 6)

  const openEnquiry = (id: string) =>
    navigateToPath(navigate, '/admin/enquiries/$id', { id })

  // Quick-link cards — each shown only if the admin holds its permission, so
  // the dashboard surfaces exactly the sections this admin can reach.
  const quickLinks = [
    {
      key: 'orders' as const,
      show: permissions.manage_orders,
      to: '/admin/orders' as const,
      icon: ShoppingCart,
      title: 'Orders',
      sub: 'Review · hold, reject or accept Brixon orders',
    },
    {
      key: 'create-order' as const,
      show: permissions.manage_orders,
      to: '/admin/create-order' as const,
      icon: PlusCircle,
      title: 'Create order',
      sub: 'Place a phone or WhatsApp order for a client',
    },
    {
      key: 'pricing' as const,
      show: permissions.manage_pricing,
      to: '/admin/pricing' as const,
      icon: IndianRupee,
      title: 'Pricing',
      sub: 'Price bands · apply wholesale prices by article range',
    },
    {
      key: 'reports' as const,
      show: permissions.view_reports,
      to: '/admin/reports' as const,
      icon: BarChart3,
      title: 'Reports',
      sub: 'Sales · articles · buyers · catalogue analytics',
    },
    {
      key: 'admins' as const,
      show: permissions.manage_admins,
      to: '/admin/admins' as const,
      icon: ShieldCheck,
      title: 'Admins',
      sub: 'Staff accounts · invite and set permissions',
    },
  ].filter((link) => link.show)

  return (
    <AdminShell eyebrow="Brixon Admin" title="Today at the desk" activeTab="dashboard">
      <div className="space-y-6">
        {error ? (
          <p className="rounded-xl border border-selvedge bg-cloth px-4 py-6 text-center font-grotesk text-sm text-out">
            {error}
          </p>
        ) : (
          <>
            {/* KPI CARDS */}
            <div className="grid gap-4 sm:grid-cols-3">
              <KpiCard
                label="New enquiries"
                value={loading ? '—' : String(kpis.newCount)}
                sub="Awaiting a first look"
              />
              <KpiCard
                label="Awaiting quote"
                value={loading ? '—' : String(kpis.awaitingQuote)}
                sub="New + in review"
              />
              <KpiCard
                label="In enquiry"
                value={loading ? '—' : `${kpis.openMetres.toFixed(1)} m`}
                sub={`Across ${kpis.openParties} ${
                  kpis.openParties === 1 ? 'party' : 'parties'
                }`}
              />
            </div>

            {/* QUICK LINKS — only the sections this admin can reach */}
            {quickLinks.length > 0 ? (
              <div className="grid gap-4 sm:grid-cols-2">
                {quickLinks.map(({ key, to, icon: Icon, title, sub }) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => void navigate({ to })}
                    className="flex w-full items-center gap-3 rounded-xl border border-selvedge bg-cloth px-4 py-3.5 text-left transition hover:bg-indigo-wash"
                  >
                    <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-indigo-wash text-indigo">
                      <Icon size={18} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-fraunces text-base text-ink">
                        {title}
                      </span>
                      <span className="block font-grotesk text-xs text-thread">
                        {sub}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            ) : null}

            {/* NEWEST ENQUIRIES */}
            <section className="space-y-3">
              <h2 className="font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
                Newest enquiries
              </h2>

              <div className="overflow-hidden rounded-xl border border-selvedge bg-cloth">
                <div className="grid grid-cols-[1fr_2fr_1fr_1.2fr] gap-3 border-b border-selvedge px-4 py-2 font-mono text-[11px] uppercase tracking-widest text-thread">
                  <span>Ref</span>
                  <span>Party</span>
                  <span className="text-right">Length</span>
                  <span className="text-right">Status</span>
                </div>

                {loading ? (
                  <div className="px-4 py-6 font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
                    Loading…
                  </div>
                ) : newest.length === 0 ? (
                  <div className="px-4 py-6 font-grotesk text-sm text-thread">
                    No enquiries yet.
                  </div>
                ) : (
                  newest.map((enquiry) => (
                    <button
                      key={enquiry.id}
                      type="button"
                      onClick={() => openEnquiry(enquiry.id)}
                      className="grid w-full grid-cols-[1fr_2fr_1fr_1.2fr] items-center gap-3 border-b border-selvedge px-4 py-3 text-left transition last:border-b-0 hover:bg-indigo-wash"
                    >
                      <span className="font-mono text-sm font-bold text-ink">
                        {enquiry.enquiry_ref}
                      </span>
                      <span className="min-w-0 truncate font-grotesk text-sm text-ink">
                        {enquiry.party_name}
                        <span className="text-thread">
                          {' '}
                          · {enquiry.articleCount} art.
                        </span>
                      </span>
                      <span className="text-right font-mono text-sm text-ink">
                        {enquiry.totalMetres.toFixed(1)} m
                      </span>
                      <span className="flex justify-end">
                        <EnquiryStatusBadge status={enquiry.status} />
                      </span>
                    </button>
                  ))
                )}
              </div>
            </section>
          </>
        )}
      </div>
    </AdminShell>
  )
}

function KpiCard({
  label,
  value,
  sub,
}: {
  label: string
  value: string
  sub: string
}) {
  return (
    <div className="rounded-xl border border-selvedge bg-cloth p-5">
      <div className="font-mono text-[11px] uppercase tracking-widest text-thread">
        {label}
      </div>
      <div className="mt-2 font-mono text-4xl text-ink">{value}</div>
      <div className="mt-1 font-grotesk text-xs text-thread">{sub}</div>
    </div>
  )
}
