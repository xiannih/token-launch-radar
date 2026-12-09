// Token Launch Radar dashboard: renders board.json data written by main.ts.
// No network: all data comes from ../data.js. Views switch by hash so each
// screenshot shows a real state of the same page, not a mock.
(function () {
  var D = window.RADAR_DATA;
  if (!D) { document.body.innerHTML = '<p style="padding:30px">Radar data failed to load.</p>'; return; }
  var rows = D.rows, meta = D.meta;
  var mainRows = rows.filter(function (r) { return r.section === 'main'; });

  function money(n) {
    if (n === null || n === undefined) return '—';
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(2) + 'M';
    if (n >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'k';
    return '$' + Math.round(n);
  }
  function esc(s) {
    return String(s === null || s === undefined ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }
  function $(id) { return document.getElementById(id); }
  function bySlug(slug) { for (var i = 0; i < rows.length; i++) if (rows[i].slug === slug) return rows[i]; return null; }

  // ---- KPI band -------------------------------------------------------
  $('asof').textContent = 'Snapshot ' + meta.as_of + ' · ' + meta.source.split(',')[0] +
    ' · floor ' + money(meta.floor_usd);
  var verdicts = meta.verdicts_main;
  var kpis = [
    [meta.total_protocols, 'protocols ranked in total'],
    [meta.main_rows, 'on the focused board'],
    [meta.watchlist_covered + ' / ' + meta.watchlist_total, 'watchlist covered'],
    [meta.model.loo_median_miss + '×', 'median miss vs ' + meta.model.baseline_median_miss + '× baseline'],
    [verdicts.worth, 'worth farming on the board'],
    [meta.curator_rows_main, 'curator rows halved (0.5×)'],
  ];
  $('kpi').innerHTML = kpis.map(function (k) {
    return '<div><b>' + esc(k[0]) + '</b><span>' + esc(k[1]) + '</span></div>';
  }).join('');
  $('footMeta').textContent = 'Model: ln(mcap) = ' + meta.model.a + ' + ' + meta.model.b +
    ' × ln(TVL), fitted at run time from ' + meta.model.n_launched_fitted +
    ' launched protocols. R² = ' + meta.model.r_squared + '. Farmer share 0.05%, 12 weeks.';

  // ---- filters ---------------------------------------------------------
  var cats = [], chains = [];
  rows.forEach(function (r) {
    if (r.category && cats.indexOf(r.category) < 0) cats.push(r.category);
    r.chains.forEach(function (c) { if (chains.indexOf(c) < 0) chains.push(c); });
  });
  cats.sort(); chains.sort();
  $('fCategory').innerHTML += cats.map(function (c) { return '<option>' + esc(c) + '</option>'; }).join('');
  $('fChain').innerHTML += chains.map(function (c) { return '<option>' + esc(c) + '</option>'; }).join('');

  var sortKey = 'rank', sortDir = 1;
  function filteredRows() {
    var q = $('q').value.trim().toLowerCase();
    var sec = $('fSection').value, cat = $('fCategory').value, ch = $('fChain').value;
    var ver = $('fVerdict').value, watch = $('fWatch').checked;
    var out = rows.filter(function (r) {
      if (sec && r.section !== sec) return false;
      if (cat && r.category !== cat) return false;
      if (ch && r.chains.indexOf(ch) < 0) return false;
      if (ver && r.verdict !== ver) return false;
      if (watch && !r.watchlist) return false;
      if (q && (r.name + ' ' + r.slug).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
    var key = sortKey;
    out.sort(function (a, b) {
      var va = key === 'chain' ? (a.chains[0] || '') : a[key === 'value' ? 'implied_value_usd' : key === 'tvl' ? 'tvl_usd' : key === 'odds' ? 'launch_odds' : key === 'band' ? 'implied_low_usd' : key];
      var vb = key === 'chain' ? (b.chains[0] || '') : b[key === 'value' ? 'implied_value_usd' : key === 'tvl' ? 'tvl_usd' : key === 'odds' ? 'launch_odds' : key === 'band' ? 'implied_low_usd' : key];
      if (va < vb) return -1 * sortDir;
      if (va > vb) return 1 * sortDir;
      return 0;
    });
    return out;
  }

  function verdictTag(r) {
    if (r.section === 'appendix-trading') return '<span class="tag trading">trading</span>';
    return '<span class="tag ' + r.verdict + '">' + r.verdict + '</span>';
  }

  function renderBoard() {
    var list = filteredRows();
    var html = list.map(function (r) {
      return '<tr data-slug="' + esc(r.slug) + '"><td class="num">' + r.rank + '</td>' +
        '<td><b>' + esc(r.name) + '</b>' + (r.watchlist ? ' ★' : '') + '<br><span style="color:var(--muted);font-size:12px">' + esc(r.slug) + '</span></td>' +
        '<td>' + esc(r.category || '—') + '</td><td>' + esc(r.chains.slice(0, 2).join(', ')) + '</td>' +
        '<td class="num">' + money(r.tvl_usd) + '</td>' +
        '<td class="num">' + (r.section === 'main' ? (r.launch_odds * 100).toFixed(1) + '%' : '—') + '</td>' +
        '<td class="num"><b>' + money(r.implied_value_usd) + '</b></td>' +
        '<td class="num">' + (r.section === 'main' ? money(r.implied_low_usd) + ' – ' + money(r.implied_high_usd) : '—') + '</td>' +
        '<td>' + verdictTag(r) + '</td></tr>';
    }).join('');
    $('rows').innerHTML = html || '<tr><td colspan="9">No protocols match these filters.</td></tr>';
    $('count').textContent = list.length + ' rows shown · ' + mainRows.length +
      ' on the focused board · ' + (rows.length - mainRows.length) + ' in appendices';
    var trs = document.querySelectorAll('#rows tr[data-slug]');
    for (var i = 0; i < trs.length; i++) {
      trs[i].addEventListener('click', function () { location.hash = '#detail/' + this.getAttribute('data-slug'); });
    }
  }

  // ---- charts ----------------------------------------------------------
  function renderCharts() {
    var sc = meta.scatter, W = 640, H = 360, pad = 44;
    var pts = sc.eligible;
    var xs = pts.map(function (p) { return Math.log(p.tvl); });
    var ys = pts.map(function (p) { return Math.log(Math.max(1, p.fitted)); });
    var lx = sc.launched.map(function (p) { return Math.log(p.tvl); });
    var ly = sc.launched.map(function (p) { return Math.log(p.mcap); });
    var allX = xs.concat(lx), allY = ys.concat(ly);
    var x0 = Math.min.apply(null, allX) - 0.4, x1 = Math.max.apply(null, allX) + 0.4;
    var y0 = Math.min.apply(null, allY) - 0.4, y1 = Math.max.apply(null, allY) + 0.4;
    function X(v) { return pad + (v - x0) / (x1 - x0) * (W - pad * 2); }
    function Y(v) { return H - pad - (v - y0) / (y1 - y0) * (H - pad * 2); }
    var s = '<rect x="0" y="0" width="' + W + '" height="' + H + '" fill="#fffdf7"/>';
    s += '<line x1="' + X(x0) + '" y1="' + Y(y0) + '" x2="' + X(x1) + '" y2="' + Y(y0) + '" stroke="#d8d2c2"/>';
    s += '<line x1="' + X(x0) + '" y1="' + Y(y0) + '" x2="' + X(x0) + '" y2="' + Y(y1) + '" stroke="#d8d2c2"/>';
    s += '<text x="' + (W / 2) + '" y="' + (H - 10) + '" text-anchor="middle" font-size="12" fill="#5c6b78">TVL (log scale)</text>';
    sc.launched.forEach(function (p) {
      s += '<circle cx="' + X(Math.log(p.tvl)).toFixed(1) + '" cy="' + Y(Math.log(p.mcap)).toFixed(1) + '" r="2.5" fill="#b9c2c9"/>';
    });
    pts.forEach(function (p) {
      var cx = X(Math.log(p.tvl)).toFixed(1), cy = Y(Math.log(Math.max(1, p.fitted))).toFixed(1);
      if (p.curator) s += '<circle cx="' + cx + '" cy="' + cy + '" r="6.5" fill="none" stroke="#b45309" stroke-width="1.5"/>';
      s += '<circle cx="' + cx + '" cy="' + cy + '" r="3.5" fill="#0e7a6b"><title>' + esc(p.name) + '</title></circle>';
    });
    var fx0 = X(x0).toFixed(1), fy0 = Y(sc.fit.a + sc.fit.b * x0).toFixed(1);
    var fx1 = X(x1).toFixed(1), fy1 = Y(sc.fit.a + sc.fit.b * x1).toFixed(1);
    s += '<line x1="' + fx0 + '" y1="' + fy0 + '" x2="' + fx1 + '" y2="' + fy1 + '" stroke="#14202b" stroke-width="2"/>';
    $('scatter').innerHTML = s;
    var buckets = [0, 0, 0, 0, 0, 0, 0, 0];
    mainRows.forEach(function (r) {
      var v = Math.log(Math.max(1, r.implied_value_usd));
      var b = Math.min(7, Math.max(0, Math.floor((v - 11) / 1.1)));
      buckets[b]++;
    });
    var mx = Math.max.apply(null, buckets);
    $('hist').innerHTML = buckets.map(function (n, i) {
      return '<div style="display:flex;flex-direction:column;justify-content:flex-end;height:64px">' +
        '<div style="height:' + Math.round((n / mx) * 52) + 'px"></div><span>' + n + '</span></div>';
    }).join('') + '<p style="width:100%;margin:2px 0 0;color:var(--muted);font-size:12px">Distribution of implied value on the focused board, low to high, 8 buckets.</p>';
  }

  // ---- detail ----------------------------------------------------------
  function renderDetail(slug) {
    var r = bySlug(slug);
    if (!r) { showView('board'); return; }
    var steps = r.farm_steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('');
    $('detail').innerHTML =
      '<h2>' + esc(r.name) + '</h2>' +
      '<p style="color:var(--muted)">' + esc(r.slug) + ' · ' + esc(r.category || 'Uncategorised') + ' · ' + esc(r.chains.join(', ')) + '</p>' +
      '<p>Implied value <span class="big">' + money(r.implied_value_usd) + '</span> ' + verdictTag(r) + '</p>' +
      '<dl>' +
      '<dt>Section</dt><dd>' + esc(r.section) + '</dd>' +
      '<dt>TVL</dt><dd>' + money(r.tvl_usd) + (r.change_7d === null ? '' : ' (' + (r.change_7d >= 0 ? '+' : '') + r.change_7d + '% over 7 days)') + '</dd>' +
      '<dt>Age</dt><dd>' + (r.age_years === null ? 'not listed' : r.age_years.toFixed(1) + ' years since first tracked') + '</dd>' +
      '<dt>Launch odds</dt><dd>' + (r.section === 'main' ? (r.launch_odds * 100).toFixed(1) + '% (age band)' : 'not applicable — already trading or excluded') + '</dd>' +
      '<dt>Fitted market cap</dt><dd>' + (r.fitted_mcap_usd === null ? '—' : money(r.fitted_mcap_usd)) + '</dd>' +
      '<dt>Curator discount</dt><dd>' + (r.curator_discount === 0.5 ? '0.5× — nested TVL, halved' : 'none') + '</dd>' +
      '<dt>80% range</dt><dd>' + (r.section === 'main' ? money(r.implied_low_usd) + ' – ' + money(r.implied_high_usd) : '—') + '</dd>' +
      (r.mcap_usd !== null ? '<dt>Traded market cap</dt><dd>' + money(r.mcap_usd) + '</dd>' : '') +
      (r.excluded_reason ? '<dt>Excluded because</dt><dd>' + esc(r.excluded_reason) + '</dd>' : '') +
      '<dt>Farm economics</dt><dd>About $' + r.weekly_cost_usd.toFixed(2) + ' a week in gas · expected farmer value ' + money(r.expected_farmer_value_usd) +
      ' · net ' + money(r.net_value_usd) + ' · ' + r.dollars_per_hour + ' $/hour · break-even deposit ' + money(r.breakeven_deposit_usd) +
      (r.payback_weeks === null ? '' : ' · payback about ' + r.payback_weeks + (r.payback_weeks === 1 ? ' week' : ' weeks')) + '</dd>' +
      '</dl><h3>Farm plan</h3><ol>' + steps + '</ol>';
    showView('detail');
  }

  // ---- appendices ------------------------------------------------------
  function renderAppendix() {
    var defs = [
      ['appendix-trading', 'Already trading — token exists', 'Their token already trades, so there is no launch left to farm. Implied value $1 is a placeholder, not a valuation; the real traded market cap is shown in each row.'],
      ['appendix-excluded', 'Excluded products — no token, but not a launch', 'They record no token, yet they are a wrapped, staked, bridged or versioned product of another protocol, so any launch would belong to the parent.'],
      ['appendix-unpriced', 'Token recorded, no market cap', 'DefiLlama carries a token but no market cap, so the radar cannot price a launch for them yet.'],
    ];
    $('appendix').innerHTML = defs.map(function (d) {
      var list = rows.filter(function (r) { return r.section === d[0]; });
      var sample = list.slice(0, 8).map(function (r) {
        return '<tr data-slug="' + esc(r.slug) + '"><td class="num">' + r.rank + '</td><td><b>' + esc(r.name) + '</b></td><td>' + esc(r.category || '—') + '</td><td class="num">' + money(r.tvl_usd) + '</td><td class="num">' + (r.mcap_usd === null ? '—' : money(r.mcap_usd)) + '</td></tr>';
      }).join('');
      return '<h3>' + esc(d[1]) + ' (' + list.length + ')</h3><p>' + esc(d[2]) + '</p>' +
        '<table><thead><tr><th>#</th><th>Protocol</th><th>Category</th><th>TVL</th><th>Traded mcap</th></tr></thead><tbody>' + sample + '</tbody></table>' +
        '<p>Showing the first 8 of ' + list.length + ' — the full list is in board.json.</p>';
    }).join('');
    var trs = document.querySelectorAll('#appendix tr[data-slug]');
    for (var i = 0; i < trs.length; i++) {
      trs[i].addEventListener('click', function () { location.hash = '#detail/' + this.getAttribute('data-slug'); });
    }
  }

  // ---- method ----------------------------------------------------------
  function renderMethod() {
    var m = meta.model;
    var bandRows = meta.odds_bands.map(function (b) {
      return '<tr><td>' + esc(b.age_years) + ' years</td><td class="num">' + b.n + '</td><td class="num">' + b.launched + '</td><td class="num">' + (b.rate * 100).toFixed(1) + '%</td></tr>';
    }).join('');
    $('method').innerHTML =
      '<h3>1. The question</h3><p>What would a protocol’s token be worth if its record stayed as it is, and what should a reader do to farm it before a launch? The board never predicts whether or when a token appears.</p>' +
      '<h3>2. The size model</h3><p>Fitted at run time from the ' + m.n_launched_fitted + ' protocols whose token already trades with a recorded market cap: <code>ln(mcap) = ' + m.a + ' + ' + m.b + ' × ln(TVL)</code>. ' +
      'Leave-one-out median miss is ' + m.loo_median_miss + '× against a ' + m.baseline_median_miss + '× baseline that uses one global median multiple, so size helps but explains little (R² = ' + m.r_squared + '). Growth was tested and dropped: its fitted coefficient is indistinguishable from zero.</p>' +
      '<h3>3. Launch odds by age</h3><p>Raw shares, computed from the snapshot at run time — the share of protocols in each age band whose token already trades:</p>' +
      '<table><thead><tr><th>Age band</th><th>Protocols</th><th>Launched</th><th>Odds</th></tr></thead><tbody>' + bandRows + '</tbody></table>' +
      '<p>Protocols with no listing date use the global launch rate of ' + (meta.global_launch_rate * 100).toFixed(1) + '%.</p>' +
      '<h3>4. Curator discount</h3><p>Protocols in the Risk Curators and Onchain Capital Allocator categories hold TVL nested inside other protocols, so the same dollar is counted twice. They are halved (0.5×) by category, never by name. ' + meta.curator_rows_main + ' rows on the focused board are discounted, and the dashboard marks them with a ring on the chart.</p>' +
      '<h3>5. Why the board is focused</h3><p>The main board holds only the ' + meta.main_rows + ' eligible pre-token protocols. In the earlier 758-row board the bottom was padded with $1 rows for protocols whose token already trades, which read as filler and buried the ranking. The 560 others are still present in board.json and in the appendices, with a stated reason each, so nothing is hidden to flatter the board. The model, the odds and the farm verdicts are unchanged from the 758-row version; only the presentation changed.</p>' +
      '<h3>6. Farm economics</h3><p>One farmer is assumed to capture 0.05% of a launch’s implied value, farming 12 weeks at 4 actions and 3 hours a week. Gas is priced by chain (Ethereum about $4.50 an action, Base about $0.12, Solana about $0.02). Break-even deposit is the deposit whose 8% yearly yield covers a week of gas. Verdicts: worth when implied value is at least $1M and net value above $200; marginal when net value is positive; low otherwise. On the focused board: ' + verdicts.worth + ' worth, ' + verdicts.marginal + ' marginal, ' + verdicts.low + ' low.</p>' +
      '<h3>7. Honest limits</h3><p>The fit explains little — a 3.40× median miss means most individual values are wrong by a factor of several, and the 80% band on each row says so. Age odds are shares of the past, not a forecast. The snapshot is one day, 14 November 2026, and a protocol listed as pre-token may in truth already have a token its record does not carry.</p>';
  }

  // ---- views and routing ----------------------------------------------
  function showView(v) {
    $('boardView').hidden = v !== 'board';
    $('detailView').hidden = v !== 'detail';
    $('appendixView').hidden = v !== 'appendix';
    $('methodView').hidden = v !== 'method';
    var btns = document.querySelectorAll('.views button');
    for (var i = 0; i < btns.length; i++) btns[i].classList.toggle('active', btns[i].getAttribute('data-view') === v || (v === 'detail' && btns[i].getAttribute('data-view') === 'board'));
  }
  function route() {
    var h = location.hash || '#board';
    if (h.indexOf('#detail/') === 0) { renderDetail(h.slice(8)); return; }
    if (h === '#method') { renderMethod(); showView('method'); return; }
    if (h === '#appendix') { renderAppendix(); showView('appendix'); return; }
    if (h === '#filtered') {
      $('fWatch').checked = true; $('fVerdict').value = 'worth';
      renderBoard(); showView('board'); return;
    }
    renderBoard(); showView('board');
  }
  document.querySelectorAll('.views button').forEach(function (b) {
    b.addEventListener('click', function () { location.hash = '#' + b.getAttribute('data-view'); });
  });
  document.querySelectorAll('#board th[data-sort]').forEach(function (th) {
    th.addEventListener('click', function () {
      var k = th.getAttribute('data-sort');
      if (sortKey === k) sortDir = -sortDir; else { sortKey = k; sortDir = 1; }
      document.querySelectorAll('#board th').forEach(function (t) { t.classList.remove('sorted'); });
      th.classList.add('sorted');
      renderBoard();
    });
  });
  ['q', 'fSection', 'fCategory', 'fChain', 'fVerdict', 'fWatch'].forEach(function (id) {
    $(id).addEventListener('input', renderBoard);
    $(id).addEventListener('change', renderBoard);
  });
  $('clearBtn').addEventListener('click', function () {
    $('q').value = ''; $('fSection').value = ''; $('fCategory').value = '';
    $('fChain').value = ''; $('fVerdict').value = ''; $('fWatch').checked = false;
    renderBoard();
  });
  $('backBtn').addEventListener('click', function () { location.hash = '#board'; });
  window.addEventListener('hashchange', route);
  renderCharts();
  route();
})();
