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
