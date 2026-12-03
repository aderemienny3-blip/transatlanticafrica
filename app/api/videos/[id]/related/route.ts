import { json, handle, readJson } from "@/server/http"
import { db } from "@/server/db"
import { related } from "@/server/services/videos"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const GET = handle(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params
  return json({ videos: await related(db(), id) })
})
