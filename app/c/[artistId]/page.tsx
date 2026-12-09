import Link from "next/link"
import { notFound } from "next/navigation"
import { PageShell } from "@/components/backend/PageShell"
import { VideoGrid } from "@/components/video/Cards"
import { db } from "@/server/db"
import { getChannel } from "@/server/services/channels"
import { listVideos } from "@/server/services/videos"
import { getViewer } from "@/server/viewer"

export const dynamic = "force-dynamic"

async function load(id: string) {
  try { const sql = db(); return { c: await getChannel(sql, id, await getViewer()), videos: await listVideos(sql, { artistId: id, limit: 48 }) } } catch { return null }
}

export default async function ChannelPage({ params }: { params: Promise<{ artistId: string }> }) {
  const d = await load((await params).artistId)
  if (!d) notFound()
  const { c, videos } = d
  return <PageShell kicker={[c.city, c.country].filter(Boolean).join(", ").toUpperCase() || "CHANNEL"} title={c.name}>
    {c.needsVerification && <p className="form-note">Needs verification: this artist's archive entry does not yet have two independent sources. <Link href="/standards">Why this matters</Link>.</p>}
    <p className="vmeta">{c.subscribers.toLocaleString("en")} subscribers · {c.videos} videos {c.claimed ? "" : "· This channel has not been claimed yet"}</p>
    {c.about && <div className="prose"><p>{c.about}</p></div>}
    <VideoGrid videos={videos} empty="No videos on this channel yet." />
  </PageShell>
}
