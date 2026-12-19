import { cookies } from 'next/headers'
import { randomBytes, createHash, scrypt, timingSafeEqual } from 'node:crypto'
import { accounts, sessionHeaders } from './identity'
import { securityNotice } from './email'
import { store } from './storage'
import { transaction } from './db'
import { APIError } from 'better-auth/api'
import { embedded, local, Problem } from './db'
import { z } from 'zod'

export interface User {
  id: string
  email: string
}
const token = () => randomBytes(32).toString('base64url')
const digest = (raw: string) => createHash('sha256').update(raw).digest('hex')
async function hash(password: string, salt = token()) {
  const key = await new Promise<Buffer>((resolve, reject) =>
    scrypt(
      password,
      salt,
      64,
      { N: 32768, maxmem: 64 * 1024 * 1024 },
      (err, key) => (err ? reject(err) : resolve(key)),
    ),
  )
  return salt + '.' + key.toString('hex')
}
async function matches(password: string, stored?: string) {
  const key = await hash(password, stored?.split('.')[0])
  return !!stored && timingSafeEqual(Buffer.from(key), Buffer.from(stored))
}
const cookie = 'cubikal.local'
const opts = {
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: false,
  path: '/',
  maxAge: 14 * 86400,
}
export async function identity(): Promise<User | null> {
  if (!local) {
    const session = await accounts().api.getSession({
      headers: await sessionHeaders(),
    })
    return session?.user.emailVerified
      ? { id: session.user.id, email: session.user.email }
      : null
  }
  const raw = (await cookies()).get(cookie)?.value
  if (!raw) return null
  const db = await embedded()
  return (
    (
      await db.query<User>(
        'select id,email from auth.users u join auth.sessions s on s.user_id=u.id where digest=$1 and expires>now()',
        [digest(raw)],
      )
    ).rows[0] ?? null
  )
}
async function logout() {
  if (!local) {
    await accounts().api.signOut({ headers: await sessionHeaders() })
    return
  }
  const jar = await cookies(),
    raw = jar.get(cookie)?.value
  if (raw)
    await (
      await embedded()
    ).query('delete from auth.sessions where digest=$1', [digest(raw)])
  jar.delete(cookie)
}

const credentials = z.object({
  email: z.string().trim().max(254).toLowerCase().pipe(z.email()),
  password: z.string().min(8, 'Use at least 8 characters.').max(128),
})
const invalid = () =>
  new Problem('Check your email and password and try again.', 401)
export async function authenticate(action: string, input: unknown) {
  const { email, password } = credentials.parse(input)
  if (local) {
    const db = await embedded()
    let user: User
    if (action === 'signup') {
      const result = await db.query<User>(
        'insert into auth.users(email,password_hash) values($1,$2) on conflict do nothing returning id,email',
        [email, await hash(password)],
      )
      if (!result.rows.length)
        throw new Problem(
          'That email is already registered here. Sign in instead.',
          409,
        )
      user = result.rows[0]
    } else {
      const account = (
        await db.query<User & { password_hash: string }>(
          'select id,email,password_hash from auth.users where email=$1',
          [email],
        )
      ).rows[0]
      if (!(await matches(password, account?.password_hash))) throw invalid()
      user = { id: account.id, email }
    }
    const raw = token()
    await db.query('insert into auth.sessions(digest,user_id) values($1,$2)', [
      digest(raw),
      user.id,
    ])
    ;(await cookies()).set(cookie, raw, opts)
    return user
  }
  const { api } = accounts()
  const headers = await sessionHeaders()
  try {
    if (action === 'signup') {
      await api.signUpEmail({
        body: { name: email.split('@')[0], email, password },
        headers,
      })
      return null
    }
    const { user } = await api.signInEmail({
      body: { email, password },
      headers,
    })
    if (!user.emailVerified) return null
    return { id: user.id, email: user.email }
  } catch (e) {
    if (!(e instanceof APIError) || e.statusCode >= 500) throw e
    if (e.body?.code === 'EMAIL_NOT_VERIFIED') return null
    if (action === 'signup')
      throw new Problem('Could not register. Check your details or sign in.')
    throw invalid()
  }
}
export async function authAction(body: Record<string, unknown>) {
  const action = body.action
  if (action === 'logout') {
    await logout()
    return {}
  }
  if (action === 'recoveryKey') {
    const user = await identity()
    if (!user || !local) throw invalid()
    const key = token()
    await (
      await embedded()
    ).query('update auth.users set recovery_hash=$1 where id=$2', [
      digest(key),
      user.id,
    ])
    return { key }
  }
  const email = z.email().parse(String(body.email).trim().toLowerCase())
  if (action === 'sendCode') {
    if (local) throw new Problem('Use your local recovery key.')
    const { api } = accounts(),
      headers = await sessionHeaders()
    if (body.purpose === 'signup') {
      if (
        (
          await accounts().pool.query(
            'select id from ba_user where email=$1 and not "emailVerified"',
            [email],
          )
        ).rowCount
      )
        await api.sendVerificationOTP({
          headers,
          body: { email, type: 'email-verification' },
        })
    } else await api.requestPasswordResetEmailOTP({ headers, body: { email } })
    return {}
  }
  const code = z.string().trim().min(4).max(100).parse(body.code)
  if (action === 'reset') {
    const password = z.string().min(8).max(128).parse(body.password)
    if (local) {
      const db = await embedded(),
        pass = await hash(password)
      await db.transaction(async (tx) => {
        const rows = await tx.query<User>(
          'update auth.users set password_hash=$1,recovery_hash=null where email=$2 and recovery_hash=$3 returning id',
          [pass, email, digest(code)],
        )
        if (!rows.rows.length)
          throw new Problem('Invalid email or recovery key.')
        await tx.query('delete from auth.sessions where user_id=$1', [
          rows.rows[0].id,
        ])
      })
    } else {
      await accounts().api.resetPasswordEmailOTP({
        headers: await sessionHeaders(),
        body: { email, otp: code, password },
      })
    }
    return {}
  }
  if (action === 'verify' && !local) {
    if (
      !(
        await accounts().pool.query(
          'select id from ba_user where email=$1 and not "emailVerified"',
          [email],
        )
      ).rowCount
    )
      throw new Problem(
        'This code is unavailable. Try signing in or resetting your password.',
      )
    await accounts().api.verifyEmailOTP({
      headers: await sessionHeaders(),
      body: { email, otp: code },
    })
    return {}
  }
  throw new Problem('Unknown account operation.')
}

export async function reauthenticate(
  user: User,
  body: Record<string, unknown>,
) {
  const password = z.string().min(8).max(128).parse(body.password)
  if (body.workspaceId !== user.id) throw invalid()
  if (local) {
    const account = (
      await (
        await embedded()
      ).query<{ password_hash: string }>(
        'select password_hash from auth.users where id=$1',
        [user.id],
      )
    ).rows[0]
    if (!(await matches(password, account?.password_hash))) throw invalid()
  } else {
    try {
      await accounts().api.verifyPassword({
        headers: await sessionHeaders(),
        body: { password },
      })
    } catch (e) {
      if (e instanceof APIError && e.statusCode < 500) throw invalid()
      throw e
    }
  }
}
export async function erase(user: User, body: Record<string, unknown>) {
  if (body.confirm !== 'DELETE') throw new Problem('Type DELETE to confirm.')
  if (local)
    await (
      await embedded()
    ).query('delete from auth.users where id=$1', [user.id])
  else {
    await transaction(user.id, async (q) => {
      await q('update cubikal.user_preferences set deleting=true')
    })
    try {
      await store().purge(user.id)
      await accounts().api.deleteUser({
        headers: await sessionHeaders(),
        body: { password: z.string().parse(body.password) },
      })
    } catch {
      throw new Problem(
        'Deletion is incomplete. Retry from Profile to finish removing files and account data.',
        503,
      )
    }
    await securityNotice(user.email, 'Your Kubicle account was deleted.')
    return
  }
  ;(await cookies()).delete(cookie)
}
