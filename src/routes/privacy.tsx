import { createFileRoute } from '@tanstack/react-router'
import PublicLayout from '../components/PublicLayout'
import { LegalLayout, LegalSection } from '../components/marketing'

export const Route = createFileRoute('/privacy')({ component: PrivacyPage })

function PrivacyPage() {
  return (
    <PublicLayout>
      <LegalLayout title="Privacy Policy" updated="Last updated: August 2026">
        <LegalSection n={1} heading="Introduction">
          <p>
            Fine Thread Overseas, operating the Brixon and Brixon Italy brands,
            respects your privacy. This policy explains how we handle
            information across this website and the Brixon buyer app.
          </p>
        </LegalSection>
        <LegalSection n={2} heading="Who we are">
          <p>
            Fine Thread Overseas, D-49, Third Floor, Defence Colony, New Delhi –
            110024, India. GSTIN 07AAGFF6968C1ZA. Contact:
            info@brixonitaly.com.
          </p>
        </LegalSection>
        <LegalSection n={3} heading="Information we collect">
          <p>
            For approved buyers using the app: your name, business and party
            details, contact email and phone, and your order and enquiry
            activity. For website visitors: basic technical data and server logs,
            and any emails you send us. We do not collect or store payment card
            details — these are handled by our payment gateway.
          </p>
        </LegalSection>
        <LegalSection n={4} heading="How we use it">
          <p>
            To operate the catalogue and ordering; to process and fulfil orders
            and enquiries; for account and support communications; and to meet
            our legal and tax obligations.
          </p>
        </LegalSection>
        <LegalSection n={5} heading="Legal basis">
          <p>
            We process information to perform our contract with you, to comply
            with legal obligations, and, where applicable, with your consent.
          </p>
        </LegalSection>
        <LegalSection n={6} heading="Sharing">
          <p>
            We share information only as needed — with our payment gateway,
            logistics partners, and where required by law. We do not sell your
            data.
          </p>
        </LegalSection>
        <LegalSection n={7} heading="Storage & security">
          <p>
            Data is held with a reputable, secure cloud provider. We apply
            reasonable technical and organisational measures and restrict access
            to those who need it.
          </p>
        </LegalSection>
        <LegalSection n={8} heading="Retention">
          <p>
            We keep information for as long as needed to provide our service and
            to meet legal and tax requirements, after which it is deleted or
            anonymised.
          </p>
        </LegalSection>
        <LegalSection n={9} heading="Your rights">
          <p>
            You may request access to, correction of, or deletion of your
            personal information, subject to our legal retention obligations.
          </p>
        </LegalSection>
        <LegalSection n={10} heading="Third-party services">
          <p>
            We rely on cloud hosting, email delivery and a payment gateway. These
            providers process data under their own terms.
          </p>
        </LegalSection>
        <LegalSection n={11} heading="Children">
          <p>
            Our service is for business use and is not directed at children.
          </p>
        </LegalSection>
        <LegalSection n={12} heading="Changes">
          <p>
            We may update this policy from time to time; the latest version is
            always posted here.
          </p>
        </LegalSection>
        <LegalSection n={13} heading="Contact">
          <p>
            For any privacy question, contact us at info@brixonitaly.com or +91
            98733 55999.
          </p>
        </LegalSection>
      </LegalLayout>
    </PublicLayout>
  )
}
