import { createHash, randomBytes } from 'node:crypto'
import { z } from 'zod'
import type { Sql } from '../db'
import { HttpError } from '../http'
import { audit } from './util'

const sha = (s: string) => createHash('sha256').update(s).digest('hex')

export const ClientInput = z.object({
  name: z.string().trim().min(2).max(120),
  contactEmail: z.string().trim().email().max(200),
  licenceRef: z.string().trim().min(3).max(300), // reference to the signed licence; no licence, no key
  tier: z.enum(['research', 'commercial']).default('research'),
  dailyLimit: z.number().int().min(1).max(1_000_000).default(1000),
  expiresOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
})

/** The key is shown once and only its hash is stored. */
export async function createClient(sql: Sql, raw: unknown) {
  const i = ClientInput.parse(raw)
  const key = 'taw_' + randomBytes(24).toString('base64url')
  const [r] = await sql`insert into data.api_clients (name, contact_email, licence_ref, tier, daily_limit, key_prefix, key_hash, expires_on)
    values (${i.name}, ${i.contactEmail}, ${i.licenceRef}, ${i.tier}, ${i.dailyLimit}, ${key.slice(0, 8)}, ${sha(key)}, ${i.expiresOn ?? null}) returning id`
  await audit(sql, 'apiclient.create', { id: Number(r.id), name: i.name, tier: i.tier })
  return { id: Number(r.id), key, note: 'Store this key now. It cannot be shown again.' }
}

export const listClients = (sql: Sql) =>
  sql`select c.id, c.name, c.contact_email, c.licence_ref, c.tier, c.daily_limit, c.key_prefix, c.active, c.expires_on,
        (select count(*)::int from data.api_usage u where u.client_id = c.id and u.created_at >= date_trunc('day', now())) as calls_today
      from data.api_clients c order by c.id desc`

export async function deactivateClient(sql: Sql, id: number) {
  const rows = await sql`update data.api_clients set active = false where id = ${id} and active returning id`
  if (!rows.length) throw new HttpError(404, 'No active client with that id')
  await audit(sql, 'apiclient.deactivate', { id })
  return { id, active: false }
}

/** Checks the key, expiry and daily limit. Returns the client. */
export async function authenticateClient(sql: Sql, req: Request) {
  const h = req.headers.get('authorization') || ''
  const key = h.startsWith('Bearer ') ? h.slice(7) : ''
  if (!key.startsWith('taw_')) throw new HttpError(401, 'API key required. Send: Authorization: Bearer <key>')
  const [c] = await sql`select id, name, tier, daily_limit, active, expires_on from data.api_clients where key_hash = ${sha(key)}`
  if (!c || !c.active) throw new HttpError(401, 'Invalid or inactive API key')
  if (c.expires_on && new Date(c.expires_on) < new Date(new Date().toISOString().slice(0, 10))) throw new HttpError(401, 'API key expired')
  const [{ n }] = await sql`select count(*)::int n from data.api_usage where client_id = ${c.id} and created_at >= date_trunc('day', now())`
  if (n >= c.daily_limit) throw new HttpError(429, 'Daily request limit reached')
  return { id: Number(c.id), name: c.name as string, tier: c.tier as string }
}

export const logUsage = (sql: Sql, clientId: number, path: string, status: number) =>
  sql`insert into data.api_usage (client_id, path, status) values (${clientId}, ${path}, ${status})`
