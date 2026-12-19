type Env = Record<string, string | undefined>
export function isDevelopment(e: Env) {
  return (
    e.CUBIKAL_ENV === 'development' &&
    e.CUBIKAL_MODE === 'local' &&
    !e.PGHOST &&
    !e.APP_ORIGIN &&
    !e.BETTER_AUTH_SECRET &&
    !e.VERCEL &&
    !e.AWS_EXECUTION_ENV
  )
}
export function hosted(e: Env = process.env) {
  const {
    CUBIKAL_ENV: stage,
    APP_ORIGIN: origin,
    PGHOST: host,
    IDENTITY_PASSWORD: identity,
    RUNTIME_PASSWORD: runtime,
    BETTER_AUTH_SECRET: secret,
    SES_FROM: sender,
    DOCUMENT_BUCKET: bucket,
    AWS_REGION: region,
  } = e
  const test =
    stage === 'development' && host === '127.0.0.1' && e.CUBIKAL_TEST_DB === '1'
  if (
    e.CUBIKAL_MODE !== 'postgres' ||
    !origin ||
    !host ||
    !identity ||
    !runtime ||
    identity === runtime ||
    !secret ||
    secret.length < 32 ||
    !sender ||
    !bucket ||
    !region ||
    !URL.canParse(origin) ||
    new URL(origin).origin !== origin ||
    (test
      ? !/^http:\/\/127\.0\.0\.1:\d+$/.test(origin)
      : !['staging', 'production'].includes(stage ?? '') ||
        host !== 'db' ||
        !/^https:\/\/[a-z0-9.-]+\.[a-z]+$/.test(origin) ||
        e.CUBIKAL_TEST_DB ||
        e.AWS_ENDPOINT_URL ||
        e.AWS_ENDPOINT_URL_S3 ||
        e.AWS_ENDPOINT_URL_SES_V2 ||
        !e.AWS_ACCESS_KEY_ID ||
        !e.AWS_SECRET_ACCESS_KEY)
  )
    throw Error('Missing or unsafe Kubicle environment')
  return {
    test,
    origin,
    host,
    identity,
    runtime,
    secret,
    sender,
    bucket,
    region,
  }
}
