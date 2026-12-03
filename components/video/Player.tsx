"use client"
import { useEffect, useRef, useState } from "react"
import { api } from "./api"
import "./video.css"

interface Caption { lang: string; label: string; url: string }
interface Props { id: string; src: string; poster?: string | null; captions?: Caption[]; startAt?: number; signedIn?: boolean; live?: boolean }

export function Player({ id, src, poster, captions = [], startAt = 0, signedIn = false, live = false }: Props) {
  const ref = useRef<HTMLVideoElement>(null)
  const hlsRef = useRef<any>(null)
  const [levels, setLevels] = useState<{ index: number; label: string }[]>([])
  const [level, setLevel] = useState(-1)
  const [error, setError] = useState("")

  useEffect(() => {
    const video = ref.current
    if (!video) return
    let cancelled = false
    const resume = () => { if (startAt > 5 && !live) video.currentTime = startAt }
    ;(async () => {
      const Hls = (await import("hls.js")).default
      if (cancelled) return
      if (Hls.isSupported()) {
        const hls = new Hls({ capLevelToPlayerSize: true, lowLatencyMode: live })
        hlsRef.current = hls
        hls.loadSource(src)
        hls.attachMedia(video)
        hls.on(Hls.Events.MANIFEST_PARSED, (_: any, d: any) => {
          setLevels(d.levels.map((l: any, i: number) => ({ index: i, label: l.height ? `${l.height}p` : `${Math.round(l.bitrate / 1000)}k` })).reverse())
          resume()
        })
        hls.on(Hls.Events.ERROR, (_: any, d: any) => {
          if (!d.fatal) return
          if (d.type === Hls.ErrorTypes.NETWORK_ERROR) hls.startLoad()
          else if (d.type === Hls.ErrorTypes.MEDIA_ERROR) hls.recoverMediaError()
          else setError(live ? "The stream is not live right now." : "This video could not be played.")
        })
      } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
        video.src = src // Safari plays HLS natively
        video.addEventListener("loadedmetadata", resume, { once: true })
      } else setError("This browser cannot play the video.")
    })()
    return () => { cancelled = true; hlsRef.current?.destroy(); hlsRef.current = null }
  }, [src, startAt, live])

  // Count a view after 5 seconds of playing; save progress every 10 seconds when signed in.
  useEffect(() => {
    const video = ref.current
    if (!video || live) return
    let counted = false, last = 0
    const onTime = () => { if (!counted && video.currentTime >= 5) { counted = true; api(`/api/videos/${id}/view`, { method: "POST", json: {} }).catch(() => {}) } }
    const t = setInterval(() => {
      if (!signedIn || video.paused) return
      const delta = Math.min(10, Math.max(0, video.currentTime - last)); last = video.currentTime
      api(`/api/videos/${id}/progress`, { method: "POST", json: { seconds: video.currentTime, delta } }).catch(() => {})
    }, 10000)
    video.addEventListener("timeupdate", onTime)
    return () => { clearInterval(t); video.removeEventListener("timeupdate", onTime) }
  }, [id, signedIn, live])

  function pick(i: number) { setLevel(i); if (hlsRef.current) hlsRef.current.currentLevel = i }

  return <div>
    <video ref={ref} className="player" controls playsInline poster={poster ?? undefined} preload="metadata" crossOrigin="anonymous" aria-label="Video player">
      {captions.map((c, i) => <track key={c.lang} kind="subtitles" src={c.url} srcLang={c.lang} label={c.label} default={i === 0} />)}
    </video>
    <div className="player-bar">
      {error && <span role="alert">{error}</span>}
      {levels.length > 1 && <label>Quality <select value={level} onChange={(e) => pick(Number(e.target.value))}><option value={-1}>Auto</option>{levels.map((l) => <option key={l.index} value={l.index}>{l.label}</option>)}</select></label>}
    </div>
  </div>
}
