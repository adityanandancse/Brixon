import { createFileRoute } from '@tanstack/react-router'
import PublicLayout from '../components/PublicLayout'
import Reveal from '../components/Reveal'
import { Container, PageHeader } from '../components/marketing'

export const Route = createFileRoute('/about')({ component: AboutPage })

const VALUES = [
  { label: 'Quality', line: 'Chosen for hand and finish, not just price.' },
  { label: 'Range', line: 'Depth and breadth so the right cloth is in stock.' },
  {
    label: 'Service',
    line: 'Reliable supply and a straight answer, every time.',
  },
]

function AboutPage() {
  return (
    <PublicLayout>
      <PageHeader
        eyebrow="About Brixon Italy"
        title="The house behind the cloth."
        lead="Brixon Italy is the fabric house of Fine Thread Overseas — a New Delhi–based supplier of premium suiting, shirting and fine fabrics to India's garment trade."
      />

      <Container className="py-14">
        <div className="max-w-3xl space-y-6 font-grotesk text-base leading-relaxed text-ink-soft">
          <Reveal>
            <p>
              We exist for a simple reason: the fabric is the first decision, and
              the one everything else is built on. A well-made garment in the
              wrong cloth is still the wrong garment. So we've built our business
              around getting that first decision right — sourcing well, stocking
              deep, and standing behind what we sell.
            </p>
          </Reveal>
          <Reveal>
            <p>
              Our range spans structured suiting, fine shirting, wool and
              poly-wool, cotton, and a premium tier of Italian-sourced fabrics
              chosen for hand, drape and consistency. We keep genuine depth in
              stock so production runs aren't held up waiting on cloth.
            </p>
          </Reveal>
          <Reveal>
            <p>
              We supply garment manufacturers, tailors and retailers across the
              trade — at wholesale scale and wholesale prices. The relationships
              that last are the ones built on consistency: the same quality, the
              same service, order after order. That's the standard we hold
              ourselves to.
            </p>
          </Reveal>
        </div>
      </Container>

      <section className="border-y border-selvedge bg-cloth">
        <Container className="py-16">
          <div className="grid gap-8 md:grid-cols-3">
            {VALUES.map((value, i) => (
              <Reveal key={value.label} delay={i * 90}>
                <div className="space-y-2">
                  <p className="font-mono text-[11px] uppercase tracking-[0.24em] text-indigo">
                    {value.label}
                  </p>
                  <p className="font-grotesk text-sm leading-relaxed text-ink-soft">
                    {value.line}
                  </p>
                </div>
              </Reveal>
            ))}
          </div>
        </Container>
      </section>

      <Container className="py-12">
        <p className="font-grotesk text-sm text-thread">
          Brixon and Brixon Italy are brands of Fine Thread Overseas.
        </p>
      </Container>
    </PublicLayout>
  )
}
