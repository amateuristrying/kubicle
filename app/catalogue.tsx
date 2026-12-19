import { useState, type FormEvent } from 'react'
import { ArrowLeft, ArrowUpRight, Plus, Search, Bookmark } from 'lucide-react'
import { label, type Company, type Workspace, type Job } from '../lib/model'
import { Field, Source, values, localInput, type Send } from './ui'
type Listing = { w: Workspace; open: (name: string) => void }
function Back({ path, title }: { path: string; title: string }) {
  return (
    <a className="back" href={'#' + path}>
      <ArrowLeft />
      {title}
    </a>
  )
}
function findSaved(w: Workspace, id: string) {
  return w.jobs.find((j) => j.id === w.saved.find((s) => s.id === id)?.job_id)
}
export function companyFor(w: Workspace, route: string) {
  const [section, id] = route.split('/')
  const key =
    section === 'companies'
      ? id
      : w.jobs.find(
          (j) => j.id === w.applications.find((a) => a.id === id)?.job_id,
        )?.company_id
  return w.companies.find((c) => c.id === key)
}
function JobLink({ w, j, path }: { w: Workspace; j: Job; path: string }) {
  const c = w.companies.find((c) => c.id === j.company_id)!
  return (
    <a className="actionRow" href={path}>
      <Bookmark />
      <span>
        <strong>{j.title}</strong>
        <small>
          {c.name}
          {j.source ? ' · ' + j.source : ''}
        </small>
      </span>
      <ArrowUpRight />
    </a>
  )
}
export function CompanyPanel({
  w,
  company,
  open,
}: Listing & { company: Company }) {
  const jobs = w.jobs.filter((j) => j.company_id === company.id)
  const linked = w.applications.filter((a) =>
    jobs.some((j) => j.id === a.job_id),
  )
  const saved = w.saved.filter((s) => jobs.some((j) => j.id === s.job_id))
  return (
    <div className="split">
      <div>
        <section>
          <div className="between">
            <h3>Company details</h3>
            <button className="link" onClick={() => open('Edit company')}>
              Edit company
            </button>
          </div>
          <p className="muted">
            {[company.industry, company.location].filter(Boolean).join(' · ') ||
              'Private company profile'}
          </p>
          {company.overview && <p className="prose">{company.overview}</p>}
          <Source url={company.website} label="Company website" />
        </section>
        {jobs.some((j) => j.description) && (
          <section>
            <h3>Job descriptions</h3>
            {jobs
              .filter((j) => j.description)
              .map((j) => (
                <details key={j.id}>
                  <summary>
                    {j.title}
                    {j.source ? ' · ' + j.source : ''}
                  </summary>
                  <p className="prose">{j.description}</p>
                </details>
              ))}
          </section>
        )}
        <section>
          <h3>Private company notes</h3>
          <p className="prose">{company.notes || 'No company notes yet.'}</p>
        </section>
        {!jobs.length && (
          <button className="danger" onClick={() => open('Delete company')}>
            Delete company
          </button>
        )}
      </div>
      <aside>
        <section>
          <h3>Applications</h3>
          {linked.length ? (
            linked.map((a) => (
              <a key={a.id} className="count" href={'#applications/' + a.id}>
                {jobs.find((j) => j.id === a.job_id)?.title}
                <small>{a.archived_at ? 'Archived' : label(a.stage)}</small>
              </a>
            ))
          ) : (
            <p className="muted">No linked applications.</p>
          )}
        </section>
        <section>
          <h3>Saved jobs</h3>
          {saved.length ? (
            saved.map((s) => (
              <JobLink
                key={s.id}
                w={w}
                j={findSaved(w, s.id)!}
                path={'#saved/' + s.id}
              />
            ))
          ) : (
            <p className="muted">No saved jobs.</p>
          )}
        </section>
      </aside>
    </div>
  )
}
export function Catalogue({ w, open, route }: Listing & { route: string }) {
  const [section, id] = route.split('/'),
    directory = section === 'companies'
  const [query, setQuery] = useState(''),
    [filter, setFilter] = useState('')
  const matches = (...text: (string | null)[]) =>
    text.join(' ').toLowerCase().includes(query.trim().toLowerCase())
  const companies = w.companies.filter(
    (c) =>
      matches(c.name, c.industry, c.location, c.overview, c.notes) ||
      w.jobs.some(
        (j) => j.company_id === c.id && matches(j.title, j.description),
      ),
  )
  const saved = w.saved.filter((s) => {
    const j = findSaved(w, s.id)!
    return (
      (!filter || j.company_id === filter) &&
      matches(
        j.title,
        j.source,
        j.description,
        w.companies.find((c) => c.id === j.company_id)!.name,
      )
    )
  })
  if (id) {
    const company = companyFor(w, route),
      job = findSaved(w, id)
    return (
      <>
        <Back path={section} title={directory ? 'Companies' : 'Saved jobs'} />
        {directory && company ? (
          <>
            <h1 className="hero">{company.name}</h1>
            <CompanyPanel {...{ w, company, open }} />
          </>
        ) : !directory && job ? (
          <>
            <div className="between hero">
              <h1>{job.title}</h1>
              <button
                className="primary"
                onClick={() => open('Record application')}
              >
                I applied
              </button>
            </div>
            <div className="split">
              <section>
                <a className="link" href={'#companies/' + job.company_id}>
                  {w.companies.find((c) => c.id === job.company_id)?.name}
                  <ArrowUpRight />
                </a>
                <p>{job.source}</p>
                <Source url={job.url} />
                <p className="prose">
                  {job.description || 'No description saved.'}
                </p>
              </section>
              <aside>
                <h3>Saved opportunity</h3>
                <p className="muted">
                  Record an application after submitting it yourself. Kubicle
                  never applies on your behalf.
                </p>
                <div className="tools">
                  <button
                    className="outline"
                    onClick={() => open('Edit saved job')}
                  >
                    Edit saved job
                  </button>
                  <button
                    className="danger"
                    onClick={() => open('Remove saved job')}
                  >
                    Remove
                  </button>
                </div>
              </aside>
            </div>
          </>
        ) : (
          <p>Unavailable.</p>
        )}
      </>
    )
  }
  return (
    <>
      <div className="eyebrow">
        {directory ? 'Your directory' : 'Discover · Manual bookmarks'}
      </div>
      <div className="between hero">
        <h1>{directory ? 'Companies' : 'Saved jobs'}</h1>
        {!directory && (
          <button className="primary" onClick={() => open('Save job')}>
            <Plus />
            Save job
          </button>
        )}
      </div>
      {directory && !w.companies.length ? (
        <div className="empty">
          <h2>Your company directory</h2>
          <p>
            Import an application or save a job to build your private directory
            of companies and job descriptions.
          </p>
          <a className="link" href="#gmail">
            {w.gmail.email ? 'Search Gmail' : 'Connect Gmail'} <ArrowUpRight />
          </a>
        </div>
      ) : (
        <>
          <div className="filters">
            <label className="search">
              <Search />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Search"
                placeholder={
                  directory
                    ? 'Search your companies, roles or descriptions'
                    : 'Search by role, company or source'
                }
              />
            </label>
            {!directory && (
              <select
                aria-label="Filter by company"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              >
                <option value="">All companies</option>
                {w.companies
                  .filter((c) =>
                    w.saved.some(
                      (s) => findSaved(w, s.id)?.company_id === c.id,
                    ),
                  )
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </select>
            )}
          </div>
          {directory ? (
            companies.length ? (
              companies.map((c) => (
                <a className="count" key={c.id} href={'#companies/' + c.id}>
                  <strong>{c.name}</strong>
                  <span>
                    {w.jobs.filter((j) => j.company_id === c.id).length}{' '}
                    {w.jobs.filter((j) => j.company_id === c.id).length === 1
                      ? 'role'
                      : 'roles'}
                  </span>
                </a>
              ))
            ) : (
              <p className="muted">
                {query
                  ? 'No matching company in your workspace. Try another role or company name.'
                  : 'Companies appear when you save a job or add an application.'}
              </p>
            )
          ) : saved.length ? (
            saved.map((s) => (
              <JobLink
                key={s.id}
                w={w}
                j={findSaved(w, s.id)!}
                path={'#saved/' + s.id}
              />
            ))
          ) : (
            <div className="empty">
              <h2>
                {filter || query
                  ? 'No matching jobs.'
                  : 'Keep a role for later.'}
              </h2>
              <p>Save a posting without adding an application.</p>
            </div>
          )}
        </>
      )}
    </>
  )
}
export const catalogueModals = [
  'Save job',
  'Edit saved job',
  'Record application',
  'Remove saved job',
  'Edit company',
  'Delete company',
]
export function CatalogueForm({
  w,
  modal,
  route,
  send,
  busy,
}: {
  w: Workspace
  modal: string
  route: string
  send: Send
  busy: boolean
}) {
  const id = route.split('/')[1],
    company = companyFor(w, route),
    job = findSaved(w, id)
  const action = [
    'bookmark',
    'editSaved',
    'convert',
    'unsave',
    'company',
    'deleteCompany',
  ][catalogueModals.indexOf(modal)]
  async function submit(e: FormEvent<HTMLFormElement>) {
    const fields = values(e)
    const res = await send(
      {
        action,
        id:
          action === 'company' || action === 'deleteCompany' ? company?.id : id,
        ...fields,
        confirm: fields.confirm === 'on',
      },
      action === 'convert'
        ? 'Application added'
        : action === 'bookmark'
          ? 'Job saved'
          : 'Changes saved',
    )
    if (res && action === 'convert') location.hash = 'applications/' + res.id
    if (res && action === 'unsave') location.hash = 'saved'
    if (res && action === 'deleteCompany') location.hash = 'companies'
  }
  return (
    <form onSubmit={submit} className="stack">
      {action === 'convert' ? (
        <>
          <p>
            Move {job?.title} into Applications with the original description
            and source.
          </p>
          <Field
            name="applied_on"
            label="Application date"
            type="date"
            required
            value={localInput(new Date()).slice(0, 10)}
          />
          <label className="confirm">
            <input type="checkbox" name="confirm" required />I submitted this
            application.
          </label>
        </>
      ) : action === 'unsave' || action === 'deleteCompany' ? (
        <label className="confirm">
          <input required name="confirm" type="checkbox" />
          Permanently remove {job?.title || company?.name} and its saved
          details.
        </label>
      ) : action === 'company' ? (
        <>
          <Field
            name="name"
            label="Company name"
            max={140}
            required
            value={company?.name}
          />
          <Field
            name="website"
            label="Website"
            type="url"
            value={company?.website}
            max={2000}
          />
          <div className="pair">
            <Field name="industry" label="Industry" value={company?.industry} />
            <Field name="location" label="Location" value={company?.location} />
          </div>
          <Field
            name="overview"
            label="Overview"
            type="textarea"
            max={10000}
            value={company?.overview}
          />
          <Field
            name="notes"
            label="Private notes"
            type="textarea"
            max={10000}
            value={company?.notes}
          />
        </>
      ) : (
        <>
          <Field
            label="Company"
            required
            max={140}
            name="company"
            list="saved-companies"
            value={w.companies.find((c) => c.id === job?.company_id)?.name}
          />
          <datalist id="saved-companies">
            {w.companies.map((c) => (
              <option key={c.id} value={c.name} />
            ))}
          </datalist>
          <Field
            label="Job title"
            required
            name="title"
            max={160}
            value={job?.title}
          />
          <Field
            label="Original job URL"
            type="url"
            name="url"
            max={2000}
            value={job?.url}
          />
          <Field label="Source" name="source" value={job?.source} />
          <Field
            label="Description"
            type="textarea"
            name="description"
            value={job?.description}
          />
        </>
      )}
      <button className="primary" disabled={busy}>
        {action === 'company' || action === 'editSaved'
          ? 'Save changes'
          : modal}
      </button>
    </form>
  )
}
