import { createHash, timingSafeEqual } from 'node:crypto'
import { getEnv } from './env'
import { HttpError } from './http'

const digest = (s: string) => createHash('sha256').update(s).digest()

/** Admin routes need `Authorization: Bearer <ADMIN_TOKEN>`. Constant-time comparison. */
export function requireAdmin(req: Request) {
  const header = req.headers.get('authorization') || ''
  const token = header.startsWith('Bearer ') ? header.slice(7) : ''
  const ok = token.length > 0 && timingSafeEqual(digest(token), digest(getEnv().adminToken))
  if (!ok) throw new HttpError(401, 'Unauthorized')
}

/** Hash of the caller's IP, so we can rate-limit without storing the address. */
export function ipHash(req: Request): string {
  const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || req.headers.get('x-real-ip') || 'unknown'
  return createHash('sha256').update(getEnv().ipSalt + '|' + ip).digest('hex').slice(0, 32)
}
