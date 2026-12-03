import { json, handle, readJson } from "@/server/http"
import { db } from "@/server/db"
import { requireUser } from "@/server/session"
import { createPlaylist, myPlaylists } from "@/server/services/engagement"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const GET = handle(async (req: Request) => {
  const sql = db()
  return json({ playlists: await myPlaylists(sql, await requireUser(sql, req)) })
})
export const POST = handle(async (req: Request) => {
  const sql = db()
  return json(await createPlaylist(sql, await requireUser(sql, req), await readJson(req, 1_000)), 201)
})
