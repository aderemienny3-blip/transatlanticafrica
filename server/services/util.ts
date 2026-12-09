import { archiveArtists, syncArtists } from './artists'
import type { Sql } from '../db'
import { HttpError } from '../http'

/** Throws 404 if the artist is not in the archive; mirrors the archive into the database so foreign keys hold. */
export async function ensureArtist(sql: Sql, id: string) {
  if (!archiveArtists().some((a) => a.id === id)) throw new HttpError(404, `Artist "${id}" is not in the archive`)
  await syncArtists(sql)
}

export const audit = (sql: Sql, action: string, detail: Record<string, unknown>) =>
  sql`insert into data.admin_log (action, detail) values (${action}, ${sql.json(detail as any)})`
