import { json, handle, readJson } from "@/server/http"
import { db } from "@/server/db"
import { requireUser } from "@/server/session"
import { addComment, listComments } from "@/server/services/engagement"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const GET = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params
  return json({ comments: await listComments(db(), id, Number(new URL(req.url).searchParams.get("offset")) || 0) })
})
export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const sql = db()
  const { id } = await ctx.params
  return json(await addComment(sql, await requireUser(sql, req), id, await readJson(req, 5_000)), 201)
})
