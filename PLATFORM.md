# Platform: magazine, artists, video, licensed data

Adds to the backend. Same rules as everywhere else: no invented data, everything sourced, rights before publishing.

## What is new
| Area | Pages | API | What the database enforces |
|---|---|---|---|
| Magazine | `/magazine`, `/magazine/[slug]` | `/api/articles`, `/api/admin/articles` (+ `/review`, `/publish`, `/retract`) | A published article must have 1+ source, a reviewer, a publish date, and the reviewer cannot be the author |
| Corrections | `/corrections` | `/api/corrections`, `/api/admin/corrections` | Corrections can never be edited or deleted; retracting an article writes one automatically |
| Complaints | `/takedown`, `/standards` | `/api/takedowns`, `/api/admin/takedowns` | Rate limited, honeypot, every request logged |
| Artist claims | | `/api/claims`, `/api/admin/claims` | One review per claim |
| Consents | | `/api/admin/consents`, `.../[id]/revoke` | Needs a person, a date and evidence; revoking pulls the artist's video and live offline instantly |
| Video and live | `/watch` | `/api/videos`, `/api/live`, `/api/admin/videos`, `/api/admin/live` | Cannot be public unless rights are `cleared` AND the artist has an active consent for that use |
| Licensed data | | `/api/v1/charts`, `/api/v1/charts/[period]`, `/api/v1/artists`, `/api/admin/api-clients` | No key without a licence reference; key stored as a hash; daily limits; permanent usage log |
| Search | | `/api/search?q=` | Draft artists are returned with `needsVerification: true` |
| Finance | | `/api/admin/finance/simulate` | Simulation only, writes nothing. A real artist needs an active financing consent. Always labelled "not an offer" |
| Signals | | `/api/admin/signals` | Rows from an artist's own export or API now need active `chart-signals` consent. Public `manual` rows (press, shows) do not |

## Install
1. Install the operating system first (`node install-os.mjs`); the standards page reads `os/config.json`.
2. Put `install-platform.mjs` in the project folder and run `node install-platform.mjs`. It backs up any file it replaces into `.backup-platform/`.
3. `pnpm db:migrate` (applies `003_platform.sql`).
4. `pnpm dev` and open `/magazine`, `/watch`, `/standards`, `/corrections`, `/takedown`, `/admin`.

## Everyday jobs (all in `/admin`, API console)
**Publish an article**
1. `POST /api/admin/articles` `{"title","author","bodyMd","sourceUrls":["https://..."],"artistIds":["..."]}`
2. `POST /api/admin/articles/<id>/review` (needs body and a source)
3. A different person: `POST /api/admin/articles/<id>/publish` `{"reviewer":"Name"}`
4. Mistake later: `POST /api/admin/articles/<id>/retract` `{"reason":"..."}` or add `POST /api/admin/corrections`.

**Put a video online**
1. Get written permission. `POST /api/admin/consents` `{"artistId","scope":"video-hosting","grantedBy","grantedOn":"2026-11-28","evidence":"where the signed form is"}`
2. `POST /api/admin/videos` `{"artistId","title","provider":"youtube","providerRef":"<video id>"}`
3. `POST /api/admin/videos/<id>/rights` `{"rights":"cleared"}`, then `.../publish` `{"published":true}`.
If the artist withdraws, `POST /api/admin/consents/<id>/revoke` and it comes down immediately.

**Sell data access**
1. Sign a licence (have a lawyer review the template; see gate G2 in the OS).
2. `POST /api/admin/api-clients` `{"name","contactEmail","licenceRef":"LIC-001","tier":"commercial","dailyLimit":5000}`. Copy the key; it is shown once.
3. The buyer calls `GET /api/v1/charts` with `Authorization: Bearer <key>`.

## What this does not include, on purpose
- **Video hosting and streaming.** Records and gates the rights, and embeds YouTube, Vimeo or Mux. You still need accounts there.
- **Payments and subscriptions.** Substack keeps subscribers and payments. Data-licence invoicing is manual until you have buyers.
- **Legal text.** The standards page uses your own principles. A privacy policy, terms and the data licence need a lawyer. Do not publish a template as final.
- **Artist logins.** Claims are verified by a person. Accounts come once real artists are asking for them.
- **Live artist finance.** Simulation only, locked by gate G3.

## Tests
`pnpm backend:test` runs 29 tests on a real Postgres (set `TEST_DATABASE_URL`; the database is wiped).
