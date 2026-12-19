import { useState } from 'react'
import { CalendarDays, Pencil, Trash2 } from 'lucide-react'
import type { Application, Workspace, Reminder, Note } from '../lib/model'
import { Field, Pick, fmt, values, zone, localInput, type Send } from './ui'
type Actions = { send: Send; busy: boolean }
type Scope = Actions & { app: Application; w: Workspace }

export function ReminderControl({ r, send, busy }: { r: Reminder } & Actions) {
  const [edit, toggle] = useState(false)
  const [invalid, fail] = useState(false)
  const act = (operation: string, due_at?: string) =>
    send(
      {
        action: 'reminderAction',
        operation,
        due_at,
        id: r.application_id,
        reminderId: r.id,
      },
      'Reminder updated',
    )
  return (
    <div className="reminder">
      <div className="actionRow">
        <CalendarDays />
        <span>
          <strong>{r.description}</strong>
          <small>
            {r.kind} · {fmt(r.due_at, true)} · {zone()}
          </small>
        </span>
      </div>
      <div className="mini">
        <button disabled={busy} onClick={() => act('Complete')}>
          Complete
        </button>
        <button disabled={busy} onClick={() => act('Snooze')}>
          Snooze 1 hour
        </button>
        <button onClick={() => toggle(!edit)}>
          {edit ? 'Cancel' : 'Reschedule'}
        </button>
        <button disabled={busy} onClick={() => act('Dismiss')}>
          Dismiss
        </button>
      </div>
      {edit && (
        <form
          className="stack"
          onSubmit={async (e) => {
            const input = values(e).due_at,
              d = new Date(input)
            if (isNaN(+d) || localInput(d) !== input) {
              fail(true)
              return
            }
            if (await act('Reschedule', d.toISOString())) toggle(false)
          }}
        >
          <Field
            label="New date and time"
            name="due_at"
            type="datetime-local"
            required
            value={localInput(new Date(r.due_at))}
          />
          {invalid && <p className="error">Choose a valid local time.</p>}
          <button disabled={busy} className="outline">
            Update reminder
          </button>
        </form>
      )}
    </div>
  )
}
function Entry({ n, app, send, busy }: { n: Note } & Omit<Scope, 'w'>) {
  const [mode, set] = useState('')
  const change = (action: string, content?: string) =>
    send({ action, id: app.id, noteId: n.id, content }, 'Updated')
  return (
    <div className="entryRow">
      {mode === 'edit' ? (
        <form
          className="stack"
          onSubmit={async (e) => {
            if (await change('editNote', values(e).content)) set('')
          }}
        >
          <Field
            type="textarea"
            label="Edit entry"
            value={n.content}
            name="content"
            max={10000}
            required
          />
          <div className="tools">
            <button disabled={busy} className="outline">
              Save entry
            </button>
            <button type="button" className="link" onClick={() => set('')}>
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <>
          <div className="between">
            <small>
              {n.kind} · {fmt(n.created_at, true)}
            </small>
            {!app.archived_at && (
              <div className="tools">
                <button
                  className="icon"
                  aria-label="Edit entry"
                  onClick={() => set('edit')}
                >
                  <Pencil />
                </button>
                <button
                  className="icon"
                  aria-label="Remove entry"
                  onClick={() => set('remove')}
                >
                  <Trash2 />
                </button>
              </div>
            )}
          </div>
          {['Task', 'Question', 'Requirement'].includes(n.kind) ? (
            <label className={'confirm prose ' + (n.done ? 'done' : '')}>
              <input
                disabled={busy || !!app.archived_at}
                type="checkbox"
                checked={n.done}
                onChange={() => change('toggleNote')}
              />
              {n.content}
            </label>
          ) : (
            <p className="prose">{n.content}</p>
          )}
          {mode === 'remove' && (
            <div className="tools">
              <button
                className="danger"
                disabled={busy}
                onClick={() => change('deleteNote')}
              >
                Delete permanently
              </button>
              <button className="link" onClick={() => set('')}>
                Cancel
              </button>
            </div>
          )}
        </>
      )}
    </div>
  )
}
export function Notes({
  w,
  app,
  send,
  busy,
  mode,
}: { mode: 'notes' | 'activity' | 'preparation' } & Scope) {
  const prep = mode === 'preparation',
    activity = mode === 'activity'
  const notes = w.notes.filter(
    (n) =>
      n.application_id === app.id &&
      (prep ? n.kind !== 'Note' : n.kind === 'Note'),
  )
  const job = w.jobs.find((j) => j.id === app.job_id)!
  const tasks = notes.filter((n) =>
    ['Task', 'Question', 'Requirement'].includes(n.kind),
  )
  return (
    <section>
      <h3>
        {prep
          ? 'Interview preparation'
          : activity
            ? 'Record activity'
            : 'Private notes'}
      </h3>
      {prep && (
        <>
          <p className="muted">
            {tasks.length
              ? tasks.filter((n) => n.done).length +
                ' of ' +
                tasks.length +
                ' items practised'
              : 'Build a checklist from the requirements for this role.'}
          </p>
          {job.description && (
            <details>
              <summary>Review job description</summary>
              <p className="prose">{job.description}</p>
            </details>
          )}
        </>
      )}
      {!app.archived_at && (
        <form
          className="stack"
          onSubmit={async (e) => {
            const form = e.currentTarget,
              fields = values(e)
            if (
              await send(
                {
                  action: 'note',
                  id: app.id,
                  kind: activity ? 'Activity' : 'Note',
                  ...fields,
                },
                'Entry added',
              )
            )
              form.reset()
          }}
        >
          {prep && (
            <Pick
              name="kind"
              label="Entry type"
              options={['Task', 'Question', 'Requirement', 'Preparation note']}
            />
          )}
          <textarea
            aria-label={
              activity
                ? 'Activity'
                : prep
                  ? 'Preparation entry'
                  : 'Private note'
            }
            name="content"
            maxLength={10000}
            required
            placeholder={
              activity
                ? 'What happened?'
                : prep
                  ? 'Add a task, practice question, requirement or note…'
                  : 'Add a note for this role…'
            }
          />
          <button className="outline self-start" disabled={busy}>
            {activity
              ? 'Log activity'
              : prep
                ? 'Add to preparation'
                : 'Add note'}
          </button>
        </form>
      )}
      {!activity &&
        notes.map((n) => <Entry key={n.id} {...{ app, n, busy, send }} />)}
    </section>
  )
}
export function Draft({ w, app, busy, send }: Scope) {
  const draft = w.conversations.find((c) => c.application_id === app.id)
  return (
    <section>
      <h3>AI Chat</h3>
      <p className="muted">
        AI is unavailable. No provider is connected. Save a private question for
        this role without sending it anywhere.
      </p>
      <form
        className="stack"
        onSubmit={(e) =>
          send({ action: 'draft', id: app.id, ...values(e) }, 'Draft saved')
        }
      >
        <Field
          label="Your question"
          type="textarea"
          name="draft"
          max={8000}
          value={draft?.draft}
        />
        <button
          disabled={busy || !!app.archived_at}
          className="outline self-start"
        >
          Save private draft
        </button>
      </form>
    </section>
  )
}
export function DeleteApp({ app, send, busy }: Omit<Scope, 'w'>) {
  const [armed, set] = useState(false)
  return (
    <div className="destructive">
      {armed ? (
        <>
          <p>
            This removes the role, its notes, history and reminders permanently.
          </p>
          <div className="tools">
            <button
              className="danger"
              disabled={busy}
              onClick={async () => {
                if (
                  await send(
                    { action: 'deleteApplication', id: app.id, confirm: true },
                    'Application deleted',
                  )
                )
                  location.hash = 'applications'
              }}
            >
              Delete permanently
            </button>
            <button className="link" onClick={() => set(false)}>
              Cancel
            </button>
          </div>
        </>
      ) : (
        <button className="danger" onClick={() => set(true)}>
          Delete application
        </button>
      )}
    </div>
  )
}

export function AccountForm({
  send,
  modal,
  busy,
}: Actions & { modal: string }) {
  const deleting = modal === 'Delete account'
  return (
    <form
      className="stack"
      onSubmit={async (e) => {
        const res = await send(
          { action: deleting ? 'deleteAccount' : 'export', ...values(e) },
          deleting ? 'Account deleted' : 'Export ready',
        )
        if (!deleting && res?.workspace) {
          const href =
            res.download ||
            URL.createObjectURL(
              new Blob([JSON.stringify(res.workspace, null, 2)], {
                type: 'application/json',
              }),
            )
          const a = document.createElement('a')
          a.href = href
          a.download =
            'Kubicle-' + new Date().toISOString().slice(0, 10) + '.json'
          a.click()
          if (!res.download) setTimeout(() => URL.revokeObjectURL(href), 5000)
        }
      }}
    >
      <p>
        {deleting
          ? 'This permanently erases your account, applications, notes, companies, saved jobs, documents and reminders. Encrypted backups expire under the backup retention policy.'
          : 'Download your private workspace and history as JSON. Keep the file somewhere safe.'}
      </p>
      <Field
        type="password"
        name="password"
        label="Current password"
        required
        autoComplete="current-password"
      />
      {deleting && (
        <Field name="confirm" label="Type DELETE to confirm" required />
      )}
      <button disabled={busy} className={deleting ? 'danger' : 'primary'}>
        {deleting ? 'Permanently delete account' : 'Download JSON'}
      </button>
    </form>
  )
}
