import { json, handle, readJson } from "@/server/http"
import { db } from "@/server/db"
import { requireAdmin } from "@/server/auth"
import { revokeConsent } from "@/server/services/consents"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  requireAdmin(req)
  const { id } = await ctx.params
  return json(await revokeConsent(db(), Number(id)))
})
