import { PageShell, fmtDate } from "@/components/backend/PageShell"
import { db } from "@/server/db"
import { listCorrections } from "@/server/services/corrections"

export const revalidate = 60
export const metadata = { title: "Corrections | Transatlantic Africa", description: "A permanent public log of every correction." }

async function load() { try { return await listCorrections(db()) } catch { return [] } }

export default async function CorrectionsPage() {
  const list = await load()
  return <PageShell kicker="CORRECTIONS" title={<>Everything we<br /><em>got wrong.</em></>} lead="This log is permanent. Nothing here is edited or removed.">
    {list.length === 0 ? <p className="empty">No corrections have been needed so far.</p> : list.map((c) => <div className="list-card" key={String(c.id)}>
      <strong>{c.target_type}: {c.target_ref}</strong><span><b>Was wrong:</b> {c.what_was_wrong}</span><span><b>Correction:</b> {c.correction}</span><small>{fmtDate(c.created_at)}</small>
    </div>)}
  </PageShell>
}
