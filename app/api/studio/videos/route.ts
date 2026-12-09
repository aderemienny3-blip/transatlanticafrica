import { json, handle, readJson } from "@/server/http"
import { db } from "@/server/db"
import { requireUser } from "@/server/session"
import { createUpload, studioList } from "@/server/services/videos"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const GET = handle(async (req: Request) => {
  const sql = db()
  return json({ videos: await studioList(sql, await requireUser(sql, req)) })
})
// Step 1: returns a direct upload target. The file itself never passes through this server.
export const POST = handle(async (req: Request) => {
  const sql = db()
  return json(await createUpload(sql, await requireUser(sql, req), await readJson(req, 10_000)), 201)
})
