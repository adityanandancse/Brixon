import { useEffect, useState } from 'react'
import type { ReactElement, ReactNode } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import AdminShell from '../../../components/AdminShell'
import RequireAdmin from '../../../lib/require-admin'
import { RequirePermission } from '../../../lib/require-permission'
import { supabase } from '../../../lib/supabase'

export const Route = createFileRoute('/admin/reports/')({
  component: AdminReportsScreen,
})

// ---- SHAPES ----------------------------------------------------------------

interface StatusValueRow {
  status: string
  orders?: number
  value?: number
}
interface SalesReport {
  by_status?: StatusValueRow[]
  total_orders?: number
  total_value?: number
  enquiry_funnel?: Record<string, number>
  value_by_day?: { day: string; value: number }[]
}
interface ArticleRow {
  article_no: string
  name?: string
  metres?: number
  value?: number
}
interface TopArticlesReport {
  by_quantity?: ArticleRow[]
  by_value?: ArticleRow[]
}
interface BuyerRow {
  party_no?: string
  party_name?: string
  orders?: number
  value?: number
  discount_given?: number
}
interface BuyersReport {
  by_buyer?: BuyerRow[]
  total_buyers?: number
  buyers_by_status?: Record<string, number>
  new_buyers_30d?: number
  total_discount_given?: number
}
interface CatalogueReport {
  priced?: number
  unpriced?: number
  total_articles?: number
  in_catalogue?: number
  stock_status?: Record<string, number>
  enquiry_funnel?: Record<string, number>
}

// ---- FORMAT + PALETTE ------------------------------------------------------

function num(v: unknown): number {
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? n : 0
}

/** "6,25,000" — grouped rupees (en-IN); whole amounts drop the decimals. */
function rupees(v: unknown): string {
  const n = num(v)
  return n.toLocaleString('en-IN', {
    minimumFractionDigits: Number.isInteger(n) ? 0 : 2,
    maximumFractionDigits: 2,
  })
}

/** Compact axis labels: 12,500 → "12.5k", 250000 → "2.5L". */
function compact(v: unknown): string {
  const n = num(v)
  if (n >= 100000) return `${(n / 100000).toFixed(n % 100000 === 0 ? 0 : 1)}L`
  if (n >= 1000) return `${(n / 1000).toFixed(n % 1000 === 0 ? 0 : 1)}k`
  return String(n)
}

const MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
]

/** "2026-07-05" → "5 Jul"; parsed by parts to avoid timezone drift. */
function shortDay(iso: string): string {
  const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number)
  if (!y || !m || !d) return String(iso)
  return `${d} ${MONTHS[m - 1] ?? '?'}`
}

const INK = '#1B1A17'
const THREAD = '#9A9183'
const SELVEDGE = '#E0DACB'
const INDIGO = '#2C3C63'
const ORANGE = '#FA781B'

const STATUS_COLOR: Record<string, string> = {
  pending: THREAD,
  on_hold: '#B07A34',
  accepted: '#4E7A5C',
  rejected: '#A8503E',
  new: INDIGO,
  review: '#B07A34',
  quoted: '#4E7A5C',
  ordered: INDIGO,
  cancelled: '#A8503E',
  closed: THREAD,
  active: '#4E7A5C',
  view_only: '#B07A34',
  invited: THREAD,
  suspended: '#A8503E',
  in_stock: '#4E7A5C',
  held: '#B07A34',
  sold_out: '#A8503E',
  // Legacy stock values, kept so older data still colours correctly.
  low: '#B07A34',
  out: '#A8503E',
}
function statusColor(s: string): string {
  return STATUS_COLOR[s] ?? INDIGO
}

const STATUS_LABEL: Record<string, string> = {
  pending: 'Pending',
  on_hold: 'On hold',
  accepted: 'Accepted',
  rejected: 'Rejected',
  new: 'New',
  review: 'Review',
  quoted: 'Quoted',
  ordered: 'Ordered',
  cancelled: 'Cancelled',
  closed: 'Closed',
  active: 'Active',
  view_only: 'View-only',
  invited: 'Invited',
  suspended: 'Suspended',
  in_stock: 'In stock',
  held: 'Held',
  sold_out: 'Sold out',
  // Legacy stock values, kept so older data still labels correctly.
  low: 'Low',
  out: 'Out',
}
function statusLabel(s: string): string {
  return (
    STATUS_LABEL[s] ??
    s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, ' ')
  )
}

const TOOLTIP_STYLE = {
  background: '#FBFAF6',
  border: `1px solid ${SELVEDGE}`,
  borderRadius: 8,
  fontFamily: 'ui-monospace, monospace',
  fontSize: 12,
}
const AXIS_TICK = { fontSize: 10, fill: THREAD, fontFamily: 'ui-monospace, monospace' }

// ---- DATA HOOK -------------------------------------------------------------

function useReport<T>(fn: string): {
  data: T | null
  loading: boolean
  error: boolean
} {
  const [data, setData] = useState<T | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError(false)
    void supabase.rpc(fn).then(({ data: payload, error: rpcError }) => {
      if (!active) return
      if (rpcError) {
        console.error(`${fn} failed`, rpcError)
        setError(true)
      } else {
        setData((payload ?? null) as T)
      }
      setLoading(false)
    })
    return () => {
      active = false
    }
  }, [fn])

  return { data, loading, error }
}

// ---- SHARED UI -------------------------------------------------------------

function StatCard({
  label,
  value,
  sub,
}: {
  label: string
  value: string
  sub?: string
}) {
  return (
    <div className="rounded-xl border border-selvedge bg-cloth p-5">
      <div className="font-mono text-[11px] uppercase tracking-widest text-thread">
        {label}
      </div>
      <div className="mt-2 break-words font-mono text-3xl text-ink">{value}</div>
      {sub ? (
        <div className="mt-1 font-grotesk text-xs text-thread">{sub}</div>
      ) : null}
    </div>
  )
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-4 rounded-xl border border-selvedge bg-cloth p-5">
      <h3 className="font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
        {title}
      </h3>
      {children}
    </section>
  )
}

function ChartBox({
  children,
  height = 224,
}: {
  children: ReactElement
  height?: number
}) {
  return (
    <div style={{ width: '100%', height }}>
      <ResponsiveContainer width="100%" height="100%">
        {children}
      </ResponsiveContainer>
    </div>
  )
}

function StatusChip({ status, value }: { status: string; value: number }) {
  return (
    <div className="inline-flex items-center gap-2 rounded-lg border border-selvedge bg-paper px-3 py-1.5">
      <span
        className="h-2 w-2 rounded-full"
        style={{ backgroundColor: statusColor(status) }}
      />
      <span className="font-grotesk text-xs text-ink-soft">
        {statusLabel(status)}
      </span>
      <span className="font-mono text-sm font-bold text-ink">{value}</span>
    </div>
  )
}

function SectionLoading() {
  return (
    <div className="py-16 text-center">
      <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
        Loading…
      </p>
    </div>
  )
}

function SectionError() {
  return (
    <div className="py-16 text-center">
      <p className="font-grotesk text-sm text-out">
        Couldn’t load this report. Please try again.
      </p>
    </div>
  )
}

function EmptyNote({ children }: { children: ReactNode }) {
  return <p className="font-grotesk text-sm text-thread">{children}</p>
}

// ---- SECTION 1 · SALES & ORDERS -------------------------------------------

function SalesSection() {
  const { data, loading, error } = useReport<SalesReport>('brixon_report_sales')
  if (loading) return <SectionLoading />
  if (error || !data) return <SectionError />

  const byStatus = (data.by_status ?? []).map((r) => ({
    status: r.status,
    label: statusLabel(r.status),
    orders: num(r.orders),
    value: num(r.value),
    color: statusColor(r.status),
  }))
  const funnel = Object.entries(data.enquiry_funnel ?? {}).map(([status, c]) => ({
    status,
    label: statusLabel(status),
    count: num(c),
    color: statusColor(status),
  }))
  const daily = (data.value_by_day ?? []).map((r) => ({
    day: shortDay(r.day),
    value: num(r.value),
  }))

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <StatCard
          label="Total order value"
          value={`Rs. ${rupees(data.total_value)}`}
          sub="All Brixon orders"
        />
        <StatCard
          label="Total orders"
          value={String(num(data.total_orders))}
          sub="Placed to date"
        />
      </div>

      <Panel title="Orders by status">
        {byStatus.length === 0 ? (
          <EmptyNote>No orders yet.</EmptyNote>
        ) : (
          <>
            <ChartBox height={200}>
              <BarChart
                data={byStatus}
                margin={{ top: 8, right: 8, left: -8, bottom: 0 }}
              >
                <CartesianGrid stroke={SELVEDGE} strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="label" tick={AXIS_TICK} tickLine={false} axisLine={{ stroke: SELVEDGE }} />
                <YAxis tick={AXIS_TICK} tickLine={false} axisLine={{ stroke: SELVEDGE }} tickFormatter={compact} width={40} />
                <Tooltip
                  cursor={{ fill: 'rgba(44,60,99,0.06)' }}
                  contentStyle={TOOLTIP_STYLE}
                  labelStyle={{ color: INK }}
                  formatter={(v) => `Rs. ${rupees(v)}`}
                />
                <Bar dataKey="value" radius={[4, 4, 0, 0]}>
                  {byStatus.map((e) => (
                    <Cell key={e.status} fill={e.color} />
                  ))}
                </Bar>
              </BarChart>
            </ChartBox>
            <div className="border-t border-selvedge">
              {byStatus.map((row) => (
                <div
                  key={row.status}
                  className="flex items-center justify-between gap-3 border-b border-selvedge py-2 last:border-b-0"
                >
                  <span className="inline-flex items-center gap-2">
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: row.color }} />
                    <span className="font-grotesk text-sm text-ink-soft">{row.label}</span>
                  </span>
                  <span className="font-mono text-xs text-thread">
                    {row.orders} {row.orders === 1 ? 'order' : 'orders'}
                    {' · '}
                    <span className="text-ink">Rs. {rupees(row.value)}</span>
                  </span>
                </div>
              ))}
            </div>
          </>
        )}
      </Panel>

      <Panel title="Enquiry funnel">
        {funnel.length === 0 ? (
          <EmptyNote>No enquiries yet.</EmptyNote>
        ) : (
          <ChartBox height={200}>
            <BarChart
              data={funnel}
              margin={{ top: 8, right: 8, left: -8, bottom: 0 }}
            >
              <CartesianGrid stroke={SELVEDGE} strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="label" tick={AXIS_TICK} tickLine={false} axisLine={{ stroke: SELVEDGE }} />
              <YAxis tick={AXIS_TICK} tickLine={false} axisLine={{ stroke: SELVEDGE }} allowDecimals={false} width={28} />
              <Tooltip
                cursor={{ fill: 'rgba(44,60,99,0.06)' }}
                contentStyle={TOOLTIP_STYLE}
                labelStyle={{ color: INK }}
                formatter={(v) => `${num(v)}`}
              />
              <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                {funnel.map((e) => (
                  <Cell key={e.status} fill={e.color} />
                ))}
              </Bar>
            </BarChart>
          </ChartBox>
        )}
      </Panel>

      <Panel title="Value · last 30 days">
        {daily.length === 0 ? (
          <EmptyNote>No order value in this window yet.</EmptyNote>
        ) : (
          <ChartBox height={220}>
            <AreaChart data={daily} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
              <defs>
                <linearGradient id="valueFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={ORANGE} stopOpacity={0.25} />
                  <stop offset="100%" stopColor={ORANGE} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke={SELVEDGE} strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="day" tick={AXIS_TICK} tickLine={false} axisLine={{ stroke: SELVEDGE }} minTickGap={20} />
              <YAxis tick={AXIS_TICK} tickLine={false} axisLine={{ stroke: SELVEDGE }} tickFormatter={compact} width={40} />
              <Tooltip
                contentStyle={TOOLTIP_STYLE}
                labelStyle={{ color: INK }}
                formatter={(v) => `Rs. ${rupees(v)}`}
              />
              <Area
                type="monotone"
                dataKey="value"
                stroke={ORANGE}
                strokeWidth={2}
                fill="url(#valueFill)"
              />
            </AreaChart>
          </ChartBox>
        )}
      </Panel>
    </div>
  )
}

// ---- SECTION 2 · TOP ARTICLES ---------------------------------------------

function ArticleTable({ rows }: { rows: ArticleRow[] }) {
  if (rows.length === 0) return <EmptyNote>No ordered articles yet.</EmptyNote>
  return (
    <div className="border-t border-selvedge">
      {rows.map((row, i) => (
        <div
          key={`${row.article_no}-${i}`}
          className="flex items-center gap-3 border-b border-selvedge py-2.5 last:border-b-0"
        >
          <span className="font-mono text-sm font-bold text-ink">
            {row.article_no}
          </span>
          <span className="min-w-0 flex-1 truncate font-grotesk text-sm text-ink-soft">
            {row.name ?? '—'}
          </span>
          <span className="font-mono text-xs text-thread">
            {num(row.metres).toFixed(1)} m
          </span>
          <span className="w-24 text-right font-mono text-sm text-ink">
            Rs. {rupees(row.value)}
          </span>
        </div>
      ))}
    </div>
  )
}

function TopArticlesSection() {
  const { data, loading, error } = useReport<TopArticlesReport>(
    'brixon_report_top_articles',
  )
  if (loading) return <SectionLoading />
  if (error || !data) return <SectionError />

  const byQuantity = data.by_quantity ?? []
  const byValue = data.by_value ?? []
  const topValueChart = byValue.slice(0, 6).map((r) => ({
    label: r.article_no,
    value: num(r.value),
  }))

  return (
    <div className="space-y-6">
      <Panel title="Top by value">
        {topValueChart.length === 0 ? (
          <EmptyNote>No ordered articles yet.</EmptyNote>
        ) : (
          <ChartBox height={200}>
            <BarChart
              data={topValueChart}
              margin={{ top: 8, right: 8, left: -8, bottom: 0 }}
            >
              <CartesianGrid stroke={SELVEDGE} strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="label" tick={AXIS_TICK} tickLine={false} axisLine={{ stroke: SELVEDGE }} />
              <YAxis tick={AXIS_TICK} tickLine={false} axisLine={{ stroke: SELVEDGE }} tickFormatter={compact} width={40} />
              <Tooltip
                cursor={{ fill: 'rgba(44,60,99,0.06)' }}
                contentStyle={TOOLTIP_STYLE}
                labelStyle={{ color: INK }}
                formatter={(v) => `Rs. ${rupees(v)}`}
              />
              <Bar dataKey="value" radius={[4, 4, 0, 0]} fill={ORANGE} />
            </BarChart>
          </ChartBox>
        )}
        <ArticleTable rows={byValue} />
      </Panel>

      <Panel title="Most ordered by quantity">
        <ArticleTable rows={byQuantity} />
      </Panel>
    </div>
  )
}

// ---- SECTION 3 · BUYERS ----------------------------------------------------

function BuyersSection() {
  const { data, loading, error } = useReport<BuyersReport>(
    'brixon_report_buyers',
  )
  if (loading) return <SectionLoading />
  if (error || !data) return <SectionError />

  const statuses = Object.entries(data.buyers_by_status ?? {})
  const buyers = [...(data.by_buyer ?? [])].sort(
    (a, b) => num(b.value) - num(a.value),
  )

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Total buyers" value={String(num(data.total_buyers))} />
        <StatCard
          label="New buyers"
          value={String(num(data.new_buyers_30d))}
          sub="Last 30 days"
        />
        <StatCard
          label="Discount given"
          value={`Rs. ${rupees(data.total_discount_given)}`}
          sub="Across all orders"
        />
      </div>

      <Panel title="Buyers by status">
        {statuses.length === 0 ? (
          <EmptyNote>No buyers yet.</EmptyNote>
        ) : (
          <div className="flex flex-wrap gap-2">
            {statuses.map(([status, c]) => (
              <StatusChip key={status} status={status} value={num(c)} />
            ))}
          </div>
        )}
      </Panel>

      <Panel title="Most active buyers">
        {buyers.length === 0 ? (
          <EmptyNote>No buyer activity yet.</EmptyNote>
        ) : (
          <div className="border-t border-selvedge">
            <div className="grid grid-cols-[2fr_1fr_1fr_1fr] gap-3 border-b border-selvedge py-2 font-mono text-[10px] uppercase tracking-widest text-thread">
              <span>Buyer</span>
              <span className="text-right">Orders</span>
              <span className="text-right">Value</span>
              <span className="text-right">Discount</span>
            </div>
            {buyers.map((b, i) => (
              <div
                key={`${b.party_no ?? 'x'}-${i}`}
                className="grid grid-cols-[2fr_1fr_1fr_1fr] items-center gap-3 border-b border-selvedge py-2.5 last:border-b-0"
              >
                <span className="min-w-0">
                  <span className="block truncate font-grotesk text-sm text-ink">
                    {b.party_name ?? 'Unnamed party'}
                  </span>
                  <span className="font-mono text-[11px] text-thread">
                    {b.party_no ?? '—'}
                  </span>
                </span>
                <span className="text-right font-mono text-sm text-ink">
                  {num(b.orders)}
                </span>
                <span className="text-right font-mono text-sm text-ink">
                  Rs. {rupees(b.value)}
                </span>
                <span className="text-right font-mono text-sm text-thread">
                  Rs. {rupees(b.discount_given)}
                </span>
              </div>
            ))}
          </div>
        )}
      </Panel>
    </div>
  )
}

// ---- SECTION 4 · CATALOGUE -------------------------------------------------

function CatalogueSection() {
  const { data, loading, error } = useReport<CatalogueReport>(
    'brixon_report_catalogue',
  )
  if (loading) return <SectionLoading />
  if (error || !data) return <SectionError />

  const priced = num(data.priced)
  const unpriced = num(data.unpriced)
  const pricedData = [
    { name: 'Priced', value: priced, color: INDIGO },
    { name: 'Unpriced', value: unpriced, color: THREAD },
  ].filter((d) => d.value > 0)
  const stock = Object.entries(data.stock_status ?? {})

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Priced"
          value={String(priced)}
          sub={`of ${num(data.total_articles)} articles`}
        />
        <StatCard label="Unpriced" value={String(unpriced)} sub="Price on request" />
        <StatCard
          label="In catalogue"
          value={String(num(data.in_catalogue))}
          sub="Visible to buyers"
        />
      </div>

      <Panel title="Priced vs unpriced">
        {pricedData.length === 0 ? (
          <EmptyNote>No articles yet.</EmptyNote>
        ) : (
          <div className="flex flex-col items-center gap-4 sm:flex-row">
            <ChartBox height={200}>
              <PieChart>
                <Pie
                  data={pricedData}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={52}
                  outerRadius={82}
                  paddingAngle={2}
                  stroke="none"
                >
                  {pricedData.map((d) => (
                    <Cell key={d.name} fill={d.color} />
                  ))}
                </Pie>
                <Tooltip contentStyle={TOOLTIP_STYLE} labelStyle={{ color: INK }} />
              </PieChart>
            </ChartBox>
            <div className="flex flex-row gap-4 sm:flex-col">
              {pricedData.map((d) => (
                <div key={d.name} className="inline-flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: d.color }} />
                  <span className="font-grotesk text-sm text-ink-soft">{d.name}</span>
                  <span className="font-mono text-sm font-bold text-ink">{d.value}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </Panel>

      <Panel title="Stock status">
        {stock.length === 0 ? (
          <EmptyNote>No stock data yet.</EmptyNote>
        ) : (
          <div className="flex flex-wrap gap-2">
            {stock.map(([status, c]) => (
              <StatusChip key={status} status={status} value={num(c)} />
            ))}
          </div>
        )}
      </Panel>
    </div>
  )
}

// ---- SHELL -----------------------------------------------------------------

type ReportTab = 'sales' | 'articles' | 'buyers' | 'catalogue'

const TABS: { key: ReportTab; label: string }[] = [
  { key: 'sales', label: 'Sales & Orders' },
  { key: 'articles', label: 'Top Articles' },
  { key: 'buyers', label: 'Buyers' },
  { key: 'catalogue', label: 'Catalogue' },
]

function AdminReportsScreen() {
  return (
    <RequireAdmin>
      <RequirePermission has={(p) => p.view_reports} tab="reports" title="Reports">
        <AdminReportsView />
      </RequirePermission>
    </RequireAdmin>
  )
}

function AdminReportsView() {
  const [tab, setTab] = useState<ReportTab>('sales')

  return (
    <AdminShell eyebrow="Brixon Admin" title="Reports" activeTab="reports">
      <div className="space-y-6">
        {/* SUB-NAV */}
        <div className="flex flex-wrap gap-2">
          {TABS.map(({ key, label }) => {
            const isActive = key === tab
            return (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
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

        {tab === 'sales' ? <SalesSection /> : null}
        {tab === 'articles' ? <TopArticlesSection /> : null}
        {tab === 'buyers' ? <BuyersSection /> : null}
        {tab === 'catalogue' ? <CatalogueSection /> : null}
      </div>
    </AdminShell>
  )
}
