import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { loadArtists, outletOf } from '@/engine/lib/archive.mjs'
import type { Sql } from '../db'

export interface ArchiveArtist { id: string; name: string; country: string | null; city: string | null; status: string; outlets: number }

const artistsPath = () => join(process.cwd(), 'data', 'artists.json')

/** The archive (data/artists.json) is the source of truth for artists. The database mirrors it so charts can reference it. */
export function archiveArtists(): ArchiveArtist[] {
  return loadArtists(artistsPath())
}

export async function syncArtists(sql: Sql): Promise<{ artists: number; sources: number }> {
  const raw = JSON.parse(readFileSync(artistsPath(), 'utf8'))
  const list: any[] = Array.isArray(raw) ? raw : raw.artists ?? []
  const base = loadArtists(artistsPath())
  let sources = 0
  await sql.begin(async (tx: any) => {
    for (let i = 0; i < base.length; i++) {
      const a = base[i]
      await tx`insert into data.artists (id, name, country, city, status)
               values (${a.id}, ${a.name}, ${a.country}, ${a.city}, ${a.status === 'verified' ? 'verified' : 'draft'})
               on conflict (id) do update set name = excluded.name, country = excluded.country, city = excluded.city, status = excluded.status`
      for (const s of list[i]?.sources ?? []) {
        if (!s?.url || !/^https?:\/\//i.test(s.url)) continue
        const outlet = outletOf(s.url)
        if (!outlet) continue
        await tx`insert into data.sources (artist_id, title, url, outlet)
                 values (${a.id}, ${s.title || outlet}, ${s.url}, ${outlet})
                 on conflict (artist_id, url) do update set title = excluded.title, outlet = excluded.outlet`
        sources++
      }
    }
  })
  return { artists: base.length, sources }
}
