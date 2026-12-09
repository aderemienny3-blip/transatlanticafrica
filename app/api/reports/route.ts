import { json, handle, readJson } from "@/server/http"
import { db } from "@/server/db"
import { currentUser, checkOrigin } from "@/server/session"
import { ipHash } from "@/server/auth"
import { createReport } from "@/server/services/engagement"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const POST = handle(async (req: Request) => {
  checkOrigin(req)
  const sql = db()
  return json(await createReport(sql, await currentUser(sql, req), ipHash(req), await readJson(req, 4_000)), 201)
})
