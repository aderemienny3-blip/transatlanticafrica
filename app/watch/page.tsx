import Link from "next/link"
import { PageShell, fmtDate } from "@/components/backend/PageShell"
import { VideoGrid } from "@/components/video/Cards"
import { db } from "@/server/db"
import { listVideos } from "@/server/services/videos"
import { listPublicLive } from "@/server/services/media"

export const dynamic = "force-dynamic"
export const metadata = { title: "Watch | Transatlantic Africa", description: "Videos and live sessions from African and diaspora Hip-Hop, published with the artist's permission." }

export default async function WatchPage({ searchParams }: { searchParams: Promise<{ q?: string; sort?: string }> }) {
  const { q = "", sort = "new" } = await searchParams
  let videos: any[] = [], live: any[] = []
  try { const sql = db(); [videos, live] = await Promise.all([listVideos(sql, { q, sort }), listPublicLive(sql)]) } catch { /* no database: show empty states */ }
  const tab = (s: string, label: string) => <Link href={`/watch?${new URLSearchParams({ ...(q ? { q } : {}), sort: s })}`} aria-current={sort === s}>{label}</Link>
  return <PageShell kicker="WATCH" title={<>Only with<br /><em>permission.</em></>} lead="Every video here is published with the artist's written consent and cleared rights. If consent is withdrawn, it comes down.">
    {live.length > 0 && <>
      <h2>Live and upcoming</h2>
      {live.map((e) => <div className="list-card" key={e.id}><Link href={`/live/${e.id}`}><strong>{e.title}</strong></Link><small>{e.artist} · {e.state === "live" ? "LIVE NOW" : fmtDate(e.startsAt)}</small></div>)}
    </>}
    <form className="vsearch" action="/watch" role="search"><input name="q" defaultValue={q} placeholder="Search videos or artists" aria-label="Search videos" /><input type="hidden" name="sort" value={sort} /><button type="submit">Search</button></form>
    <nav className="vtabs" aria-label="Sort">{tab("new", "Newest")}{tab("trending", "Trending")}{tab("top", "Most viewed")}<Link href="/studio">Studio</Link><Link href="/account">Account</Link></nav>
    <VideoGrid videos={videos} empty={q ? "No videos match that search." : "No videos are published yet."} />
  </PageShell>
}
