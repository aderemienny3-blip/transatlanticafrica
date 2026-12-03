import { cookies } from 'next/headers'
import { db } from './db'
import { COOKIE, currentUser } from './session'
import type { User } from './session'

/** The signed-in account for a server-rendered page, or null. Never throws. */
export async function getViewer(): Promise<User | null> {
  try {
    const t = (await cookies()).get(COOKIE)?.value
    if (!t) return null
    return await currentUser(db(), new Request('http://local', { headers: { cookie: `${COOKIE}=${t}` } }))
  } catch { return null }
}
