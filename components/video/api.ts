/** Small fetch helper for the browser. Throws the server's error message. */
export async function api<T = any>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, ...rest } = init
  const res = await fetch(path, {
    ...rest, credentials: 'same-origin',
    headers: { ...(json !== undefined ? { 'content-type': 'application/json' } : {}), ...(rest.headers || {}) },
    body: json !== undefined ? JSON.stringify(json) : rest.body,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    const issues = Array.isArray(data.issues) ? data.issues.map((i: any) => `${i.field}: ${i.message}`).join('\n') : ''
    throw new Error(issues || data.error || `Request failed (${res.status})`)
  }
  return data as T
}

export const fmtDuration = (s: number | null) => {
  if (s === null || s === undefined) return ''
  const t = Math.round(s), h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), sec = t % 60
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`
}
export const fmtViews = (n: number) => (n === 1 ? '1 view' : `${n.toLocaleString('en')} views`)
export const fmtDay = (d: string | null) => (d ? new Intl.DateTimeFormat('en', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(d)) : '')
