import { json, handle, readJson } from "@/server/http"
import { db } from "@/server/db"
import { requireUser } from "@/server/session"
import { channelAnalytics } from "@/server/services/analytics"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

// [id] is the artist (channel) id.
export const GET = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const sql = db()
  const { id } = await ctx.params
  return json(await channelAnalytics(sql, await requireUser(sql, req), id, Number(new URL(req.url).searchParams.get("days")) || 28))
})
