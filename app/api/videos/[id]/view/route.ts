import { json, handle, readJson } from "@/server/http"
import { db } from "@/server/db"
import { recordView } from "@/server/services/engagement"
import { ipHash } from "@/server/auth"
import { currentUser } from "@/server/session"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const sql = db()
  const { id } = await ctx.params
  const u = await currentUser(sql, req)
  return json(await recordView(sql, id, u ? "u" + u.id : "i" + ipHash(req)))
})
