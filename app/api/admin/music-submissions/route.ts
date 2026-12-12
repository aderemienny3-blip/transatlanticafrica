import { json, handle, readJson } from "@/server/http"
import { db } from "@/server/db"
import { requireAdmin } from "@/server/auth"
import { listMusicSubmissions } from "@/server/services/music"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const GET = handle(async (req: Request) => { requireAdmin(req); return json({ submissions: await listMusicSubmissions(db(), new URL(req.url).searchParams.get("status") || undefined) }) })
