import { json, handle, readJson } from "@/server/http"
import { db } from "@/server/db"
import { requireAdmin } from "@/server/auth"
import { createVideo, listVideosAdmin } from "@/server/services/media"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const GET = handle(async (req: Request) => {
  requireAdmin(req)
  return json({ videos: await listVideosAdmin(db()) })
})
export const POST = handle(async (req: Request) => {
  requireAdmin(req)
  return json(await createVideo(db(), await readJson(req, 5_000)), 201)
})
