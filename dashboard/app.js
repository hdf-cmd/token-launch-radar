// Token Launch Radar dashboard v4. Plain DOM, no framework, no network:
// every figure comes from window.RADAR_DATA (zdata.js, written by main.ts).
// Routes: #/ board, #/p/<slug> detail, #/compare?a=<slug>&b=<slug>,
//         #/?q=..&cat=..&chain=..&min=..&wl=1&genuine=1&sort=..&dir=..&page=..
// Data rows are compact arrays from lib/model.ts dataScript:
// [rank, slug, name, catIdx, chainIdx[], tvl, change7d, ageDays, implied,
//  multiple, momentumAdj, ageAdj, chainAdj, dampening, compCount,
//  watchlistFlag, listedAt, productAdj, farmSteps[], planWeeks,
//  planBudgetUsd, planWeeklyMinutes, planRisk]
// Category rows: [name, compCount, median, multiple, usedGlobal, p25, p75]
// Health: [impliedDist, tradedMcapDist, valueBands, aboveTradedP75,
//  withinTradedIqr, sensP25[overlap, rank1Name, maxShift], sensP75[...]]
// Dist rows: [count, min, p25, median, p75, max]

(function () {
  'use strict';
  var D = window.RADAR_DATA;
  var view = document.getElementById('view');

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function commas(n) {
    var neg = n < 0; var s = String(Math.round(Math.abs(n))); var out = '';
    while (s.length > 3) { out = ',' + s.slice(-3) + out; s = s.slice(0, -3); }
    return (neg ? '-' : '') + s + out;
  }
  function usd(n) { return '$' + commas(n); }
  function usdShort(n) {
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e3) return '$' + (n / 1e3).toFixed(0) + 'K';
    return '$' + Math.round(n);
  }
  function pct(n) {
    if (n === null || n === undefined) return '<span class="flat">n/a</span>';
    var cls = n > 0.5 ? 'pos' : n < -0.5 ? 'neg' : 'flat';
    return '<span class="' + cls + '">' + (n > 0 ? '+' : '') + n.toFixed(1) + '%</span>';
  }
  function ageText(days) {
    if (days === null || days === undefined) return 'n/a';
    if (days >= 365) return (days / 365).toFixed(1) + ' yrs';
    if (days >= 30) return Math.round(days / 30) + ' mo';
    return days + ' d';
  }
  function catName(i) { return D.cats[i][0]; }
  function chainNames(r) { return r[4].map(function (i) { return D.chains[i]; }); }
  function isProduct(r) { return r[17] < 1; }

  var maxImplied = D.rows.length ? D.rows[0][8] : 1;
  var bySlug = {};
  D.rows.forEach(function (r) { bySlug[r[1]] = r; });

  // ---------------------------------------------------------- header/stats
  document.getElementById('meta').innerHTML =
    'Snapshot as of <b>' + esc(D.asof) + '</b> (UTC)<br>Source: DefiLlama protocol list, frozen<br>' +
    'Global median multiple <b>' + D.gmed.toFixed(2) + 'x</b>';
  var topCat = D.cats.slice().sort(function (a, b) { return b[3] - a[3]; })[0];
  document.getElementById('stats').innerHTML = [
    [commas(D.scanned), 'protocols scanned', 'every protocol at or above $5M TVL in the snapshot'],
    [commas(D.pre), 'pre-token ranked', 'every protocol that records no token is on the board'],
    [D.wl[0] + ' / ' + D.wl[1], 'watchlist covered', 'all 40 house-watchlist protocols ranked'],
    [usdShort(D.rows[0][8]), 'top implied value', esc(D.rows[0][2]) + ' leads the board'],
  ].map(function (s) {
    return '<div class="stat"><div class="n">' + s[0] + '</div><div class="l">' + s[1] + '</div><div class="d">' + s[2] + '</div></div>';
  }).join('');

  // ---------------------------------------------------------- model strip
  // The formula and its live parameters, on the first screen: the multiple
  // range actually in force, the adjustment bounds, and the separation
  // rule. Every number here is read from the data, not typed in.
  (function () {
    var inForce = D.cats.filter(function (c) { return c[1] >= 3; });
    var lo = Math.min.apply(null, inForce.map(function (c) { return c[3]; }));
    var hi = Math.max.apply(null, inForce.map(function (c) { return c[3]; }));
    var chips = [
      ['Implied value', 'TVL × category multiple × momentum × age × chains × dampening'],
      ['Category multiple', 'median mcap/TVL of traded peers, winsorized [0.02x, 10x], clamped [0.1x, 4x]; in force ' + lo.toFixed(2) + 'x–' + hi.toFixed(2) + 'x across ' + inForce.length + ' categories'],
      ['Momentum', '7-day TVL change on a tanh curve, −15%..+25%'],
      ['Age', 'time tracked with no token recorded, up to +12%'],
      ['Dampening', '(100M/TVL)^0.12 above $100M TVL; traded-token products ×0.08'],
      ['Separation', commas(D.trading) + ' already-trading protocols calibrate only; ' + commas(D.pre) + ' pre-token protocols are ranked'],
    ];
    document.getElementById('model-strip').innerHTML =
      '<div class="ms-head"><span class="ms-title">The model, on one line</span>' +
      '<span class="ms-eq">implied = TVL × multiple × momentum × age × chains × dampening</span>' +
      '<button type="button" class="ms-health" id="ms-health">Model health check ↓</button></div>' +
      '<div class="ms-grid">' + chips.map(function (c) {
        return '<div class="chip"><span class="chip-k">' + c[0] + '</span><span class="chip-v">' + c[1] + '</span></div>';
      }).join('') + '</div>';
    document.getElementById('ms-health').addEventListener('click', function () {
      document.getElementById('health').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  })();

  // ------------------------------------------------------- model health
  // Credibility panel: the board's implied values against the market
  // caps of protocols that already trade, a sensitivity re-ranking with
  // every multiple at its category p25/p75, and rank 1 worked in full.
  // All figures arrive precomputed in D.health (lib/model.ts); this
  // block only formats them.
  (function () {
    var H = D.health, imp = H[0], trd = H[1], bands = H[2];
    var bandLabels = ['under $10M', '$10M–$100M', '$100M–$1B', '$1B and up'];
    var bandMax = Math.max.apply(null, bands.concat([1]));
    var bandRows = bands.map(function (n, i) {
      var w = Math.round(100 * n / bandMax);
      return '<div class="band"><span class="band-l">' + bandLabels[i] + '</span><span class="band-bar"><i style="width:' + w + '%"></i></span><span class="band-n">' + n + ' protocols</span></div>';
    }).join('');
    function distRow(label, d) {
      return '<tr><td>' + label + '</td><td class="num">' + commas(d[0]) + '</td><td class="num">' + usdShort(d[1]) + '</td><td class="num">' + usdShort(d[2]) + '</td><td class="num"><b>' + usdShort(d[3]) + '</b></td><td class="num">' + usdShort(d[4]) + '</td><td class="num">' + usdShort(d[5]) + '</td></tr>';
    }
    var r1 = D.rows[0];
    var eq = [usd(r1[5]), r1[9].toFixed(2) + 'x', r1[10].toFixed(3) + 'x', r1[11].toFixed(3) + 'x', r1[12].toFixed(3) + 'x', r1[13].toFixed(3) + 'x'];
    if (isProduct(r1)) eq.push(r1[17].toFixed(2) + 'x');
    document.getElementById('health').innerHTML =
      '<h2>Model health check</h2>' +
      '<p class="lede">Does the board value pre-token protocols like the market values traded ones? The implied values below sit against the market caps of the ' + commas(trd[0]) + ' already-trading protocols that report one. <b>' + H[4] + ' of the ' + commas(imp[0]) + ' board rows</b> land inside the traded middle half (' + usdShort(trd[2]) + '–' + usdShort(trd[4]) + '), and <b>' + H[3] + '</b> sit above its top edge — the board is ambitious at the top, not detached from the traded field.</p>' +
      '<table><thead><tr><th>Distribution</th><th class="num">Count</th><th class="num">Min</th><th class="num">p25</th><th class="num">Median</th><th class="num">p75</th><th class="num">Max</th></tr></thead><tbody>' +
      distRow('Implied values (this board)', imp) + distRow('Market caps (already trading)', trd) +
      '</tbody></table>' +
      '<div class="health-grid"><div><h3>Board rows by implied value</h3>' + bandRows +
      '<p class="note">Most pre-token protocols are small: the median board row is worth ' + usdShort(imp[3]) + ' against a traded median market cap of ' + usdShort(trd[3]) + ', so the ranking\'s action is in its top decile, not its tail.</p></div>' +
      '<div><h3>Sensitivity: what if the multiples are wrong?</h3>' +
      '<p>Re-rank the whole board with every category multiple moved to the low (p25) and high (p75) ends of its traded peers\' middle half, all other factors held fixed:</p>' +
      '<table><tbody>' +
      '<tr><td>Multiples at p25</td><td class="num"><b>' + H[5][0] + ' / 10</b> of the top 10 survive</td><td class="num">largest move ' + H[5][2] + ' ranks</td></tr>' +
      '<tr><td>Multiples at p75</td><td class="num"><b>' + H[6][0] + ' / 10</b> of the top 10 survive</td><td class="num">largest move ' + H[6][2] + ' ranks</td></tr>' +
      '</tbody></table>' +
      '<p class="note">Rank 1 is <b>' + esc(H[5][1]) + '</b> under p25 multiples and <b>' + esc(H[6][1]) + '</b> under p75 multiples: the head of the board is stable, the middle of the top 10 is where a wrong multiple bites. Treat ranks 4–15 as a band, not an order.</p></div></div>' +
      '<h3>Rank 1, worked in full: ' + esc(r1[2]) + '</h3>' +
      '<p class="equation">' + eq.join(' <span class="op">×</span> ') + ' <span class="op">=</span> <b>' + usd(r1[8]) + '</b></p>' +
      '<p class="eq-labels">TVL × category multiple × momentum × age × chains × dampening' + (isProduct(r1) ? ' × traded-product discount' : '') + ' — every factor is on ' + esc(r1[2]) + '\'s detail page, with the traded peers behind its ' + r1[9].toFixed(2) + 'x multiple.</p>';
  })();

  // ------------------------------------------------------- category table
  (function () {
    var withComps = D.cats.filter(function (c) { return c[1] >= 3; }).sort(function (a, b) { return b[3] - a[3]; });
    var fallback = D.cats.filter(function (c) { return c[1] < 3; });
    var rows = withComps.map(function (c) {
      var iqr = (c[5] !== null && c[6] !== null) ? c[5].toFixed(2) + 'x–' + c[6].toFixed(2) + 'x' : 'n/a';
      return '<tr><td>' + esc(c[0]) + '</td><td class="num">' + c[1] + '</td><td class="num"><b>' + c[3].toFixed(2) + 'x</b></td><td class="num">' + iqr + '</td></tr>';
    }).join('');
    document.getElementById('cat-table').innerHTML =
      '<h3>Category multiples in force</h3><table><thead><tr><th>Category</th><th class="num">Traded comparables</th><th class="num">Multiple (median mcap/TVL)</th><th class="num">Middle half of ratios</th></tr></thead><tbody>' +
      rows + '</tbody></table><p class="note">The other ' + fallback.length + ' categories have fewer than 3 traded comparables in the snapshot, so they use the global median of ' +
      D.gmed.toFixed(2) + 'x. Highest multiple in force: ' + esc(topCat[0]) + ' at ' + topCat[3].toFixed(2) + 'x. The middle-half column shows how tightly each category\'s traded peers cluster around its median: a narrow band means the multiple is well supported, a wide one means treat it as rough.</p>';
  })();

  // ------------------------------------------------- already-trading panel
  (function () {
    var rows = D.live.map(function (l) {
      return '<tr><td><span class="pname">' + esc(l[0]) + '</span> <span class="sym">' + esc(l[1] || '') + '</span></td>' +
        '<td>' + esc(catName(l[2])) + '</td><td class="num">' + usdShort(l[3]) + '</td>' +
        '<td class="num">' + usdShort(l[4]) + '</td><td class="num"><b>' + l[5].toFixed(2) + 'x</b></td></tr>';
    }).join('');
    document.getElementById('live').innerHTML =
      '<h2>Already trading — comparables (not ranked)</h2>' +
      '<p class="lede">These protocols already have a token, so they are <b>not</b> on the pre-token board. They are shown because their market cap / TVL ratios calibrate the category multiples above. The ' +
      commas(D.trading) + ' already-trading protocols in the snapshot are separated from the ' + commas(D.pre) + ' pre-token protocols the board ranks.</p>' +
      '<table><thead><tr><th>Protocol</th><th>Category</th><th class="num">TVL</th><th class="num">Market cap</th><th class="num">Mcap / TVL</th></tr></thead><tbody>' +
      rows + '</tbody></table>';
  })();

  // --------------------------------------------------------------- routing
  function parseHash() {
    var h = window.location.hash || '#/';
    var q = h.indexOf('?');
    var path = q >= 0 ? h.slice(0, q) : h;
    var params = {};
    if (q >= 0) {
      h.slice(q + 1).split('&').forEach(function (kv) {
        var i = kv.indexOf('=');
        if (i > 0) params[decodeURIComponent(kv.slice(0, i))] = decodeURIComponent(kv.slice(i + 1));
      });
    }
    return { path: path, params: params };
  }
  function boardHash(state) {
    var parts = [];
    ['q', 'cat', 'chain', 'min', 'wl', 'genuine', 'sort', 'dir', 'page', 'cmp'].forEach(function (k) {
      if (state[k]) parts.push(k + '=' + encodeURIComponent(state[k]));
    });
    return '#/' + (parts.length ? '?' + parts.join('&') : '');
  }

  // ---------------------------------------------------------------- board
  var SORTS = {
    rank: function (a, b) { return a[0] - b[0]; },
    implied: function (a, b) { return b[8] - a[8]; },
    tvl: function (a, b) { return b[5] - a[5]; },
    chg: function (a, b) { return (b[6] === null ? -1e9 : b[6]) - (a[6] === null ? -1e9 : a[6]); },
    age: function (a, b) { return (b[7] === null ? -1 : b[7]) - (a[7] === null ? -1 : a[7]); },
    mult: function (a, b) { return b[9] - a[9] || a[0] - b[0]; },
  };
  var PAGE = 50;

  function renderBoard(p) {
    var state = {
      q: p.q || '', cat: p.cat || '', chain: p.chain || '', min: p.min || '',
      wl: p.wl || '', genuine: p.genuine || '', sort: p.sort || 'rank', dir: p.dir || '', page: p.page || '1',
      cmp: p.cmp || '',
    };
    var cmpSet = state.cmp ? state.cmp.split(',').filter(function (s) { return bySlug[s]; }).slice(0, 2) : [];
    var rows = D.rows.filter(function (r) {
      if (state.q && (r[2] + ' ' + r[1]).toLowerCase().indexOf(state.q.toLowerCase()) < 0) return false;
      if (state.cat && catName(r[3]) !== state.cat) return false;
      if (state.chain && chainNames(r).indexOf(state.chain) < 0) return false;
      if (state.min && r[5] < Number(state.min)) return false;
      if (state.wl && !r[15]) return false;
      if (state.genuine && isProduct(r)) return false;
      return true;
    });
    var cmp = SORTS[state.sort] || SORTS.rank;
    rows = rows.slice().sort(cmp);
    if (state.dir === 'asc') rows.reverse();
    var page = Math.max(1, Math.min(Math.ceil(rows.length / PAGE) || 1, Number(state.page) || 1));
    var pageRows = rows.slice((page - 1) * PAGE, page * PAGE);

    var catOpts = '<option value="">All categories</option>' + D.cats.map(function (c) {
      return '<option' + (state.cat === c[0] ? ' selected' : '') + '>' + esc(c[0]) + '</option>';
    }).join('');
    var chainOpts = '<option value="">All chains</option>' + D.chains.slice().sort().map(function (c) {
      return '<option' + (state.chain === c ? ' selected' : '') + '>' + esc(c) + '</option>';
    }).join('');
    var minOpts = [['', 'Any TVL'], ['50000000', 'TVL ≥ $50M'], ['100000000', 'TVL ≥ $100M'], ['500000000', 'TVL ≥ $500M'], ['1000000000', 'TVL ≥ $1B']].map(function (o) {
      return '<option value="' + o[0] + '"' + (state.min === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
    }).join('');

    function th(key, label, num) {
      var active = state.sort === key;
      var arr = active ? ' <span class="arr">' + (state.dir === 'asc' ? '▲' : '▼') + '</span>' : '';
      return '<th class="sortable' + (num ? ' num' : '') + '" data-sort="' + key + '">' + label + arr + '</th>';
    }

    var body = pageRows.map(function (r) {
      var tags = (r[15] ? '<span class="tag wl">Watchlist</span>' : '') + (isProduct(r) ? '<span class="tag prod">Traded product</span>' : '');
      var w = Math.max(2, Math.round(100 * Math.log10(r[8] + 1) / Math.log10(maxImplied + 1)));
      var medal = r[0] <= 3 ? ' medal m' + r[0] : '';
      var checked = cmpSet.indexOf(r[1]) >= 0 ? ' checked' : '';
      return '<tr class="row" data-slug="' + esc(r[1]) + '">' +
        '<td class="cmp-cell"><input type="checkbox" class="cmp-box" data-slug="' + esc(r[1]) + '" aria-label="Compare ' + esc(r[2]) + '"' + checked + '></td>' +
        '<td class="rank' + medal + '">' + r[0] + '</td>' +
        '<td><span class="pname">' + esc(r[2]) + '</span>' + tags + '<div class="pslug">' + esc(r[1]) + '</div></td>' +
        '<td>' + esc(catName(r[3])) + '<div class="chains">' + esc(chainNames(r).slice(0, 3).join(', ')) + (r[4].length > 3 ? ' +' + (r[4].length - 3) : '') + '</div></td>' +
        '<td class="num">' + usdShort(r[5]) + '</td>' +
        '<td class="num">' + pct(r[6]) + '</td>' +
        '<td class="num">' + ageText(r[7]) + '</td>' +
        '<td class="num">' + r[9].toFixed(2) + 'x</td>' +
        '<td class="num"><span class="implied">' + usdShort(r[8]) + '</span><div class="bar"><i style="width:' + w + '%"></i></div><div class="planline">farm plan ≤ ' + usdShort(r[20]) + ' · ' + r[19] + ' wks</div></td></tr>';
    }).join('');

    var cmpBar = cmpSet.length
      ? '<div class="cmp-bar"><span>Compare: <b>' + cmpSet.map(function (s) { return esc(bySlug[s][2]); }).join('</b> vs <b>') + '</b>' +
        (cmpSet.length === 2 ? '' : ' — tick one more row') + '</span>' +
        (cmpSet.length === 2 ? '<a class="btn" href="#/compare?a=' + encodeURIComponent(cmpSet[0]) + '&b=' + encodeURIComponent(cmpSet[1]) + '">Compare side by side →</a>' : '') +
        '<button type="button" class="btn ghost" id="cmp-clear">Clear</button></div>'
      : '';

    view.innerHTML =
      '<section class="panel"><div class="board-head"><h2>Pre-token radar</h2>' +
      '<div class="filters">' +
      '<input type="search" id="f-q" placeholder="Search protocol… ( / )" value="' + esc(state.q) + '">' +
      '<select id="f-cat">' + catOpts + '</select><select id="f-chain">' + chainOpts + '</select><select id="f-min">' + minOpts + '</select>' +
      '<label class="chk"><input type="checkbox" id="f-wl"' + (state.wl ? ' checked' : '') + '> Watchlist only</label>' +
      '<label class="chk"><input type="checkbox" id="f-genuine"' + (state.genuine ? ' checked' : '') + '> Genuine pre-token only</label>' +
      '<button type="button" class="btn" id="csv-btn">Export CSV (' + commas(rows.length) + ' rows)</button>' +
      '</div></div>' + cmpBar +
      '<p class="count">Showing <b>' + commas(pageRows.length) + '</b> of <b>' + commas(rows.length) + '</b> matching protocols (board holds ' + commas(D.rows.length) + ' pre-token rows, watchlist ' + D.wl[0] + '/' + D.wl[1] + ' covered). Click a row for its model breakdown and farm plan; tick two compare boxes to set protocols side by side. Click a column header to sort.<br>Implied value = TVL × category multiple (median mcap/TVL of traded peers) × momentum × age × chain breadth × TVL dampening — full method and health check below the board.</p>' +
      '<table><thead><tr><th aria-label="Compare"></th>' + th('rank', 'Rank') + '<th>Protocol</th><th>Category / chains</th>' + th('tvl', 'TVL', 1) + th('chg', '7d', 1) + th('age', 'No-token age', 1) + th('mult', 'Multiple', 1) + th('implied', 'Implied value', 1) + '</tr></thead><tbody>' +
      (body || '<tr><td colspan="9">No protocols match these filters.</td></tr>') + '</tbody></table>' +
      '<div class="pager"><button id="pg-prev"' + (page <= 1 ? ' disabled' : '') + '>← Prev</button><span>Page ' + page + ' of ' + Math.max(1, Math.ceil(rows.length / PAGE)) + '</span><button id="pg-next"' + (page * PAGE >= rows.length ? ' disabled' : '') + '>Next →</button></div>' +
      '</section>';

    function go(patch) {
      var next = Object.assign({}, state, patch);
      if (!patch.page) next.page = '1';
      window.location.hash = boardHash(next);
    }
    document.getElementById('f-q').addEventListener('input', function (e) { go({ q: e.target.value }); });
    document.getElementById('f-cat').addEventListener('change', function (e) { go({ cat: e.target.value }); });
    document.getElementById('f-chain').addEventListener('change', function (e) { go({ chain: e.target.value }); });
    document.getElementById('f-min').addEventListener('change', function (e) { go({ min: e.target.value }); });
    document.getElementById('f-wl').addEventListener('change', function (e) { go({ wl: e.target.checked ? '1' : '' }); });
    document.getElementById('f-genuine').addEventListener('change', function (e) { go({ genuine: e.target.checked ? '1' : '' }); });
    Array.prototype.forEach.call(view.querySelectorAll('th.sortable'), function (el) {
      el.addEventListener('click', function () {
        var k = el.getAttribute('data-sort');
        go({ sort: k, dir: state.sort === k && state.dir !== 'asc' ? 'asc' : '' });
      });
    });
    Array.prototype.forEach.call(view.querySelectorAll('tr.row'), function (el) {
      el.addEventListener('click', function () { window.location.hash = '#/p/' + el.getAttribute('data-slug'); });
    });
    Array.prototype.forEach.call(view.querySelectorAll('.cmp-box'), function (el) {
      el.addEventListener('click', function (e) { e.stopPropagation(); });
      el.addEventListener('change', function () {
        var slug = el.getAttribute('data-slug');
        var next = cmpSet.slice();
        var at = next.indexOf(slug);
        if (el.checked && at < 0) { next.push(slug); if (next.length > 2) next.shift(); }
        if (!el.checked && at >= 0) next.splice(at, 1);
        go({ cmp: next.join(','), page: state.page });
      });
    });
    var cmpClear = document.getElementById('cmp-clear');
    if (cmpClear) cmpClear.addEventListener('click', function () { go({ cmp: '', page: state.page }); });
    document.getElementById('csv-btn').addEventListener('click', function () {
      function cell(v) {
        var s = String(v === null || v === undefined ? '' : v);
        return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
      }
      var lines = ['rank,slug,name,category,chains,tvl_usd,change_7d_pct,age_days,implied_value_usd,multiple,momentum_adj,age_adj,chain_adj,tvl_dampening,watchlist,traded_product,plan_budget_usd,plan_weeks,plan_weekly_minutes,main_risk'];
      rows.forEach(function (r) {
        lines.push([r[0], r[1], r[2], catName(r[3]), chainNames(r).join('; '), r[5], r[6], r[7], r[8], r[9], r[10], r[11], r[12], r[13], r[15] ? 'yes' : 'no', isProduct(r) ? 'yes' : 'no', r[20], r[19], r[21], r[22]].map(cell).join(','));
      });
      var blob = new Blob([lines.join('\n') + '\n'], { type: 'text/csv' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'token-radar-board.csv';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    });
    var prev = document.getElementById('pg-prev'), next = document.getElementById('pg-next');
    if (prev) prev.addEventListener('click', function () { go({ page: String(page - 1) }); });
    if (next) next.addEventListener('click', function () { go({ page: String(page + 1) }); });
  }

  // --------------------------------------------------------------- detail
  function renderDetail(slug) {
    var r = bySlug[slug];
    if (!r) { view.innerHTML = '<section class="panel"><p>Unknown protocol. <a href="#/">Back to the board</a></p></section>'; return; }
    var cat = D.cats[r[3]];
    var multNote = cat[4]
      ? 'global median (only ' + cat[1] + ' traded comparable' + (cat[1] === 1 ? '' : 's') + ' in ' + esc(cat[0]) + ', under the 3-comp minimum)'
      : 'median of ' + cat[1] + ' traded ' + esc(cat[0]) + ' comparables (category median ' + (cat[2] === null ? 'n/a' : cat[2].toFixed(2) + 'x') + ')';
    var prodRow = isProduct(r)
      ? '<tr><td>× Traded-product discount</td><td class="num">' + r[17].toFixed(2) + 'x</td><td>wrapped/staked/bridged/exchange product of a token that already trades; only residual governance value counted</td></tr>'
      : '';
    var eqParts = [usd(r[5]), r[9].toFixed(2) + 'x', r[10].toFixed(3) + 'x', r[11].toFixed(3) + 'x', r[12].toFixed(3) + 'x', r[13].toFixed(3) + 'x'];
    if (isProduct(r)) eqParts.push(r[17].toFixed(2) + 'x');
    var equation = '<p class="equation">' + eqParts.join(' <span class="op">×</span> ') + ' <span class="op">=</span> <b>' + usd(r[8]) + '</b></p>' +
      '<p class="eq-labels">TVL × category multiple × momentum × age × chains × dampening' + (isProduct(r) ? ' × traded-product discount' : '') + '</p>';
    var breakdown =
      equation +
      '<table class="breakdown"><tbody>' +
      '<tr><td>TVL (snapshot)</td><td class="num">' + usd(r[5]) + '</td><td>capital locked at the snapshot date</td></tr>' +
      '<tr><td>× Category multiple</td><td class="num">' + r[9].toFixed(2) + 'x</td><td>' + multNote + '</td></tr>' +
      '<tr><td>× Momentum (7-day)</td><td class="num">' + r[10].toFixed(3) + 'x</td><td>7-day TVL change ' + (r[6] === null ? 'not reported' : (r[6] > 0 ? '+' : '') + r[6].toFixed(1) + '%') + ' on a tanh curve bounded to −15%..+25%</td></tr>' +
      '<tr><td>× Age premium</td><td class="num">' + r[11].toFixed(3) + 'x</td><td>' + (r[7] === null ? 'listing date not reported' : r[7] + ' days tracked with no token recorded') + ', capped at +12%</td></tr>' +
      '<tr><td>× Chain breadth</td><td class="num">' + r[12].toFixed(3) + 'x</td><td>' + r[4].length + ' chain' + (r[4].length === 1 ? '' : 's') + ', +1.5% per extra chain</td></tr>' +
      '<tr><td>× TVL dampening</td><td class="num">' + r[13].toFixed(3) + 'x</td><td>' + (r[5] > 1e8 ? '(100M/TVL)^0.12 above $100M TVL' : 'no dampening at or below $100M TVL') + '</td></tr>' +
      prodRow +
      '<tr class="total"><td>= Implied value (rank #' + r[0] + ')</td><td class="num">' + usd(r[8]) + '</td><td>TVL × multiple × adjustments, whole dollars</td></tr>' +
      '</tbody></table>';

    var compsList = D.liveCat[String(r[3])] || [];
    var comps = compsList.map(function (l) {
      return '<tr><td>' + esc(l[0]) + ' <span class="sym">' + esc(l[1] || '') + '</span></td><td class="num">' + usdShort(l[2]) + '</td><td class="num">' + usdShort(l[3]) + '</td><td class="num"><b>' + l[4].toFixed(2) + 'x</b></td></tr>';
    }).join('');
    var iqrText = (cat[5] !== null && cat[6] !== null)
      ? ' The middle half of this category\'s traded ratios runs ' + cat[5].toFixed(2) + 'x–' + cat[6].toFixed(2) + 'x around the ' + r[9].toFixed(2) + 'x median.'
      : '';
    var medianRow = cat[4] ? '' :
      '<tr class="median-row"><td colspan="3">Category median used for this protocol (' + cat[1] + ' traded comparables)</td><td class="num">' + r[9].toFixed(2) + 'x</td></tr>';
    var compNote = cat[4]
      ? 'Shown for context: with fewer than 3 traded comparables in this category, the multiple above is the global median of ' + D.gmed.toFixed(2) + 'x, not this row\'s ratio. Comparables are never ranked.'
      : 'These already-trading protocols set the ' + r[9].toFixed(2) + 'x multiple used above (their median mcap/TVL); they are not ranked.' + iqrText;
    var compHtml = comps
      ? '<h3>Traded comparables in ' + esc(cat[0]) + '</h3><table><thead><tr><th>Protocol</th><th class="num">TVL</th><th class="num">Market cap</th><th class="num">Mcap/TVL</th></tr></thead><tbody>' + comps + medianRow + '</tbody></table><p class="note">' + compNote + '</p>'
      : '<h3>Traded comparables</h3><p class="note">' + esc(cat[0]) + ' has fewer than 3 traded comparables in the snapshot, so this protocol uses the global median multiple of ' + D.gmed.toFixed(2) + 'x drawn from all traded protocols.</p>';

    var steps = r[18].map(function (s, i) {
      return '<li><label><input type="checkbox" id="step-' + i + '">' + esc(s) + '</label></li>';
    }).join('');
    var tags = (r[15] ? '<span class="tag wl">Watchlist</span>' : '') + (isProduct(r) ? '<span class="tag prod">Traded product</span>' : '');

    var planGlance =
      '<div class="plan-glance">' +
      '<span class="pg"><b>' + usd(r[20]) + '</b> all-in cost cap</span>' +
      '<span class="pg"><b>' + r[19] + ' weeks</b> horizon</span>' +
      '<span class="pg"><b>' + r[21] + ' min</b> a week</span>' +
      '<span class="pg"><b>' + r[18].length + ' steps</b>, each costed</span>' +
      '<span class="pg risk"><b>Main risk:</b> ' + esc(r[22]) + '</span>' +
      '</div>';
    var cmpOpts = D.rows.filter(function (x) { return x[1] !== r[1]; }).map(function (x) {
      return '<option value="' + esc(x[1]) + '">#' + x[0] + ' ' + esc(x[2]) + '</option>';
    }).join('');
    view.innerHTML =
      '<a class="back" href="#/">← Back to the pre-token radar</a>' +
      '<section class="panel"><div class="detail-head"><h2>' + esc(r[2]) + '</h2>' + tags +
      '<div class="big"><div class="v">' + usd(r[8]) + '</div><div class="l">Implied value · rank #' + r[0] + ' of ' + commas(D.rows.length) + '</div></div></div>' +
      '<p class="facts">' + esc(cat[0]) + ' · ' + esc(chainNames(r).join(', ')) + ' · TVL ' + usd(r[5]) + ' · 7-day ' + (r[6] === null ? 'n/a' : (r[6] > 0 ? '+' : '') + r[6].toFixed(1) + '%') +
      ' · tracked since ' + esc(r[16] || 'n/a') + ' (' + ageText(r[7]) + ' with no token recorded)' + (r[15] ? ' · on the 40-protocol watchlist' : '') + '</p>' +
      '<div class="detail-grid"><div><h3>Model breakdown</h3>' + breakdown + compHtml + '</div>' +
      '<div><h3>Farm plan checklist</h3>' + planGlance + '<ol class="farm">' + steps + '</ol><p class="note">Capital is scaled to this protocol\'s TVL band and bent by its own 7-day move and tracked age; every step names its dollar cost and its time, and the plan ends with numeric exit triggers. A research checklist, not financial advice.</p>' +
      '<div class="cmp-pick"><label>Compare with <select id="cmp-with">' + cmpOpts + '</select></label> <button type="button" class="btn" id="cmp-go">Compare →</button></div></div></div></section>';
    document.getElementById('cmp-go').addEventListener('click', function () {
      window.location.hash = '#/compare?a=' + encodeURIComponent(r[1]) + '&b=' + encodeURIComponent(document.getElementById('cmp-with').value);
    });
    window.scrollTo(0, 0);
  }

  // -------------------------------------------------------------- compare
  function renderCompare(p) {
    var a = bySlug[p.a || ''], b = bySlug[p.b || ''];
    if (!a || !b || a === b) {
      view.innerHTML = '<section class="panel"><p>Pick two different protocols to compare. <a href="#/">Back to the board</a></p></section>';
      return;
    }
    function factorRow(label, va, vb, note) {
      return '<tr><td>' + label + '</td><td class="num">' + va + '</td><td class="num">' + vb + '</td><td>' + note + '</td></tr>';
    }
    function head(r) {
      var tags = (r[15] ? '<span class="tag wl">Watchlist</span>' : '') + (isProduct(r) ? '<span class="tag prod">Traded product</span>' : '');
      return '<div class="cmp-head"><div class="cmp-rank">#' + r[0] + '</div><h3><a href="#/p/' + esc(r[1]) + '">' + esc(r[2]) + '</a></h3>' + tags +
        '<div class="cmp-val">' + usd(r[8]) + '</div><div class="cmp-sub">implied value · ' + esc(catName(r[3])) + ' · ' + esc(chainNames(r).join(', ')) + '</div></div>';
    }
    var maxV = Math.max(a[8], b[8]);
    function bar(r) {
      var w = Math.max(2, Math.round(100 * Math.log10(r[8] + 1) / Math.log10(maxV + 1)));
      return '<div class="bar big"><i style="width:' + w + '%"></i></div>';
    }
    var ratio = (Math.max(a[8], b[8]) / Math.min(a[8], b[8])).toFixed(2);
    var leader = a[8] >= b[8] ? a : b;
    var trailer = leader === a ? b : a;
    var table =
      '<table class="breakdown"><thead><tr><th>Factor</th><th class="num">' + esc(a[2]) + '</th><th class="num">' + esc(b[2]) + '</th><th>Reading</th></tr></thead><tbody>' +
      factorRow('TVL (snapshot)', usd(a[5]), usd(b[5]), 'capital locked at the snapshot date') +
      factorRow('× Category multiple', a[9].toFixed(2) + 'x', b[9].toFixed(2) + 'x', 'median mcap/TVL of traded peers in each category') +
      factorRow('× Momentum (7-day)', a[10].toFixed(3) + 'x', b[10].toFixed(3) + 'x', '7-day TVL change ' + (a[6] === null ? 'n/a' : (a[6] > 0 ? '+' : '') + a[6].toFixed(1) + '%') + ' vs ' + (b[6] === null ? 'n/a' : (b[6] > 0 ? '+' : '') + b[6].toFixed(1) + '%')) +
      factorRow('× Age premium', a[11].toFixed(3) + 'x', b[11].toFixed(3) + 'x', ageText(a[7]) + ' vs ' + ageText(b[7]) + ' tracked with no token recorded') +
      factorRow('× Chain breadth', a[12].toFixed(3) + 'x', b[12].toFixed(3) + 'x', a[4].length + ' vs ' + b[4].length + ' chains') +
      factorRow('× TVL dampening', a[13].toFixed(3) + 'x', b[13].toFixed(3) + 'x', '(100M/TVL)^0.12 above $100M TVL') +
      (isProduct(a) || isProduct(b) ? factorRow('× Traded-product discount', a[17].toFixed(2) + 'x', b[17].toFixed(2) + 'x', 'products of traded tokens count residual value only') : '') +
      '<tr class="total"><td>= Implied value</td><td class="num">' + usd(a[8]) + '</td><td class="num">' + usd(b[8]) + '</td><td>' + esc(leader[2]) + ' leads by ' + ratio + 'x</td></tr>' +
      '</tbody></table>';
    function planCol(r) {
      return '<div class="cmp-plan"><h4>' + esc(r[2]) + ' — farm plan</h4>' +
        '<div class="plan-glance"><span class="pg"><b>' + usd(r[20]) + '</b> all-in cost cap</span>' +
        '<span class="pg"><b>' + r[19] + ' weeks</b></span><span class="pg"><b>' + r[21] + ' min</b> a week</span>' +
        '<span class="pg risk"><b>Main risk:</b> ' + esc(r[22]) + '</span></div>' +
        '<ol class="farm">' + r[18].map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol></div>';
    }
    view.innerHTML =
      '<a class="back" href="#/">← Back to the pre-token radar</a>' +
      '<section class="panel"><h2>Side by side</h2>' +
      '<div class="cmp-grid">' + head(a) + head(b) + '</div>' +
      '<div class="cmp-bars"><div>' + bar(a) + '<span>' + esc(a[2]) + ' · ' + usdShort(a[8]) + '</span></div><div>' + bar(b) + '<span>' + esc(b[2]) + ' · ' + usdShort(b[8]) + '</span></div></div>' +
      '<p class="note">' + esc(leader[2]) + ' (#' + leader[0] + ') is valued ' + ratio + 'x ' + esc(trailer[2]) + ' (#' + trailer[0] + '). The factor table shows where the gap comes from — TVL first, then the category multiple each protocol\'s traded peers set. Farming ' + esc(a[2]) + ' caps at ' + usd(a[20]) + ' over ' + a[19] + ' weeks; ' + esc(b[2]) + ' caps at ' + usd(b[20]) + ' over ' + b[19] + ' weeks. Both plans end with numeric exit triggers.</p>' +
      table +
      '<div class="cmp-plans">' + planCol(a) + planCol(b) + '</div></section>';
    window.scrollTo(0, 0);
  }

  // ----------------------------------------------------------------- boot
  function render() {
    var h = parseHash();
    var detail = h.path.indexOf('#/p/') === 0;
    var compare = h.path === '#/compare';
    document.body.classList.toggle('detail-mode', detail || compare);
    if (detail) renderDetail(decodeURIComponent(h.path.slice(4)));
    else if (compare) renderCompare(h.params);
    else renderBoard(h.params);
  }
  window.addEventListener('hashchange', render);
  document.addEventListener('keydown', function (e) {
    var tag = (e.target && e.target.tagName) || '';
    var typing = tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA';
    if (e.key === '/' && !typing) {
      var q = document.getElementById('f-q');
      if (q) { e.preventDefault(); q.focus(); q.select(); }
    } else if (e.key === 'Escape') {
      var h = parseHash();
      if (h.path !== '#/' && h.path !== '#') window.location.hash = '#/';
    }
  });
  render();
})();
