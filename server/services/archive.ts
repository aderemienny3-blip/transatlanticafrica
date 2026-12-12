import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { loadArtists } from '@/engine/lib/archive.mjs'
import { norm } from '@/engine/lib/archive.mjs'
import type { Sql } from '../db'
import { listReleases } from './music'

export interface ArchiveQuery {
  q?: string; country?: string; city?: string; language?: string
  status?: 'verified' | 'draft'; type?: 'all' | 'artists' | 'releases'; kind?: string; year?: number
  limit?: number; offset?: number
}

interface Row { id: string; name: string; country: string | null; city: string | null; sceneCity: string | null; languages: string[]; status: string; sourceCount: number }

function artistRows(): Row[] {
  const file = join(process.cwd(), 'data', 'artists.json')
  const raw = JSON.parse(readFileSync(file, 'utf8'))
  const list: any[] = Array.isArray(raw) ? raw : raw.artists ?? []
  return loadArtists(file).map((a: any, i: number) => ({
    id: a.id, name: a.name, country: a.country ?? null, city: a.city ?? null, sceneCity: list[i]?.sceneCity ?? null,
    languages: Array.isArray(list[i]?.languagesRappedIn) ? list[i].languagesRappedIn : [],
    status: a.status === 'verified' ? 'verified' : 'draft',
    sourceCount: Array.isArray(list[i]?.sources) ? list[i].sources.length : 0,
  }))
}
const uniq = (xs: (string | null)[]) => [...new Set(xs.filter((x): x is string => !!x))].sort((a, b) => a.localeCompare(b))

/** One search over the archive. Artists come from data/artists.json; releases from the database (if it is reachable). */
export async function searchArchiveFull(sql: Sql | null, p: ArchiveQuery = {}) {
  const limit = Math.min(Math.max(p.limit ?? 30, 1), 100), offset = Math.max(p.offset ?? 0, 0)
  const all = artistRows()
  const facets = { countries: uniq(all.map((a) => a.country)), cities: uniq(all.map((a) => a.sceneCity ?? a.city)), languages: uniq(all.flatMap((a) => a.languages)) }
  const type = p.type ?? 'all'
  const q = p.q ? norm(p.q) : ''
  let artists: any[] = []; let artistTotal = 0
  if (type !== 'releases') {
    const hit = all.filter((a) =>
      (!q || [a.name, a.city, a.country, a.sceneCity].some((f) => f && norm(f).includes(q))) &&
      (!p.country || (a.country && norm(a.country) === norm(p.country))) &&
      (!p.city || [a.city, a.sceneCity].some((c) => c && norm(c) === norm(p.city!))) &&
      (!p.language || a.languages.some((l) => norm(l) === norm(p.language!))) &&
      (!p.status || a.status === p.status))
    artistTotal = hit.length
    artists = hit.slice(offset, offset + limit).map((a) => ({ id: a.id, name: a.name, city: a.city, sceneCity: a.sceneCity, country: a.country, languages: a.languages, status: a.status, needsVerification: a.status !== 'verified', sourceCount: a.sourceCount }))
  }
  let releases: any[] = []; let releaseTotal = 0; let releasesAvailable = true
  if (type !== 'artists') {
    if (!sql) releasesAvailable = false
    else {
      try {
        const r = await listReleases(sql, { q: p.q, kind: p.kind, year: p.year, status: p.status, limit, offset })
        const cityOk = (x: any) => !p.city || (x.city && norm(x.city) === norm(p.city))
        const countryOk = (x: any) => !p.country || (x.country && norm(x.country) === norm(p.country))
        releases = r.releases.filter((x: any) => cityOk(x) && countryOk(x))
        releaseTotal = p.city || p.country ? releases.length : r.total
      } catch { releasesAvailable = false }
    }
  }
  return { query: p, artists, artistTotal, releases, releaseTotal, releasesAvailable, facets }
}
