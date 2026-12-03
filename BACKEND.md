# Backend

Real server code inside your Next.js app (runs on Vercel). Postgres holds the live data; git keeps the archive.

## What it does
| Piece | Where |
|---|---|
| Migrations (schema, immutable charts, submissions, audit log) | `db/migrations/`, run by `pnpm db:migrate` |
| Public API | `GET /api/health`, `/api/stats`, `/api/artists`, `/api/charts`, `/api/charts/2026-10`, `POST /api/submissions` |
| Admin API (Bearer `ADMIN_TOKEN`) | `/api/admin/submissions`, `.../[id]` (PATCH), `.../[id]/draft`, `/api/admin/signals` (CSV import), `/api/admin/charts/preview`, `/api/admin/charts/publish`, `/api/admin/sync-artists`, `/api/admin/log` |
| Pages | `/submit` (public form), `/admin` (review, import, publish), `/charts` (published chart from the database, falls back to the built file) |
| Tests | `tests/backend.test.ts`: 13 tests against real Postgres |

## Rules the code enforces
- Submissions are a research queue only. Nothing is published from them. "Get draft JSON" gives a `draft` entry that still needs two independent outlets.
- Spam control: hidden field, max 5 per hour per hashed IP, duplicate check, sources required, only http(s) links.
- Signal CSVs are validated by the chart engine; unknown artists and `synthetic` rows are rejected; the import is all or nothing and logged with a file hash.
- A published chart is permanent (database triggers block edits and deletes), and a period can be published once per methodology version. Synthetic charts are refused.

## Setup (one time)
1. Install packages:
   ```powershell
   pnpm add postgres zod
   pnpm add -D tsx
   ```
2. Merge the scripts: add `db:migrate` and `backend:test` from `package.scripts.backend.json` into `package.json`.
3. Vercel dashboard > your project > **Storage** > **Create Database** > **Neon** > connect to the project. This adds `DATABASE_URL`.
4. Vercel > Settings > **Environment Variables** > add `ADMIN_TOKEN` (generate one with the command in `.env.example`). Apply to Production and Preview.
5. Get the variables onto your computer: `vercel env pull .env.local` (or paste `DATABASE_URL` and `ADMIN_TOKEN` into `.env.local` by hand).
6. Create the tables:
   ```powershell
   pnpm db:migrate
   ```
7. Run locally: `pnpm dev`, open `/submit`, then `/admin` and paste your token.
8. Ship with `node ship.mjs "Add backend"`, then merge the PR. Run `pnpm db:migrate` again any time a new migration is added.

## Making the first real chart
1. Put real signals in a CSV (columns in `examples/signals-template.csv`).
2. `/admin` > Import a signal CSV (fix any listed errors) > Preview > Publish.

## Local test (optional, needs a throwaway Postgres)
`TEST_DATABASE_URL=postgres://... pnpm backend:test` (it wipes that database).
