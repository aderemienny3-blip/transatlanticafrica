import Link from "next/link"
import { fmtDuration, fmtViews, fmtDay } from "./api"
import "./video.css"

export interface Card { id: string; title: string; artistId: string; artist: string; duration: number | null; views: number; publishedAt: string | null; thumbnail: string | null; native: boolean }

export function VideoGrid({ videos, empty }: { videos: Card[]; empty: string }) {
  if (!videos.length) return <p className="empty">{empty}</p>
  return <div className="vgrid">{videos.map((v) => <Link key={v.id} className="vcard" href={`/watch/${v.id}`}>
    <div className="vthumb">{v.thumbnail ? <img src={v.thumbnail} alt="" loading="lazy" /> : null}{v.duration !== null && <span className="dur">{fmtDuration(v.duration)}</span>}</div>
    <strong>{v.title}</strong>
    <span className="vmeta">{v.artist} · {fmtViews(v.views)} · {fmtDay(v.publishedAt)}</span>
  </Link>)}</div>
}
