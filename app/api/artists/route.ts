import { readFileSync } from "node:fs"
import { join } from "node:path"
import { json, handle } from "@/server/http"
import { archiveArtists } from "@/server/services/artists"
export const runtime = "nodejs"

// Public archive listing. Only fields that exist in data/artists.json; nothing is invented.
export const GET = handle(async (req: Request) => {
  const u = new URL(req.url)
  const country = u.searchParams.get("country")?.toLowerCase()
  const status = u.searchParams.get("status")
  const raw = JSON.parse(readFileSync(join(process.cwd(), "data", "artists.json"), "utf8"))
  const list: any[] = Array.isArray(raw) ? raw : raw.artists ?? []
  const base = archiveArtists()
  const out = base.map((a, i) => ({
    id: a.id, name: a.name, country: a.country, city: a.city, status: a.status,
    independentOutlets: a.outlets,
    needsVerification: a.status !== "verified",
    sources: (list[i]?.sources ?? []).map((s: any) => ({ title: s.title ?? null, url: s.url })),
  })).filter((a) => (!country || a.country?.toLowerCase() === country) && (!status || a.status === status))
  return json({ count: out.length, artists: out }, 200, { "cache-control": "public, s-maxage=300, stale-while-revalidate=3600" })
})
