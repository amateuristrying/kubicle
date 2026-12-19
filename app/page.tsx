'use client'
import { useState, useEffect, useRef } from 'react'
import { flushSync } from 'react-dom'
import { Landing, publicRoutes } from './landing'
import { Catalogue, CatalogueForm, catalogueModals } from './catalogue'
import { MailHome, Mailbox, GmailLink } from './mailbox'
import { AccountForm } from './tools'
import {
  Home,
  Bookmark,
  Building2,
  BriefcaseBusiness,
  UserRound,
  Plus,
  ArrowRight,
  CalendarDays,
  Check,
  LogOut,
} from 'lucide-react'
import { type Reply, type Workspace, stages, label } from '../lib/model'
import { Access, Brand, type Send, ProfileForm, fmt, Modal } from './ui'
import { Applications, Role, Detail, Editor, details, Timeline } from './roles'

export default function Kubicle() {
  const [offline, setOffline] = useState(false)
  const [data, setData] = useState<Reply>(),
    [route, navigate] = useState('landing'),
    [paused, pause] = useState(false),
    [error, err] = useState(''),
    [busy, setBusy] = useState(false),
    [toast, notify] = useState(''),
    [modal, dialog] = useState('')
  const pending = useRef<{ body: string; requestId: string } | null>(null)
  const lock = useRef(false),
    w = data?.workspace
  function open(s: string) {
    if (!lock.current) {
      dialog(s)
      err('')
    }
  }
  const send: Send = async (payload, message) => {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    err('')
    try {
      const mutation =
        w &&
        !['read', 'export', 'deleteAccount', 'logout', 'recoveryKey'].includes(
          String(payload.action),
        )
      if (mutation) {
        const body = JSON.stringify([w.user.id, w.revision, payload])
        if (pending.current?.body !== body)
          pending.current = { body, requestId: crypto.randomUUID() }
      }
      const res = await fetch(
        '/api/workspace',
        payload.action === 'read'
          ? { cache: 'no-store' }
          : {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                ...payload,
                requestId: mutation ? pending.current?.requestId : undefined,
                revision: w?.revision,
                workspaceId: w?.user.id,
              }),
            },
      )
      const reply = await res.json()
      if (!res.ok) {
        if (
          res.status === 401 &&
          w &&
          reply.error?.startsWith('Session expired')
        ) {
          pending.current = null
          dialog('')
          setData({ workspace: null, local: reply.local })
        }
        err(reply.error || 'Something went wrong. Please retry.')
        return
      }
      pending.current = null
      setData(reply)
      dialog('')
      if (message) notify(message)
      if (
        ['login', 'signup', 'verify'].includes(String(payload.action)) &&
        reply.workspace
      )
        location.hash = 'home'
      if (payload.action === 'logout') location.hash = 'signin'
      if (payload.action === 'deleteAccount') location.hash = 'signup'
      return reply
    } catch {
      err('Unable to reach Kubicle. Check your connection and try again.')
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  useEffect(() => {
    function sync(event?: HashChangeEvent) {
      const next = location.hash.slice(1) || 'landing'
      const previous =
        event && (new URL(event.oldURL).hash.slice(1) || 'landing')
      const update = () => {
        navigate(next)
        dialog('')
        err('')
        if (
          !publicRoutes.includes(next) ||
          next === 'landing' ||
          next === 'top'
        )
          window.scrollTo({ top: 0, behavior: 'instant' })
      }
      const crossesGate =
        previous &&
        ((publicRoutes.includes(previous) &&
          ['signin', 'signup'].includes(next)) ||
          (['signup', 'signin', 'recovery', 'confirm'].includes(previous) &&
            publicRoutes.includes(next)))
      if (
        crossesGate &&
        document.startViewTransition &&
        !window.matchMedia('(prefers-reduced-motion: reduce)').matches
      ) {
        document.startViewTransition(() => {
          if ((location.hash.slice(1) || 'landing') === next) flushSync(update)
        })
      } else update()
    }
    const connection = () => setOffline(!navigator.onLine)
    connection()
    window.addEventListener('online', connection)
    window.addEventListener('offline', connection)
    sync()
    window.addEventListener('hashchange', sync)
    void send({ action: 'read' })
    return () => {
      window.removeEventListener('hashchange', sync)
      window.removeEventListener('online', connection)
      window.removeEventListener('offline', connection)
    }
  }, [])
  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => notify(''), 2700)
      return () => clearTimeout(timer)
    }
  }, [toast])
  const motion = { paused, toggle: () => pause((p) => !p) }
  if (publicRoutes.includes(route))
    return <Landing signedIn={!!w} route={route} {...motion} />
  if (!data)
    return (
      <main className="center stack">
        <Brand />
        {error ? (
          <>
            <p className="error">{error}</p>
            <button
              className="outline"
              onClick={() => send({ action: 'read' })}
            >
              Retry
            </button>
          </>
        ) : (
          <p className="loading" role="status">
            Opening your workspace…
          </p>
        )}
      </main>
    )
  if (!w)
    return (
      <Access
        {...motion}
        initial={
          !data.local && route === 'confirm'
            ? 'verify'
            : !data.local && route === 'recovery'
              ? 'reset'
              : route === 'signup'
                ? 'signup'
                : 'login'
        }
        send={send}
        local={data.local}
        error={error}
        busy={busy}
        clear={() => err('')}
      />
    )
  return (
    <>
      {offline && !data.local && (
        <div role="alert" className="error">
          Offline · Showing your last loaded workspace. Reconnect before saving.
        </div>
      )}
      <Desk
        key={w.user.id}
        {...{ w, send, busy, error, modal, open, route, toast, data }}
      />
    </>
  )
}
type DeskProps = {
  w: Workspace
  send: Send
  busy: boolean
  error: string
  modal: string
  open: (s: string) => void
  route: string
  toast: string
  data: Reply
}
function Desk({
  w,
  send,
  busy,
  error,
  modal,
  open,
  route,
  toast,
  data,
}: DeskProps) {
  const [section, id, tab = 'overview'] = [
    'signin',
    'signup',
    'confirm',
    'recovery',
  ].includes(route)
    ? ['home']
    : route.split('/')
  const app = w.applications.find((a) => a.id === id)
  const [key, setKey] = useState(''),
    [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 20000)
    return () => clearInterval(t)
  }, [])
  const name = w.profile?.display_name?.split(' ')[0] || ''
  const nav = [
    ['home', 'Home', Home],
    ['applications', 'Applications', BriefcaseBusiness],
    ['saved', 'Saved', Bookmark],
    ['companies', 'Companies', Building2],
    ['profile', 'Profile', UserRound],
  ] as const
  const add = (
    <div className="mailButtons">
      {' '}
      <GmailLink w={w} />
      <button className="outline" onClick={() => open('Add application')}>
        <Plus />
        Add manually
      </button>
    </div>
  )
  const active = w.applications.filter((a) => !a.archived_at)
  const actions = w.reminders.filter((r) => r.status === 'pending')
  const overdue = actions.filter((r) => Date.parse(r.due_at) < +now),
    upcoming = actions.filter((r) => Date.parse(r.due_at) >= +now)
  const pendingFor = (r: Workspace['reminders'][number]) => {
    const a = w.applications.find((x) => x.id === r.application_id)!
    const { j, c } = details(w, a),
      late = Date.parse(r.due_at) < +now
    return (
      <a className="actionRow" key={r.id} href={'#applications/' + a.id}>
        <CalendarDays />
        <span>
          <strong>{r.description}</strong>
          <small>
            {c.name} · {j.title} · {r.kind}
          </small>
        </span>
        <time className={late ? 'late' : ''}>
          {late ? 'Overdue · ' : ''}
          {fmt(r.due_at, true)}
        </time>
      </a>
    )
  }
  const home = !w.applications.length ? (
    <MailHome w={w} open={open} />
  ) : (
    <>
      <div className="eyebrow">
        {now.toLocaleDateString('en-GB', {
          weekday: 'long',
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        })}
      </div>
      <div className="between hero">
        <h1>
          {now.getHours() < 12
            ? 'Good morning'
            : now.getHours() < 18
              ? 'Good afternoon'
              : 'Good evening'}
          {name ? (
            <>
              , <em>{name}.</em>
            </>
          ) : (
            '.'
          )}
        </h1>
        {add}
      </div>
      {!active.length ? (
        <div className="empty">
          <div className="dotmark" />
          <h2>No active applications</h2>
          <a className="link" href="#applications?archived">
            View archive <ArrowRight />
          </a>
        </div>
      ) : (
        <div className="split">
          <div>
            <section>
              {overdue.length > 0 && (
                <>
                  <h3 className="late">
                    Overdue <span>{overdue.length}</span>
                  </h3>
                  {overdue.map(pendingFor)}
                </>
              )}
              <h3 className={overdue.length ? 'mt-6' : ''}>
                Up next <span>{upcoming.length}</span>
              </h3>
              {upcoming.length ? (
                upcoming.map(pendingFor)
              ) : (
                <p className="muted">
                  No upcoming reminders. Open a role to set your next action.
                </p>
              )}
            </section>
            <section>
              <div className="between">
                <h3>Applications</h3>
                <a className="link" href="#applications">
                  View all <ArrowRight />
                </a>
              </div>
              {active.slice(0, 5).map((a) => (
                <Role key={a.id} a={a} w={w} />
              ))}
            </section>
          </div>
          <aside>
            <section>
              <h3>By stage</h3>
              {stages.map((s) => {
                const n = active.filter((a) => a.stage === s).length
                return n ? (
                  <a
                    className="count"
                    key={s}
                    href={'#applications?stage=' + s}
                  >
                    {label(s)}
                    <span>{n}</span>
                  </a>
                ) : null
              })}
            </section>
            <section>
              <h3>Recent activity</h3>
              <Timeline w={w} />
            </section>
          </aside>
        </div>
      )}
    </>
  )
  const profile = (
    <>
      <div className="between hero">
        <h1>Profile</h1>
        <button className="outline" onClick={() => send({ action: 'logout' })}>
          <LogOut />
          Sign out
        </button>
      </div>
      <div className="split">
        <section>
          <h3>Career details</h3>
          <ProfileForm profile={w.profile} send={send} busy={busy} />
        </section>
        <aside>
          <h3>Account</h3>
          <p>{w.user.email}</p>
          <a className="link" href="#gmail">
            {w.gmail.email ? 'Manage Gmail' : 'Connect Gmail'}
          </a>
          {data.local && (
            <>
              <p className="muted">
                Local development. Keep a recovery key somewhere safe.
                Generating a new key replaces the previous one.
              </p>
              <button
                className="outline"
                onClick={async () => {
                  const res = await send({ action: 'recoveryKey' })
                  if (res?.key) setKey(res.key)
                }}
              >
                Generate recovery key
              </button>
              {key && <p className="key">{key}</p>}
            </>
          )}
          <div className="destructive stack">
            <button className="outline" onClick={() => open('Export data')}>
              Export data
            </button>
            <button className="danger" onClick={() => open('Delete account')}>
              Delete account
            </button>
          </div>
        </aside>
      </div>
    </>
  )
  return (
    <>
      <header className="bar">
        <div className="wrap">
          <a href="#home" aria-label="Kubicle home">
            <Brand />
          </a>
          <nav>
            {nav.map(([path, text, Icon]) => (
              <a
                key={path}
                href={'#' + path}
                aria-current={
                  path === section.split('?')[0] ? 'page' : undefined
                }
              >
                <Icon />
                {text}
              </a>
            ))}
          </nav>
          <div className="account">
            {data.local && <span>Local mode</span>}
            <a href="#profile" aria-label="Account settings" className="avatar">
              {(name || w.user.email)[0].toUpperCase()}
            </a>
          </div>
        </div>
      </header>
      <main className="wrap main" key={section + (id || '')}>
        {error && !modal && (
          <div className="error between" role="alert">
            {error}
            <button className="link" onClick={() => send({ action: 'read' })}>
              Reload
            </button>
          </div>
        )}
        {section === 'gmail' ? (
          <Mailbox {...{ w, send, busy, open }} result={id} />
        ) : section === 'home' ? (
          home
        ) : section === 'profile' ? (
          profile
        ) : ['saved', 'companies'].includes(section) ? (
          <Catalogue {...{ route, w, open }} />
        ) : section.startsWith('applications') && !id ? (
          !w.applications.length ? (
            <MailHome w={w} open={open} applications />
          ) : (
            <Applications key={route} w={w} route={route} add={add} />
          )
        ) : app ? (
          <Detail {...{ w, app, tab, open, send, busy }} />
        ) : (
          <div className="empty">
            <h2>Unavailable</h2>
            <a className="link" href="#home">
              Return Home
            </a>
          </div>
        )}
      </main>
      {modal && (
        <Modal title={modal} close={() => open('')} error={error}>
          {catalogueModals.includes(modal) ? (
            <CatalogueForm {...{ w, modal, route, send, busy }} />
          ) : ['Delete account', 'Export data'].includes(modal) ? (
            <AccountForm {...{ send, busy, modal }} />
          ) : (
            <Editor key={modal} {...{ modal, w, app, send, busy }} />
          )}
        </Modal>
      )}
      {toast && (
        <div role="status" className="toast">
          <Check />
          {toast}
        </div>
      )}
      {busy && (
        <div className="saving" role="status">
          Saving…
        </div>
      )}
    </>
  )
}
