import { useState } from 'react'
import { Mail, Clock3, Copy } from 'lucide-react'
import { type Workspace, type Application, closed } from '../lib/model'
import { nextStep } from '../lib/mail'
import { fmt, type Send } from './ui'

export function MailTimeline({
  w,
  app,
  company,
  title,
  send,
  busy,
}: {
  w: Workspace
  app: Application
  company: string
  title: string
  send: Send
  busy: boolean
}) {
  const messages = w.mail.filter((m) => m.application_id === app.id)
  const [draft, edit] = useState(''),
    [status, report] = useState('')
  const active = !app.archived_at && !closed(app.stage)
  if (!messages.length) return null
  return (
    <section>
      <h3>Application timeline</h3>
      <div className="steps">
        {app.applied_on && !messages.some((m) => m.signal === 'Applied') && (
          <div>
            <Clock3 />
            <span>
              Applied<small>{fmt(app.applied_on)}</small>
            </span>
          </div>
        )}
        {messages.map((m) => (
          <div key={m.source_key}>
            <Mail />
            <details>
              <summary>
                {m.signal}
                <small>
                  {fmt(m.received_at, true)} · {m.subject}
                </small>
              </summary>
              {m.sender && <small>From {m.sender}</small>}
              <p className="prose">{m.excerpt}</p>
            </details>
          </div>
        ))}
        {active && nextStep(app.stage) && (
          <div>
            <Clock3 />
            <span>{nextStep(app.stage)}</span>
          </div>
        )}
      </div>
      {active && (
        <details
          className="followup"
          onToggle={(e) => {
            if (e.currentTarget.open && !draft)
              edit(
                'Hello ' +
                  company +
                  ' team,\n\nI’m following up on my application for the ' +
                  title +
                  ' role. I’m still interested and would appreciate any updates on next steps. Is there anything else I can share?\n\nThank you' +
                  (w.profile?.display_name
                    ? ',\n' + w.profile.display_name
                    : '!'),
              )
          }}
        >
          <summary>Request a follow-up</summary>
          <label>
            Follow-up draft
            <textarea
              rows={7}
              value={draft}
              onChange={(e) => {
                edit(e.target.value)
                report('')
              }}
              maxLength={8000}
            />
          </label>
          <p className="caption">
            Copy this into your email client to send it. Kubicle never sends it.
          </p>
          <div className="mailButtons">
            <button
              className="outline"
              disabled={!draft.trim()}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(draft)
                  report('Draft copied.')
                } catch {
                  report('Select the draft and copy it manually.')
                }
              }}
            >
              <Copy />
              Copy draft
            </button>
            <button
              className="link"
              disabled={
                busy ||
                !draft.trim() ||
                w.notes.some(
                  (n) =>
                    n.application_id === app.id &&
                    n.content === 'Follow-up draft\n' + draft,
                )
              }
              onClick={async () => {
                if (
                  await send(
                    {
                      action: 'note',
                      id: app.id,
                      kind: 'Note',
                      content: 'Follow-up draft\n' + draft,
                    },
                    'Draft saved to notes',
                  )
                )
                  report('Saved to private notes.')
              }}
            >
              Save to notes
            </button>
          </div>
          <p role="status">{status}</p>
        </details>
      )}
    </section>
  )
}
