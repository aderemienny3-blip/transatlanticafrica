import { json, handle, readJson } from "@/server/http"
import { db } from "@/server/db"
import { requireAdmin } from "@/server/auth"
import { reviewMusicSubmission } from "@/server/services/music"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const PATCH = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  requireAdmin(req)
  return json(await reviewMusicSubmission(db(), (await ctx.params).id, await readJson(req, 10_000)))
})
