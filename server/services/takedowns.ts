import { z } from 'zod'
import type { Sql } from '../db'
import { HttpError } from '../http'
import { audit } from './util'

export const TakedownInput = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(200),
  target: z.string().trim().min(3).max(500),
  reason: z.string().trim().min(10).max(3000),
  website: z.string().max(500).optional(),
})

export async function createTakedown(sql: Sql, raw: unknown, ipHash: string) {
  const i = TakedownInput.parse(raw)
  if (i.website) return { id: null }
  const [{ n }] = await sql`select count(*)::int n from editorial.takedown_requests where ip_hash = ${ipHash} and created_at > now() - interval '1 hour'`
  if (n >= 3) throw new HttpError(429, 'Too many requests. Please try again later.')
  const [r] = await sql`insert into editorial.takedown_requests (requester_name, email, target, reason, ip_hash) values (${i.name}, ${i.email}, ${i.target}, ${i.reason}, ${ipHash}) returning id`
  return { id: r.id as string }
}

export const listTakedowns = (sql: Sql, status?: string) =>
  sql`select id, requester_name, email, target, reason, status, resolution_note, created_at, resolved_at from editorial.takedown_requests ${status ? sql`where status = ${status}` : sql``} order by created_at desc limit 200`

export const ResolveInput = z.object({ status: z.enum(['accepted', 'declined', 'resolved']), note: z.string().trim().min(3).max(2000) })
export async function resolveTakedown(sql: Sql, id: string, raw: unknown) {
  const i = ResolveInput.parse(raw)
  const rows = await sql`update editorial.takedown_requests set status = ${i.status}, resolution_note = ${i.note}, resolved_at = now() where id = ${id} returning id, status`
  if (!rows.length) throw new HttpError(404, 'Request not found')
  await audit(sql, 'takedown.resolve', { id, status: i.status })
  return rows[0]
}
