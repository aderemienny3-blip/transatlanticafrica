import { json, handle, readJson } from "@/server/http"
import { db } from "@/server/db"
import { requireAdmin } from "@/server/auth"
import { createRelease, listReleasesAdmin } from "@/server/services/music"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const GET = handle(async (req: Request) => { requireAdmin(req); return json({ releases: await listReleasesAdmin(db()) }) })
export const POST = handle(async (req: Request) => { requireAdmin(req); return json(await createRelease(db(), await readJson(req, 20_000)), 201) })
