// Token Radar V9 dashboard. Reads window.RADAR (written beside dashboard/
// by main.ts) and renders the ranked board, filters, a per-protocol detail
// view, Compare-3, a portfolio planner and the method. No network: every
// byte it shows is in data.js. All verdicts and planner picks are pure
// functions of the data plus the sliders, so the page recomputes them.
(function () {
  'use strict';
  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var META = DATA.odds;
  var VAL = DATA.validation;
  var state = { q: '', category: 'all', verdict: 'all', watch: false, tab: 'main', sort: 'expected', dir: -1, selected: null, compare: [], share: DATA.model.share, gas: 2, budget: 500, hours: 3, tvlMult: 1, view: 'board' };

  function usd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return '$' + Math.round(n);
  }
  function pct(n, d) { if (n === null || n === undefined || !isFinite(n)) return 'n/a'; return (n * 100).toFixed(d === undefined ? 1 : d) + '%'; }
  function fmtPct(n) { if (n === null || n === undefined || !isFinite(n)) return 'n/a'; return (n > 0 ? '+' : '') + n.toFixed(2) + '%'; }
  function fmtAge(d) { if (d === null || d === undefined) return 'unknown'; if (d >= 365) return (d / 365).toFixed(1) + 'y'; return Math.max(0, Math.round(d)) + 'd'; }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

  // Median age across the whole snapshot, for protocols without a listing date.
  var allAges = DATA.rows.concat(DATA.appendix).map(function (r) { return r.age_days; }).filter(function (a) { return a !== null; }).sort(function (a, b) { return a - b; });
  var medAgeDays = allAges[Math.floor(allAges.length / 2)];
  var medAgeYears = medAgeDays / 365.25;

  // --- the model, recomputed in the page from the snapshot figures ---
  function ageBand(ageDays) {
    var yrs = ageDays === null ? medAgeYears : ageDays / 365.25;
    var c = META.band_cutoffs; return (c[0] < yrs ? 1 : 0) + (c[1] < yrs ? 1 : 0) + (c[2] < yrs ? 1 : 0);
  }
  function logistic(feat) {
    var z = META.beta[0];
    for (var j = 0; j < 4; j++) z += META.beta[j + 1] * ((feat[j] - META.means[j]) / META.sds[j]);
    var c = Math.min(30, Math.max(-30, z));
    return 1 / (1 + Math.exp(-c));
  }
  function pLaunchOf(r) {
    var ageY = r.age_days === null ? medAgeYears : r.age_days / 365.25;
    var chg = Math.min(100, Math.max(-50, r.change_7d === null ? -6.402 : r.change_7d));
    var f = [Math.log(r.tvl_usd), Math.log(ageY + 0.1), chg, Math.log(Math.max(1, r.chains.length))];
    return 0.5 * META.band_rates[ageBand(r.age_days)] + 0.5 * logistic(f);
  }
  function impliedOf(r, mult) {
    return Math.exp(DATA.model.a) * Math.pow(r.tvl_usd * (mult || 1), DATA.model.b) * r.model.curator_discount;
  }
  function holdDays(age) { if (age === null || age === undefined) return 30; if (age < 180) return 60; if (age < 365) return 45; return 30; }
  function econOf(r, share, gasWk, mult) {
    var imp = impliedOf(r, mult);
    var p10 = imp * VAL.conformal_q10_ratio;
    var weeks = Math.ceil(holdDays(r.age_days) / 7);
    var gas = (r.deposit_usd >= 150 ? 8 : 4) + gasWk * weeks;
    var hours = 0.25 + (10 / 60) * weeks;
    var net = p10 * r.p_launch * share - gas;
    return { imp: imp, p10: p10, gas: gas, hours: hours, net: net, perHour: net / hours, verdict: net >= DATA.model.worth_net_p10 ? 'worth' : net >= 0 ? 'marginal' : 'low' };
  }
  function planner(budget, hours, share, gasWk) {
    var cands = DATA.rows.map(function (r) {
      var e = econOf(r, share, gasWk, 1);
      return { rank: r.rank, slug: r.slug, name: r.name, deposit: r.deposit_usd, net: Math.round(e.net), ratio: Math.round(e.net) / r.deposit_usd, h: 10 / 60 };
    }).filter(function (c) { return c.net > 0; }).sort(function (a, b) { return b.ratio - a.ratio || a.rank - b.rank; });
    var picks = [], dep = 0, h = 0, net = 0;
    cands.forEach(function (c) {
      if (dep + c.deposit > budget || h + c.h > hours) return;
      picks.push(c); dep += c.deposit; h += c.h; net += c.net;
    });
    return { picks: picks, deposit: dep, hours: h, net: net };
  }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === 'class') node.className = attrs[k];
      else if (k === 'text') node.textContent = attrs[k];
      else if (k === 'html') node.innerHTML = attrs[k];
      else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
      else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
    });
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  // --- integrity strip: the page recomputes every main row and checks the board ---
  var mismatches = 0;
  DATA.rows.forEach(function (r) {
    var exp = Math.max(1, Math.round(impliedOf(r, 1) * r.p_launch));
    if (exp !== r.implied_value_usd) mismatches++;
  });

  function header() {
    return el('header', { class: 'top' },
      el('div', { class: 'brand' }, el('span', { class: 'mark' }), el('span', { text: 'Token Radar' })),
      el('div', { class: 'top-meta' }, el('span', { text: 'Snapshot ' + DATA.as_of }), el('span', { text: 'DefiLlama protocol index' }), el('span', { text: DATA.model_version + ' model' })));
  }
  function lede() {
    var k = DATA.kpis;
    return el('section', { class: 'lede' },
      el('div', null,
        el('h1', { text: k.main_size + ' pre-token protocols, ranked by expected value' }),
        el('p', { text: 'Expected value is the frozen value curve times a validated launch-odds blend: implied value times the chance the protocol launches at all. The board shows the 198 eligible pre-token protocols first; the other 560 are counted in the appendix, so all 758 protocols are accounted for. Implied value is a model, not a promise.' })),
      el('div', { class: 'facts' },
        el('div', { class: 'fact' }, el('span', { text: 'Watchlist covered' }), el('b', { text: k.watchlist_size + ' / ' + k.watchlist_size })),
        el('div', { class: 'fact' }, el('span', { text: 'Main board' }), el('b', { text: String(k.main_size) }), el('small', { text: 'pre-token, eligible' })),
        el('div', { class: 'fact' }, el('span', { text: 'Appendix' }), el('b', { text: String(k.excluded_size + k.trading_size) }), el('small', { text: k.excluded_size + ' excluded, ' + k.trading_size + ' trading' })),
        el('div', { class: 'fact' }, el('span', { text: 'Value curve, LOO miss' }), el('b', { text: VAL.value_loo_miss + 'x' }), el('small', { text: 'baseline 5.09x' })),
        el('div', { class: 'fact' }, el('span', { text: 'Odds blend, 5-fold AUC' }), el('b', { text: VAL.odds_cv5_blend.auc.toFixed(3) }), el('small', { text: 'band table ' + VAL.odds_cv5_band.auc.toFixed(3) })),
        el('div', { class: 'fact' }, el('span', { text: 'Farm verdicts, main' }), el('b', { text: k.worth + ' worth' }), el('small', { text: k.marginal + ' marginal, ' + k.low + ' low at P10' })),
        el('div', { class: 'fact' }, el('span', { text: 'Bootstrap rank band' }), el('b', { text: '±' + k.median_bootstrap_rank_width }), el('small', { text: 'median p90-p10 width' })),
        el('div', { class: 'fact' }, el('span', { text: 'Integrity check' }), el('b', { class: 'check', text: mismatches === 0 ? 'pass' : mismatches + ' differ' }), el('small', { text: 'page recomputes all ' + k.main_size + ' rows' }))));
  }

  // --- charts: scatter of value against TVL, and the value distribution ---
  function scatter() {
    var W = 1000, H = 340, pad = 46;
    var xs = DATA.rows.map(function (r) { return Math.log(r.tvl_usd); });
    var ys = DATA.rows.map(function (r) { return Math.log(Math.max(1, r.implied_value_usd)); });
    var cs = DATA.comps.map(function (c) { return [Math.log(c.tvl), Math.log(c.mcap)]; });
    var x0 = Math.min.apply(null, xs.concat(cs.map(function (c) { return c[0]; })));
    var x1 = Math.max.apply(null, xs.concat(cs.map(function (c) { return c[0]; })));
    var y0 = Math.min.apply(null, ys.concat(cs.map(function (c) { return c[1]; })));
    var y1 = Math.max.apply(null, ys.concat(cs.map(function (c) { return c[1]; })));
    function X(v) { return pad + (v - x0) / (x1 - x0) * (W - pad * 2); }
    function Y(v) { return H - pad - (v - y0) / (y1 - y0) * (H - pad * 2); }
    var s = '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Scatter of expected value against TVL">';
    s += '<line x1="' + pad + '" y1="' + (H - pad) + '" x2="' + (W - pad) + '" y2="' + (H - pad) + '" stroke="#e3dccf"/><line x1="' + pad + '" y1="' + pad + '" x2="' + pad + '" y2="' + (H - pad) + '" stroke="#e3dccf"/>';
    var lx0 = X(x0), lx1 = X(x1);
    s += '<line x1="' + lx0 + '" y1="' + Y(DATA.model.a + DATA.model.b * x0) + '" x2="' + lx1 + '" y2="' + Y(DATA.model.a + DATA.model.b * x1) + '" stroke="#0e7a6b" stroke-width="2"/>';
    cs.forEach(function (c) { s += '<circle cx="' + X(c[0]).toFixed(1) + '" cy="' + Y(c[1]).toFixed(1) + '" r="3" fill="#b9b0a1"/>'; });
    DATA.rows.forEach(function (r) {
      var cx = X(Math.log(r.tvl_usd)).toFixed(1), cy = Y(Math.log(Math.max(1, r.implied_value_usd))).toFixed(1);
      if (r.model.curator_discount < 1) s += '<circle cx="' + cx + '" cy="' + cy + '" r="4.5" fill="none" stroke="#0e7a6b" stroke-width="1.6"/>';
      else s += '<circle cx="' + cx + '" cy="' + cy + '" r="3" fill="#0e7a6b"/>';
    });
    s += '<text x="' + (W / 2) + '" y="' + (H - 8) + '" text-anchor="middle" font-size="13" fill="#6b6259">TVL, log scale</text>';
    s += '<text x="14" y="' + (H / 2) + '" text-anchor="middle" font-size="13" fill="#6b6259" transform="rotate(-90 14 ' + (H / 2) + ')">Expected value, log scale</text>';
    s += '<text x="' + (W - pad) + '" y="' + (pad - 8) + '" text-anchor="end" font-size="12" fill="#6b6259">Grey: 128 launched comps (market cap). Teal: 198 main rows. Rings: curator rows, 0.5x discount. Line: frozen curve.</text></svg>';
    return s;
  }
  function histogram() {
    var vals = DATA.rows.map(function (r) { return Math.log(Math.max(1, r.implied_value_usd)); });
    var lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals), bins = 12, counts = new Array(bins).fill(0);
    vals.forEach(function (v) { counts[Math.min(bins - 1, Math.floor((v - lo) / (hi - lo) * bins))]++; });
    var mx = Math.max.apply(null, counts), W = 1000, H = 180, pad = 30, bw = (W - pad * 2) / bins;
    var s = '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Distribution of expected value">';
    counts.forEach(function (c, i) {
      var h = (H - pad * 2) * c / mx;
      s += '<rect x="' + (pad + i * bw + 2).toFixed(1) + '" y="' + (H - pad - h).toFixed(1) + '" width="' + (bw - 4).toFixed(1) + '" height="' + h.toFixed(1) + '" fill="#0e7a6b"/>';
    });
    s += '<text x="' + (W / 2) + '" y="' + (H - 6) + '" text-anchor="middle" font-size="13" fill="#6b6259">Expected value, low to high (12 bins, ' + DATA.rows.length + ' rows)</text></svg>';
    return s;
  }


  var countEl = null;

  // --- controls and the board ---
  function currentRows() {
    var src = state.tab === 'main' ? DATA.rows : state.tab === 'excluded' ? DATA.appendix.filter(function (r) { return r.section === 'excluded'; }) : state.tab === 'trading' ? DATA.appendix.filter(function (r) { return r.section === 'trading'; }) : DATA.live;
    var q = state.q.trim().toLowerCase();
    var rows = src.filter(function (r) {
      if (q && r.name.toLowerCase().indexOf(q) < 0 && r.slug.toLowerCase().indexOf(q) < 0) return false;
      if (state.category !== 'all' && (r.category || 'uncategorised') !== state.category) return false;
      if (state.tab === 'main') {
        if (state.verdict !== 'all' && r.verdict !== state.verdict) return false;
        if (state.watch && DATA.watchlist.indexOf(r.slug) < 0) return false;
      }
      return true;
    });
    return rows;
  }
  function sortRows(rows) {
    var key = state.sort, dir = state.dir;
    function v(r) {
      if (key === 'tvl') return r.tvl_usd;
      if (key === 'growth') return r.change_7d === null ? -Infinity : r.change_7d;
      if (key === 'age') return r.age_days === null ? -Infinity : r.age_days;
      if (key === 'odds') return r.p_launch === null ? -Infinity : r.p_launch;
      if (key === 'p10') return r.p10_value_usd === null ? -Infinity : r.p10_value_usd;
      if (key === 'mcap') return r.mcap_usd === null ? -Infinity : r.mcap_usd;
      return r.implied_value_usd === undefined ? (r.mcap_usd || 0) : r.implied_value_usd;
    }
    return rows.slice().sort(function (a, b) { return (v(b) - v(a)) * -dir || a.rank - b.rank; });
  }
  function controls() {
    var cats = Array.from(new Set(DATA.rows.concat(DATA.appendix).map(function (r) { return r.category || 'uncategorised'; }))).sort();
    var count = el('span', { class: 'count', text: '' });
    var box = el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { text: 'Search name or slug' }), el('input', { type: 'search', value: state.q, placeholder: 'polymarket, usdd', 'aria-label': 'Search name or slug', oninput: function (e) { state.q = e.target.value; renderBoard(); } })),
      el('div', { class: 'field' }, el('label', { text: 'Category' }), (function () {
        var s = el('select', { 'aria-label': 'Category', onchange: function (e) { state.category = e.target.value; renderBoard(); } });
        ['all'].concat(cats).forEach(function (c) { var o = el('option', { value: c, text: c === 'all' ? 'All categories' : c }); if (state.category === c) o.selected = true; s.appendChild(o); });
        return s;
      })()),
      state.tab === 'main' ? el('div', { class: 'field' }, el('label', { text: 'Farm verdict' }), (function () {
        var s = el('select', { 'aria-label': 'Farm verdict', onchange: function (e) { state.verdict = e.target.value; renderBoard(); } });
        [['all', 'All verdicts'], ['worth', 'Worth'], ['marginal', 'Marginal'], ['low', 'Low']].forEach(function (pair) { var o = el('option', { value: pair[0], text: pair[1] }); if (state.verdict === pair[0]) o.selected = true; s.appendChild(o); });
        return s;
      })()) : null,
      state.tab === 'main' ? el('label', { class: 'field' }, el('input', { type: 'checkbox', checked: state.watch, onchange: function (e) { state.watch = e.target.checked; renderBoard(); } }), el('span', { class: 'sub', text: 'Watchlist only' })) : null,
      count);
    countEl = count;
    return box;
  }
  // Rebuilds only the table and the compare tray; the controls stay put so
  // typing in the search box never loses focus.
  function renderBoard() {
    var view = document.getElementById('boardview');
    if (!view) return;
    view.textContent = '';
    var rows = sortRows(currentRows());
    if (countEl) countEl.textContent = rows.length + ' rows';
    view.appendChild(boardTable(rows));
    var cmp = comparePanel();
    if (cmp) view.appendChild(cmp);
  }
  function tabsBar() {
    var tabs = [['main', 'Main board'], ['excluded', 'Excluded'], ['trading', 'Trading'], ['live', 'Live tokens']];
    var wrap = el('div', { class: 'tabs', role: 'group', 'aria-label': 'Board view' });
    tabs.forEach(function (pair) {
      var n = pair[0] === 'main' ? DATA.rows.length : pair[0] === 'excluded' ? DATA.appendix.filter(function (r) { return r.section === 'excluded'; }).length : pair[0] === 'trading' ? DATA.appendix.filter(function (r) { return r.section === 'trading'; }).length : DATA.live.length;
      wrap.appendChild(el('button', { 'aria-pressed': String(state.tab === pair[0]), text: pair[1] + ' (' + n + ')', onclick: function () { state.tab = pair[0]; render(); } }));
    });
    wrap.appendChild(el('button', { text: 'Planner', onclick: function () { state.view = 'planner'; render(); } }));
    wrap.appendChild(el('button', { text: 'Method', onclick: function () { state.view = 'method'; render(); } }));
    return wrap;
  }
  function boardTable(rows) {
    var main = state.tab === 'main';
    var live = state.tab === 'live';
    var wrap = el('div', { class: 'table-wrap' });
    var table = el('table', {});
    var caption = el('caption', { text: main ? 'Main board: 198 eligible pre-token protocols, ranked by expected value. Bootstrap bands are p10 to p90 from 200 refits.' : live ? 'Live tokens: the 24 largest already-trading protocols by market cap, for the value curve’s comparables.' : 'Appendix: protocols off the main board, still counted. Excluded rows are capped at the main-board floor so they never outrank it.' });
    table.appendChild(caption);
    var head = el('tr', {});
    var cols = main ? [['expected', 'Expected value'], ['tvl', 'TVL'], ['growth', '7d'], ['age', 'Age'], ['odds', 'Launch odds'], ['p10', 'P10 value']] : live ? [['mcap', 'Market cap'], ['tvl', 'TVL'], ['growth', '7d'], ['age', 'Age']] : [['expected', 'Value'], ['tvl', 'TVL'], ['growth', '7d'], ['age', 'Age'], ['mcap', 'Market cap']];
    head.appendChild(el('th', { text: '#' }));
    head.appendChild(el('th', { text: 'Protocol' }));
    cols.forEach(function (pair) {
      var th = el('th', {});
      th.appendChild(el('button', { text: pair[1] + (state.sort === pair[0] ? (state.dir < 0 ? ' ↓' : ' ↑') : ''), onclick: function () { if (state.sort === pair[0]) state.dir = -state.dir; else { state.sort = pair[0]; state.dir = -1; } renderBoard(); } }));
      head.appendChild(th);
    });
    if (main) { head.appendChild(el('th', { text: 'Rank band' })); head.appendChild(el('th', { text: 'Verdict' })); head.appendChild(el('th', { text: 'Compare' })); }
    else if (!live) head.appendChild(el('th', { text: 'Status' }));
    table.appendChild(el('thead', {}, head));
    var body = el('tbody', {});
    rows.forEach(function (r) {
      var tr = el('tr', { 'data-selected': String(state.selected === r.slug), onclick: function (e) { if (e.target.tagName === 'BUTTON' || e.target.tagName === 'INPUT') return; openDetail(r); } });
      tr.appendChild(el('td', { text: String(r.rank || '—') }));
      var name = el('td', { class: 'name' }, el('b', { text: r.name }), el('span', { class: 'sub', text: (r.category || 'uncategorised') + ' · ' + r.chains.slice(0, 3).join(', ') }));
      tr.appendChild(name);
      tr.appendChild(el('td', { class: 'num', text: live ? usd(r.mcap_usd) : usd(r.implied_value_usd) }));
      tr.appendChild(el('td', { class: 'num', text: usd(r.tvl_usd) }));
      var chg = el('td', { class: 'num' });
      if (r.change_7d === null) chg.textContent = 'n/a'; else { chg.textContent = fmtPct(r.change_7d); chg.className = 'num ' + (r.change_7d >= 0 ? 'pos' : 'neg'); }
      tr.appendChild(chg);
      tr.appendChild(el('td', { text: fmtAge(r.age_days) }));
      if (main) {
        tr.appendChild(el('td', { class: 'num', text: pct(r.p_launch, 1) }));
        tr.appendChild(el('td', { class: 'num', text: usd(r.p10_value_usd) }));
      } else if (!live) {
        tr.appendChild(el('td', { class: 'num', text: usd(r.mcap_usd) }));
      }
      if (main) {
        tr.appendChild(el('td', { text: r.rank_lo === null ? 'n/a' : r.rank_lo + '–' + r.rank_hi }));
        var cell = el('td', {});
        cell.appendChild(el('span', { class: 'status ' + r.verdict, text: r.verdict }));
        tr.appendChild(cell);
        var cmp = el('td', {});
        cmp.appendChild(el('button', { text: state.compare.indexOf(r.slug) >= 0 ? 'Remove' : 'Compare', onclick: function (e) { e.stopPropagation(); toggleCompare(r.slug); } }));
        tr.appendChild(cmp);
      } else if (!live) {
        var s = el('td', {});
        s.appendChild(el('span', { class: 'status ' + r.section, text: r.token_status }));
        tr.appendChild(s);
      }
      body.appendChild(tr);
    });
    table.appendChild(body);
    wrap.appendChild(table);
    if (rows.length === 0) wrap.appendChild(el('p', { class: 'empty', text: 'Nothing matches these filters. Try clearing the search or the verdict filter.' }));
    return wrap;
  }

  // --- detail dialog, Compare-3, planner, method ---
  function openDetail(r) {
    state.selected = r.slug;
    state.tvlMult = 1;
    render();
    var dlg = document.getElementById('detail');
    if (dlg && !dlg.open && typeof dlg.showModal === 'function') dlg.showModal();
  }
  function toggleCompare(slug) {
    var i = state.compare.indexOf(slug);
    if (i >= 0) state.compare.splice(i, 1);
    else if (state.compare.length < 3) state.compare.push(slug);
    else state.compare = [state.compare[1], state.compare[2], slug];
    renderBoard();
  }
  function detailDialog(r) {
    var dlg = el('dialog', { class: 'detail', id: 'detail' });
    var head = el('div', { class: 'detail-head' },
      el('div', {}, el('span', { class: 'sub', text: 'Rank ' + r.rank + ' · ' + (r.category || 'uncategorised') }), el('h2', { text: r.name }), el('span', { class: 'sub', text: 'TVL ' + usd(r.tvl_usd) + ' · ' + r.chains.join(', ') + ' · age ' + fmtAge(r.age_days) })),
      el('button', { class: 'close', text: 'Close', onclick: function () { var d = document.getElementById('detail'); if (d) d.close(); } }));
    dlg.appendChild(head);
    var main = r.section === 'main';
    if (main) {
      var p = r.p_launch;
      dlg.appendChild(el('section', { class: 'detail-section' },
        el('h3', { text: 'Expected value and its parts' }),
        el('div', { class: 'equation' },
          el('div', {}, el('span', { text: 'Expected value' }), el('b', { text: usd(r.implied_value_usd) })),
          el('div', {}, el('span', { text: 'Implied value, raw' }), el('b', { text: usd(r.implied_raw_usd) })),
          el('div', {}, el('span', { text: 'Launch odds' }), el('b', { text: pct(p, 1) })),
          el('div', {}, el('span', { text: 'P10 to P90 value' }), el('b', { text: usd(r.p10_value_usd) + ' – ' + usd(r.p90_value_usd) })),
          el('div', {}, el('span', { text: 'Bootstrap rank band' }), el('b', { text: r.rank_lo + '–' + r.rank_hi })),
          el('div', {}, el('span', { text: 'Bootstrap value band' }), el('b', { text: usd(r.val_lo) + ' – ' + usd(r.val_hi) }))),
        el('p', { class: 'sub', text: 'Launch odds are a 50/50 blend of the age-band cohort rate (' + pct(r.model.band_rate, 1) + ' for band ' + (r.model.band === null ? 'n/a' : r.model.band + 1) + ') and the logistic model (' + pct(r.model.logistic_p, 1) + '). ' + (r.model.curator_discount < 1 ? 'A 0.5x curator discount applies: the category is a risk curator, so its TVL sits inside other protocols.' : 'No curator discount applies.') })));
      var e = econOf(r, state.share, state.gas, state.tvlMult);
      dlg.appendChild(el('section', { class: 'detail-section' },
        el('h3', { text: 'Farm economics at P10' }),
        el('dl', { class: 'kv' },
          el('dt', { text: 'Deposit' }), el('dd', { text: usd(r.deposit_usd) }),
          el('dt', { text: 'Gas, all in' }), el('dd', { text: '$' + e.gas + ' (' + (r.deposit_usd >= 150 ? '$8' : '$4') + ' setup, $' + state.gas + '/week)' }),
          el('dt', { text: 'Hours' }), el('dd', { text: e.hours.toFixed(2) + 'h' }),
          el('dt', { text: 'P10 gross' }), el('dd', { text: usd(e.p10 * p * state.share) }),
          el('dt', { text: 'P10 net' }), el('dd', { text: (e.net >= 0 ? '+' : '-') + usd(Math.abs(e.net)) }),
          el('dt', { text: 'Net per hour' }), el('dd', { text: '$' + e.perHour.toFixed(2) }),
          el('dt', { text: 'Break-even farmer share' }), el('dd', { text: pct(e.net === 0 ? 0 : e.gas / Math.max(1e-9, e.p10 * p), 2) }),
          el('dt', { text: 'Verdict at P10' }), el('dd', { text: e.verdict })),
        el('p', { class: 'sub', text: 'The verdict is taken at P10, the low end of the value band, not the point estimate. The farmer share is ' + pct(state.share, 2) + ' of the launched market cap; a smaller share makes every verdict weaker.' })));
      dlg.appendChild(el('section', { class: 'detail-section' },
        el('h3', { text: 'What-if' }),
        el('div', { class: 'slider-row' },
          el('label', { text: 'TVL multiplier ' }, el('input', { type: 'range', min: '0.25', max: '4', step: '0.25', value: String(state.tvlMult), onchange: function (ev) { state.tvlMult = Number(ev.target.value); render(); } }), el('output', { text: state.tvlMult + 'x' })),
          el('label', { text: 'Farmer share ' }, el('input', { type: 'range', min: '0.0001', max: '0.002', step: '0.0001', value: String(state.share), onchange: function (ev) { state.share = Number(ev.target.value); render(); } }), el('output', { text: pct(state.share, 2) })),
          el('label', { text: 'Gas per week ' }, el('input', { type: 'range', min: '1', max: '6', step: '1', value: String(state.gas), onchange: function (ev) { state.gas = Number(ev.target.value); render(); } }), el('output', { text: '$' + state.gas }))),
        el('p', { text: 'At ' + state.tvlMult + 'x TVL the expected value is ' + usd(e.imp * p) + ' and the P10 net is ' + (e.net >= 0 ? '+' : '-') + usd(Math.abs(e.net)) + ' (' + e.verdict + '). TVL does not change launch odds in this model, only the implied value.' })));
    } else {
      dlg.appendChild(el('section', { class: 'detail-section' },
        el('h3', { text: r.section === 'excluded' ? 'Why it is off the main board' : 'Already trading' }),
        el('p', { text: r.section === 'excluded' ? 'This protocol is pre-token but off the main board: its TVL is under the $50M floor, its category is excluded, or its name marks it as a versioned copy or a listed exchange. Its board value is capped at the main-board floor, so it never outranks a main row.' : 'Its token already trades, so there is no launch left to farm. The value is $1: it holds its place in the board and the coverage count, and nothing more.' })));
    }
    var steps = Array.isArray(r.farm_steps) ? r.farm_steps : [];
    dlg.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm plan' }),
      steps.length > 0 ? el('ol', { class: 'steps' }, steps.map(function (s) { return el('li', { text: s }); })) : el('p', { text: 'No farm plan: the token already trades, so there is no launch to farm. Use the protocol itself instead.' })));
    dlg.appendChild(el('section', { class: 'detail-section' },
      el('p', { class: 'sub', text: 'This is model output, not a promise. The value curve misses the typical market cap by ' + VAL.value_loo_miss + 'x, and the odds blend’s AUC is ' + VAL.odds_cv5_blend.auc.toFixed(3) + ': better than the band table, still weak. Farm only what you can lose.' })));
    dlg.addEventListener('close', function () { state.selected = null; render(); });
    return dlg;
  }
  function comparePanel() {
    if (state.compare.length === 0) return null;
    var rows = state.compare.map(function (slug) { return DATA.rows.find(function (r) { return r.slug === slug; }); }).filter(Boolean);
    return el('section', { class: 'panel' },
      el('h2', { text: 'Compare ' + rows.length }),
      el('div', { class: 'compare' }, rows.map(function (r) {
        var e = econOf(r, state.share, state.gas, 1);
        return el('div', { class: 'card' },
          el('b', { text: r.rank + '. ' + r.name }),
          el('span', { text: (r.category || 'uncategorised') + ' · ' + fmtAge(r.age_days) }),
          el('strong', { text: usd(r.implied_value_usd) + ' expected' }),
          el('span', { text: 'Launch odds ' + pct(r.p_launch, 1) + ' · P10 ' + usd(r.p10_value_usd) }),
          el('span', { text: 'Rank band ' + r.rank_lo + '–' + r.rank_hi }),
          el('span', { text: 'P10 net ' + (e.net >= 0 ? '+' : '-') + usd(Math.abs(e.net)) + ' · ' + e.verdict }));
      })));
  }
  function plannerPanel() {
    var plan = planner(state.budget, state.hours, state.share, state.gas);
    return el('section', { class: 'panel' },
      el('h2', { text: 'Portfolio planner' }),
      el('p', { text: 'The planner picks the set of farms that maximises expected value per dollar of deposit, for a capital budget and hours per week. It only picks farms whose P10 net is positive, and it is greedy by net per dollar, rank breaking ties. The same calculation runs on the sliders, with no network.' }),
      el('div', { class: 'slider-row' },
        el('label', { text: 'Capital budget ' }, el('input', { type: 'range', min: '100', max: '2000', step: '50', value: String(state.budget), onchange: function (ev) { state.budget = Number(ev.target.value); render(); } }), el('output', { text: '$' + state.budget })),
        el('label', { text: 'Hours per week ' }, el('input', { type: 'range', min: '1', max: '10', step: '0.5', value: String(state.hours), onchange: function (ev) { state.hours = Number(ev.target.value); render(); } }), el('output', { text: state.hours + 'h' })),
        el('label', { text: 'Farmer share ' }, el('input', { type: 'range', min: '0.0001', max: '0.002', step: '0.0001', value: String(state.share), onchange: function (ev) { state.share = Number(ev.target.value); render(); } }), el('output', { text: pct(state.share, 2) })),
        el('label', { text: 'Gas per week ' }, el('input', { type: 'range', min: '1', max: '6', step: '1', value: String(state.gas), onchange: function (ev) { state.gas = Number(ev.target.value); render(); } }), el('output', { text: '$' + state.gas }))),
      el('p', { text: 'At $' + state.budget + ' and ' + state.hours + ' hours a week the planner picks ' + plan.picks.length + ' farms, depositing $' + plan.deposit + ' for a P10 net of ' + (plan.net >= 0 ? '+' : '-') + usd(Math.abs(plan.net)) + ' and ' + plan.hours.toFixed(2) + ' hours a week. Default, $500 and 3 hours, picks ranks ' + (DATA.planner_default.picks.join(', ') || 'none') + ' for a P10 net of +' + usd(DATA.planner_default.total_net_p10) + '.' }),
      el('div', { class: 'table-wrap' },
        el('table', {}, el('caption', { text: 'Picked farms, best net per dollar first' }), el('thead', {}, el('tr', {}, el('th', { text: 'Rank' }), el('th', { text: 'Protocol' }), el('th', { text: 'Deposit' }), el('th', { text: 'P10 net' }), el('th', { text: 'Net per $' }))), el('tbody', {}, plan.picks.map(function (c) {
          return el('tr', { onclick: function () { var r = DATA.rows.find(function (x) { return x.rank === c.rank; }); if (r) openDetail(r); } },
            el('td', { text: String(c.rank) }), el('td', { text: c.name }), el('td', { class: 'num', text: usd(c.deposit) }), el('td', { class: 'num', text: (c.net >= 0 ? '+' : '-') + usd(Math.abs(c.net)) }), el('td', { class: 'num', text: '$' + c.ratio.toFixed(2) }));
        })))));
  }
  function methodPanel() {
    var exp = VAL.odds_experiment;
    return el('section', { class: 'panel' },
      el('h2', { text: 'Method' }),
      el('p', { text: 'The full method, priors, calibration, audit notes and limitations live in METHOD.md beside this dashboard. In short:' }),
      el('div', { class: 'formula', text: 'expected value = implied value × launch odds · implied value = exp(6.9646) × TVL^0.5223 · launch odds = 0.5 × age-band rate + 0.5 × logistic · farm verdict at P10, the low end of the 80% conformal band (ratio ' + VAL.conformal_q10_ratio + ' to ' + VAL.conformal_q90_ratio + ')' }),
      el('div', { class: 'table-wrap' },
        el('table', {}, el('caption', { text: 'Odds model validation (experiment, 758 protocols): blend of the age-band cohort table and the logistic model' }),
          el('thead', {}, el('tr', {}, el('th', { text: 'Check' }), el('th', { text: 'Blend Brier / log loss / AUC' }), el('th', { text: 'Band table Brier / log loss / AUC' }))),
          el('tbody', {},
            el('tr', {}, el('td', { text: 'Leave-one-out' }), el('td', { text: exp.loo.blend.join(' / ') }), el('td', { text: exp.loo.band.join(' / ') })),
            el('tr', {}, el('td', { text: 'Time split (oldest 80% fit, newest 20% test)' }), el('td', { text: exp.timeSplit.blend.join(' / ') }), el('td', { text: exp.timeSplit.band.join(' / ') })),
            el('tr', {}, el('td', { text: '5-fold CV' }), el('td', { text: exp.cv5.blend.join(' / ') }), el('td', { text: exp.cv5.band.join(' / ') })),
            el('tr', {}, el('td', { text: 'Runtime 5-fold CV (this page’s data)' }), el('td', { text: VAL.odds_cv5_blend.brier.toFixed(4) + ' / ' + VAL.odds_cv5_blend.logloss.toFixed(4) + ' / ' + VAL.odds_cv5_blend.auc.toFixed(3) }), el('td', { text: VAL.odds_cv5_band.brier.toFixed(4) + ' / ' + VAL.odds_cv5_band.logloss.toFixed(4) + ' / ' + VAL.odds_cv5_band.auc.toFixed(3) }))))),
      el('p', { text: 'The value curve is frozen from the earlier experiment: log market cap = 6.9646 + 0.5223 × log TVL, leave-one-out median miss ' + VAL.value_loo_miss + 'x. The bootstrap refits that curve 200 times: the median rank band is ' + DATA.kpis.median_bootstrap_rank_width + ' places wide, so the top of the board is stable and the middle is not. The farmer share is ' + pct(DATA.model.share, 2) + ' of the launched market cap; it is an assumption, not a measurement, and halving it halves every gross farm return. ' + DATA.kpis.capped_appendix_rows + ' appendix rows were capped at the main-board floor. The curator 0.5x discount applies to ' + DATA.rows.filter(function (r) { return r.model.curator_discount < 1; }).length + ' main rows by category, never by name.' }),
      el('p', { class: 'note', text: 'Honest limits: the odds blend’s AUC is 0.64, so it ranks launches better than chance and far from certainly. The value curve misses by ' + VAL.value_loo_miss + 'x on the typical comp. The snapshot is ' + DATA.as_of + '; protocols that launched or changed since are stale.' }),
      el('p', {}, el('a', { href: 'METHOD.md', text: 'Read the full METHOD.md' })));
  }

  // --- render ---
  function render() {
    app.setAttribute('aria-busy', 'false');
    var shell = el('div', { class: 'shell' });
    shell.appendChild(header());
    shell.appendChild(lede());
    shell.appendChild(el('section', { class: 'panel' }, el('h2', { text: 'Value against size' }), el('div', { html: scatter() })));
    shell.appendChild(el('section', { class: 'panel' }, el('h2', { text: 'Distribution of expected value' }), el('div', { html: histogram() })));
    shell.appendChild(tabsBar());
    if (state.view === 'planner') { shell.appendChild(plannerPanel()); shell.appendChild(el('p', {}, el('button', { class: 'button', text: 'Back to the board', onclick: function () { state.view = 'board'; render(); } }))); }
    else if (state.view === 'method') { shell.appendChild(methodPanel()); shell.appendChild(el('p', {}, el('button', { class: 'button', text: 'Back to the board', onclick: function () { state.view = 'board'; render(); } }))); }
    else {
      shell.appendChild(controls());
      shell.appendChild(el('div', { id: 'boardview' }));
    }
    var sel = state.selected ? (DATA.rows.concat(DATA.appendix, DATA.live).find(function (r) { return r.slug === state.selected; }) || null) : null;
    app.textContent = '';
    app.appendChild(shell);
    renderBoard();
    if (sel) {
      app.appendChild(detailDialog(sel));
      var d = document.getElementById('detail');
      if (d && !d.open && typeof d.showModal === 'function') d.showModal();
    }
  }

  // --- hash params: #view=planner, #p=<slug>, #f=watchlist-worth ---
  function applyHash() {
    var h = new URLSearchParams(location.hash.slice(1));
    if (h.get('view') === 'planner') state.view = 'planner';
    if (h.get('view') === 'method') state.view = 'method';
    if (h.get('f') === 'watchlist-worth') { state.tab = 'main'; state.watch = true; state.verdict = 'worth'; }
    var slug = h.get('p');
    if (slug) state.selected = slug;
  }
  applyHash();
  render();
  if (state.selected) {
    var dlg = document.getElementById('detail');
    if (dlg && !dlg.open && typeof dlg.showModal === 'function') dlg.showModal();
  }
})();
