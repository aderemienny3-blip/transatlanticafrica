import Link from "next/link"
import { ArrowLeft, AudioLines } from "lucide-react"
import { SiteFooter } from "@/components/site-footer"
import "@/components/charts/charts.css"
import "./backend.css"

export function PageShell({ kicker, title, lead, children }: { kicker: string; title: React.ReactNode; lead?: string; children: React.ReactNode }) {
  return <main className="method-page">
    <header className="method-header">
      <Link className="brand" href="/" aria-label="Transatlantic Africa home"><span className="brand-mark"><AudioLines size={18} /></span><span>TRANSATLANTIC <span className="brand-soft">AFRICA</span></span><span className="brand-period">.</span></Link>
      <Link href="/" className="method-back"><ArrowLeft size={14} /> BACK TO THE ATLAS</Link>
    </header>
    <section className="method-hero">
      <p className="kicker"><span className="live-dot" /> {kicker}</p>
      <h1>{title}</h1>
      {lead && <p className="method-lead">{lead}</p>}
    </section>
    <section className="method-content">{children}</section>
    <SiteFooter />
  </main>
}

export const fmtDate = (d: string | Date | null) => (d ? new Intl.DateTimeFormat("en", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(d)) : "")

/** Safe, minimal markdown: "## heading" lines and paragraphs. Everything is escaped by React. */
export function Prose({ text }: { text: string }) {
  return <div className="prose">{text.split(/\n{2,}/).map((block, i) => {
    const t = block.trim()
    if (!t) return null
    if (t.startsWith("## ")) return <h2 key={i}>{t.slice(3)}</h2>
    return <p key={i}>{t}</p>
  })}</div>
}
