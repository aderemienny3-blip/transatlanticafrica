import { json, handle, readJson } from "@/server/http"
import { db } from "@/server/db"
import { requireAdmin } from "@/server/auth"
import { setVideoPublished } from "@/server/services/media"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

// Body: { "published": true }. The database refuses it unless rights are cleared and the artist has active consent.
export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  requireAdmin(req)
  const { id } = await ctx.params
  const { published } = (await readJson(req, 1_000)) as { published?: boolean }
  return json(await setVideoPublished(db(), id, published !== false))
})
