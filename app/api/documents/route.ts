import { identity } from '../../../server/auth'
import { download, upload } from '../../../server/storage'
import { checkRequest, bytes } from '../../../server/http'
import { local, Problem } from '../../../server/db'
import { incident } from '../../../server/monitor'
import { z } from 'zod'
async function handle(req: Request) {
  const headers = { 'Cache-Control': 'private, no-store' }
  try {
    checkRequest(req, 'application/pdf')
    if (local) throw new Problem('File storage unavailable.', 404)
    const user = await identity()
    if (!user) throw new Problem('Session expired. Sign in again.', 401)
    const query = new URL(req.url).searchParams
    if (query.get('workspace') !== user.id)
      throw new Problem('Workspace changed. Reload and retry.', 409)
    const id = z.uuid().parse(query.get('id'))
    if (req.method === 'GET')
      return Response.redirect(await download(user.id, id), 303)
    const app = z.uuid().parse(query.get('application'))
    const name = z
      .string()
      .trim()
      .min(1)
      .max(180)
      .regex(/^[^\/\\\x00-\x1f]+\.pdf$/i)
      .parse(
        req.headers.get('x-filename')
          ? decodeURIComponent(req.headers.get('x-filename')!)
          : '',
      )
    const data = await bytes(req, 10 * 1024 * 1024)
    if (
      !data.subarray(0, 5).equals(Buffer.from('%PDF-')) ||
      !data.subarray(-1024).includes('%%EOF')
    )
      throw new Problem('Choose a valid PDF.')
    await upload(user.id, app, name, data, id)
    return Response.json({ id }, { headers })
  } catch (e) {
    if (e instanceof Problem)
      return Response.json({ error: e.message }, { status: e.status, headers })
    if (e instanceof z.ZodError || e instanceof URIError)
      return Response.json(
        { error: 'Invalid file details.' },
        { status: 400, headers },
      )
    incident(crypto.randomUUID(), 'workspace')
    return Response.json(
      { error: 'Unable to access this file. Please retry.' },
      { status: 503, headers },
    )
  }
}
export { handle as GET, handle as POST }
