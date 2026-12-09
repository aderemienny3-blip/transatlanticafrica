import { json, handle, readJson } from "@/server/http"
import { db } from "@/server/db"
import { requireUser } from "@/server/session"
import { postChat, listChat } from "@/server/services/live"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

// Poll with ?after=<last id>
export const GET = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params
  return json({ messages: await listChat(db(), id, Number(new URL(req.url).searchParams.get("after")) || 0) })
})
export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const sql = db()
  const { id } = await ctx.params
  return json(await postChat(sql, await requireUser(sql, req), id, await readJson(req, 1_000)), 201)
})
