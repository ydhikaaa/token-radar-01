// Token launch radar: the valuation model, the farm-plan writer and the board builder.
//
// The model in one paragraph. Protocols whose token already trades give the only honest
// yardstick in the snapshot: their market cap over their TVL. For each category we take the
// median of that ratio across the protocols that record a token, shrunk toward the field-wide
// median so a category with two members cannot shout down one with forty. A pre-token
// protocol is then priced as if its token traded at its category's multiple, with three
// adjustments, all from the snapshot's own fields: momentum (its TVL's seven-day change,
// clamped, because a launch prices the trend as well as the level), seasoning (how long
// DefiLlama has tracked it with no token: a protocol that has run for years tokenless is a
// proven product, a three-week one is a promise), and custody (a wrapped, staked or bridged
// product, or an exchange's reserve tracker, holds other people's assets, so a launch token
// could only capture fees on the flow: only a small addressable share of its TVL is priced).
// The result is capped, rounded to whole dollars and ranked. Nothing here is a list of
// names: feed the program a different snapshot and it prices that universe the same way.
//
// Two honesty checks ride along with the board. Each row also carries an implied range: the
// same arithmetic priced at its category's first and third quartile multiples, so the reader
// sees the traded spread the point value sits inside. And the whole fit is validated out of
// sample: the traded protocols are dealt into five folds, each fold is priced by a refit on
// the other four, and the dashboard reports how far those held-out prices landed from the
// market caps the snapshot records — for the category multiples and for one field-wide
// multiple alike, so the reader can see what the categories earn. The same folds pool the
// board estimator's record per category, trial five rival estimators against it, ablate
// the momentum factor and trial a train-fold calibration of the levels, so the model's
// choices are shown as measurements, not preferences. Each row is then graded on that
// record — how firmly its own category's yardstick priced the tokens it was tested on,
// how many traded protocols stand behind its multiple, and how wide its spread runs —
// so a reader can tell a measured number from a hopeful one before acting on either.

export interface Protocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: Protocol[];
  watchlist: string[];
}

export interface BoardRow {
  slug: string;
  name: string;
  rank: number;
  implied_value_usd: number;
  farm_steps: string[];
}

/**
 * How much evidence stands behind one row's number, graded from the validation's own
 * record: the held-out typical miss of the row's category (the pooled record when the
 * holdout could not score the category), how many traded protocols stand behind its
 * multiple, and how wide its category's traded spread runs. The points rule is stated
 * on the dashboard; the grade is a reading of measurements, never a second valuation.
 */
export interface Confidence {
  grade: 'A' | 'B' | 'C' | 'D';
  points: number;
  miss: number; // the typical miss behind the grade: the category's, or the pooled one
  miss_measured: boolean; // false when the category itself went unscored in the holdout
  held_out_n: number; // held-out members of the category that were scored (0 when unmeasured)
  spread: number; // the row's traded-spread width, high over low before the value cap bites
  overshoot: number | null; // the category's held-out median predicted/actual when it runs at 1.5 or over
}

/** One board row plus everything the dashboard shows about it. */
export interface RadarRow extends BoardRow {
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_days: number | null;
  watchlist: boolean;
  base_multiple: number;
  category_live: number;
  category_median: number;
  momentum_factor: number;
  seasoning_factor: number;
  custody: boolean;
  addressable_tvl_usd: number;
  value_low_usd: number;
  value_high_usd: number;
  confidence: Confidence;
  comparables: { name: string; symbol: string | null; mcap_usd: number; tvl_usd: number; ratio: number }[];
}

/** How one estimator priced the held-out protocols of the validation: the summary numbers. */
export interface ValidationScore {
  n: number;
  typical_miss: number;
  within_2x_pct: number;
  within_3x_pct: number;
  median_ratio: number;
}

/** One fold of the out-of-sample check: the multiples were refit without these protocols. */
export interface ValidationFold {
  fold: number;
  held_out: number;
  category: ValidationScore;
  field_only: ValidationScore;
}

/** One category's held-out record under the board's estimator, pooled across the folds. */
export interface ValidationCategory {
  category: string;
  score: ValidationScore;
}

/** One rival estimator trialled on the same folds, so the board's choice is a result, not a taste. */
export interface ValidationAlternative {
  name: string;
  note: string;
  score: ValidationScore;
}

/**
 * The out-of-sample check, run on every build from the snapshot itself. The traded protocols
 * are split into five folds by slug order; each fold in turn is priced by multiples fitted on
 * the other four, so no protocol is ever priced by a multiple its own record helped set. Two
 * estimators are scored: the board's category multiples, and one field-wide multiple for
 * everything. Protocols whose recorded market cap is $0 or less cannot be scored on a ratio
 * scale; they are counted in `excluded` and still inform the board's medians.
 *
 * Four further readings ride on the same folds. The board estimator's held-out predictions
 * are pooled per category, so a reader can see which categories' yardsticks are firm and
 * which are thin. Rival estimators — other centres, other shrinkage weights — are trialled
 * on identical folds and reported whether they win or lose. The board's momentum factor,
 * which the multiples holdout cannot see (it prices levels, not trends), is ablated: the
 * same held-out protocols priced again with momentum applied, so its effect on traded
 * tokens is measured and stated rather than assumed. And a train-fold calibration is
 * trialled: each fold's predictions rescaled by the median prediction error of the other
 * four folds, the honest way to ask whether the board's levels run systematically high
 * or low — reported with its score whether it is adopted or not.
 */
export interface Validation {
  folds: ValidationFold[];
  pooled_category: ValidationScore;
  pooled_field_only: ValidationScore;
  by_category: ValidationCategory[];
  alternatives: ValidationAlternative[];
  momentum_ablation: ValidationScore;
  calibration: ValidationScore;
  scored: number;
  excluded: number;
  traded: number;
}

export interface Radar {
  as_of: string;
  source: string;
  floor_usd: number;
  rows: RadarRow[];
  early_size: number;
  live_size: number;
  watchlist_size: number;
  validation: Validation;
  model: {
    global_median_ratio: number;
    shrink_weight: number;
    custody_share: number;
    value_cap_usd: number;
    multiple_cap: number;
    categories: { category: string; live: number; median_ratio: number; used_multiple: number; used_low: number; used_high: number }[];
  };
}

const SHRINK_WEIGHT = 6; // pseudo-count pulling a thin category's median toward the field's
const MULTIPLE_FLOOR = 0.01;
const MULTIPLE_CAP = 2.5;
const CUSTODY_SHARE = 0.08; // the fee-capture share of custodied TVL a launch token could price
const VALUE_CAP = 30_000_000_000;
const UNKNOWN_AGE_DAYS = 400; // near the field's median tracked age, for a null listed_at

/** Parse and lightly validate the sealed snapshot's JSON. */
export function parseSnapshot(text: string): Snapshot {
  const raw = JSON.parse(text) as Snapshot;
  if (!Array.isArray(raw.protocols) || !Array.isArray(raw.watchlist)) {
    throw new Error('snapshot: protocols and watchlist must be arrays');
  }
  for (const p of raw.protocols) {
    if (typeof p.slug !== 'string' || typeof p.tvl_usd !== 'number') {
      throw new Error(`snapshot: a protocol is missing its slug or TVL`);
    }
  }
  return raw;
}

function median(sorted: number[]): number {
  if (sorted.length === 0) return 0;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** A quantile of a sorted array by linear interpolation between the closest ranks. */
function quantile(sorted: number[], t: number): number {
  if (sorted.length === 0) return 0;
  if (sorted.length === 1) return sorted[0]!;
  const pos = t * (sorted.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return lo === hi ? sorted[lo]! : sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (pos - lo);
}

/** Shrink one category statistic toward the field's, with the model's pseudo-count. */
function shrink(value: number, field: number, n: number): number {
  return (n * value + SHRINK_WEIGHT * field) / (n + SHRINK_WEIGHT);
}

function clamp(x: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, x));
}

/** The exchanges the snapshot's own watchlist rule names; their branded products are custody, not launches. */
const EXCHANGE_PREFIXES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];
/** Categories whose named product is an asset itself, so a bare ticker for a name means the asset, not a brand. */
const ASSET_PRODUCT_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Cross Chain Bridge', 'CDP', 'Restaked BTC']);

/**
 * A wrapped, staked or bridged product of someone else's asset, or an exchange reserve tracker.
 * Read from the record's own signals, the same ones the watchlist rule is built from: the
 * category, a wrapped/staked/staking word in the name, an exchange's name opening the name
 * (Binance Bitcoin, Coinbase Bridge), or — in a category whose product is an asset — a name
 * that is a bare asset ticker (WBTC, USDT0) rather than a protocol brand.
 */
export function isCustody(p: Protocol): boolean {
  if (p.category === 'Canonical Bridge' || p.category === 'CEX') return true;
  if (/\b(wrapped|staked|staking)\b/i.test(p.name)) return true;
  if (EXCHANGE_PREFIXES.some((e) => p.name.startsWith(`${e} `))) return true;
  if (p.category !== null && ASSET_PRODUCT_CATEGORIES.has(p.category) && /^[A-Z0-9]{2,8}$/.test(p.name.trim())) return true;
  return false;
}

/** Whole days between the day DefiLlama began tracking the protocol and the snapshot's day. */
export function ageDays(p: Protocol, asOf: string): number | null {
  if (p.listed_at === null) return null;
  const days = Math.round((Date.parse(asOf) - Date.parse(p.listed_at)) / 86_400_000);
  return Number.isFinite(days) && days >= 0 ? days : null;
}

/** Seven-day TVL momentum as a pricing factor: clamped so one wild week cannot rule the board. */
export function momentumFactor(change7d: number | null): number {
  if (change7d === null) return 1;
  return 1 + 0.45 * (clamp(change7d, -60, 150) / 100);
}

/** Track record with no token: rises smoothly with age and levels off; unknown age is neutral-ish. */
export function seasoningFactor(age: number | null): number {
  const days = age ?? UNKNOWN_AGE_DAYS;
  return 0.82 + 0.33 * (1 - Math.exp(-days / 600));
}

/** Fit the multiples on one list of traded protocols: the board's fit, and each fold's refit. */
function fitMultiples(live: Protocol[]): {
  globalMedian: number;
  byCategory: Map<string, { live: number; medianRatio: number; used: number }>;
} {
  const all = live.map((p) => p.mcap_usd! / p.tvl_usd).sort((a, b) => a - b);
  const globalMedian = median(all);
  const groups = new Map<string, number[]>();
  for (const p of live) {
    const key = p.category ?? '(uncategorised)';
    const arr = groups.get(key) ?? [];
    arr.push(p.mcap_usd! / p.tvl_usd);
    groups.set(key, arr);
  }
  const byCategory = new Map<string, { live: number; medianRatio: number; used: number }>();
  for (const [key, ratios] of groups) {
    ratios.sort((a, b) => a - b);
    const med = median(ratios);
    byCategory.set(key, {
      live: ratios.length,
      medianRatio: med,
      used: clamp(shrink(med, globalMedian, ratios.length), MULTIPLE_FLOOR, MULTIPLE_CAP),
    });
  }
  return { globalMedian, byCategory };
}

/** The category multiples: medians of mcap/TVL over the protocols that record a token. */
export function categoryMultiples(snapshot: Snapshot): {
  globalMedian: number;
  byCategory: Map<string, { live: number; medianRatio: number; used: number }>;
} {
  return fitMultiples(snapshot.protocols.filter((p) => p.mcap_usd !== null && p.tvl_usd > 0));
}

/**
 * The traded spread inside each category: the shrunk first and third quartiles of mcap/TVL.
 * A row's implied range prices it at its category's quartiles instead of its median, so the
 * reader sees how widely the traded members of the category actually disagree.
 */
export function categorySpreads(snapshot: Snapshot): {
  byCategory: Map<string, { low: number; high: number }>;
  field: { low: number; high: number };
} {
  const live = snapshot.protocols.filter((p) => p.mcap_usd !== null && p.tvl_usd > 0);
  const all = live.map((p) => p.mcap_usd! / p.tvl_usd).sort((a, b) => a - b);
  const fieldLow = quantile(all, 0.25);
  const fieldHigh = quantile(all, 0.75);
  const groups = new Map<string, number[]>();
  for (const p of live) {
    const key = p.category ?? '(uncategorised)';
    const arr = groups.get(key) ?? [];
    arr.push(p.mcap_usd! / p.tvl_usd);
    groups.set(key, arr);
  }
  const byCategory = new Map<string, { low: number; high: number }>();
  for (const [key, ratios] of groups) {
    ratios.sort((a, b) => a - b);
    byCategory.set(key, {
      low: clamp(shrink(quantile(ratios, 0.25), fieldLow, ratios.length), MULTIPLE_FLOOR, MULTIPLE_CAP),
      high: clamp(shrink(quantile(ratios, 0.75), fieldHigh, ratios.length), MULTIPLE_FLOOR, MULTIPLE_CAP),
    });
  }
  return { byCategory, field: { low: clamp(fieldLow, MULTIPLE_FLOOR, MULTIPLE_CAP), high: clamp(fieldHigh, MULTIPLE_FLOOR, MULTIPLE_CAP) } };
}

/** The multiple a category prices at; a category with no traded member prices at the field's. */
function multipleFor(
  category: string | null,
  table: ReturnType<typeof categoryMultiples>,
): { multiple: number; live: number; medianRatio: number } {
  const hit = table.byCategory.get(category ?? '(uncategorised)');
  if (hit !== undefined) return { multiple: hit.used, live: hit.live, medianRatio: hit.medianRatio };
  return { multiple: clamp(table.globalMedian, MULTIPLE_FLOOR, MULTIPLE_CAP), live: 0, medianRatio: table.globalMedian };
}

const VALIDATION_FOLDS = 5;

/** Score a set of (predicted, actual) market caps on the ratio scale the model prices on. */
function scorePredictions(pairs: { predicted: number; actual: number }[]): ValidationScore {
  const logErrors = pairs.map((x) => Math.abs(Math.log(x.predicted / x.actual))).sort((a, b) => a - b);
  const ratios = pairs.map((x) => x.predicted / x.actual).sort((a, b) => a - b);
  const within = (factor: number) => pairs.filter((x) => x.predicted / x.actual >= 1 / factor && x.predicted / x.actual <= factor).length;
  return {
    n: pairs.length,
    typical_miss: Math.round(Math.exp(median(logErrors)) * 100) / 100,
    within_2x_pct: Math.round((within(2) / pairs.length) * 1000) / 10,
    within_3x_pct: Math.round((within(3) / pairs.length) * 1000) / 10,
    median_ratio: Math.round(median(ratios) * 100) / 100,
  };
}

type VariantKind = 'geomean' | 'trimmed' | 'tvlmedian';

/**
 * The centre of one category's traded ratios under a rival estimator: a geometric mean
 * (the centre on the log scale the scoring uses), a 15% trimmed mean, or a TVL-weighted
 * median. Ratios of $0 or less carry no log, so the geometric mean reads the positive ones.
 */
function variantCentre(samples: { ratio: number; tvl: number }[], kind: VariantKind): number {
  if (kind === 'geomean') {
    const pos = samples.filter((x) => x.ratio > 0);
    if (pos.length === 0) return 0;
    return Math.exp(pos.reduce((a, x) => a + Math.log(x.ratio), 0) / pos.length);
  }
  if (kind === 'trimmed') {
    const sorted = samples.map((x) => x.ratio).sort((a, b) => a - b);
    const cut = Math.floor(sorted.length * 0.15);
    const core = sorted.slice(cut, sorted.length - cut);
    const use = core.length > 0 ? core : sorted;
    return use.reduce((a, x) => a + x, 0) / use.length;
  }
  const sorted = [...samples].sort((a, b) => a.ratio - b.ratio);
  const total = sorted.reduce((a, x) => a + x.tvl, 0);
  let acc = 0;
  for (const x of sorted) {
    acc += x.tvl;
    if (acc >= total / 2) return x.ratio;
  }
  return sorted[sorted.length - 1]!.ratio;
}

/**
 * Fit one rival estimator on a training list: per-category centres shrunk toward the
 * field's centre of the same kind. The geometric mean shrinks on the log scale with the
 * count of positive ratios; the others shrink arithmetically with the group's size.
 * A median rival is the board's own fit with a different weight, so it reuses fitMultiples'
 * arithmetic through a re-weighted shrink of the same medians.
 */
function fitVariant(
  live: Protocol[],
  kind: VariantKind | 'median',
  weight: number,
): { multiple: (category: string | null) => number } {
  if (kind === 'median') {
    const fit = fitMultiples(live);
    return {
      multiple: (category) => {
        const hit = fit.byCategory.get(category ?? '(uncategorised)');
        if (hit === undefined) return clamp(fit.globalMedian, MULTIPLE_FLOOR, MULTIPLE_CAP);
        return clamp((hit.live * hit.medianRatio + weight * fit.globalMedian) / (hit.live + weight), MULTIPLE_FLOOR, MULTIPLE_CAP);
      },
    };
  }
  const samples = live.map((p) => ({ ratio: p.mcap_usd! / p.tvl_usd, tvl: p.tvl_usd }));
  const field = variantCentre(samples, kind);
  const groups = new Map<string, { ratio: number; tvl: number }[]>();
  for (const p of live) {
    const key = p.category ?? '(uncategorised)';
    const arr = groups.get(key) ?? [];
    arr.push({ ratio: p.mcap_usd! / p.tvl_usd, tvl: p.tvl_usd });
    groups.set(key, arr);
  }
  const table = new Map<string, number>();
  for (const [key, arr] of groups) {
    const centre = variantCentre(arr, kind);
    const n = kind === 'geomean' ? arr.filter((x) => x.ratio > 0).length : arr.length;
    const used =
      kind === 'geomean' && centre > 0 && field > 0
        ? Math.exp((n * Math.log(centre) + weight * Math.log(field)) / (n + weight))
        : (n * centre + weight * field) / (n + weight);
    table.set(key, clamp(used, MULTIPLE_FLOOR, MULTIPLE_CAP));
  }
  const fieldUsed = clamp(field, MULTIPLE_FLOOR, MULTIPLE_CAP);
  return { multiple: (category) => table.get(category ?? '(uncategorised)') ?? fieldUsed };
}

/** The rival estimators the validation trials, each with the claim it makes for itself. */
const VARIANTS: { name: string; note: string; kind: VariantKind | 'median'; weight: number }[] = [
  { name: 'Category medians, gentler shrinkage', note: 'weight 3 instead of 6: thin categories speak louder', kind: 'median', weight: 3 },
  { name: 'Category medians, stronger shrinkage', note: 'weight 12 instead of 6: thin categories borrow more of the field', kind: 'median', weight: 12 },
  { name: 'Category geometric means', note: 'the centre on the log scale the scoring uses, shrunk in log space, weight 6', kind: 'geomean', weight: 6 },
  { name: 'Category trimmed means', note: 'the middle 70% of each category averaged, shrunk toward the field trimmed mean, weight 6', kind: 'trimmed', weight: 6 },
  { name: 'Category TVL-weighted medians', note: 'the median weighted by TVL, so the largest traded members set the yardstick, weight 6', kind: 'tvlmedian', weight: 6 },
];

/** Trial every rival estimator on the same folds the board's estimator is scored on. */
function validateAlternatives(snapshot: Snapshot): ValidationAlternative[] {
  const traded = snapshot.protocols.filter((p) => p.mcap_usd !== null && p.tvl_usd > 0);
  const scoreable = traded.filter((p) => p.mcap_usd! > 0).sort((a, b) => (a.slug < b.slug ? -1 : 1));
  return VARIANTS.map((v) => {
    const pairs: { predicted: number; actual: number }[] = [];
    for (let fold = 0; fold < VALIDATION_FOLDS; fold++) {
      const heldOut = scoreable.filter((_, i) => i % VALIDATION_FOLDS === fold);
      const heldSlugs = new Set(heldOut.map((p) => p.slug));
      const fit = fitVariant(traded.filter((p) => !heldSlugs.has(p.slug)), v.kind, v.weight);
      for (const p of heldOut) pairs.push({ predicted: p.tvl_usd * fit.multiple(p.category), actual: p.mcap_usd! });
    }
    return { name: v.name, note: v.note, score: scorePredictions(pairs) };
  });
}

/**
 * The out-of-sample check the dashboard reports. The scoreable traded protocols (a recorded
 * market cap above $0) are ordered by slug and dealt into five folds; each fold is priced by
 * a fit on the remaining traded protocols — the board's own fit rule, run on the training
 * part only — once with category multiples and once with the single field-wide multiple.
 * The same pass also tags each held-out prediction with its category (for the per-category
 * pooling) and reprices it with the momentum factor applied (for the ablation).
 */
export function validateModel(snapshot: Snapshot): Validation {
  const traded = snapshot.protocols.filter((p) => p.mcap_usd !== null && p.tvl_usd > 0);
  const scoreable = traded.filter((p) => p.mcap_usd! > 0).sort((a, b) => (a.slug < b.slug ? -1 : 1));
  const folds: ValidationFold[] = [];
  const pooledCategory: { predicted: number; actual: number }[] = [];
  const pooledField: { predicted: number; actual: number }[] = [];
  const tagged: { category: string; predicted: number; actual: number }[] = [];
  const momentumPairs: { predicted: number; actual: number }[] = [];
  const foldPairs: { predicted: number; actual: number }[][] = [];
  for (let fold = 0; fold < VALIDATION_FOLDS; fold++) {
    const heldOut = scoreable.filter((_, i) => i % VALIDATION_FOLDS === fold);
    const heldSlugs = new Set(heldOut.map((p) => p.slug));
    const fit = fitMultiples(traded.filter((p) => !heldSlugs.has(p.slug)));
    const byCategory: { predicted: number; actual: number }[] = [];
    const fieldOnly: { predicted: number; actual: number }[] = [];
    for (const p of heldOut) {
      const { multiple } = multipleFor(p.category, fit);
      const predicted = p.tvl_usd * multiple;
      byCategory.push({ predicted, actual: p.mcap_usd! });
      fieldOnly.push({ predicted: p.tvl_usd * clamp(fit.globalMedian, MULTIPLE_FLOOR, MULTIPLE_CAP), actual: p.mcap_usd! });
      tagged.push({ category: p.category ?? '(uncategorised)', predicted, actual: p.mcap_usd! });
      momentumPairs.push({ predicted: predicted * momentumFactor(p.change_7d), actual: p.mcap_usd! });
    }
    folds.push({ fold: fold + 1, held_out: heldOut.length, category: scorePredictions(byCategory), field_only: scorePredictions(fieldOnly) });
    pooledCategory.push(...byCategory);
    pooledField.push(...fieldOnly);
    foldPairs.push(byCategory);
  }
  // The calibration trial: rescale each fold's predictions by the median actual/predicted
  // of the other four folds — a level correction fitted only on training folds, then scored
  // on the held-out fold like every other number here.
  const calibrated: { predicted: number; actual: number }[] = [];
  for (let fold = 0; fold < VALIDATION_FOLDS; fold++) {
    const train = foldPairs.filter((_, i) => i !== fold).flat();
    const factor = median(train.map((x) => x.actual / x.predicted).sort((a, b) => a - b));
    for (const x of foldPairs[fold]!) calibrated.push({ predicted: x.predicted * factor, actual: x.actual });
  }
  const perCategory = new Map<string, { predicted: number; actual: number }[]>();
  for (const t of tagged) {
    const arr = perCategory.get(t.category) ?? [];
    arr.push({ predicted: t.predicted, actual: t.actual });
    perCategory.set(t.category, arr);
  }
  const byCategoryPooled: ValidationCategory[] = [...perCategory.entries()]
    .filter(([, pairs]) => pairs.length >= 2)
    .map(([category, pairs]) => ({ category, score: scorePredictions(pairs) }))
    .sort((a, b) => b.score.n - a.score.n || (a.category < b.category ? -1 : 1));
  return {
    folds,
    pooled_category: scorePredictions(pooledCategory),
    pooled_field_only: scorePredictions(pooledField),
    by_category: byCategoryPooled,
    alternatives: validateAlternatives(snapshot),
    momentum_ablation: scorePredictions(momentumPairs),
    calibration: scorePredictions(calibrated),
    scored: scoreable.length,
    excluded: traded.length - scoreable.length,
    traded: traded.length,
  };
}

/** Gas and fee reality by the chain a position lives on, in words a plan can carry. */
function chainCosts(chain: string): string {
  if (chain === 'Ethereum') return 'mainnet gas of roughly $8–35 a transaction';
  if (chain === 'Solana') return 'fees of a few cents a transaction';
  if (chain === 'Bitcoin') return 'network fees of roughly $1–5 a transaction';
  if (['Arbitrum', 'Optimism', 'Base', 'Polygon', 'zkSync Era', 'Linea', 'Scroll', 'Blast', 'Mantle', 'Mode', 'Avalanche', 'Binance', 'Monad', 'Hyperliquid L1', 'Sui', 'Aptos', 'Near', 'Tron', 'Plasma', 'Sonic', 'Berachain'].includes(chain)) {
    return 'fees of a few cents to about $1 a transaction';
  }
  return 'modest network fees';
}

/** The hands-on core of a farm plan: two steps that depend on what the protocol actually does. */
function coreSteps(p: Protocol): [string, string] {
  const n = p.name;
  switch (p.category) {
    case 'Dexs':
      return [
        `Provide liquidity on ${n}: add a balanced pair to one of its busiest pools and leave the position open, adding a little on weeks when volume spikes; concentrated ranges earn more but need a 10-minute check twice a week.`,
        `Swap through ${n} itself rather than an aggregator at least twice a week, in sizes of $100–$500, so the address builds a real trading history across several pairs instead of one rehearsed route.`,
      ];
    case 'Lending':
      return [
        `Supply collateral on ${n}: deposit a mainstream asset such as ETH or a dollar stablecoin and keep the position healthy, checking the health factor weekly; supplied balances are the activity a points program counts first.`,
        `Borrow modestly against the collateral — no more than 40% of what the position allows — hold the borrowed asset for a few days, then repay; a borrow-and-repay history marks the address as a two-sided user, and it costs only the interest spread.`,
      ];
    case 'Yield':
    case 'Yield Aggregator':
      return [
        `Deposit into ${n}'s highest-TVL vault rather than its newest one: vault share balances are the record a launch snapshot reads, and the flagship vault is the one a points program almost always weights most.`,
        `Stay in through at least one full reward epoch and re-deposit any harvested yield back into the same vault; compounding in place reads as conviction, and withdrawing before an epoch ends is what usually forfeits a multiplier.`,
      ];
    case 'CDP':
      return [
        `Open a vault on ${n}: lock collateral worth at least twice the stablecoin you mint, so the position survives a bad week without a liquidation that wipes the history you are building.`,
        `Mint a modest amount of ${n}'s stablecoin and put it to work in a liquid pool elsewhere, then top the collateral up monthly; minted-and-held balances are the metric a CDP launch rewards.`,
      ];
    case 'Derivatives':
      return [
        `Trade small perpetual positions on ${n} in both directions over separate weeks — $200–$1,000 of margin at low leverage — so the address shows genuine two-sided flow rather than one lucky bet.`,
        `Keep total volume growing gradually toward five figures over 6–10 weeks and leave a little margin parked in the account between trades; parked margin plus steady volume is the profile perp venues reward at launch.`,
      ];
    case 'Bridge':
    case 'Canonical Bridge':
    case 'Cross Chain Bridge':
      return [
        `Bridge through ${n} on at least two of its routes, moving $250–$1,000 each way; route diversity and round trips are what bridge points programs count, and one rehearsed hop is easy to filter out.`,
        `Hold the bridged asset on the destination chain for a week or more before moving it on, and repeat monthly with slightly different amounts; held balances separate a user from a hit-and-run farmer.`,
      ];
    case 'Liquid Staking':
    case 'Liquid Restaking':
    case 'Restaking':
    case 'Staking Pool':
      return [
        `Stake through ${n} and hold the liquid receipt token in the same wallet; the receipt balance, held over time, is exactly the record a staking protocol's launch snapshot is taken from.`,
        `Put a slice of the receipt token to work in one lending market or liquidity pool and leave the rest idle in the wallet; used-and-held receipts show the address is an ecosystem participant, not a pass-through.`,
      ];
    case 'RWA':
      return [
        `Complete ${n}'s onboarding or allowlist steps early, even before depositing: for real-world-asset protocols the account's age and completed checks are part of what a launch can reward.`,
        `Buy and hold a position in ${n}'s flagship tokenised asset for a full quarter if funds allow; RWA launches reward duration and ticket size far more than transaction count.`,
      ];
    case 'Risk Curators':
    case 'Onchain Capital Allocator':
      return [
        `Allocate to the largest curated vault on ${n} and stay allocated through a full reporting period; curator platforms track allocator addresses and their average balances over time.`,
        `Split a second, smaller allocation across a different curator or strategy on ${n} after a month, so the address shows deliberate allocation rather than a single parked deposit.`,
      ];
    case 'Basis Trading':
      return [
        `Deposit dollar stablecoins into ${n}'s basis vault and leave them for at least one full funding cycle; the vault's share balance over time is the record its launch would read.`,
        `Add to the position on a monthly cadence rather than in one lump, and keep the shares unstaked in the depositing wallet so the balance history stays attached to one address.`,
      ];
    case 'Leveraged Farming':
    case 'Farm':
      return [
        `Open a small leveraged position on ${n} at the lowest leverage tier and monitor it twice a week; leveraged farms count active managed positions, and a liquidation ends the history you are building.`,
        `Harvest rewards back into the same position instead of selling them, weekly; reinvested earnings are the cheapest way to grow the balance a snapshot would measure.`,
      ];
    case 'Indexes':
      return [
        `Buy ${n}'s index token and hold it in a wallet that also transacts elsewhere; index protocols reward holders, and a wallet that only ever received the token reads as airdrop inventory.`,
        `Add a small amount on a monthly schedule rather than one purchase, building an average-balance history across several months before any snapshot could be taken.`,
      ];
    case 'Chain':
      return [
        `Bridge a working balance onto ${n} and transact there weekly — swaps, a lending deposit, an NFT mint — because a chain's own launch rewards native activity, not bridged-and-idle funds.`,
        `Use at least three different applications native to ${n} over the first month, keeping a small permanent balance on the chain between sessions.`,
      ];
    case 'CEX':
      return [
        `Open and verify an account, then keep a standing balance rather than passing funds through: exchange launches, when they come, have historically rewarded balance history and account age.`,
        `Trade spot on the exchange a few times a month in ordinary sizes and use one extra product — earn, convert or its card — so the account shows a customer's pattern, not a parked wallet.`,
      ];
    case 'Privacy':
      return [
        `Shield a modest amount through ${n} and make several private transfers between your own wallets over separate weeks; privacy protocols count shielded volume and the age of shielded balances.`,
        `Keep part of the shielded balance in place long-term and unshield only in round amounts occasionally, the pattern of a user rather than a mixer pass-through.`,
      ];
    case 'Liquidity Manager':
      return [
        `Deposit into ${n}'s flagship managed range and let the manager work; managed-liquidity protocols track deposit balances and how long they stay in range.`,
        `Top the position up monthly and avoid withdrawing during volatile weeks, when ranges rebalance most and a withdrawal marks the address as fair-weather.`,
      ];
    default:
      return [
        `Use ${n}'s core product the way it is meant to be used — a deposit, a position or a trade sized at $250–$1,000 — and keep it open; a launch snapshot rewards balances held, not transactions made.`,
        `Return weekly for 8–12 weeks and repeat the core action with slightly varied amounts, building the kind of long, boring history that sybil filters are designed to let through.`,
      ];
  }
}

/** The five-step farm plan for one protocol, written from its own record. */
export function farmSteps(p: Protocol, implied: number): string[] {
  const chain = p.chains[0] ?? 'Ethereum';
  const chain2 = p.chains.find((c) => c !== chain);
  const costs = chainCosts(chain);
  const [coreA, coreB] = coreSteps(p);
  const steps: string[] = [];
  steps.push(
    `Set up: fund a fresh wallet on ${chain} (${costs}) and make a first deposit or position of $250–$1,000 in ${p.name}; one real position, held, is worth more to a launch snapshot than fifty dust transactions. About 20 minutes.`,
  );
  steps.push(coreA);
  steps.push(coreB);
  if (p.change_7d !== null && p.change_7d >= 5) {
    steps.push(
      `Ride the momentum carefully: ${p.name}'s TVL grew ${p.change_7d.toFixed(1)}% in the seven days to the snapshot, the kind of inflow that precedes a points season; size in over two or three weeks rather than chasing in one day, and keep every position you open.`,
    );
  } else if (p.change_7d !== null && p.change_7d <= -20) {
    steps.push(
      `Enter against the drift: ${p.name}'s TVL fell ${Math.abs(p.change_7d).toFixed(1)}% in the seven days to the snapshot, so competition for any future allocation is thinner now; deposit steadily, in smaller tranches, while others are leaving.`,
    );
  } else if (chain2 !== undefined) {
    steps.push(
      `Spread to a second chain: ${p.name} also runs on ${chain2}; put a quarter of the position there so the address appears in two of the protocol's chain records, which is how multi-chain launches usually count an eligible user.`,
    );
  } else {
    steps.push(
      `Build the paper trail: join ${p.name}'s community channels and governance forum with the same handle, vote on any proposal that opens, and keep a simple log of your transactions; social and governance traces are the tie-breakers launches reach for.`,
    );
  }
  steps.push(
    `Stay eligible to the end: keep the position open and the wallet active until any snapshot is announced, then, if a token launches, claim in the first window and judge holding against this board's implied value of $${implied.toLocaleString('en-US')} — sell into strength above it, hold below it.`,
  );
  return steps;
}

/**
 * Grade the evidence behind one row from the validation's record, by a points rule the
 * dashboard states in full: the held-out typical miss of the row's category (at most 2.75×
 * earns 2, at most 4× earns 1, at most 6× earns 0, worse loses 2; a category the holdout
 * could not score is read on the pooled record and marked unmeasured), the traded members
 * behind its multiple (10 or more earns 1, 1 to 3 loses 1, none loses 2), and the width of
 * its traded spread (at most 8× earns 1, over 30× loses 1). Three points or more is an A
 * (firm), one or two a B (fair), minus one or zero a C (thin), below that a D (speculative).
 * A category whose held-out predictions ran at a median of 1.5× the recorded caps or more
 * is flagged as overshooting, whatever the grade.
 */
function confidenceFor(
  category: string | null,
  categoryLive: number,
  valueLow: number,
  valueHigh: number,
  validation: Validation,
): Confidence {
  const key = category ?? '(uncategorised)';
  const measured = validation.by_category.find((x) => x.category === key);
  const miss = measured ? measured.score.typical_miss : validation.pooled_category.typical_miss;
  let points = 0;
  points += miss <= 2.75 ? 2 : miss <= 4 ? 1 : miss <= 6 ? 0 : -2;
  points += categoryLive >= 10 ? 1 : categoryLive >= 4 ? 0 : categoryLive >= 1 ? -1 : -2;
  const spread = valueLow > 0 ? Math.round((valueHigh / valueLow) * 100) / 100 : 0;
  points += spread <= 8 ? 1 : spread <= 30 ? 0 : -1;
  const grade = points >= 3 ? 'A' : points >= 1 ? 'B' : points >= -1 ? 'C' : 'D';
  return {
    grade,
    points,
    miss,
    miss_measured: measured !== undefined,
    held_out_n: measured ? measured.score.n : 0,
    spread,
    overshoot: measured && measured.score.median_ratio >= 1.5 ? measured.score.median_ratio : null,
  };
}

/** Price every pre-token protocol in the snapshot and rank the board by implied value. */
export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: Radar } {
  const table = categoryMultiples(snapshot);
  const spreads = categorySpreads(snapshot);
  const validation = validateModel(snapshot);
  const watch = new Set(snapshot.watchlist);
  const asOf = snapshot.as_of;

  const liveByCategory = new Map<string, Protocol[]>();
  for (const p of snapshot.protocols) {
    if (p.mcap_usd === null) continue;
    const key = p.category ?? '(uncategorised)';
    const arr = liveByCategory.get(key) ?? [];
    arr.push(p);
    liveByCategory.set(key, arr);
  }
  for (const arr of liveByCategory.values()) arr.sort((a, b) => b.mcap_usd! - a.mcap_usd!);

  const rows: RadarRow[] = [];
  for (const p of snapshot.protocols) {
    if (p.gecko_id !== null || p.symbol !== null) continue; // it records a token: set aside
    const { multiple, live, medianRatio } = multipleFor(p.category, table);
    const custody = isCustody(p);
    const addressable = custody ? Math.round(p.tvl_usd * CUSTODY_SHARE) : p.tvl_usd;
    const momentum = momentumFactor(p.change_7d);
    const age = ageDays(p, asOf);
    const seasoning = seasoningFactor(age);
    const implied = Math.max(1, Math.min(VALUE_CAP, Math.round(addressable * multiple * momentum * seasoning)));
    const spread = spreads.byCategory.get(p.category ?? '(uncategorised)') ?? spreads.field;
    const valueLow = Math.max(1, Math.min(implied, Math.round(addressable * spread.low * momentum * seasoning)));
    const valueHigh = Math.max(implied, Math.min(VALUE_CAP, Math.round(addressable * spread.high * momentum * seasoning)));
    const comps = (liveByCategory.get(p.category ?? '(uncategorised)') ?? []).slice(0, 3).map((c) => ({
      name: c.name,
      symbol: c.symbol,
      mcap_usd: c.mcap_usd!,
      tvl_usd: c.tvl_usd,
      ratio: Math.round((c.mcap_usd! / c.tvl_usd) * 1000) / 1000,
    }));
    rows.push({
      slug: p.slug,
      name: p.name,
      rank: 0,
      implied_value_usd: implied,
      farm_steps: farmSteps(p, implied),
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      change_7d: p.change_7d,
      listed_at: p.listed_at,
      age_days: age,
      watchlist: watch.has(p.slug),
      base_multiple: Math.round(multiple * 1000) / 1000,
      category_live: live,
      category_median: Math.round(medianRatio * 1000) / 1000,
      momentum_factor: Math.round(momentum * 1000) / 1000,
      seasoning_factor: Math.round(seasoning * 1000) / 1000,
      custody,
      addressable_tvl_usd: addressable,
      value_low_usd: valueLow,
      value_high_usd: valueHigh,
      confidence: confidenceFor(p.category, live, valueLow, valueHigh, validation),
      comparables: comps,
    });
  }
  rows.sort((a, b) => b.implied_value_usd - a.implied_value_usd || b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : 1));
  rows.forEach((r, i) => {
    r.rank = i + 1;
  });

  const categories = [...table.byCategory.entries()]
    .map(([category, v]) => {
      const sp = spreads.byCategory.get(category) ?? spreads.field;
      return {
        category,
        live: v.live,
        median_ratio: Math.round(v.medianRatio * 1000) / 1000,
        used_multiple: Math.round(v.used * 1000) / 1000,
        used_low: Math.round(sp.low * 1000) / 1000,
        used_high: Math.round(sp.high * 1000) / 1000,
      };
    })
    .sort((a, b) => b.live - a.live || (a.category < b.category ? -1 : 1));

  const radar: Radar = {
    as_of: asOf,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    rows,
    early_size: rows.length,
    live_size: snapshot.protocols.length - rows.length,
    watchlist_size: snapshot.watchlist.length,
    validation,
    model: {
      global_median_ratio: Math.round(table.globalMedian * 1000) / 1000,
      shrink_weight: SHRINK_WEIGHT,
      custody_share: CUSTODY_SHARE,
      value_cap_usd: VALUE_CAP,
      multiple_cap: MULTIPLE_CAP,
      categories,
    },
  };
  const board: BoardRow[] = rows.map((r) => ({
    slug: r.slug,
    name: r.name,
    rank: r.rank,
    implied_value_usd: r.implied_value_usd,
    farm_steps: r.farm_steps,
  }));
  return { board, radar };
}

/** The dashboard's data file: the whole radar as one script the page reads with no network. */
export function dataScript(radar: Radar): string {
  return `window.RADAR = ${JSON.stringify(radar)};\n`;
}

/** A plain-language reason the gate would refuse this board, or null when it would not. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  if (board.length < 100 || board.length > 4000) return `board holds ${board.length} rows, outside 100 to 4000`;
  const slugs = new Set(snapshot.protocols.map((p) => p.slug));
  const seen = new Set<string>();
  const ranks = new Set<number>();
  let previous = Number.POSITIVE_INFINITY;
  const sorted = [...board].sort((a, b) => a.rank - b.rank);
  for (const row of sorted) {
    if (!slugs.has(row.slug)) return `row names a protocol the snapshot does not list: ${row.slug}`;
    if (seen.has(row.slug)) return `slug appears twice: ${row.slug}`;
    seen.add(row.slug);
    if (!Number.isInteger(row.rank) || row.rank < 1 || ranks.has(row.rank)) return `rank ${row.rank} is not a fresh positive whole number`;
    ranks.add(row.rank);
    if (!Number.isInteger(row.implied_value_usd) || row.implied_value_usd < 1 || row.implied_value_usd > 100_000_000_000_000) {
      return `implied value out of range on ${row.slug}`;
    }
    if (row.implied_value_usd > previous) return `implied value rises at rank ${row.rank}`;
    previous = row.implied_value_usd;
    if (!Array.isArray(row.farm_steps) || row.farm_steps.length < 3 || row.farm_steps.length > 12) {
      return `farm steps outside 3 to 12 on ${row.slug}`;
    }
    for (const step of row.farm_steps) {
      const len = step.trim().length;
      if (len < 20 || len > 600) return `a farm step of ${len} characters on ${row.slug}`;
    }
  }
  if (ranks.size !== board.length || Math.max(...ranks) !== board.length) return 'ranks are not exactly 1 to N';
  for (const slug of snapshot.watchlist) {
    if (!seen.has(slug)) return `watchlist protocol missing from the board: ${slug}`;
  }
  if (board.length > 1 && board.every((r) => r.implied_value_usd === board[0]!.implied_value_usd)) {
    return 'every implied value is the same: that ranks nothing';
  }
  return null;
}
