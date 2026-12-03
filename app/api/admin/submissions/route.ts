import { json, handle } from "@/server/http"
import { db } from "@/server/db"
import { requireAdmin } from "@/server/auth"
import { listSubmissions } from "@/server/services/submissions"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const GET = handle(async (req: Request) => {
  requireAdmin(req)
  const status = new URL(req.url).searchParams.get("status") || undefined
  return json({ submissions: await listSubmissions(db(), status) })
})
