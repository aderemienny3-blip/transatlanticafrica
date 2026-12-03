import { json, handle, readJson } from "@/server/http"
import { db } from "@/server/db"
import { requireAdmin } from "@/server/auth"
import { grantConsent, listConsents } from "@/server/services/consents"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const GET = handle(async (req: Request) => {
  requireAdmin(req)
  return json({ consents: await listConsents(db(), new URL(req.url).searchParams.get("artistId") || undefined) })
})
export const POST = handle(async (req: Request) => {
  requireAdmin(req)
  return json(await grantConsent(db(), await readJson(req, 5_000)), 201)
})
