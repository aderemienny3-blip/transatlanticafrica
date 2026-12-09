import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { z } from 'zod'
import type { Sql } from './db'
import { HttpError } from './http'

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number, opts: object) => Promise<Buffer>
const SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }
export const COOKIE = 'taw_session'
const SESSION_DAYS = 30
const sha = (s: string) => createHash('sha256').update(s).digest('hex')

export async function hashPassword(pw: string): Promise<string> {
  const salt = randomBytes(16)
  const h = await scrypt(pw, salt, 32, SCRYPT)
  return `scrypt$${salt.toString('base64')}$${h.toString('base64')}`
}
export async function verifyPassword(pw: string, stored: string): Promise<boolean> {
  const [alg, saltB, hashB] = stored.split('$')
  if (alg !== 'scrypt' || !saltB || !hashB) return false
  const want = Buffer.from(hashB, 'base64')
  const got = await scrypt(pw, Buffer.from(saltB, 'base64'), want.length, SCRYPT)
  return got.length === want.length && timingSafeEqual(got, want)
}

export const SignupInput = z.object({
  username: z.string().trim().toLowerCase().regex(/^[a-z0-9_]{3,30}$/, '3 to 30 letters, numbers or underscores'),
  displayName: z.string().trim().min(2).max(60),
  email: z.string().trim().email().max(200),
  password: z.string().min(10, 'Use at least 10 characters').max(200),
})
export const LoginInput = z.object({ username: z.string().trim().toLowerCase().max(200), password: z.string().max(200) })

export interface User { id: number; username: string; displayName: string }

export const cookieHeader = (token: string, maxAgeSeconds = SESSION_DAYS * 86400) =>
  `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`

async function newSession(sql: Sql, userId: number) {
  const token = randomBytes(32).toString('base64url')
  await sql`insert into accounts.sessions (token_hash, user_id, expires_at) values (${sha(token)}, ${userId}, now() + ${SESSION_DAYS + ' days'}::interval)`
  return token
}

export async function signup(sql: Sql, raw: unknown, ipHash: string) {
  const i = SignupInput.parse(raw)
  const [{ n }] = await sql`select count(*)::int n from accounts.users where signup_ip_hash = ${ipHash} and created_at > now() - interval '1 hour'`
  if (n >= 5) throw new HttpError(429, 'Too many sign-ups from this network. Try again later.')
  const hash = await hashPassword(i.password)
  try {
    const [u] = await sql`insert into accounts.users (username, display_name, email, pass_hash, signup_ip_hash) values (${i.username}, ${i.displayName}, ${i.email}, ${hash}, ${ipHash}) returning id, username, display_name`
    return { user: { id: Number(u.id), username: u.username, displayName: u.display_name } as User, token: await newSession(sql, Number(u.id)) }
  } catch (e: any) {
    if (e?.code === '23505') throw new HttpError(409, 'That username or email is already in use')
    throw e
  }
}

export async function login(sql: Sql, raw: unknown, ipHash: string) {
  const i = LoginInput.parse(raw)
  const [{ n }] = await sql`select count(*)::int n from accounts.login_attempts where ip_hash = ${ipHash} and not ok and created_at > now() - interval '15 minutes'`
  if (n >= 10) throw new HttpError(429, 'Too many failed attempts. Try again in 15 minutes.')
  const [u] = await sql`select id, username, display_name, pass_hash, banned_at from accounts.users where lower(username) = ${i.username} or lower(email) = ${i.username}`
  const ok = u ? await verifyPassword(i.password, u.pass_hash) : (await hashPassword(i.password), false) // same work either way
  await sql`insert into accounts.login_attempts (ip_hash, ok) values (${ipHash}, ${ok})`
  if (!ok) throw new HttpError(401, 'Wrong username or password')
  if (u.banned_at) throw new HttpError(403, 'This account has been suspended')
  return { user: { id: Number(u.id), username: u.username, displayName: u.display_name } as User, token: await newSession(sql, Number(u.id)) }
}

function tokenFrom(req: Request) {
  const m = (req.headers.get('cookie') || '').split(/;\s*/).find((c) => c.startsWith(COOKIE + '='))
  return m ? m.slice(COOKIE.length + 1) : ''
}

export async function currentUser(sql: Sql, req: Request): Promise<User | null> {
  const t = tokenFrom(req)
  if (!t) return null
  const [u] = await sql`select u.id, u.username, u.display_name from accounts.sessions s join accounts.users u on u.id = s.user_id where s.token_hash = ${sha(t)} and s.expires_at > now() and u.banned_at is null`
  return u ? { id: Number(u.id), username: u.username, displayName: u.display_name } : null
}

/** For browser requests that change data: the Origin must be this site (basic CSRF defence on top of SameSite=Lax). */
export function checkOrigin(req: Request) {
  if (req.method === 'GET' || req.method === 'HEAD') return
  const origin = req.headers.get('origin')
  if (!origin) return // non-browser clients (curl, tests) send none; they cannot ride a victim's cookie
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host') || new URL(req.url).host
  if (new URL(origin).host !== host) throw new HttpError(403, 'Cross-site request blocked')
}

export async function requireUser(sql: Sql, req: Request): Promise<User> {
  checkOrigin(req)
  const u = await currentUser(sql, req)
  if (!u) throw new HttpError(401, 'Sign in required')
  return u
}

export async function logout(sql: Sql, req: Request) {
  const t = tokenFrom(req)
  if (t) await sql`delete from accounts.sessions where token_hash = ${sha(t)}`
}
