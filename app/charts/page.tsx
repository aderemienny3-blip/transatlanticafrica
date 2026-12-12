import Link from "next/link"
import { ArrowUpRight } from "lucide-react"
import { SiteFooter } from "@/components/site-footer"
import { ChartBoard } from "@/components/charts/ChartBoard"
import type { ChartData } from "@/components/charts/types"
import chartJson from "@/data/generated/charts.json"
import { db } from "@/server/db"
import { latestPublishedChart } from "@/server/services/charts"
import methodology from "@/engine/chart/methodology.json"
import "@/components/charts/charts.css"

export const metadata = {
  title: "The Chart | Transatlantic Africa",
  description: "A transparent, source-led chart of African hip-hop artists, with a confidence rating on every score.",
}

export const revalidate = 60

// Database first (the permanent, published chart). If there is no database or nothing is published yet,
// fall back to the file the build produced, which is an honest empty state until real data exists.
async function loadChart(): Promise<ChartData> {
  try {
    const published = await latestPublishedChart(db())
    if (published) return published
  } catch { /* no database configured or unreachable */ }
  return chartJson as unknown as ChartData
}

export default async function ChartsPage() {
  const chart = await loadChart()
  return <main className="method-page">
    <section className="method-hero">
      <p className="kicker"><span className="live-dot" /> THE CHART</p>
      <h1>Ranked in the open.<br /><em>Every score explained.</em></h1>
      <p className="method-lead">A chart is only worth reading if you can see how it was made. Each artist is scored on reach, momentum, live work, press and how well they are documented in the archive, and every score carries a confidence rating.</p>
    </section>
    <section className="method-content">
      {chart.entries.length > 0
        ? <ChartBoard chart={chart} method={methodology} />
        : <section className="chart-empty" aria-labelledby="chart-empty-title">
          <h2 id="chart-empty-title">No chart is published yet.</h2>
          <p>No reach data has been loaded for this period yet. The chart appears once signal data is imported.</p>
          <Link className="status-action" href="/standards">Read our standards <ArrowUpRight size={13} aria-hidden="true" /></Link>
        </section>}
    </section>
    <SiteFooter />
  </main>
}
