# What the kit found in your current data (2026-11-21)

Run against `aderemienny3-blip/transatlanticafrica` (14 artists, 10 scenes, 8 timeline entries, 2 diaspora links).

## What the site would show once the stats are computed honestly

| | Marked in your data files | Computed by the kit |
|---|---|---|
| Cities documented | 5 | **1** (Dakar) |
| Verified artists | 6 | **4** (Nasty C and Octopizzo are marked verified but have only 1 source) |
| Scenes in progress | n/a | 5 (Accra, Lagos, Johannesburg, Nairobi, Luanda) |
| Scenes locked | n/a | 4 (Abidjan, Kinshasa, Maputo, Dar es Salaam) |
| Completion | n/a | 10% |

Accra, Lagos, Johannesburg and Nairobi are marked `documented` in `scenes.json` but each has only 2 sourced artists.
Add one more sourced artist to each and they flip to documented automatically.

## 7 errors to fix (the build check fails until these are done)

**Marked verified without enough evidence (fix = add a second outlet, or change status to "draft"):**
- Nasty C: 1 source (okayafrica.com)
- Octopizzo: 1 source (bbc.co.uk)

**Timeline entries with no source (fix = `pnpm data:quarantine --write`, which moves them to `data/drafts/`):**
- 1994 Reggie Rockstone returns to Ghana
- 2010 Olamide releases Eni Duro
- 2020 Nasty C records Lost Files in Johannesburg

Re-add each to `timeline.json` once you have a real source for it.

## Warnings worth acting on

- **Verified artists with no languages:** Reggie Rockstone, Nasty C, Octopizzo. Add only if a source confirms it.
- **Sarkodie** has no `city` or `sceneCity`, so he can't attach to any scene and won't count toward Accra. Fill `sceneCity`.
- **Several drafts have `city: null`** (Nix, Xuman, Fou Malade, M.anifest). `sceneCity` covers them, but fill `city` when a source says where they're from.
- **Non-https sources:** Reggie Rockstone, Kalamashaka, Accra scene. Swap to https where the site supports it.
- **Single-outlet "verified" timeline and diaspora entries.** All rest on one RFI page (rfi.fr). Add a second outlet to each over time.
- **Draft scenes** (Abidjan, Kinshasa, Maputo, Dar es Salaam) only have an OpenStreetMap link. That's fine as a map pin, and the kit shows them as locked.

## Not data, but worth knowing

Your stylesheet uses very small text (7px to 9px in `DM Mono`) in many places: panel labels, timeline labels, footer.
That is below comfortable reading size on most screens. The HUD components use 10 to 12px. When you have time, raise the
smallest sizes in `app/globals.css` to at least 10px.
