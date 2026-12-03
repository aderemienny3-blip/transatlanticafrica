import type { Sql } from '../db'
import type { User } from '../session'
import { requireOwner } from './channels'

/** Real numbers from real events only. Days with no activity are shown as zero. */
export async function channelAnalytics(sql: Sql, user: User, artistId: string, days = 28) {
  await requireOwner(sql, user, artistId)
  const d = Math.min(Math.max(days, 1), 180)
  const daily = await sql`select to_char(g.day, 'YYYY-MM-DD') as day, coalesce(count(w.id), 0)::int as views
    from generate_series(current_date - ${d - 1}::int, current_date, interval '1 day') as g(day)
    left join (select vw.id, vw.created_at from media.video_views vw join media.videos v on v.id = vw.video_id where v.artist_id = ${artistId}) w on w.created_at::date = g.day::date
    group by g.day order by g.day`
  const [t] = await sql`select coalesce(sum(view_count), 0)::bigint as views, coalesce(sum(watch_seconds), 0)::bigint as watch_seconds, coalesce(sum(like_count), 0)::int as likes, coalesce(sum(comment_count), 0)::int as comments, count(*)::int as videos
    from media.videos where artist_id = ${artistId} and removed_at is null and provider = 'native'`
  const [{ subs }] = await sql`select count(*)::int as subs from media.subscriptions where artist_id = ${artistId}`
  const top = await sql`select id, title, view_count, like_count from media.videos where artist_id = ${artistId} and removed_at is null and status = 'published' order by view_count desc limit 5`
  return { days: d, daily, totals: { views: Number(t.views), watchHours: Math.round((Number(t.watch_seconds) / 3600) * 10) / 10, likes: t.likes, comments: t.comments, videos: t.videos, subscribers: subs }, top }
}
