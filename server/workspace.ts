import { createHash } from 'node:crypto'
import { configured, verifyPreview } from './gmail'
import { signals, mailStage } from '../lib/mail'
import { z } from 'zod'
import { local, Problem, transaction, type Query } from './db'
import type { User } from './auth'
import {
  type Workspace,
  type Application,
  type Job,
  type Company,
  type Activity,
  type Reminder,
  type Profile,
  closed,
  consequential,
  destinations,
  stages,
  label,
} from '../lib/model'
const optional = (max = 500) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => v || null)
export const urlField = optional(2000).refine(
  (v) => !v || (/^https?:\/\//.test(v) && URL.canParse(v)),
  'Enter a complete http or https link.',
)
const profile = z.object({
  display_name: optional(100),
  location: optional(),
  experience: optional(),
  interests: optional(2000),
  skills: optional(2000),
  salary: optional(),
  time_zone: z
    .string()
    .min(1)
    .max(64)
    .refine((v) => {
      try {
        new Intl.DateTimeFormat('en', { timeZone: v })
        return true
      } catch {
        return false
      }
    }, 'Choose a valid time zone.'),
})
export const jobFields = z.object({
  company: z.string().trim().min(1, 'Enter a company.').max(140),
  title: z.string().trim().min(1, 'Enter a role.').max(160),
  description: optional(50000),
  url: urlField,
  location: optional(),
  employment: optional(),
  salary: optional(),
  currency: optional(12),
  period: optional(30),
  source: optional(),
})
const applicationFields = jobFields.extend({
  applied_on: z
    .union([z.iso.date(), z.literal('')])
    .nullish()
    .transform((v) => v || null),
})
const reminderFields = z.object({
  description: z.string().trim().min(1).max(300),
  kind: z.enum(['Interview', 'Follow-up', 'Assessment', 'Other']),
  due_at: z.iso.datetime(),
})
type Body = Record<string, unknown>
export async function companyId(q: Query, name: string) {
  return (
    await q<{ id: string }>(
      'insert into cubikal.companies(name) values($1) on conflict(owner_id,lower(name)) do update set name=cubikal.companies.name returning id',
      [name],
    )
  )[0].id
}
export async function writeJob(q: Query, input: Body, existing?: string) {
  const { company, ...values } = jobFields.parse(input)
  const fields = { ...values, company_id: await companyId(q, company) }
  const keys = Object.keys(fields),
    params: unknown[] = Object.values(fields)
  const slots = keys.map((_, i) => '$' + (i + 1)).join(',')
  const sql = existing
    ? 'update cubikal.private_jobs set (' +
      keys.join(',') +
      ')=(' +
      slots +
      '),updated_at=now() where id=$' +
      params.push(existing)
    : 'insert into cubikal.private_jobs(' +
      keys.join(',') +
      ') values(' +
      slots +
      ')'
  const [job] = await q<Job>(sql + ' returning *', params)
  if (!job) throw new Problem('Job unavailable.', 404)
  return job.id
}
export async function event(
  q: Query,
  id: string,
  kind: string,
  detail: string,
  from?: string,
  to?: string,
) {
  await q(
    'insert into cubikal.application_events(application_id,kind,detail,previous_stage,next_stage) values ($1,$2,$3,$4,$5)',
    [id, kind, detail, from ?? null, to ?? null],
  )
}
function confirm(body: Body, required: boolean) {
  if (required && body.confirm !== true)
    throw new Problem('Confirm this change first.')
}
async function contact(q: Query, id: string, body: Body) {
  const value = optional().parse(body.recruiter)
  if (value)
    await q(
      'insert into cubikal.recruiters(application_id,contact) values($1,$2) on conflict(owner_id,application_id) do update set contact=excluded.contact,updated_at=now()',
      [id, value],
    )
  else await q('delete from cubikal.recruiters where application_id=$1', [id])
}
async function note(q: Query, id: string, kind: string, content: string) {
  await q(
    'insert into cubikal.application_notes(application_id,kind,content) values($1,$2,$3)',
    [id, kind, content],
  )
  await event(q, id, 'note', kind + ' added')
}
const mailSchema = z.object({
  source_key: z.string().regex(/^(gmail|paste)-[0-9a-f]{64}$/),
  thread_key: z
    .string()
    .regex(/^gmail-[0-9a-f]{64}$/)
    .nullable(),
  subject: z.string().min(1).max(250),
  sender: z.string().max(250),
  excerpt: z.string().max(600),
  signal: z.enum(signals),
  received_at: z.iso.datetime(),
  company: jobFields.shape.company,
  title: jobFields.shape.title,
  description: z.string().max(4000),
  proof: z.string().max(8000).optional(),
  target: z.uuid().optional(),
  applied_on: z.iso.date().optional(),
  advance: z.boolean().optional(),
})
async function importMail(q: Query, user: User, body: Body) {
  const m = mailSchema.parse(body)
  const gmail = m.source_key.startsWith('gmail-')
  if (gmail) {
    const [connection] = await q<{ sealed_token: string }>(
      'select sealed_token from cubikal.mail_connections for share',
    )
    if (!connection) throw new Problem('Reconnect Gmail first.', 403)
    verifyPreview(user.id, m, connection.sealed_token)
  } else if (m.thread_key) throw new Problem('Unexpected thread.')
  if (
    (
      await q('select 1 from cubikal.application_mail where source_key=$1', [
        m.source_key,
      ])
    ).length
  )
    throw new Problem('Already imported this message.', 409)
  const stage = mailStage[m.signal] as Application['stage']
  let id = m.target
  const source = gmail ? 'Gmail' : 'Pasted email'
  let from: string | undefined, to: string | undefined
  if (!id) {
    confirm(body, consequential(stage))
    const job = await writeJob(q, {
      company: m.company,
      title: m.title,
      description: m.description,
      source,
    })
    const [app] = await q<Application>(
      'insert into cubikal.applications(job_id,stage,applied_on) values($1,$2,$3) returning id',
      [job, stage, m.applied_on || null],
    )
    id = app.id
    to = stage
  } else {
    const [app] = await q<Application>(
      'select * from cubikal.applications where id=$1 and archived_at is null for update',
      [id],
    )
    if (!app) throw new Problem('Application unavailable.', 404)
    if (m.advance && stage !== app.stage) {
      if (!destinations(app.stage).includes(stage))
        throw new Problem('Use Change stage to correct this stage.')
      confirm(body, consequential(stage))
      from = app.stage
      to = stage
      if (closed(stage))
        await q(
          "update cubikal.reminders set status='cancelled',updated_at=now() where application_id=$1 and status='pending'",
          [id],
        )
    }
    await q(
      'update cubikal.applications set stage=$2,applied_on=coalesce(applied_on,$3),updated_at=now() where id=$1',
      [id, to || app.stage, m.applied_on || null],
    )
    if (m.description)
      await q(
        "update cubikal.private_jobs set description=$2,updated_at=now() where id=$1 and coalesce(description,'')=''",
        [app.job_id, m.description],
      )
  }
  await q(
    'insert into cubikal.application_mail(application_id,source_key,thread_key,subject,sender,excerpt,signal,received_at) values($1,$2,$3,$4,$5,$6,$7,$8)',
    [
      id,
      m.source_key,
      m.thread_key,
      m.subject,
      m.sender,
      m.excerpt,
      m.signal,
      m.received_at,
    ],
  )
  await event(
    q,
    id,
    'mail',
    source +
      ' · ' +
      m.signal +
      (to && from ? ' · ' + label(from) + ' → ' + label(to) : ''),
    from,
    to,
  )
  return id
}
async function mutate(q: Query, user: User, body: Body) {
  const action = body.action
  if (action === 'importMail') return importMail(q, user, body)
  if (action === 'profile') {
    const p = profile.parse(body)
    await q(
      'insert into public.profiles(user_id,display_name,location,experience,interests,skills,salary,time_zone) values ($1,$2,$3,$4,$5,$6,$7,$8) on conflict(user_id) do update set display_name=excluded.display_name,location=excluded.location,experience=excluded.experience,interests=excluded.interests,skills=excluded.skills,salary=excluded.salary,time_zone=excluded.time_zone,updated_at=now()',
      [
        user.id,
        p.display_name,
        p.location,
        p.experience,
        p.interests,
        p.skills,
        p.salary,
        p.time_zone,
      ],
    )
    return
  }
  if (action === 'company') {
    const c = z
      .object({
        id: z.uuid(),
        name: z.string().trim().min(1).max(140),
        industry: optional(),
        website: urlField,
        overview: optional(10000),
        location: optional(),
        notes: optional(10000),
      })
      .parse(body)
    if (
      (
        await q(
          'select id from cubikal.companies where lower(name)=lower($1) and id<>$2',
          [c.name, c.id],
        )
      ).length
    )
      throw new Problem('A company with this name already exists.')
    const rows = await q(
      'update cubikal.companies set name=$1,industry=$2,website=$3,overview=$4,location=$5,notes=$6,updated_at=now() where id=$7 returning id',
      [c.name, c.industry, c.website, c.overview, c.location, c.notes, c.id],
    )
    if (!rows.length) throw new Problem('Company unavailable.', 404)
    return c.id
  }
  if (action === 'deleteCompany') {
    const id = z.uuid().parse(body.id)
    confirm(body, true)
    if (
      (await q('select id from cubikal.private_jobs where company_id=$1', [id]))
        .length
    )
      throw new Problem('Remove the linked roles first.')
    if (
      !(await q('delete from cubikal.companies where id=$1 returning id', [id]))
        .length
    )
      throw new Problem('Company unavailable.', 404)
    return
  }
  if (action === 'bookmark') {
    const job = await writeJob(q, body)
    await q('insert into cubikal.saved_jobs(job_id) values($1)', [job])
    return job
  }
  if (action === 'unsave' || action === 'editSaved' || action === 'convert') {
    const id = z.uuid().parse(body.id)
    const [saved] = await q<{ job_id: string }>(
      'select job_id from cubikal.saved_jobs where id=$1',
      [id],
    )
    if (!saved) throw new Problem('Saved job unavailable.', 404)
    if (action === 'editSaved') return writeJob(q, body, saved.job_id)
    if (action === 'unsave') {
      confirm(body, true)
      await q('delete from cubikal.private_jobs where id=$1', [saved.job_id])
      return
    }
    confirm(body, true)
    const applied = z.iso.date().parse(body.applied_on)
    const [copy] = await q<Job>(
      'insert into cubikal.private_jobs(company_id,title,url,description,source,location,employment,salary,currency,period) select company_id,title,url,description,source,location,employment,salary,currency,period from cubikal.private_jobs where id=$1 returning id',
      [saved.job_id],
    )
    const [app] = await q<Application>(
      "insert into cubikal.applications(job_id,stage,applied_on) values($1,'APPLIED',$2) returning id",
      [copy.id, applied],
    )
    await event(
      q,
      app.id,
      'created',
      'Applied from a saved job',
      undefined,
      'APPLIED',
    )
    await q('delete from cubikal.private_jobs where id=$1', [saved.job_id])
    return app.id
  }
  if (action === 'create') {
    const data = applicationFields.parse(body),
      stage = z.enum(stages).parse(body.stage)
    confirm(body, consequential(stage))
    const job = await writeJob(q, body)
    const [app] = await q<Application>(
      'insert into cubikal.applications(job_id,stage,applied_on) values($1,$2,$3) returning *',
      [job, stage, data.applied_on],
    )
    await event(
      q,
      app.id,
      'created',
      'Application added · ' + label(stage),
      undefined,
      stage,
    )
    await contact(q, app.id, body)
    const memo = optional(10000).parse(body.notes)
    if (memo) await note(q, app.id, 'Note', memo)
    return app.id
  }
  const id = z.uuid().parse(body.id)
  const [app] = await q<Application>(
    'select * from cubikal.applications where id=$1 for update',
    [id],
  )
  if (!app) throw new Problem('This application is unavailable.', 404)
  if (action === 'deleteApplication') {
    confirm(body, true)
    await q('delete from cubikal.applications where id=$1', [id])
    await q('delete from cubikal.private_jobs where id=$1', [app.job_id])
    return
  }
  if (app.archived_at && action !== 'restore')
    throw new Problem('Restore this application first.')
  if (action === 'note') {
    const kind = z
      .enum([
        'Note',
        'Task',
        'Question',
        'Requirement',
        'Preparation note',
        'Activity',
      ])
      .parse(body.kind)
    const content = z.string().trim().min(1).max(10000).parse(body.content)
    if (kind === 'Activity') await event(q, id, 'manual', content)
    else await note(q, id, kind, content)
  } else if (
    action === 'deleteNote' ||
    action === 'toggleNote' ||
    action === 'editNote'
  ) {
    const noteId = z.uuid().parse(body.noteId)
    const sql =
      action === 'deleteNote'
        ? 'delete from cubikal.application_notes'
        : action === 'toggleNote'
          ? 'update cubikal.application_notes set done=not done,updated_at=now()'
          : 'update cubikal.application_notes set content=$3,updated_at=now()'
    const params = [id, noteId]
    if (action === 'editNote')
      params.push(z.string().trim().min(1).max(10000).parse(body.content))
    const [n] = await q<{ kind: string; done: boolean }>(
      sql + ' where application_id=$1 and id=$2 returning kind,done',
      params,
    )
    if (!n) throw new Problem('Note unavailable.', 404)
    await event(
      q,
      id,
      'note',
      n.kind +
        (action === 'deleteNote'
          ? ' removed'
          : action === 'editNote'
            ? ' edited'
            : n.done
              ? ' completed'
              : ' reopened'),
    )
  } else if (action === 'draft') {
    const draft = z.string().max(8000).parse(body.draft)
    await q(
      'insert into cubikal.conversations(application_id,draft) values($1,$2) on conflict(owner_id,application_id) do update set draft=excluded.draft,updated_at=now()',
      [id, draft],
    )
  } else if (action === 'reminderAction') {
    const op = z
      .enum(['Complete', 'Dismiss', 'Snooze', 'Reschedule'])
      .parse(body.operation)
    const rid = z.uuid().parse(body.reminderId)
    const [current] = await q<Reminder>(
      "select * from cubikal.reminders where application_id=$1 and id=$2 and status='pending'",
      [id, rid],
    )
    if (!current) throw new Problem('This reminder is no longer pending.', 409)
    const due =
      op === 'Snooze'
        ? new Date(
            Math.max(Date.now(), +new Date(current.due_at)) + 3600000,
          ).toISOString()
        : op === 'Reschedule'
          ? z.iso.datetime().parse(body.due_at)
          : current.due_at
    const status =
      op === 'Complete'
        ? 'completed'
        : op === 'Dismiss'
          ? 'dismissed'
          : 'pending'
    await q(
      'update cubikal.reminders set status=$1,due_at=$2,updated_at=now() where id=$3',
      [status, due, rid],
    )
    await event(
      q,
      id,
      'reminder',
      {
        Complete: 'Completed',
        Dismiss: 'Dismissed',
        Snooze: 'Snoozed one hour',
        Reschedule: 'Rescheduled',
      }[op] +
        ' · ' +
        current.description +
        (status === 'pending' ? ' · ' + new Date(due).toISOString() : ''),
    )
  } else if (action === 'stage') {
    const stage = z.enum(stages).parse(body.stage)
    if (stage === app.stage) throw new Problem('Choose a different stage.')
    const correction = !destinations(app.stage).includes(stage)
    const reason = correction
      ? z
          .string()
          .trim()
          .min(1, 'Enter a reason to correct the stage.')
          .max(500)
          .parse(body.reason)
      : ''
    confirm(body, consequential(stage) || correction)
    await q('update cubikal.applications set stage=$1 where id=$2', [stage, id])
    if (closed(stage))
      await q(
        "update cubikal.reminders set status='cancelled',updated_at=now() where application_id=$1 and status='pending'",
        [id],
      )
    await event(
      q,
      id,
      'stage',
      label(app.stage) + ' → ' + label(stage) + (reason ? ' · ' + reason : ''),
      app.stage,
      stage,
    )
  } else if (action === 'reminder') {
    if (closed(app.stage)) throw new Problem('This application is closed.')
    const r = reminderFields.parse(body)
    await q(
      'insert into cubikal.reminders(application_id,description,kind,due_at) values($1,$2,$3,$4)',
      [id, r.description, r.kind, r.due_at],
    )
    await event(
      q,
      id,
      'reminder',
      r.kind +
        ' scheduled · ' +
        r.description +
        ' · ' +
        new Date(r.due_at).toISOString(),
    )
  } else if (action === 'archive' || action === 'restore') {
    const archive = action === 'archive'
    if (!archive && !app.archived_at) throw new Problem('Already active.')
    await q(
      'update cubikal.applications set archived_at=case when $2 then now() else null end where id=$1',
      [id, archive],
    )
    await q(
      'update cubikal.reminders set status=$2,updated_at=now() where application_id=$1 and status=$3',
      [id, archive ? 'paused' : 'pending', archive ? 'pending' : 'paused'],
    )
    await event(
      q,
      id,
      action,
      archive ? 'Application archived' : 'Application restored',
      archive ? app.stage : 'ARCHIVED',
      archive ? 'ARCHIVED' : app.stage,
    )
  } else if (action === 'edit') {
    const data = applicationFields.parse(body)
    await writeJob(q, body, app.job_id)
    await contact(q, id, body)
    await q('update cubikal.applications set applied_on=$2 where id=$1', [
      id,
      data.applied_on,
    ])
    await event(q, id, 'edit', 'Application details updated')
  } else throw new Problem('Unknown change.')
  await q('update cubikal.applications set updated_at=now() where id=$1', [id])
  return id
}
export function workspace(user: User, body?: Body) {
  return transaction(user.id, async (q) => {
    await q(
      'insert into cubikal.user_preferences default values on conflict do nothing',
    )
    const [row] = await q<{
      revision: string
      deleting: boolean
      last_request: string | null
      last_fingerprint: string | null
      last_result: string | null
    }>(
      'select revision,deleting,last_request,last_fingerprint,last_result from cubikal.user_preferences for update',
    )
    let revision = Number(row.revision),
      id: string | undefined
    if (body) {
      if (row.deleting)
        throw new Problem('Finish account deletion in Profile.', 409)
      if (body.workspaceId !== user.id)
        throw new Problem('Your account changed. Reload the workspace.', 409)
      const request = z.uuid().optional().parse(body.requestId)
      const fingerprint = request
        ? createHash('sha256').update(JSON.stringify(body)).digest('hex')
        : null
      if (request && row.last_request === request) {
        if (row.last_fingerprint !== fingerprint)
          throw new Problem('Request already used for another change.', 409)
        id = row.last_result ?? undefined
      } else {
        if (body.revision !== revision)
          throw new Problem(
            'Your workspace changed elsewhere. Reload and check the latest changes before retrying.',
            409,
          )
        id = await mutate(q, user, body)
        await q(
          'update cubikal.user_preferences set revision=revision+1,updated_at=now(),last_request=$1,last_fingerprint=$2,last_result=$3',
          [request ?? null, fingerprint, id ?? null],
        )
        revision++
      }
    }
    const data: Workspace = {
      user,
      revision,
      profile: (await q<Profile>('select * from public.profiles'))[0] ?? null,
      saved: await q(
        'select * from cubikal.saved_jobs order by created_at desc',
      ),
      gmail: {
        configured: configured(),
        email:
          (
            await q<{ email: string }>(
              'select email from cubikal.mail_connections',
            )
          )[0]?.email ?? null,
      },
      mail: await q(
        "select application_id,source_key,thread_key,subject,sender,excerpt,signal,received_at from cubikal.application_mail order by received_at,case when signal='Applied' then 0 else 1 end,source_key",
      ),
      filesEnabled: !local,
      documents: await q(
        'select id,application_id,name,created_at from cubikal.application_documents order by created_at desc',
      ),
      contacts: await q('select * from cubikal.recruiters'),
      notes: await q(
        'select * from cubikal.application_notes order by created_at desc',
      ),
      conversations: await q('select * from cubikal.conversations'),
      applications: await q<Application>(
        "select a.id,a.owner_id,a.job_id,a.stage,a.archived_at,a.created_at,a.updated_at,to_char(a.applied_on,'YYYY-MM-DD') as applied_on from cubikal.applications a order by updated_at desc",
      ),
      jobs: await q<Job>('select * from cubikal.private_jobs'),
      companies: await q<Company>(
        'select * from cubikal.companies order by lower(name)',
      ),
      events: await q<Activity>(
        'select * from cubikal.application_events order by created_at desc',
      ),
      reminders: await q<Reminder>(
        'select * from cubikal.reminders order by due_at',
      ),
    }
    return { workspace: data, id }
  })
}
