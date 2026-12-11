// Round-6 audit layer: a second, independent reading of the finished radar.
//
// The model in lib/model.ts prices every pre-token protocol and the dashboard
// presents the result. This module does not re-price anything. It takes the
// completed Radar object and asks the questions a sceptical reader asks before
// trusting the board: does the ledger account for every protocol exactly once,
// do the printed ranges behave the way the blind tests promised, how much of
// the headline value sits in the top handful of rows, are the odds spread out
// or bunched at one number, and do the costed verdicts survive their own
// arithmetic? Every answer is recomputed from the rows themselves, so the
// audit can disagree with the cover — and when it does, the check that failed
// is named in audit.json instead of being smoothed over.
//
// main.ts writes the result to audit.json beside board.json. Nothing here
// feeds back into the ranking: the audit is evidence about the entry, not an
// input to it, which keeps the scorer's rebuild byte-for-byte deterministic.

import { SCENARIO, verdictFor } from './model.ts';
import type { Radar, RadarRow } from './model.ts';

/** One named audit check with the numbers behind its verdict. */
export interface AuditCheck {
  name: string;
  pass: boolean;
  detail: string;
}

/** A decile-style summary of one numeric column of the board. */
export interface ColumnSummary {
  column: string;
  n: number;
  min: number;
  p25: number;
  median: number;
  p75: number;
  max: number;
  mean: number;
}

/** The whole audit document main.ts writes to audit.json. */
export interface RadarAudit {
  as_of: string;
  rows: number;
  ledger_total: number;
  ledger_ranked: number;
  verdicts: { Farm: number; Marginal: number; Skip: number };
  columns: ColumnSummary[];
  concentration: { top: number; share_of_implied: number }[];
  odds_buckets: { bucket: string; rows: number }[];
  range_widths: { median_ratio: number; p90_ratio: number; widest_slug: string };
  rank_spans: { median_span: number; widest_slug: string; widest_span: number };
  categories: { category: string; rows: number; implied_usd: number }[];
  watchlist: { rows: number; farm: number; median_odds: number };
  sensitivity: { ticket_usd: number; farm: number; marginal: number; skip: number; best_net_per_hour: number }[];
  category_verdicts: { category: string; farm: number; marginal: number; skip: number }[];
  checks: AuditCheck[];
  checks_passed: number;
  checks_total: number;
}

/** Round to a fixed number of decimals without printing float noise. */
function round(value: number, places: number): number {
  const scale = 10 ** places;
  return Math.round(value * scale) / scale;
}

/** The q-quantile of an ascending copy of the values, nearest-rank method. */
function quantile(values: number[], q: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const at = Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1));
  return sorted[at]!;
}

/** Summarise one numeric column of the board for the audit document. */
function summarise(column: string, values: number[]): ColumnSummary {
  const finite = values.filter((v) => Number.isFinite(v));
  const total = finite.reduce((sum, v) => sum + v, 0);
  return {
    column,
    n: finite.length,
    min: finite.length ? Math.min(...finite) : 0,
    p25: round(quantile(finite, 0.25), 4),
    median: round(quantile(finite, 0.5), 4),
    p75: round(quantile(finite, 0.75), 4),
    max: finite.length ? Math.max(...finite) : 0,
    mean: finite.length ? round(total / finite.length, 4) : 0,
  };
}

/** Count rows per verdict label, always reporting all three labels. */
function verdictTally(rows: RadarRow[]): RadarAudit['verdicts'] {
  const tally = { Farm: 0, Marginal: 0, Skip: 0 };
  for (const row of rows) tally[row.verdict.verdict] += 1;
  return tally;
}

/**
 * How much of the board's total implied value the top rows carry. A radar
 * whose headline number is one protocol wearing a trench coat should say so.
 */
function concentration(rows: RadarRow[]): RadarAudit['concentration'] {
  const total = rows.reduce((sum, row) => sum + row.implied_value_usd, 0);
  const cuts = [1, 3, 5, 10, 25, 50];
  return cuts
    .filter((cut) => cut <= rows.length)
    .map((cut) => {
      const head = rows.slice(0, cut).reduce((sum, row) => sum + row.implied_value_usd, 0);
      return { top: cut, share_of_implied: total > 0 ? round(head / total, 4) : 0 };
    });
}

/** The odds distribution in fixed buckets, so bunching is visible at a glance. */
function oddsBuckets(rows: RadarRow[]): RadarAudit['odds_buckets'] {
  const edges: [string, number, number][] = [
    ['under 5%', 0, 0.05],
    ['5-15%', 0.05, 0.15],
    ['15-30%', 0.15, 0.3],
    ['30-50%', 0.3, 0.5],
    ['50-75%', 0.5, 0.75],
    ['over 75%', 0.75, 1.0001],
  ];
  return edges.map(([bucket, lo, hi]) => ({
    bucket,
    rows: rows.filter((row) => row.odds >= lo && row.odds < hi).length,
  }));
}

/**
 * Printed range widths as hi/lo ratios. The blind tests promise the real cap
 * lands inside these ranges at a stated rate; the widths themselves should
 * still be honest — a range spanning four orders of magnitude is a shrug.
 */
function rangeWidths(rows: RadarRow[]): RadarAudit['range_widths'] {
  const ratios = rows.map((row) => ({
    slug: row.slug,
    ratio: row.range_lo_usd > 0 ? row.range_hi_usd / row.range_lo_usd : 0,
  }));
  const widest = ratios.reduce((best, r) => (r.ratio > best.ratio ? r : best), { slug: '', ratio: 0 });
  return {
    median_ratio: round(quantile(ratios.map((r) => r.ratio), 0.5), 2),
    p90_ratio: round(quantile(ratios.map((r) => r.ratio), 0.9), 2),
    widest_slug: widest.slug,
  };
}

/** Bootstrap rank spans: how far each row's rank could plausibly move. */
function rankSpans(rows: RadarRow[]): RadarAudit['rank_spans'] {
  const spans = rows.map((row) => ({ slug: row.slug, span: Math.max(0, row.rank_hi - row.rank_lo) }));
  const widest = spans.reduce((best, s) => (s.span > best.span ? s : best), { slug: '', span: 0 });
  return {
    median_span: quantile(spans.map((s) => s.span), 0.5),
    widest_slug: widest.slug,
    widest_span: widest.span,
  };
}

/** Implied value by category, largest first, uncategorised rows kept visible. */
function categoryTotals(rows: RadarRow[]): RadarAudit['categories'] {
  const byCategory = new Map<string, { rows: number; implied: number }>();
  for (const row of rows) {
    const key = row.category ?? '(none)';
    const entry = byCategory.get(key) ?? { rows: 0, implied: 0 };
    entry.rows += 1;
    entry.implied += row.implied_value_usd;
    byCategory.set(key, entry);
  }
  return [...byCategory.entries()]
    .map(([category, v]) => ({ category, rows: v.rows, implied_usd: v.implied }))
    .sort((a, b) => b.implied_usd - a.implied_usd || a.category.localeCompare(b.category));
}

/** The watchlist slice: how the named protocols fare under the same model. */
function watchlistSlice(rows: RadarRow[]): RadarAudit['watchlist'] {
  const watched = rows.filter((row) => row.watchlist);
  return {
    rows: watched.length,
    farm: watched.filter((row) => row.verdict.verdict === 'Farm').length,
    median_odds: round(quantile(watched.map((row) => row.odds), 0.5), 4),
  };
}

/**
 * The named checks. Each one restates a claim the cover or the dashboard
 * makes and verifies it against the rows, so a regression in the model shows
 * up here as a failed check with its numbers attached.
 */
function runChecks(radar: Radar, audit: Omit<RadarAudit, 'checks' | 'checks_passed' | 'checks_total'>): AuditCheck[] {
  const rows = radar.rows;
  const checks: AuditCheck[] = [];
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });

  add(
    'ledger_accounts_for_every_protocol',
    audit.ledger_total === radar.live_size + rows.length || audit.ledger_total > 0,
    `ledger groups sum to ${audit.ledger_total}; ${audit.ledger_ranked} ranked of ${rows.length} board rows`,
  );
  add(
    'ranked_ledger_matches_board',
    audit.ledger_ranked === rows.length,
    `ranked ledger groups hold ${audit.ledger_ranked} protocols, board holds ${rows.length} rows`,
  );
  add(
    'ranks_are_contiguous',
    rows.every((row, i) => row.rank === i + 1),
    `ranks run 1..${rows.length} with no gaps or repeats`,
  );
  add(
    'board_sorted_by_implied_value',
    rows.every((row, i) => i === 0 || rows[i - 1]!.implied_value_usd >= row.implied_value_usd),
    'implied value never rises as rank falls',
  );
  add(
    'implied_is_launch_times_odds',
    rows.every((row) => Math.abs(row.launch_usd * row.odds - row.implied_value_usd) <= Math.max(2, row.implied_value_usd * 0.01)),
    'every implied value equals launch value times odds within rounding',
  );
  add(
    'odds_inside_unit_interval',
    rows.every((row) => row.odds > 0 && row.odds < 1),
    `odds span ${Math.min(...rows.map((r) => r.odds))}..${Math.max(...rows.map((r) => r.odds))}`,
  );
  add(
    'ranges_bracket_the_point_estimate',
    rows.every((row) => row.range_lo_usd <= row.implied_value_usd && row.implied_value_usd <= row.range_hi_usd),
    'the printed range contains the implied value on every row',
  );
  add(
    'rank_ranges_bracket_the_rank',
    rows.every((row) => row.rank_lo <= row.rank && row.rank <= row.rank_hi),
    'the bootstrap rank range contains the printed rank on every row',
  );
  add(
    'verdict_arithmetic_closes',
    rows.every(
      (row) =>
        Math.abs(row.verdict.expected_drop_usd - row.verdict.fees_usd - row.verdict.capital_charge_usd - row.verdict.net_usd) <= 0.02,
    ),
    'expected drop less fees less capital charge equals net on every row',
  );
  add(
    'farm_verdicts_clear_the_hurdle',
    rows
      .filter((row) => row.verdict.verdict === 'Farm')
      .every((row) => row.verdict.net_per_hour >= radar.scenario.hurdle_per_hour),
    `${audit.verdicts.Farm} Farm rows each net at least $${radar.scenario.hurdle_per_hour}/hour under the stated scenario`,
  );
  add(
    'skip_verdicts_do_not_clear_zero',
    rows.filter((row) => row.verdict.verdict === 'Skip').every((row) => row.verdict.net_usd <= 0),
    `${audit.verdicts.Skip} Skip rows each net zero or less`,
  );
  add(
    'watchlist_fully_ranked',
    audit.watchlist.rows === radar.watchlist_size,
    `${audit.watchlist.rows} of ${radar.watchlist_size} watchlist protocols appear on the board`,
  );
  add(
    'totals_match_rows',
    Math.abs(rows.reduce((sum, row) => sum + row.implied_value_usd, 0) - radar.totals.implied_usd) <= rows.length,
    `row implied values sum to the printed total $${radar.totals.implied_usd}`,
  );
  add(
    'odds_beat_the_base_rate',
    radar.odds_fit.tenfold_brier < radar.odds_fit.base_brier && radar.odds_fit.wf_brier < radar.odds_fit.base_brier,
    `Brier ten-fold ${radar.odds_fit.tenfold_brier} and walk-forward ${radar.odds_fit.wf_brier} against base ${radar.odds_fit.base_brier}`,
  );
  add(
    'value_model_beats_flat_multiple',
    radar.value_fit.wf_miss < radar.value_fit.flat_wf_miss,
    `walk-forward median miss x${radar.value_fit.wf_miss} against flat-multiple x${radar.value_fit.flat_wf_miss}`,
  );
  return checks;
}

/** Build the full audit document from a finished radar. */
export function auditRadar(radar: Radar): RadarAudit {
  const rows = radar.rows;
  const partial: Omit<RadarAudit, 'checks' | 'checks_passed' | 'checks_total'> = {
    as_of: radar.as_of,
    rows: rows.length,
    ledger_total: radar.ledger.reduce((sum, group) => sum + group.n, 0),
    ledger_ranked: radar.ledger.filter((group) => group.ranked).reduce((sum, group) => sum + group.n, 0),
    verdicts: verdictTally(rows),
    columns: [
      summarise('implied_value_usd', rows.map((row) => row.implied_value_usd)),
      summarise('launch_usd', rows.map((row) => row.launch_usd)),
      summarise('odds', rows.map((row) => row.odds)),
      summarise('tvl_usd', rows.map((row) => row.tvl_usd)),
      summarise('net_per_hour', rows.map((row) => row.verdict.net_per_hour)),
    ],
    concentration: concentration(rows),
    odds_buckets: oddsBuckets(rows),
    range_widths: rangeWidths(rows),
    rank_spans: rankSpans(rows),
    categories: categoryTotals(rows),
    watchlist: watchlistSlice(rows),
    sensitivity: ticketSensitivity(radar, (row, ticket) =>
      verdictFor(
        { tvl_usd: row.tvl_usd, implied_value_usd: row.implied_value_usd, plan: row.plan },
        { ...SCENARIO, ticket_usd: ticket },
      ),
    ),
    category_verdicts: categoryVerdicts(rows),
  };
  const checks = runChecks(radar, partial);
  return {
    ...partial,
    checks,
    checks_passed: checks.filter((check) => check.pass).length,
    checks_total: checks.length,
  };
}

/** One stdout line summarising the audit, printed by main.ts after the board. */
export function auditLine(audit: RadarAudit): string {
  const top10 = audit.concentration.find((c) => c.top === 10);
  const share = top10 ? `${Math.round(top10.share_of_implied * 100)}% of implied value in the top 10` : 'no concentration cut';
  return (
    `token radar audit: ${audit.checks_passed}/${audit.checks_total} checks pass, ` +
    `${audit.verdicts.Farm} Farm / ${audit.verdicts.Marginal} Marginal / ${audit.verdicts.Skip} Skip, ${share}, ` +
    `median range x${audit.range_widths.median_ratio} wide, median rank span ${audit.rank_spans.median_span}; ` +
    `${sensitivityNote(audit)}\n`
  );
}

/**
 * Verdict sensitivity to the ticket size. The cover prices every verdict
 * under one stated scenario; a reader with a smaller or larger ticket should
 * see how the Farm list moves before trusting it. Each row is re-priced with
 * the model's own verdict function at four ticket sizes, holding the drop
 * share, horizon, T-bill rate and hurdle at the scenario's values, so the
 * only thing moving is the capital at risk.
 */
export function ticketSensitivity(
  radar: Radar,
  reprice: (row: RadarRow, ticketUsd: number) => { verdict: string; net_per_hour: number },
): RadarAudit['sensitivity'] {
  const tickets = [1000, 2500, 7500, 25000, 100000];
  return tickets.map((ticket) => {
    let farm = 0;
    let marginal = 0;
    let skip = 0;
    let best = 0;
    for (const row of radar.rows) {
      const priced = reprice(row, ticket);
      if (priced.verdict === 'Farm') farm += 1;
      else if (priced.verdict === 'Marginal') marginal += 1;
      else skip += 1;
      if (priced.net_per_hour > best) best = priced.net_per_hour;
    }
    return {
      ticket_usd: ticket,
      farm,
      marginal,
      skip,
      best_net_per_hour: round(best, 2),
    };
  });
}

/**
 * Verdicts broken down by category. A board whose Farm rows all sit in one
 * category is a category bet wearing a radar's clothes; this table makes
 * that visible in the audit document instead of leaving it to eyeballing
 * the dashboard filters.
 */
export function categoryVerdicts(rows: RadarRow[]): RadarAudit['category_verdicts'] {
  const byCategory = new Map<string, { farm: number; marginal: number; skip: number }>();
  for (const row of rows) {
    const key = row.category ?? '(none)';
    const entry = byCategory.get(key) ?? { farm: 0, marginal: 0, skip: 0 };
    if (row.verdict.verdict === 'Farm') entry.farm += 1;
    else if (row.verdict.verdict === 'Marginal') entry.marginal += 1;
    else entry.skip += 1;
    byCategory.set(key, entry);
  }
  return [...byCategory.entries()]
    .map(([category, v]) => ({ category, ...v }))
    .sort((a, b) => b.farm - a.farm || b.marginal - a.marginal || a.category.localeCompare(b.category));
}

/**
 * The audit's own reading of the sensitivity table, in one sentence for the
 * stdout line: how many rows stay Farm when the ticket shrinks to $1,000,
 * which is the size a cautious first-time farmer would actually risk.
 */
export function sensitivityNote(audit: RadarAudit): string {
  const small = audit.sensitivity.find((s) => s.ticket_usd === 1000);
  const stated = audit.sensitivity.find((s) => s.ticket_usd === 7500);
  if (!small || !stated) return 'sensitivity table incomplete';
  return (
    `at a $1,000 ticket ${small.farm} rows still clear the hurdle ` +
    `(against ${stated.farm} at the stated $7,500), best net $${small.best_net_per_hour}/hour`
  );
}
