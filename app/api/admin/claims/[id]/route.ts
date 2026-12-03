import { json, handle, readJson } from "@/server/http"
import { db } from "@/server/db"
import { requireAdmin } from "@/server/auth"
import { reviewClaim } from "@/server/services/claims"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const PATCH = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  requireAdmin(req)
  const { id } = await ctx.params
  return json({ claim: await reviewClaim(db(), id, await readJson(req, 3_000)) })
})
