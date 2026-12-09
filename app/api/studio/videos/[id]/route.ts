import { json, handle, readJson } from "@/server/http"
import { db } from "@/server/db"
import { requireUser } from "@/server/session"
import { updateVideo, deleteVideo } from "@/server/services/videos"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const PATCH = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const sql = db()
  const { id } = await ctx.params
  return json(await updateVideo(sql, await requireUser(sql, req), id, await readJson(req, 12_000)))
})
export const DELETE = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const sql = db()
  const { id } = await ctx.params
  return json(await deleteVideo(sql, await requireUser(sql, req), id))
})
