import { z } from 'zod'
import type { Sql } from '../db'
import { HttpError } from '../http'
import { outletOf } from '@/engine/lib/archive.mjs'
import { audit, ensureArtist } from './util'
import { newRef, REF_RE } from './refs'

const url = z.string().trim().url().max(500).refine((u) => /^https?:\/\//i.test(u), 'Must start with http:// or https://')
const Kind = z.enum(['single', 'ep', 'album', 'mixtape'])
const Year = z.number().int().min(1970).max(2100)

export const MusicSubmissionInput = z.object({
  artistName: z.string().trim().min(1).max(120),
  title: z.string().trim().min(1).max(200),
  kind: Kind,
  releaseYear: Year.optional(),
  sources: z.array(url).min(1, 'At least one link is required (streaming page, video or press)').max(5),
  email: z.string().trim().email().max(200).optional().or(z.literal('').transform(() => undefined)),
  website: z.string().max(500).optional(), // honeypot
})
export const MAX_MUSIC_PER_HOUR = 5

export async function createMusicSubmission(sql: Sql, raw: unknown, ipHash: string) {
  const i = MusicSubmissionInput.parse(raw)
  if (i.website) return { id: null, ref: null as string | null, status: 'pending' as const }
  const [{ count }] = await sql`select count(*)::int as count from editorial.music_submissions where ip_hash = ${ipHash} and created_at > now() - interval '1 hour'`
  if (count >= MAX_MUSIC_PER_HOUR) throw new HttpError(429, 'Too many submissions. Please try again later.')
  const sources = [...new Set(i.sources)]
  const [dup] = await sql`select id from editorial.music_submissions where lower(artist_name) = lower(${i.artistName}) and lower(title) = lower(${i.title}) and status in ('pending', 'in_research') limit 1`
  if (dup) return { id: dup.id as string, ref: null as string | null, status: 'pending' as const, duplicate: true }
  const ref = newRef()
  const [row] = await sql`insert into editorial.music_submissions (ref, artist_name, title, kind, release_year, source_urls, contact_email, ip_hash)
    values (${ref}, ${i.artistName}, ${i.title}, ${i.kind}, ${i.releaseYear ?? null}, ${sources}, ${i.email ?? null}, ${ipHash}) returning id, status`
  return { id: row.id as string, ref: ref as string | null, status: row.status as 'pending' }
}

export const MusicReviewInput = z.object({
  status: z.enum(['pending', 'in_research', 'rejected', 'duplicate']),
  note: z.string().trim().max(1000).optional(),
  publicNote: z.string().trim().max(500).optional(),
})
export const listMusicSubmissions = (sql: Sql, status?: string) =>
  sql`select id, ref, artist_name, title, kind, release_year, source_urls, contact_email, status, reviewer_note, public_note, created_at, reviewed_at
      from editorial.music_submissions ${status ? sql`where status = ${status}` : sql``} order by created_at desc limit 200`

export async function reviewMusicSubmission(sql: Sql, id: string, raw: unknown) {
  const i = MusicReviewInput.parse(raw)
  const rows = await sql`update editorial.music_submissions set status = ${i.status}, reviewer_note = ${i.note ?? null}, public_note = ${i.publicNote ?? null}, reviewed_at = now()
    where id = ${id} and status <> 'accepted' returning id, status`
  if (!rows.length) throw new HttpError(404, 'Submission not found, or already accepted')
  await audit(sql, 'music_submission.review', { id, status: i.status })
  return rows[0]
}

const outletsOf = (urls: string[]) => [...new Set(urls.map((u) => outletOf(u)).filter((o): o is string => !!o))]

export const AcceptInput = z.object({ artistId: z.string().min(1) })
/** Turns a research-queue item into a draft release. It stays a draft until two different outlets are confirmed. */
export async function acceptMusicSubmission(sql: Sql, id: string, raw: unknown) {
  const { artistId } = AcceptInput.parse(raw)
  await ensureArtist(sql, artistId)
  return sql.begin(async (tx: any) => {
    const [s] = await tx`select * from editorial.music_submissions where id = ${id} for update`
    if (!s) throw new HttpError(404, 'Submission not found')
    if (s.status === 'accepted') throw new HttpError(409, 'Already accepted')
    const urls = s.source_urls as string[]
    const [rel] = await tx`insert into data.releases (artist_id, title, kind, release_year, source_urls, outlets, from_submission)
      values (${artistId}, ${s.title}, ${s.kind}, ${s.release_year}, ${urls}, ${outletsOf(urls)}, ${id}) returning id`
    await tx`update editorial.music_submissions set status = 'accepted', reviewed_at = now(),
      public_note = coalesce(public_note, 'Accepted as a draft. It stays marked Needs verification until two independent outlets confirm it.') where id = ${id}`
    await audit(tx, 'music_submission.accept', { id, releaseId: rel.id })
    return { releaseId: rel.id as string }
  })
}

export const ReleaseInput = z.object({
  artistId: z.string().min(1),
  title: z.string().trim().min(1).max(200),
  kind: Kind,
  releaseYear: Year.optional(),
  sourceUrls: z.array(url).min(1).max(20),
})
const ReleasePatch = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  kind: Kind.optional(),
  releaseYear: Year.optional(),
  sourceUrls: z.array(url).min(1).max(20).optional(),
})

export async function createRelease(sql: Sql, raw: unknown) {
  const i = ReleaseInput.parse(raw)
  await ensureArtist(sql, i.artistId)
  const urls = [...new Set(i.sourceUrls)]
  const [r] = await sql`insert into data.releases (artist_id, title, kind, release_year, source_urls, outlets)
    values (${i.artistId}, ${i.title}, ${i.kind}, ${i.releaseYear ?? null}, ${urls}, ${outletsOf(urls)}) returning id, status`
  await audit(sql, 'release.create', { id: r.id })
  return r
}

export async function patchRelease(sql: Sql, id: string, raw: unknown) {
  const p = ReleasePatch.parse(raw)
  return sql.begin(async (tx: any) => {
    const [r] = await tx`select * from data.releases where id = ${id} for update`
    if (!r) throw new HttpError(404, 'Release not found')
    if (r.status === 'verified') throw new HttpError(409, 'A verified release is not edited in place. File a correction instead.')
    const urls = p.sourceUrls ? [...new Set(p.sourceUrls)] : (r.source_urls as string[])
    const [u] = await tx`update data.releases set title = ${p.title ?? r.title}, kind = ${p.kind ?? r.kind}, release_year = ${p.releaseYear ?? r.release_year},
      source_urls = ${urls}, outlets = ${outletsOf(urls)}, updated_at = now() where id = ${id} returning id, status`
    return u
  })
}

export async function verifyRelease(sql: Sql, id: string) {
  return sql.begin(async (tx: any) => {
    const [r] = await tx`select * from data.releases where id = ${id} for update`
    if (!r) throw new HttpError(404, 'Release not found')
    if (r.status === 'verified') throw new HttpError(409, 'Already verified')
    const outlets = outletsOf(r.source_urls as string[])
    if (outlets.length < 2) throw new HttpError(422, `Verified needs 2 different outlets, found ${outlets.length}${outlets.length ? ' (' + outlets.join(', ') + ')' : ''}`)
    await tx`update data.releases set status = 'verified', outlets = ${outlets}, verified_at = now(), updated_at = now() where id = ${id}`
    await audit(tx, 'release.verify', { id, outlets })
    return { id, status: 'verified', outlets }
  })
}

export const listReleasesAdmin = (sql: Sql) =>
  sql`select r.id, r.title, r.kind, r.release_year, r.status, r.artist_id, a.name as artist_name, cardinality(r.outlets) as outlet_count, r.updated_at
      from data.releases r join data.artists a on a.id = r.artist_id order by r.updated_at desc limit 300`

export interface ReleaseQuery { q?: string; artistId?: string; kind?: string; year?: number; status?: string; limit?: number; offset?: number }
export async function listReleases(sql: Sql, p: ReleaseQuery = {}) {
  const q = p.q?.trim().toLowerCase()
  const limit = Math.min(Math.max(p.limit ?? 30, 1), 100), offset = Math.max(p.offset ?? 0, 0)
  const where = sql`true
    ${q ? sql`and (lower(r.title) like ${'%' + q.replace(/[%_\\]/g, '') + '%'} or lower(a.name) like ${'%' + q.replace(/[%_\\]/g, '') + '%'})` : sql``}
    ${p.artistId ? sql`and r.artist_id = ${p.artistId}` : sql``}
    ${p.kind ? sql`and r.kind = ${p.kind}` : sql``}
    ${p.year ? sql`and r.release_year = ${p.year}` : sql``}
    ${p.status ? sql`and r.status = ${p.status}` : sql``}`
  const rows = await sql`select r.id, r.title, r.kind, r.release_year, r.status, r.artist_id, a.name as artist_name, a.country, a.city, r.source_urls, r.outlets
    from data.releases r join data.artists a on a.id = r.artist_id where ${where} order by r.release_year desc nulls last, r.title limit ${limit} offset ${offset}`
  const [{ total }] = await sql`select count(*)::int as total from data.releases r join data.artists a on a.id = r.artist_id where ${where}`
  return { total: total as number, releases: rows.map((r: any) => ({ id: r.id, title: r.title, kind: r.kind, year: r.release_year, status: r.status, needsVerification: r.status !== 'verified', artistId: r.artist_id, artistName: r.artist_name, country: r.country, city: r.city, sources: r.source_urls, outlets: r.outlets })) }
}

export async function getRelease(sql: Sql, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(404, 'Release not found')
  const [r] = await sql`select r.id, r.title, r.kind, r.release_year, r.status, r.artist_id, a.name as artist_name, a.country, a.city, r.source_urls, r.outlets
    from data.releases r join data.artists a on a.id = r.artist_id where r.id = ${id}`
  if (!r) throw new HttpError(404, 'Release not found')
  return { id: r.id, title: r.title, kind: r.kind, year: r.release_year, status: r.status, needsVerification: r.status !== 'verified', artistId: r.artist_id, artistName: r.artist_name, country: r.country, city: r.city, sources: r.source_urls, outlets: r.outlets }
}

/** What a submitter sees for their reference. Internal notes and emails never leave the database. */
export async function trackByRef(sql: Sql, raw: string) {
  const ref = raw.trim().toUpperCase()
  if (!REF_RE.test(ref)) throw new HttpError(404, 'No submission found with that reference')
  const [a] = await sql`select ref, 'artist' as type, artist_name as subject, status, public_note, created_at, reviewed_at from editorial.submissions where ref = ${ref}`
  const [m] = a ? [] : await sql`select ref, 'music' as type, title || ' by ' || artist_name as subject, status, public_note, created_at, reviewed_at from editorial.music_submissions where ref = ${ref}`
  const r: any = a ?? m
  if (!r) throw new HttpError(404, 'No submission found with that reference')
  const label: Record<string, string> = { pending: 'Received', in_research: 'In research', accepted: 'Accepted into the archive as a draft', rejected: 'Not accepted', duplicate: 'Already in the archive or queue' }
  return { ref: r.ref, type: r.type, subject: r.subject, status: r.status, statusLabel: label[r.status] ?? r.status, note: r.public_note, submittedAt: r.created_at, updatedAt: r.reviewed_at }
}
