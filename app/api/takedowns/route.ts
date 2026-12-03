import { json, handle, readJson } from "@/server/http"
import { db } from "@/server/db"
import { ipHash } from "@/server/auth"
import { createTakedown } from "@/server/services/takedowns"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const POST = handle(async (req: Request) => {
  await createTakedown(db(), await readJson(req, 10_000), ipHash(req))
  return json({ ok: true, message: "Received. A person reads every request and replies by email." }, 201)
})
