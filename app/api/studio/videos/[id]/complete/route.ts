import { json, handle, readJson } from "@/server/http"
import { db } from "@/server/db"
import { requireUser } from "@/server/session"
import { completeUpload } from "@/server/services/videos"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const sql = db()
  const { id } = await ctx.params
  return json(await completeUpload(sql, await requireUser(sql, req), id))
})
