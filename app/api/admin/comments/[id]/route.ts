import { json, handle, readJson } from "@/server/http"
import { db } from "@/server/db"
import { requireAdmin } from "@/server/auth"
import { setCommentStatus } from "@/server/services/moderation"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const PATCH = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  requireAdmin(req)
  const { id } = await ctx.params
  const { status } = (await readJson(req, 500)) as { status?: string }
  return json(await setCommentStatus(db(), Number(id), status))
})
