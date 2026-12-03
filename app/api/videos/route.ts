import { json, handle, readJson } from "@/server/http"
import { db } from "@/server/db"
import { listVideos } from "@/server/services/videos"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

// ?q= search, ?sort=new|trending|top, ?artist=, ?country=, ?limit=, ?offset=
export const GET = handle(async (req: Request) => {
  const u = new URL(req.url).searchParams
  const videos = await listVideos(db(), { q: u.get("q") ?? undefined, sort: u.get("sort") ?? undefined, artistId: u.get("artist") ?? undefined, country: u.get("country") ?? undefined, limit: Number(u.get("limit")) || undefined, offset: Number(u.get("offset")) || undefined })
  return json({ videos }, 200, { "cache-control": "public, s-maxage=30, stale-while-revalidate=300" })
})
