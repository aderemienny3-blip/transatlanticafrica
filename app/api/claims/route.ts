import { json, handle, readJson } from "@/server/http"
import { db } from "@/server/db"
import { ipHash } from "@/server/auth"
import { createClaim } from "@/server/services/claims"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const POST = handle(async (req: Request) => {
  await createClaim(db(), await readJson(req, 5_000), ipHash(req))
  return json({ ok: true, message: "Received. We verify every claim before anything changes." }, 201)
})
