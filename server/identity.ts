import { betterAuth } from 'better-auth'
import { emailOTP } from 'better-auth/plugins/email-otp'
import { nextCookies } from 'better-auth/next-js'
import { Pool } from 'pg'
import { createHmac } from 'node:crypto'
import { hosted } from './environment'
import { Problem } from './db'
import { sendMail, securityNotice } from './email'
import { cookies } from 'next/headers'
import { incident } from './monitor'
function setup() {
  const c = hosted()
  const pool = new Pool({
    host: c.host,
    user: 'cubikal_identity',
    password: c.identity,
    database: 'cubikal',
    max: 3,
    idleTimeoutMillis: 10000,
    connectionTimeoutMillis: 5000,
    query_timeout: 10000,
  })
  pool.on('error', () => incident(crypto.randomUUID(), 'pool'))
  const auth = betterAuth({
    appName: 'Kubicle',
    baseURL: c.origin,
    secret: c.secret,
    database: pool,
    trustedOrigins: [c.origin],
    logger: { disabled: true },
    telemetry: { enabled: false },
    user: { modelName: 'ba_user', deleteUser: { enabled: true } },
    account: { modelName: 'ba_account' },
    verification: { modelName: 'ba_verification' },
    session: {
      modelName: 'ba_session',
      expiresIn: 14 * 86400,
      updateAge: 86400,
      cookieCache: { enabled: false },
    },
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      autoSignIn: false,
      minPasswordLength: 8,
      maxPasswordLength: 128,
      revokeSessionsOnPasswordReset: true,
      onPasswordReset: async ({ user }) =>
        securityNotice(
          user.email,
          'Your password has changed. All previous sessions have been revoked.',
        ),
    },
    emailVerification: { autoSignInAfterVerification: true },
    advanced: {
      database: { generateId: 'uuid' },
      useSecureCookies: !c.test,
      cookiePrefix: 'cubikal',
      defaultCookieAttributes: {
        httpOnly: true,
        sameSite: 'lax',
        secure: !c.test,
        path: '/',
      },
    },
    plugins: [
      emailOTP({
        otpLength: 8,
        expiresIn: 600,
        allowedAttempts: 5,
        storeOTP: 'hashed',
        sendVerificationOnSignUp: true,
        disableSignUp: true,
        async sendVerificationOTP({ email, type, otp }) {
          const verify = type === 'email-verification'
          if (!verify && type !== 'forget-password')
            throw Error('Unsupported email')
          await sendMail(
            email,
            verify
              ? 'Verify your Kubicle account'
              : 'Reset your Kubicle password',
            'Your Kubicle code is ' +
              otp +
              '. It expires in 10 minutes. Never share it.\nOpen ' +
              c.origin +
              (verify ? '/auth/confirm' : '/auth/recovery') +
              ' and enter the code. If you did not request it, ignore this message.',
          )
        },
      }),
      nextCookies(),
    ],
  })
  return { api: auth.api, pool }
}
let service: ReturnType<typeof setup>
export function accounts() {
  return (service ??= setup())
}
export async function sessionHeaders() {
  return new Headers({
    cookie: (await cookies()).toString(),
    origin: hosted().origin,
  })
}
// Server API calls bypass the library's HTTP limiter. Count both network and
// account attempts atomically across processes, storing only keyed digests.
export async function limit(action: string, email: unknown, ip: string) {
  if (
    ![
      'login',
      'signup',
      'reset',
      'sendCode',
      'verify',
      'deleteAccount',
      'export',
    ].includes(action)
  )
    return
  const challenge = ['sendCode', 'signup'].includes(action)
  for (const [key, max] of [
    ['ip:' + ip, 40],
    ['subject:' + String(email).trim().toLowerCase(), challenge ? 4 : 10],
  ] as const) {
    const id = createHmac('sha256', hosted().secret)
      .update(action + ':' + key)
      .digest('hex')
    const {
      rows: [{ hits }],
    } = await accounts().pool.query(
      "insert into ba_limit values($1,1,now()+interval '10 minutes') on conflict(key) do update set hits=case when ba_limit.until_at<=now() then 1 else ba_limit.hits+1 end, until_at=case when ba_limit.until_at<=now() then excluded.until_at else ba_limit.until_at end returning hits",
      [id],
    )
    if (hits > max)
      throw new Problem('Too many attempts. Try again in 10 minutes.', 429)
  }
}
