import { json, handle } from "@/server/http"
import { db } from "@/server/db"
import { requireAdmin } from "@/server/auth"
import { draftFromSubmission } from "@/server/services/submissions"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const GET = handle(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  requireAdmin(req)
  const { id } = await params
  return json({ draft: await draftFromSubmission(db(), id) })
})
