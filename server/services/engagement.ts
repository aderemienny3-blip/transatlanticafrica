import { z } from 'zod'
import type { Sql } from '../db'
import { HttpError } from '../http'
import type { User } from '../session'
import { requireOwner } from './channels'

const publicVideo = async (sql: Sql, id: string) => {
  const [v] = await sql`select id, artist_id from media.videos where id = ${id} and status = 'published' and visibility <> 'private' and removed_at is null`
  if (!v) throw new HttpError(404, 'Video not found')
  return v
}

/** A view counts once per viewer per video per 30 minutes. */
export async function recordView(sql: Sql, id: string, viewerKey: string) {
  await publicVideo(sql, id)
  return sql.begin(async (tx: any) => {
    const [seen] = await tx`select 1 from media.video_views where video_id = ${id} and viewer_key = ${viewerKey} and created_at > now() - interval '30 minutes'`
    if (seen) return { counted: false }
    await tx`insert into media.video_views (video_id, viewer_key) values (${id}, ${viewerKey})`
    await tx`update media.videos set view_count = view_count + 1 where id = ${id}`
    return { counted: true }
  })
}

export async function saveProgress(sql: Sql, user: User, id: string, raw: unknown) {
  const { seconds, delta } = z.object({ seconds: z.number().min(0).max(86400), delta: z.number().min(0).max(30).default(0) }).parse(raw)
  await publicVideo(sql, id)
  await sql`insert into media.watch_progress (user_id, video_id, seconds) values (${user.id}, ${id}, ${seconds})
            on conflict (user_id, video_id) do update set seconds = excluded.seconds, updated_at = now()`
  if (delta > 0) await sql`update media.videos set watch_seconds = watch_seconds + ${Math.round(delta)} where id = ${id}`
  return { ok: true }
}

export async function setLike(sql: Sql, user: User, id: string, liked: boolean) {
  await publicVideo(sql, id)
  return sql.begin(async (tx: any) => {
    const rows = liked
      ? await tx`insert into media.video_likes (user_id, video_id) values (${user.id}, ${id}) on conflict do nothing returning 1`
      : await tx`delete from media.video_likes where user_id = ${user.id} and video_id = ${id} returning 1`
    if (rows.length) await tx`update media.videos set like_count = like_count + ${liked ? 1 : -1} where id = ${id}`
    const [{ like_count }] = await tx`select like_count from media.videos where id = ${id}`
    return { liked, likes: like_count }
  })
}

export async function setSubscription(sql: Sql, user: User, artistId: string, subscribed: boolean) {
  const [c] = await sql`select 1 from media.channels where artist_id = ${artistId}`
  if (!c) throw new HttpError(404, 'This channel has not been opened yet')
  if (subscribed) await sql`insert into media.subscriptions (user_id, artist_id) values (${user.id}, ${artistId}) on conflict do nothing`
  else await sql`delete from media.subscriptions where user_id = ${user.id} and artist_id = ${artistId}`
  const [{ n }] = await sql`select count(*)::int n from media.subscriptions where artist_id = ${artistId}`
  return { subscribed, subscribers: n }
}

export async function subscriptionFeed(sql: Sql, user: User) {
  return sql`select v.id, v.title, v.artist_id, a.name as artist_name, v.published_at, v.view_count
    from media.videos v join media.subscriptions s on s.artist_id = v.artist_id and s.user_id = ${user.id} join data.artists a on a.id = v.artist_id
    where v.status = 'published' and v.visibility = 'public' and v.removed_at is null order by v.published_at desc limit 50`
}

// ---- comments
export const CommentInput = z.object({ body: z.string().trim().min(1).max(2000), parentId: z.number().int().positive().optional() })
export async function addComment(sql: Sql, user: User, videoId: string, raw: unknown) {
  const i = CommentInput.parse(raw)
  await publicVideo(sql, videoId)
  const [{ n }] = await sql`select count(*)::int n from media.comments where user_id = ${user.id} and created_at > now() - interval '1 minute'`
  if (n >= 5) throw new HttpError(429, 'Slow down: 5 comments a minute at most')
  if (i.parentId) {
    const [p] = await sql`select video_id, parent_id from media.comments where id = ${i.parentId} and status = 'visible'`
    if (!p || p.video_id !== videoId) throw new HttpError(422, 'That comment is not on this video')
    if (p.parent_id) throw new HttpError(422, 'Replies go on the top-level comment')
  }
  return sql.begin(async (tx: any) => {
    const [c] = await tx`insert into media.comments (video_id, user_id, parent_id, body) values (${videoId}, ${user.id}, ${i.parentId ?? null}, ${i.body}) returning id, created_at`
    await tx`update media.videos set comment_count = comment_count + 1 where id = ${videoId}`
    return { id: Number(c.id), createdAt: c.created_at }
  })
}

export async function listComments(sql: Sql, videoId: string, offset = 0) {
  await publicVideo(sql, videoId)
  const top = await sql`select c.id, c.body, c.created_at, u.username, u.display_name from media.comments c join accounts.users u on u.id = c.user_id
    where c.video_id = ${videoId} and c.parent_id is null and c.status = 'visible' order by c.created_at desc limit 30 offset ${Math.max(offset, 0)}`
  const ids = top.map((c) => c.id)
  const replies = ids.length ? await sql`select c.id, c.parent_id, c.body, c.created_at, u.username, u.display_name from media.comments c join accounts.users u on u.id = c.user_id
    where c.parent_id in ${sql(ids)} and c.status = 'visible' order by c.created_at` : []
  return top.map((c) => ({ id: Number(c.id), body: c.body, createdAt: c.created_at, user: c.display_name, username: c.username,
    replies: replies.filter((r) => Number(r.parent_id) === Number(c.id)).map((r) => ({ id: Number(r.id), body: r.body, createdAt: r.created_at, user: r.display_name, username: r.username })) }))
}

/** Channel owners can hide comments on their own videos; admins on any (see moderation). */
export async function ownerHideComment(sql: Sql, user: User, commentId: number) {
  const [c] = await sql`select c.id, v.artist_id, c.video_id, c.status from media.comments c join media.videos v on v.id = c.video_id where c.id = ${commentId}`
  if (!c) throw new HttpError(404, 'Comment not found')
  await requireOwner(sql, user, c.artist_id)
  if (c.status === 'visible') await sql.begin(async (tx: any) => {
    await tx`update media.comments set status = 'hidden' where id = ${commentId}`
    await tx`update media.videos set comment_count = greatest(comment_count - 1, 0) where id = ${c.video_id}`
  })
  return { id: commentId, status: 'hidden' }
}

// ---- playlists
export async function createPlaylist(sql: Sql, user: User, raw: unknown) {
  const i = z.object({ title: z.string().trim().min(2).max(100), visibility: z.enum(['public', 'private']).default('public') }).parse(raw)
  const [p] = await sql`insert into media.playlists (owner_id, title, visibility) values (${user.id}, ${i.title}, ${i.visibility}) returning id, title, visibility`
  return p
}
export async function addToPlaylist(sql: Sql, user: User, playlistId: string, raw: unknown) {
  const { videoId } = z.object({ videoId: z.string().uuid() }).parse(raw)
  const [p] = await sql`select 1 from media.playlists where id = ${playlistId} and owner_id = ${user.id}`
  if (!p) throw new HttpError(404, 'Playlist not found')
  await publicVideo(sql, videoId)
  await sql`insert into media.playlist_items (playlist_id, video_id, position) values (${playlistId}, ${videoId}, (select coalesce(max(position), 0) + 1 from media.playlist_items where playlist_id = ${playlistId})) on conflict do nothing`
  return { ok: true }
}
export async function getPlaylist(sql: Sql, viewer: User | null, id: string) {
  const [p] = await sql`select p.id, p.title, p.visibility, p.owner_id, u.display_name as owner from media.playlists p join accounts.users u on u.id = p.owner_id where p.id = ${id}`
  if (!p || (p.visibility === 'private' && Number(p.owner_id) !== viewer?.id)) throw new HttpError(404, 'Playlist not found')
  const items = await sql`select v.id, v.title, v.artist_id, a.name as artist_name, v.duration_seconds from media.playlist_items i join media.videos v on v.id = i.video_id join data.artists a on a.id = v.artist_id
    where i.playlist_id = ${id} and v.status = 'published' and v.visibility <> 'private' and v.removed_at is null order by i.position`
  return { id: p.id, title: p.title, owner: p.owner, visibility: p.visibility, items }
}
export const myPlaylists = (sql: Sql, user: User) => sql`select id, title, visibility from media.playlists where owner_id = ${user.id} order by created_at desc`

// ---- reports
export const ReportInput = z.object({
  targetType: z.enum(['video', 'comment', 'live']), targetId: z.string().min(1).max(60),
  reason: z.enum(['copyright', 'wrong-information', 'harassment', 'unsafe', 'spam', 'other']), detail: z.string().trim().max(2000).optional(),
})
export async function createReport(sql: Sql, user: User | null, ipHash: string, raw: unknown) {
  const i = ReportInput.parse(raw)
  if (!user) {
    const [{ n }] = await sql`select count(*)::int n from media.reports where reporter_id is null and created_at > now() - interval '1 hour' and detail like ${'[' + ipHash.slice(0, 8) + ']%'}`
    if (n >= 5) throw new HttpError(429, 'Too many reports. Try again later.')
  }
  const detail = user ? i.detail ?? null : `[${ipHash.slice(0, 8)}] ${i.detail ?? ''}`.trim()
  const [r] = await sql`insert into media.reports (target_type, target_id, reason, detail, reporter_id) values (${i.targetType}, ${i.targetId}, ${i.reason}, ${detail}, ${user?.id ?? null}) returning id`
  return { id: Number(r.id) }
}
