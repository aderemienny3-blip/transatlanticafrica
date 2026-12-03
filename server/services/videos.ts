import { z } from 'zod'
import type { Sql } from '../db'
import { HttpError } from '../http'
import type { User } from '../session'
import { getStorage } from '../storage'
import { requireOwner } from './channels'
import { embedUrl } from './media'

const TYPES: Record<string, string> = { 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm', 'video/x-matroska': 'mkv' }
export const maxUploadBytes = () => Number(process.env.MAX_UPLOAD_BYTES) || 5 * 1024 ** 3

export const UploadInput = z.object({
  artistId: z.string().min(1),
  title: z.string().trim().min(2).max(200),
  description: z.string().trim().max(5000).optional(),
  visibility: z.enum(['public', 'unlisted', 'private']).default('public'),
  language: z.string().regex(/^[a-z]{2,3}(-[A-Za-z0-9]+)?$/).optional(),
  contentType: z.string().refine((t) => t in TYPES, 'Upload an mp4, mov, webm or mkv file'),
  size: z.number().int().positive(),
})

/** Step 1 of an upload: create the record and hand back a one-hour direct upload target. */
export async function createUpload(sql: Sql, user: User, raw: unknown) {
  const i = UploadInput.parse(raw)
  if (i.size > maxUploadBytes()) throw new HttpError(413, `File is larger than the ${Math.round(maxUploadBytes() / 1024 ** 3)} GB limit`)
  await requireOwner(sql, user, i.artistId)
  const [row] = await sql`with n as (select gen_random_uuid() as id)
    insert into media.videos (id, artist_id, title, description, visibility, language, provider, provider_ref, processing_state, uploader_id, source_bytes, source_key)
    select n.id, ${i.artistId}, ${i.title}, ${i.description ?? null}, ${i.visibility}, ${i.language ?? null}, 'native', n.id::text, 'awaiting_upload', ${user.id}, ${i.size}, 'sources/' || n.id::text || '/original.${sql.unsafe(TYPES[i.contentType])}' from n
    returning id, source_key`
  const upload = await getStorage().presignPut(row.source_key, i.contentType, i.size)
  return { id: row.id as string, upload }
}

/** Step 2: the browser has finished uploading. Check the file is really there, then queue it for transcoding. */
export async function completeUpload(sql: Sql, user: User, id: string) {
  const [v] = await sql`select id, artist_id, source_key, source_bytes, processing_state from media.videos where id = ${id} and provider = 'native'`
  if (!v) throw new HttpError(404, 'Video not found')
  await requireOwner(sql, user, v.artist_id)
  if (v.processing_state !== 'awaiting_upload') throw new HttpError(409, `This video is already ${v.processing_state}`)
  const head = await getStorage().head(v.source_key)
  if (!head) throw new HttpError(422, 'The file has not arrived in storage yet')
  if (head.size > maxUploadBytes()) throw new HttpError(413, 'File too large')
  await sql`update media.videos set processing_state = 'queued', source_bytes = ${head.size} where id = ${id}`
  return { id, state: 'queued' }
}

const Patch = z.object({
  title: z.string().trim().min(2).max(200).optional(),
  description: z.string().trim().max(5000).optional(),
  visibility: z.enum(['public', 'unlisted', 'private']).optional(),
  language: z.string().regex(/^[a-z]{2,3}(-[A-Za-z0-9]+)?$/).optional(),
})
export async function updateVideo(sql: Sql, user: User, id: string, raw: unknown) {
  const p = Patch.parse(raw)
  const [v] = await sql`select artist_id from media.videos where id = ${id}`
  if (!v) throw new HttpError(404, 'Video not found')
  await requireOwner(sql, user, v.artist_id)
  const [r] = await sql`update media.videos set title = coalesce(${p.title ?? null}, title), description = coalesce(${p.description ?? null}, description),
      visibility = coalesce(${p.visibility ?? null}, visibility), language = coalesce(${p.language ?? null}, language) where id = ${id} returning id, title, visibility`
  return r
}

export const PublishInput = z.object({ ownsRights: z.literal(true, { message: 'You must confirm you own or control the rights' }) })
/** Trusted channels go live at once. Everything else waits for an admin to clear rights. */
export async function requestPublish(sql: Sql, user: User, id: string, raw: unknown) {
  PublishInput.parse(raw)
  return sql.begin(async (tx: any) => {
    const [v] = await tx`select * from media.videos where id = ${id} and provider = 'native' for update`
    if (!v) throw new HttpError(404, 'Video not found')
    const ch = await requireOwner(tx, user, v.artist_id)
    if (v.removed_at) throw new HttpError(409, 'This video was removed')
    if (v.processing_state !== 'ready') throw new HttpError(409, `The video is ${v.processing_state}; wait until it is ready`)
    if (v.status === 'published') return { id, status: 'published' }
    if (!ch.trusted) {
      await tx`update media.videos set review_requested = true where id = ${id}`
      return { id, status: 'pending_review', message: 'Submitted. An editor clears rights before it goes public.' }
    }
    const [{ ok }] = await tx`select data.has_active_consent(${v.artist_id}, 'video-hosting') as ok`
    if (!ok) await tx`insert into data.data_consents (artist_id, scope, granted_by, granted_on, evidence) values (${v.artist_id}, 'video-hosting', ${user.displayName}, current_date, ${'Channel owner attestation by account #' + user.id + ' on video ' + id})`
    await tx`update media.videos set rights_status = 'cleared', status = 'published', published_at = now(), review_requested = false where id = ${id}`
    return { id, status: 'published' }
  })
}

export async function unpublish(sql: Sql, user: User, id: string) {
  const [v] = await sql`select artist_id from media.videos where id = ${id}`
  if (!v) throw new HttpError(404, 'Video not found')
  await requireOwner(sql, user, v.artist_id)
  await sql`update media.videos set status = 'draft', published_at = null where id = ${id}`
  return { id, status: 'draft' }
}

/** Soft delete: the record stays for the audit trail; files are removed. */
export async function deleteVideo(sql: Sql, user: User | 'admin', id: string) {
  const [v] = await sql`select artist_id from media.videos where id = ${id}`
  if (!v) throw new HttpError(404, 'Video not found')
  if (user !== 'admin') await requireOwner(sql, user, v.artist_id)
  await sql`update media.videos set removed_at = now(), status = 'draft', published_at = null where id = ${id}`
  await getStorage().deletePrefix(`videos/${id}`).catch(() => {})
  await getStorage().deletePrefix(`sources/${id}`).catch(() => {})
  return { id, removed: true }
}

const VTT = z.object({ lang: z.string().regex(/^[a-z]{2,3}(-[A-Za-z0-9]+)?$/), label: z.string().trim().min(2).max(40), vtt: z.string().max(500_000) })
export async function addCaption(sql: Sql, user: User, id: string, raw: unknown) {
  const c = VTT.parse(raw)
  if (!c.vtt.trimStart().startsWith('WEBVTT')) throw new HttpError(422, 'Captions must be a WebVTT file (starting with WEBVTT)')
  const [v] = await sql`select artist_id from media.videos where id = ${id}`
  if (!v) throw new HttpError(404, 'Video not found')
  await requireOwner(sql, user, v.artist_id)
  const key = `captions/${id}/${c.lang}.vtt`
  await getStorage().putObject(key, c.vtt, 'text/vtt; charset=utf-8')
  await sql`insert into media.captions (video_id, lang, label, vtt_key) values (${id}, ${c.lang}, ${c.label}, ${key}) on conflict (video_id, lang) do update set label = excluded.label`
  return { id, lang: c.lang }
}

export async function studioList(sql: Sql, user: User) {
  return sql`select v.id, v.artist_id, v.title, v.status, v.visibility, v.processing_state, v.processing_error, v.rights_status, v.review_requested, v.duration_seconds, v.view_count, v.like_count, v.comment_count, v.created_at
             from media.videos v join media.channels c on c.artist_id = v.artist_id where c.owner_account_id = ${user.id} and v.removed_at is null and v.provider = 'native' order by v.created_at desc limit 200`
}

// ---------------------------------------------------------------- public side
const card = (r: any) => {
  const s = getStorage()
  return {
    id: r.id, title: r.title, artistId: r.artist_id, artist: r.artist_name, duration: r.duration_seconds === null ? null : Number(r.duration_seconds),
    views: Number(r.view_count), publishedAt: r.published_at, native: r.provider === 'native',
    thumbnail: r.thumb_key ? s.publicUrl(r.thumb_key) : null, language: r.language,
    embedUrl: r.provider === 'native' ? null : embedUrl(r.provider, r.provider_ref),
  }
}
const PUBLIC = `v.status = 'published' and v.visibility = 'public' and v.removed_at is null`

export async function listVideos(sql: Sql, o: { q?: string; sort?: string; artistId?: string; country?: string; limit?: number; offset?: number } = {}) {
  const limit = Math.min(o.limit ?? 24, 60), offset = Math.max(o.offset ?? 0, 0)
  const q = (o.q ?? '').trim()
  const tsq = q ? q.split(/\s+/).filter(Boolean).map((w) => w.replace(/[^\p{L}\p{N}]/gu, '')).filter(Boolean).join(' & ') : ''
  const order = o.sort === 'trending'
    ? sql`(select count(*) from media.video_views w where w.video_id = v.id and w.created_at > now() - interval '7 days') desc, v.published_at desc`
    : o.sort === 'top' ? sql`v.view_count desc, v.published_at desc` : sql`v.published_at desc`
  const rows = await sql`select v.id, v.title, v.artist_id, a.name as artist_name, v.duration_seconds, v.view_count, v.published_at, v.provider, v.provider_ref, v.thumb_key, v.language
    from media.videos v join data.artists a on a.id = v.artist_id
    where ${sql.unsafe(PUBLIC)}
      and (v.provider <> 'native' or v.processing_state = 'ready')
      ${o.artistId ? sql`and v.artist_id = ${o.artistId}` : sql``}
      ${o.country ? sql`and lower(a.country) = lower(${o.country})` : sql``}
      ${tsq ? sql`and (v.search @@ to_tsquery('simple', ${tsq.split(' & ').map((w) => w + ':*').join(' & ')}) or a.name ilike ${'%' + q + '%'})` : sql``}
    order by ${order} limit ${limit} offset ${offset}`
  return rows.map(card)
}

export async function getVideo(sql: Sql, id: string, viewer: User | null) {
  const [v] = await sql`select v.*, a.name as artist_name, a.country, a.city from media.videos v join data.artists a on a.id = v.artist_id where v.id = ${id}`
  if (!v || v.removed_at) throw new HttpError(404, 'Video not found')
  let isOwner = false
  if (viewer) isOwner = (await sql`select 1 from media.channels where artist_id = ${v.artist_id} and owner_account_id = ${viewer.id}`).length > 0
  const visible = v.status === 'published' && v.visibility !== 'private'
  if (!visible && !isOwner) throw new HttpError(404, 'Video not found')
  const s = getStorage()
  const playback = v.provider === 'native'
    ? (v.processing_state === 'ready' && v.hls_key ? { type: 'hls', url: s.publicUrl(v.hls_key) } : null)
    : { type: 'embed', url: embedUrl(v.provider, v.provider_ref) }
  const captions = (await sql`select lang, label, vtt_key from media.captions where video_id = ${id} order by lang`).map((c) => ({ lang: c.lang, label: c.label, url: s.publicUrl(c.vtt_key) }))
  let liked = false, progress = 0
  if (viewer) {
    liked = (await sql`select 1 from media.video_likes where user_id = ${viewer.id} and video_id = ${id}`).length > 0
    progress = Number((await sql`select seconds from media.watch_progress where user_id = ${viewer.id} and video_id = ${id}`)[0]?.seconds ?? 0)
  }
  return {
    id, title: v.title, description: v.description, artistId: v.artist_id, artist: v.artist_name, country: v.country, city: v.city,
    publishedAt: v.published_at, visibility: v.visibility, status: v.status, processing: v.processing_state,
    duration: v.duration_seconds === null ? null : Number(v.duration_seconds), views: Number(v.view_count), likes: v.like_count, comments: v.comment_count,
    language: v.language, playback, captions, thumbnail: v.thumb_key ? s.publicUrl(v.thumb_key) : null, renditions: v.renditions, liked, progress, isOwner,
  }
}

export async function related(sql: Sql, id: string) {
  const [v] = await sql`select v.artist_id, a.country from media.videos v join data.artists a on a.id = v.artist_id where v.id = ${id}`
  if (!v) return []
  const rows = await sql`select v.id, v.title, v.artist_id, a.name as artist_name, v.duration_seconds, v.view_count, v.published_at, v.provider, v.provider_ref, v.thumb_key, v.language
    from media.videos v join data.artists a on a.id = v.artist_id
    where ${sql.unsafe(PUBLIC)} and v.id <> ${id} and (v.provider <> 'native' or v.processing_state = 'ready')
    order by (v.artist_id = ${v.artist_id}) desc, (a.country is not distinct from ${v.country}) desc, v.view_count desc, v.published_at desc limit 12`
  return rows.map(card)
}
