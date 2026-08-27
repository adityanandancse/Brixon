import { useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { SlidersHorizontal, Send } from 'lucide-react'
import BrixonLogo from '#/components/BrixonLogo'
import BrixonTabBar from '#/components/BrixonTabBar'
import type { TabKey } from '#/components/BrixonTabBar'
import BuyerTopBar from '#/components/BuyerTopBar'
import IconButton from '#/components/IconButton'
import SearchScanInput from '#/components/SearchScanInput'
import Swatch from '#/components/Swatch'
import StatusPill from '#/components/StatusPill'
import StockStrip from '#/components/StockStrip'
import ArticleRow from '#/components/ArticleRow'
import StepperInput from '#/components/StepperInput'
import PrimaryButton from '#/components/PrimaryButton'
import GhostButton from '#/components/GhostButton'
import Timeline from '#/components/Timeline'
import MessageBubble from '#/components/MessageBubble'
import Avatar from '#/components/Avatar'
import AuthShell from '#/components/AuthShell'
import InputField from '#/components/InputField'
import PasswordInput from '#/components/PasswordInput'

export const Route = createFileRoute('/dev/design')({
  component: DesignSystem,
})

const palette = [
  { name: 'Paper — ground', hex: '#EEEAE0', cls: 'bg-paper' },
  { name: 'Cloth — card', hex: '#FBFAF6', cls: 'bg-cloth' },
  { name: 'Ink — text', hex: '#1B1A17', cls: 'bg-ink' },
  { name: 'Ink-soft — secondary', hex: '#54514A', cls: 'bg-ink-soft' },
  { name: 'Thread — muted', hex: '#9A9183', cls: 'bg-thread' },
  { name: 'Selvedge — rule', hex: '#E0DACB', cls: 'bg-selvedge' },
  { name: 'Indigo — accent', hex: '#2C3C63', cls: 'bg-indigo' },
  { name: 'Indigo-ink', hex: '#1E2B49', cls: 'bg-indigo-ink' },
  { name: 'Indigo-wash', hex: '#E7EAF2', cls: 'bg-indigo-wash' },
  { name: 'Avail — in stock', hex: '#4E7A5C', cls: 'bg-avail' },
  { name: 'Low — low stock', hex: '#B07A34', cls: 'bg-low' },
  { name: 'Out — out of stock', hex: '#A8503E', cls: 'bg-out' },
]

const lots = [22, 18.4, 5, 3, 2, 1.5]
const total = lots.reduce((a, b) => a + b, 0)

function Wordmark() {
  return (
    <span className="font-fraunces font-semibold text-ink">
      Brixon<span className="text-indigo">.</span>
    </span>
  )
}

function SectionHeader({ children }: { children: string }) {
  return (
    <h2 className="font-mono text-xs tracking-widest text-thread">{children}</h2>
  )
}

function DesignSystem() {
  const [tab, setTab] = useState<TabKey>('search')
  const [search, setSearch] = useState('')
  const [qty, setQty] = useState(5)
  const [email, setEmail] = useState('')
  const [pw, setPw] = useState('')

  return (
    <div className="min-h-screen bg-paper text-ink px-6 py-10 md:px-12">
      <div className="mx-auto max-w-4xl space-y-14">
        <header className="flex items-baseline justify-between border-b border-selvedge pb-4">
          <div className="text-2xl"><Wordmark /></div>
          <span className="font-mono text-xs tracking-widest text-thread">DESIGN SYSTEM · 02 / 10</span>
        </header>

        <section className="space-y-4">
          <SectionHeader>PALETTE</SectionHeader>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
            {palette.map((c) => (
              <div key={c.hex} className="space-y-2">
                <div className={`h-20 rounded-lg border border-selvedge ${c.cls}`} />
                <div className="font-grotesk text-sm text-ink">{c.name}</div>
                <div className="font-mono text-xs text-thread">{c.hex}</div>
              </div>
            ))}
          </div>
        </section>

        <section className="space-y-6">
          <SectionHeader>TYPE — THREE ROLES</SectionHeader>
          <div className="space-y-6 border-t border-selvedge pt-6">
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-selvedge pb-4">
              <span className="font-fraunces text-4xl text-ink">Cotton Twill</span>
              <span className="font-grotesk text-sm text-ink-soft">Fraunces · wordmark · screen titles</span>
            </div>
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-selvedge pb-4">
              <span className="font-grotesk text-3xl font-semibold text-ink">Add to enquiry</span>
              <span className="font-grotesk text-sm text-ink-soft">Schibsted Grotesk · UI · labels · body</span>
            </div>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="font-mono text-3xl text-ink">710 · 51.9 m</span>
              <span className="font-grotesk text-sm text-ink-soft">JetBrains Mono · all data</span>
            </div>
          </div>
        </section>

        <section className="space-y-4">
          <SectionHeader>SIGNATURE — THE STOCK STRIP</SectionHeader>
          <div className="rounded-xl border border-selvedge bg-cloth p-5">
            <div className="flex items-start justify-between">
              <div className="font-mono text-4xl text-ink">
                {total.toFixed(1)}<span className="text-2xl text-ink-soft">m</span>
              </div>
              <div className="text-right font-mono text-[11px] leading-tight tracking-widest text-thread">
                AVAILABLE<br />ACROSS {lots.length} LOTS
              </div>
            </div>

            <div className="mt-4 flex h-9 overflow-hidden rounded-md border border-selvedge">
              {lots.map((size, i) => (
                <div
                  key={i}
                  className="flex items-center justify-center bg-indigo-wash font-mono text-xs text-indigo-ink"
                  style={{
                    width: `${(size / total) * 100}%`,
                    borderRight: i < lots.length - 1 ? '1px solid var(--color-selvedge)' : 'none',
                  }}
                >
                  {size / total > 0.06 ? size : ''}
                </div>
              ))}
            </div>

            <div className="mt-3 font-mono text-sm text-ink">
              lots: {lots.join(' + ')}
            </div>
            <div className="mt-1 font-grotesk text-xs text-thread">
              Sizes shown; lot numbers stay with the desk
            </div>
          </div>

          <div className="flex flex-wrap gap-6 pt-2 font-grotesk text-sm text-ink-soft">
            <span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-avail" /> In stock</span>
            <span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-low" /> Low — under 15 m</span>
            <span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-out" /> Out of stock</span>
          </div>
        </section>

        {/* ── Component library showcase ─────────────────────────────── */}
        <div className="border-t-2 border-selvedge pt-10">
          <div className="mb-8 text-lg"><Wordmark /> <span className="font-grotesk text-ink-soft">component library</span></div>

          {/* BRAND */}
          <section className="space-y-5">
            <SectionHeader>BRAND</SectionHeader>
            <div className="flex flex-wrap items-baseline gap-8 rounded-xl border border-selvedge bg-cloth p-6">
              <BrixonLogo size="sm" />
              <BrixonLogo size="md" />
              <BrixonLogo size="lg" />
            </div>
            <div className="flex flex-wrap items-center gap-6 rounded-xl border border-selvedge bg-cloth p-6">
              <Avatar name="Rina Malhotra" size="sm" />
              <Avatar name="Rina Malhotra" size="md" />
              <Avatar name="Rina Malhotra" size="lg" />
              <span className="font-grotesk text-sm text-thread">Avatar · sm / md / lg</span>
            </div>
          </section>

          {/* NAVIGATION */}
          <section className="mt-12 space-y-5">
            <SectionHeader>NAVIGATION</SectionHeader>
            <BuyerTopBar
              eyebrow="BRIXON LINE"
              title="Catalogue"
              right={
                <IconButton
                  icon={<SlidersHorizontal size={18} />}
                  ariaLabel="Filter"
                  variant="outline"
                />
              }
            />
            <div className="overflow-hidden rounded-xl border border-selvedge">
              <BrixonTabBar active={tab} onTabChange={setTab} />
            </div>
            <div className="flex gap-3">
              <IconButton icon={<SlidersHorizontal size={18} />} ariaLabel="Ghost" variant="ghost" />
              <IconButton icon={<SlidersHorizontal size={18} />} ariaLabel="Outline" variant="outline" />
            </div>
          </section>

          {/* CATALOGUE */}
          <section className="mt-12 space-y-5">
            <SectionHeader>CATALOGUE</SectionHeader>
            <SearchScanInput value={search} onChange={setSearch} onScanClick={() => {}} />

            <div className="flex flex-wrap items-end gap-4 rounded-xl border border-selvedge bg-cloth p-6">
              <Swatch seed="710" size="sm" />
              <Swatch seed="204" size="md" />
              <Swatch seed="519" size="lg" />
              <div className="w-64"><Swatch seed="710" size="hero" /></div>
            </div>

            <div className="flex flex-wrap gap-6">
              <StatusPill status="in_stock" />
              <StatusPill status="held" />
              <StatusPill status="sold_out" />
            </div>

            <div className="space-y-2">
              <ArticleRow articleNo="710" name="Cotton Twill" totalMetres={51.9} status="in_stock" lotCount={6} swatchSeed="710" />
              <ArticleRow articleNo="204" name="Herringbone Wool" totalMetres={12.4} status="held" lotCount={2} swatchSeed="204" />
              <ArticleRow articleNo="880" name="Linen Canvas" totalMetres={0} status="sold_out" swatchSeed="880" />
            </div>

            <StockStrip totalMetres={total} sizes={lots} />
          </section>

          {/* ENQUIRY */}
          <section className="mt-12 space-y-5">
            <SectionHeader>ENQUIRY</SectionHeader>
            <div className="flex flex-wrap items-center gap-6 rounded-xl border border-selvedge bg-cloth p-6">
              <span className="font-grotesk text-sm text-ink-soft">Quantity</span>
              <StepperInput value={qty} onChange={setQty} />
              <span className="font-mono text-sm text-thread">{qty.toFixed(1)} m</span>
            </div>

            <div className="flex flex-wrap gap-3">
              <PrimaryButton onClick={() => {}} icon={<Send size={16} />}>Add to enquiry</PrimaryButton>
              <PrimaryButton onClick={() => {}}>Send enquiry</PrimaryButton>
              <PrimaryButton onClick={() => {}} disabled>Send enquiry</PrimaryButton>
              <GhostButton onClick={() => {}}>View enquiry</GhostButton>
            </div>

            <div className="grid gap-6 sm:grid-cols-2">
              <div className="rounded-xl border border-selvedge bg-cloth p-6">
                <Timeline
                  events={[
                    { label: 'Enquiry sent', timestamp: '14 Jul · 09:12', state: 'done' },
                    { label: 'Desk reviewing', timestamp: '14 Jul · 10:40', state: 'current' },
                    { label: 'Quote issued', state: 'pending' },
                    { label: 'Confirmed', state: 'pending' },
                  ]}
                />
              </div>
              <div className="space-y-3 rounded-xl border border-selvedge bg-cloth p-6">
                <MessageBubble sender="desk" body="We can hold 22 m from the main lot for you." timestamp="10:41" />
                <MessageBubble sender="buyer" body="Perfect — please reserve it." timestamp="10:44" />
              </div>
            </div>
          </section>

          {/* AUTH */}
          <section className="mt-12 space-y-5">
            <SectionHeader>AUTH</SectionHeader>
            <div className="grid gap-6 md:grid-cols-2">
              <AuthShell>
                <div className="space-y-4">
                  <InputField
                    label="Email"
                    value={email}
                    onChange={setEmail}
                    type="email"
                    placeholder="you@house.com"
                  />
                  <PasswordInput label="Password" value={pw} onChange={setPw} placeholder="••••••••" />
                  <PrimaryButton onClick={() => {}}>Sign in</PrimaryButton>
                </div>
              </AuthShell>
              <div className="space-y-4 rounded-xl border border-selvedge bg-cloth p-6">
                <span className="font-mono text-xs tracking-widest text-thread">FIELDS</span>
                <InputField label="Full name" value={email} onChange={setEmail} placeholder="Rina Malhotra" />
                <PasswordInput label="Password" value={pw} onChange={setPw} placeholder="••••••••" />
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}
