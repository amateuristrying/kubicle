import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
const base = 'http://127.0.0.1:' + Number(process.env.TEST_PORT || 3100)
const endpoint = base + '/api/workspace'
const mode = await (await fetch(endpoint)).json()
assert.equal(mode.local, true, 'Refusing to run against a hosted project')
const newUser = () => ({
  email: randomUUID() + '@example.test',
  password: randomUUID(),
})
function client(credentials = newUser()) {
  let cookie = '',
    workspace
  async function request(action, fields = {}, status = 200) {
    const res = await fetch(endpoint, {
      method: action ? 'POST' : 'GET',
      headers: { cookie, origin: base, 'content-type': 'application/json' },
      body: action
        ? JSON.stringify({
            action,
            workspaceId: workspace?.user.id,
            revision: workspace?.revision,
            ...fields,
          })
        : undefined,
    })
    const data = await res.json()
    assert.equal(data.local, true, 'disposable local mode required')
    assert.equal(
      res.status,
      status,
      action + ' ' + (data.error || 'unexpected status'),
    )
    if (res.headers.has('set-cookie'))
      cookie =
        res.headers
          .getSetCookie()
          .find((s) => s.startsWith('cubikal.local='))
          ?.split(';')[0] || ''
    if (status === 200) workspace = data.workspace
    return data
  }
  return {
    request,
    credentials,
    get data() {
      return workspace
    },
    signup: () => request('signup', credentials),
    login: () => request('login', credentials),
    erase: () =>
      request('deleteAccount', {
        password: credentials.password,
        confirm: 'DELETE',
      }),
  }
}
const role = {
  company: 'Orbit Works',
  title: 'Design Lead',
  stage: 'APPLIED',
  applied_on: '2026-12-15',
  recruiter: 'Alex',
  notes: 'Intro call',
  url: 'https://example.test/design',
}
test('fresh local development endpoint with origin checks', async () => {
  const res = await fetch(endpoint)
  const state = await res.json()
  assert.equal(state.local, true)
  assert.equal(state.workspace, null)
  assert.equal(
    (
      await fetch(endpoint, {
        method: 'POST',
        headers: {
          origin: 'https://example.test',
          'content-type': 'application/json',
        },
        body: '{}',
      })
    ).status,
    403,
  )
  await client().request('create', role, 401)
})
test('registration, profile, initial event, interview, refresh, login, recovery and deletion', async () => {
  const a = client()
  await a.signup()
  assert.equal(a.data.applications.length, 0)
  await a.request('profile', {
    display_name: 'Mira',
    time_zone: 'Asia/Kolkata',
  })
  const { id } = await a.request('create', role)
  assert.equal(a.data.applications[0].applied_on, role.applied_on)
  assert.equal(a.data.events.at(-1).next_stage, 'APPLIED')
  assert.equal(a.data.notes[0].content, role.notes)
  assert.equal(a.data.contacts[0].contact, role.recruiter)
  await a.request('stage', { id, stage: 'INTERVIEW' })
  const event = a.data.events[0]
  assert.equal(event.actor, a.data.user.id)
  assert.deepEqual(
    [event.previous_stage, event.next_stage],
    ['APPLIED', 'INTERVIEW'],
  )
  const due_at = new Date(Date.now() + 3600000).toISOString()
  await a.request('reminder', {
    id,
    kind: 'Interview',
    description: 'Portfolio walkthrough',
    due_at,
  })
  const before = a.data
  await a.request()
  assert.deepEqual(a.data, before)
  await a.request('logout')
  assert.equal((await a.request()).workspace, null)
  const b = client(a.credentials)
  await b.login()
  assert.deepEqual(b.data, before)
  const { key } = await b.request('recoveryKey')
  await b.request('logout')
  const next = newUser().password
  const reset = { email: b.credentials.email, password: next, code: key }
  await b.request('reset', reset)
  await b.request('reset', reset, 400)
  await b.request('login', b.credentials, 401)
  b.credentials.password = next
  await b.login()
  assert.deepEqual(b.data, before)
  await b.request(
    'deleteAccount',
    { password: 'wrongPass123', confirm: 'DELETE' },
    401,
  )
  await b.erase()
  await b.request('login', b.credentials, 401)
})
test('two owners, role isolation, revisions and rollback', async () => {
  const a = client(),
    b = client()
  await a.signup()
  await b.signup()
  const { id } = await a.request('create', role)
  const { id: second } = await a.request('create', {
    ...role,
    title: 'Analyst',
    notes: 'Analyst only',
  })
  assert.equal(a.data.companies.length, 1)
  assert.equal(a.data.applications.length, 2)
  await a.request('draft', { id, draft: 'Draft for the design role' })
  await a.request('note', {
    id: second,
    kind: 'Question',
    content: 'Explain window functions',
  })
  await a.request('toggleNote', { id: second, noteId: a.data.notes[0].id })
  assert.equal(a.data.notes[0].done, true)
  assert.equal(a.data.conversations[0].application_id, id)
  await a.request('deleteNote', { id, noteId: a.data.notes[0].id }, 404)
  await b.request()
  for (const field of [
    'applications',
    'notes',
    'contacts',
    'events',
    'jobs',
    'companies',
    'reminders',
    'saved',
    'conversations',
  ])
    assert.deepEqual(b.data[field], [])
  await b.request(
    'stage',
    { id, stage: 'INTERVIEW', owner_id: a.data.user.id },
    404,
  )
  await b.request('create', { ...role, workspaceId: a.data.user.id }, 409)
  await b.request(
    'company',
    { id: a.data.companies[0].id, name: 'Changed' },
    404,
  )
  await b.request('create', { ...role, notes: 'x'.repeat(10001) }, 400)
  await b.request()
  assert.equal(b.data.companies.length, 0)
  assert.equal(b.data.revision, 0)
  const old = a.data.revision
  const other = client(a.credentials)
  await other.login()
  await a.request('edit', { ...role, id, title: 'Product Designer' })
  await other.request('archive', { id, revision: old }, 409)
  await a.request('stage', { id, stage: 'ACCEPTED' }, 400)
  await a.request('stage', { id, stage: 'OFFER' }, 400)
  await a.request('stage', { id, stage: 'OFFER', confirm: true })
  await a.request('stage', { id, stage: 'ACCEPTED' }, 400)
  await a.request('stage', { id, stage: 'ACCEPTED', confirm: true })
  await a.request('reminder', { id }, 400)
  await a.request('stage', {
    id,
    stage: 'INTERVIEW',
    reason: 'Incorrect outcome',
    confirm: true,
  })
  await a.request('export', { password: a.credentials.password })
  assert.equal(
    a.data.jobs.find(
      (j) => j.id === a.data.applications.find((x) => x.id === id).job_id,
    ).title,
    'Product Designer',
  )
  await a.erase()
  await b.erase()
})
test('reminder reschedule, snooze, archive, restore, completion, dismissal and cancellation', async () => {
  const a = client()
  await a.signup()
  const { id } = await a.request('create', role)
  async function reminder() {
    await a.request('reminder', {
      id,
      description: 'Review',
      kind: 'Interview',
      due_at: new Date().toISOString(),
    })
    return a.data.reminders.find((r) => r.status === 'pending').id
  }
  const reminderId = await reminder()
  const act = (operation, more = {}) =>
    a.request('reminderAction', { id, operation, reminderId, ...more })
  const due_at = new Date(Date.now() + 7200000).toISOString()
  await act('Reschedule', { due_at })
  await act('Snooze')
  assert.equal(
    Date.parse(a.data.reminders[0].due_at),
    Date.parse(due_at) + 3600000,
  )
  await a.request('archive', { id })
  assert.equal(a.data.reminders[0].status, 'paused')
  await a.request('restore', { id })
  assert.equal(a.data.reminders[0].status, 'pending')
  await act('Complete')
  await act('Dismiss', { reminderId: await reminder() })
  await reminder()
  await a.request('stage', { id, stage: 'REJECTED', confirm: true })
  assert.deepEqual(a.data.reminders.map((r) => r.status).sort(), [
    'cancelled',
    'completed',
    'dismissed',
  ])
  await a.erase()
})
test('bookmark, company edits, conversion, retained posting, deletion cascade', async () => {
  const a = client()
  await a.signup()
  await a.request('bookmark', {
    ...role,
    source: 'Employer',
    description: 'Product team',
  })
  assert.equal(a.data.applications.length, 0)
  const id = a.data.saved[0].id,
    companyId = a.data.companies[0].id
  await a.request('company', {
    id: companyId,
    name: 'Orbit',
    notes: 'Ask about product team',
  })
  await a.request('convert', { id, confirm: true, applied_on: role.applied_on })
  assert.equal(a.data.saved.length, 0)
  assert.equal(a.data.jobs.length, 1)
  assert.equal(a.data.jobs[0].url, role.url)
  assert.equal(a.data.jobs[0].source, 'Employer')
  assert.equal(a.data.jobs[0].company_id, companyId)
  await a.request('deleteCompany', { id: companyId, confirm: true }, 400)
  await a.request('deleteApplication', {
    id: a.data.applications[0].id,
    confirm: true,
  })
  assert.equal(a.data.events.length, 0)
  await a.request('deleteCompany', { id: companyId, confirm: true })
  await a.erase()
})
