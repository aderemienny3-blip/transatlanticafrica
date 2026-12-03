import { json, handle, readJson } from "@/server/http"
import { db } from "@/server/db"
import { requireAdmin } from "@/server/auth"
import { listReports } from "@/server/services/moderation"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const GET = handle(async (req: Request) => {
  requireAdmin(req)
  return json({ reports: await listReports(db(), new URL(req.url).searchParams.get("status") || "open") })
})
