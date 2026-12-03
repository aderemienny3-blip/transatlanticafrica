import { json, handle, readJson } from "@/server/http"
import { db } from "@/server/db"
import { authenticateClient, logUsage } from "@/server/services/apiclients"
import { archiveArtists } from "@/server/services/artists"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const GET = handle(async (req: Request) => {
  const sql = db()
  const client = await authenticateClient(sql, req)
  const artists = archiveArtists().map((a) => ({ id: a.id, name: a.name, country: a.country, city: a.city, status: a.status, needsVerification: a.status !== "verified", independentOutlets: a.outlets }))
  await logUsage(sql, client.id, "/api/v1/artists", 200)
  return json({ count: artists.length, artists })
})
