import { createFileRoute, Link } from '@tanstack/react-router'
import PublicLayout from '../components/PublicLayout'
import Reveal from '../components/Reveal'
import WovenSelvedge from '../components/WovenSelvedge'
import { Container, PageHeader, btnGhost, btnPrimary } from '../components/marketing'

export const Route = createFileRoute('/fabrics')({ component: FabricsPage })

const BLOCKS = [
  {
    name: 'Suiting',
    body: 'Structured cloth for tailoring — from everyday suiting to finer worsteds. Chosen to hold shape, take a press, and finish clean.',
    tags: ['Worsteds', 'Blends', 'Solids & Patterns'],
  },
  {
    name: 'Shirting',
    body: 'Crisp, breathable weaves for shirts that stay comfortable and look sharp through the day.',
    tags: ['Cotton', 'Poplin', 'Fine Weaves'],
  },
  {
    name: 'Wool & Poly-Wool',
    body: 'From pure wool to hard-wearing poly-wool blends — warmth and weight with the resilience production needs.',
    tags: ['Pure Wool', 'Poly-Wool', 'All-Season'],
  },
  {
    name: 'Cotton',
    body: 'Versatile, honest cotton across the weights and finishes garment-making calls for.',
    tags: ['Shirting', 'Bottomweight', 'Finished'],
  },
  {
    name: 'Premium & Italian',
    body: 'The finer end of our range: mill-finished, Italian-sourced fabrics with genuine hand and drape, for work that demands it.',
    tags: ['Italian Mills', 'Fine Hand', 'Limited Lots'],
  },
]

function FabricsPage() {
  return (
    <PublicLayout>
      <PageHeader
        eyebrow="The Range"
        title="The range."
        lead="A considered library of fabrics for tailoring, shirting and production — kept in genuine wholesale depth."
      />

      <Container className="py-14">
        <div className="space-y-6">
          {BLOCKS.map((block, i) => (
            <Reveal key={block.name} delay={i * 60}>
              <article className="rounded-2xl border border-selvedge bg-cloth p-7 md:p-9">
                <WovenSelvedge height={8} className="mb-6 opacity-80" />
                <div className="md:flex md:items-start md:justify-between md:gap-10">
                  <div className="md:max-w-2xl">
                    <h2 className="font-fraunces text-2xl text-ink">
                      {block.name}
                    </h2>
                    <p className="mt-3 font-grotesk text-base leading-relaxed text-ink-soft">
                      {block.body}
                    </p>
                  </div>
                  <ul className="mt-5 flex flex-wrap gap-2 md:mt-1 md:max-w-[16rem] md:justify-end">
                    {block.tags.map((tag) => (
                      <li
                        key={tag}
                        className="rounded-full border border-selvedge bg-paper px-3 py-1 font-mono text-[10px] uppercase tracking-[0.16em] text-ink-soft"
                      >
                        {tag}
                      </li>
                    ))}
                  </ul>
                </div>
              </article>
            </Reveal>
          ))}
        </div>
      </Container>

      <section className="border-t border-selvedge bg-cloth">
        <Container className="py-16">
          <Reveal>
            <p className="max-w-3xl font-grotesk text-base leading-relaxed text-ink-soft">
              Stock and lot sizes vary. For current availability, ranges and
              wholesale pricing, get in touch — or, if you're an approved buyer,
              sign in to the Brixon catalogue.
            </p>
            <div className="mt-8 flex flex-wrap gap-4">
              <Link to="/contact" className={btnPrimary}>
                Enquire about the range
              </Link>
              <a href="/login" className={btnGhost}>
                Sign in to Brixon
              </a>
            </div>
          </Reveal>
        </Container>
      </section>
    </PublicLayout>
  )
}
