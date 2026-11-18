# Token Launch Radar

A program plus the dashboard it writes. `main.ts` (Node 22, standard library only) reads the
sealed DefiLlama snapshot, prices every protocol that records no token yet, and writes a
ranked board (`board.json`), the dashboard's data (`data.js`), the dashboard itself and its
screenshots into the output directory, finishing with `dossier.json` built by the vendored
make.fun library. The dashboard is a static page — no network, no framework — with a
sortable, filterable board, a detail view per protocol, and a farm plan on every row.

## The valuation model

Implied value is what a token **would** be worth if the protocol's record stayed exactly as
the snapshot holds it. It is not a prediction that a token will be issued.

```
implied value = addressable TVL × category multiple × momentum × seasoning
```

- **Category multiple.** The protocols whose token already trades are the only honest
  yardstick in the snapshot. For each category, take the median of market-cap/TVL across its
  traded members, then shrink it toward the field-wide median (0.169 on this snapshot) with
  a pseudo-count of 6, so a category with one traded member borrows the field's yardstick
  instead of shouting. The result is clamped to [0.01, 2.5]. A category with no traded
  member prices at the field median.
- **Momentum.** The protocol's 7-day TVL change in percent, clamped to [−60, +150], scaled
  by 0.45: a launch prices the trend as well as the level, but one wild week must not rule
  the board. Unreported change is neutral.
- **Seasoning.** How long DefiLlama has tracked the protocol with no token:
  `0.82 + 0.33 × (1 − e^(−age_days/600))`. A protocol that has run for years tokenless is a
  proven product; a three-week one is a promise. Unknown listing dates price at a neutral
  400 days.
- **Addressable TVL (custody).** A wrapped, staked or bridged product, or an exchange's
  reserve tracker, holds other people's assets; a launch token could capture fees on the
  flow, not the float. Such rows — read from the record's own signals: the category, a
  wrapped/staked/staking word, an exchange's name opening the name, or a bare asset ticker
  (WBTC, USDT0) in an asset-product category — are priced on 8% of TVL.

Values are capped at $30B, rounded to whole dollars, and ranked. The board carries all 342
pre-token protocols in this snapshot, including all 40 on the house watchlist; the 416
token-bearing protocols are set aside as the comparables the multiples come from. Nothing in
the model is a list of names: run the program on a different snapshot and it prices that
universe the same way.

- **Implied range.** A point value hides how widely a category's traded members disagree,
  so every row also carries the same arithmetic priced at its category's 25th and 75th
  percentile multiples (shrunk the same way, toward the field's quartiles). The board shows
  the range beside the value; the detail view states it in words.
- **Out-of-sample validation.** The dashboard's validation section reports a five-fold
  holdout the program runs on every build: the 128 traded protocols with a recorded market
  cap above $0 (16 more record $0 or less and cannot be scored on a ratio scale) are dealt
  into five folds by slug order, each fold is priced by a refit on the other four, and the
  errors are pooled. On this snapshot the board's category multiples price a held-out token
  with a typical miss of 4.20× (36.7% within 3×, median prediction 0.88× the recorded cap),
  against 5.29× for a single field-wide multiple (36.7% within 3×, median 0.73×) — the
  categories earn their keep, and the fold-by-fold table is on the page for anyone to check.
- **Estimator trials.** The same folds trial six rival estimators on every build —
  category medians with gentler (3) or stronger (12) shrinkage, geometric means, 15%
  trimmed means, TVL-weighted medians, and a train-fold calibration that rescales each
  fold's predictions by the median actual/predicted ratio of the other folds — and the
  dashboard reports them all. None beats the shipped estimator's 4.20× typical miss on
  this snapshot (gentler shrinkage 4.71×, stronger 4.69×, trimmed means 4.54× with a
  median prediction of 1.87× the actual cap, geometric means 5.56×, TVL-weighted medians
  6.27×, calibration 4.91× with a thinner within-3× share, 35.2% against 36.7%), so the
  board's centre and weight are a measured result, not a preference. The calibration had
  looked better in an earlier offline estimate (4.17×); implemented in the build, where
  anyone can check it, it measures worse, and it is not adopted — the in-build number is
  the one the dashboard prints.
- **Per-category reliability.** The held-out predictions are also pooled by category, so
  the page states which yardsticks are firm and which are thin: on this snapshot RWA
  prices best (typical miss 2.32×, 66.7% within 3×) and Lending worst (7.19×), with
  Liquid Staking systematically overpriced out of sample (median prediction 2.48× the
  recorded cap). A category that prices its traded members loosely prices its pre-token
  members loosely too — its rows' implied ranges are wide for the same reason.
- **Momentum ablation.** The multiples holdout prices levels, not trends, so the momentum
  factor is ablated separately on the same folds: repricing the held-out tokens with
  momentum applied moves the typical miss from 4.20× to 4.30× — no gain on tokens that
  already trade, whose prices already carry their trend. Momentum stays in the model for
  the stated reason (a launch prices the trend as well as the level), with its measured
  effect printed rather than assumed.
- **Detail-view drill-down.** Each protocol's page shows the derivation as a waterfall —
  the running dollar value after the custody haircut, the multiple, momentum and
  seasoning — and a sensitivity table that reruns the arithmetic with one input changed
  at a time (momentum or seasoning set to 1, the field median in place of the category
  multiple, the category's quartile multiples, the custody share doubled or halved), so a
  reader can see exactly which assumption a value hangs on.
- **Confidence grades.** Every row is graded A–D by one stated rule, computed at build
  time from the same holdout: the category's typical miss earns up to 2 points, the
  number of traded members behind its multiple up to 1 (and loses points when there are
  almost none), and the width of its traded spread up to 1. On this snapshot the board
  grades 16 rows A (firm), 116 B, 133 C and 77 D (speculative) — the largest names sit at
  C, honestly, because their category has a single traded member and the holdout never
  scored it, so their grades read the pooled record (4.20×) and say so. The board is
  sortable by grade, and the detail view shows each row's evidence and the full rule.
- **Overshoot flags.** A category whose held-out predictions ran at a median of 1.5× the
  recorded caps or more has systematically overpriced its traded members; its pre-token
  rows are flagged in the detail view. Eight categories trip the flag on this snapshot —
  Staking Pool most extremely (median 146.97×, on only two held out, which the flag's
  wording states) — covering 80 of the 342 rows.
- **What would change this rank.** The detail view also runs the model backwards: the
  category multiple at which the row would pass the row above it, and the multiple at
  which the row below would catch it, each translated into the TVL that would do the
  same job at the multiple it actually carries — or a plain statement that no multiple
  inside the model's own cap, or no value under its ceiling, could move it.
- **Findings, changelog, exports.** The dashboard leads with a findings strip computed
  from the holdout (the firmest and thinnest yardsticks, the overshoot census, the
  board's own grade distribution), carries a methodology changelog in the validation
  section that marks every design choice Measured or Judgement with its evidence, and
  exports the currently filtered board as CSV or JSON. In the detail view the farm plan
  now sits directly under the headline numbers, ahead of the sensitivity analysis.

## Farm plans

Every row carries five concrete steps generated from its own record: a setup sized to its
main chain's real fee level, two core actions specific to what its category actually does
(supply and borrow for lending, stake and hold the receipt for staking, bridge two routes
for bridges…), a momentum-, drift- or second-chain step drawn from its own figures, and a
stay-eligible step that ends by judging any launch against the board's implied value. Each
step states what it costs and how long it takes.

## Running it

```
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <path-to-snapshot.json>
```

The program is deterministic: two runs on the same snapshot write the same bytes.
