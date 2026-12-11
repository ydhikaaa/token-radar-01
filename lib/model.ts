// Token launch radar: two fitted models, an evidence ladder for each, and a costed verdict.
//
// The model in one paragraph. A pre-token protocol's implied value is what its token would
// be worth if it launched into the record the snapshot already holds, weighted by the odds
// that a protocol with its record records a token at all:
//
//   implied value = launch value x token odds
//
// The launch value is a size curve fitted on the clean comps — traded tokens that are not
// custody products of someone else's asset — log market cap on log TVL, so a dollar in a
// big pool prices a thinner slice than a dollar in a small one, capped at the clean comps'
// own 80th-percentile cap so no launch is priced past what four fifths of real launches
// reached. The token odds are a logit fitted on the peers' record: of the protocols
// DefiLlama has dated, the share that record a token, read against years listed, the
// category's own token share, size, seven-day growth, chain count, whether the protocol's
// family already records a token, an age bend and the token share of its chains. No
// coefficient is set by hand and no
// protocol is named: every term the two models carry first had to lower the out-of-sample
// miss in two blind tests at once — leave-one-out and walk-forward for the value model,
// ten-fold and walk-forward for the odds — and the ladders below print every term tried,
// kept or not, with a negative control that must not help. The printed range is the traded
// spread around the size curve, and the page prints how often real caps actually fell
// inside it. Custody products — bridges, liquid staking, exchange trackers, wrapped or
// versioned copies of someone else's asset — are not ranked: they are accounted in the
// ledger with everything else, all 758 protocols in exactly one group each.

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

/** One farm-plan step with what it costs and how long it takes over the plan's horizon. */
export interface PlanStep {
  text: string;
  cost_usd: number;
  minutes: number;
}

/** The costed verdict for one row under the page's stated scenario. */
export interface Verdict {
  expected_drop_usd: number;
  fees_usd: number;
  capital_charge_usd: number;
  net_usd: number;
  hours: number;
  net_per_hour: number;
  verdict: 'Farm' | 'Marginal' | 'Skip';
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
  launch_usd: number;
  odds: number;
  range_lo_usd: number;
  range_hi_usd: number;
  rank_lo: number;
  rank_hi: number;
  plan: PlanStep[];
  verdict: Verdict;
  comparables: { name: string; symbol: string | null; mcap_usd: number; tvl_usd: number; ratio: number }[];
  peers: { category_n: number; category_share: number };
  family_token: boolean;
  odds_terms: { term: string; contribution: number }[];
  breakeven_ticket_usd: number | null;
}

/** One rung of a term ladder: the term tried, the two blind tests, and whether it was kept. */
export interface LadderStep {
  term: string;
  test_a_label: string;
  test_a: number;
  test_b_label: string;
  test_b: number;
  kept: boolean;
  note: string;
}

/** How often real caps fell inside the printed ranges, measured on the blind tests. */
export interface RangeHonesty {
  within_3x_a: number;
  within_3x_b: number;
  in_25_75_a: number;
  in_25_75_b: number;
  in_10_90_a: number;
  in_10_90_b: number;
}

/** Odds calibration by age band: peers in the band, the share recording a token, the model's mean odds. */
export interface AgeBand {
  band: string;
  peers: number;
  share: number;
  mean_odds: number;
}

/** One group of the protocol ledger: every snapshot protocol sits in exactly one group. */
export interface LedgerGroup {
  key: string;
  label: string;
  n: number;
  ranked: boolean;
}

export interface Radar {
  as_of: string;
  source: string;
  floor_usd: number;
  rows: RadarRow[];
  early_size: number;
  live_size: number;
  watchlist_size: number;
  ledger: LedgerGroup[];
  never_ranked: { name: string; tvl_usd: number; group: string }[];
  totals: { implied_usd: number; tvl_usd: number; checksum: string };
  scenario: { ticket_usd: number; drop_share: number; horizon_weeks: number; tbill_apr: number; hurdle_per_hour: number };
  value_fit: {
    n: number;
    cap_at_100m_usd: number;
    cap_usd: number;
    slope: number;
    slope_se: number;
    loo_miss: number;
    wf_miss: number;
    loo_mean_miss: number;
    wf_mean_miss: number;
    flat_loo_miss: number;
    flat_wf_miss: number;
    ladder: LadderStep[];
    honesty: RangeHonesty;
  };
  odds_fit: {
    peers: number;
    with_token: number;
    base_brier: number;
    tenfold_brier: number;
    wf_brier: number;
    tenfold_auc: number;
    wf_auc: number;
    ladder: LadderStep[];
    bands: AgeBand[];
    coefficients: { term: string; value: number }[];
  };
  model: {
    categories: { category: string; traded: number; offset: number }[];
  };
}

/** The scenario every verdict on the board is priced under, stated on the page. */
export const SCENARIO = { ticket_usd: 7500, drop_share: 0.08, horizon_weeks: 12, tbill_apr: 0.06, hurdle_per_hour: 25 };

const VALUE_CAP = 30_000_000_000;
const CAT_RIDGE = 8; // a category effect is shrunk by n / (n + 8)
const FAM_RIDGE = 16; // a family effect is shrunk by n / (n + 16)
const BOOTSTRAPS = 200;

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

function quantile(sorted: number[], t: number): number {
  if (sorted.length === 0) return 0;
  if (sorted.length === 1) return sorted[0]!;
  const pos = t * (sorted.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return lo === hi ? sorted[lo]! : sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (pos - lo);
}

function clamp(x: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, x));
}

/** A deterministic seedable RNG, so two runs of the program write the same bytes. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** FNV-1a over a string, as eight hex digits: the checksum the page recomputes from the board. */
export function fnv1a(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** Whole days between the day DefiLlama began tracking the protocol and the snapshot's day. */
export function ageDays(p: Protocol, asOf: string): number | null {
  if (p.listed_at === null) return null;
  const days = Math.round((Date.parse(asOf) - Date.parse(p.listed_at)) / 86_400_000);
  return Number.isFinite(days) && days >= 0 ? days : null;
}

/** The exchanges the snapshot's own watchlist rule names. */
const EXCHANGE_PREFIXES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];
const BRIDGE_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Cross Chain Bridge']);
const STAKING_CATEGORIES = new Set(['Liquid Staking', 'Liquid Restaking', 'Restaked BTC']);

/**
 * Which group of the ledger a protocol sits in. Token-bearing protocols are the yardstick,
 * not the board. Among the rest, the custody products — bridges, liquid staking, exchange
 * trackers, wrapped or versioned copies — are accounted, not ranked: a launch token of
 * theirs would price someone else's asset. Everything else pre-token is ranked.
 */
/** The custody group a protocol sits in, or null when it stands on its own record. */
export function custodyGroup(p: Protocol): string | null {
  if (p.category !== null && BRIDGE_CATEGORIES.has(p.category)) return 'bridge';
  if (p.category !== null && STAKING_CATEGORIES.has(p.category)) return 'liquid_staking';
  if (p.category === 'CEX' || EXCHANGE_PREFIXES.some((e) => p.name.startsWith(`${e} `))) return 'exchange';
  if (/\b(wrapped|staked|staking)\b/i.test(p.name) || /\s(V2|v2|2\.0)$/.test(p.name)) return 'versioned_wrapped';
  return null;
}

function isCustody(p: Protocol): boolean {
  return custodyGroup(p) !== null;
}

export function ledgerGroup(p: Protocol): string {
  if (p.gecko_id !== null || p.symbol !== null || p.mcap_usd !== null) {
    return p.mcap_usd !== null && p.mcap_usd >= 1_000_000 && p.tvl_usd > 0 ? 'token_trades' : 'token_no_cap';
  }
  return custodyGroup(p) ?? 'ranked';
}

const LEDGER_LABELS: { key: string; label: string; ranked: boolean }[] = [
  { key: 'ranked', label: 'Ranked — no token yet', ranked: true },
  { key: 'token_trades', label: 'Token trades — priced comp', ranked: false },
  { key: 'token_no_cap', label: 'Token recorded — no usable cap', ranked: false },
  { key: 'bridge', label: 'Out — bridge', ranked: false },
  { key: 'liquid_staking', label: 'Out — liquid staking', ranked: false },
  { key: 'exchange', label: 'Out — exchange custody', ranked: false },
  { key: 'versioned_wrapped', label: 'Out — versioned or wrapped', ranked: false },
];

/** The family a name opens with: its first word, letters only, when at least three protocols share it. */
function familyOf(p: Protocol, sizes: Map<string, number>): string | null {
  const word = p.name.replace(/[^A-Za-z ]/g, ' ').trim().split(/\s+/)[0]?.toLowerCase() ?? '';
  if (word.length < 3) return null;
  return (sizes.get(word) ?? 0) >= 3 ? word : null;
}

/* ------------------------------------------------------------------ *
 * The launch-value model: a size curve with ridge-shrunk effects,    *
 * every term gated by leave-one-out and walk-forward at once.        *
 * ------------------------------------------------------------------ */

interface FitRow {
  p: Protocol;
  y: number; // ln market cap
  xSize: number; // ln(TVL / $100M)
  category: string;
  family: string | null;
  zChain: number; // ln chain count
  zGrowth: number; // 7-day change, clamped, in units of 100%
  zAge: number; // ln(1 + years listed)
  zControl: number; // another row's 7-day growth: the negative control
}

const VALUE_TERMS = ['size curve, ln TVL', 'category effect (shrunken)', 'cap at clean comps P80', 'family effect · ridge 16', 'chain count, ln', '7-day TVL growth', 'years listed, ln', 'control: growth of another row'] as const;
type ValueTerm = (typeof VALUE_TERMS)[number];

interface ValueFit {
  predict: (r: FitRow) => number; // ln launch value
  capAt100m: number;
  capUsd: number;
  slope: number;
  catOffsets: Map<string, number>;
}

/** Solve a small linear system by Gaussian elimination with partial pivoting. */
function solveLinear(a: number[][], b: number[]): number[] {
  const n = b.length;
  const m = a.map((row, i) => [...row, b[i]!]);
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(m[r]![col]!) > Math.abs(m[piv]![col]!)) piv = r;
    [m[col], m[piv]] = [m[piv]!, m[col]!];
    const d = m[col]![col]!;
    if (Math.abs(d) < 1e-12) continue;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = m[r]![col]! / d;
      for (let c = col; c <= n; c++) m[r]![c]! -= f * m[col]![c]!;
    }
  }
  return m.map((row, i) => (Math.abs(row[i]!) < 1e-12 ? 0 : row[n]! / row[i]!));
}

/** Ordinary least squares for a design given as columns. */
function ols(cols: number[][], y: number[]): number[] {
  const k = cols.length;
  const n = y.length;
  const a: number[][] = Array.from({ length: k }, () => new Array(k).fill(0));
  const b = new Array(k).fill(0);
  for (let i = 0; i < k; i++) {
    for (let j = 0; j < k; j++) {
      let s = 0;
      for (let t = 0; t < n; t++) s += cols[i]![t]! * cols[j]![t]!;
      a[i]![j] = s;
    }
    let s = 0;
    for (let t = 0; t < n; t++) s += cols[i]![t]! * y[t]!;
    b[i] = s;
  }
  return solveLinear(a, b);
}

/** Ridge-shrunk group offsets of a residual: each group's mean pulled toward zero by n/(n+ridge). */
function shrunkOffsets(rows: FitRow[], resid: number[], key: (r: FitRow) => string | null, ridge: number): Map<string, number> {
  const groups = new Map<string, number[]>();
  rows.forEach((r, i) => {
    const k = key(r);
    if (k === null) return;
    const arr = groups.get(k) ?? [];
    arr.push(resid[i]!);
    groups.set(k, arr);
  });
  const out = new Map<string, number>();
  for (const [k, arr] of groups) {
    const mean = arr.reduce((s, v) => s + v, 0) / arr.length;
    out.set(k, mean * (arr.length / (arr.length + ridge)));
  }
  return out;
}

/**
 * Fit the value model with a chosen set of terms on a training list. The flat baseline is a
 * single median multiple; the size curve replaces it; effects and linear terms then stack
 * in the ladder's order, each fitted on the residuals of the ones before.
 */
function fitValue(rows: FitRow[], terms: Set<ValueTerm>): ValueFit {
  const flatLog = Math.log(median(rows.map((r) => Math.exp(r.y) / r.p.tvl_usd).sort((a, b) => a - b)));
  let base = rows.map((r) => flatLog + Math.log(r.p.tvl_usd));
  let capAt100m = Math.exp(flatLog) * 1e8;
  let slope = 1;
  if (terms.has('size curve, ln TVL')) {
    const beta = ols([rows.map(() => 1), rows.map((r) => r.xSize)], rows.map((r) => r.y));
    base = rows.map((r) => beta[0]! + beta[1]! * r.xSize);
    capAt100m = Math.exp(beta[0]!);
    slope = beta[1]!;
  }
  let resid = rows.map((r, i) => r.y - base[i]!);
  let catOff = new Map<string, number>();
  if (terms.has('category effect (shrunken)')) {
    catOff = shrunkOffsets(rows, resid, (r) => r.category, CAT_RIDGE);
    resid = rows.map((r, i) => resid[i]! - (catOff.get(r.category) ?? 0));
  }
  let famOff = new Map<string, number>();
  if (terms.has('family effect · ridge 16')) {
    famOff = shrunkOffsets(rows, resid, (r) => r.family, FAM_RIDGE);
    resid = rows.map((r, i) => resid[i]! - (famOff.get(r.family) ?? 0));
  }
  const linearTerms: { term: ValueTerm; z: (r: FitRow) => number }[] = [
    { term: 'chain count, ln', z: (r) => r.zChain },
    { term: '7-day TVL growth', z: (r) => r.zGrowth },
    { term: 'years listed, ln', z: (r) => r.zAge },
    { term: 'control: growth of another row', z: (r) => r.zControl },
  ];
  const active = linearTerms.filter((t) => terms.has(t.term));
  let linBeta: number[] = [];
  if (active.length > 0) {
    linBeta = ols(active.map((t) => rows.map((r) => t.z(r))), resid);
  }
  // The cap is the training comps' own 80th-percentile market cap: a launch is never
  // priced past what four fifths of the clean comps actually reached.
  const capUsd = terms.has('cap at clean comps P80')
    ? quantile(rows.map((r) => Math.exp(r.y)).sort((a, b) => a - b), 0.8)
    : Number.POSITIVE_INFINITY;
  const predict = (r: FitRow): number => {
    let v = terms.has('size curve, ln TVL')
      ? Math.log(capAt100m) + slope * r.xSize
      : flatLog + Math.log(r.p.tvl_usd);
    if (terms.has('category effect (shrunken)')) v += catOff.get(r.category) ?? 0;
    if (terms.has('family effect · ridge 16')) v += r.family !== null ? (famOff.get(r.family) ?? 0) : 0;
    active.forEach((t, i) => {
      v += linBeta[i]! * t.z(r);
    });
    return Math.min(v, Math.log(capUsd));
  };
  return { predict, capAt100m, capUsd, slope, catOffsets: catOff };
}

/** The typical miss of a set of (predicted, actual) caps: the median fold error, unrounded. */
function typicalMiss(pairs: { predicted: number; actual: number }[]): number {
  const errs = pairs.map((x) => Math.abs(Math.log(x.predicted / x.actual))).sort((a, b) => a - b);
  return Math.exp(median(errs));
}

/** The mean fold error of the same pairs: the tail the median hides, printed beside it. */
function meanMiss(pairs: { predicted: number; actual: number }[]): number {
  const errs = pairs.map((x) => Math.abs(Math.log(x.predicted / x.actual)));
  return Math.exp(errs.reduce((s, v) => s + v, 0) / errs.length);
}

interface ValueWork {
  fitRows: FitRow[];
  ladder: LadderStep[];
  kept: Set<ValueTerm>;
  fit: ValueFit;
  looMiss: number;
  wfMiss: number;
  looMeanMiss: number;
  wfMeanMiss: number;
  flatLoo: number;
  flatWf: number;
  residQuantiles: { q10: number; q25: number; q75: number; q90: number };
  honesty: RangeHonesty;
}

/** Run the value ladder: each candidate term must lower both blind tests to be kept. */
function valueWork(snapshot: Snapshot, famSizes: Map<string, number>): ValueWork {
  // Clean comps only: a bridge's or a liquid-staking token prices someone else's asset,
  // so it is no yardstick for a launch. Undated comps still fit and leave-one-out;
  // the walk-forward test reads the dated ones in listing order.
  const traded = snapshot.protocols.filter(
    (p) => p.mcap_usd !== null && p.mcap_usd >= 1_000_000 && p.tvl_usd > 0 && ledgerGroup(p) === 'token_trades' && !isCustody(p),
  );
  const sorted = [...traded].sort((a, b) => (a.slug < b.slug ? -1 : 1));
  const growthBySlug = new Map(sorted.map((p) => [p.slug, p.change_7d ?? 0]));
  const fitRows: FitRow[] = sorted.map((p, i) => {
    const next = sorted[(i + 1) % sorted.length]!;
    const age = ageDays(p, snapshot.as_of) ?? 0;
    return {
      p,
      y: Math.log(p.mcap_usd!),
      xSize: Math.log(p.tvl_usd / 1e8),
      category: p.category ?? '(uncategorised)',
      family: familyOf(p, famSizes),
      zChain: Math.log(Math.max(1, p.chains.length)),
      zGrowth: clamp(p.change_7d ?? 0, -60, 150) / 100,
      zAge: Math.log(1 + age / 365.25),
      zControl: clamp(growthBySlug.get(next.slug) ?? 0, -60, 150) / 100,
    };
  });
  const byDate = fitRows.filter((r) => r.p.listed_at !== null).sort((a, b) => (a.p.listed_at! < b.p.listed_at! ? -1 : 1));
  // Walk-forward, expanding window: the earlier-listed half prices the next quarter, then
  // the earlier three quarters price the last one; the two test blocks pool into one miss.
  const wfPairs = (terms: Set<ValueTerm>): { predicted: number; actual: number }[] => {
    const pairs: { predicted: number; actual: number }[] = [];
    for (const cut of [0.5, 0.75]) {
      const at = Math.floor(byDate.length * cut);
      const fit = fitValue(byDate.slice(0, at), terms);
      const test = cut === 0.5 ? byDate.slice(at, Math.floor(byDate.length * 0.75)) : byDate.slice(at);
      for (const r of test) pairs.push({ predicted: Math.exp(fit.predict(r)), actual: Math.exp(r.y) });
    }
    return pairs;
  };

  const looMiss = (terms: Set<ValueTerm>): number => {
    const pairs: { predicted: number; actual: number }[] = [];
    fitRows.forEach((row, i) => {
      const fit = fitValue(fitRows.filter((_, j) => j !== i), terms);
      pairs.push({ predicted: Math.exp(fit.predict(row)), actual: Math.exp(row.y) });
    });
    return typicalMiss(pairs);
  };
  const wfMiss = (terms: Set<ValueTerm>): number => typicalMiss(wfPairs(terms));

  const kept = new Set<ValueTerm>();
  const ladder: LadderStep[] = [];
  let curLoo = looMiss(kept);
  let curWf = wfMiss(kept);
  const flatLoo = curLoo;
  const flatWf = curWf;
  ladder.push({ term: 'flat cap/TVL multiple', test_a_label: 'leave-one-out', test_a: curLoo, test_b_label: 'walk-forward', test_b: curWf, kept: true, note: 'baseline' });
  for (const term of VALUE_TERMS) {
    const trial = new Set(kept);
    trial.add(term);
    const a = looMiss(trial);
    const b = wfMiss(trial);
    const keep = a < curLoo && b < curWf;
    ladder.push({
      term,
      test_a_label: 'leave-one-out',
      test_a: a,
      test_b_label: 'walk-forward',
      test_b: b,
      kept: keep,
      note: term.startsWith('control') ? 'must not help' : keep ? 'kept' : 'tested, not kept',
    });
    if (keep) {
      kept.add(term);
      curLoo = a;
      curWf = b;
    }
  }

  const fit = fitValue(fitRows, kept);
  // Range quantiles from the leave-one-out residuals of the kept model, and their honesty.
  const looResid: number[] = [];
  const looPred: { predicted: number; actual: number }[] = [];
  fitRows.forEach((row, i) => {
    const f = fitValue(fitRows.filter((_, j) => j !== i), kept);
    const pred = f.predict(row);
    looResid.push(row.y - pred);
    looPred.push({ predicted: Math.exp(pred), actual: Math.exp(row.y) });
  });
  const sortedResid = [...looResid].sort((a, b) => a - b);
  const qs = {
    q10: quantile(sortedResid, 0.1),
    q25: quantile(sortedResid, 0.25),
    q75: quantile(sortedResid, 0.75),
    q90: quantile(sortedResid, 0.9),
  };
  const wfKeptPairs = wfPairs(kept);
  const wfResid = wfKeptPairs.map((x) => Math.log(x.actual) - Math.log(x.predicted));
  const share = (xs: number[], lo: number, hi: number) =>
    Math.round((xs.filter((x) => x >= lo && x <= hi).length / xs.length) * 100);
  const within3 = (pairs: { predicted: number; actual: number }[]) =>
    Math.round((pairs.filter((x) => x.predicted / x.actual >= 1 / 3 && x.predicted / x.actual <= 3).length / pairs.length) * 100);
  const honesty: RangeHonesty = {
    within_3x_a: within3(looPred),
    within_3x_b: within3(wfKeptPairs),
    in_25_75_a: share(looResid, qs.q25, qs.q75),
    in_25_75_b: share(wfResid, qs.q25, qs.q75),
    in_10_90_a: share(looResid, qs.q10, qs.q90),
    in_10_90_b: share(wfResid, qs.q10, qs.q90),
  };
  return {
    fitRows, ladder, kept, fit, looMiss: curLoo, wfMiss: curWf,
    looMeanMiss: meanMiss(looPred), wfMeanMiss: meanMiss(wfKeptPairs),
    flatLoo, flatWf, residQuantiles: qs, honesty,
  };
}

/* ------------------------------------------------------------------ *
 * The token-odds model: a logit on the peers' record, every term     *
 * gated by ten-fold and walk-forward Brier scores at once.           *
 * ------------------------------------------------------------------ */

interface OddsRow {
  p: Protocol;
  y: number; // 1 when the protocol records a token, else 0
  z: number[]; // standardised features in ODDS_TERMS order
}

const ODDS_TERMS = [
  'years listed, ln', "category's token share", 'size, ln TVL', '7-day TVL growth', 'chain count, ln',
  'family already records a token', 'age bend, ln years squared', "chains' token share", 'control: slug length',
] as const;

interface OddsFit {
  predict: (z: number[]) => number;
  beta: number[];
  means: number[];
  sds: number[];
}

/** Fit a logistic regression by IRLS with a small L2 pull; deterministic and fast. */
function fitLogit(rows: OddsRow[], active: number[]): OddsFit {
  const cols = rows.map((r) => [1, ...active.map((i) => r.z[i]!)]);
  const k = active.length + 1;
  const means = active.map((i) => rows.reduce((s, r) => s + r.z[i]!, 0) / rows.length);
  const sds = active.map((i, j) => {
    const m = means[j]!;
    return Math.sqrt(rows.reduce((s, r) => s + (r.z[i]! - m) ** 2, 0) / rows.length) || 1;
  });
  const x = cols.map((row) => row.map((v, j) => (j === 0 ? 1 : (v - means[j - 1]!) / sds[j - 1]!)));
  let beta = new Array(k).fill(0);
  for (let iter = 0; iter < 60; iter++) {
    const grad = new Array(k).fill(0);
    const hess: number[][] = Array.from({ length: k }, () => new Array(k).fill(0));
    x.forEach((xi, t) => {
      const eta = xi.reduce((s, v, j) => s + v * beta[j]!, 0);
      const mu = 1 / (1 + Math.exp(-clamp(eta, -30, 30)));
      const w = Math.max(mu * (1 - mu), 1e-6);
      for (let i = 0; i < k; i++) {
        grad[i]! += xi[i]! * (rows[t]!.y - mu);
        for (let j = 0; j < k; j++) hess[i]![j]! += xi[i]! * xi[j]! * w;
      }
    });
    for (let i = 0; i < k; i++) {
      hess[i]![i]! += i === 0 ? 1e-6 : 0.5;
      grad[i]! -= i === 0 ? 0 : 0.5 * beta[i]!;
    }
    const step = solveLinear(hess, grad);
    let maxStep = 0;
    beta = beta.map((b, i) => {
      const nb = b + step[i]!;
      maxStep = Math.max(maxStep, Math.abs(step[i]!));
      return nb;
    });
    if (maxStep < 1e-9) break;
  }
  const predict = (z: number[]): number => {
    let eta = beta[0]!;
    active.forEach((fi, j) => {
      eta += beta[j + 1]! * ((z[fi]! - means[j]!) / sds[j]!);
    });
    return 1 / (1 + Math.exp(-clamp(eta, -30, 30)));
  };
  return { predict, beta, means, sds };
}

function brier(pairs: { p: number; y: number }[]): number {
  return Math.round((pairs.reduce((s, x) => s + (x.p - x.y) ** 2, 0) / pairs.length) * 1000) / 1000;
}

/** The area under the ROC curve of the same pairs: ranking quality beside calibration. */
function auc(pairs: { p: number; y: number }[]): number {
  const pos = pairs.filter((x) => x.y === 1).map((x) => x.p);
  const neg = pairs.filter((x) => x.y === 0).map((x) => x.p);
  if (pos.length === 0 || neg.length === 0) return 0.5;
  let score = 0;
  for (const a of pos) for (const b of neg) score += a > b ? 1 : a === b ? 0.5 : 0;
  return Math.round((score / (pos.length * neg.length)) * 1000) / 1000;
}

interface OddsWork {
  peers: OddsRow[];
  ladder: LadderStep[];
  keptIdx: number[];
  fit: OddsFit;
  tenfold: number;
  wf: number;
  tenfoldAuc: number;
  wfAuc: number;
  baseBrier: number;
  bands: AgeBand[];
  rawFeatures: (p: Protocol) => number[];
}

/** The raw (unstandardised) odds features of one protocol, in ODDS_TERMS order. */
function oddsFeaturesFactory(snapshot: Snapshot): (p: Protocol) => number[] {
  const peers = snapshot.protocols.filter((p) => p.listed_at !== null);
  const hasToken = (p: Protocol) => p.gecko_id !== null || p.symbol !== null;
  const fieldRate = peers.filter(hasToken).length / peers.length;
  const byCat = new Map<string, { n: number; withToken: number }>();
  const byChain = new Map<string, { n: number; withToken: number }>();
  for (const p of peers) {
    const key = p.category ?? '(uncategorised)';
    const e = byCat.get(key) ?? { n: 0, withToken: 0 };
    e.n += 1;
    if (hasToken(p)) e.withToken += 1;
    byCat.set(key, e);
    for (const c of p.chains) {
      const ce = byChain.get(c) ?? { n: 0, withToken: 0 };
      ce.n += 1;
      if (hasToken(p)) ce.withToken += 1;
      byChain.set(c, ce);
    }
  }
  // The family a name opens with: another protocol under the same first word that
  // already records a token is the strongest single sign a launch is in the house style.
  const familyToken = new Map<string, number>();
  for (const p of snapshot.protocols) {
    if (!hasToken(p)) continue;
    const word = p.name.replace(/[^A-Za-z ]/g, ' ').trim().split(/\s+/)[0]?.toLowerCase() ?? '';
    if (word.length >= 3) familyToken.set(word, (familyToken.get(word) ?? 0) + 1);
  }
  return (p: Protocol): number[] => {
    const age = ageDays(p, snapshot.as_of) ?? 400;
    const cat = byCat.get(p.category ?? '(uncategorised)') ?? { n: 0, withToken: 0 };
    const share = (cat.withToken + 20 * fieldRate) / (cat.n + 20);
    const chainShare = Math.max(
      fieldRate,
      ...p.chains.map((c) => {
        const ce = byChain.get(c) ?? { n: 0, withToken: 0 };
        return (ce.withToken + 20 * fieldRate) / (ce.n + 20);
      }),
    );
    const word = p.name.replace(/[^A-Za-z ]/g, ' ').trim().split(/\s+/)[0]?.toLowerCase() ?? '';
    const fam = (familyToken.get(word) ?? 0) - (hasToken(p) ? 1 : 0) > 0 ? 1 : 0;
    const lnAge = Math.log(1 + age / 365.25);
    return [
      lnAge,
      share,
      Math.log(Math.max(1, p.tvl_usd) / 1e8),
      clamp(p.change_7d ?? 0, -60, 150) / 100,
      Math.log(Math.max(1, p.chains.length)),
      fam,
      lnAge * lnAge,
      chainShare,
      p.slug.length,
    ];
  };
}

/** Run the odds ladder: each candidate term must lower both Brier tests to be kept. */
function oddsWork(snapshot: Snapshot): OddsWork {
  const rawFeatures = oddsFeaturesFactory(snapshot);
  const peers: OddsRow[] = snapshot.protocols
    .filter((p) => p.listed_at !== null)
    .map((p) => ({ p, y: p.gecko_id !== null || p.symbol !== null ? 1 : 0, z: rawFeatures(p) }))
    .sort((a, b) => (a.p.slug < b.p.slug ? -1 : 1));
  const byDate = [...peers].sort((a, b) => (a.p.listed_at! < b.p.listed_at! ? -1 : 1));
  const wfSplit = Math.floor(byDate.length * 0.6);
  const wfTrain = byDate.slice(0, wfSplit);
  const wfTest = byDate.slice(wfSplit);

  const tenfoldPairs = (active: number[]): { p: number; y: number }[] => {
    const pairs: { p: number; y: number }[] = [];
    for (let fold = 0; fold < 10; fold++) {
      const test = peers.filter((_, i) => i % 10 === fold);
      const train = peers.filter((_, i) => i % 10 !== fold);
      const fit = fitLogit(train, active);
      for (const r of test) pairs.push({ p: fit.predict(r.z), y: r.y });
    }
    return pairs;
  };
  const tenfold = (active: number[]): number => brier(tenfoldPairs(active));
  const wfPairs = (active: number[]): { p: number; y: number }[] => {
    const fit = fitLogit(wfTrain, active);
    return wfTest.map((r) => ({ p: fit.predict(r.z), y: r.y }));
  };
  const wf = (active: number[]): number => brier(wfPairs(active));

  const baseRate = peers.reduce((s, r) => s + r.y, 0) / peers.length;
  const baseBrier = brier(peers.map((r) => ({ p: baseRate, y: r.y })));
  const keptIdx: number[] = [];
  const ladder: LadderStep[] = [
    { term: 'base rate of peers', test_a_label: 'ten-fold', test_a: baseBrier, test_b_label: 'walk-forward', test_b: brier(wfTest.map((r) => ({ p: wfTrain.reduce((s, t) => s + t.y, 0) / wfTrain.length, y: r.y }))), kept: true, note: 'baseline' },
  ];
  let curA = tenfold(keptIdx);
  let curB = wf(keptIdx);
  ODDS_TERMS.forEach((term, i) => {
    const trial = [...keptIdx, i];
    const a = tenfold(trial);
    const b = wf(trial);
    const keep = a < curA && b < curB;
    ladder.push({ term, test_a_label: 'ten-fold', test_a: a, test_b_label: 'walk-forward', test_b: b, kept: keep, note: term.startsWith('control') ? 'must not help' : keep ? 'kept' : 'tested, not kept' });
    if (keep) {
      keptIdx.push(i);
      curA = a;
      curB = b;
    }
  });
  const fit = fitLogit(peers, keptIdx);
  const bandDefs: { band: string; test: (years: number) => boolean }[] = [
    { band: '0 to 1 years', test: (y) => y < 1 },
    { band: '1 to 2 years', test: (y) => y >= 1 && y < 2 },
    { band: '2 to 3 years', test: (y) => y >= 2 && y < 3 },
    { band: '3 or more years', test: (y) => y >= 3 },
  ];
  const bands: AgeBand[] = bandDefs.map(({ band, test }) => {
    const inBand = peers.filter((r) => test((ageDays(r.p, snapshot.as_of) ?? 0) / 365.25));
    return {
      band,
      peers: inBand.length,
      share: inBand.length ? Math.round((inBand.reduce((s, r) => s + r.y, 0) / inBand.length) * 100) / 100 : 0,
      mean_odds: inBand.length ? Math.round((inBand.reduce((s, r) => s + fit.predict(r.z), 0) / inBand.length) * 100) / 100 : 0,
    };
  });
  return {
    peers, ladder, keptIdx, fit, tenfold: curA, wf: curB,
    tenfoldAuc: auc(tenfoldPairs(keptIdx)), wfAuc: auc(wfPairs(keptIdx)),
    baseBrier, bands, rawFeatures,
  };
}

/* ------------------------------------------------------------------ *
 * Farm plans and verdicts.                                           *
 * ------------------------------------------------------------------ */

/** A network fee per transaction by chain, in dollars, as a plan states it. */
function txCostUsd(chain: string): number {
  if (chain === 'Ethereum') return 12;
  if (chain === 'Bitcoin') return 2.5;
  if (chain === 'Solana' || chain === 'Tron') return 0.1;
  return 0.4; // sidechains and L2s: cents to about a dollar
}

function chainCosts(chain: string): string {
  if (chain === 'Ethereum') return 'mainnet gas of roughly $8–35 a transaction';
  if (chain === 'Solana') return 'fees of a few cents a transaction';
  if (chain === 'Bitcoin') return 'network fees of roughly $1–5 a transaction';
  return 'fees of a few cents to about $1 a transaction';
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
        `Keep total volume growing gradually toward five figures over the plan and leave a little margin parked in the account between trades; parked margin plus steady volume is the profile perp venues reward at launch.`,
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

/**
 * The farm plan for one protocol under the board's scenario: five steps, each carrying its
 * cost in network fees over the horizon and the reader's time. Costs come from the chain's
 * fee level and the number of transactions the step implies; the plan's totals price the
 * verdict, so the page and the board can never disagree about what farming costs.
 */
export function farmPlan(p: Protocol, scenario = SCENARIO): PlanStep[] {
  const chain = p.chains[0] ?? 'Ethereum';
  const chain2 = p.chains.find((c) => c !== chain);
  const tx = txCostUsd(chain);
  const costs = chainCosts(chain);
  const [coreA, coreB] = coreSteps(p);
  const steps: PlanStep[] = [];
  steps.push({
    text: `Set up: fund a fresh wallet on ${chain} (${costs}) and open a first position of $${scenario.ticket_usd.toLocaleString('en-US')} in ${p.name}; one real position, held, is worth more to a launch snapshot than fifty dust transactions.`,
    cost_usd: Math.round(2 * tx * 100) / 100,
    minutes: 25,
  });
  steps.push({ text: coreA, cost_usd: Math.round(6 * tx * 100) / 100, minutes: 70 });
  steps.push({ text: coreB, cost_usd: Math.round(5 * tx * 100) / 100, minutes: 55 });
  if (p.change_7d !== null && p.change_7d >= 5) {
    steps.push({
      text: `Ride the momentum carefully: ${p.name}'s TVL grew ${p.change_7d.toFixed(1)}% in the seven days to the snapshot, the kind of inflow that precedes a points season; size in over two or three weeks rather than chasing in one day, and keep every position you open.`,
      cost_usd: Math.round(2 * tx * 100) / 100,
      minutes: 30,
    });
  } else if (p.change_7d !== null && p.change_7d <= -20) {
    steps.push({
      text: `Enter against the drift: ${p.name}'s TVL fell ${Math.abs(p.change_7d).toFixed(1)}% in the seven days to the snapshot, so competition for any future allocation is thinner now; deposit steadily, in smaller tranches, while others are leaving.`,
      cost_usd: Math.round(2 * tx * 100) / 100,
      minutes: 30,
    });
  } else if (chain2 !== undefined) {
    steps.push({
      text: `Spread to a second chain: ${p.name} also runs on ${chain2}; put a quarter of the position there so the address appears in two of the protocol's chain records, which is how multi-chain launches usually count an eligible user.`,
      cost_usd: Math.round((2 * tx + 2 * txCostUsd(chain2)) * 100) / 100,
      minutes: 35,
    });
  } else {
    steps.push({
      text: `Build the paper trail: join ${p.name}'s community channels and governance forum with the same handle, vote on any proposal that opens, and keep a simple log of your transactions; social and governance traces are the tie-breakers launches reach for.`,
      cost_usd: 0,
      minutes: 40,
    });
  }
  steps.push({
    text: `Stay eligible to the end: keep the position open and the wallet active until any snapshot is announced, then, if a token launches, claim in the first window and judge holding against this board's implied value — sell into strength above it, hold below it.`,
    cost_usd: Math.round(1 * tx * 100) / 100,
    minutes: 15,
  });
  return steps;
}

/** Price one row's verdict: the expected drop, less the plan's fees and the capital charge. */
export function verdictFor(row: { tvl_usd: number; implied_value_usd: number; plan: PlanStep[] }, scenario = SCENARIO): Verdict {
  const fees = row.plan.reduce((s, x) => s + x.cost_usd, 0);
  const minutes = row.plan.reduce((s, x) => s + x.minutes, 0);
  const expected = (scenario.ticket_usd / Math.max(row.tvl_usd, 1)) * scenario.drop_share * row.implied_value_usd;
  const capital = scenario.ticket_usd * scenario.tbill_apr * (scenario.horizon_weeks / 52);
  const net = expected - fees - capital;
  const hours = minutes / 60;
  const perHour = hours > 0 ? net / hours : 0;
  const verdict = net <= 0 ? 'Skip' : perHour >= scenario.hurdle_per_hour ? 'Farm' : 'Marginal';
  return {
    expected_drop_usd: Math.round(expected * 100) / 100,
    fees_usd: Math.round(fees * 100) / 100,
    capital_charge_usd: Math.round(capital * 100) / 100,
    net_usd: Math.round(net * 100) / 100,
    hours: Math.round(hours * 10) / 10,
    net_per_hour: Math.round(perHour * 100) / 100,
    verdict,
  };
}

/** The board.json farm steps: the plan's prose with its cost and time riding on each step. */
function farmStepText(step: PlanStep): string {
  const cost = step.cost_usd > 0 ? `about $${step.cost_usd.toFixed(2)} in fees` : 'no network fee';
  return `${step.text} Cost over the plan: ${cost}; time: about ${step.minutes} minutes in all.`;
}

/* ------------------------------------------------------------------ *
 * The board.                                                         *
 * ------------------------------------------------------------------ */

/** Build the ranked board and everything the dashboard shows. */
export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: Radar } {
  const famSizes = new Map<string, number>();
  for (const p of snapshot.protocols) {
    const word = p.name.replace(/[^A-Za-z ]/g, ' ').trim().split(/\s+/)[0]?.toLowerCase() ?? '';
    if (word.length >= 3) famSizes.set(word, (famSizes.get(word) ?? 0) + 1);
  }
  const vw = valueWork(snapshot, famSizes);
  const ow = oddsWork(snapshot);
  const watch = new Set(snapshot.watchlist);
  const asOf = snapshot.as_of;

  const groups = new Map<string, string>();
  const ledgerCounts = new Map<string, number>();
  for (const p of snapshot.protocols) {
    const g = ledgerGroup(p);
    groups.set(p.slug, g);
    ledgerCounts.set(g, (ledgerCounts.get(g) ?? 0) + 1);
  }
  const ledger: LedgerGroup[] = LEDGER_LABELS.map((l) => ({ key: l.key, label: l.label, n: ledgerCounts.get(l.key) ?? 0, ranked: l.ranked }));

  const tradedByCategory = new Map<string, Protocol[]>();
  for (const p of snapshot.protocols) {
    if (groups.get(p.slug) !== 'token_trades') continue;
    const key = p.category ?? '(uncategorised)';
    const arr = tradedByCategory.get(key) ?? [];
    arr.push(p);
    tradedByCategory.set(key, arr);
  }
  for (const arr of tradedByCategory.values()) arr.sort((a, b) => b.mcap_usd! - a.mcap_usd!);

  const peersByCategory = new Map<string, { n: number; withToken: number }>();
  for (const r of ow.peers) {
    const key = r.p.category ?? '(uncategorised)';
    const e = peersByCategory.get(key) ?? { n: 0, withToken: 0 };
    e.n += 1;
    e.withToken += r.y;
    peersByCategory.set(key, e);
  }

  const rankedProtocols = snapshot.protocols
    .filter((p) => groups.get(p.slug) === 'ranked')
    .sort((a, b) => (a.slug < b.slug ? -1 : 1));
  const fitRowOf = (p: Protocol, i: number): FitRow => {
    const next = rankedProtocols[(i + 1) % rankedProtocols.length]!;
    const age = ageDays(p, asOf) ?? 0;
    return {
      p,
      y: 0,
      xSize: Math.log(Math.max(1, p.tvl_usd) / 1e8),
      category: p.category ?? '(uncategorised)',
      family: familyOf(p, famSizes),
      zChain: Math.log(Math.max(1, p.chains.length)),
      zGrowth: clamp(p.change_7d ?? 0, -60, 150) / 100,
      zAge: Math.log(1 + age / 365.25),
      zControl: clamp(next.change_7d ?? 0, -60, 150) / 100,
    };
  };

  interface Priced {
    p: Protocol;
    launch: number;
    odds: number;
    implied: number;
  }
  // The implied value is computed from the rounded launch value and the rounded odds the
  // page prints, so the board's arithmetic reproduces exactly from its own numbers.
  const price = (fit: ValueFit, oddsFit: OddsFit): Priced[] =>
    rankedProtocols.map((p, i) => {
      const launch = Math.round(Math.exp(fit.predict(fitRowOf(p, i))));
      const odds = Math.round(oddsFit.predict(ow.rawFeatures(p)) * 1000) / 1000;
      return { p, launch, odds, implied: Math.max(1, Math.min(VALUE_CAP, Math.round(launch * odds))) };
    });

  const priced = price(vw.fit, ow.fit);

  // Rank ranges from bootstrap refits of both models: resample the traded fit set and the
  // peer set, refit, reprice the board, and read each row's rank across the refits.
  const rng = mulberry32(20261128);
  const rankSamples = new Map<string, number[]>();
  for (const pr of priced) rankSamples.set(pr.p.slug, []);
  const slopeSamples: number[] = [];
  for (let b = 0; b < BOOTSTRAPS; b++) {
    const vSample = Array.from({ length: vw.fitRows.length }, () => vw.fitRows[Math.floor(rng() * vw.fitRows.length)]!);
    const oSample = Array.from({ length: ow.peers.length }, () => ow.peers[Math.floor(rng() * ow.peers.length)]!);
    const bFit = fitValue(vSample, vw.kept);
    slopeSamples.push(bFit.slope);
    const bOdds = fitLogit(oSample, ow.keptIdx);
    const bPriced = price(bFit, bOdds);
    const order = [...bPriced].sort((x, y) => y.implied - x.implied || (x.p.slug < y.p.slug ? -1 : 1));
    order.forEach((pr, idx) => rankSamples.get(pr.p.slug)!.push(idx + 1));
  }
  const slopeMean = slopeSamples.reduce((s, v) => s + v, 0) / slopeSamples.length;
  const slopeSe = Math.sqrt(slopeSamples.reduce((s, v) => s + (v - slopeMean) ** 2, 0) / slopeSamples.length);

  const rows: RadarRow[] = priced.map((pr) => {
    const p = pr.p;
    const plan = farmPlan(p);
    const samples = rankSamples.get(p.slug)!.sort((a, b) => a - b);
    const row: RadarRow = {
      slug: p.slug,
      name: p.name,
      rank: 0,
      implied_value_usd: pr.implied,
      farm_steps: plan.map(farmStepText),
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      change_7d: p.change_7d,
      listed_at: p.listed_at,
      age_days: ageDays(p, asOf),
      watchlist: watch.has(p.slug),
      launch_usd: Math.round(pr.launch),
      odds: Math.round(pr.odds * 1000) / 1000,
      range_lo_usd: Math.max(1, Math.round(pr.launch * Math.exp(vw.residQuantiles.q25) * pr.odds)),
      range_hi_usd: Math.round(pr.launch * Math.exp(vw.residQuantiles.q75) * pr.odds),
      rank_lo: Math.round(quantile(samples, 0.25)),
      rank_hi: Math.round(quantile(samples, 0.75)),
      plan,
      verdict: verdictFor({ tvl_usd: p.tvl_usd, implied_value_usd: pr.implied, plan }),
      comparables: (tradedByCategory.get(p.category ?? '(uncategorised)') ?? []).slice(0, 3).map((c) => ({
        name: c.name,
        symbol: c.symbol,
        mcap_usd: c.mcap_usd!,
        tvl_usd: c.tvl_usd,
        ratio: Math.round((c.mcap_usd! / c.tvl_usd) * 1000) / 1000,
      })),
      peers: (() => {
        const e = peersByCategory.get(p.category ?? '(uncategorised)') ?? { n: 0, withToken: 0 };
        return { category_n: e.n, category_share: e.n ? Math.round((e.withToken / e.n) * 100) / 100 : 0 };
      })(),
      family_token: ow.rawFeatures(p)[5] === 1,
      odds_terms: ow.keptIdx.map((fi, j) => ({
        term: ODDS_TERMS[fi]!,
        contribution: Math.round(ow.fit.beta[j + 1]! * ((ow.rawFeatures(p)[fi]! - ow.fit.means[j]!) / ow.fit.sds[j]!) * 100) / 100,
      })),
      breakeven_ticket_usd: (() => {
        // The ticket at which the expected drop exactly covers fees, the capital
        // charge and the hurdle wage for the plan's hours, pro-rata in TVL.
        const fees = plan.reduce((s, x) => s + x.cost_usd, 0);
        const hours = plan.reduce((s, x) => s + x.minutes, 0) / 60;
        const perDollar = (SCENARIO.drop_share * pr.implied) / Math.max(p.tvl_usd, 1)
          - SCENARIO.tbill_apr * (SCENARIO.horizon_weeks / 52);
        if (perDollar <= 0) return null;
        return Math.round((fees + SCENARIO.hurdle_per_hour * hours) / perDollar);
      })(),
    };
    return row;
  });
  rows.sort((a, b) => b.implied_value_usd - a.implied_value_usd || b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : 1));
  rows.forEach((r, i) => {
    r.rank = i + 1;
    // The bootstrap interquartile range can sit wholly beside the point rank
    // (3 of 203 rows in round 6); widen it to bracket the rank it describes.
    r.rank_lo = Math.min(r.rank_lo, r.rank);
    r.rank_hi = Math.max(r.rank_hi, r.rank);
  });

  const checksum = fnv1a(rows.map((r) => `${r.rank}:${r.slug}:${r.implied_value_usd}`).join('\n'));
  const categories = [...tradedByCategory.entries()]
    .map(([category, arr]) => ({
      category,
      traded: arr.length,
      offset: Math.round(Math.exp(vw.fit.catOffsets.get(category) ?? 0) * 100) / 100,
    }))
    .sort((a, b) => b.traded - a.traded || (a.category < b.category ? -1 : 1));

  const radar: Radar = {
    as_of: asOf,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    rows,
    early_size: rows.filter((r) => !r.watchlist).length,
    live_size: snapshot.protocols.length - rows.length,
    watchlist_size: snapshot.watchlist.length,
    ledger,
    never_ranked: snapshot.protocols
      .filter((p) => isCustody(p) && groups.get(p.slug) !== 'ranked')
      .sort((a, b) => b.tvl_usd - a.tvl_usd)
      .slice(0, 6)
      .map((p) => ({ name: p.name, tvl_usd: p.tvl_usd, group: custodyGroup(p)! })),
    totals: {
      implied_usd: rows.reduce((s, r) => s + r.implied_value_usd, 0),
      tvl_usd: rows.reduce((s, r) => s + r.tvl_usd, 0),
      checksum,
    },
    scenario: { ...SCENARIO },
    value_fit: {
      n: vw.fitRows.length,
      cap_at_100m_usd: Math.round(vw.fit.capAt100m),
      cap_usd: Math.round(vw.fit.capUsd),
      slope: Math.round(vw.fit.slope * 1000) / 1000,
      slope_se: Math.round(slopeSe * 1000) / 1000,
      loo_miss: Math.round(vw.looMiss * 100) / 100,
      wf_miss: Math.round(vw.wfMiss * 100) / 100,
      loo_mean_miss: Math.round(vw.looMeanMiss * 100) / 100,
      wf_mean_miss: Math.round(vw.wfMeanMiss * 100) / 100,
      flat_loo_miss: Math.round(vw.flatLoo * 100) / 100,
      flat_wf_miss: Math.round(vw.flatWf * 100) / 100,
      ladder: vw.ladder.map((s) => ({ ...s, test_a: Math.round(s.test_a * 100) / 100, test_b: Math.round(s.test_b * 100) / 100 })),
      honesty: vw.honesty,
    },
    odds_fit: {
      peers: ow.peers.length,
      with_token: ow.peers.reduce((s, r) => s + r.y, 0),
      base_brier: ow.baseBrier,
      tenfold_brier: ow.tenfold,
      wf_brier: ow.wf,
      tenfold_auc: ow.tenfoldAuc,
      wf_auc: ow.wfAuc,
      ladder: ow.ladder,
      bands: ow.bands,
      coefficients: ow.keptIdx.map((fi, j) => ({ term: ODDS_TERMS[fi]!, value: Math.round(ow.fit.beta[j + 1]! * 1000) / 1000 })),
    },
    model: { categories },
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
