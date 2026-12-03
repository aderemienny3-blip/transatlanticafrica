#!/usr/bin/env node
// Applies db/migrations/*.sql in order, once each. Safe to run any number of times.
//   DATABASE_URL=... node db/migrate.mjs        (also reads .env.local)
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import postgres from 'postgres';

for (const f of ['.env.local', '.env']) {
  if (!existsSync(f)) continue;
  for (const line of readFileSync(f, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}
const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
if (!url) { console.error('No DATABASE_URL. Add it to .env.local (see .env.example).'); process.exit(1); }

const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {} });
try {
  await sql`create table if not exists public.schema_migrations (name text primary key, checksum text not null, applied_at timestamptz not null default now())`;
  const done = new Map((await sql`select name, checksum from public.schema_migrations`).map((r) => [r.name, r.checksum]));
  const files = readdirSync('db/migrations').filter((f) => f.endsWith('.sql')).sort();
  let applied = 0;
  for (const f of files) {
    const text = readFileSync(`db/migrations/${f}`, 'utf8');
    const sum = createHash('sha256').update(text).digest('hex');
    if (done.has(f)) {
      if (done.get(f) !== sum) { console.error(`STOPPED: ${f} was changed after it was applied. Add a new migration instead of editing an old one.`); process.exit(1); }
      continue;
    }
    await sql.begin(async (tx) => {
      await tx.unsafe(text);
      await tx`insert into public.schema_migrations (name, checksum) values (${f}, ${sum})`;
    });
    console.log('applied', f);
    applied++;
  }
  console.log(applied ? `Done. ${applied} migration(s) applied.` : 'Database is up to date.');
} catch (e) {
  console.error('Migration failed:', e.message);
  process.exitCode = 1;
} finally {
  await sql.end();
}
