import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react'
import { DotArt, MotionButton } from './art'
import { gsap } from 'gsap'
import {
  ArrowLeft,
  ArrowRight,
  X,
  Eye,
  EyeOff,
  ArrowUpRight,
} from 'lucide-react'
import type { Profile, Reply } from '../lib/model'
export type Send = (
  payload: Record<string, unknown>,
  message?: string,
) => Promise<Reply | undefined>
export function values(e: FormEvent<HTMLFormElement>) {
  e.preventDefault()
  return Object.fromEntries(new FormData(e.currentTarget)) as Record<
    string,
    string
  >
}
export const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone
export function localInput(value: Date) {
  return new Date(+value - value.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16)
}
export function fmt(value: string, withTime = false) {
  const d = new Date(value.length === 10 ? value + 'T12:00:00' : value)
  return d.toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric',
    ...(withTime ? { hour: 'numeric', minute: '2-digit', hour12: true } : {}),
  })
}
export function Brand() {
  return (
    <span className="brand">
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
      Kubicle
    </span>
  )
}
export function Field({
  label,
  name,
  type = 'text',
  value,
  max,
  required = false,
  placeholder,
  autoComplete,
  list,
}: {
  label: string
  name: string
  type?: string
  value?: string | null
  max?: number
  required?: boolean
  placeholder?: string
  autoComplete?: string
  list?: string
}) {
  return (
    <label>
      {label}
      {type === 'textarea' ? (
        <textarea
          name={name}
          required={required}
          defaultValue={value ?? ''}
          placeholder={placeholder}
          maxLength={max ?? 50000}
        />
      ) : (
        <input
          type={type}
          name={name}
          required={required}
          defaultValue={value ?? ''}
          maxLength={max ?? 500}
          placeholder={placeholder}
          autoComplete={autoComplete}
          list={list}
        />
      )}
    </label>
  )
}
export function Pick({
  label,
  name,
  value,
  options,
  change,
}: {
  label: string
  name: string
  value?: string | null
  options: string[]
  change?: (s: string) => void
}) {
  return (
    <label>
      {label}
      <select
        name={name}
        defaultValue={value ?? ''}
        onChange={(e) => change?.(e.target.value)}
      >
        {options.map((x) => (
          <option key={x} value={x}>
            {x ? x[0] + x.slice(1).toLowerCase() : 'Select…'}
          </option>
        ))}
      </select>
    </label>
  )
}
export function Modal({
  title,
  close,
  children,
  error,
}: {
  title: string
  close: () => void
  children: ReactNode
  error: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    d.showModal()
    d.querySelector<HTMLElement>('input, select, textarea')?.focus()
    return () => d.close()
  }, [])
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      aria-labelledby="modal-title"
    >
      <div className="between">
        <h2 id="modal-title">{title}</h2>
        <button className="icon" aria-label="Close" onClick={close}>
          <X />
        </button>
      </div>
      {children}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </dialog>
  )
}
export function Source({
  url,
  label = 'Original posting',
}: {
  url?: string | null
  label?: string
}) {
  return url ? (
    <a href={url} target="_blank" rel="noreferrer" className="link">
      {label}
      <ArrowUpRight size={16} />
    </a>
  ) : null
}
export function ProfileForm({
  profile,
  send,
  busy,
}: {
  profile?: Profile | null
  send: Send
  busy: boolean
}) {
  const save = (fields: Record<string, string>) =>
    send({ action: 'profile', ...fields, time_zone: zone() }, 'Profile updated')
  return (
    <form onSubmit={(e) => save(values(e))} className="stack">
      <Field
        name="display_name"
        label="Your name"
        autoComplete="name"
        max={100}
        value={profile?.display_name}
        placeholder="How should we greet you?"
      />
      <div className="pair">
        <Field
          name="location"
          label="Preferred location"
          value={profile?.location}
          placeholder="City or remote"
        />
        <Pick
          name="experience"
          label="Experience"
          value={profile?.experience}
          options={[
            '',
            'Student',
            'New graduate',
            '1–3 years',
            '4–7 years',
            '8+ years',
            'Changing careers',
          ]}
        />
      </div>
      <Field
        name="interests"
        label="Career interests"
        max={2000}
        value={profile?.interests}
        placeholder="Roles or industries"
      />
      <Field
        name="skills"
        label="Skills"
        value={profile?.skills}
        max={2000}
        placeholder="Separate with commas"
      />
      <Field
        name="salary"
        label="Salary preference"
        value={profile?.salary}
        placeholder="Amount, currency and period"
      />
      <p className="caption">
        Dates and reminders use your device time zone · {zone()}
      </p>
      <div className="between">
        <button className="primary" disabled={busy}>
          Save changes
          <ArrowRight />
        </button>
      </div>
    </form>
  )
}
export function Access({
  paused,
  toggle,
  initial,
  send,
  local,
  error,
  busy,
  clear,
}: {
  send: Send
  local: boolean
  error: string
  busy: boolean
  clear: () => void
  initial: string
  paused: boolean
  toggle: () => void
}) {
  const [mode, setMode] = useState(initial),
    [email, setEmail] = useState(''),
    [show, reveal] = useState(false),
    [notice, setNotice] = useState('')
  const change = (s: string, msg = '') => {
    clear()
    setNotice(msg)
    setMode(s)
    reveal(false)
  }
  useLayoutEffect(() => {
    setMode(initial)
    setNotice('')
    reveal(false)
  }, [initial])
  const root = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const mm = gsap.matchMedia()
    mm.add(
      '(prefers-reduced-motion: no-preference)',
      () => {
        gsap
          .timeline({ defaults: { duration: 0.72, ease: 'power3.out' } })
          .from('.intro', { opacity: 0, xPercent: -4 })
          .from('.pitch > *', { opacity: 0, y: 25, stagger: 0.08 }, 0.12)
          .from('.gate', { opacity: 0, x: 18 }, 0.07)
      },
      root,
    )
    return () => mm.revert()
  }, [])
  useLayoutEffect(() => {
    const mm = gsap.matchMedia()
    mm.add(
      '(prefers-reduced-motion: no-preference)',
      () => {
        gsap.from('.entry h2, .entry form > *, .switch', {
          opacity: 0,
          y: 10,
          stagger: 0.046,
          duration: 0.46,
          ease: 'power2.out',
        })
      },
      root,
    )
    return () => mm.revert()
  }, [mode])
  const signup = mode === 'signup',
    login = mode === 'login',
    code = ['verify', 'reset'].includes(mode)
  async function submit(e: FormEvent<HTMLFormElement>) {
    const data = values(e)
    const result = await send({ ...data, email, action: mode })
    if (result?.verify)
      change('verify', 'Check your email for a confirmation code.')
    if (result && mode === 'sendCode')
      change('reset', 'Check your email for a recovery code.')
    if (result && mode === 'reset')
      change('login', 'Password updated. Sign in again.')
  }
  return (
    <main className="access" ref={root}>
      <div className="intro">
        <div className="auth-top">
          <a href="#top" aria-label="Kubicle home">
            <Brand />
          </a>
          <MotionButton {...{ paused, toggle }} />
        </div>
        <div className="pitch">
          <h1>
            Your job search,
            <br />
            <em>in focus.</em>
          </h1>
          <p>
            Track applications, prepare for interviews and keep every follow-up
            in sight.
          </p>
        </div>
        <div className="auth-art">
          <DotArt scene="landscape" paused={paused} />
        </div>
      </div>
      <div className="gate">
        <a className="back-site" href="#top">
          <ArrowLeft />
          Back to site
        </a>
        <div className="entry">
          <div className="eyebrow">
            <span className="blueDot" />
            {local ? 'Local workspace' : 'Personal workspace'}
          </div>
          <h2>
            {signup
              ? 'Create your account'
              : login
                ? 'Welcome back'
                : mode === 'verify'
                  ? 'Verify your email'
                  : 'Reset your password'}
          </h2>
          <form className="stack" onSubmit={submit} key={mode} aria-busy={busy}>
            {code && !local && !notice && (
              <p>
                Enter your email address and the code from your Kubicle email.
              </p>
            )}
            {notice && <p role="status">{notice}</p>}
            <label>
              Email address
              <input
                name="email"
                required
                type="email"
                maxLength={254}
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
              />
            </label>
            {code && (
              <Field
                required
                name="code"
                label={local ? 'Local recovery key' : 'Email code'}
                autoComplete="one-time-code"
              />
            )}
            {mode === 'reset' && local && (
              <p className="caption">
                Use the key you generated in Profile. Local accounts cannot
                receive recovery emails.
              </p>
            )}
            {(login || signup || mode === 'reset') && (
              <label>
                {mode === 'reset' ? 'New password' : 'Password'}
                <span className="password">
                  <input
                    aria-label={mode === 'reset' ? 'New password' : 'Password'}
                    name="password"
                    type={show ? 'text' : 'password'}
                    required
                    minLength={8}
                    maxLength={128}
                    autoComplete={login ? 'current-password' : 'new-password'}
                    placeholder={
                      login ? 'Enter your password' : 'At least 8 characters'
                    }
                  />
                  <button
                    type="button"
                    className="icon"
                    aria-label={show ? 'Hide password' : 'Show password'}
                    onClick={() => reveal(!show)}
                  >
                    {show ? <EyeOff /> : <Eye />}
                  </button>
                </span>
              </label>
            )}
            {login && (
              <button
                className="link"
                type="button"
                onClick={() => change(local ? 'reset' : 'sendCode')}
              >
                Forgot password?
              </button>
            )}
            <button className="primary" disabled={busy}>
              {busy
                ? 'Please wait…'
                : signup
                  ? 'Create account'
                  : login
                    ? 'Sign in'
                    : mode === 'verify'
                      ? 'Verify email'
                      : mode === 'sendCode'
                        ? 'Send recovery code'
                        : 'Update password'}
              <ArrowRight />
            </button>
          </form>
          {signup && (
            <p className="consent">
              By creating an account you agree to the{' '}
              <a href="/terms">Terms of use</a> and{' '}
              <a href="/privacy">Privacy policy</a>.
            </p>
          )}
          {mode === 'verify' && (
            <button
              className="link"
              disabled={busy}
              onClick={async () => {
                if (
                  await send({
                    action: 'sendCode',
                    email,
                    purpose: 'signup',
                  })
                )
                  setNotice('Another code has been requested.')
              }}
            >
              Resend code
            </button>
          )}
          <div className="switch">
            {signup
              ? 'Already have an account? '
              : login
                ? 'New to Kubicle? '
                : ''}
            <button
              className="link"
              disabled={busy}
              onClick={() => {
                const next = login ? 'signup' : 'signin'
                if (location.hash === '#' + next)
                  change(login ? 'signup' : 'login')
                else location.hash = next
              }}
            >
              {login ? 'Create account' : 'Sign in'}
            </button>
          </div>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          {local && (
            <p className="local">Use a unique password for local testing.</p>
          )}
        </div>
      </div>
    </main>
  )
}
