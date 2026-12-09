import { json, handle, readJson } from "@/server/http"
import { db } from "@/server/db"
import { searchArchive } from "@/server/services/search"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const GET = handle(async (req: Request) => json({ results: searchArchive(new URL(req.url).searchParams.get("q") || "") }, 200, { "cache-control": "public, s-maxage=300" }))
