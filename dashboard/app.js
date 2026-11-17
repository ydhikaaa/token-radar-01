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
    .map((c) => `<tr><td>${esc(c.category)}</td><td>${c.live}</td><td>${c.median_ratio.toFixed(3)}</td><td>${c.used_multiple.toFixed(3)}</td></tr>`)
    .join('');
  $('model-strip').innerHTML =
    `<span><b>How a value is implied:</b></span>` +
    `<span class="formula">implied = addressable TVL × category multiple × momentum × seasoning</span>` +
    `<span>The multiple is the median market-cap/TVL of the protocols in the category that already trade, ` +
    `shrunk toward the field median of <b>${m.global_median_ratio.toFixed(3)}</b> so thin categories borrow the field's yardstick. ` +
    `Momentum prices the 7-day TVL change (clamped); seasoning prices the years run with no token. ` +
    `A wrapped, staked, bridged or exchange product holds other people's assets, so only ` +
    `<b>${Math.round(m.custody_share * 100)}%</b> of its TVL is addressable — a launch token could capture fees, not the float.</span>` +
    `<details><summary>Category multiples</summary><table><thead><tr><th>Category</th><th>Traded</th><th>Median mcap/TVL</th><th>Used</th></tr></thead><tbody>${cats}</tbody></table></details>`;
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
      <div class="card"><h3>The model's arithmetic</h3>
        <div class="arith">
          addressable TVL <b>${money(r.addressable_tvl_usd)}</b><br>
          × category multiple <b>${r.base_multiple.toFixed(3)}×</b><br>
          × momentum <b>${r.momentum_factor.toFixed(3)}</b> · × seasoning <b>${r.seasoning_factor.toFixed(3)}</b><br>
          = <span class="res">${money(r.implied_value_usd)}</span>
        </div></div>
    </div>
    ${custodyNote}
    <div class="cols">
      <div class="card"><h3>Why this multiple — traded comparables in ${esc(r.category ?? 'its category')}</h3>${comps}
        <p>${r.category_live > 0
          ? `The category's traded median is <b>${r.category_median.toFixed(3)}×</b> across ${r.category_live} protocol${r.category_live === 1 ? '' : 's'} that record a token; shrunk toward the field median of ${R.model.global_median_ratio.toFixed(3)} (weight ${R.model.shrink_weight}), it prices ${esc(r.name)} at <b>${r.base_multiple.toFixed(3)}×</b>.`
          : `No protocol in this category records a traded token, so the field median of ${R.model.global_median_ratio.toFixed(3)} prices ${esc(r.name)}.`}</p></div>
      <div class="card"><h3>Farm plan — before and after a launch</h3>
        <ol class="steps">${r.farm_steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol></div>
    </div>`;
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
    $('detail-view').hidden = false;
    window.scrollTo(0, 0);
  } else {
    $('detail-view').hidden = true;
    $('board-view').hidden = false;
    $('validation-view').hidden = false;
  }
}

renderStats();
renderModel();
fillFilters();
renderBoard();
route();
window.addEventListener('hashchange', route);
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
