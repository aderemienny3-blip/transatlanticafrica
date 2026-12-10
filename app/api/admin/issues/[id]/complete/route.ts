import { json, handle, readJson } from "@/server/http"
import { db } from "@/server/db"
import { requireAdmin } from "@/server/auth"
import { completeUpload } from "@/server/services/issues"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  requireAdmin(req)
  return json(await completeUpload(db(), (await ctx.params).id, await readJson(req, 20_000)))
})
