import { json, handle } from "@/server/http"
import { db } from "@/server/db"
import { listReleases } from "@/server/services/music"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const GET = handle(async (req: Request) => {
  const sp = new URL(req.url).searchParams
  return json(await listReleases(db(), { q: sp.get("q") || undefined, artistId: sp.get("artistId") || undefined, kind: sp.get("kind") || undefined, year: sp.get("year") ? Number(sp.get("year")) : undefined, status: sp.get("status") || undefined, limit: sp.get("limit") ? Number(sp.get("limit")) : undefined, offset: sp.get("offset") ? Number(sp.get("offset")) : undefined }), 200, { "cache-control": "public, s-maxage=60, stale-while-revalidate=600" })
})
