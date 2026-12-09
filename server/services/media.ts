import { z } from 'zod'
import type { Sql } from '../db'
import { HttpError } from '../http'
import { ensureArtist, audit } from './util'
import { hlsFor } from './live'

const Provider = z.enum(['youtube', 'vimeo', 'mux'])
const Ref = z.string().regex(/^[A-Za-z0-9_-]{3,100}$/, 'Use the provider video id only, not a full URL')
export const embedUrl = (provider: string, ref: string): string =>
  provider === 'youtube' ? `https://www.youtube-nocookie.com/embed/${ref}` : provider === 'vimeo' ? `https://player.vimeo.com/video/${ref}` : `https://player.mux.com/${ref}`

export const VideoInput = z.object({ artistId: z.string().min(1), title: z.string().trim().min(2).max(200), provider: Provider, providerRef: Ref })
export const LiveInput = VideoInput.extend({ startsAt: z.string().datetime() })
export const RightsInput = z.object({ rights: z.enum(['pending', 'cleared', 'rejected']) })

export async function createVideo(sql: Sql, raw: unknown) {
  const i = VideoInput.parse(raw)
  await ensureArtist(sql, i.artistId)
  const [r] = await sql`insert into media.videos (artist_id, title, provider, provider_ref) values (${i.artistId}, ${i.title}, ${i.provider}, ${i.providerRef}) returning id, status, rights_status`
  return r
}
export async function setVideoRights(sql: Sql, id: string, raw: unknown) {
  const { rights } = RightsInput.parse(raw)
  const rows = await sql`update media.videos set rights_status = ${rights}, status = case when ${rights} <> 'cleared' then 'draft' else status end where id = ${id} returning id, rights_status, status`
  if (!rows.length) throw new HttpError(404, 'Video not found')
  await audit(sql, 'video.rights', { id, rights })
  return rows[0]
}
/** The database refuses this unless rights are cleared and the artist has active video-hosting consent. */
export async function setVideoPublished(sql: Sql, id: string, published: boolean) {
  const rows = await sql`update media.videos set status = ${published ? 'published' : 'draft'}, published_at = ${published ? sql`now()` : null} where id = ${id} returning id, status`
  if (!rows.length) throw new HttpError(404, 'Video not found')
  await audit(sql, published ? 'video.publish' : 'video.unpublish', { id })
  return rows[0]
}
export async function listPublicVideos(sql: Sql) {
  const rows = await sql`select v.id, v.title, v.provider, v.provider_ref, v.published_at, a.id as artist_id, a.name as artist_name from media.videos v join data.artists a on a.id = v.artist_id where v.status = 'published' order by v.published_at desc limit 100`
  return rows.map((r) => ({ id: r.id, title: r.title, artistId: r.artist_id, artist: r.artist_name, publishedAt: r.published_at, embedUrl: embedUrl(r.provider, r.provider_ref) }))
}
export const listVideosAdmin = (sql: Sql) => sql`select id, artist_id, title, provider, provider_ref, rights_status, status from media.videos order by created_at desc limit 200`

export async function createLive(sql: Sql, raw: unknown) {
  const i = LiveInput.parse(raw)
  await ensureArtist(sql, i.artistId)
  const [r] = await sql`insert into media.live_events (artist_id, title, provider, provider_ref, starts_at) values (${i.artistId}, ${i.title}, ${i.provider}, ${i.providerRef}, ${i.startsAt}) returning id, state, rights_status, published`
  return r
}
export async function setLiveRights(sql: Sql, id: string, raw: unknown) {
  const { rights } = RightsInput.parse(raw)
  const rows = await sql`update media.live_events set rights_status = ${rights}, published = case when ${rights} <> 'cleared' then false else published end where id = ${id} returning id, rights_status, published`
  if (!rows.length) throw new HttpError(404, 'Live event not found')
  return rows[0]
}
export async function setLivePublished(sql: Sql, id: string, published: boolean) {
  const rows = await sql`update media.live_events set published = ${published} where id = ${id} returning id, published`
  if (!rows.length) throw new HttpError(404, 'Live event not found')
  await audit(sql, published ? 'live.publish' : 'live.unpublish', { id })
  return rows[0]
}
export async function setLiveState(sql: Sql, id: string, state: string) {
  const s = z.enum(['scheduled', 'live', 'ended', 'cancelled']).parse(state)
  const rows = await sql`update media.live_events set state = ${s} where id = ${id} returning id, state`
  if (!rows.length) throw new HttpError(404, 'Live event not found')
  return rows[0]
}
export async function listPublicLive(sql: Sql) {
  const rows = await sql`select l.id, l.title, l.provider, l.provider_ref, l.path_name, l.starts_at, l.state, a.id as artist_id, a.name as artist_name from media.live_events l join data.artists a on a.id = l.artist_id where l.published and l.state in ('scheduled', 'live') order by l.starts_at limit 50`
  return rows.map((r) => ({ id: r.id, title: r.title, artistId: r.artist_id, artist: r.artist_name, startsAt: r.starts_at, state: r.state, embedUrl: r.provider === 'native' ? null : embedUrl(r.provider, r.provider_ref), hlsUrl: r.provider === 'native' ? hlsFor(r.path_name) : null }))
}
