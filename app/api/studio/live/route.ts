import { json, handle, readJson } from "@/server/http"
import { db } from "@/server/db"
import { requireUser } from "@/server/session"
import { createNativeLive, listMyLive } from "@/server/services/live"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const POST = handle(async (req: Request) => {
  const sql = db()
  return json(await createNativeLive(sql, await requireUser(sql, req), await readJson(req, 5_000)), 201)
})
export const GET = handle(async (req: Request) => {
  const sql = db()
  return json({ events: await listMyLive(sql, await requireUser(sql, req)) })
})
