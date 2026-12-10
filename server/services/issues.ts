import { z } from 'zod'
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { mkdtemp, readFile, rm, open } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Sql } from '../db'
import { HttpError } from '../http'
import { getStorage } from '../storage'
import { audit } from './util'
import { slug as makeSlug } from '@/engine/lib/archive.mjs'

export const maxPdfBytes = () => Number(process.env.ISSUE_MAX_PDF_BYTES) || 250 * 1024 ** 2
const MAX_COVER = 10 * 1024 ** 2

export const IssueInput = z.object({
  title: z.string().trim().min(3).max(200),
  slug: z.string().trim().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(120).optional(),
  issueNumber: z.number().int().positive().optional(),
  dek: z.string().trim().max(600).optional(),
  issueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
})
const Patch = z.object({
  title: z.string().trim().min(3).max(200).optional(),
  issueNumber: z.number().int().positive().optional(),
  dek: z.string().trim().max(600).optional(),
  issueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
})
const UploadInput = z.object({ kind: z.enum(['pdf', 'cover']), size: z.number().int().positive() })
const CompleteInput = z.object({ kind: z.enum(['pdf', 'cover']) })
const ContentsInput = z.object({ articleIds: z.array(z.string().uuid()).max(100) })
const PublishInput = z.object({
  attestedBy: z.string().trim().min(2).max(120),
  note: z.string().trim().max(2000).optional(),
})
const RetractInput = z.object({ reason: z.string().trim().min(10).max(2000) })

const keyFor = (id: string, kind: 'pdf' | 'cover') => (kind === 'pdf' ? `issues/${id}/issue.pdf` : `issues/${id}/cover.jpg`)

async function getForUpdate(tx: any, id: string) {
  const [r] = await tx`select * from editorial.issues where id = ${id} for update`
  if (!r) throw new HttpError(404, 'Issue not found')
  return r as Record<string, any>
}
const mustBeDraft = (r: Record<string, any>) => { if (r.status !== 'draft') throw new HttpError(409, 'A published issue is permanent. Retract it and publish a new issue.') }

export async function createIssue(sql: Sql, raw: unknown) {
  const i = IssueInput.parse(raw)
  const slug = i.slug ?? makeSlug(i.title)
  const [r] = await sql`insert into editorial.issues (slug, title, issue_number, dek, issue_date)
    values (${slug}, ${i.title}, ${i.issueNumber ?? null}, ${i.dek ?? null}, ${i.issueDate ?? null}) returning id, slug, status`
  await audit(sql, 'issue.create', { id: r.id, slug })
  return r
}

export async function patchIssue(sql: Sql, id: string, raw: unknown) {
  const p = Patch.parse(raw)
  return sql.begin(async (tx: any) => {
    mustBeDraft(await getForUpdate(tx, id))
    const [r] = await tx`update editorial.issues set
      title = coalesce(${p.title ?? null}, title), issue_number = coalesce(${p.issueNumber ?? null}, issue_number),
      dek = coalesce(${p.dek ?? null}, dek), issue_date = coalesce(${p.issueDate ?? null}::date, issue_date), updated_at = now()
      where id = ${id} returning id, slug, status`
    return r
  })
}

/** Step 1 of an upload: the browser sends the file straight to storage. */
export async function requestUpload(sql: Sql, id: string, raw: unknown) {
  const i = UploadInput.parse(raw)
  const [r] = await sql`select status from editorial.issues where id = ${id}`
  if (!r) throw new HttpError(404, 'Issue not found')
  mustBeDraft(r)
  const limit = i.kind === 'pdf' ? maxPdfBytes() : MAX_COVER
  if (i.size > limit) throw new HttpError(413, `File is larger than the ${Math.round(limit / 1024 ** 2)} MB limit`)
  const key = keyFor(id, i.kind)
  const upload = await getStorage().presignPut(key, i.kind === 'pdf' ? 'application/pdf' : 'image/jpeg', i.size)
  return { key, upload }
}

async function sha256File(path: string) {
  const h = createHash('sha256')
  for await (const chunk of createReadStream(path)) h.update(chunk as Buffer)
  return h.digest('hex')
}
async function firstBytes(path: string, n: number) {
  const fh = await open(path, 'r')
  try { const b = Buffer.alloc(n); const { bytesRead } = await fh.read(b, 0, n, 0); return b.subarray(0, bytesRead) } finally { await fh.close() }
}

/** Step 2: the server checks what actually arrived (type, size) and records its SHA-256 fingerprint. */
export async function completeUpload(sql: Sql, id: string, raw: unknown) {
  const { kind } = CompleteInput.parse(raw)
  const [r] = await sql`select status from editorial.issues where id = ${id}`
  if (!r) throw new HttpError(404, 'Issue not found')
  mustBeDraft(r)
  const key = keyFor(id, kind)
  const storage = getStorage()
  const head = await storage.head(key)
  if (!head) throw new HttpError(409, 'No file has been uploaded yet')
  const limit = kind === 'pdf' ? maxPdfBytes() : MAX_COVER
  if (head.size > limit) throw new HttpError(413, 'Uploaded file is too large')
  const dir = await mkdtemp(join(tmpdir(), 'issue-'))
  try {
    const dest = join(dir, 'f')
    await storage.download(key, dest)
    const magic = await firstBytes(dest, 5)
    if (kind === 'pdf') {
      if (magic.toString('latin1') !== '%PDF-') throw new HttpError(422, 'That file is not a PDF')
      const sha = await sha256File(dest)
      await sql`update editorial.issues set pdf_key = ${key}, pdf_bytes = ${head.size}, pdf_sha256 = ${sha}, updated_at = now() where id = ${id}`
      return { kind, bytes: head.size, sha256: sha }
    }
    if (!(magic[0] === 0xff && magic[1] === 0xd8 && magic[2] === 0xff)) throw new HttpError(422, 'The cover must be a JPEG image')
    await sql`update editorial.issues set cover_key = ${key}, updated_at = now() where id = ${id}`
    return { kind, bytes: head.size }
  } finally { await rm(dir, { recursive: true, force: true }) }
}

/** Replaces the issue's contents with these published articles, in this order. */
export async function setContents(sql: Sql, id: string, raw: unknown) {
  const { articleIds } = ContentsInput.parse(raw)
  if (new Set(articleIds).size !== articleIds.length) throw new HttpError(422, 'An article is listed twice')
  return sql.begin(async (tx: any) => {
    mustBeDraft(await getForUpdate(tx, id))
    if (articleIds.length) {
      const ok = await tx`select id from editorial.articles where id in ${tx(articleIds)} and status = 'published'`
      if (ok.length !== articleIds.length) throw new HttpError(422, 'Only published articles can be added to an issue')
    }
    await tx`delete from editorial.issue_articles where issue_id = ${id}`
    for (const [pos, aid] of articleIds.entries()) await tx`insert into editorial.issue_articles (issue_id, article_id, position) values (${id}, ${aid}, ${pos})`
    return { id, articles: articleIds.length }
  })
}

/** Publishing records who confirmed that every photo and artwork in the PDF is cleared. */
export async function publishIssue(sql: Sql, id: string, raw: unknown) {
  const i = PublishInput.parse(raw)
  return sql.begin(async (tx: any) => {
    const r = await getForUpdate(tx, id)
    mustBeDraft(r)
    if (!r.pdf_key || !r.pdf_sha256) throw new HttpError(422, 'Upload the PDF before publishing')
    if (!r.issue_date) throw new HttpError(422, 'Set the issue date before publishing')
    await tx`update editorial.issues set status = 'published', published_at = now(), rights_attested_by = ${i.attestedBy}, rights_attested_at = now(), rights_note = ${i.note ?? null}, updated_at = now() where id = ${id}`
    await audit(tx, 'issue.publish', { id, slug: r.slug, sha256: r.pdf_sha256, attestedBy: i.attestedBy })
    return { id, status: 'published', sha256: r.pdf_sha256 }
  })
}

export async function retractIssue(sql: Sql, id: string, raw: unknown) {
  const { reason } = RetractInput.parse(raw)
  return sql.begin(async (tx: any) => {
    const r = await getForUpdate(tx, id)
    if (r.status !== 'published') throw new HttpError(409, 'Only published issues can be retracted')
    await tx`update editorial.issues set status = 'retracted', retracted_at = now(), retract_reason = ${reason}, updated_at = now() where id = ${id}`
    await tx`insert into editorial.corrections (target_type, target_ref, what_was_wrong, correction) values ('other', ${'issue:' + r.slug}, ${reason}, 'This issue was withdrawn.')`
    await audit(tx, 'issue.retract', { id, slug: r.slug })
    return { id, status: 'retracted' }
  })
}

export const listIssuesAdmin = (sql: Sql) =>
  sql`select id, slug, issue_number, title, status, issue_date, pdf_bytes, pdf_sha256, rights_attested_by, published_at, updated_at from editorial.issues order by coalesce(issue_number, 0) desc, created_at desc limit 200`

export async function listPublishedIssues(sql: Sql) {
  const rows = await sql`select slug, issue_number, title, dek, issue_date, cover_key, pdf_bytes, published_at from editorial.issues where status = 'published' order by issue_date desc, published_at desc limit 100`
  const s = getStorage()
  return rows.map((r: any) => ({ slug: r.slug, issueNumber: r.issue_number, title: r.title, dek: r.dek, issueDate: r.issue_date, publishedAt: r.published_at, pdfBytes: r.pdf_bytes != null ? Number(r.pdf_bytes) : null, coverUrl: r.cover_key ? s.publicUrl(r.cover_key) : null }))
}

export async function getPublishedIssue(sql: Sql, slug: string) {
  const [r] = await sql`select * from editorial.issues where slug = ${slug} and status = 'published'`
  if (!r) throw new HttpError(404, 'Issue not found')
  const s = getStorage()
  const articles = await sql`select a.slug, a.title, a.dek, a.author, a.kind, a.published_at from editorial.issue_articles ia
    join editorial.articles a on a.id = ia.article_id and a.status = 'published' where ia.issue_id = ${r.id} order by ia.position`
  const corrections = await sql`select what_was_wrong, correction, created_at from editorial.corrections where target_type = 'other' and target_ref = ${'issue:' + slug} order by id`
  return {
    slug: r.slug, issueNumber: r.issue_number, title: r.title, dek: r.dek, issueDate: r.issue_date, publishedAt: r.published_at,
    pdfUrl: s.publicUrl(r.pdf_key), pdfBytes: Number(r.pdf_bytes), pdfSha256: r.pdf_sha256,
    coverUrl: r.cover_key ? s.publicUrl(r.cover_key) : null,
    rights: { attestedBy: r.rights_attested_by, attestedAt: r.rights_attested_at },
    articles, corrections,
  }
}
