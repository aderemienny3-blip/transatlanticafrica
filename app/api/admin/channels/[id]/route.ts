import { json, handle, readJson } from "@/server/http"
import { db } from "@/server/db"
import { requireAdmin } from "@/server/auth"
import { setChannelOwner } from "@/server/services/channels"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

// [id] is the artist id. Body: { "username": "...", "trusted": false }
export const PUT = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  requireAdmin(req)
  const { id } = await ctx.params
  return json(await setChannelOwner(db(), id, await readJson(req, 1_000)))
})
