import { json, handle, readJson } from "@/server/http"
import { db } from "@/server/db"
import { requireAdmin } from "@/server/auth"
import { createIssue, listIssuesAdmin } from "@/server/services/issues"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const GET = handle(async (req: Request) => { requireAdmin(req); return json({ issues: await listIssuesAdmin(db()) }) })
export const POST = handle(async (req: Request) => { requireAdmin(req); return json(await createIssue(db(), await readJson(req, 20_000)), 201) })
