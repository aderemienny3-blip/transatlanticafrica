import type { Sql } from '../db'
import { HttpError } from '../http'
import { validateScenario, simulateAdvance, maxAdvance, sensitivity } from '@/engine/underwriting/model.mjs'

export const DISCLAIMER = 'Planning simulation only. This is not an offer, a loan, a price or advice. Live artist finance is switched off until legal gate G3 has passed.'

/** Runs the advance simulator. Scenarios about a real artist need a real, unrevoked finance consent on file. */
export async function simulate(sql: Sql, scenario: any, opts: { runs?: number; seed?: number; maxAdvance?: boolean; sensitivity?: boolean } = {}) {
  if (!scenario?.synthetic) {
    if (!scenario?.artistId) throw new HttpError(422, 'Scenarios about a real artist need "artistId". Use "synthetic": true for examples.')
    const [{ ok }] = await sql`select finance.has_consent(${scenario.artistId}, 'financing_offer') as ok`
    if (!ok) throw new HttpError(403, 'No active financing consent on file for this artist')
    scenario = { ...scenario, consent: true }
  }
  const problems = validateScenario(scenario)
  if (problems.length) throw new HttpError(422, 'Invalid scenario', { problems })
  const runs = Math.min(Math.max(opts.runs ?? 5000, 500), 20000)
  const seed = opts.seed ?? 1
  const result = simulateAdvance(scenario, { runs, seed })
  return {
    disclaimer: DISCLAIMER,
    synthetic: !!scenario.synthetic,
    result,
    ...(opts.maxAdvance ? { maxAdvance: maxAdvance(scenario, { runs: Math.min(runs, 4000), seed }) } : {}),
    ...(opts.sensitivity ? { sensitivity: sensitivity(scenario, { runs: Math.min(runs, 4000), seed }) } : {}),
  }
}
