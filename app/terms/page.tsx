import { Contact, LegalPage, contactEmail } from '../legal'

export const metadata = {
  title: 'Terms of use — Kubicle',
  description: 'The terms for using the Kubicle private beta.',
}

export default async function Terms() {
  const email = await contactEmail()
  return (
    <LegalPage title="Terms of use" updated="26 December 2026">
      <p>
        These terms apply when you use Kubicle. By creating an account you agree
        to them and to the <a href="/privacy">privacy policy</a>.
      </p>

      <h2>A private beta</h2>
      <p>
        Kubicle is an early version offered to invited testers. Features may
        change, and the service may be interrupted or end. We will give you
        reasonable notice before closing the beta so you can export your data.
      </p>

      <h2>Your account</h2>
      <p>
        You need a valid email address and must be at least 16. Keep your
        password private; you are responsible for activity in your account. Tell
        us at <Contact email={email} /> if you think someone else has used it.
      </p>

      <h2>Your content</h2>
      <p>
        What you add to Kubicle, including notes, documents and the emails you
        approve, stays yours. You give us permission only to store and process
        it to run the service for you. Only add documents and information you
        have the right to use.
      </p>

      <h2>Gmail</h2>
      <p>
        Connecting Gmail is optional and read-only. Kubicle suggests application
        updates from your email; always review them before importing, because
        detection can miss or misread messages.
      </p>

      <h2>Acceptable use</h2>
      <p>
        Do not misuse Kubicle: no attempts to access other people&apos;s data,
        overload or probe the service, or use it for anything unlawful. We may
        suspend accounts that put the service or other users at risk.
      </p>

      <h2>No guarantees</h2>
      <p>
        Kubicle is provided as it is during the beta, without warranties. Keep
        your own copies of anything important; the export in Profile makes that
        easy. To the extent the law allows, we are not liable for indirect
        losses or for missed opportunities, deadlines or reminders.
      </p>

      <h2>Ending</h2>
      <p>
        You can delete your account at any time from Profile. If these terms
        change, we will update the date above and tell you before significant
        changes take effect.
      </p>

      <h2>Contact</h2>
      <p>
        <Contact email={email} />
      </p>
    </LegalPage>
  )
}
