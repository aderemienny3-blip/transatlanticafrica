# Transatlantic Africa data kit

Scripts that enforce your sourcing rules automatically, plus GTA-style HUD components that make
"not researched yet" feel like part of the game (locked areas) instead of a gap.
Built against your real `data/` files (artists, scenes, timeline, diaspora). Needs Node 18+, no npm packages.

**Start with `DATA-AUDIT.md`. It lists what the kit found in your current data.**

## Install (10 minutes)

1. Unzip into the root of your repo (next to `package.json`). Nothing existing is overwritten.
2. Open `package.scripts.json` and copy its scripts into your `package.json` (replace `dev` and `build`).
3. Append `gitignore.append.txt` to your `.gitignore`.
4. In the VS Code terminal run:
   ```bash
   pnpm data:validate     # shows what breaks the rules
   pnpm data:quarantine   # dry run: unsourced timeline entries that would move to drafts
   pnpm data:stats        # generates data/generated/*.json
   ```
5. Optional: block bad commits locally with `git config core.hooksPath .githooks`.
6. Commit and push. GitHub Actions then validates every push and checks links every Monday.

## What each script does

| Command | What it does |
|---|---|
| `pnpm data:validate` | Fails when data breaks the rules (below). `data:strict` also fails on warnings. |
| `pnpm data:stats` | Writes `data/generated/stats.json`, `cities.json`, `public-timeline.json`. Hero numbers come from here. |
| `pnpm data:links` | Finds dead pages, including articles that silently redirect to a homepage. Writes `link-report.json`. |
| `pnpm data:new -- artist "Name" --city Lagos --country Nigeria` | Blank draft that copies your real field shape. Goes to `data/drafts/`. |
| `pnpm data:quarantine` | Moves unsourced timeline entries into `data/drafts/` (add `--write` to apply). |

All rules live in `CONFIG` at the top of `scripts/lib/shared.mjs`.

## The rules

**Errors (fail the check):**
- Every entry has a valid `status`, a `lastChecked` date and `sources` with titles and valid URLs.
  Statuses: artists, timeline and diaspora use `verified` or `draft`; scenes use `documented` or `draft`.
- `verified` needs 2+ sources from 2 different outlets (`musique.rfi.fr` and `www.rfi.fr` are one outlet)
  and at least one non-streaming source. Verified artists also need a bio and a city or sceneCity.
- Every timeline entry needs a real source. OpenStreetMap links don't count as evidence.
- No leftover mock text ("A city finds its voice", "TBD", "placeholder"), no duplicates, no invalid coordinates.

**Warnings:** `lastChecked` older than 90 days; single-outlet "verified" timeline or diaspora entries;
a scene marked `documented` without enough sourced artists; verified artists with no languages; non-https sources.

## How the numbers are decided (so the hero can't overstate)

- **Documented city** = sourced scene (not just a map link) **and** 3+ sourced artists. Change in `CONFIG.minArtistsForDocumented`.
- **In progress** = some real sourcing but below that bar. **Locked** = nothing sourced.
- **Verified artists** counts only artists that really meet the verified rules, not whatever the `status` field says.
  `markedVerifiedButFailing` in `stats.json` shows how many are marked verified but don't qualify.
- **Sources cited** = unique evidence URLs, map references excluded.
- The public timeline only includes sourced entries.

## The GTA layer (`components/gta/`)

| Piece | GTA idea | What it does |
|---|---|---|
| `CompletionHud` | Completion % screen | Segmented meter + documented / verified / sources counts, with the rule written under it |
| `DistrictBanner` | Zone name sliding in | Shows city + country + state when a marker is selected, then fades |
| `LockedScenePanel` | Locked area | Honest empty state: no invented content, "Suggest a source" button |
| `SourceStars` | Wanted level | 1 to 5 stars = number of independent outlets backing an entry |
| `StatusBadge` | | "Verified" or "Needs verification" |
| `gta-hud.css` | | Matches your theme (lime `#d5ff00`). Locked pins go grey and square, in-progress pins amber and dashed, documented pins glow and pulse. Respects reduced motion. |

Copy `components/gta` into `components/` (it's already there in the zip). Import the CSS once in `app/layout.tsx`:
`import '@/components/gta/gta-hud.css'`.
Add `"resolveJsonModule": true` to `tsconfig.json` if it isn't set, and run `pnpm data:stats` once so the
generated files exist.

### Wiring (do this in VS Code, or paste the prompt to your AI tool)

```
Wire the components in components/gta/ into the site. Do not add, invent or edit any content in /data.
1. Import components/gta/gta-hud.css once in app/layout.tsx.
2. In components/hip-hop-atlas.tsx, replace every hardcoded or derived stat (hero counts, "10 city
   records", scene counts) with values from data/generated/stats.json. Render <CompletionHud stats={stats} />
   near the hero.
3. Build the map markers and the language filter from data/generated/cities.json. Put
   data-gta-marker={city.state} on each .city-marker button.
4. When a city is selected, render <DistrictBanner> inside .map-frame. Show the full scene panel only when
   state === 'documented'; otherwise show <LockedScenePanel city={city} submitHref="/about-method" />.
5. Build the timeline from data/generated/public-timeline.json only.
6. On artist rows and panels show <StatusBadge status={a.status} /> and <SourceStars sources={a.sources} />.
```

## Weekly routine

1. Pick a city. `pnpm data:new -- artist ...`, fill from 2+ real outlets, move into `data/artists.json`.
2. `pnpm data:validate`, fix anything red, commit.
3. Watch the completion % move.
