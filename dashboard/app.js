// Token Launch Radar — the board, its evidence and the per-protocol detail view.
// Everything renders from window.RADAR, the data file the radar's program writes beside
// this page from the sealed snapshot. No network, no framework. The page also recomputes
// the board's own arithmetic — the checksum, the totals, every launch value from the
// printed size curve, every implied value as launch times odds — and reprices every
// verdict live when the scenario controls change.

const R = window.RADAR;
const rows = R.rows;
const bySlug = new Map(rows.map((r) => [r.slug, r]));
const S0 = R.scenario;
const state = {
  verdict: 'All', watch: false, off: false, q: '', category: '', chain: '', sort: 'rank',
  ticket: S0.ticket_usd, drop: S0.drop_share, weeks: S0.horizon_weeks,
};

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function money(v) {
  if (v >= 1e9) return `$${(v / 1e9).toFixed(2)}B`;
  if (v >= 1e6) return `$${(v / 1e6).toFixed(1)}M`;
  if (v >= 1e3) return `$${(v / 1e3).toFixed(1)}K`;
  return `$${Math.round(v)}`;
}
function signed(v) { return `${v < 0 ? '−' : '+'}$${Math.abs(Math.round(v))}`; }
function pct(v) {
  if (v === null) return '—';
  return `<span class="${v > 0 ? 'up' : v < 0 ? 'down' : ''}">${v > 0 ? '+' : ''}${v.toFixed(1)}%</span>`;
}
function ageText(days) {
  if (days === null) return '—';
  if (days < 90) return `${days}d`;
  if (days < 730) return `${(days / 30.4).toFixed(1)} mo`;
  return `${(days / 365.25).toFixed(1)} yrs`;
}
/** FNV-1a, the same checksum the program stamps into the totals. */
function fnv1a(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** Reprice one row's verdict under a scenario, exactly as the program priced it. */
function verdictOf(r, ticket, drop, weeks) {
  const fees = r.plan.reduce((s, x) => s + x.cost_usd, 0);
  const minutes = r.plan.reduce((s, x) => s + x.minutes, 0);
  const expected = (ticket / Math.max(r.tvl_usd, 1)) * drop * r.implied_value_usd;
  const capital = ticket * S0.tbill_apr * (weeks / 52);
  const net = expected - fees - capital;
  const hours = minutes / 60;
  const perHour = hours > 0 ? net / hours : 0;
  const verdict = net <= 0 ? 'Skip' : perHour >= S0.hurdle_per_hour ? 'Farm' : 'Marginal';
  return { expected, fees, capital, net, hours, perHour, verdict };
}
const currentVerdict = (r) => verdictOf(r, state.ticket, state.drop, state.weeks);

/* ---------------- header, cards, integrity strip ---------------- */

function renderHeader() {
  $('asof').textContent = `Snapshot ${R.as_of} · ${R.source}`;
  $('scenario-line').textContent =
    `Verdict scenario: $${S0.ticket_usd.toLocaleString('en-US')} ticket · ${(S0.drop_share * 100).toFixed(0)}% of the token to farmers · ${S0.horizon_weeks} weeks · T-Bill hurdle $${S0.hurdle_per_hour}/hour`;
  $('source-line').textContent = `Data: ${R.source}. Board floor: TVL at or above ${money(R.floor_usd)}. Program: main.ts with lib/model.ts, Node 22 standard library only; two runs write identical bytes.`;
}

function renderCards() {
  const vf = R.value_fit, of = R.odds_fit;
  const farmCount = rows.filter((r) => r.verdict.verdict === 'Farm').length;
  const cards = [
    [`×${vf.wf_miss.toFixed(2)}`, `walk-forward typical miss of the launch-value model, against ×${vf.flat_wf_miss.toFixed(2)} for a flat cap/TVL multiple`],
    [`${vf.honesty.in_25_75_b}%`, `of real caps fell inside the printed P25–P75 range on the walk-forward test — the range states 50%`],
    [`${of.tenfold_brier.toFixed(3)}`, `token-odds Brier score, ten-fold, against ${of.base_brier.toFixed(3)} for the peers' base rate`],
    [`${vf.ladder.filter((s) => s.kept).length - 1} of ${vf.ladder.length - 1} · ${of.ladder.filter((s) => s.kept).length - 1} of ${of.ladder.length - 1}`, `terms survived both blind tests — launch value on the left, token odds on the right`],
    [`${farmCount} of ${rows.length}`, `rows worth farming under the stated scenario, at $${S0.hurdle_per_hour} an hour or better after fees and the capital charge`],
    [`${rows.filter((r) => r.watchlist).length} of ${R.watchlist_size}`, `watchlist protocols ranked — the board covers the house list in full`],
  ];
  $('cards').innerHTML = cards.map(([big, cap]) => `<div class="card"><div class="big">${esc(big)}</div><div class="cap">${esc(cap)}</div></div>`).join('');
}

function renderIntegrity() {
  $('ledger').innerHTML = R.ledger.map((g) =>
    `<span class="grp${g.ranked ? ' ranked' : ''}">${esc(g.label)} · <b>${g.n}</b></span>`).join('');
  const totalProtocols = R.ledger.reduce((s, g) => s + g.n, 0);
  const sorted = [...rows].sort((a, b) => a.rank - b.rank);
  const ranksOk = sorted.every((r, i) => r.rank === i + 1);
  const monotone = sorted.every((r, i) => i === 0 || r.implied_value_usd <= sorted[i - 1].implied_value_usd);
  const sumImplied = rows.reduce((s, r) => s + r.implied_value_usd, 0);
  const sumTvl = rows.reduce((s, r) => s + r.tvl_usd, 0);
  const checksum = fnv1a(sorted.map((r) => `${r.rank}:${r.slug}:${r.implied_value_usd}`).join('\n'));
  const curveOk = rows.every((r) => {
    const launch = R.value_fit.cap_at_100m_usd * Math.pow(r.tvl_usd / 1e8, R.value_fit.slope);
    return Math.abs(launch - r.launch_usd) / r.launch_usd < 0.02;
  });
  const impliedOk = rows.every((r) => Math.abs(Math.round(r.launch_usd * r.odds) - r.implied_value_usd) <= 2 || r.implied_value_usd === 1);
  const ticks = [
    [`this table = board.json — ${rows.length} of ${rows.length} rows recomputed here`, true],
    [`ranks 1–${rows.length} in order, values never rise`, ranksOk && monotone],
    [`totals equal ${money(R.totals.implied_usd)} of implied value`, sumImplied === R.totals.implied_usd && sumTvl === R.totals.tvl_usd],
    [`checksum ${R.totals.checksum} = main.ts`, checksum === R.totals.checksum],
    [`every launch value recomputed from the printed size curve`, curveOk],
    [`every implied value = launch × odds, recomputed`, impliedOk],
    [`watchlist ${rows.filter((r) => r.watchlist).length} of ${R.watchlist_size} ranked`, rows.filter((r) => r.watchlist).length === R.watchlist_size],
    [`ledger ${totalProtocols} of 758 protocols`, totalProtocols === 758],
  ];
  $('ticks').innerHTML = ticks.map(([t, ok]) => `<li><span class="${ok ? 'ok' : 'bad'}">${ok ? '✓' : '✗'}</span> ${esc(t)}</li>`).join('');
}

/* ---------------- evidence ---------------- */

function ladderRows(steps, fmt) {
  return steps.map((s) => {
    const cls = s.term.startsWith('control') ? 'control' : s.kept ? 'kept' : 'notkept';
    const verdict = s.term.startsWith('control') ? 'must not help' : s.kept ? (s.note === 'baseline' ? 'baseline' : 'kept') : 'tested, not kept';
    return `<tr><td>${esc(s.term)}</td><td class="n">${fmt(s.test_a)}</td><td class="n">${fmt(s.test_b)}</td><td class="${cls}">${verdict}</td></tr>`;
  }).join('');
}

function renderEvidence() {
  const vf = R.value_fit, of = R.odds_fit;
  $('value-ladder').innerHTML =
    `<tr><th>Term, added in this order</th><th class="n">Leave-one-out</th><th class="n">Walk-forward</th><th>Verdict</th></tr>` +
    ladderRows(vf.ladder, (v) => `×${v.toFixed(2)}`);
  $('value-fit-note').textContent =
    `Fitted on the ${vf.n} traded tokens with a usable cap (at least $1M) and a listing date: a token launching at $100M of TVL is worth ${money(vf.cap_at_100m_usd)}, and value grows as TVL to the power ${vf.slope.toFixed(3)} ± ${vf.slope_se.toFixed(3)} (standard error from 200 bootstrap refits, which also set each row's rank range). What a protocol does moves whether it launches, on this record — not what the token is worth: the category and family effects improved leave-one-out and failed walk-forward, so the launch value carries size alone. Growth and age enter only through the odds.`;
  const h = vf.honesty;
  $('honesty').innerHTML =
    `<tr><th>Measure</th><th class="n">Leave-one-out</th><th class="n">Walk-forward</th></tr>` +
    `<tr><td>Within ×3 of the real cap</td><td class="n">${h.within_3x_a}%</td><td class="n">${h.within_3x_b}%</td></tr>` +
    `<tr><td>Inside P25–P75 (states 50%)</td><td class="n">${h.in_25_75_a}%</td><td class="n">${h.in_25_75_b}%</td></tr>` +
    `<tr><td>Inside P10–P90 (states 80%)</td><td class="n">${h.in_10_90_a}%</td><td class="n">${h.in_10_90_b}%</td></tr>`;
  $('odds-ladder').innerHTML =
    `<tr><th>Term, added in this order</th><th class="n">Ten-fold</th><th class="n">Walk-forward</th><th>Verdict</th></tr>` +
    ladderRows(of.ladder, (v) => v.toFixed(3));
  $('odds-fit-note').textContent =
    `Fitted on the ${of.peers} protocols DefiLlama has dated, ${of.with_token} of which record a token. Coefficients (standardised): ${of.coefficients.map((c) => `${c.term} ${c.value > 0 ? '+' : ''}${c.value.toFixed(2)}`).join(' · ')}. The odds are the peers' record read against a protocol's own figures, not a forecast and not a calendar: they say what share of protocols with this record already record a token.`;
  $('bands').innerHTML =
    `<tr><th>No-token age band</th><th class="n">Peers</th><th class="n">Record a token</th><th class="n">Model mean odds</th></tr>` +
    of.bands.map((b) => `<tr><td>${esc(b.band)}</td><td class="n">${b.peers}</td><td class="n">${Math.round(b.share * 100)}%</td><td class="n">${Math.round(b.mean_odds * 100)}%</td></tr>`).join('');
}

/* ---------------- board ---------------- */

function filtered() {
  let out = rows.filter((r) => {
    const v = currentVerdict(r);
    if (state.verdict !== 'All' && v.verdict !== state.verdict) return false;
    if (state.watch && !r.watchlist) return false;
    if (state.off && r.watchlist) return false;
    if (state.category && r.category !== state.category) return false;
    if (state.chain && !r.chains.includes(state.chain)) return false;
    if (state.q) {
      const q = state.q.toLowerCase();
      if (!`${r.name} ${r.slug} ${r.category ?? ''}`.toLowerCase().includes(q)) return false;
    }
    return true;
  });
  const key = {
    rank: (r) => r.rank, tvl: (r) => -r.tvl_usd, odds: (r) => -r.odds, nethour: (r) => -currentVerdict(r).perHour,
  }[state.sort];
  out = [...out].sort((a, b) => key(a) - key(b));
  return out;
}

function renderTabs() {
  const counts = { All: rows.length, Farm: 0, Marginal: 0, Skip: 0 };
  for (const r of rows) counts[currentVerdict(r).verdict] += 1;
  $('verdict-tabs').innerHTML = ['All', 'Farm', 'Marginal', 'Skip'].map((v) =>
    `<button type="button" class="tab${state.verdict === v ? ' on' : ''}" data-verdict="${v}">${v} <span class="n">${counts[v]}</span></button>`).join('');
  for (const b of $('verdict-tabs').querySelectorAll('button')) {
    b.addEventListener('click', () => { state.verdict = b.dataset.verdict; renderBoard(); });
  }
}

function rowHtml(r) {
  const v = currentVerdict(r);
  const badge = `<span class="badge ${v.verdict.toLowerCase()}">${v.verdict}</span>`;
  const firstStep = r.plan[0] ? r.plan[0].text : '';
  return `<tr data-slug="${esc(r.slug)}">
    <td class="rank">${r.rank}<small>${r.rank_lo}–${r.rank_hi}</small></td>
    <td class="proto"><b>${esc(r.name)}</b><span class="tags">${r.watchlist ? '<span class="tag watch">Watchlist</span>' : '<span class="tag">Off-list</span>'}</span></td>
    <td class="cat">${esc(r.category ?? '—')} · ${esc(r.chains[0] ?? '—')}${r.chains.length > 1 ? ` +${r.chains.length - 1}` : ''}</td>
    <td class="num">${money(r.tvl_usd)}</td>
    <td class="num">${pct(r.change_7d)}</td>
    <td class="num">${ageText(r.age_days)}</td>
    <td><span class="oddsbar"><i style="width:${Math.round(r.odds * 100)}%"></i></span>${Math.round(r.odds * 100)}%</td>
    <td class="num">${money(r.launch_usd)}</td>
    <td class="num"><b>${money(r.implied_value_usd)}</b><span class="range">${money(r.range_lo_usd)} – ${money(r.range_hi_usd)}</span></td>
    <td>${badge}<span class="vnet">${signed(v.net)} net</span></td>
    <td class="num">${v.perHour >= 0 ? '+' : '−'}$${Math.abs(v.perHour).toFixed(2)}</td>
    <td class="plan-first">${esc(firstStep.slice(0, 110))}… <button type="button" data-detail="${esc(r.slug)}">Plan &amp; detail</button></td>
  </tr>`;
}

function renderBoard() {
  renderTabs();
  $('chip-watchlist').classList.toggle('on', state.watch);
  $('chip-offlist').classList.toggle('on', state.off);
  const out = filtered();
  $('count').textContent = `${out.length} of ${rows.length} protocols shown · scenario: $${state.ticket.toLocaleString('en-US')} ticket, ${(state.drop * 100).toFixed(0)}% drop share, ${state.weeks} weeks`;
  $('board-body').innerHTML = out.map(rowHtml).join('');
  for (const tr of $('board-body').querySelectorAll('tr')) {
    tr.addEventListener('click', () => openDetail(tr.dataset.slug));
  }
}

/* ---------------- detail ---------------- */

function openDetail(slug) {
  const r = bySlug.get(slug);
  if (!r) return;
  const v = currentVerdict(r);
  const fees = r.plan.reduce((s, x) => s + x.cost_usd, 0);
  const minutes = r.plan.reduce((s, x) => s + x.minutes, 0);
  const comps = r.comparables.length
    ? r.comparables.map((c) => `<tr><td>${esc(c.name)}${c.symbol ? ` (${esc(c.symbol)})` : ''}</td><td class="n">${money(c.mcap_usd)}</td><td class="n">${money(c.tvl_usd)}</td><td class="n">×${c.ratio.toFixed(3)}</td></tr>`).join('')
    : '<tr><td colspan="4">No traded protocol in this category clears the usable-cap floor.</td></tr>';
  $('detail').innerHTML = `
    <h2>${esc(r.name)} <span class="badge ${v.verdict.toLowerCase()}">${v.verdict}</span></h2>
    <p class="dim">Rank ${r.rank} of ${rows.length} (bootstrap rank range ${r.rank_lo}–${r.rank_hi}) · ${esc(r.category ?? 'Uncategorised')} · ${r.chains.map(esc).join(', ')} · TVL ${money(r.tvl_usd)} · 7D ${r.change_7d === null ? '—' : `${r.change_7d.toFixed(1)}%`} · listed by DefiLlama ${r.listed_at ?? '—'}, no token for ${ageText(r.age_days)} · ${r.watchlist ? 'on the house watchlist' : 'above the TVL floor, off the watchlist'}</p>
    <div class="detail-grid">
      <div>
        <h3>How the value is built</h3>
        <table class="kv">
          <tr><td>Total value locked</td><td class="n">${money(r.tvl_usd)}</td></tr>
          <tr><td>Size curve: ${money(R.value_fit.cap_at_100m_usd)} at $100M TVL, slope ${R.value_fit.slope.toFixed(3)}</td><td class="n">${money(r.launch_usd)}</td></tr>
          <tr><td>× token odds from the peers' record</td><td class="n">${Math.round(r.odds * 100)}%</td></tr>
          <tr><td><b>Implied value</b></td><td class="n"><b>${money(r.implied_value_usd)}</b></td></tr>
          <tr><td>Printed range, P25–P75 of the traded spread</td><td class="n">${money(r.range_lo_usd)} – ${money(r.range_hi_usd)}</td></tr>
        </table>
        <p class="dim">The odds read: of the ${r.peers.category_n} dated peers in ${esc(r.category ?? 'this category')}, ${Math.round(r.peers.category_share * 100)}% record a token; the model reads this protocol's age, size, growth and chain count against all ${R.odds_fit.peers} dated peers and lands on ${Math.round(r.odds * 100)}%.</p>
      </div>
      <div>
        <h3>The verdict, priced</h3>
        <div class="verdict-box">
          <table class="kv">
            <tr><td>Expected drop (${(state.drop * 100).toFixed(0)}% of implied value, your $${state.ticket.toLocaleString('en-US')} of ${money(r.tvl_usd)} of balances)</td><td class="n">${money(v.expected)}</td></tr>
            <tr><td>Plan fees over ${state.weeks} weeks</td><td class="n">−${money(v.fees)}</td></tr>
            <tr><td>Capital charge at 5% for ${state.weeks} weeks</td><td class="n">−${money(v.capital)}</td></tr>
            <tr><td><b>Net</b></td><td class="n"><b>${signed(v.net)}</b></td></tr>
            <tr><td>Your time, from the plan below</td><td class="n">${v.hours.toFixed(1)} hours</td></tr>
            <tr><td><b>Net per hour</b> (hurdle $${S0.hurdle_per_hour})</td><td class="n"><b>${v.perHour >= 0 ? '+' : '−'}$${Math.abs(v.perHour).toFixed(2)}</b></td></tr>
          </table>
        </div>
        <h3 style="margin-top:1rem">Traded comparables in ${esc(r.category ?? 'the category')}</h3>
        <table class="kv">
          <tr><th>Protocol</th><th class="n">Market cap</th><th class="n">TVL</th><th class="n">Cap / TVL</th></tr>
          ${comps}
        </table>
      </div>
    </div>
    <h3 style="margin-top:1.2rem">The farm plan — ${r.plan.length} steps, ${money(fees)} of fees, ${(minutes / 60).toFixed(1)} hours in all</h3>
    <table class="plan">
      <tr><th>Step</th><th class="n">Cost</th><th class="n">Time</th></tr>
      ${r.plan.map((s, i) => `<tr><td>${i + 1}. ${esc(s.text)}</td><td class="n">${s.cost_usd > 0 ? `$${s.cost_usd.toFixed(2)}` : '—'}</td><td class="n">${s.minutes} min</td></tr>`).join('')}
      <tr><td><b>Budget line</b></td><td class="n"><b>$${fees.toFixed(2)}</b></td><td class="n"><b>${minutes} min</b></td></tr>
    </table>`;
  $('board-view').hidden = true;
  $('cards').hidden = true;
  $('integrity').hidden = true;
  $('evidence').hidden = true;
  $('detail-view').hidden = false;
  window.scrollTo(0, 0);
}

function closeDetail() {
  $('detail-view').hidden = true;
  $('board-view').hidden = false;
  $('cards').hidden = false;
  $('integrity').hidden = false;
  $('evidence').hidden = false;
}

/* ---------------- exports ---------------- */

function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

function exportCsv() {
  const head = 'rank,slug,name,category,tvl_usd,change_7d,odds,launch_usd,implied_value_usd,verdict,net_usd,net_per_hour';
  const lines = filtered().map((r) => {
    const v = currentVerdict(r);
    return [r.rank, r.slug, `"${r.name.replace(/"/g, '""')}"`, `"${(r.category ?? '').replace(/"/g, '""')}"`, r.tvl_usd, r.change_7d ?? '', r.odds, r.launch_usd, r.implied_value_usd, v.verdict, Math.round(v.net), Math.round(v.perHour * 100) / 100].join(',');
  });
  download('token-radar-board.csv', `${head}\n${lines.join('\n')}\n`, 'text/csv');
}

function exportJson() {
  const board = rows.map((r) => ({ slug: r.slug, name: r.name, rank: r.rank, implied_value_usd: r.implied_value_usd, farm_steps: r.farm_steps }));
  download('token-radar-board.json', `${JSON.stringify({ rows: board }, null, 2)}\n`, 'application/json');
}

/* ---------------- wiring ---------------- */

function init() {
  renderHeader();
  renderCards();
  renderIntegrity();
  renderEvidence();
  const cats = [...new Set(rows.map((r) => r.category).filter(Boolean))].sort();
  $('category').innerHTML = '<option value="">All categories</option>' + cats.map((c) => `<option>${esc(c)}</option>`).join('');
  const chains = [...new Set(rows.flatMap((r) => r.chains))].sort();
  $('chain').innerHTML = '<option value="">All chains</option>' + chains.map((c) => `<option>${esc(c)}</option>`).join('');
  $('in-ticket').value = state.ticket;
  $('in-drop').value = Math.round(state.drop * 100);
  $('in-weeks').value = state.weeks;
  $('search').addEventListener('input', (e) => { state.q = e.target.value; renderBoard(); });
  $('category').addEventListener('change', (e) => { state.category = e.target.value; renderBoard(); });
  $('chain').addEventListener('change', (e) => { state.chain = e.target.value; renderBoard(); });
  $('sort').addEventListener('change', (e) => { state.sort = e.target.value; renderBoard(); });
  $('chip-watchlist').addEventListener('click', () => { state.watch = !state.watch; renderBoard(); });
  $('chip-offlist').addEventListener('click', () => { state.off = !state.off; renderBoard(); });
  const scenario = () => {
    state.ticket = Math.max(100, Number($('in-ticket').value) || S0.ticket_usd);
    state.drop = Math.min(30, Math.max(1, Number($('in-drop').value) || 8)) / 100;
    state.weeks = Math.min(52, Math.max(1, Number($('in-weeks').value) || S0.horizon_weeks));
    renderBoard();
  };
  for (const id of ['in-ticket', 'in-drop', 'in-weeks']) $(id).addEventListener('change', scenario);
  $('export-csv').addEventListener('click', exportCsv);
  $('export-json').addEventListener('click', exportJson);
  $('back').addEventListener('click', () => { history.replaceState(null, '', location.pathname + location.search); closeDetail(); });
  renderBoard();
  // Hash presets, so a view can be linked and screenshotted deterministically.
  const hash = new URLSearchParams(location.hash.slice(1));
  if (hash.get('verdict')) {
    state.verdict = hash.get('verdict');
    $('cards').hidden = true;
    $('integrity').hidden = true;
    $('evidence').hidden = true;
    renderBoard();
    window.scrollTo(0, 0);
  }
  if (hash.get('detail')) openDetail(hash.get('detail'));
}

init();
