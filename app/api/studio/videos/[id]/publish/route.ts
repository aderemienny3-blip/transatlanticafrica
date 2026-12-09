import { json, handle, readJson } from "@/server/http"
import { db } from "@/server/db"
import { requireUser } from "@/server/session"
import { requestPublish, unpublish } from "@/server/services/videos"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

// Body: { "ownsRights": true }. Trusted channels publish at once; others go to the review queue.
export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const sql = db()
  const { id } = await ctx.params
  return json(await requestPublish(sql, await requireUser(sql, req), id, await readJson(req, 1_000)))
})
export const DELETE = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const sql = db()
  const { id } = await ctx.params
  return json(await unpublish(sql, await requireUser(sql, req), id))
})
