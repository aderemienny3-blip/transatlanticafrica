import { z } from 'zod'
import type { Sql } from '../db'
import { HttpError } from '../http'
import { audit } from './util'

export async function setCommentStatus(sql: Sql, id: number, status: unknown) {
  const s = z.enum(['visible', 'hidden', 'removed']).parse(status)
  return sql.begin(async (tx: any) => {
    const [c] = await tx`select video_id, status from media.comments where id = ${id} for update`
    if (!c) throw new HttpError(404, 'Comment not found')
    if (c.status === 'visible' && s !== 'visible') await tx`update media.videos set comment_count = greatest(comment_count - 1, 0) where id = ${c.video_id}`
    if (c.status !== 'visible' && s === 'visible') await tx`update media.videos set comment_count = comment_count + 1 where id = ${c.video_id}`
    await tx`update media.comments set status = ${s} where id = ${id}`
    await audit(tx, 'comment.status', { id, status: s })
    return { id, status: s }
  })
}

export async function setBanned(sql: Sql, username: string, banned: boolean) {
  const rows = await sql`update accounts.users set banned_at = ${banned ? sql`now()` : null} where lower(username) = lower(${username}) returning id`
  if (!rows.length) throw new HttpError(404, 'No such account')
  if (banned) await sql`delete from accounts.sessions where user_id = ${rows[0].id}`
  await audit(sql, banned ? 'user.ban' : 'user.unban', { username })
  return { username, banned }
}

export const listReports = (sql: Sql, status = 'open') => sql`select * from media.reports where status = ${status} order by created_at limit 200`

export async function resolveReport(sql: Sql, id: number, raw: unknown) {
  const i = z.object({ status: z.enum(['actioned', 'dismissed']), note: z.string().trim().min(3).max(1000) }).parse(raw)
  const rows = await sql`update media.reports set status = ${i.status}, note = ${i.note}, resolved_at = now() where id = ${id} and status = 'open' returning id, status`
  if (!rows.length) throw new HttpError(404, 'No open report with that id')
  await audit(sql, 'report.resolve', { id, status: i.status })
  return rows[0]
}

export const listReviewQueue = (sql: Sql) => sql`select v.id, v.title, v.artist_id, v.created_at, u.username as uploader from media.videos v left join accounts.users u on u.id = v.uploader_id where v.review_requested and v.status <> 'published' and v.removed_at is null order by v.created_at`
