import { json, handle, readJson } from "@/server/http"
import { db } from "@/server/db"
import { requireAdmin } from "@/server/auth"
import { deactivateClient } from "@/server/services/apiclients"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const DELETE = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  requireAdmin(req)
  const { id } = await ctx.params
  return json(await deactivateClient(db(), Number(id)))
})
