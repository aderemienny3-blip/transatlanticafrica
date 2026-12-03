import { readFileSync } from "node:fs"
import { join } from "node:path"
import { json, handle } from "@/server/http"
export const runtime = "nodejs"

export const GET = handle(async () => {
  const stats = JSON.parse(readFileSync(join(process.cwd(), "data", "generated", "stats.json"), "utf8"))
  return json(stats, 200, { "cache-control": "public, s-maxage=300, stale-while-revalidate=3600" })
})
