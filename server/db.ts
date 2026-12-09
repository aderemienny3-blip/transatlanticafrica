import postgres from 'postgres'
import { getDatabaseUrl } from './env'

export type Sql = postgres.Sql

let client: Sql | null = null

/** One shared connection pool per server instance. `prepare: false` is required for pooled Neon/pgbouncer URLs. */
export function db(): Sql {
  if (!client) {
    client = postgres(getDatabaseUrl(), { max: 5, prepare: false, idle_timeout: 20, connect_timeout: 10, onnotice: () => {} })
  }
  return client
}

/** Tests inject their own client. */
export function setDb(c: Sql | null) {
  client = c
}
