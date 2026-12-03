import { z } from 'zod'
import type { Sql } from '../db'
import { audit } from './util'

export const CorrectionInput = z.object({
  targetType: z.enum(['article', 'artist', 'chart', 'other']),
  targetRef: z.string().trim().min(1).max(200),
  whatWasWrong: z.string().trim().min(5).max(2000),
  correction: z.string().trim().min(5).max(2000),
})

export async function addCorrection(sql: Sql, raw: unknown) {
  const i = CorrectionInput.parse(raw)
  const [r] = await sql`insert into editorial.corrections (target_type, target_ref, what_was_wrong, correction)
    values (${i.targetType}, ${i.targetRef}, ${i.whatWasWrong}, ${i.correction}) returning id`
  await audit(sql, 'correction.add', { id: Number(r.id), target: i.targetRef })
  return { id: Number(r.id) }
}

export const listCorrections = (sql: Sql) =>
  sql`select id, target_type, target_ref, what_was_wrong, correction, created_at from editorial.corrections order by id desc limit 200`
