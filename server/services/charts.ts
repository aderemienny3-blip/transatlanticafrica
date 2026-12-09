import type { Sql } from '../db'
import { HttpError } from '../http'
import { computeChart, prevPeriod } from '@/engine/chart/chart.mjs'
import type { ChartData } from '@/components/charts/types'
import { archiveArtists, syncArtists } from './artists'
import { loadMethod, signalsForEngine } from './signals'

const PERIOD = /^\d{4}-(0[1-9]|1[0-2])$/
export const checkPeriod = (p: string) => { if (!PERIOD.test(p)) throw new HttpError(400, 'period must look like 2026-10'); return p }

export async function publishedChart(sql: Sql, period: string): Promise<ChartData | null> {
  const [r] = await sql`select snapshot from data.chart_runs where period = ${period} and snapshot is not null order by id desc limit 1`
  return (r?.snapshot as ChartData) ?? null
}

export async function latestPublishedChart(sql: Sql): Promise<ChartData | null> {
  const [r] = await sql`select snapshot from data.chart_runs where snapshot is not null order by period desc, id desc limit 1`
  return (r?.snapshot as ChartData) ?? null
}

export async function listPublishedPeriods(sql: Sql): Promise<string[]> {
  const rows = await sql`select distinct period from data.chart_runs order by period desc`
  return rows.map((r) => String(r.period).trim())
}

/** Computes a chart from stored signals without saving anything. */
export async function previewChart(sql: Sql, period: string): Promise<any> {
  checkPeriod(period)
  const method = loadMethod()
  const previousChart = await publishedChart(sql, prevPeriod(period))
  return computeChart({ artists: archiveArtists(), signals: await signalsForEngine(sql), period, method, allowSynthetic: false, previousChart: previousChart as any })
}

/** Computes and permanently publishes a chart. Refuses bad data, synthetic data and republishing the same period and method. */
export async function publishChart(sql: Sql, period: string) {
  const chart = await previewChart(sql, period)
  if (chart.status === 'invalid') throw new HttpError(422, 'The signal data failed validation', { errors: chart.errors })
  if (chart.status !== 'ok') throw new HttpError(422, chart.message || 'No chart can be built from the current data')
  if (chart.synthetic) throw new HttpError(422, 'Refusing to publish a synthetic chart')

  const [existing] = await sql`select id from data.chart_runs where period = ${period} and methodology_version = ${chart.methodologyVersion}`
  if (existing) throw new HttpError(409, `The ${period} chart is already published under methodology ${chart.methodologyVersion}. Published charts are permanent; publish a correction under a new methodology version.`)

  await syncArtists(sql)
  const runId = await sql.begin(async (tx: any) => {
    const [run] = await tx`insert into data.chart_runs (period, methodology_version, synthetic, snapshot)
      values (${period}, ${chart.methodologyVersion}, false, ${tx.json(chart)}) returning id`
    for (const e of chart.entries) {
      await tx`insert into data.chart_entries (run_id, artist_id, rank, score, confidence, components, flags)
        values (${run.id}, ${e.artistId}, ${e.rank}, ${e.score}, ${e.confidence}, ${tx.json(e.components)}, ${e.flags})`
    }
    await tx`insert into data.admin_log (action, detail) values ('chart.publish', ${tx.json({ period, runId: Number(run.id), entries: chart.entries.length, methodologyVersion: chart.methodologyVersion })})`
    return Number(run.id)
  })
  return { runId, period, entries: chart.entries.length, unranked: chart.unranked.length, methodologyVersion: chart.methodologyVersion }
}
