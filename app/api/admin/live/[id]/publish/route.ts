import { json, handle, readJson } from "@/server/http"
import { db } from "@/server/db"
import { requireAdmin } from "@/server/auth"
import { setLivePublished } from "@/server/services/media"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  requireAdmin(req)
  const { id } = await ctx.params
  const { published } = (await readJson(req, 1_000)) as { published?: boolean }
  return json(await setLivePublished(db(), id, published !== false))
})
