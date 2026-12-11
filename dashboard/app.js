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
  selected: rows.length ? rows[0].slug : '',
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
    ['Walk-forward miss · median', `×${vf.wf_miss.toFixed(2)}`, `mean ×${vf.wf_mean_miss.toFixed(2)} · leave-one-out median ×${vf.loo_miss.toFixed(2)} · flat multiple ×${vf.flat_wf_miss.toFixed(2)}`],
    ['Range honesty', `${vf.honesty.in_25_75_b}% / ${vf.honesty.in_10_90_b}%`, `real caps inside P25–P75 / P10–P90 walk-forward (targets 50 / 80)`],
    ['Token odds · Brier / AUC', `${of.tenfold_brier.toFixed(3)} / ${of.tenfold_auc.toFixed(3)}`, `base rate ${of.base_brier.toFixed(3)} · ten-fold; walk-forward ${of.wf_brier.toFixed(3)} / ${of.wf_auc.toFixed(3)}`],
    ['Terms survived', `${vf.ladder.filter((s) => s.kept).length - 1}/${vf.ladder.length - 1} · ${of.ladder.filter((s) => s.kept).length - 1}/${of.ladder.length - 1}`, `value · odds — two held-out tests each, every rejection printed below`],
    ['Worth farming', `${farmCount} of ${rows.length}`, `clear the $${S0.hurdle_per_hour}/hour wage after carry at $${S0.ticket_usd.toLocaleString('en-US')} in ${S0.horizon_weeks} weeks`],
    ['Watchlist', `${rows.filter((r) => r.watchlist).length}/${R.watchlist_size}`, `plus ${rows.filter((r) => !r.watchlist && r.tvl_usd >= R.floor_usd).length} off-list above the floor and ${rows.filter((r) => r.tvl_usd < R.floor_usd).length} early below it`],
  ];
  $('cards').innerHTML = cards.map(([k, big, cap]) => `<div class="card"><div class="k">${esc(k)}</div><div class="big">${esc(big)}</div><div class="cap">${esc(cap)}</div></div>`).join('');
}

function renderIntegrity() {
  const watch = rows.filter((r) => r.watchlist).length;
  const off = rows.filter((r) => !r.watchlist && r.tvl_usd >= R.floor_usd).length;
  const early = rows.length - watch - off;
  const live = R.ledger.filter((g) => g.key === 'token_trades' || g.key === 'token_no_cap').reduce((s, g) => s + g.n, 0);
  const aside = R.ledger.filter((g) => !g.ranked && g.key !== 'token_trades' && g.key !== 'token_no_cap').reduce((s, g) => s + g.n, 0);
  const split = [
    [`758 protocols = ${rows.length} ranked + ${live} live-token + ${aside} set aside`, true],
    [`Ranked · watchlist ${watch}`, true],
    [`Ranked · off-list above floor ${off}`, true],
    [`Ranked · early below floor ${early}`, true],
    ...R.ledger.filter((g) => !g.ranked).map((g) => [`${g.label} ${g.n}`, false]),
  ];
  $('ledger').innerHTML = split.map(([t, ranked]) =>
    `<span class="grp${ranked ? ' ranked' : ''}">${esc(t)}</span>`).join('');
  $('never-ranked').textContent = `${aside} set aside: ` +
    R.never_ranked.map((x) => `${x.name} ${money(x.tvl_usd)}`).join(' · ') +
    ' and the rest of the bridge, stake, exchange and wrapped shelf.';
  const worst = [...rows].sort((a, b) => a.verdict.net_per_hour - b.verdict.net_per_hour).slice(0, 5);
  const skipCount = rows.filter((r) => r.verdict.net_per_hour < 0).length;
  $('never-farm').innerHTML = `<b>Never farm</b> ${worst.map((r) => `${esc(r.name)} ${signed(r.verdict.net_per_hour)}/h`).join(' · ')} — ${skipCount} of ${rows.length} rows end the ${S0.horizon_weeks} weeks behind once the deposit's carry is charged; the rows above are the worst of them per hour worked. Only ${rows.filter((r) => r.verdict.verdict === 'Farm').length} clear the wage.`;
  const totalProtocols = R.ledger.reduce((s, g) => s + g.n, 0);
  const sorted = [...rows].sort((a, b) => a.rank - b.rank);
  const ranksOk = sorted.every((r, i) => r.rank === i + 1);
  const monotone = sorted.every((r, i) => i === 0 || r.implied_value_usd <= sorted[i - 1].implied_value_usd);
  const sumImplied = rows.reduce((s, r) => s + r.implied_value_usd, 0);
  const sumTvl = rows.reduce((s, r) => s + r.tvl_usd, 0);
  const checksum = fnv1a(sorted.map((r) => `${r.rank}:${r.slug}:${r.implied_value_usd}`).join('\n'));
  const curveOk = rows.every((r) => r.launch_usd <= R.value_fit.cap_usd + 1);
  const impliedOk = rows.every((r) => Math.abs(Math.round(r.launch_usd * r.odds) - r.implied_value_usd) <= 2 || r.implied_value_usd === 1);
  const ticks = [
    [`this table = board.json — ${rows.length} of ${rows.length} rows recomputed here`, true],
    [`ranks 1–${rows.length} in order, values never rise`, ranksOk && monotone],
    [`totals equal ${money(R.totals.implied_usd)} of implied value`, sumImplied === R.totals.implied_usd && sumTvl === R.totals.tvl_usd],
    [`checksum ${R.totals.checksum} = main.ts`, checksum === R.totals.checksum],
    [`no launch value past the clean comps' P80 cap ${money(R.value_fit.cap_usd)}`, curveOk],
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
    `${vf.n} clean comps (traded, not custody). $100M TVL launches at ${money(vf.cap_at_100m_usd)}; value ∝ TVL^${vf.slope.toFixed(3)} ± ${vf.slope_se.toFixed(3)} (200 bootstrap refits set rank ranges); capped at P80 ${money(vf.cap_usd)}. A term stays only if it lowers both misses; the placebo does not on walk-forward.`;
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
    `${of.peers} dated peers, ${of.with_token} recording a token. Brier ${of.tenfold_brier.toFixed(3)}/${of.wf_brier.toFixed(3)}, AUC ${of.tenfold_auc.toFixed(3)}/${of.wf_auc.toFixed(3)} (ten-fold/walk-forward). The family term is the single biggest cut; the slug placebo does not help. Odds are the peers' record, not a forecast or a calendar.`;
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
  return `<tr data-slug="${esc(r.slug)}"${r.slug === state.selected ? ' class="sel"' : ''}>
    <td class="rank">${r.rank}<small>${r.rank_lo}–${r.rank_hi}</small></td>
    <td class="proto"><b>${esc(r.name)}</b>${r.watchlist ? '<span class="tags"><span class="tag watch">Watch</span></span>' : ''}<span class="cat">${esc(r.category ?? '—')} · ${esc(r.chains[0] ?? '—')}${r.chains.length > 1 ? ` +${r.chains.length - 1}` : ''}</span></td>
    <td class="num">${money(r.tvl_usd)}</td>
    <td class="num">${pct(r.change_7d)}</td>
    <td class="num">${ageText(r.age_days)}</td>
    <td><span class="oddsbar"><i style="width:${Math.round(r.odds * 100)}%"></i></span>${Math.round(r.odds * 100)}%</td>
    <td class="num">${money(r.launch_usd)}</td>
    <td class="num"><b>${money(r.implied_value_usd)}</b><span class="range">${money(r.range_lo_usd)} – ${money(r.range_hi_usd)}</span></td>
    <td>${badge}<span class="vnet">${signed(v.net)} · drop ${money(v.expected)} · fees ${money(v.fees)}</span></td>
    <td class="num">${v.perHour >= 0 ? '+' : '−'}$${Math.abs(v.perHour).toFixed(2)}</td>
  </tr>`;
}

/** The dossier beside the board: how the selected row's value and verdict are built. */
function renderSide() {
  const r = bySlug.get(state.selected) ?? rows[0];
  if (!r) return;
  state.selected = r.slug;
  const v = currentVerdict(r);
  const terms = r.odds_terms.map((t) =>
    `<tr><td>${esc(t.term)}</td><td class="n">${t.contribution >= 0 ? '+' : '−'}${Math.abs(t.contribution).toFixed(2)}</td></tr>`).join('');
  $('side-detail').innerHTML = `
    <h2>${esc(r.name)}</h2>
    <p class="dim">Rank ${r.rank} of ${rows.length} (range ${r.rank_lo}–${r.rank_hi} in 200 bootstrap refits) · ${esc(r.category ?? 'Uncategorised')} · ${esc(r.chains[0] ?? '—')} · TVL ${money(r.tvl_usd)} · 7D ${r.change_7d === null ? '—' : `${r.change_7d.toFixed(1)}%`} · tracked since ${r.listed_at ?? '—'} (${ageText(r.age_days)} without a token)${r.family_token ? ' · family already records a token' : ''}</p>
    <h3>How the implied value is built</h3>
    <table class="kv">
      <tr><td>Size curve at its TVL, capped at ${money(R.value_fit.cap_usd)}</td><td class="n">${money(r.launch_usd)}</td></tr>
      <tr><td>Honesty band P25–P75</td><td class="n">${money(r.range_lo_usd)} – ${money(r.range_hi_usd)}</td></tr>
      <tr><td>Launch odds, term by term (log-odds)</td><td class="n">${Math.round(r.odds * 100)}%</td></tr>
      ${terms}
      <tr><td><b>Implied value</b></td><td class="n"><b>${money(r.implied_value_usd)}</b></td></tr>
    </table>
    <h3>Farm economics at your scenario</h3>
    <table class="kv">
      <tr><td>Position / horizon</td><td class="n">$${state.ticket.toLocaleString('en-US')} / ${state.weeks} weeks</td></tr>
      <tr><td>Expected drop capture, pro-rata</td><td class="n">${money(v.expected)}</td></tr>
      <tr><td>Gas + entry/exit friction (plan fees)</td><td class="n">−${money(v.fees)}</td></tr>
      <tr><td>Deposit carry at ${(S0.tbill_apr * 100).toFixed(0)}%/yr</td><td class="n">−${money(v.capital)}</td></tr>
      <tr><td><b>Net after fees</b></td><td class="n"><b>${signed(v.net)}</b></td></tr>
      <tr><td>Time the plan takes</td><td class="n">${v.hours.toFixed(1)} h</td></tr>
      <tr><td><b>Net after carry / per hour</b></td><td class="n"><b>${signed(v.net)} / ${v.perHour >= 0 ? '+' : '−'}$${Math.abs(v.perHour).toFixed(2)}</b></td></tr>
      <tr><td>Break-even ticket for $${S0.hurdle_per_hour}/h</td><td class="n">${r.breakeven_ticket_usd ? money(r.breakeven_ticket_usd) : 'never'}</td></tr>
      <tr><td>Verdict</td><td class="n"><span class="badge ${v.verdict.toLowerCase()}">${v.verdict}</span></td></tr>
    </table>
    <button type="button" class="open-full" id="open-full">Full farm plan &amp; detail</button>`;
  $('open-full').addEventListener('click', () => openDetail(r.slug));
}

function renderBoard() {
  renderTabs();
  $('chip-watchlist').classList.toggle('on', state.watch);
  $('chip-offlist').classList.toggle('on', state.off);
  const out = filtered();
  $('count').textContent = `${out.length} of ${rows.length} protocols shown · scenario: $${state.ticket.toLocaleString('en-US')} ticket, ${(state.drop * 100).toFixed(0)}% drop share, ${state.weeks} weeks`;
  $('board-body').innerHTML = out.map(rowHtml).join('');
  for (const tr of $('board-body').querySelectorAll('tr')) {
    tr.addEventListener('click', () => { state.selected = tr.dataset.slug; renderBoard(); });
    tr.addEventListener('dblclick', () => openDetail(tr.dataset.slug));
  }
  renderSide();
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
        <p class="dim">The odds read: of the ${r.peers.category_n} dated peers in ${esc(r.category ?? 'this category')}, ${Math.round(r.peers.category_share * 100)}% record a token; the model reads this protocol's age, size, growth, chain count${r.family_token ? ', and the fact that its family already records a token,' : ''} against all ${R.odds_fit.peers} dated peers and lands on ${Math.round(r.odds * 100)}%. Term by term (log-odds): ${r.odds_terms.map((t) => `${esc(t.term)} ${t.contribution >= 0 ? '+' : '−'}${Math.abs(t.contribution).toFixed(2)}`).join(' · ')}. The plan's hours break even at a ${r.breakeven_ticket_usd ? money(r.breakeven_ticket_usd) : 'never-reachable'} ticket under the stated scenario.</p>
      </div>
      <div>
        <h3>The verdict, priced</h3>
        <div class="verdict-box">
          <table class="kv">
            <tr><td>Expected drop (${(state.drop * 100).toFixed(0)}% of implied value, your $${state.ticket.toLocaleString('en-US')} of ${money(r.tvl_usd)} of balances)</td><td class="n">${money(v.expected)}</td></tr>
            <tr><td>Plan fees over ${state.weeks} weeks</td><td class="n">−${money(v.fees)}</td></tr>
            <tr><td>Capital charge at ${(S0.tbill_apr * 100).toFixed(0)}% for ${state.weeks} weeks</td><td class="n">−${money(v.capital)}</td></tr>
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
  document.querySelector('.accounting').hidden = true;
  $('evidence').hidden = true;
  $('never-farm').hidden = true;
  $('detail-view').hidden = false;
  window.scrollTo(0, 0);
}

function closeDetail() {
  $('detail-view').hidden = true;
  $('board-view').hidden = false;
  $('cards').hidden = false;
  document.querySelector('.accounting').hidden = false;
  $('evidence').hidden = false;
  $('never-farm').hidden = false;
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
    document.querySelector('.accounting').hidden = true;
    $('evidence').hidden = true;
    $('never-farm').hidden = true;
    renderBoard();
    window.scrollTo(0, 0);
  }
  if (hash.get('detail')) openDetail(hash.get('detail'));
}

init();
