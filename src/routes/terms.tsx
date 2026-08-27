import { createFileRoute } from '@tanstack/react-router'
import PublicLayout from '../components/PublicLayout'
import { LegalLayout, LegalSection } from '../components/marketing'

export const Route = createFileRoute('/terms')({ component: TermsPage })

function TermsPage() {
  return (
    <PublicLayout>
      <LegalLayout title="Terms & Conditions" updated="Last updated: August 2026">
        <LegalSection n={1} heading="Acceptance">
          <p>
            These terms govern your use of this website and the wholesale supply
            of fabrics by Fine Thread Overseas, which trades under the brands
            Brixon and Brixon Italy. By using this site or placing an order with
            us, you agree to these terms.
          </p>
        </LegalSection>
        <LegalSection n={2} heading="About us">
          <p>
            Fine Thread Overseas is a fabric supplier based at D-49, Third Floor,
            Defence Colony, New Delhi – 110024, India. GSTIN 07AAGFF6968C1ZA.
            You can reach us at info@brixonitaly.com or +91 98733 55999.
          </p>
        </LegalSection>
        <LegalSection n={3} heading="Products & wholesale supply">
          <p>
            We supply fabrics on a business-to-business, wholesale basis.
            Product descriptions, weights and shades are given in good faith.
            Fabric is a natural product: variation in shade, hand and weave
            within normal commercial tolerances is inherent and is not a defect.
          </p>
        </LegalSection>
        <LegalSection n={4} heading="Orders & confirmation">
          <p>
            An order is confirmed once we accept it. Because fabric is cut and
            prepared to order, a confirmed order is binding and cannot be
            cancelled once accepted.
          </p>
        </LegalSection>
        <LegalSection n={5} heading="Pricing">
          <p>
            Prices are wholesale and, unless stated otherwise, are exclusive of
            taxes. GST is applied as required by law. Prices may change until an
            order is confirmed.
          </p>
        </LegalSection>
        <LegalSection n={6} heading="Payment">
          <p>
            Payment is due as agreed for your account. Online payments are
            handled by a third-party payment gateway; we do not store your card
            details.
          </p>
        </LegalSection>
        <LegalSection n={7} heading="Delivery">
          <p>
            Delivery timelines are estimates and are not guaranteed. Risk in the
            goods passes to you on delivery.
          </p>
        </LegalSection>
        <LegalSection n={8} heading="Cancellations & returns">
          <p>
            Cancellations and returns are governed by our Refund & Cancellation
            Policy.
          </p>
        </LegalSection>
        <LegalSection n={9} heading="Intellectual property">
          <p>
            The Brixon and Brixon Italy names, along with the content of this
            site, are the property of Fine Thread Overseas and may not be used
            without permission.
          </p>
        </LegalSection>
        <LegalSection n={10} heading="Limitation of liability">
          <p>
            To the extent permitted by law, our liability in connection with any
            order is limited to the value of the goods supplied. We are not
            liable for indirect or consequential losses.
          </p>
        </LegalSection>
        <LegalSection n={11} heading="Governing law">
          <p>
            These terms are governed by the laws of India, and the courts of New
            Delhi have jurisdiction.
          </p>
        </LegalSection>
        <LegalSection n={12} heading="Contact">
          <p>
            Questions about these terms? Contact us at info@brixonitaly.com or
            +91 98733 55999.
          </p>
        </LegalSection>
      </LegalLayout>
    </PublicLayout>
  )
}
