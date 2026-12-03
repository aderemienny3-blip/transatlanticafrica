# Set up the backend, in order

You do not need all of this at once. Stop after any step; the site still works.

## Step 1. Put the code in your project (2 minutes)
```powershell
Copy-Item "$HOME\Downloads\install-backend-all.mjs" .
node install-backend-all.mjs
pnpm add postgres zod hls.js @aws-sdk/client-s3 @aws-sdk/s3-request-presigner
pnpm add -D tsx
```

## Step 2. Database (5 minutes)
1. Vercel dashboard > your project > **Storage** > **Create Database** > **Neon**. This adds `DATABASE_URL` for you.
2. Vercel > **Settings** > **Environment Variables** > add `ADMIN_TOKEN` (24+ random characters: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`).
3. Bring them to your computer: `vercel env pull .env.local` (or paste both lines into `.env.local`).
4. Create the tables: `pnpm db:migrate`

## Step 3. Try it locally (2 minutes)
```powershell
pnpm dev
```
Open `/submit`, `/admin` (paste your token), `/magazine`, `/watch`, `/account`, `/studio`.

## Step 4. Ship
```powershell
node ship.mjs "Add backend, platform and video"
```
Then merge the pull request. Run `pnpm db:migrate` against production once (with the production `DATABASE_URL`).

## Step 5. Video (only when you are ready for it)
Follow `VIDEO.md` (storage bucket, worker, live). Everything else works without it.

## If something fails
Copy the whole error into the chat. Nothing here changes your live site until you merge into `main`.
