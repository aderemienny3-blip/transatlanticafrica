import type { Sql } from '../db'

/** Atomically takes the next queued video. Several workers can run at once: SKIP LOCKED keeps them apart. */
export async function claimNext(sql: Sql) {
  return sql.begin(async (tx: any) => {
    const [v] = await tx`select id, source_key, artist_id from media.videos
      where processing_state = 'queued' or (processing_state = 'processing' and attempts < 3 and created_at < now() - interval '2 hours')
      order by created_at limit 1 for update skip locked`
    if (!v) return null
    await tx`update media.videos set processing_state = 'processing', attempts = attempts + 1, processing_error = null where id = ${v.id}`
    return v as { id: string; source_key: string; artist_id: string }
  })
}

export const markReady = (sql: Sql, id: string, r: { hlsKey: string; thumbKey: string; duration: number; renditions: unknown[] }) =>
  sql`update media.videos set processing_state = 'ready', hls_key = ${r.hlsKey}, thumb_key = ${r.thumbKey}, duration_seconds = ${r.duration}, renditions = ${sql.json(r.renditions as any)} where id = ${id}`

export const markFailed = (sql: Sql, id: string, message: string) =>
  sql`update media.videos set processing_state = 'failed', processing_error = ${message.slice(0, 500)} where id = ${id}`
