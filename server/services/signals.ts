import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Sql } from '../db'
import { HttpError } from '../http'
import { parseCsv } from '@/engine/lib/csv.mjs'
import { validateSignals } from '@/engine/chart/chart.mjs'
import { archiveArtists, syncArtists } from './artists'

export const loadMethod = () => JSON.parse(readFileSync(join(process.cwd(), 'engine', 'chart', 'methodology.json'), 'utf8'))

/** Validates a signal CSV against the engine rules and the archive, and stores it. All or nothing. */
export async function importSignals(sql: Sql, csvText: string, filename?: string) {
  if (!csvText || csvText.length > 2_000_000) throw new HttpError(400, 'CSV is empty or larger than 2 MB')
  const raw = parseCsv(csvText)
  if (!raw.length) throw new HttpError(400, 'CSV has no rows')
  const method = loadMethod()
  const { rows, errors, warnings } = validateSignals(raw, method)
  const known = new Set(archiveArtists().map((a) => a.id))
  for (const r of rows) if (!known.has(r.artistId)) errors.push(`signals line ${r.line}: artist_id "${r.artistId}" is not in data/artists.json`)
  for (const r of rows) if (r.method === 'synthetic') errors.push(`signals line ${r.line}: synthetic data is never stored in the database`)
  if (errors.length) throw new HttpError(422, 'The CSV has problems. Nothing was imported.', { errors: errors.slice(0, 50), totalErrors: errors.length })

  // signals reference artists, so mirror the archive into the database first
  await syncArtists(sql)
  // Rows that come from an artist's own export or an authorised API need that artist's consent on file.
  const consented = new Set((await sql`select distinct artist_id from data.data_consents where scope = 'chart-signals' and revoked_at is null and (expires_on is null or expires_on >= current_date)`).map((r) => r.artist_id))
  const lacking = new Set<string>()
  for (const r of rows) if ((r.method === 'official_export' || r.method === 'api') && !consented.has(r.artistId)) lacking.add(r.artistId)
  if (lacking.size) throw new HttpError(422, 'Consent is missing. Rows from an artist\'s own export or API need active chart-signals consent. Nothing was imported.', { artistsWithoutConsent: [...lacking] })
  const periods = rows.map((r) => r.period).sort()
  const sha = createHash('sha256').update(csvText).digest('hex')
  const result = await sql.begin(async (tx: any) => {
    const [imp] = await tx`insert into data.signal_imports (period_min, period_max, filename, row_count, sha256)
      values (${periods[0]}, ${periods.at(-1)}, ${filename ?? null}, ${rows.length}, ${sha}) returning id`
    // artists must exist before signals reference them
    for (const r of rows) {
      await tx`insert into data.signals (artist_id, platform, metric, period, value, collection_method, evidence, collected_at, import_id)
        values (${r.artistId}, ${r.platform}, ${r.metric}, ${r.period}, ${r.value}, ${r.method}, ${r.evidence || null}, ${r.collectedAt}, ${imp.id})
        on conflict (artist_id, platform, metric, period) do update
          set value = excluded.value, collection_method = excluded.collection_method, evidence = excluded.evidence, collected_at = excluded.collected_at, import_id = excluded.import_id`
    }
    await tx`insert into data.admin_log (action, detail) values ('signals.import', ${tx.json({ importId: imp.id, rows: rows.length, sha256: sha, filename: filename ?? null })})`
    return { importId: Number(imp.id) }
  })
  return { ...result, rows: rows.length, periods: [...new Set(periods)], warnings }
}

/** Signals back in the raw (CSV-like) shape the chart engine takes. */
export async function signalsForEngine(sql: Sql) {
  const rows = await sql`select artist_id, platform, metric, period, value::text as value, collection_method, coalesce(evidence, '') as evidence, to_char(collected_at, 'YYYY-MM-DD') as collected_at from data.signals`
  return rows.map((r) => ({ ...r }))
}
