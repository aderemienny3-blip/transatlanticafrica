import { z } from 'zod'
import type { Sql } from '../db'
import { HttpError } from '../http'
import { archiveArtists } from './artists'
import { audit } from './util'
import { slug as makeSlug } from '@/engine/lib/archive.mjs'

const url = z.string().trim().url().max(500).refine((u) => /^https?:\/\//i.test(u), 'Must be http(s)')
export const ArticleInput = z.object({
  title: z.string().trim().min(3).max(200),
  slug: z.string().trim().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(120).optional(),
  dek: z.string().trim().max(400).optional(),
  bodyMd: z.string().max(100_000).default(''),
  author: z.string().trim().min(2).max(120),
  kind: z.enum(['feature', 'news', 'interview', 'essay', 'chart-note']).default('feature'),
  sourceUrls: z.array(url).max(40).default([]),
  artistIds: z.array(z.string()).max(30).default([]),
  substackUrl: url.optional(),
})
// Updates must not apply create-time defaults, or a partial edit would wipe fields the caller did not send.
const Patch = z.object({
  title: z.string().trim().min(3).max(200).optional(),
  slug: z.string().trim().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(120).optional(),
  dek: z.string().trim().max(400).optional(),
  bodyMd: z.string().max(100_000).optional(),
  kind: z.enum(['feature', 'news', 'interview', 'essay', 'chart-note']).optional(),
  sourceUrls: z.array(url).max(40).optional(),
  artistIds: z.array(z.string()).max(30).optional(),
  substackUrl: url.optional(),
})

function checkArtists(ids: string[]) {
  const known = new Set(archiveArtists().map((a) => a.id))
  const bad = ids.filter((i) => !known.has(i))
  if (bad.length) throw new HttpError(422, `Unknown artist id(s): ${bad.join(', ')}`)
}

export async function createArticle(sql: Sql, raw: unknown) {
  const i = ArticleInput.parse(raw)
  checkArtists(i.artistIds)
  const slug = i.slug ?? makeSlug(i.title)
  const [r] = await sql`insert into editorial.articles (slug, title, dek, body_md, author, kind, source_urls, artist_ids, substack_url)
    values (${slug}, ${i.title}, ${i.dek ?? null}, ${i.bodyMd}, ${i.author}, ${i.kind}, ${i.sourceUrls}, ${i.artistIds}, ${i.substackUrl ?? null}) returning id, slug, status`
  return r
}

async function getForUpdate(tx: any, id: string) {
  const [a] = await tx`select * from editorial.articles where id = ${id} for update`
  if (!a) throw new HttpError(404, 'Article not found')
  return a
}

export async function updateArticle(sql: Sql, id: string, raw: unknown) {
  const p = Patch.parse(raw)
  if (p.artistIds) checkArtists(p.artistIds)
  return sql.begin(async (tx: any) => {
    const a = await getForUpdate(tx, id)
    if (a.status === 'published' || a.status === 'retracted') throw new HttpError(409, 'Published articles are not edited in place. Add a correction instead.')
    const [r] = await tx`update editorial.articles set
        title = ${p.title ?? a.title}, slug = ${p.slug ?? a.slug}, dek = ${p.dek ?? a.dek}, body_md = ${p.bodyMd ?? a.body_md},
        kind = ${p.kind ?? a.kind}, source_urls = ${p.sourceUrls ?? a.source_urls}, artist_ids = ${p.artistIds ?? a.artist_ids},
        substack_url = ${p.substackUrl ?? a.substack_url}, status = 'draft', updated_at = now()
      where id = ${id} returning id, slug, status`
    return r
  })
}

export async function submitForReview(sql: Sql, id: string) {
  return sql.begin(async (tx: any) => {
    const a = await getForUpdate(tx, id)
    if (a.status !== 'draft') throw new HttpError(409, `Only drafts can be sent for review (this one is ${a.status})`)
    if (a.body_md.trim().length < 50) throw new HttpError(422, 'The article body is too short to review')
    if (!a.source_urls.length) throw new HttpError(422, 'Add at least one source before sending for review')
    const [r] = await tx`update editorial.articles set status = 'in_review', updated_at = now() where id = ${id} returning id, status`
    return r
  })
}

export const PublishInput = z.object({ reviewer: z.string().trim().min(2).max(120) })
/** A second person must approve. The database enforces sources and reviewer != author as well. */
export async function publishArticle(sql: Sql, id: string, raw: unknown) {
  const { reviewer } = PublishInput.parse(raw)
  return sql.begin(async (tx: any) => {
    const a = await getForUpdate(tx, id)
    if (a.status !== 'in_review') throw new HttpError(409, `Only articles in review can be published (this one is ${a.status})`)
    if (a.author.toLowerCase() === reviewer.toLowerCase()) throw new HttpError(422, 'The reviewer must be a different person from the author')
    const [r] = await tx`update editorial.articles set status = 'published', reviewed_by = ${reviewer}, published_at = now(), updated_at = now() where id = ${id} returning id, slug, status, published_at`
    await audit(tx, 'article.publish', { id, slug: a.slug, reviewer })
    return r
  })
}

export const RetractInput = z.object({ reason: z.string().trim().min(5).max(2000) })
export async function retractArticle(sql: Sql, id: string, raw: unknown) {
  const { reason } = RetractInput.parse(raw)
  return sql.begin(async (tx: any) => {
    const a = await getForUpdate(tx, id)
    if (a.status !== 'published') throw new HttpError(409, 'Only published articles can be retracted')
    await tx`update editorial.articles set status = 'retracted', updated_at = now() where id = ${id}`
    await tx`insert into editorial.corrections (target_type, target_ref, what_was_wrong, correction) values ('article', ${a.slug}, ${reason}, 'This article was retracted.')`
    await audit(tx, 'article.retract', { id, slug: a.slug })
    return { id, status: 'retracted' }
  })
}

export const listArticlesAdmin = (sql: Sql, status?: string) =>
  sql`select id, slug, title, author, kind, status, reviewed_by, published_at, updated_at from editorial.articles ${status ? sql`where status = ${status}` : sql``} order by updated_at desc limit 200`

export const listPublished = (sql: Sql, limit = 30) =>
  sql`select slug, title, dek, author, kind, published_at, substack_url from editorial.articles where status = 'published' order by published_at desc limit ${Math.min(limit, 100)}`

export async function getPublished(sql: Sql, slug: string) {
  const [a] = await sql`select slug, title, dek, body_md, author, reviewed_by, kind, source_urls, artist_ids, published_at, substack_url from editorial.articles where slug = ${slug} and status = 'published'`
  if (!a) throw new HttpError(404, 'Article not found')
  const corrections = await sql`select what_was_wrong, correction, created_at from editorial.corrections where target_type = 'article' and target_ref = ${slug} order by id`
  return { ...(a as Record<string, any>), corrections } as Record<string, any>
}
