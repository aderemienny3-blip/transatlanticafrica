import { json, handle, readJson } from "@/server/http"
import { db } from "@/server/db"
import { requireUser } from "@/server/session"
import { setAbout } from "@/server/services/channels"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const PATCH = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const sql = db()
  const { id } = await ctx.params
  const body = (await readJson(req, 4_000)) as { about?: string }
  return json(await setAbout(sql, await requireUser(sql, req), id, body.about))
})
