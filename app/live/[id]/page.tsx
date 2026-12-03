import { notFound } from "next/navigation"
import { PageShell, fmtDate } from "@/components/backend/PageShell"
import { Player } from "@/components/video/Player"
import { LiveChat } from "@/components/video/LiveChat"
import { db } from "@/server/db"
import { getLive } from "@/server/services/live"

export const dynamic = "force-dynamic"
export default async function LivePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  let e: Awaited<ReturnType<typeof getLive>>
  try { e = await getLive(db(), id) } catch { notFound() }
  return <PageShell kicker={e.state === "live" ? "LIVE NOW" : "UPCOMING"} title={e.title} lead={`${e.artist} · ${fmtDate(e.startsAt)}`}>
    <div className="wlayout">
      <div>{e.hlsUrl ? <Player id={e.id} src={e.hlsUrl} live /> : <p className="empty">This session streams from another service.</p>}{e.description && <div className="prose"><p>{e.description}</p></div>}</div>
      <LiveChat eventId={e.id} />
    </div>
  </PageShell>
}
