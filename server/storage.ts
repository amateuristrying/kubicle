import { createHash } from 'node:crypto'
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  ListObjectsV2Command,
  DeleteObjectsCommand,
} from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import { hosted } from './environment'
import { transaction, Problem, type Query } from './db'
import type { Workspace } from '../lib/model'

export interface PrivateStorage {
  put(key: string, data: Buffer, type: string): Promise<void>
  link(key: string): Promise<string>
  remove(key: string): Promise<void>
  purge(owner: string): Promise<void>
}
let adapter: PrivateStorage
export function store(): PrivateStorage {
  if (adapter) return adapter
  const { bucket: Bucket, region, test } = hosted()
  const client = new S3Client({
    region,
    forcePathStyle: test,
    maxAttempts: 2,
    requestHandler: {
      connectionTimeout: 4000,
      requestTimeout: 12000,
      throwOnRequestTimeout: true,
    },
  })
  return (adapter = {
    async put(Key, Body, ContentType) {
      await client.send(
        new PutObjectCommand({
          Bucket,
          Key,
          Body,
          ContentType,
          ServerSideEncryption: 'AES256',
          CacheControl: 'private, no-store',
          IfNoneMatch: '*',
        }),
      )
    },
    async link(Key) {
      return getSignedUrl(
        client,
        new GetObjectCommand({
          Bucket,
          Key,
          ResponseContentDisposition:
            'attachment; filename="kubicle.' +
            (Key.endsWith('.pdf') ? 'pdf' : 'json') +
            '"',
        }),
        { expiresIn: 60 },
      )
    },
    async remove(Key) {
      await client.send(new DeleteObjectCommand({ Bucket, Key }))
    },
    async purge(owner) {
      // A short-lived opaque marker lets a restore honour completed or pending erasures.
      const marker = createHash('sha256').update(owner).digest('hex')
      await client.send(
        new PutObjectCommand({
          Bucket,
          Key: 'erased/' + marker,
          Body: Buffer.alloc(0),
          ServerSideEncryption: 'AES256',
        }),
      )
      for (const Prefix of ['users/' + owner + '/', 'exports/' + owner + '/']) {
        for (;;) {
          const page = await client.send(
            new ListObjectsV2Command({ Bucket, Prefix, MaxKeys: 500 }),
          )
          if (!page.Contents?.length) break
          const Objects = page.Contents.map(({ Key }) => {
            if (!Key?.startsWith(Prefix)) throw Error('Unexpected object')
            return { Key }
          })
          const result = await client.send(
            new DeleteObjectsCommand({ Bucket, Delete: { Objects } }),
          )
          if (result.Errors?.length || !result.Deleted?.length)
            throw Error('Storage deletion incomplete')
        }
      }
    },
  })
}
async function lock(q: Query) {
  const [row] = await q<{ deleting: boolean }>(
    'select deleting from cubikal.user_preferences for update',
  )
  if (!row || row.deleting) throw new Problem('Workspace unavailable.', 409)
}
export function exportFile(w: Workspace) {
  return transaction(w.user.id, async (q) => {
    await lock(q)
    const key = 'exports/' + w.user.id + '/' + crypto.randomUUID() + '.json'
    await store().put(key, Buffer.from(JSON.stringify(w)), 'application/json')
    return store().link(key)
  })
}
export async function upload(
  owner: string,
  app: string,
  name: string,
  data: Buffer,
  id: string,
) {
  const key = owner + '/' + app + '/' + id + '.pdf'
  await transaction(owner, async (q) => {
    await lock(q)
    if (
      !(await q('select 1 from cubikal.applications where id=$1', [app])).length
    )
      throw new Problem('Application unavailable.', 404)
    if (
      (
        await q(
          'select 1 from cubikal.application_documents where object_key=$1',
          [key],
        )
      ).length
    )
      return
    await q(
      'insert into cubikal.application_documents(id,application_id,object_key,name) values($1,$2,$3,$4)',
      [id, app, key, name],
    )
    await q('update cubikal.user_preferences set revision=revision+1')
    await store().put('users/' + key, data, 'application/pdf')
  })
}
export function download(owner: string, id: string) {
  return transaction(owner, async (q) => {
    await lock(q)
    const [row] = await q<{ application_id: string; object_key: string }>(
      'select application_id,object_key from cubikal.application_documents where id=$1',
      [id],
    )
    if (
      !row ||
      row.object_key !== owner + '/' + row.application_id + '/' + id + '.pdf'
    )
      throw new Problem('File unavailable.', 404)
    return store().link('users/' + row.object_key)
  })
}
