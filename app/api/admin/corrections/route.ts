import { json, handle, readJson } from "@/server/http"
import { db } from "@/server/db"
import { requireAdmin } from "@/server/auth"
import { addCorrection } from "@/server/services/corrections"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

// Corrections are permanent: there is no edit or delete.
export const POST = handle(async (req: Request) => {
  requireAdmin(req)
  return json(await addCorrection(db(), await readJson(req, 8_000)), 201)
})
