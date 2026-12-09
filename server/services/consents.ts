import { z } from 'zod'
import type { Sql } from '../db'
import { HttpError } from '../http'
import { ensureArtist, audit } from './util'

export const ConsentInput = z.object({
  artistId: z.string().min(1),
  scope: z.enum(['chart-signals', 'video-hosting', 'live-feed', 'data-licensing']),
  grantedBy: z.string().trim().min(2).max(120),
  grantedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  evidence: z.string().trim().min(5).max(500),
  expiresOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
})

export async function grantConsent(sql: Sql, raw: unknown) {
  const i = ConsentInput.parse(raw)
  await ensureArtist(sql, i.artistId)
  const [row] = await sql`insert into data.data_consents (artist_id, scope, granted_by, granted_on, evidence, expires_on)
    values (${i.artistId}, ${i.scope}, ${i.grantedBy}, ${i.grantedOn}, ${i.evidence}, ${i.expiresOn ?? null}) returning id, artist_id, scope`
  await audit(sql, 'consent.grant', { id: Number(row.id), artistId: i.artistId, scope: i.scope })
  return { id: Number(row.id), artistId: row.artist_id, scope: row.scope }
}

export async function revokeConsent(sql: Sql, id: number) {
  const rows = await sql`update data.data_consents set revoked_at = now() where id = ${id} and revoked_at is null returning id, artist_id, scope`
  if (!rows.length) throw new HttpError(404, 'No active consent with that id')
  await audit(sql, 'consent.revoke', { id, artistId: rows[0].artist_id, scope: rows[0].scope })
  return { id, revoked: true, note: rows[0].scope === 'video-hosting' || rows[0].scope === 'live-feed' ? 'Any published media for this artist was taken offline.' : undefined }
}

export const listConsents = (sql: Sql, artistId?: string) =>
  sql`select id, artist_id, scope, granted_by, granted_on, evidence, expires_on, revoked_at from data.data_consents ${artistId ? sql`where artist_id = ${artistId}` : sql``} order by id desc limit 300`
