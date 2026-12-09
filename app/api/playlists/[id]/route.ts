import { json, handle, readJson } from "@/server/http"
import { db } from "@/server/db"
import { currentUser, requireUser } from "@/server/session"
import { getPlaylist, addToPlaylist } from "@/server/services/engagement"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const GET = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const sql = db()
  const { id } = await ctx.params
  return json(await getPlaylist(sql, await currentUser(sql, req), id))
})
export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const sql = db()
  const { id } = await ctx.params
  return json(await addToPlaylist(sql, await requireUser(sql, req), id, await readJson(req, 500)), 201)
})
