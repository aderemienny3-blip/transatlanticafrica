import { json, handle, readJson } from "@/server/http"
import { db } from "@/server/db"
import { requireAdmin } from "@/server/auth"
import { reviewSubmission } from "@/server/services/submissions"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const PATCH = handle(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  requireAdmin(req)
  const { id } = await params
  return json({ submission: await reviewSubmission(db(), id, await readJson(req, 5_000)) })
})
