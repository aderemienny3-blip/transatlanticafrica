import { json, handle, readJson } from "@/server/http"
import { db } from "@/server/db"
import { requireAdmin } from "@/server/auth"
import { listClaims } from "@/server/services/claims"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const GET = handle(async (req: Request) => {
  requireAdmin(req)
  return json({ claims: await listClaims(db(), new URL(req.url).searchParams.get("status") || undefined) })
})
