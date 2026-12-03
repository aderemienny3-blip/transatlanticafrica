import Link from "next/link"
import { PageShell } from "@/components/backend/PageShell"
import config from "@/os/config.json"

export const metadata = { title: "Editorial standards | Transatlantic Africa", description: "How we source, verify, correct and publish." }

export default function StandardsPage() {
  return <PageShell kicker="STANDARDS" title={<>How we<br /><em>decide what is true.</em></>} lead={config.mission}>
    <ol className="prose">{config.principles.map((p) => <li key={p}>{p}</li>)}</ol>
    <div className="prose">
      <h2>Corrections and complaints</h2>
      <p>Mistakes are logged publicly and never silently edited. Published charts are permanent; corrections arrive as a new methodology version. See the <Link href="/corrections">corrections log</Link>. If you are written about here and something is wrong, or you want something changed, <Link href="/takedown">tell us</Link>.</p>
      <h2>How the chart works</h2>
      <p>Read the full method, with every weight and rule, on the <Link href="/charts">chart page</Link>.</p>
    </div>
  </PageShell>
}
