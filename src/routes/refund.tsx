import { createFileRoute } from '@tanstack/react-router'
import PublicLayout from '../components/PublicLayout'
import { LegalLayout, LegalSection } from '../components/marketing'

export const Route = createFileRoute('/refund')({ component: RefundPage })

function RefundPage() {
  return (
    <PublicLayout>
      <LegalLayout
        title="Refund & Cancellation Policy"
        updated="Last updated: August 2026"
      >
        <p className="font-grotesk text-[15px] leading-relaxed text-ink-soft">
          This policy applies to wholesale orders supplied by Fine Thread
          Overseas under the Brixon and Brixon Italy brands.
        </p>

        <LegalSection n={1} heading="Cut-to-order goods">
          <p>
            Fabric is cut and prepared specifically for your order. Once an order
            is confirmed and accepted, it is non-refundable and cannot be
            cancelled, because cut cloth cannot be returned to stock or resold as
            standard.
          </p>
        </LegalSection>
        <LegalSection n={2} heading="Order cancellation">
          <p>
            There is no cancellation window once an order is confirmed. Please
            review your order carefully before confirming it.
          </p>
        </LegalSection>
        <LegalSection n={3} heading="Defective or damaged goods">
          <p>
            If goods arrive defective or damaged, raise a claim within 7 days of
            delivery. Claims require clear evidence — photographs and/or a video
            taken at the time of opening the consignment, which we treat as the
            source of truth. Claims without such evidence cannot be assessed.
          </p>
        </LegalSection>
        <LegalSection n={4} heading="Assessment">
          <p>
            Valid claims are assessed promptly. Where a defect is confirmed, we
            provide a replacement or, at our discretion, a refund for the
            affected goods.
          </p>
        </LegalSection>
        <LegalSection n={5} heading="Refund processing">
          <p>
            Approved refunds are processed within 7–10 business days to the
            original payment method.
          </p>
        </LegalSection>
        <LegalSection n={6} heading="Not covered">
          <p>
            Natural variation within commercial tolerances — shade, hand and
            weave — is not covered, nor are issues arising after fabric has been
            cut, washed or processed by the buyer.
          </p>
        </LegalSection>
        <LegalSection n={7} heading="Contact">
          <p>
            To raise a claim, contact us at info@brixonitaly.com or +91 98733
            55999.
          </p>
        </LegalSection>
      </LegalLayout>
    </PublicLayout>
  )
}
