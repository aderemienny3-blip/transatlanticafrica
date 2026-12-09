import { createReadStream, createWriteStream, existsSync, mkdirSync, statSync, readdirSync, rmSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { dirname, join, resolve, sep } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { Readable } from 'node:stream'
import { ConfigError } from './env'

export interface PutTarget { url: string; method: 'PUT'; headers: Record<string, string> }
export interface Storage {
  presignPut(key: string, contentType: string, bytes: number): Promise<PutTarget>
  head(key: string): Promise<{ size: number } | null>
  putObject(key: string, body: Buffer | string, contentType: string): Promise<void>
  download(key: string, destPath: string): Promise<void>
  uploadFile(key: string, path: string, contentType: string): Promise<void>
  deletePrefix(prefix: string): Promise<void>
  publicUrl(key: string): string
}

const SAFE_KEY = /^[A-Za-z0-9._\-/]+$/
export function safeKey(key: string) {
  if (!SAFE_KEY.test(key) || key.includes('..') || key.startsWith('/')) throw new Error('Unsafe storage key')
  return key
}

/** Disk storage for local development and tests. Never used in production. */
export class LocalStorage implements Storage {
  constructor(public dir = process.env.MEDIA_DIR || join(process.cwd(), '.media')) {}
  path(key: string) {
    const p = resolve(this.dir, safeKey(key))
    if (!p.startsWith(resolve(this.dir) + sep)) throw new Error('Unsafe storage key')
    return p
  }
  async presignPut(key: string, contentType: string): Promise<PutTarget> {
    return { url: `/api/dev-upload/${safeKey(key)}`, method: 'PUT', headers: { 'content-type': contentType } }
  }
  async head(key: string) { const p = this.path(key); return existsSync(p) ? { size: statSync(p).size } : null }
  async putObject(key: string, body: Buffer | string) { const p = this.path(key); mkdirSync(dirname(p), { recursive: true }); await writeFile(p, body) }
  async uploadFile(key: string, path: string) { const p = this.path(key); mkdirSync(dirname(p), { recursive: true }); await pipeline(createReadStream(path), createWriteStream(p)) }
  async download(key: string, dest: string) { await pipeline(createReadStream(this.path(key)), createWriteStream(dest)) }
  async deletePrefix(prefix: string) { rmSync(this.path(prefix.replace(/\/$/, '')), { recursive: true, force: true }) }
  publicUrl(key: string) { return `/api/dev-media/${safeKey(key)}` }
  list(prefix: string): string[] { const d = this.path(prefix.replace(/\/$/, '')); return existsSync(d) ? readdirSync(d) : [] }
  async writeStream(key: string, body: ReadableStream<Uint8Array> | null, maxBytes: number) {
    const p = this.path(key); mkdirSync(dirname(p), { recursive: true })
    let n = 0
    const src = Readable.fromWeb(body as any)
    src.on('data', (c: Buffer) => { n += c.length; if (n > maxBytes) src.destroy(new Error('Upload too large')) })
    await pipeline(src, createWriteStream(p))
    return n
  }
}

/** S3-compatible storage: Cloudflare R2, Backblaze B2, AWS S3, MinIO. */
export class S3Storage implements Storage {
  private c: any; private sdk: any; private presigner: any
  constructor(private bucket: string, private publicBase: string, private cfg: { endpoint?: string; region: string; accessKeyId: string; secretAccessKey: string }) {}
  private async client() {
    if (!this.c) {
      this.sdk = await import('@aws-sdk/client-s3'); this.presigner = await import('@aws-sdk/s3-request-presigner')
      this.c = new this.sdk.S3Client({ region: this.cfg.region, endpoint: this.cfg.endpoint, credentials: { accessKeyId: this.cfg.accessKeyId, secretAccessKey: this.cfg.secretAccessKey } })
    }
    return this.c
  }
  async presignPut(key: string, contentType: string, bytes: number): Promise<PutTarget> {
    const c = await this.client()
    const cmd = new this.sdk.PutObjectCommand({ Bucket: this.bucket, Key: safeKey(key), ContentType: contentType, ContentLength: bytes })
    const url = await this.presigner.getSignedUrl(c, cmd, { expiresIn: 3600, unhoistableHeaders: new Set(['content-length']) })
    return { url, method: 'PUT', headers: { 'content-type': contentType } }
  }
  async head(key: string) {
    const c = await this.client()
    try { const r = await c.send(new this.sdk.HeadObjectCommand({ Bucket: this.bucket, Key: safeKey(key) })); return { size: Number(r.ContentLength) } } catch { return null }
  }
  async putObject(key: string, body: Buffer | string, contentType: string) {
    const c = await this.client()
    await c.send(new this.sdk.PutObjectCommand({ Bucket: this.bucket, Key: safeKey(key), Body: body, ContentType: contentType }))
  }
  async uploadFile(key: string, path: string, contentType: string) {
    const c = await this.client()
    await c.send(new this.sdk.PutObjectCommand({ Bucket: this.bucket, Key: safeKey(key), Body: createReadStream(path), ContentLength: statSync(path).size, ContentType: contentType, CacheControl: key.endsWith('.m3u8') ? 'public, max-age=30' : 'public, max-age=31536000, immutable' }))
  }
  async download(key: string, dest: string) {
    const c = await this.client()
    const r = await c.send(new this.sdk.GetObjectCommand({ Bucket: this.bucket, Key: safeKey(key) }))
    await pipeline(r.Body as Readable, createWriteStream(dest))
  }
  async deletePrefix(prefix: string) {
    const c = await this.client()
    let token: string | undefined
    do {
      const l = await c.send(new this.sdk.ListObjectsV2Command({ Bucket: this.bucket, Prefix: safeKey(prefix), ContinuationToken: token }))
      const objs = (l.Contents ?? []).map((o: any) => ({ Key: o.Key }))
      if (objs.length) await c.send(new this.sdk.DeleteObjectsCommand({ Bucket: this.bucket, Delete: { Objects: objs } }))
      token = l.IsTruncated ? l.NextContinuationToken : undefined
    } while (token)
  }
  publicUrl(key: string) { return `${this.publicBase.replace(/\/$/, '')}/${safeKey(key)}` }
}

let cached: Storage | null = null
export function setStorage(s: Storage | null) { cached = s }
export function getStorage(): Storage {
  if (cached) return cached
  const driver = process.env.STORAGE_DRIVER || (process.env.S3_BUCKET ? 's3' : 'local')
  if (driver === 'local') {
    if (process.env.NODE_ENV === 'production') throw new ConfigError('Local storage is not allowed in production. Set the S3_* variables.')
    return (cached = new LocalStorage())
  }
  const need = ['S3_BUCKET', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY', 'MEDIA_PUBLIC_BASE_URL']
  const missing = need.filter((k) => !process.env[k])
  if (missing.length) throw new ConfigError(`Missing ${missing.join(', ')}`)
  return (cached = new S3Storage(process.env.S3_BUCKET!, process.env.MEDIA_PUBLIC_BASE_URL!, {
    endpoint: process.env.S3_ENDPOINT, region: process.env.S3_REGION || 'auto', accessKeyId: process.env.S3_ACCESS_KEY_ID!, secretAccessKey: process.env.S3_SECRET_ACCESS_KEY!,
  }))
}
