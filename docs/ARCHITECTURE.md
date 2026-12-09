# Architecture: media, data and finance under one roof

Transatlantic Africa is built as **three businesses that share one trusted dataset**, with hard walls between them.

```
                  ┌───────────────────────────────┐
   READERS  ───►  │  EDITORIAL  (archive, magazine)│  independent, public
                  └──────────────┬────────────────┘
                                 │ reads
                  ┌──────────────▼────────────────┐
   LABELS,        │  DATA  (artists, sources,      │  verified, permanent
   BRANDS    ───► │  signals, published charts)    │  charts, licensed out
                  └──────────────┬────────────────┘
                                 │ reads only (never writes a chart)
                  ┌──────────────▼────────────────┐
   ARTISTS   ───► │  FINANCE  (consents, income,   │  private, consent-gated,
   (opt-in)       │  advances)  ← partner capital  │  licensed partner structure
                  └───────────────────────────────┘
```

## The flywheel

1. The **archive** earns trust: every entry is sourced and checked.
2. The **chart** earns authority: a transparent method, a confidence rating on every score.
3. Labels, brands and festivals **pay for the data**.
4. Artists who opt in get **fairer financing**, priced with the same data.
5. Repayment history makes the **data better**, which sharpens the chart.

## The three walls (enforced in `db/schema.sql`, not by policy)

| Wall | How it is enforced |
|---|---|
| Nobody can rewrite chart history | Triggers block UPDATE and DELETE on published charts. Corrections ship as a new methodology version. |
| Editorial never sees finance | The `editorial_rw` role has no access to the `finance` schema. |
| No advance without consent and a licence | Database checks block any status beyond `simulation` without a licence reference, the terms shown, and live written consent. Revoking consent blocks further changes. |

Finance can read data but can never change a chart. That is the firewall that keeps the chart credible: the people
who profit from artists' prices cannot edit the scoreboard.

## Modules in this package

| Path | Purpose |
|---|---|
| `engine/chart/` | Scoring, integrity checks, confidence, history |
| `engine/underwriting/` | Monte Carlo simulators for one advance and a whole book |
| `engine/revenue/` | Five-year revenue and cost scenarios from your own assumptions |
| `db/schema.sql` | Postgres schema with the three walls |
| `app/charts`, `components/charts` | The public chart page |

## Roadmap with gates

A gate is a condition that must be true before the next phase starts. If a gate is not met, do not skip it.

| Phase | What you build | Gate to move on |
|---|---|---|
| 1. Archive (now) | 5 scenes documented, sourced, validated | 100+ verified artist entries; people cite you |
| 2. Chart | Monthly chart with published method; first data partners | 6 consecutive charts; at least one paying data customer |
| 3. Magazine and community | Editor, city correspondents, archive-linked stories | Steady audience; correspondents in 5+ cities |
| 4. Data business | Licences to labels, brands, festivals | Recurring revenue covering core costs |
| 5. Finance pilot | Referral to an existing licensed lender, then a small ring-fenced fund with partner capital | Securities and lending counsel signed off in each country; 15+ artists interviewed; consent flow tested |
| 6. Scale | Institutional debt, more countries | Repayment track record across a full cycle |
| 7. Fan layer (optional) | Points-based fantasy league; regulated products only with licensed partners | Legal review in every market it launches in |

## Kill criteria (decide these now, not later)

- If after 24 months no outside party will pay for chart data, stop building finance.
- If a pilot's collection rate falls below the level your simulator says is break-even, pause lending.
- If the editorial team is ever asked to change a ranking for a commercial reason, that is a reason to walk away from that deal.
