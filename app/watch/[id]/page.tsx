import Link from "next/link"
import { notFound } from "next/navigation"
import { PageShell, fmtDate } from "@/components/backend/PageShell"
import { Player } from "@/components/video/Player"
import { WatchActions } from "@/components/video/WatchActions"
import { Comments } from "@/components/video/Comments"
import { VideoGrid } from "@/components/video/Cards"
import { fmtViews } from "@/components/video/api"
import { db } from "@/server/db"
import { getVideo, related } from "@/server/services/videos"
import { getViewer } from "@/server/viewer"

export const dynamic = "force-dynamic"

async function load(id: string) {
  try {
    const sql = db(), viewer = await getViewer()
    return { v: await getVideo(sql, id, viewer), rel: await related(sql, id), viewer }
  } catch { return null }
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const d = await load((await params).id)
  return d ? { title: `${d.v.title} | Transatlantic Africa`, description: d.v.description?.slice(0, 160) ?? `${d.v.artist} on Transatlantic Africa`, openGraph: { title: d.v.title, images: d.v.thumbnail ? [d.v.thumbnail] : [] } } : { title: "Not found" }
}

export default async function WatchVideoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const d = await load(id)
  if (!d) notFound()
  const { v, rel, viewer } = d
  return <PageShell kicker={v.country?.toUpperCase() ?? "WATCH"} title={v.title}>
    <div className="wlayout">
      <div>
        {v.playback?.type === "hls" && <Player id={v.id} src={v.playback.url} poster={v.thumbnail} captions={v.captions} startAt={v.progress} signedIn={!!viewer} />}
        {v.playback?.type === "embed" && <iframe className="embed" src={v.playback.url} title={v.title} allow="fullscreen; picture-in-picture" referrerPolicy="strict-origin-when-cross-origin" />}
        {!v.playback && <p className="empty">{v.processing === "failed" ? "Processing failed. Upload the file again." : "This video is still processing."}</p>}
        {v.status !== "published" && <p className="form-note">Only you can see this: it is not published yet.</p>}
        <p className="vmeta"><Link href={`/c/${v.artistId}`}><strong>{v.artist}</strong></Link> · {fmtViews(v.views)} · {fmtDate(v.publishedAt)}</p>
        <WatchActions id={v.id} artistId={v.artistId} likes={v.likes} liked={v.liked} subscribed={false} />
        {v.description && <div className="prose"><p>{v.description}</p></div>}
        <Comments videoId={v.id} isOwner={v.isOwner} />
      </div>
      <aside aria-label="Related videos"><h2>Up next</h2><VideoGrid videos={rel} empty="Nothing else yet." /></aside>
    </div>
  </PageShell>
}
