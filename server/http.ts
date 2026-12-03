import { ZodError } from 'zod'
import { ConfigError } from './env'

export class HttpError extends Error {
  constructor(public status: number, message: string, public detail?: unknown) {
    super(message)
  }
}

export const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers } })

/** Wraps a route handler: validation errors become 400, known errors keep their status, anything else is a safe 500. */
export function handle<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      return await fn(...args)
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message, detail: e.detail }, e.status)
      if (e instanceof ZodError) return json({ error: 'Invalid input', issues: e.issues.map((i) => ({ field: i.path.join('.'), message: i.message })) }, 400)
      const pg = e as { code?: string; constraint_name?: string; message?: string }
      if (pg?.code === '23505') return json({ error: 'That record already exists' }, 409)
      if (pg?.code === '23514') return json({ error: `Rule violated: ${pg.constraint_name ?? 'check'}` }, 422)
      if (pg?.code === '23503') return json({ error: 'A referenced record does not exist' }, 422)
      if (pg?.code === 'P0001') return json({ error: pg.message ?? 'Blocked by a database rule' }, 422)
      if (e instanceof ConfigError) { console.error('[config]', e.message); return json({ error: 'Server is not configured' }, 503) }
      console.error('[api]', e)
      return json({ error: 'Something went wrong' }, 500)
    }
  }
}

export async function readJson(req: Request, maxBytes = 200_000): Promise<unknown> {
  const text = await req.text()
  if (text.length > maxBytes) throw new HttpError(413, 'Request too large')
  try { return JSON.parse(text) } catch { throw new HttpError(400, 'Body must be JSON') }
}
