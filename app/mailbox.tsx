import { useState, useEffect } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Clock3,
  Mail,
  ShieldCheck,
  Search,
  Plus,
  ChevronRight,
} from 'lucide-react'
import { Field, values, fmt, localInput, type Send } from './ui'
import {
  type Workspace,
  label,
  consequential,
  destinations,
} from '../lib/model'
import {
  detect,
  phrases,
  signals,
  type Signal,
  type Suggestion,
  mailStage,
} from '../lib/mail'

type Props = { w: Workspace; open: (s: string) => void }
function GmailMark() {
  return (
    <svg aria-hidden="true" width="21" height="17" viewBox="0 0 24 18">
      <path fill="#4285f4" d="M0 4v12q0 2 2 2h3V7z" />
      <path fill="#34a853" d="M24 4v12q0 2-2 2h-3V7z" />
      <path fill="#ea4335" d="M5 1.5 12 7l7-5.5 1 5.5-8 6L4 7z" />
      <path fill="#c5221f" d="M0 4V2.5Q1-2 5 1.5v6.3z" />
      <path fill="#fbbc04" d="M24 4V2.5Q23-2 19 1.5v6.3z" />
    </svg>
  )
}
export function GmailLink({ w }: { w: Workspace }) {
  return (
    <a className="primary" href="#gmail">
      <span className="gmailMark">
        <GmailMark />
      </span>
      {w.gmail.email ? 'Search Gmail' : 'Connect Gmail'}
      <ArrowRight />
    </a>
  )
}
export function MailHome({
  w,
  open,
  applications = false,
}: Props & { applications?: boolean }) {
  return (
    <div className="mailHome">
      <div>
        <div className="eyebrow">
          <span className="blueDot" />
          {applications ? 'Applications' : 'Your workspace'}
        </div>
        <h1>
          {w.gmail.email ? (
            <>
              Find your <em>applications.</em>
            </>
          ) : (
            <>
              Start by connecting <em>Gmail.</em>
            </>
          )}
        </h1>
        <p>
          Turn application confirmations, recruiter replies and interview
          invites into a timeline for each role.
        </p>
        <div className="mailButtons">
          <GmailLink w={w} />
          <button className="link" onClick={() => open('Add application')}>
            Add manually
          </button>
        </div>
        <small>
          <ShieldCheck />
          Read-only access. You choose what to import.
        </small>
      </div>
      <div className="mailArt">
        <div className="paperDemo">
          <div className="between">
            <span className="eyebrow">Example timeline</span>
            <GmailMark />
          </div>
          <h3>Product Designer</h3>
          <div className="steps">
            <div>
              <Check />
              <span>
                Application submitted<small>Confirmation received</small>
              </span>
            </div>
            <div>
              <Mail />
              <span>
                Recruiter replied<small>Portfolio requested</small>
              </span>
            </div>
            <div>
              <Clock3 />
              <span>Awaiting further response</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
type ReviewProps = {
  w: Workspace
  send: Send
  busy: boolean
  item: Suggestion
  done: (id?: string) => void
}
function Review({ w, send, busy, item, done }: ReviewProps) {
  const options = w.applications
    .filter((a) => !a.archived_at)
    .map((a) => {
      const job = w.jobs.find((j) => j.id === a.job_id)!
      const company = w.companies.find((c) => c.id === job.company_id)!.name
      return { a, job, company }
    })
  const sameThread =
    item.thread_key &&
    w.mail.find((m) => m.thread_key === item.thread_key)?.application_id
  const exact = options.filter(
    (x) =>
      x.company.toLowerCase() === item.company.toLowerCase() &&
      x.job.title.toLowerCase() === item.title.toLowerCase(),
  )
  const initial =
    options.find((x) => x.a.id === sameThread) ||
    (exact.length === 1 ? exact[0] : undefined)
  const [target, setTarget] = useState(initial?.a.id || ''),
    [signal, setSignal] = useState<Signal>(item.signal)
  const [advance, setAdvance] = useState(false)
  const linked = options.find((x) => x.a.id === target)
  const stage = mailStage[signal]
  const needsConfirm = (!linked || advance) && consequential(stage)
  const older =
    linked &&
    w.mail.some(
      (m) => m.application_id === target && m.received_at > item.received_at,
    )
  return (
    <form
      className="stack reviewMail"
      onSubmit={async (e) => {
        const fields = values(e)
        const res = await send(
          {
            action: 'importMail',
            ...item,
            signal,
            target: target || undefined,
            company: linked?.company || fields.company,
            title: linked?.job.title || fields.title,
            excerpt: fields.excerpt,
            description: fields.description || '',
            applied_on: fields.applied_on || undefined,
            advance,
            confirm: fields.confirm === 'on',
          },
          'Email added to timeline',
        )
        if (res?.id) done(res.id)
      }}
    >
      <div>
        <h3>{item.subject}</h3>
        <small>
          {item.sender && item.sender + ' · '}
          {fmt(item.received_at, true)}
        </small>
      </div>
      <label>
        Application
        <select
          value={target}
          onChange={(e) => {
            setTarget(e.target.value)
            setAdvance(false)
          }}
        >
          <option value="">New application</option>
          {options.map((x) => (
            <option key={x.a.id} value={x.a.id}>
              {x.company} · {x.job.title} · {label(x.a.stage)}
            </option>
          ))}
        </select>
      </label>
      {!linked && (
        <div className="pair">
          <Field
            label="Company"
            name="company"
            required
            max={140}
            value={item.company}
          />
          <Field
            label="Job title"
            name="title"
            required
            max={160}
            value={item.title}
          />
        </div>
      )}
      <label>
        Timeline event
        <select
          value={signal}
          onChange={(e) => {
            setSignal(e.target.value as Signal)
            setAdvance(false)
          }}
        >
          {signals.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </label>
      {signal === 'Applied' && !linked?.a.applied_on && (
        <Field
          label="Date applied"
          name="applied_on"
          type="date"
          value={localInput(new Date(item.received_at)).slice(0, 10)}
        />
      )}
      {linked && destinations(linked.a.stage).includes(stage) && !older && (
        <label className="confirm">
          <input
            type="checkbox"
            checked={advance}
            onChange={(e) => setAdvance(e.target.checked)}
          />
          Change stage to {label(stage)}
        </label>
      )}
      <Field
        label="Email excerpt to save"
        name="excerpt"
        type="textarea"
        max={600}
        value={item.excerpt}
      />
      {!linked?.job.description && (
        <Field
          label="Job description"
          name="description"
          type="textarea"
          max={4000}
          value={item.description}
          placeholder="Optional · Add details from the posting"
        />
      )}
      <p className="caption">
        Saves the subject, sender, date and reviewed details to your private
        workspace.{' '}
        {linked && !advance
          ? 'The current stage stays unchanged.'
          : 'Stage after import · ' + label(stage)}
      </p>
      {needsConfirm && (
        <label className="confirm">
          <input type="checkbox" required name="confirm" />
          Confirm {label(stage)}
          {stage === 'REJECTED' ? ' and cancel pending reminders' : ''}
        </label>
      )}
      <div className="mailButtons">
        <button className="primary" disabled={busy}>
          <Plus />
          {target ? 'Add to timeline' : 'Import application'}
        </button>
        <button
          type="button"
          disabled={busy}
          className="link"
          onClick={() => done()}
        >
          Skip this email
        </button>
      </div>
    </form>
  )
}
export function Mailbox({
  w,
  open,
  send,
  busy,
  result,
}: Props & { send: Send; busy: boolean; result?: string }) {
  const [pending, set] = useState(''),
    [message, tell] = useState(''),
    [items, show] = useState<Suggestion[]>([]),
    [selected, select] = useState(0)
  const [paste, toggle] = useState(false),
    [last, latest] = useState('')
  const connected = w.gmail.email
  async function action(kind: string) {
    if (pending || busy) return
    set(kind)
    tell('')
    try {
      const res = await fetch('/api/gmail', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: kind, workspaceId: w.user.id }),
      })
      const data = await res.json()
      if (res.status === 401) {
        await send({ action: 'read' })
        return
      }
      if (!res.ok) {
        tell(data.error)
        return
      }
      if (kind === 'connect') {
        location.assign(data.url)
        return
      }
      if (kind === 'disconnect') {
        show([])
        await send({ action: 'read' })
        tell(
          data.revoked
            ? 'Gmail disconnected. Imported applications are still here.'
            : 'Connection removed. Revoke access in your Google Account as well.',
        )
        return
      }
      show(data.matches)
      select(0)
      tell(
        (data.matches.length
          ? 'Review each match before saving.'
          : 'No new application emails found.') +
          (data.limited
            ? ' More than 40 emails matched the search. Only the first 40 were checked.'
            : '') +
          (data.skipped
            ? ' Skipped ' +
              data.skipped +
              ' messages due to size or time limits.'
            : ''),
      )
    } catch {
      tell('Connection interrupted. Please try again.')
    } finally {
      set('')
    }
  }
  const item = items[selected]
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [item?.source_key, paste, message])
  return (
    <>
      <a className="back" href="#home">
        <ArrowLeft /> Home
      </a>
      <div className="hero">
        <h1>
          {item
            ? 'Review your matches'
            : paste
              ? 'Import an email'
              : connected
                ? 'Search Gmail'
                : 'Connect Gmail'}
        </h1>
      </div>
      {message && (
        <p className="muted" role="status">
          {message}
        </p>
      )}
      {result === 'failed' && !message && (
        <p role="alert" className="error">
          Gmail could not connect. Check your session and try again.
        </p>
      )}
      {result === 'cancelled' && !message && (
        <p className="muted">
          Connection cancelled. No messages were searched.
        </p>
      )}
      {last && (
        <a className="link" href={'#applications/' + last}>
          View updated timeline <ArrowRight />
        </a>
      )}
      {item ? (
        <div className="split">
          <Review
            key={item.source_key}
            {...{ w, send, busy, item }}
            done={(id) => {
              if (id) latest(id)
              const next = items.filter((m) => m !== item)
              show(next)
              select(0)
              tell(next.length ? '' : 'Review complete.')
              toggle(false)
              if (id && !next.length) location.hash = 'applications/' + id
            }}
          />
          <aside>
            <h3>
              To review <span>{items.length}</span>
            </h3>
            {items.map((m, i) => (
              <button
                key={m.source_key}
                className="mailChoice"
                aria-pressed={selected === i}
                disabled={busy}
                onClick={() => select(i)}
              >
                <span>
                  {m.subject}
                  <small>
                    {m.signal} · {fmt(m.received_at)}
                  </small>
                </span>
                <ChevronRight />
              </button>
            ))}
            <p className="caption">
              Skipped emails may appear in your next search.
            </p>
          </aside>
        </div>
      ) : (
        <div className="split">
          {paste ? (
            <form
              className="stack"
              onSubmit={async (e) => {
                const fields = values(e)
                const found = detect(fields.subject, fields.body, fields.sender)
                if (!found) {
                  tell(
                    'No clear application signal. Include the confirmation or interview wording, or add the role manually.',
                  )
                  return
                }
                const bytes = await crypto.subtle.digest(
                  'SHA-256',
                  new TextEncoder().encode(
                    [fields.subject.trim(), fields.body.trim()].join('\n'),
                  ),
                )
                const source_key =
                  'paste-' +
                  Array.from(new Uint8Array(bytes), (x) =>
                    x.toString(16).padStart(2, '0'),
                  ).join('')
                if (w.mail.some((m) => m.source_key === source_key)) {
                  tell('Already imported this message.')
                  return
                }
                show([
                  {
                    ...found,
                    received_at: new Date(fields.date).toISOString(),
                    source_key,
                    thread_key: null,
                  },
                ])
                select(0)
                tell('')
              }}
            >
              <p>
                Paste one job email. Detection runs in this browser and only
                reviewed fields are saved.
              </p>
              <Field name="subject" label="Subject" max={250} required />
              <Field name="sender" label="Sender (optional)" max={250} />
              <Field
                name="date"
                type="datetime-local"
                label="Received"
                required
                value={localInput(new Date())}
              />
              <Field
                name="body"
                type="textarea"
                label="Email text"
                required
                max={30000}
              />
              <div className="mailButtons">
                <button className="primary">
                  Preview match <ArrowRight />
                </button>
                <button
                  type="button"
                  className="link"
                  onClick={() => {
                    toggle(false)
                    tell('')
                  }}
                >
                  Cancel
                </button>
              </div>
            </form>
          ) : (
            <section>
              <h3 className="mailButtons">
                <GmailMark />
                {connected || 'Find your application emails'}
              </h3>
              <p className="muted">
                Search up to 40 keyword matches from the past 90 days, including
                LinkedIn application updates delivered to Gmail. Searches run
                only when you ask.
              </p>
              <details>
                <summary>See the search phrases</summary>
                <p className="prose">
                  {phrases.map((p) => '“' + p + '”').join(', ')}
                </p>
              </details>
              <p className="muted">
                Google’s permission covers your entire mailbox. Kubicle uses a
                keyword filter and checks matching emails for signs of a job
                application. It cannot send, edit or delete your email.
              </p>
              {w.gmail.configured ? (
                <button
                  disabled={!!pending}
                  className="primary"
                  onClick={() => action(connected ? 'scan' : 'connect')}
                >
                  {connected ? <Search /> : <ArrowRight />}
                  {pending === 'scan'
                    ? 'Searching Gmail…'
                    : connected
                      ? 'Find applications'
                      : 'Continue with Google'}
                </button>
              ) : (
                <p className="notice">
                  Google access hasn’t been set up for this workspace. You can
                  paste an application email to try the same detection.
                </p>
              )}
              <div>
                {' '}
                {!paste && (
                  <button
                    disabled={!!pending}
                    className={w.gmail.configured ? 'link' : 'primary mt-4'}
                    onClick={() => {
                      toggle(true)
                      tell('')
                    }}
                  >
                    <Mail /> Paste an email
                  </button>
                )}
              </div>
              {pending === 'scan' && (
                <p role="status">Checking matching emails…</p>
              )}
              {connected && (
                <details className="mt-5">
                  <summary>Disconnect Gmail</summary>
                  <p>
                    Stops access and removes the saved connection. Imported
                    records stay until you delete them.
                  </p>
                  <button
                    className="danger"
                    disabled={!!pending}
                    onClick={() => action('disconnect')}
                  >
                    Disconnect Gmail
                  </button>
                </details>
              )}
            </section>
          )}
          <aside>
            <h3>Your privacy</h3>
            <p className="muted">
              Matching emails appear here for review. You can correct details,
              trim the excerpt or skip a message. Nothing is imported until you
              approve it.
            </p>
            <p className="muted">
              Your connection is encrypted and stays active until you disconnect
              from Profile or Google revokes it. Delete an application to remove
              its saved emails.
            </p>
            <p className="muted">
              <a href="/privacy">How Kubicle uses Gmail data</a>
            </p>
            <div>
              <button
                className="link"
                disabled={!!pending}
                onClick={() => open('Add application')}
              >
                <Plus /> Add manually
              </button>
            </div>
          </aside>
        </div>
      )}
    </>
  )
}
