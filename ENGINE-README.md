# Transatlantic Africa engine

The code for the full model: an archive that earns trust, a chart that earns authority, a data business that earns
revenue, and a consent-gated finance layer that stays firewalled from the editorial side.

> **Install the first kit (data kit) before this one.** The build scripts below call `scripts/compute-stats.mjs` from it.

**Nothing here lends money, collects money or publishes made-up data.** The underwriting code is a planning
simulator. The chart refuses sample data unless you opt in. Read `docs/LEGAL-QUESTIONS.md` before any finance step.

## What is in the box

| Part | Where | What it does |
|---|---|---|
| Chart engine | `engine/chart/` | Scores artists monthly from signal CSVs, flags manipulation, rates confidence, keeps permanent history |
| Chart page | `app/charts/`, `components/charts/` | Public page at `/charts` with a score breakdown per artist and the method written out |
| Underwriting simulator | `engine/underwriting/` | Monte Carlo for one advance (chance of repayment, loss, best size, what moves it) and for a whole book with shared shocks |
| Revenue model | `engine/revenue/` | Five-year revenue, cost and cash scenarios from your own assumptions, saved as CSV |
| Database | `db/schema.sql` | Postgres design with three enforced walls (see `docs/ARCHITECTURE.md`) |
| Docs | `docs/` | Architecture and roadmap, questions for lawyers, chart methodology |

## Install

1. Unzip into the root of your repo (next to `package.json`). Nothing existing is overwritten.
   - PowerShell: `Expand-Archive "$HOME\Downloads\transatlantic-africa-engine.zip" -DestinationPath .`
   - Mac, Linux, Git Bash: `unzip ~/Downloads/transatlantic-africa-engine.zip`
2. Open `package.scripts.engine.json` and copy its scripts into your `package.json`. Replace the `dev` and `build`
   lines from the first kit with these (they add the chart step).
3. Append `gitignore.engine.append.txt` to `.gitignore`.
4. Make sure `tsconfig.json` has `"resolveJsonModule": true` (your repo already does).

## Try everything in five minutes (all with made-up data)

```bash
pnpm engine:test          # 24 tests of the chart and the simulators
pnpm chart:demo           # builds a demo chart from synthetic data, prints the top 10
pnpm sim:advance          # one advance: repayment chance, loss chance, best size, sensitivity
pnpm sim:fund             # a 20-advance book under normal conditions
pnpm sim:fund:stress      # the same book with a currency slide and weak collections
pnpm model:revenue        # five-year revenue scenarios, saved to revenue-model-output.csv
```

Read the output of `sim:fund` next to `sim:fund:stress`. The same book goes from a healthy return to losing capital
in almost every run. That gap is the reason for the consent gates, the caps in the schema, and the cautious roadmap.

## Making a real chart

1. Get real signals (see `docs/CHART-METHODOLOGY.md`, "Where the data comes from").
2. Copy `examples/signals-template.csv` into `data/signals/2026-11.csv` and fill it in. Use the artist `id` from `data/artists.json`.
3. `pnpm chart` builds it. Fix any errors it prints (it tells you the line number).
4. Check the output, then `pnpm chart:publish` and commit `data/charts/history/`. Published charts are permanent.

With no signal files the page shows an honest "no chart yet" state, and the site build never breaks.

## Show the chart page on the site

Open `/charts` locally with `pnpm dev`. To add it to the navigation, paste this into your AI tool:

```
Add a "CHART" link to the main navigation in components/hip-hop-atlas.tsx that goes to /charts, styled like
the existing nav links. Do not change anything else.
```

## The database (optional until you have users)

`db/schema.sql` runs on any Postgres 15+ (Supabase, Neon). To test it locally without installing anything:

```bash
pnpm add -D @electric-sql/pglite
node db/test-schema.mjs     # 28 checks: chart immutability, role firewall, consent gate
```

## Use the build checks

Once `pnpm data:validate` passes (first kit), you can make bad data impossible to ship by adding it to `build`:
`"build": "node scripts/validate-data.mjs && node scripts/compute-stats.mjs && node engine/chart/compute-chart.mjs && next build"`

## Suggested order

1. Finish documenting Dakar and four more scenes (first kit).
2. Collect the first real signal files from artists and managers, with their permission. Publish the first chart.
3. Talk to buyers of the data. Use `pnpm model:revenue` with the numbers they give you.
4. Only then, talk to a securities and lending lawyer with `docs/LEGAL-QUESTIONS.md`.
