import { json, handle } from "@/server/http"
import { db } from "@/server/db"
import { requireAdmin } from "@/server/auth"
import { syncArtists } from "@/server/services/artists"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const POST = handle(async (req: Request) => {
  requireAdmin(req)
  return json(await syncArtists(db()))
})
