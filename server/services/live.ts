import { createHash, randomBytes } from 'node:crypto'
import { z } from 'zod'
import type { Sql } from '../db'
import { HttpError } from '../http'
import type { User } from '../session'
import { getStorage } from '../storage'
import { requireOwner } from './channels'

const sha = (s: string) => createHash('sha256').update(s).digest('hex')
export const liveHlsBase = () => (process.env.LIVE_HLS_BASE_URL || '').replace(/\/$/, '')
export const hlsFor = (path: string) => `${liveHlsBase()}/live/${path}/index.m3u8`
export const rtmpIngest = () => process.env.LIVE_RTMP_URL || 'rtmp://localhost:1935'

export const LiveInput = z.object({ artistId: z.string().min(1), title: z.string().trim().min(2).max(200), description: z.string().trim().max(2000).optional(), startsAt: z.string().datetime() })

/** Creates a live event with its own ingest address. The stream key is shown once; only a hash is stored. */
export async function createNativeLive(sql: Sql, user: User, raw: unknown) {
  const i = LiveInput.parse(raw)
  await requireOwner(sql, user, i.artistId)
  const path = randomBytes(10).toString('hex')
  const key = randomBytes(24).toString('hex')
  const [e] = await sql`insert into media.live_events (artist_id, title, description, provider, provider_ref, starts_at, path_name, stream_key_hash)
    values (${i.artistId}, ${i.title}, ${i.description ?? null}, 'native', ${path}, ${i.startsAt}, ${path}, ${sha(key)}) returning id`
  return { id: e.id as string, ingest: { server: rtmpIngest(), streamName: `live/${path}`, key, url: `${rtmpIngest()}/live/${path}?key=${key}` }, note: 'Copy the key now. It cannot be shown again.' }
}

export async function requestLivePublish(sql: Sql, user: User, id: string, raw: unknown) {
  z.object({ ownsRights: z.literal(true) }).parse(raw)
  return sql.begin(async (tx: any) => {
    const [e] = await tx`select * from media.live_events where id = ${id} and provider = 'native' for update`
    if (!e) throw new HttpError(404, 'Live event not found')
    const ch = await requireOwner(tx, user, e.artist_id)
    if (!ch.trusted) return { id, status: 'pending_review', message: 'An editor must clear rights before this can be public.' }
    const [{ ok }] = await tx`select data.has_active_consent(${e.artist_id}, 'live-feed') as ok`
    if (!ok) await tx`insert into data.data_consents (artist_id, scope, granted_by, granted_on, evidence) values (${e.artist_id}, 'live-feed', ${user.displayName}, current_date, ${'Channel owner attestation by account #' + user.id + ' for live event ' + id})`
    await tx`update media.live_events set rights_status = 'cleared', published = true where id = ${id}`
    return { id, status: 'published' }
  })
}

export async function setState(sql: Sql, user: User, id: string, state: unknown) {
  const s = z.enum(['scheduled', 'live', 'ended', 'cancelled']).parse(state)
  const [e] = await sql`select artist_id, published from media.live_events where id = ${id} and provider = 'native'`
  if (!e) throw new HttpError(404, 'Live event not found')
  await requireOwner(sql, user, e.artist_id)
  if (s === 'live' && !e.published) throw new HttpError(409, 'Rights must be cleared and the event published before going live')
  await sql`update media.live_events set state = ${s} where id = ${id}`
  return { id, state: s }
}

/**
 * MediaMTX external-authentication hook. MediaMTX posts { user, password, ip, action, path, protocol, query } and expects 200 to allow.
 * Publishing needs the stream key, cleared rights and live-feed consent. Reading is allowed only for a published event.
 */
export async function authorizeIngest(sql: Sql, body: any) {
  const path = String(body?.path ?? '')
  const m = path.match(/^live\/([a-z0-9]{12,40})$/)
  if (!m) throw new HttpError(401, 'Unknown path')
  const [e] = await sql`select id, artist_id, stream_key_hash, rights_status, published, state from media.live_events where path_name = ${m[1]}`
  if (!e) throw new HttpError(401, 'Unknown stream')
  if (body.action === 'publish') {
    const key = new URLSearchParams(String(body.query ?? '')).get('key') || String(body.password ?? '')
    if (!key || sha(key) !== e.stream_key_hash) throw new HttpError(401, 'Bad stream key')
    if (e.rights_status !== 'cleared') throw new HttpError(401, 'Rights are not cleared')
    if (e.state === 'ended' || e.state === 'cancelled') throw new HttpError(401, 'This event has finished')
    const [{ ok }] = await sql`select data.has_active_consent(${e.artist_id}, 'live-feed') as ok`
    if (!ok) throw new HttpError(401, 'No active live-feed consent')
    return { ok: true }
  }
  if (!e.published) throw new HttpError(401, 'Not public')
  return { ok: true }
}

export async function postChat(sql: Sql, user: User, eventId: string, raw: unknown) {
  const { body } = z.object({ body: z.string().trim().min(1).max(300) }).parse(raw)
  const [e] = await sql`select 1 from media.live_events where id = ${eventId} and published and state in ('scheduled', 'live')`
  if (!e) throw new HttpError(404, 'Chat is closed')
  const [{ n }] = await sql`select count(*)::int n from media.live_chat where user_id = ${user.id} and created_at > now() - interval '10 seconds'`
  if (n >= 4) throw new HttpError(429, 'Slow down')
  const [m] = await sql`insert into media.live_chat (event_id, user_id, body) values (${eventId}, ${user.id}, ${body}) returning id`
  return { id: Number(m.id) }
}
export async function listChat(sql: Sql, eventId: string, after = 0) {
  const rows = await sql`select c.id, c.body, c.created_at, u.display_name as user from media.live_chat c join accounts.users u on u.id = c.user_id
    where c.event_id = ${eventId} and c.status = 'visible' and c.id > ${after} order by c.id limit 100`
  return rows.map((r) => ({ id: Number(r.id), body: r.body, createdAt: r.created_at, user: r.user }))
}

export async function getLive(sql: Sql, id: string) {
  const [e] = await sql`select l.id, l.title, l.description, l.starts_at, l.state, l.provider, l.provider_ref, l.path_name, a.id as artist_id, a.name as artist from media.live_events l join data.artists a on a.id = l.artist_id where l.id = ${id} and l.published and l.state <> 'cancelled'`
  if (!e) throw new HttpError(404, 'Live event not found')
  void getStorage
  return { id: e.id, title: e.title, description: e.description, startsAt: e.starts_at, state: e.state, artistId: e.artist_id, artist: e.artist, hlsUrl: e.provider === 'native' ? hlsFor(e.path_name) : null }
}

export const listMyLive = (sql: Sql, user: User) =>
  sql`select l.id, l.artist_id, l.title, l.starts_at, l.state, l.published, l.rights_status from media.live_events l join media.channels c on c.artist_id = l.artist_id
      where c.owner_account_id = ${user.id} and l.provider = 'native' order by l.starts_at desc limit 50`
