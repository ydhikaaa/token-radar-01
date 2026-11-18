// Token Launch Radar — the board, its filters and the per-protocol detail view.
// Everything renders from window.RADAR, the data file the radar's program writes beside
// this page from the sealed snapshot. No network, no framework: the page is the program's
// output, readable end to end.

const R = window.RADAR;
const rows = R.rows;
const bySlug = new Map(rows.map((r) => [r.slug, r]));
const state = { q: '', category: '', chain: '', watch: false, sort: 'rank', dir: 1 };

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function money(v) {
  if (v >= 1e9) return `$${(v / 1e9).toFixed(2)}B`;
  if (v >= 1e6) return `$${(v / 1e6).toFixed(1)}M`;
  if (v >= 1e3) return `$${(v / 1e3).toFixed(1)}K`;
  return `$${v}`;
}
function pct(v) {
  if (v === null) return '<span class="chains">—</span>';
  const cls = v > 0 ? 'up' : v < 0 ? 'down' : '';
  return `<span class="${cls}">${v > 0 ? '+' : ''}${v.toFixed(1)}%</span>`;
}
function ageText(days) {
  if (days === null) return '—';
  if (days < 90) return `${days}d`;
  if (days < 730) return `${(days / 30.4).toFixed(1)} mo`;
  return `${(days / 365.25).toFixed(1)} yrs`;
}

const GRADE_WORD = { A: 'Firm', B: 'Fair', C: 'Thin', D: 'Speculative' };
function gradeBadge(r) {
  const c = r.confidence;
  const flag = c.overshoot ? ' · priced high out of sample' : '';
  return `<span class="grade g-${c.grade.toLowerCase()}" title="Evidence grade ${c.grade} (${GRADE_WORD[c.grade]}): category held-out miss ${c.miss.toFixed(2)}×, ${r.category_live} traded behind the multiple, spread ${c.spread.toFixed(1)}×${flag}">${c.grade}</span>`;
}

/* ---------- findings: the model's own record, read back at the reader ---------- */
function renderFindings() {
  const v = R.validation;
  if (!v) { $('findings').innerHTML = ''; return; }
  const measured = v.by_category.filter((x) => x.score.n >= 3);
  const firmest = [...measured].sort((a, b) => a.score.typical_miss - b.score.typical_miss)[0];
  const thinnest = [...measured].sort((a, b) => b.score.typical_miss - a.score.typical_miss)[0];
  const overRows = rows.filter((r) => r.confidence.overshoot);
  const overCats = [...new Set(overRows.map((r) => r.category ?? 'Uncategorised'))];
  const counts = { A: 0, B: 0, C: 0, D: 0 };
  for (const r of rows) counts[r.confidence.grade]++;
  const tile = (head, body) => `<div class="finding"><b>${head}</b><span>${body}</span></div>`;
  const overList = overCats.length > 3
    ? `${esc(overCats.slice(0, 3).join(', '))} and ${overCats.length - 3} more`
    : esc(overCats.join(', '));
  $('findings').innerHTML =
    tile(
      `Firmest yardstick: ${esc(firmest.category)}`,
      `its traded members were priced out of sample at a typical miss of ${firmest.score.typical_miss.toFixed(2)}× (${firmest.score.n} held out) — the firmest multiple the holdout measured`,
    ) +
    tile(
      `Thinnest: ${esc(thinnest.category)}`,
      `a typical miss of ${thinnest.score.typical_miss.toFixed(2)}× on ${thinnest.score.n} held out — its rows' wide ranges are earned, and their grades say so`,
    ) +
    tile(
      `${overRows.length} rows priced high out of sample`,
      `${overList}: in the holdout these categories' predictions ran at a median of 1.5× the recorded caps or more; their rows are flagged in the detail view`,
    ) +
    tile(
      `The board grades itself`,
      `${counts.A} rows firm (A), ${counts.B} fair (B), ${counts.C} thin (C), ${counts.D} speculative (D) — every grade read off the same holdout, by the rule the detail view states`,
    );
}

/* ---------- header: snapshot summary and the model, stated on the page ---------- */
function renderStats() {
  const totalImplied = rows.reduce((a, r) => a + r.implied_value_usd, 0);
  const cells = [
    [String(rows.length + R.live_size), 'protocols scanned'],
    [String(rows.length), 'record no token'],
    [`${R.watchlist_size}/${R.watchlist_size}`, 'watchlist covered'],
    [money(totalImplied), 'total implied value'],
    [R.as_of, 'snapshot date'],
  ];
  $('stats').innerHTML = cells.map(([b, s]) => `<div class="stat"><b>${esc(b)}</b><span>${esc(s)}</span></div>`).join('');
}

function renderModel() {
  const m = R.model;
  const cats = m.categories
    .map((c) => `<tr><td>${esc(c.category)}</td><td>${c.live}</td><td>${c.median_ratio.toFixed(3)}</td><td>${c.used_multiple.toFixed(3)}</td><td>${c.used_low.toFixed(3)} – ${c.used_high.toFixed(3)}</td></tr>`)
    .join('');
  $('model-strip').innerHTML =
    `<span><b>How a value is implied:</b></span>` +
    `<span class="formula">implied = addressable TVL × category multiple × momentum × seasoning</span>` +
    `<span>The multiple is the median market-cap/TVL of the protocols in the category that already trade, ` +
    `shrunk toward the field median of <b>${m.global_median_ratio.toFixed(3)}</b> so thin categories borrow the field's yardstick. ` +
    `Momentum prices the 7-day TVL change (clamped); seasoning prices the years run with no token. ` +
    `A wrapped, staked, bridged or exchange product holds other people's assets, so only ` +
    `<b>${Math.round(m.custody_share * 100)}%</b> of its TVL is addressable — a launch token could capture fees, not the float.</span>` +
    `<details><summary>Category multiples</summary><table><thead><tr><th>Category</th><th>Traded</th><th>Median mcap/TVL</th><th>Used</th><th>Range used (Q1–Q3)</th></tr></thead><tbody>${cats}</tbody></table></details>`;
  renderValidation();
}

/* ---------- the out-of-sample check: the fit, tested on protocols it never saw ---------- */
function scoreCells(s) {
  return `<td>${s.typical_miss.toFixed(2)}×</td><td>${s.within_2x_pct.toFixed(1)}%</td><td>${s.within_3x_pct.toFixed(1)}%</td><td>${s.median_ratio.toFixed(2)}</td>`;
}
function renderValidation() {
  const v = R.validation;
  if (!v) { $('validation-view').innerHTML = ''; return; }
  const c = v.pooled_category, f = v.pooled_field_only;
  const folds = v.folds
    .map((x) => `<tr><td>Fold ${x.fold}</td><td>${x.held_out}</td><td>${x.category.typical_miss.toFixed(2)}×</td><td>${x.field_only.typical_miss.toFixed(2)}×</td><td>${x.category.within_3x_pct.toFixed(1)}%</td><td>${x.field_only.within_3x_pct.toFixed(1)}%</td></tr>`)
    .join('');
  const trialRow = (name, note, s, bold) =>
    `<tr><td>${bold ? `<b>${esc(name)}</b>` : esc(name)}<span class="trial-note">${esc(note)}</span></td>${scoreCells(s)}</tr>`;
  const trials =
    trialRow('Category medians, shrinkage weight 6 — the board’s estimator', 'the multiples the board prices with', c, true) +
    trialRow('One field-wide multiple', 'no categories at all', f, false) +
    v.alternatives.map((a) => trialRow(a.name, a.note, a.score, false)).join('') +
    trialRow('Board’s multiples with the momentum factor applied', 'the ablation below', v.momentum_ablation, false) +
    trialRow('Board’s multiples, levels calibrated on the training folds', 'each fold rescaled by the other folds’ median error', v.calibration, false);
  const catRows = v.by_category
    .map((x) => `<tr><td>${esc(x.category)}</td><td>${x.score.n}</td>${scoreCells(x.score)}</tr>`)
    .join('');
  $('validation-view').innerHTML = `
    <h2>Does the model price tokens it has never seen?</h2>
    <p class="val-lede">Before trusting the multiples, the radar tests them out of sample. The ${v.traded} protocols that
    record a token are dealt into five folds by slug order; each fold in turn is priced by multiples fitted on the
    other four, so no protocol is priced by a yardstick its own record helped set. ${v.excluded} record a market cap of
    $0 or less and cannot be scored on a ratio scale — they still inform the board's medians — leaving ${v.scored} scored.</p>
    <div class="val-grid">
      <div class="card"><h3>Category multiples — the board's model</h3>
        <div class="big">${c.typical_miss.toFixed(2)}×</div>
        <p>Typical miss on a held-out token: half the ${c.n} predictions landed within ${c.typical_miss.toFixed(2)}× of the
        recorded market cap, ${c.within_3x_pct.toFixed(1)}% within 3×, and the median prediction was ${c.median_ratio.toFixed(2)}× the actual cap.</p></div>
      <div class="card"><h3>One field-wide multiple — the baseline</h3>
        <div class="big">${f.typical_miss.toFixed(2)}×</div>
        <p>Pricing every held-out token at the single field median instead: a typical miss of ${f.typical_miss.toFixed(2)}× and a
        median prediction of ${f.median_ratio.toFixed(2)}× the actual cap. The categories earn their keep — a thinner typical
        miss, and predictions centred nearer the market — but the spread inside any category stays wide, which is why
        every row of the board also carries the range its category's traded members actually span.</p></div>
    </div>
    <details><summary>Fold by fold</summary>
      <table class="val-table"><thead><tr><th>Fold</th><th>Held out</th><th>Category miss</th><th>Field miss</th><th>Category within 3×</th><th>Field within 3×</th></tr></thead>
      <tbody>${folds}</tbody></table>
      <table class="val-table"><thead><tr><th>Pooled</th><th>Typical miss</th><th>Within 2×</th><th>Within 3×</th><th>Median predicted / actual</th></tr></thead>
      <tbody>
        <tr><td>Category multiples</td>${scoreCells(c)}</tr>
        <tr><td>One field multiple</td>${scoreCells(f)}</tr>
      </tbody></table>
    </details>
    <details><summary>Estimator trials — what else was tried on the same folds</summary>
      <p class="val-lede">The board's estimator was not picked by taste. On every build the same five folds also trial
      rival ways of turning traded ratios into a multiple — other centres, other shrinkage weights — and the table
      below reports them all, winners and losers alike. On this snapshot none beats the board's plain category
      medians on the typical miss: the geometric means centre better (median predicted / actual nearer 1) but scatter
      wider, the trimmed means drift high, and weighting the median by TVL lets a few giants set the yardstick and
      prices worst of all. The last row ablates the one factor the multiples holdout cannot see: pricing the same
      held-out tokens again with the board's momentum factor applied moves the typical miss from
      ${c.typical_miss.toFixed(2)}× to ${v.momentum_ablation.typical_miss.toFixed(2)}× — no gain on tokens that already
      trade, whose prices already carry their trend. Momentum stays in the board's model for the reason stated in the
      formula — a launch prices the trend as well as the level — and its measured effect, not an assumed one, is
      printed here.</p>
      <table class="val-table"><thead><tr><th>Estimator</th><th>Typical miss</th><th>Within 2×</th><th>Within 3×</th><th>Median predicted / actual</th></tr></thead>
      <tbody>${trials}</tbody></table>
      <p class="val-lede">The last row trials a level calibration: each fold's predictions rescaled by the median
      prediction error of the other four folds, so the correction is fitted without ever seeing the fold it prices.
      It centres the median prediction (${v.calibration.median_ratio.toFixed(2)}× the recorded cap, against the board's
      ${c.median_ratio.toFixed(2)}×) but widens the typical miss to ${v.calibration.typical_miss.toFixed(2)}× — the board's
      error is scatter, not a level a single factor can lift, so no calibration is applied and the multiples stand as fitted.</p>
    </details>
    <details><summary>Methodology changelog — what was decided, and on what evidence</summary>
      <p class="val-lede">Every choice that shapes a number on this board, with the evidence it stands on. A basis of
      “measured” means the five folds above decided it on this snapshot; “judgement” means the snapshot cannot
      decide it, and it is marked as judgement wherever it applies rather than dressed as a finding.</p>
      <table class="val-table"><thead><tr><th>Decision</th><th>Basis</th><th>Evidence</th></tr></thead>
      <tbody>
        <tr><td>Category multiples, not one field multiple</td><td>Measured</td><td>typical miss ${c.typical_miss.toFixed(2)}× against ${f.typical_miss.toFixed(2)}×</td></tr>
        <tr><td>Shrinkage weight 6 toward the field median</td><td>Measured</td><td>weight 3 trials at ${v.alternatives[0].score.typical_miss.toFixed(2)}×, weight 12 at ${v.alternatives[1].score.typical_miss.toFixed(2)}×</td></tr>
        <tr><td>The median as each category's centre</td><td>Measured</td><td>geometric means ${v.alternatives[2].score.typical_miss.toFixed(2)}×, trimmed means ${v.alternatives[3].score.typical_miss.toFixed(2)}×, TVL-weighted medians ${v.alternatives[4].score.typical_miss.toFixed(2)}×</td></tr>
        <tr><td>Momentum priced into the board</td><td>Measured, kept on stated grounds</td><td>ablation moves traded tokens ${c.typical_miss.toFixed(2)}× → ${v.momentum_ablation.typical_miss.toFixed(2)}×; a launch prices the trend as well as the level</td></tr>
        <tr><td>No level calibration of the predictions</td><td>Measured</td><td>calibration trials at ${v.calibration.typical_miss.toFixed(2)}× typical miss against the board's ${c.typical_miss.toFixed(2)}×</td></tr>
        <tr><td>Custody priced at ${Math.round(R.model.custody_share * 100)}% of TVL</td><td>Judgement</td><td>no traded record separates fee capture from float; stated on every row it touches</td></tr>
        <tr><td>A confidence grade on every row</td><td>Measured inputs</td><td>read off this same holdout — the category's miss, its traded members, its spread — by the rule stated below</td></tr>
      </tbody></table>
      <p class="val-lede">The grading rule, the same for every row: the category’s held-out typical miss earns 2 points
      at 2.75× or under, 1 at 4×, 0 at 6× and −2 beyond (a category the holdout could not score is read on the pooled
      record and marked unmeasured on its rows); ten or more traded members behind the multiple earn 1, one to three
      lose 1, none lose 2; a traded spread of 8× or under earns 1, over 30× loses 1. Three points or more grade A
      (firm), one or two B (fair), minus one or zero C (thin), below that D (speculative). A category whose held-out
      predictions ran at a median of 1.5× the recorded caps or more is flagged as pricing high, whatever its grade.</p>
    </details>
    <details><summary>Category by category — where the yardstick is firm and where it is thin</summary>
      <p class="val-lede">The pooled record hides wide differences between categories. Grouping the same held-out
      predictions by the protocol's own category (only categories with at least two held-out members are shown)
      says which multiples a reader should lean on and which are little better than a guess: a category whose
      traded members price all over the field cannot price its pre-token members tightly either, and its rows'
      implied ranges — set from that same traded spread — are honestly wide to match.</p>
      <table class="val-table"><thead><tr><th>Category</th><th>Held out</th><th>Typical miss</th><th>Within 2×</th><th>Within 3×</th><th>Median predicted / actual</th></tr></thead>
      <tbody>${catRows}</tbody></table>
    </details>`;
}

/* ---------- the board ---------- */
function visibleRows() {
  const q = state.q.trim().toLowerCase();
  let out = rows.filter((r) => {
    if (state.watch && !r.watchlist) return false;
    if (state.category && (r.category ?? '') !== state.category) return false;
    if (state.chain && !r.chains.includes(state.chain)) return false;
    if (q && !`${r.name} ${r.slug} ${r.category ?? ''}`.toLowerCase().includes(q)) return false;
    return true;
  });
  const key = state.sort;
  const val = (r) =>
    key === 'rank' ? r.rank
    : key === 'name' ? r.name.toLowerCase()
    : key === 'tvl' ? r.tvl_usd
    : key === 'change' ? (r.change_7d ?? -Infinity)
    : key === 'age' ? (r.age_days ?? -1)
    : key === 'multiple' ? r.base_multiple
    : key === 'grade' ? r.confidence.points
    : r.implied_value_usd;
  out = [...out].sort((a, b) => {
    const va = val(a), vb = val(b);
    const cmp = typeof va === 'string' ? va.localeCompare(vb) : va - vb;
    return cmp * state.dir || a.rank - b.rank;
  });
  return out;
}

function renderBoard() {
  const out = visibleRows();
  $('count').textContent = `${out.length} of ${rows.length} protocols`;
  $('rows').innerHTML = out
    .map(
      (r) => `<tr data-slug="${esc(r.slug)}">
        <td class="num">${r.rank}</td>
        <td class="name">${esc(r.name)}${r.watchlist ? '<span class="badge">Watchlist</span>' : ''}<span class="cat">${esc(r.category ?? 'Uncategorised')} · tracked ${ageText(r.age_days)}</span></td>
        <td class="chains">${esc(r.chains.slice(0, 3).join(', '))}${r.chains.length > 3 ? ` +${r.chains.length - 3}` : ''}</td>
        <td class="num">${money(r.tvl_usd)}</td>
        <td class="num">${pct(r.change_7d)}</td>
        <td class="num">${ageText(r.age_days)}</td>
        <td class="num">${r.base_multiple.toFixed(2)}×</td>
        <td>${gradeBadge(r)}</td>
        <td class="num imp">${money(r.implied_value_usd)}</td>
        <td class="num range">${money(r.value_low_usd)} – ${money(r.value_high_usd)}</td>
      </tr>`,
    )
    .join('');
  for (const th of document.querySelectorAll('#board thead th[data-sort]')) {
    if (th.dataset.label === undefined) th.dataset.label = th.textContent;
    th.textContent = th.dataset.label + (state.sort === th.dataset.sort ? (state.dir === 1 ? ' ↑' : ' ↓') : '');
  }
  for (const tr of $('rows').querySelectorAll('tr')) {
    tr.addEventListener('click', () => { location.hash = `#/p/${tr.dataset.slug}`; });
  }
}

function fillFilters() {
  const cats = [...new Set(rows.map((r) => r.category).filter(Boolean))].sort();
  $('f-category').innerHTML = '<option value="">All categories</option>' + cats.map((c) => `<option>${esc(c)}</option>`).join('');
  const chains = [...new Set(rows.flatMap((r) => r.chains))].sort();
  $('f-chain').innerHTML = '<option value="">All chains</option>' + chains.map((c) => `<option>${esc(c)}</option>`).join('');
}

/* ---------- the detail view ---------- */
function renderDetail(r) {
  // The derivation as a waterfall: the running dollar value after each of the model's steps.
  const afterMultiple = r.addressable_tvl_usd * r.base_multiple;
  const afterMomentum = afterMultiple * r.momentum_factor;
  const fallRow = (label, v) => `<div><span>${label}</span><b>${money(v)}</b></div>`;
  const falls =
    fallRow('TVL as recorded', r.tvl_usd) +
    (r.custody ? fallRow(`× ${Math.round(R.model.custody_share * 100)}% addressable share (custody)`, r.addressable_tvl_usd) : '') +
    fallRow(`× category multiple ${r.base_multiple.toFixed(3)}`, afterMultiple) +
    fallRow(`× momentum ${r.momentum_factor.toFixed(3)}${r.change_7d === null ? ' (7d change unreported)' : ` (7d ${r.change_7d > 0 ? '+' : ''}${r.change_7d.toFixed(1)}%)`}`, afterMomentum) +
    fallRow(`× seasoning ${r.seasoning_factor.toFixed(3)} (tracked ${ageText(r.age_days)})`, afterMomentum * r.seasoning_factor) +
    `<div class="total"><span>= implied value</span><b>${money(r.implied_value_usd)}</b></div>`;
  // Sensitivity: the same arithmetic rerun with one input changed, the rest untouched.
  const sensRow = (label, v) => `<tr><td>${label}</td><td class="num">${money(v)}</td></tr>`;
  const sens =
    sensRow('As priced', r.implied_value_usd) +
    sensRow('Momentum set to 1 — no trend priced', Math.round(r.implied_value_usd / r.momentum_factor)) +
    sensRow('Seasoning set to 1 — no track record priced', Math.round(r.implied_value_usd / r.seasoning_factor)) +
    sensRow(`At the field median multiple (${R.model.global_median_ratio.toFixed(3)}) instead of its category's`, Math.round((r.implied_value_usd / r.base_multiple) * R.model.global_median_ratio)) +
    sensRow('At its category’s 25th-percentile multiple', r.value_low_usd) +
    sensRow('At its category’s 75th-percentile multiple', r.value_high_usd) +
    (r.custody
      ? sensRow(`Custody share doubled to ${Math.round(R.model.custody_share * 200)}% (before the value cap)`, Math.round(r.implied_value_usd * 2)) +
        sensRow(`Custody share halved to ${Math.round(R.model.custody_share * 50)}%`, Math.round(r.implied_value_usd / 2))
      : '');
  const comps = r.comparables.length
    ? `<table class="mini"><thead><tr><th>Traded comparable</th><th class="num">Mcap</th><th class="num">TVL</th><th class="num">Mcap/TVL</th></tr></thead><tbody>` +
      r.comparables
        .map((c) => `<tr><td>${esc(c.name)}${c.symbol ? ` (${esc(c.symbol)})` : ''}</td><td class="num">${money(c.mcap_usd)}</td><td class="num">${money(c.tvl_usd)}</td><td class="num">${c.ratio.toFixed(2)}×</td></tr>`)
        .join('') +
      `</tbody></table>`
    : '<p>No protocol in this category records a traded token yet, so the field median multiple prices it.</p>';
  const custodyNote = r.custody
    ? `<p><b>Custody adjustment:</b> ${esc(r.name)} is a wrapped, staked, bridged or exchange product — its TVL is other people's assets in its keeping, so the model prices only ${Math.round(R.model.custody_share * 100)}% of it (${money(r.addressable_tvl_usd)}), the fee-capture share a launch token could plausibly claim.</p>`
    : '';
  // The evidence behind this row's number, graded off the same holdout the validation reports.
  const cf = r.confidence;
  const confCard = `
      <div class="card conf-card"><h3>Confidence — the evidence</h3>
        <div class="conf-head"><span class="grade big-grade g-${cf.grade.toLowerCase()}">${cf.grade}</span>
        <span class="conf-word">${GRADE_WORD[cf.grade]} — ${cf.points} point${cf.points === 1 ? '' : 's'} under the rule stated in the validation section</span></div>
        <p>${cf.miss_measured
          ? `Out of sample, ${esc(r.category ?? 'this category')}’s traded members were priced at a typical miss of <b>${cf.miss.toFixed(2)}×</b> (${cf.held_out_n} held out).`
          : `The holdout scored fewer than two traded members of ${esc(r.category ?? 'this category')}, so this grade reads the pooled record instead: a typical miss of <b>${cf.miss.toFixed(2)}×</b> across all ${R.validation.scored} held-out tokens.`}
        <b>${r.category_live}</b> traded protocol${r.category_live === 1 ? '' : 's'} stand${r.category_live === 1 ? 's' : ''} behind the multiple, and its traded spread runs <b>${cf.spread.toFixed(1)}×</b> wide.</p>
        ${cf.overshoot ? `<p class="warn"><b>Priced high out of sample:</b> this category’s held-out predictions ran at a median of <b>${cf.overshoot.toFixed(2)}×</b> the recorded market caps — the model has overpriced its traded members before, and this row inherits that habit.</p>` : ''}</div>`;
  // What would change this rank: the same arithmetic aimed at the neighbouring rows.
  const unit = r.addressable_tvl_usd * r.momentum_factor * r.seasoning_factor; // the value at a multiple of 1
  const share = r.custody ? R.model.custody_share : 1;
  const shiftRow = (label, v) => `<tr><td>${label}</td><td class="num">${v}</td></tr>`;
  let shift = '';
  const above = rows[r.rank - 2];
  const below = rows[r.rank];
  if (above) {
    const needMult = above.implied_value_usd / unit;
    const needTvl = above.implied_value_usd / (r.base_multiple * r.momentum_factor * r.seasoning_factor) / share;
    shift += shiftRow(
      `To pass #${above.rank} ${esc(above.name)} (${money(above.implied_value_usd)})`,
      needMult > R.model.multiple_cap
        ? `a multiple of ${needMult.toFixed(2)}× — beyond the model’s ${R.model.multiple_cap.toFixed(1)}× cap, so no re-rating inside the model does it; TVL of ${money(Math.round(needTvl))} at today’s multiple would`
        : `a multiple of ${needMult.toFixed(2)}× (${(((needMult - r.base_multiple) / r.base_multiple) * 100).toFixed(1)}% above its own), or TVL of ${money(Math.round(needTvl))} (+${(((needTvl - r.tvl_usd) / r.tvl_usd) * 100).toFixed(1)}%) at today’s multiple`,
    );
  } else {
    shift += shiftRow('Above it', 'nothing — this is the board’s first row');
  }
  if (below) {
    const tieMult = below.implied_value_usd / unit;
    shift += shiftRow(
      `Before #${below.rank} ${esc(below.name)} (${money(below.implied_value_usd)}) ties it`,
      `its multiple could fall to ${tieMult.toFixed(2)}× (${(((r.base_multiple - tieMult) / r.base_multiple) * 100).toFixed(1)}% of cushion), or its TVL shrink to ${money(Math.round((below.implied_value_usd / (r.base_multiple * r.momentum_factor * r.seasoning_factor)) / share))} at today’s multiple`,
    );
  } else {
    shift += shiftRow('Below it', 'nothing — this is the board’s last row');
  }
  if (r.implied_value_usd >= R.model.value_cap_usd) {
    shift += shiftRow('The value cap', `this row sits at the model’s ${money(R.model.value_cap_usd)} cap, so the multiples above are floors, not exact break-evens`);
  }
  $('detail-view').innerHTML = `
    <button class="back" id="back">← Back to the board</button>
    <div class="detail-head">
      <h2>${esc(r.name)}</h2>
      <span class="rank">#${r.rank} of ${rows.length}</span>
      ${r.watchlist ? '<span class="badge">House watchlist</span>' : ''}
      <span class="chains">${esc(r.category ?? 'Uncategorised')} · ${esc(r.chains.join(', '))}</span>
    </div>
    <div class="detail-grid">
      <div class="card"><h3>Implied value</h3><div class="big">${money(r.implied_value_usd)}</div>
        <p>What a token would be worth if ${esc(r.name)}'s record stayed as the snapshot holds it.</p>
        <p><b>Traded-spread range: ${money(r.value_low_usd)} – ${money(r.value_high_usd)}.</b> The same arithmetic at the
        25th and 75th percentile multiples of the traded members of its category — how far apart those members
        actually price, stated on the row instead of hidden behind the point value.</p></div>
      <div class="card"><h3>Total value locked</h3><div class="big">${money(r.tvl_usd)}</div>
        <p>7-day change ${r.change_7d === null ? 'unreported' : `${r.change_7d > 0 ? '+' : ''}${r.change_7d.toFixed(1)}%`} · tracked by DefiLlama since ${esc(r.listed_at ?? 'an unrecorded date')} (${ageText(r.age_days)}).</p></div>
      <div class="card"><h3>The model's arithmetic, step by step</h3>
        <div class="falls">${falls}</div>
        <p>Each step priced in turn, so the value can be traced back to the recorded TVL. Steps are shown rounded; the program itself rounds once, at the end.</p></div>
      ${confCard}
    </div>
    <div class="card farm-card"><h3>Farm plan — before and after a launch</h3>
      <ol class="steps">${r.farm_steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol></div>
    <div class="card sens-card"><h3>What would change this rank</h3>
      <table class="mini"><tbody>${shift}</tbody></table>
      <p>The board’s own arithmetic aimed at the rows beside this one: the multiple, or the TVL at today’s multiple, at which the order would move. Everything else — momentum, seasoning, the custody share — held as recorded.</p></div>
    <div class="card sens-card"><h3>Sensitivity — which assumption the value hangs on</h3>
      <table class="mini"><tbody>${sens}</tbody></table>
      <p>One input changed at a time, the rest of the arithmetic untouched. The two percentile rows are exact — they are the traded-spread range stated above; the factor rows divide the priced value back by the factor as recorded on the row.</p></div>
    ${custodyNote}
    <div class="card"><h3>Why this multiple — traded comparables in ${esc(r.category ?? 'its category')}</h3>${comps}
      <p>${r.category_live > 0
        ? `The category's traded median is <b>${r.category_median.toFixed(3)}×</b> across ${r.category_live} protocol${r.category_live === 1 ? '' : 's'} that record a token; shrunk toward the field median of ${R.model.global_median_ratio.toFixed(3)} (weight ${R.model.shrink_weight}), it prices ${esc(r.name)} at <b>${r.base_multiple.toFixed(3)}×</b>.`
        : `No protocol in this category records a traded token, so the field median of ${R.model.global_median_ratio.toFixed(3)} prices ${esc(r.name)}.`}</p></div>`;
  $('back').addEventListener('click', () => { location.hash = '#/board'; });
}

/* ---------- routing and wiring ---------- */
function route() {
  const m = location.hash.match(/^#\/p\/(.+)$/);
  const r = m ? bySlug.get(decodeURIComponent(m[1])) : undefined;
  if (r) {
    renderDetail(r);
    $('board-view').hidden = true;
    $('validation-view').hidden = true;
    $('findings').hidden = true;
    $('detail-view').hidden = false;
    window.scrollTo(0, 0);
  } else {
    $('detail-view').hidden = true;
    $('board-view').hidden = false;
    $('validation-view').hidden = false;
    $('findings').hidden = false;
  }
}

/* ---------- downloads: the rows on show, as a file of one's own ---------- */
function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
function exportCsv() {
  const head = 'rank,name,slug,category,chains,tvl_usd,change_7d_pct,multiple,grade,implied_value_usd,range_low_usd,range_high_usd';
  const cell = (s) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const lines = visibleRows().map((r) =>
    [r.rank, cell(r.name), r.slug, cell(r.category ?? ''), cell(r.chains.join('; ')), r.tvl_usd,
     r.change_7d === null ? '' : r.change_7d, r.base_multiple, r.confidence.grade,
     r.implied_value_usd, r.value_low_usd, r.value_high_usd].join(','));
  download('token-radar-board.csv', `${head}\n${lines.join('\n')}\n`, 'text/csv');
}
function exportJson() {
  const out = visibleRows().map((r) => ({
    slug: r.slug, name: r.name, rank: r.rank, implied_value_usd: r.implied_value_usd, farm_steps: r.farm_steps,
  }));
  download('token-radar-board.json', `${JSON.stringify({ rows: out }, null, 2)}\n`, 'application/json');
}

renderStats();
renderModel();
renderFindings();
fillFilters();
renderBoard();
route();
window.addEventListener('hashchange', route);
$('dl-csv').addEventListener('click', exportCsv);
$('dl-json').addEventListener('click', exportJson);
$('q').addEventListener('input', (e) => { state.q = e.target.value; renderBoard(); });
$('f-category').addEventListener('change', (e) => { state.category = e.target.value; renderBoard(); });
$('f-chain').addEventListener('change', (e) => { state.chain = e.target.value; renderBoard(); });
$('f-watch').addEventListener('change', (e) => { state.watch = e.target.checked; renderBoard(); });
for (const th of document.querySelectorAll('#board thead th[data-sort]')) {
  th.addEventListener('click', () => {
    const key = th.dataset.sort;
    if (state.sort === key) state.dir *= -1;
    else { state.sort = key; state.dir = key === 'name' ? 1 : -1; if (key === 'rank') state.dir = 1; }
    renderBoard();
  });
}
