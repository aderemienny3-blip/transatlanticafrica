/** Shape of data/generated/charts.json, written by engine/chart/compute-chart.mjs */
export interface ChartEntry {
  rank: number
  artistId: string
  name: string
  country: string | null
  city: string | null
  archiveStatus: 'verified' | 'draft' | string
  score: number
  confidence: number
  components: { reach: number; momentum: number; live: number; press: number; archive: number }
  platforms: string[]
  flags: string[]
  underReview: boolean
  /** Places gained (+) or lost (-) since last month; "new" for a first appearance; null if there is no last month. */
  movement: number | 'new' | null
}

export interface ChartData {
  status: 'ok' | 'no-data' | 'invalid'
  period: string
  generatedAt: string
  methodologyVersion: string
  synthetic: boolean
  message?: string
  entries: ChartEntry[]
  unranked: { artistId: string; name: string; reason: string }[]
  warnings: string[]
  archiveArtists?: number
  inputs?: { signalRows: number; platforms: string[]; componentsUsed: string[]; componentsDropped: string[] }
}
