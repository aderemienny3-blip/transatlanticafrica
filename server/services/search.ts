import { archiveArtists } from './artists'
import { norm } from '@/engine/lib/archive.mjs'

/** Search over the archive only. Draft artists are returned with needsVerification so nothing unverified looks verified. */
export function searchArchive(q: string, limit = 20) {
  const n = norm(q)
  if (n.length < 2) return []
  return archiveArtists()
    .filter((a) => [a.name, a.city, a.country].some((f) => norm(f).includes(n)))
    .slice(0, limit)
    .map((a) => ({ id: a.id, name: a.name, city: a.city, country: a.country, status: a.status, needsVerification: a.status !== 'verified' }))
}
