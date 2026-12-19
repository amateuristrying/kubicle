// Loaded only into a disposable test process. No calls to Google.
import assert from 'node:assert/strict'
assert.equal(process.env.CUBIKAL_TEST_DB, '1')
const real = globalThis.fetch
globalThis.fetch = async (input, init) => {
  const url = new URL(input.url || input)
  if (url.hostname === '127.0.0.1') return real(input, init)
  const req = new Request(input, init)
  const json = Response.json
  if (url.href === 'https://oauth2.googleapis.com/token') {
    const args = new URLSearchParams(await req.text())
    const first = args.get('grant_type') === 'authorization_code'
    if (first) assert.equal(args.get('code_verifier')?.length, 43)
    else assert.equal(args.get('refresh_token'), 'test-refresh')
    return json({
      access_token: 'test-access',
      refresh_token: first ? 'test-refresh' : undefined,
      scope: 'https://www.googleapis.com/auth/gmail.readonly',
    })
  }
  if (url.href === 'https://oauth2.googleapis.com/revoke') {
    assert.equal(await req.text(), 'token=test-refresh')
    return json({})
  }
  assert.equal(url.hostname, 'gmail.googleapis.com')
  assert.equal(req.headers.get('authorization'), 'Bearer test-access')
  if (url.pathname.endsWith('/profile'))
    return json({ emailAddress: 'tester@example.test' })
  if (url.pathname.endsWith('/messages')) {
    assert.match(
      url.searchParams.get('q'),
      /newer_than:90d.*"thank you for applying"/,
    )
    return json({
      messages: ['receipt', 'reply', 'noise'].map((id) => ({
        id,
        threadId: 'abc',
      })),
    })
  }
  if (url.searchParams.get('fields') === 'sizeEstimate')
    return json({ sizeEstimate: 2300 })
  const first = url.pathname.endsWith('/receipt')
  const subject = url.pathname.endsWith('/noise')
    ? 'Your application for a loan'
    : first
      ? 'Your application for Designer at Orbit Works'
      : 'Interview invitation'
  const body = first
    ? 'Thanks for applying.\nJob description: Build maps.'
    : 'We invite you to interview for the position.'
  return json({
    internalDate: first ? '1780000000000' : '1780200000000',
    payload: {
      headers: [
        { name: 'Subject', value: subject },
        { name: 'From', value: 'Careers' },
      ],
      mimeType: 'text/plain',
      body: { data: Buffer.from(body).toString('base64url') },
    },
  })
}
