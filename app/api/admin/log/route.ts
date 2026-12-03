import { json, handle } from "@/server/http"
import { db } from "@/server/db"
import { requireAdmin } from "@/server/auth"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const GET = handle(async (req: Request) => {
  requireAdmin(req)
  return json({ log: await db()`select id, action, detail, created_at from data.admin_log order by id desc limit 100` })
})
