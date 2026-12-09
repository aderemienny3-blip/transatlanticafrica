import { z } from 'zod'
import type { Sql } from '../db'
import { HttpError } from '../http'
import { ensureArtist, audit } from './util'

export const ClaimInput = z.object({
  artistId: z.string().min(1),
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(200),
  role: z.enum(['artist', 'manager', 'label', 'publicist']),
  evidenceUrl: z.string().trim().url().max(500).refine((u) => /^https?:\/\//i.test(u)),
  website: z.string().max(500).optional(),
})

export async function createClaim(sql: Sql, raw: unknown, ipHash: string) {
  const i = ClaimInput.parse(raw)
  if (i.website) return { id: null }
  const [{ n }] = await sql`select count(*)::int n from data.artist_claims where ip_hash = ${ipHash} and created_at > now() - interval '1 hour'`
  if (n >= 3) throw new HttpError(429, 'Too many requests. Please try again later.')
  await ensureArtist(sql, i.artistId)
  const [r] = await sql`insert into data.artist_claims (artist_id, claimant_name, email, role, evidence_url, ip_hash)
    values (${i.artistId}, ${i.name}, ${i.email}, ${i.role}, ${i.evidenceUrl}, ${ipHash}) returning id`
  return { id: r.id as string }
}

export const listClaims = (sql: Sql, status?: string) =>
  sql`select id, artist_id, claimant_name, email, role, evidence_url, status, reviewer_note, created_at from data.artist_claims ${status ? sql`where status = ${status}` : sql``} order by created_at desc limit 200`

export const ReviewInput = z.object({ status: z.enum(['approved', 'rejected']), note: z.string().trim().max(1000).optional() })
export async function reviewClaim(sql: Sql, id: string, raw: unknown) {
  const i = ReviewInput.parse(raw)
  const rows = await sql`update data.artist_claims set status = ${i.status}, reviewer_note = ${i.note ?? null}, reviewed_at = now() where id = ${id} and status = 'pending' returning id, artist_id, status`
  if (!rows.length) throw new HttpError(404, 'No pending claim with that id')
  await audit(sql, 'claim.review', { id, status: i.status })
  return rows[0]
}
