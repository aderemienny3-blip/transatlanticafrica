import { z } from 'zod'
import type { Sql } from '../db'
import { HttpError } from '../http'
import { slug, outletOf } from '@/engine/lib/archive.mjs'
import { newRef } from './refs'

const url = z.string().trim().url().max(500).refine((u) => /^https?:\/\//i.test(u), 'Must start with http:// or https://')

export const SubmissionInput = z.object({
  artistName: z.string().trim().min(1).max(120),
  city: z.string().trim().min(1).max(80),
  country: z.string().trim().min(1).max(80),
  why: z.string().trim().min(10, 'Tell us in at least a sentence why they matter').max(2000),
  sources: z.array(url).min(1, 'At least one source link is required').max(5),
  email: z.string().trim().email().max(200).optional().or(z.literal('').transform(() => undefined)),
  website: z.string().max(500).optional(), // honeypot: real people leave this empty
})
export type SubmissionInput = z.infer<typeof SubmissionInput>

export const MAX_PER_HOUR = 5

export async function createSubmission(sql: Sql, raw: unknown, ipHash: string) {
  const input = SubmissionInput.parse(raw)
  // Honeypot filled: pretend success so bots learn nothing.
  if (input.website) return { id: null, ref: null as string | null, status: 'pending' as const }

  const [{ count }] = await sql`select count(*)::int as count from editorial.submissions where ip_hash = ${ipHash} and created_at > now() - interval '1 hour'`
  if (count >= MAX_PER_HOUR) throw new HttpError(429, 'Too many submissions. Please try again later.')

  const sources = [...new Set(input.sources)]
  const [dup] = await sql`select id from editorial.submissions where lower(artist_name) = lower(${input.artistName}) and lower(city) = lower(${input.city}) and status in ('pending','in_research') limit 1`
  if (dup) return { id: dup.id as string, ref: null as string | null, status: 'pending' as const, duplicate: true }

  const ref = newRef()
  const [row] = await sql`insert into editorial.submissions (artist_name, city, country, why, source_urls, contact_email, ip_hash, ref)
    values (${input.artistName}, ${input.city}, ${input.country}, ${input.why}, ${sources}, ${input.email ?? null}, ${ipHash}, ${ref})
    returning id, status`
  return { id: row.id as string, ref: ref as string | null, status: row.status as 'pending' }
}

export const ReviewInput = z.object({
  status: z.enum(['pending', 'in_research', 'rejected', 'duplicate']),
  note: z.string().trim().max(1000).optional(),
  publicNote: z.string().trim().max(500).optional(), // shown to the submitter on the tracking page
})

export async function listSubmissions(sql: Sql, status?: string) {
  return sql`select id, ref, artist_name, city, country, why, source_urls, contact_email, status, reviewer_note, public_note, created_at, reviewed_at
             from editorial.submissions ${status ? sql`where status = ${status}` : sql``} order by created_at desc limit 200`
}

export async function reviewSubmission(sql: Sql, id: string, raw: unknown) {
  const input = ReviewInput.parse(raw)
  const rows = await sql`update editorial.submissions set status = ${input.status}, reviewer_note = ${input.note ?? null}, public_note = ${input.publicNote ?? null}, reviewed_at = now()
                         where id = ${id} returning id, status`
  if (!rows.length) throw new HttpError(404, 'Submission not found')
  await sql`insert into data.admin_log (action, detail) values ('submission.review', ${sql.json({ id, status: input.status })})`
  return rows[0]
}

/** A blank draft entry for data/artists.json. It is never "verified": a human still has to confirm two independent outlets. */
export async function draftFromSubmission(sql: Sql, id: string) {
  const [s] = await sql`select * from editorial.submissions where id = ${id}`
  if (!s) throw new HttpError(404, 'Submission not found')
  return {
    id: slug(s.artist_name),
    name: s.artist_name,
    country: s.country,
    city: s.city,
    sceneCity: s.city,
    status: 'draft',
    bio: '',
    sources: (s.source_urls as string[]).map((u) => ({ title: outletOf(u) ?? u, url: u })),
    _note: 'Generated from a public submission. Unverified: confirm with two independent outlets before changing status to "verified".',
  }
}
