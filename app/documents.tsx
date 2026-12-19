import { useState } from 'react'
import type { Workspace } from '../lib/model'
import { fmt, type Send } from './ui'
export function Documents({
  w,
  app,
  send,
}: {
  w: Workspace
  app: string
  send: Send
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  const base = '/api/documents?workspace=' + w.user.id
  return (
    <section className="stack">
      <h3>Documents</h3>
      {w.documents
        .filter((d) => d.application_id === app)
        .map((d) => (
          <a className="link" key={d.id} href={base + '&id=' + d.id}>
            {d.name} · {fmt(d.created_at, true)}
          </a>
        ))}
      <label>
        Add a CV version or document · PDF up to 10 MB
        <input
          type="file"
          accept=".pdf,application/pdf"
          disabled={busy}
          onChange={async (e) => {
            const input = e.currentTarget,
              file = input.files?.[0]
            if (!file) return
            setBusy(true)
            setError('')
            try {
              if (file.size > 10 * 1024 * 1024) {
                setError('Choose a PDF under 10 MB.')
                return
              }
              const r = await fetch(
                base + '&application=' + app + '&id=' + crypto.randomUUID(),
                {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/pdf',
                    'X-Filename': encodeURIComponent(file.name),
                  },
                  body: file,
                },
              )
              if (!r.ok) {
                setError((await r.json()).error)
                return
              }
              await send({ action: 'read' }, 'Document saved')
            } catch {
              setError('Upload unconfirmed. Reload to check your documents.')
            } finally {
              setBusy(false)
              input.value = ''
            }
          }}
        />
      </label>
      {busy && <p role="status">Uploading…</p>}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </section>
  )
}
