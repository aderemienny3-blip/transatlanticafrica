"use client"
import { useEffect, useRef, useState } from "react"
import { api } from "./api"
import "./video.css"
import "../backend/backend.css"

export function LiveChat({ eventId }: { eventId: string }) {
  const [msgs, setMsgs] = useState<{ id: number; body: string; user: string }[]>([])
  const [body, setBody] = useState("")
  const [err, setErr] = useState("")
  const last = useRef(0)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let stop = false
    const tick = async () => {
      try { const d = await api(`/api/live/${eventId}/chat?after=${last.current}`); if (d.messages.length) { last.current = d.messages.at(-1).id; setMsgs((m) => [...m, ...d.messages].slice(-300)) } } catch {}
      if (!stop) setTimeout(tick, 3000)
    }
    tick()
    return () => { stop = true }
  }, [eventId])
  useEffect(() => { box.current?.scrollTo({ top: box.current.scrollHeight }) }, [msgs])
  async function send(e: React.FormEvent) { e.preventDefault(); setErr(""); try { await api(`/api/live/${eventId}/chat`, { method: "POST", json: { body } }); setBody("") } catch (x: any) { setErr(x.message) } }
  return <aside aria-label="Live chat"><h2>Chat</h2>
    <div className="chat" ref={box} aria-live="polite">{msgs.length === 0 ? <small>No messages yet.</small> : msgs.map((m) => <div key={m.id}><strong>{m.user}</strong> {m.body}</div>)}</div>
    <form className="cform" onSubmit={send}><input value={body} onChange={(e) => setBody(e.target.value)} maxLength={300} placeholder="Say something (sign in required)" aria-label="Chat message" required />{err && <p className="form-err" role="alert">{err}</p>}</form>
  </aside>
}
