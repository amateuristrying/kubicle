import { Contact, LegalPage, contactEmail } from '../legal'

export const metadata = {
  title: 'Privacy policy — Kubicle',
  description:
    'What Kubicle collects, how Gmail data is used and how to delete your account.',
}

export default async function Privacy() {
  const email = await contactEmail()
  return (
    <LegalPage title="Privacy policy" updated="26 December 2026">
      <p>
        Kubicle helps you keep track of your job search. This policy explains
        what we store, why, who processes it for us and how you can export or
        delete it. Kubicle is in a private beta.
      </p>

      <h2>What we collect</h2>
      <ul>
        <li>
          <strong>Your account.</strong> Your email address and the name you
          give us. Your password is stored only as a one-way hash. We keep
          session records so you stay signed in, and one-time verification and
          recovery codes, stored hashed, which expire after ten minutes.
        </li>
        <li>
          <strong>Your workspace.</strong> The applications, stages and history,
          companies, saved jobs, interview checklists, reminders and notes you
          enter, and the PDF documents you upload.
        </li>
        <li>
          <strong>Gmail, only if you connect it.</strong> See the next section.
        </li>
        <li>
          <strong>Security records.</strong> Limited request information, such
          as sign-in attempts, used to protect accounts and keep the service
          running. Kubicle has no advertising or analytics trackers.
        </li>
      </ul>

      <h2>Gmail data</h2>
      <p>
        Connecting Gmail is optional. Kubicle asks Google only for read-only
        access (<code>gmail.readonly</code>). It never sends, deletes, labels or
        changes your email and never downloads attachments.
      </p>
      <ul>
        <li>
          Kubicle searches your mailbox only when you ask it to. A search looks
          at up to 40 messages from the last 90 days that look like job
          applications or replies.
        </li>
        <li>
          Matching messages are shown to you as previews so you can review them.
          Previews you do not approve are not saved.
        </li>
        <li>
          When you approve a message, Kubicle saves its sender, subject, date
          received, the excerpt you reviewed and identifiers stored as hashes,
          and adds it to the application you chose.
        </li>
        <li>
          The access token Google gives Kubicle is encrypted and kept until you
          disconnect Gmail or delete your account. Disconnecting keeps the
          messages you already approved. You can also remove Kubicle&apos;s
          access at any time in your Google Account under Security, Third-party
          access.
        </li>
      </ul>
      <p>
        Kubicle&apos;s use and transfer to any other app of information received
        from Google APIs will adhere to the{' '}
        <a href="https://developers.google.com/terms/api-services-user-data-policy">
          Google API Services User Data Policy
        </a>
        , including the Limited Use requirements. Gmail data is used only to
        show and save the application updates you approve. It is not sold, not
        used for advertising, not used to train AI models and not read by
        people, except with your permission, for security, or where the law
        requires it.
      </p>

      <h2>How we use your information</h2>
      <ul>
        <li>To provide your workspace and the features you use.</li>
        <li>
          To send account email: sign-up verification, password recovery and
          notices about your account. Kubicle sends no marketing email, and
          reminders appear in the app rather than by email.
        </li>
        <li>To keep the service secure, prevent abuse and fix problems.</li>
      </ul>

      <h2>Who processes your data</h2>
      <p>
        Amazon Web Services hosts the application and database, stores documents
        and backups, and sends account email, in its Mumbai, India region.
        Cloudflare provides the domain&apos;s DNS, encryption in transit and
        network protection. Both act on our instructions. We do not sell your
        data or share it with anyone else, except where the law requires it.
      </p>

      <h2>How long we keep it</h2>
      <p>
        We keep your data while your account is open. Deleting your account
        removes your identity, workspace, saved emails and documents. Daily
        database backups are kept for 30 days, and a deleted account is never
        restored from a backup. Data export files expire after one day.
      </p>

      <h2>Your choices</h2>
      <ul>
        <li>Export everything in your workspace from Profile.</li>
        <li>Delete your account from Profile. Deletion is permanent.</li>
        <li>
          Disconnect Gmail from Profile, or revoke access in your Google
          Account.
        </li>
        <li>
          Ask us about your data, or to correct it, at <Contact email={email} />
          .
        </li>
      </ul>

      <h2>Security</h2>
      <p>
        Connections use HTTPS. Each workspace is isolated in the database,
        documents are stored privately and opened through short-lived links, and
        Gmail tokens are encrypted. No system is perfectly secure, so please use
        a unique password.
      </p>

      <h2>Children</h2>
      <p>Kubicle is not intended for anyone under 16.</p>

      <h2>Changes</h2>
      <p>
        If we change this policy we will update the date above, and tell you in
        the app or by email before a significant change takes effect.
      </p>

      <h2>Contact</h2>
      <p>
        Questions about privacy: <Contact email={email} />.
      </p>
    </LegalPage>
  )
}
