import { json, handle, readJson } from "@/server/http"
import { db } from "@/server/db"
import { requireUser } from "@/server/session"
import { setState } from "@/server/services/live"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const sql = db()
  const { id } = await ctx.params
  const { state } = (await readJson(req, 500)) as { state?: string }
  return json(await setState(sql, await requireUser(sql, req), id, state))
})
