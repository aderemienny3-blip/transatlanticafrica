# Transatlantic Africa operating system

The company's rules, goals, roles and checks, written as code and run against your real data. Every number comes from
`data/generated/stats.json`, `data/charts/history/`, `data/signals/` or the database. If something cannot be measured it
shows as **no data**. It is never guessed.

## The six parts
| File | What it is |
|---|---|
| `os/config.json` | Mission, principles, units, rituals (cadence) and the four **stage gates** |
| `os/okrs.json` | This quarter's objectives; targets are goals, actuals are measured |
| `os/roles.json` | Who decides and approves what, and the editorial/finance firewall |
| `os/risks.json` | Risk register with owner, score and a review date |
| `os/attestations.json` | Things only a human can confirm (legal opinions, data permission), each with a name, date and evidence |
| `os/decisions/` | One short record per decision, so nobody re-argues the past |

## The four stage gates
- **G0 Credible archive.** 5 documented cities, 25 verified artists, zero broken verifications, 60 sources.
- **G1 First real chart.** A real published chart, no synthetic data live, written permission for the signal data.
- **G2 Data product.** 6 consecutive monthly charts, a lawyer-reviewed data licence, 3 buyer conversations.
- **G3 Artist finance (live).** Legal opinion, reviewed consent forms, independent firewall audit, regulator position.

A gate cannot pass until the one before it has. `finance.liveEnabled` in `config.json` stays `false`, and
`pnpm os:check` **fails the build** if anyone switches it on before G3 passes. Edit the thresholds to suit you; the
validator keeps the files consistent.

## Install
1. Unzip into the project root: `Expand-Archive -Force "$HOME\Downloads\transatlantic-africa-os.zip" -DestinationPath .`
2. Add the scripts from `package.scripts.os.json` to `package.json`.
3. Run:
```powershell
pnpm os:check
pnpm os:status
```
`.github/workflows/os-check.yml` runs the check on every pull request.

## Daily use
```powershell
pnpm os:status                # top 3 priorities, gates, objectives
pnpm os:cadence               # what is due today
pnpm os:review                # every Monday: writes os/reviews/2026-W49.md and a metrics snapshot
pnpm os:decision "Title"      # write down a decision
pnpm os:risks                 # risks, highest first
pnpm os:attest signal-data-rights --by "Your Name" --evidence "link or file" --note "Artist X export"
```
With `DATABASE_URL` in `.env.local` the OS also counts submissions and charts published in the database
(add `--no-db` to skip). Commit `os/reviews/`, `os/snapshots/` and `os/attestations.json`: they are your company memory.

## Tests
`pnpm os:test` runs 14 tests: unknown data never passes, gates lock in order, attestations expire, the finance lock,
and the consistency checks.
