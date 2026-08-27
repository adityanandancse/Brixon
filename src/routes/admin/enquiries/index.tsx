import { useEffect, useMemo, useState } from 'react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import AdminShell from '../../../components/AdminShell'
import EnquiryStatusBadge from '../../../components/EnquiryStatusBadge'
import ProformaDownloadButton from '../../../components/ProformaDownloadButton'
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
  const [visibleCount, setVisibleCount] = useState(5)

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

  // Restart pagination whenever the filter changes.
  useEffect(() => {
    setVisibleCount(5)
  }, [filter])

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
          <div className="py-16 text-center">
            <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
              Loading…
            </p>
          </div>
        ) : error ? (
          <div className="py-16 text-center">
            <p className="font-grotesk text-sm text-out">{error}</p>
          </div>
        ) : visible.length === 0 ? (
          <div className="py-16 text-center">
            <p className="font-grotesk text-sm text-thread">
              {enquiries.length === 0
                ? 'No enquiries yet.'
                : 'No enquiries in this status.'}
            </p>
          </div>
        ) : (
          <>
          <div className="border-t border-selvedge [&>button:last-child]:border-b-0">
            {visible.slice(0, visibleCount).map((enquiry) => (
              <button
                key={enquiry.id}
                type="button"
                onClick={() => openEnquiry(enquiry.id)}
                className="flex w-full items-center gap-3 border-b border-selvedge px-1 py-3.5 text-left transition hover:bg-indigo-wash"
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
                {enquiry.status === 'ordered' ? (
                  <ProformaDownloadButton
                    orderRef={enquiry.enquiry_ref}
                    variant="compact"
                  />
                ) : null}
                <EnquiryStatusBadge status={enquiry.status} />
              </button>
            ))}
          </div>
          {visible.length > visibleCount ? (
            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => setVisibleCount((v) => v + 5)}
                className="rounded-lg border border-selvedge bg-cloth px-4 py-2 font-mono text-xs uppercase tracking-widest text-ink-soft transition hover:bg-indigo-wash"
              >
                Load more
              </button>
            </div>
          ) : null}
          </>
        )}
      </div>
    </AdminShell>
  )
}
