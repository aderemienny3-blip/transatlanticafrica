# Transatlantic video platform

Your own YouTube-style platform, with your rules built in: nothing is public without cleared rights and artist consent.

## What viewers get
- `/watch`: newest, trending, most viewed, search, live section. `/watch/[id]`: adaptive-quality player (HLS), captions, resume where you left off, likes, comments with replies, subscribe, playlists, share, report, related videos.
- `/c/[artist]`: channel page. It shows the archive's own verification status, so an unverified artist is labelled "Needs verification".
- `/live/[id]`: live stream with chat. `/account`: sign up and sign in.

## What artists and their teams get (`/studio`)
Upload (progress bar), publish, unpublish, delete, captions in any language (WebVTT), real analytics (views per day, watch hours, likes, comments, subscribers, top videos), go live with OBS, moderate comments on their own videos.

## How it works
```
Browser ──upload──▶ Storage (R2/S3)         ◀── playback (HLS) ── Viewers
   │                    ▲  │
   ▼                    │  ▼
 Website (Vercel) ◀──▶ Postgres ◀──▶ Worker (Docker + ffmpeg): makes 720p/480p/360p/240p streams + thumbnail
                                    Live server (MediaMTX): OBS ──RTMP──▶ HLS, every connection checked by the website
```
Vercel serves the pages and the API. It cannot transcode video, so the **worker runs on a small server**. Files live in **S3-compatible storage**.

## The rules, enforced by the database
- A video or live event cannot be public unless rights are `cleared` **and** the artist has an active consent for that use. Withdrawing consent takes their media offline at once.
- Only the channel owner (an account an admin approved) can upload. New channels are **untrusted**: their videos wait for an editor to clear rights. An admin can mark a channel `trusted` after a few good uploads.
- Sources are never public. Removed videos cannot be re-published. Stream keys are shown once and stored as hashes.
- Comments and chat are rate limited; accounts can be suspended; reports go to a queue.

## Setup
**1. Storage (Cloudflare R2 is a good start; any S3-compatible service works)**
1. Create a bucket. Turn on public access through a custom domain (or R2's public URL while testing).
2. Add CORS so the browser can upload directly:
```json
[{"AllowedOrigins":["https://transatlanticafrica.vercel.app","http://localhost:3000"],"AllowedMethods":["PUT","GET","HEAD"],"AllowedHeaders":["*"],"MaxAgeSeconds":3600}]
```
3. Create an API token with read and write on that bucket.
4. In Vercel, add: `STORAGE_DRIVER=s3`, `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_REGION=auto`, `MEDIA_PUBLIC_BASE_URL`.

**2. Worker (needs Docker on any small server)**
```bash
cp .env.example .env.worker     # fill in DATABASE_URL and the S3_* values
docker compose -f deploy/docker-compose.yml --env-file .env.worker up -d --build
```
The worker watches the database for new uploads. Several workers can run at once.

**3. Live streaming (same server)**
Set `LIVE_AUTH_SECRET` (any long random string) in Vercel and in `.env.worker`; set `LIVE_AUTH_URL=https://YOUR-SITE/api/live/auth?secret=<that secret>`; set `LIVE_HLS_BASE_URL=http://YOUR-SERVER:8888` (put it behind HTTPS before real use) and `LIVE_RTMP_URL=rtmp://YOUR-SERVER:1935` in Vercel.

**4. Local try-out with no cloud at all**
Leave the `S3_*` variables empty. Files go to `.media/`. Run `pnpm dev` in one terminal and `pnpm worker` in another. You need `ffmpeg` installed.

## First channel
1. Make an account at `/account`.
2. Grant yourself a channel (the artist id is in `data/artists.json`, e.g. `positive-black-soul`):
   `PUT /api/admin/channels/<artist-id>` with `{"username":"yourname","trusted":true}` from the admin console. Only trust a channel once you have the artist's written permission.
3. Open `/studio`, upload, wait for Ready, tick the rights box, Publish.

## Not included yet (honest list)
- **Email**: no verification emails or notifications. Add an email service before opening sign-ups to the public.
- **Very large uploads**: one direct upload per file, practical up to a few GB. Multipart resumable upload comes later.
- **Live replays, DVR, adverts, payments, recommendations from watch history, mobile apps**: later.
- **Moderation at scale**: reports and bans exist; automated detection does not. Plan for people to review reports.
- **Law**: hosting user video carries legal duties (takedown notices, child safety, local rules). Have a lawyer review your terms and takedown process before you open uploads to the public.

## Tests
`pnpm backend:test` runs 53 tests, including a real ffmpeg transcode (needs ffmpeg and a throwaway Postgres in `TEST_DATABASE_URL`).
