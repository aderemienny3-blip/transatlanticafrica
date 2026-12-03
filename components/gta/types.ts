export type SceneState = 'documented' | 'in-progress' | 'locked'

/** Shape of data/generated/stats.json */
export interface AtlasStats {
  generatedAt: string
  cities: { total: number; documented: number; inProgress: number; locked: number }
  completionPercent: number
  artists: { total: number; verified: number; draft: number }
  sourcesCited: number
  timelineEntries: number
  diasporaLinks: number
  lastChecked: string | null
  rule: string
}

/** Shape of one item in data/generated/cities.json */
export interface AtlasCity {
  id: string
  city: string
  country: string
  languageGroup: 'francophone' | 'anglophone' | 'lusophone' | null
  lat?: number
  lng?: number
  coordinates?: number[]
  state: SceneState
  artists: { total: number; sourced: number; verified: number }
  sceneSourced: boolean
  lastChecked: string | null
}

export const STATE_LABEL: Record<SceneState, string> = {
  documented: 'Scene documented',
  'in-progress': 'Research in progress',
  locked: 'Area locked',
}
