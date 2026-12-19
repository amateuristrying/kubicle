import { MailTimeline } from './mail-timeline'
import { CompanyPanel } from './catalogue'
import { Documents } from './documents'
import { Draft, Notes, ReminderControl, DeleteApp } from './tools'
import { useState, type FormEvent } from 'react'
import {
  Plus,
  ArrowLeft,
  ChevronDown,
  Search,
  Archive,
  ArchiveRestore,
  Pencil,
  ArrowUpRight,
} from 'lucide-react'
import {
  Field,
  Pick,
  Source,
  fmt,
  localInput,
  zone,
  values,
  type Send,
} from './ui'
import {
  type Workspace,
  type Application,
  type Stage,
  type Job,
  stages,
  closed,
  consequential,
  label,
  destinations,
} from '../lib/model'

export function details(w: Workspace, a: Application) {
  const j = w.jobs.find((x) => x.id === a.job_id)!
  const c = w.companies.find((x) => x.id === j.company_id)!
  const pending = w.reminders.filter(
    (r) => r.application_id === a.id && r.status === 'pending',
  )
  return { j, c, pending }
}
export function Timeline({ w, only }: { w: Workspace; only?: string }) {
  return (
    <div className="timeline">
      {w.events
        .filter((e) => !only || e.application_id === only)
        .slice(0, only ? undefined : 6)
        .map((e) => {
          const { j, c } = details(
            w,
            w.applications.find((a) => a.id === e.application_id)!,
          )
          return (
            <a
              key={e.id}
              href={'#applications/' + e.application_id + '/activity'}
            >
              <i />
              <span>
                <b>
                  {e.kind === 'reminder'
                    ? e.detail.replace(
                        /\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/,
                        (d) => fmt(d, true),
                      )
                    : e.detail}
                </b>
                <small>
                  {only ? 'You' : c.name + ' · ' + j.title} ·{' '}
                  {fmt(e.created_at, true)}
                </small>
              </span>
            </a>
          )
        })}
    </div>
  )
}
function StageTag({ app }: { app: Application }) {
  return (
    <span
      className={'tag ' + (app.archived_at || closed(app.stage) ? 'dim' : '')}
    >
      <i />
      {app.archived_at ? 'Archived' : label(app.stage)}
    </span>
  )
}
export function Tile({ name }: { name: string }) {
  return (
    <span className="tile" aria-hidden>
      {name.trim().slice(0, 1).toUpperCase()}
    </span>
  )
}
export function Role({
  w,
  a,
  full = false,
}: {
  w: Workspace
  a: Application
  full?: boolean
}) {
  const { j, c, pending } = details(w, a)
  return (
    <a
      href={'#applications/' + a.id}
      className={'role ' + (full ? 'full' : '')}
    >
      <Tile name={c.name} />
      <span>
        <strong>{j.title}</strong>
        <small>
          {c.name}
          {j.location ? ' · ' + j.location : ''}
        </small>
      </span>
      {full && (
        <>
          <span className="meta">{a.applied_on ? fmt(a.applied_on) : '—'}</span>
          <span className="meta">
            {pending[0]
              ? pending[0].kind + ' · ' + fmt(pending[0].due_at, true)
              : '—'}
          </span>
        </>
      )}
      <StageTag app={a} />
      <ArrowUpRight />
    </a>
  )
}
export function Applications({
  w,
  route,
  add,
}: {
  w: Workspace
  route: string
  add: React.ReactNode
}) {
  const [search, query] = useState(''),
    [stage, filter] = useState(route.split('stage=')[1] || ''),
    [sort, order] = useState('Recent'),
    [archive, toggle] = useState(route.includes('archived'))
  const rows = w.applications
    .filter((a) => {
      const { c, j } = details(w, a)
      return (
        !!a.archived_at === archive &&
        (!stage || a.stage === stage) &&
        [c.name, j.title, j.location]
          .join(' ')
          .toLowerCase()
          .includes(search.toLowerCase().trim())
      )
    })
    .sort((a, b) => {
      const x = details(w, a),
        y = details(w, b)
      if (sort === 'Company') return x.c.name.localeCompare(y.c.name)
      if (sort === 'Applied date')
        return (b.applied_on || '').localeCompare(a.applied_on || '')
      if (sort === 'Next action')
        return (x.pending[0]?.due_at || 'z').localeCompare(
          y.pending[0]?.due_at || 'z',
        )
      return 0
    })
  return (
    <>
      <div className="between hero">
        <h1>Applications</h1>
        {add}
      </div>
      <div className="filters">
        <label className="search">
          <Search />
          <input
            aria-label="Search applications"
            placeholder="Search roles, companies or locations"
            value={search}
            onChange={(e) => query(e.target.value)}
          />
        </label>
        <select
          aria-label="Filter by stage"
          value={stage}
          onChange={(e) => filter(e.target.value)}
        >
          <option value="">All stages</option>
          {stages.map((s) => (
            <option key={s} value={s}>
              {label(s)}
            </option>
          ))}
        </select>
        <select
          aria-label="Sort applications"
          value={sort}
          onChange={(e) => order(e.target.value)}
        >
          {['Recent', 'Company', 'Applied date', 'Next action'].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <button
          aria-pressed={archive}
          className="outline"
          onClick={() => toggle(!archive)}
        >
          <Archive />
          {archive ? 'Show active' : 'Archived'}
        </button>
      </div>
      {rows.length ? (
        <>
          <div className="role full legend">
            <span />
            <span>Role & company</span>
            <span>Applied</span>
            <span>Next action</span>
            <span>Stage</span>
          </div>
          {rows.map((a) => (
            <Role w={w} a={a} key={a.id} full />
          ))}
        </>
      ) : (
        <div className="empty">
          <h2>
            {archive ? 'No archived roles here.' : 'No matching applications.'}
          </h2>
          {(search || stage) && (
            <button
              className="link"
              onClick={() => {
                filter('')
                query('')
              }}
            >
              Clear filters
            </button>
          )}
        </div>
      )}
    </>
  )
}
type RoleProps = {
  w: Workspace
  app: Application
  tab: string
  open: (s: string) => void
  send: Send
  busy: boolean
}
export function Detail({ w, app, tab, open, send, busy }: RoleProps) {
  const { c, j, pending } = details(w, app)
  const archived = !!app.archived_at
  const sections = ['Overview', 'Company', 'Activity', 'Preparation', 'AI Chat']
  return (
    <>
      <a className="back" href="#applications">
        <ArrowLeft />
        Applications
      </a>
      <div className="between hero">
        <div>
          <div className="companyName">
            <Tile name={c.name} />
            {c.name}
          </div>
          <h1>{j.title}</h1>
        </div>
        <div className="tools">
          {archived ? (
            <button
              className="outline"
              disabled={busy}
              onClick={() =>
                send({ action: 'restore', id: app.id }, 'Application restored')
              }
            >
              <ArchiveRestore />
              Restore
            </button>
          ) : (
            <>
              <button
                className="icon"
                aria-label="Edit application"
                title="Edit application"
                onClick={() => open('Edit application')}
              >
                <Pencil />
              </button>
              <button
                className="icon"
                aria-label="Archive application"
                title="Archive application"
                onClick={() => open('Archive application')}
              >
                <Archive />
              </button>
              <button
                className="outline"
                aria-label="Change stage"
                onClick={() => open('Change stage')}
              >
                <StageTag app={app} />
                <ChevronDown />
              </button>
            </>
          )}
        </div>
      </div>
      <select
        className="sectionPicker"
        aria-label="Workspace section"
        value={tab}
        onChange={(e) => {
          location.hash = 'applications/' + app.id + '/' + e.target.value
        }}
      >
        {sections.map((title) => (
          <option key={title} value={title.toLowerCase().replace(' ', '-')}>
            {title}
          </option>
        ))}
      </select>
      <div className="tabs">
        {sections.map((title) => (
          <a
            key={title}
            href={
              '#applications/' +
              app.id +
              '/' +
              title.toLowerCase().replace(' ', '-')
            }
            aria-current={
              tab === title.toLowerCase().replace(' ', '-') ? 'page' : undefined
            }
          >
            {title}
          </a>
        ))}
      </div>
      {tab === 'activity' ? (
        <div className="split">
          <section>
            <h3>Application history</h3>
            <Timeline w={w} only={app.id} />
          </section>
          <Notes mode="activity" {...{ w, app, send, busy }} />
        </div>
      ) : tab === 'preparation' ? (
        <Notes mode="preparation" {...{ w, app, send, busy }} />
      ) : tab === 'ai-chat' ? (
        <Draft {...{ w, app, send, busy }} />
      ) : tab === 'company' ? (
        <CompanyPanel company={c} w={w} open={open} />
      ) : (
        <div className="split">
          <div>
            <MailTimeline
              {...{ app, w, send, busy }}
              company={c.name}
              title={j.title}
            />
            <section>
              <div className="between">
                <h3>Next actions</h3>
                {!archived && !closed(app.stage) && (
                  <button className="link" onClick={() => open('Set reminder')}>
                    <Plus />
                    Set reminder
                  </button>
                )}
              </div>
              {pending.length ? (
                pending.map((r) => (
                  <ReminderControl key={r.id} {...{ r, send, busy }} />
                ))
              ) : (
                <p className="muted">
                  {archived
                    ? 'Pending reminders paused.'
                    : closed(app.stage)
                      ? 'This application is closed.'
                      : 'No reminders scheduled.'}
                </p>
              )}
            </section>
            <section>
              <h3>Job description</h3>
              <p className="prose">
                {j.description || 'No description added.'}
              </p>
              <Source url={j.url} />
            </section>
            {w.filesEnabled && <Documents w={w} app={app.id} send={send} />}
            <Notes mode="notes" {...{ w, app, send, busy }} />
          </div>
          <aside>
            <h3>Details</h3>
            <dl>
              {Object.entries({
                Stage: archived
                  ? 'Archived · ' + label(app.stage)
                  : label(app.stage),
                Applied: app.applied_on && fmt(app.applied_on),
                Location: j.location,
                Employment: j.employment,
                Salary:
                  j.salary &&
                  [j.currency, j.salary, j.period].filter(Boolean).join(' '),
                Source: j.source,
                Recruiter: w.contacts.find((x) => x.application_id === app.id)
                  ?.contact,
              }).map(
                ([key, v]) =>
                  v && (
                    <div key={key}>
                      <dt>{key}</dt>
                      <dd>{v}</dd>
                    </div>
                  ),
              )}
            </dl>
            <DeleteApp {...{ app, send, busy }} />
          </aside>
        </div>
      )}
    </>
  )
}
type EditorProps = {
  modal: string
  w: Workspace
  app?: Application
  send: Send
  busy: boolean
}
export function Editor({ modal, w, app, send, busy }: EditorProps) {
  const initial = app ? details(w, app) : undefined
  const [stage, setStage] = useState<Stage>(app?.stage ?? 'APPLIED'),
    [error, fail] = useState('')
  const editing = modal === 'Edit application',
    change = modal === 'Change stage',
    reminder = modal === 'Set reminder',
    archive = modal === 'Archive application'
  const correction =
    change && stage !== app?.stage && !destinations(app!.stage).includes(stage)
  const confirm =
    (change || modal === 'Add application') &&
    (consequential(stage) || correction)
  async function submit(e: FormEvent<HTMLFormElement>) {
    const data = values(e)
    if (reminder) {
      const d = new Date(data.due_at)
      if (isNaN(+d) || localInput(d) !== data.due_at) {
        fail('Choose a valid local time.')
        return
      }
      data.due_at = d.toISOString()
    }
    const action = editing
      ? 'edit'
      : change
        ? 'stage'
        : reminder
          ? 'reminder'
          : archive
            ? 'archive'
            : 'create'
    const reply = await send(
      { ...data, action, id: app?.id, confirm: data.confirm === 'on' },
      editing
        ? 'Changes saved'
        : change
          ? 'Stage updated'
          : reminder
            ? 'Reminder scheduled'
            : archive
              ? 'Application archived'
              : 'Application added',
    )
    if (reply?.id) location.hash = 'applications/' + reply.id
  }
  const pick = (
    <Pick
      name="stage"
      label={change ? 'New stage' : 'Stage'}
      value={stage}
      options={[...stages]}
      change={(s) => setStage(s as Stage)}
    />
  )
  return (
    <form onSubmit={submit} className="stack">
      {archive ? (
        <p>
          Move this role out of active views and pause its reminders? You can
          restore it with its full history.
        </p>
      ) : change ? (
        <>
          {pick}
          {correction && (
            <Field
              name="reason"
              label="Reason for correction or reopening"
              required
            />
          )}
        </>
      ) : reminder ? (
        <>
          <Pick
            name="kind"
            label="Reminder type"
            options={['Interview', 'Follow-up', 'Assessment', 'Other']}
            value={app?.stage === 'INTERVIEW' ? 'Interview' : 'Follow-up'}
          />
          <Field
            name="description"
            label="Description"
            required
            value={
              app?.stage === 'INTERVIEW'
                ? 'Interview with ' + initial?.c.name
                : 'Follow up with ' + initial?.c.name
            }
            max={300}
          />
          <Field
            name="due_at"
            label="Date and time"
            type="datetime-local"
            required
            value={localInput(new Date(Date.now() + 86400000))}
          />
          <p className="caption">
            {zone()} · Appears on Home. No email will be sent.
          </p>
        </>
      ) : (
        <>
          <JobForm
            w={w}
            job={initial?.j}
            company={initial?.c.name}
            pick={!editing ? pick : null}
          />
        </>
      )}
      {confirm && (
        <label className="confirm">
          <input name="confirm" type="checkbox" required />
          Confirm {label(stage)}
          {closed(stage) ? ' and cancel pending reminders' : ''}
        </label>
      )}
      {error && <p className="error">{error}</p>}
      <button
        className="primary"
        disabled={busy || (change && app?.stage === stage)}
      >
        {busy
          ? 'Saving…'
          : editing
            ? 'Save changes'
            : change
              ? 'Update stage'
              : reminder
                ? 'Save reminder'
                : archive
                  ? 'Archive application'
                  : 'Add application'}
      </button>
    </form>
  )
}
export function JobForm({
  w,
  job,
  company,
  pick,
}: {
  w: Workspace
  job?: Job
  company?: string
  pick: React.ReactNode
}) {
  const app = w.applications.find((a) => a.job_id === job?.id)
  return (
    <>
      <Field
        name="company"
        label="Company"
        value={company}
        required
        list="companies"
        placeholder="Company name"
        max={140}
      />
      <datalist id="companies">
        {w.companies.map((c) => (
          <option value={c.name} key={c.id} />
        ))}
      </datalist>
      <Field
        name="title"
        label="Job title"
        value={job?.title}
        required
        placeholder="Role title"
        max={160}
      />
      <div className="pair">
        {pick}
        <Field
          name="applied_on"
          label="Application date"
          type="date"
          value={app ? app.applied_on : localInput(new Date()).slice(0, 10)}
        />
      </div>
      <details
        open={!!job}
        onInvalidCapture={(e) => {
          e.currentTarget.open = true
        }}
      >
        <summary>More details</summary>
        <div className="stack">
          <Field
            name="url"
            label="Original job URL"
            value={job?.url}
            type="url"
            max={2000}
            placeholder="https://"
          />
          <Field
            name="description"
            label="Job description"
            type="textarea"
            value={job?.description}
          />
          <div className="pair">
            <Field name="location" label="Location" value={job?.location} />
            <Field
              name="employment"
              label="Employment type"
              value={job?.employment}
            />
          </div>
          <Field name="source" label="Source" value={job?.source} />
          <Field
            name="recruiter"
            label="Recruiter"
            value={
              w.contacts.find((x) => x.application_id === app?.id)?.contact
            }
          />
          {!app && (
            <Field type="textarea" label="Notes" name="notes" max={10000} />
          )}
          <Field name="salary" label="Salary range" value={job?.salary} />
          <div className="pair">
            <Field
              name="currency"
              label="Currency"
              value={job?.currency}
              placeholder="INR"
              max={12}
            />
            <Pick
              name="period"
              label="Period"
              options={['', 'Hourly', 'Monthly', 'Annual']}
              value={job?.period}
            />
          </div>
        </div>
      </details>
    </>
  )
}
