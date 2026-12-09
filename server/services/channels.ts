import { z } from 'zod'
import type { Sql } from '../db'
import { HttpError } from '../http'
import type { User } from '../session'
import { archiveArtists } from './artists'
import { ensureArtist, audit } from './util'

/** Throws unless this account owns the artist's channel. */
export async function requireOwner(sql: Sql, user: User, artistId: string) {
  const [c] = await sql`select artist_id, trusted, owner_account_id from media.channels where artist_id = ${artistId}`
  if (!c || Number(c.owner_account_id) !== user.id) throw new HttpError(403, 'You do not manage this channel')
  return c as { artist_id: string; trusted: boolean; owner_account_id: number }
}

export async function getChannel(sql: Sql, artistId: string, viewer: User | null) {
  const a = archiveArtists().find((x) => x.id === artistId)
  if (!a) throw new HttpError(404, 'Channel not found')
  const [c] = await sql`select about, trusted, owner_account_id from media.channels where artist_id = ${artistId}`
  const [{ subs }] = await sql`select count(*)::int as subs from media.subscriptions where artist_id = ${artistId}`
  const [{ vids }] = await sql`select count(*)::int as vids from media.videos where artist_id = ${artistId} and status = 'published' and visibility = 'public' and removed_at is null`
  const subscribed = viewer && c ? (await sql`select 1 from media.subscriptions where user_id = ${viewer.id} and artist_id = ${artistId}`).length > 0 : false
  return {
    artistId, name: a.name, city: a.city, country: a.country,
    needsVerification: a.status !== 'verified', // the archive's own verification state travels with the channel
    about: c?.about ?? null, claimed: !!c?.owner_account_id, subscribers: subs, videos: vids, subscribed,
    isOwner: !!(viewer && c && Number(c.owner_account_id) === viewer.id),
  }
}

export const OwnerInput = z.object({ username: z.string().trim().toLowerCase().min(3), trusted: z.boolean().optional() })
/** Admin: hand a channel to an account (after verifying an artist claim). */
export async function setChannelOwner(sql: Sql, artistId: string, raw: unknown) {
  const i = OwnerInput.parse(raw)
  await ensureArtist(sql, artistId)
  const [u] = await sql`select id from accounts.users where lower(username) = ${i.username}`
  if (!u) throw new HttpError(404, 'No account with that username')
  await sql`insert into media.channels (artist_id, owner_account_id, trusted) values (${artistId}, ${u.id}, ${i.trusted ?? false})
            on conflict (artist_id) do update set owner_account_id = excluded.owner_account_id, trusted = coalesce(${i.trusted ?? null}, media.channels.trusted)`
  await audit(sql, 'channel.owner', { artistId, accountId: Number(u.id), trusted: i.trusted ?? null })
  return { artistId, ownerAccountId: Number(u.id) }
}

export async function setAbout(sql: Sql, user: User, artistId: string, about: unknown) {
  await requireOwner(sql, user, artistId)
  const text = z.string().trim().max(2000).parse(about)
  await sql`update media.channels set about = ${text} where artist_id = ${artistId}`
  return { ok: true }
}

export async function myChannels(sql: Sql, user: User) {
  return sql`select c.artist_id, a.name, c.trusted from media.channels c join data.artists a on a.id = c.artist_id where c.owner_account_id = ${user.id}`
}
