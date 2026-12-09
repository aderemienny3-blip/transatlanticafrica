# Chart methodology (version 1.0.0)

The rules live in `engine/chart/methodology.json`. Change a number there and the version must change too, because
published charts are permanent and must always be reproducible from the rules they were built with.

## What goes into a score

| Component | Weight | What it measures |
|---|---|---|
| Reach | 40% | Plays and views per platform, ranked against other artists on the same platform, weighted by platform (Audiomack 25%, Boomplay 20%, Spotify 20%, YouTube 20%, Apple Music 10%, other 5%) |
| Momentum | 20% | Growth versus last month, ranked. Growth is capped at +300%, and flagged spikes are capped at +100% |
| Live | 15% | Number of shows in the period |
| Press | 10% | Number of press mentions in the period |
| Documentation | 15% | Independent outlets in the archive backing the artist (full marks at 5) |

If no data exists for Live, Press or Momentum in a period, that component is left out and the others are rescaled.
The chart says so in its warnings. It never fills a gap with a guess.

## Confidence

Every artist gets a confidence value from 0 to 1, shown as High, Medium or Low:

- **Source quality:** official exports and APIs count fully; manual entries with evidence 0.6; manual without evidence 0.45.
- **Freshness:** data collected more than 45 days before the chart is built counts 0.6; missing collection date counts 0.8.
- **Coverage:** one platform scores lower than three or more.
- **History:** an artist with no previous month of data is multiplied by 0.85.
- **Copy-paste check:** identical values across three months in a row are flagged and multiplied by 0.7.

An artist needs confidence of at least **0.4** to be ranked. Others are listed as "not ranked" with the reason.

## Integrity checks

- **Spike detection:** growth of +400% or more that is also a statistical outlier against other artists (robust z-score of 3.5 or more) is flagged "under review", and its momentum is capped. With fewer than 5 peers, only growth of +1000% or more triggers the flag.
- **Unknown artists:** signals for artists that are not in the archive are skipped and reported.
- **Synthetic data:** sample rows are refused unless demo mode is on, and a demo chart can never be published.
- **A failed import never publishes:** if the CSV has errors, the site shows "no chart" instead of a half-built one.

## Where the data comes from (legitimate sources only)

1. **Artist or manager exports** from Spotify for Artists, YouTube Studio, Audiomack and Boomplay dashboards, with the artist's written permission. This is the best source for African platforms.
2. **Licensed data providers** (paid APIs such as Chartmetric or Luminate) under their terms.
3. **Manual entries** with an `evidence` reference (a screenshot file name, a press link). They count for less.

Do not scrape platforms in breach of their terms, and do not buy plays or followers data you cannot trace.
Followers are deliberately not an input because they are cheap to fake.

## Signal file format

One CSV per month in `data/signals/`. Start from `examples/signals-template.csv`.

| Column | Meaning |
|---|---|
| `artist_id` | The `id` in `data/artists.json` (or the slug of the name) |
| `platform` | `audiomack`, `boomplay`, `spotify`, `youtube`, `apple_music`, `other` (for `plays`); `any` for shows and press |
| `metric` | `plays` (streams or views), `shows`, `press_mentions` |
| `period` | `YYYY-MM` |
| `value` | A number, zero or more |
| `collection_method` | `official_export`, `api`, `manual` (`synthetic` is for demos only) |
| `evidence` | File name or link that backs the number (required in practice for `manual`) |
| `collected_at` | `YYYY-MM-DD` |

## Publishing

`pnpm chart` builds the chart. `pnpm chart:publish` also saves `data/charts/history/YYYY-MM.json`, which you commit.
Publishing refuses to overwrite an existing month. Next month's chart reads that file to show movement.
