// Typed, validated environment. Read lazily so `next build` never needs secrets.
export interface Env {
  databaseUrl: string
  adminToken: string
  ipSalt: string
}

export class ConfigError extends Error {}

export function getEnv(): Env {
  const databaseUrl = process.env.DATABASE_URL || process.env.POSTGRES_URL || ''
  const adminToken = process.env.ADMIN_TOKEN || ''
  if (!databaseUrl) throw new ConfigError('DATABASE_URL is not set')
  if (adminToken.length < 24) throw new ConfigError('ADMIN_TOKEN must be set and at least 24 characters')
  return { databaseUrl, adminToken, ipSalt: process.env.IP_SALT || adminToken }
}

/** The database URL alone, for the worker, which has no admin token. */
export function getDatabaseUrl(): string {
  const u = process.env.DATABASE_URL || process.env.POSTGRES_URL || ''
  if (!u) throw new ConfigError('DATABASE_URL is not set')
  return u
}
