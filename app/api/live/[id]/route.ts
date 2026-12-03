import { json, handle, readJson } from "@/server/http"
import { db } from "@/server/db"
import { getLive } from "@/server/services/live"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const GET = handle(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params
  return json(await getLive(db(), id), 200, { "cache-control": "public, s-maxage=5" })
})
