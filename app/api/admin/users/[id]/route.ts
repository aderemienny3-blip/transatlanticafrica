import { json, handle, readJson } from "@/server/http"
import { db } from "@/server/db"
import { requireAdmin } from "@/server/auth"
import { setBanned } from "@/server/services/moderation"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

// [id] is the username. Body: { "banned": true }
export const PATCH = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  requireAdmin(req)
  const { id } = await ctx.params
  const { banned } = (await readJson(req, 300)) as { banned?: boolean }
  return json(await setBanned(db(), id, banned !== false))
})
