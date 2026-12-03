import { json, handle, readJson } from "@/server/http"
import { db } from "@/server/db"
import { requireAdmin } from "@/server/auth"
import { createClient, listClients } from "@/server/services/apiclients"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const GET = handle(async (req: Request) => {
  requireAdmin(req)
  return json({ clients: await listClients(db()) })
})
// A signed licence reference is required. The key is returned once.
export const POST = handle(async (req: Request) => {
  requireAdmin(req)
  return json(await createClient(db(), await readJson(req, 3_000)), 201)
})
