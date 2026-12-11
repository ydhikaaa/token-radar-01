# Token Launch Radar

[![make.fun competition](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/ydhikaaa/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/ydhikaaa/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01)

A program plus the dashboard it writes. `main.ts` (Node 22, standard library only) reads the
sealed DefiLlama snapshot, prices every protocol that records no token yet, and writes a
ranked board (`board.json`), the dashboard's data (`data.js`), the dashboard itself and its
screenshots into the output directory, finishing with `dossier.json` built by the vendored
make.fun library. The dashboard is a static page — no network, no framework — with the
out-of-sample evidence printed on the cover, a sortable and filterable board, a detail
dossier beside the board and in full per protocol, and a costed farm plan on every row.

## The valuation model

Implied value is an expected value, not a prediction: what a protocol's token would be
worth if it launched into the record the snapshot already holds, weighted by the odds that
a protocol with its record records a token at all.

```
implied value = launch value × token odds
```

- **Launch value — a size curve on the clean comps.** The yardstick is the 75 traded tokens
  with a usable cap (at least $1M) that are not custody products of someone else's asset —
  a bridge's or liquid-staking token prices the wrapped asset, not a launch. Log market cap
  is fitted on log TVL: a token launching at $100M of TVL is worth $19.7M on this snapshot,
  value grows as TVL to the power 0.293 ± 0.107 (standard error and every row's rank range
  from 200 bootstrap refits), and no launch is priced past the clean comps' own
  80th-percentile cap, $49.3M.
- **Token odds — a logit on the peers' record.** Of the 645 protocols DefiLlama has dated,
  327 record a token. A logistic regression reads years listed (with an age bend), the
  category's and the chains' token shares, size, 7-day growth, chain count, and whether
  another protocol under the same family name already records a token. The odds are the
  peers' record read against a protocol's own figures — not a forecast and not a calendar.

## Every term had to earn its place twice

Each candidate term is added in order and kept only if it lowers the miss in **both** blind
tests — leave-one-out and walk-forward for launch value, ten-fold and walk-forward Brier
for the odds — with a placebo term at the end of each ladder that must not help. On this
snapshot 3 of 8 value terms survive (size curve, the P80 cap, chain count; the category
and family effects are tested and rejected) and 8 of 9 odds terms survive (only the
slug-length placebo is rejected). The family term is the single biggest cut to the odds
error. The full ladders, with every rejection, are printed on the dashboard cover.

Validation, as printed on the cover:

- Launch value: walk-forward typical miss **×1.74** median (mean ×3.38), leave-one-out
  median ×2.64, against ×3.33 for a flat cap/TVL multiple. The printed P25–P75 range held
  57% of real caps walk-forward (it states 50%); P10–P90 held 73% (states 80%).
- Token odds: Brier **0.155** ten-fold and 0.141 walk-forward, AUC **0.859** / 0.855,
  against 0.250 for the peers' base rate. Calibration by age band is printed beside it.

## Protocol accounting — all 758

Every protocol in the snapshot sits in exactly one group, printed on the cover:
**758 = 203 ranked + 416 live-token + 139 set aside.** The ranked 203 split into the
40-protocol watchlist in full, 20 off-list above the $50M floor, and 143 early below it.
The live-token 416 split into 110 priced comps and 306 recorded with no usable cap. The
139 set aside are custody products — bridges (44), liquid staking (43), exchange trackers
(42), versioned or wrapped copies (10) — named on the cover (Binance CEX, OKX, Lido,
LayerZero V2, Bybit, Bitfinex …) and never ranked: a launch token of theirs would price
someone else's asset, and a board ranking traded tokens as pre-token is not a radar.

## The verdicts, priced pro-rata

Each row carries a five-step farm plan with a cost and a time per step, and a verdict under
one stated scenario: a $7,500 ticket, 8% of the token to farmers, 12 weeks, a 6% capital
charge, and a $25/hour hurdle. The expected drop is pro-rata in the protocol's TVL; net is
the drop minus plan fees minus the capital charge, and net per hour divides by the plan's
hours. On this snapshot 33 of 203 rows clear the wage, 19 are marginal and 151 are a skip;
the worst rows are named in a "never farm" strip on the cover, and every row prints its
break-even ticket — the position size at which its plan's hours would pay the hurdle. The
dashboard controls reprice every verdict live under your own ticket, drop share and horizon,
and the board exports to CSV and JSON.

The dashboard also re-checks itself on the cover: board rows recomputed, ranks 1–203 in
order with values never rising, totals and checksum equal to `main.ts`, every implied value
recomputed as launch × odds, watchlist 40 of 40, ledger 758 of 758.

## The audit layer

Round 6 adds a second reading of the finished board in `lib/audit.ts`. It does not
re-price anything: it takes the completed radar and recomputes, from the rows
themselves, the claims the cover makes — the ledger accounting for all 758
protocols exactly once, ranks contiguous and sorted, every implied value equal to
launch value times odds, printed ranges bracketing their point estimates, verdict
arithmetic closing to the cent, Farm rows clearing the stated hurdle and Skip rows
netting zero or less, the watchlist fully ranked, and both models beating their
blind-test baselines. Fifteen named checks, each with its numbers attached, land in
`audit.json` beside `board.json`; a failed check is reported by name rather than
smoothed over. Building the audit caught a real defect: three rows carried
bootstrap rank ranges sitting wholly beside the rank they described, so the ranges
now widen to bracket their own rank.

The audit also prints what the cover cannot fit: column summaries for implied
value, launch value, odds, TVL and net per hour; how much of the headline value
the top 1, 3, 5, 10, 25 and 50 rows carry (the top 10 hold 17%); the odds
distribution in fixed buckets; median range width and rank span; implied value and
verdicts by category; and a sensitivity table re-pricing every verdict at ticket
sizes from $1,000 to $100,000. That table is the honest caveat to the Farm list:
at a $1,000 ticket no row clears the $25/hour hurdle, because the plan hours are
fixed while the expected drop scales with the ticket. The stated $7,500 scenario
is where 33 rows clear it, and the dashboard reprices live under your own numbers.

## Run it

```
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts --input <kit>/input/snapshot.json
```

Node 22, standard library only; the output is deterministic byte for byte. The dashboard
opens from `out/dashboard/index.html` with `out/data.js` beside it.

MIT licensed. Built for the make.fun token-radar-01 bounty.
