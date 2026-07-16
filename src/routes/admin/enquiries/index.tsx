import { useEffect, useMemo, useState } from 'react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import AdminShell from '../../../components/AdminShell'
import EnquiryStatusBadge from '../../../components/EnquiryStatusBadge'
import RequireAdmin from '../../../lib/require-admin'
import { navigateToPath } from '../../../lib/nav'
import { relativeDate } from '../../../lib/format'
import { fetchAdminEnquiries } from '../../../lib/admin-enquiries'
import type { AdminEnquiry } from '../../../lib/admin-enquiries'

export const Route = createFileRoute('/admin/enquiries/')({
  component: AdminEnquiriesScreen,
})

type Filter = 'all' | 'new' | 'review' | 'quoted' | 'ordered'

const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'new', label: 'New' },
  { key: 'review', label: 'Review' },
  { key: 'quoted', label: 'Quoted' },
  { key: 'ordered', label: 'Ordered' },
]

function AdminEnquiriesScreen() {
  return (
    <RequireAdmin>
      <AdminEnquiriesView />
    </RequireAdmin>
  )
}

function AdminEnquiriesView() {
  const navigate = useNavigate()
  const [enquiries, setEnquiries] = useState<AdminEnquiry[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState<Filter>('all')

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
        setError("Couldn't load enquiries. Please try again.")
        setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  const visible = useMemo(
    () =>
      filter === 'all'
        ? enquiries
        : enquiries.filter((e) => e.status === filter),
    [enquiries, filter],
  )

  const openEnquiry = (id: string) =>
    navigateToPath(navigate, '/admin/enquiries/$id', { id })

  return (
    <AdminShell eyebrow="Brixon Admin" title="Enquiries" activeTab="enquiries">
      <div className="space-y-6">
        {/* FILTER CHIPS */}
        <div className="flex flex-wrap gap-2">
          {FILTERS.map(({ key, label }) => {
            const isActive = key === filter
            return (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`rounded-full border px-3 py-1.5 font-mono text-xs uppercase tracking-widest transition ${
                  isActive
                    ? 'border-indigo bg-indigo text-cloth'
                    : 'border-selvedge bg-cloth text-ink-soft hover:bg-indigo-wash'
                }`}
              >
                {label}
              </button>
            )
          })}
        </div>

        {loading ? (
          <p className="font-mono text-xs uppercase tracking-widest text-thread">
            Loading…
          </p>
        ) : error ? (
          <p className="rounded-xl border border-selvedge bg-cloth px-4 py-6 text-center font-grotesk text-sm text-out">
            {error}
          </p>
        ) : visible.length === 0 ? (
          <p className="rounded-xl border border-dashed border-selvedge bg-cloth px-4 py-10 text-center font-grotesk text-sm text-thread">
            {enquiries.length === 0
              ? 'No enquiries yet.'
              : 'No enquiries in this status.'}
          </p>
        ) : (
          <div className="space-y-2">
            {visible.map((enquiry) => (
              <button
                key={enquiry.id}
                type="button"
                onClick={() => openEnquiry(enquiry.id)}
                className="flex w-full items-center gap-3 rounded-xl border border-selvedge bg-cloth p-4 text-left transition hover:border-indigo/40"
              >
                <span className="font-mono text-sm font-bold text-ink">
                  {enquiry.enquiry_ref}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-grotesk text-sm text-ink">
                    {enquiry.party_name}
                  </div>
                  <div className="font-mono text-xs text-thread">
                    {enquiry.articleCount}{' '}
                    {enquiry.articleCount === 1 ? 'article' : 'articles'} ·{' '}
                    {enquiry.totalMetres.toFixed(1)} m ·{' '}
                    {relativeDate(enquiry.created_at)}
                  </div>
                </div>
                <EnquiryStatusBadge status={enquiry.status} />
              </button>
            ))}
          </div>
        )}
      </div>
    </AdminShell>
  )
}
