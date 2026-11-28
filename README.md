# Token Launch Radar

A program plus the dashboard it writes. `main.ts` (Node 22, standard library only) reads the
sealed DefiLlama snapshot, prices every protocol that records no token yet, and writes a
ranked board (`board.json`), the dashboard's data (`data.js`), the dashboard itself and its
screenshots into the output directory, finishing with `dossier.json` built by the vendored
make.fun library. The dashboard is a static page — no network, no framework — with a
sortable, filterable board, a detail view per protocol, a farm plan on every row, and the
out-of-sample evidence for the model printed on the page itself.

## The valuation model

Implied value is an expected value, not a prediction: what a protocol's token would be
worth if it launched into the record the snapshot already holds, weighted by the odds that
a protocol with its record records a token at all.

```
implied value = launch value × token odds
```

- **Launch value — a size curve.** The protocols whose token already trades are the only
  honest yardstick in the snapshot. On the 83 traded tokens with a usable cap (at least
  $1M) and a listing date, log market cap is fitted on log TVL: a token launching at $100M
  of TVL is worth $23.3M on this snapshot, and value grows as TVL to the power 0.389 ± 0.086
  (the standard error and every row's rank range come from 200 bootstrap refits). A dollar
  in a big pool prices a thinner slice than a dollar in a small one; the curve, not a
  multiple, is what carries that.
- **Token odds — a logit on the peers' record.** Of the 645 protocols DefiLlama has dated,
  327 record a token. A logistic regression reads a protocol's years listed, its category's
  own token share, its size, its 7-day growth and its chain count against that record. The
  odds are the peers' record read against the protocol's own figures — not a forecast and
  not a calendar.
- **Every term is gated by two blind tests.** Nothing enters either model by hand. Each
  candidate term, added in a stated order, had to lower the out-of-sample miss in both
  tests at once — leave-one-out and walk-forward (expanding window: earlier-listed tokens
  price later-listed ones) for the launch value; ten-fold and walk-forward Brier scores for
  the odds — with a negative control (another row's 7-day growth) that must not help, and
  does not. The dashboard prints both ladders in full, kept terms and rejected ones alike.
  On this snapshot the size curve survives (typical miss ×2.57 leave-one-out, ×2.43
  walk-forward, against ×3.67 / ×4.22 for a flat cap/TVL multiple), and so do all five odds
  terms (Brier 0.192 ten-fold against 0.250 for the base rate). The category and family
  effects improved leave-one-out and failed walk-forward, so they are not in the launch
  value: what a protocol does moves whether it launches, on this record — not what the
  token is worth. Growth and age likewise enter only through the odds.
- **The range, and its honesty.** Each row's range is the launch value spread by the
  traded residuals' quartiles (P25–P75), times the same odds. The page prints how often
  real caps actually fell inside the printed ranges on the blind tests: within ×3 for 59%
  (leave-one-out) and 60% (walk-forward) of traded tokens; inside P25–P75 for 49% and 55%
  against the 50% the range states; inside P10–P90 for 78% and 79% against a stated 80%.
  The odds are checked the same way, band by band: among peers listed 3+ years, 79% record
  a token and the model's mean odds for the band are 73%.
- **The ledger.** Custody products are accounted, not ranked: a launch token of a bridge,
  a liquid-staking protocol, an exchange tracker, or a wrapped or versioned copy would
  price someone else's asset. The dashboard's ledger places all 758 snapshot protocols in
  exactly one group — 203 ranked, 110 traded yardsticks, 306 recording a token with no
  usable cap, and 139 custody outs (44 bridges, 43 liquid staking, 42 exchange custody,
  10 versioned or wrapped) — and the page recomputes the board's checksum, totals, launch
  values and implied values in the browser and ticks them off. All 40 watchlist protocols
  are ranked. Nothing in the model is a list of names: run the program on a different
  snapshot and it prices that universe the same way.
- **Rank ranges.** Each row's rank carries the P25–P75 of its rank across the 200
  bootstrap refits of both models, so a rank that rests on a knife-edge says so.

## Verdicts and farm plans

Every row carries a five-step farm plan generated from its own record — a setup on its main
chain, two core actions specific to what its category actually does (supply and borrow for
lending, vault-and-hold for yield, shield and transfer for privacy…), a momentum-, drift-
or second-chain step drawn from its own figures, and a stay-eligible step — and each step
carries its cost in network fees over the horizon and the reader's time. The plan's totals
price the row's verdict under one stated scenario — a $5,000 ticket, 8% of the token to
farmers, 12 weeks, capital charged at a 5% T-Bill rate:

```
expected drop − plan fees − capital charge = net, and net per hour
```

A row is **Farm** when the net clears $25 an hour, **Marginal** when it merely clears zero,
and **Skip** otherwise. On this snapshot: 30 Farm, 48 Marginal, 125 Skip — most rows are
not worth a $5,000 ticket's hours, and the board says so on its face. The dashboard's
scenario controls reprice every verdict live under a different ticket, drop share or
horizon.

## Running it

```
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <path-to-snapshot.json>
```

The program is deterministic: two runs on the same snapshot write the same bytes.
