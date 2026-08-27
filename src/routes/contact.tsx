import { createFileRoute } from '@tanstack/react-router'
import PublicLayout from '../components/PublicLayout'
import Reveal from '../components/Reveal'
import { Container, PageHeader, btnPrimary } from '../components/marketing'

export const Route = createFileRoute('/contact')({ component: ContactPage })

function ContactPage() {
  return (
    <PublicLayout>
      <PageHeader
        eyebrow="Contact"
        title="Talk to us."
        lead="For wholesale enquiries, ranges, availability or account access — reach us directly. We answer."
      />

      <Container className="py-14">
        <div className="grid gap-12 md:grid-cols-[1.2fr_1fr]">
          <Reveal>
            <address className="not-italic">
              <p className="font-fraunces text-2xl text-ink">
                Fine Thread Overseas
              </p>
              <div className="mt-6 space-y-5 font-grotesk text-base leading-relaxed text-ink-soft">
                <p>D-49, Third Floor, Defence Colony, New Delhi – 110024, India</p>
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-[0.24em] text-thread">
                    Phone
                  </p>
                  <p className="mt-1">
                    <a
                      href="tel:+919873355999"
                      className="font-mono text-ink hover:text-indigo"
                    >
                      +91 98733 55999
                    </a>
                  </p>
                </div>
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-[0.24em] text-thread">
                    Email
                  </p>
                  <p className="mt-1 space-x-1">
                    <a
                      href="mailto:info@brixonitaly.com"
                      className="text-indigo hover:underline"
                    >
                      info@brixonitaly.com
                    </a>
                    <span className="text-thread">·</span>
                    <a
                      href="mailto:office@finethreadoverseas.com"
                      className="text-indigo hover:underline"
                    >
                      office@finethreadoverseas.com
                    </a>
                  </p>
                </div>
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-[0.24em] text-thread">
                    GSTIN
                  </p>
                  <p className="mt-1 font-mono text-ink">07AAGFF6968C1ZA</p>
                </div>
              </div>
            </address>
          </Reveal>

          <Reveal delay={120}>
            <div className="rounded-2xl border border-selvedge bg-cloth p-7">
              <p className="font-grotesk text-base leading-relaxed text-ink-soft">
                Tell us what you make, the fabrics you're after, and your typical
                order size — it helps us point you to the right range quickly.
              </p>
              <div className="mt-7">
                <a href="/login" className={btnPrimary}>
                  Sign in to the Brixon catalogue
                </a>
              </div>
            </div>
          </Reveal>
        </div>
      </Container>
    </PublicLayout>
  )
}
