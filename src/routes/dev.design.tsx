import { createFileRoute } from '@tanstack/react-router'
import type { CSSProperties, ReactNode } from 'react'

export const Route = createFileRoute('/dev/design')({
  component: DesignShowcase,
})

function DesignShowcase() {
  return (
    <div className="min-h-screen bg-paper" style={{ padding: '40px 32px 80px' }}>
      <div style={{ maxWidth: 960, margin: '0 auto' }}>
        <Header />
        <Palette />
        <Typography />
        <StockStripSignature />
        <ArticleCardPreview />
        <StatusDots />
        <Footer />
      </div>
    </div>
  )
}

function Header() {
  return (
    <div style={{ marginBottom: 48, paddingBottom: 20, borderBottom: '1px solid var(--color-selvedge)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <span className="font-serif" style={{ fontSize: 32, fontWeight: 500, letterSpacing: '0.01em', color: 'var(--color-ink)' }}>
          Brixon<span style={{ color: 'var(--color-indigo)' }}>.</span>
        </span>
        <span className="eyebrow">Design system — Phase 1 checkpoint</span>
      </div>
      <p style={{ marginTop: 20, fontSize: 14, color: 'var(--color-ink-soft)', maxWidth: 560, lineHeight: 1.55 }}>
        Development-only page. Verify tokens, fonts, and the signature stock strip render as specified in the design PDF. This route is deleted before production submission.
      </p>
    </div>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section style={{ marginBottom: 56 }}>
      <div className="eyebrow" style={{ marginBottom: 16 }}>{title}</div>
      {children}
    </section>
  )
}

function Palette() {
  const swatches = [
    { name: 'Paper — ground',  hex: '#EEEAE0', bg: 'var(--color-paper)' },
    { name: 'Cloth — card',    hex: '#FBFAF6', bg: 'var(--color-cloth)' },
    { name: 'Ink — text',      hex: '#1B1A17', bg: 'var(--color-ink)' },
    { name: 'Indigo — accent', hex: '#2C3C63', bg: 'var(--color-indigo)' },
    { name: 'In stock',        hex: '#4E7A5C', bg: 'var(--color-avail)' },
    { name: 'Low stock',       hex: '#B07A34', bg: 'var(--color-low)' },
    { name: 'Out of stock',    hex: '#A8503E', bg: 'var(--color-out)' },
    { name: 'Selvedge — rule', hex: '#E0DACB', bg: 'var(--color-selvedge)' },
  ]
  return (
    <Section title="Palette">
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 16 }}>
        {swatches.map((s) => (
          <div key={s.hex}>
            <div style={{ height: 92, background: s.bg, borderRadius: 12, border: '1px solid var(--color-selvedge)' }} />
            <div style={{ marginTop: 10, fontSize: 13, color: 'var(--color-ink)' }}>{s.name}</div>
            <div className="mono" style={{ fontSize: 11, color: 'var(--color-thread)', marginTop: 2 }}>{s.hex}</div>
          </div>
        ))}
      </div>
    </Section>
  )
}

function Typography() {
  return (
    <Section title="Type — three roles">
      <div>
        <TypeRow sample="Cotton Twill" sampleStyle={{ fontFamily: 'var(--font-serif)', fontSize: 44, fontWeight: 500 }} familyLabel="Fraunces" use="wordmark · screen titles" />
        <TypeRow sample="Add to enquiry" sampleStyle={{ fontFamily: 'var(--font-sans)', fontSize: 22, fontWeight: 600 }} familyLabel="Schibsted Grotesk" use="UI · labels · body" />
        <TypeRow sample="710 · 51.9 m" sampleStyle={{ fontFamily: 'var(--font-mono)', fontSize: 22, fontWeight: 600 }} familyLabel="JetBrains Mono" use="all data — articles, metres, lots" />
      </div>
    </Section>
  )
}

function TypeRow({ sample, sampleStyle, familyLabel, use }: { sample: string; sampleStyle: CSSProperties; familyLabel: string; use: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'baseline', gap: 40, padding: '18px 0', borderBottom: '1px solid var(--color-selvedge)' }}>
      <div style={{ flex: 1, color: 'var(--color-ink)', ...sampleStyle }}>{sample}</div>
      <div style={{ flex: '0 0 240px' }}>
        <div style={{ fontSize: 14, fontWeight: 500, color: 'var(--color-ink)' }}>{familyLabel}</div>
        <div style={{ fontSize: 12, color: 'var(--color-ink-soft)', marginTop: 2 }}>{use}</div>
      </div>
    </div>
  )
}

function StockStripSignature() {
  const lots = [22, 18.4, 5, 3, 2, 1.5]
  const total = lots.reduce((s, q) => s + q, 0)
  const shades = ['#E7EAF2', '#dfe3ee', '#d4dae9', '#c9d0e3', '#bcc5dd', '#aeb9d4']
  const fmt = (q: number) => (q % 1 === 0 ? q.toFixed(0) : q.toFixed(1))

  return (
    <Section title="Signature — the stock strip">
      <div style={{ maxWidth: 400, background: 'var(--color-cloth-2)', border: '1px solid var(--color-selvedge)', borderRadius: 13, padding: '14px 14px 11px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 11 }}>
          <div className="mono" style={{ fontSize: 30, fontWeight: 600, letterSpacing: '-0.02em', lineHeight: 1, color: 'var(--color-ink)' }}>
            {fmt(total)}
            <span style={{ fontSize: 13, color: 'var(--color-thread)', fontWeight: 500, marginLeft: 3 }}>m</span>
          </div>
          <div className="mono" style={{ fontSize: 9.5, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'var(--color-thread)', textAlign: 'right', lineHeight: 1.3 }}>
            available<br />across {lots.length} lots
          </div>
        </div>

        <div style={{ display: 'flex', gap: 2, height: 30, borderRadius: 6, overflow: 'hidden' }}>
          {lots.map((q, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', background: shades[i], minWidth: 14, flex: q }}>
              <span className="mono" style={{ fontSize: 9, color: 'var(--color-indigo-ink)', fontWeight: 500 }}>{fmt(q)}</span>
            </div>
          ))}
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 7, padding: '0 1px' }}>
          {Array.from({ length: 21 }).map((_, i) => (
            <span key={i} style={{ width: 1, height: i % 5 === 0 ? 8 : 5, background: i % 5 === 0 ? 'var(--color-thread)' : 'var(--color-selvedge)', display: 'inline-block' }} />
          ))}
        </div>

        <div className="mono" style={{ fontSize: 11, color: 'var(--color-ink-soft)', marginTop: 9 }}>
          lots: <b style={{ color: 'var(--color-ink)', fontWeight: 600 }}>{lots.map(fmt).join(' + ')}</b>
        </div>
      </div>
    </Section>
  )
}

function ArticleCardPreview() {
  return (
    <Section title="Article card — preview">
      <div style={{ maxWidth: 400, display: 'flex', flexDirection: 'column', gap: 11 }}>
        <ArticleRowMock articleNo="710" name="Cotton Twill" qty={51.9} status="avail" tint="c-indigo" weave="weave-twill" />
        <ArticleRowMock articleNo="802" name="Linen Blend" qty={64.0} status="avail" tint="c-sage" weave="weave-ox" />
        <ArticleRowMock articleNo="815" name="Poplin" qty={12.5} status="low" tint="c-charcoal" weave="weave-twill" />
        <ArticleRowMock articleNo="640" name="Herringbone" qty={0} status="out" tint="c-stone" weave="weave-herr" />
      </div>
    </Section>
  )
}

function ArticleRowMock({ articleNo, name, qty, status, tint, weave }: { articleNo: string; name: string; qty: number; status: 'avail' | 'low' | 'out'; tint: string; weave: string }) {
  const dotColor = status === 'avail' ? 'var(--color-avail)' : status === 'low' ? 'var(--color-low)' : 'var(--color-out)'
  const statusText = status === 'avail' ? 'In stock' : status === 'low' ? 'Low' : 'Out'
  return (
    <div className="bg-cloth-2" style={{ display: 'flex', alignItems: 'center', gap: 14, padding: 12, border: '1px solid var(--color-selvedge)', borderRadius: 16 }}>
      <span className={`shrink-0 ${tint} ${weave}`} style={{ width: 62, height: 62, borderRadius: 11, border: '1px solid rgba(27,26,23,0.06)' }} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="mono" style={{ fontSize: 15, fontWeight: 600, color: 'var(--color-ink)' }}>{articleNo}</div>
        <div style={{ fontSize: 13, color: 'var(--color-ink-soft)' }}>{name}</div>
      </div>
      <div style={{ textAlign: 'right' }}>
        <div className="mono" style={{ fontSize: 15, fontWeight: 600, color: 'var(--color-ink)' }}>
          {qty.toFixed(1)}
          <span style={{ fontSize: 10, color: 'var(--color-thread)', fontWeight: 500, marginLeft: 2 }}>m</span>
        </div>
        <div className="mono" style={{ fontSize: 10, color: 'var(--color-ink-soft)', marginTop: 3, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
          <span style={{ width: 7, height: 7, borderRadius: '50%', backgroundColor: dotColor }} />
          {statusText}
        </div>
      </div>
    </div>
  )
}

function StatusDots() {
  return (
    <Section title="Status">
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 32 }}>
        <StatusDot color="var(--color-avail)" label="In stock" />
        <StatusDot color="var(--color-low)" label="Low — under 15 m" />
        <StatusDot color="var(--color-out)" label="Out of stock" />
      </div>
    </Section>
  )
}

function StatusDot({ color, label }: { color: string; label: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <span style={{ width: 10, height: 10, borderRadius: '50%', backgroundColor: color }} />
      <span style={{ fontSize: 13, color: 'var(--color-ink)' }}>{label}</span>
    </div>
  )
}

function Footer() {
  return (
    <div style={{ marginTop: 60, paddingTop: 20, borderTop: '1px solid var(--color-selvedge)' }}>
      <p className="mono" style={{ fontSize: 10, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--color-thread)', textAlign: 'center', margin: 0 }}>
        Fine Thread Overseas · B2B
      </p>
    </div>
  )
}
