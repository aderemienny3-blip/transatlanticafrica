import { json, handle, readJson } from "@/server/http"
import { db } from "@/server/db"
import { requireAdmin } from "@/server/auth"
import { importSignals } from "@/server/services/signals"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

// Send the CSV as the body (Content-Type: text/csv) or as JSON: { "csv": "...", "filename": "2026-11.csv" }
export const POST = handle(async (req: Request) => {
  requireAdmin(req)
  let csv: string, filename: string | undefined
  if ((req.headers.get("content-type") || "").includes("application/json")) {
    const body = (await readJson(req, 2_100_000)) as { csv?: string; filename?: string }
    csv = String(body.csv ?? ""); filename = body.filename
  } else { csv = await req.text(); filename = req.headers.get("x-filename") || undefined }
  return json(await importSignals(db(), csv, filename), 201)
})
