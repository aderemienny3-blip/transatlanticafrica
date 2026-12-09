import { json, handle, readJson } from "@/server/http"
import { db } from "@/server/db"
import { currentUser } from "@/server/session"
import { getChannel } from "@/server/services/channels"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const GET = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const sql = db()
  const { id } = await ctx.params
  return json(await getChannel(sql, id, await currentUser(sql, req)))
})
