import { connection } from 'next/server'

/** The published contact for privacy and account questions, read per request from PRIVACY_EMAIL. */
export async function contactEmail() {
  await connection()
  return process.env.PRIVACY_EMAIL?.trim() || ''
}

export function Contact({ email }: { email: string }) {
  return email ? (
    <a href={'mailto:' + email}>{email}</a>
  ) : (
    <span>the address listed here before launch</span>
  )
}

function Mark() {
  return (
    <svg
      viewBox="0 0 30 30"
      width="30"
      height="30"
      fill="currentColor"
      aria-hidden
    >
      {[0, 4, 5, 8, 10, 11, 12, 15, 18, 20, 24].map((i) => (
        <circle
          key={i}
          cx={3 + (i % 5) * 6}
          cy={3 + Math.floor(i / 5) * 6}
          r="2.45"
        />
      ))}
    </svg>
  )
}

/** Shared frame for the privacy policy and terms: the Kubicle sheet with a readable column. */
export function LegalPage({
  title,
  updated,
  children,
}: {
  title: string
  updated: string
  children: React.ReactNode
}) {
  return (
    <div className="juice legal">
      <header className="legal-top">
        <a href="/" aria-label="Kubicle home" className="brand">
          <Mark /> Kubicle
        </a>
      </header>
      <main className="legal-body">
        <h1>{title}</h1>
        <p className="legal-updated">Last updated {updated}</p>
        {children}
      </main>
      <footer className="legal-foot">
        <a href="/privacy">Privacy policy</a>
        <a href="/terms">Terms of use</a>
        <a href="/">Home</a>
      </footer>
    </div>
  )
}
