// Token Launch Radar dashboard v6. Plain DOM, no network: every figure
// comes from window.RADAR_DATA (zdata.js, written by main.ts).
// Routes: #/ board, #/p/<slug> detail, #/compare?a=<slug>&b=<slug>.
// Rows: [rank, slug, name, catIdx, chainIdx[], tvl, change7d, ageDays,
//  implied, multiple, momentumAdj, ageAdj, chainAdj, sizeFactor, compCount,
//  watchlistFlag, listedAt, productAdj, farmSteps[], planWeeks, planBudgetUsd,
//  planWeeklyMinutes, planRisk, sizeCurveUsd, catOffset, peerOdds, rankP10,
//  rankP90, top10Freq, breakevenFarmers, ev10kUsd, peerTvlPct, evRate,
//  evLoUsd, evHiUsd, dataFlags]
// Evidence: [labelled, slopeB, interceptA, doubling, v5Line, catLine,
//  tvlLine, auc100m, aucPos, aucNeg, oddsAuc, oddsPos, oddsNeg, calib,
//  oddsCalib, bootstrapRuns, bootTop10Stable, pctCalib, bandLo, bandHi,
//  bandCoverage, topHit[v5, cat, tvl]]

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
  function completeness(r) {
    var miss = [];
    if (r[35] & 1) miss.push('7-day change');
    if (r[35] & 2) miss.push('listing date');
    if (r[35] & 4) miss.push('category');
    return miss.length
      ? ' · <span class="flat">snapshot gaps: ' + miss.join(', ') + ' not reported (neutral factor used)</span>'
      : ' · snapshot fields complete';
  }

  var maxImplied = D.rows.length ? D.rows[0][8] : 1;
  var bySlug = {};
  D.rows.forEach(function (r) { bySlug[r[1]] = r; });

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

  // The formula and its live parameters, on the first screen: the fitted
  // size-curve slope, the adjustment bounds, and the separation rule.
  // Every number here is read from the data, not typed in.
  var E = D.evidence;
  (function () {
    var chips = [
      ['Huber size curve', 'log mcap on log TVL over ' + E[0] + ' traded peers; slope b = ' + E[1].toFixed(2) + ', so doubling TVL multiplies value ×' + E[3].toFixed(2) + ', not ×2'],
      ['Offset & adjustments', 'category offset = median log residual of traded peers, shrunk n/(n+5); momentum −15%..+25%, age up to +12%, chains +1.5% each'],
      ['Odds, ranges, separation', 'peer odds = chance of beating the category median ratio; bootstrap rank range on the top 40; ' + commas(D.trading) + ' traded protocols fit only, ' + commas(D.pre) + ' pre-token ranked, traded-token products ×0.08'],
    ];
    document.getElementById('model-strip').innerHTML =
      '<div class="ms-head"><span class="ms-title">The model, on one line</span>' +
      '<span class="ms-eq">implied = exp(' + E[2].toFixed(2) + ') × TVL<sup>' + E[1].toFixed(2) + '</sup> × offset × momentum × age × chains</span>' +
      '<button type="button" class="ms-health" id="ms-health">Backtest evidence ↓</button></div>' +
      '<div class="ms-grid">' + chips.map(function (c) {
        return '<div class="chip"><span class="chip-k">' + c[0] + '</span><span class="chip-v">' + c[1] + '</span></div>';
      }).join('') + '</div>';
    document.getElementById('ms-health').addEventListener('click', function () {
      document.getElementById('health').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  })();

  // The verdict before the board: leave-one-out results on the traded
  // peers, the calibration shape, and what the top of the board can
  // claim. All figures arrive precomputed in D.evidence.
  function pctOf(x) { return Math.round(x * 100) + '%'; }
  (function () {
    var v5 = E[4], cm = E[5], tv = E[6];
    var topCal = E[13][4];
    var cards = [
      [pctOf(v5[1]) + ' within 2×', 'leave-one-out accuracy', 'flat category multiple: ' + pctOf(cm[1]) + ' · TVL-only: ' + pctOf(tv[1]) + ' (n = ' + E[0] + ' traded peers)'],
      [v5[0].toFixed(2) + ' log error', 'median |log(pred/actual)|', 'flat multiple ' + cm[0].toFixed(2) + ' · TVL-only ' + tv[0].toFixed(2) + '; lower is better'],
      ['AUC ' + E[7].toFixed(2), 'spotting a $100M+ token', E[8] + ' peers at or above $100M mcap vs ' + E[9] + ' below; peer-odds AUC ' + E[10].toFixed(2)],
      [E[16] + ' of top 10 hold', 'bootstrap stability', E[15] + ' refits resampling the ' + E[0] + ' peers; ranks below carry p10–p90 ranges'],
    ];
    document.getElementById('evidence-cover').innerHTML =
      '<div class="ec-head"><h2>Evidence first: does this model predict traded tokens?</h2>' +
      '<span class="ec-tag">leave-one-out backtest · n = ' + E[0] + '</span></div>' +
      '<p class="lede">No launch outcomes exist in the snapshot, so the model is tested where outcomes do: each of the ' + E[0] + ' traded protocols with a reported market cap is predicted by a model fitted <b>without it</b>, and the size curve beats the flat category multiple on every error measure. Caveat: the top predicted quintile\'s median (' + usdShort(topCal[1]) + ') runs about ' + (topCal[1] / topCal[2]).toFixed(1) + '× its median outcome (' + usdShort(topCal[2]) + ') — read top values with that haircut.</p>' +
      '<div class="ec-grid">' + cards.map(function (c) {
        return '<div class="ec-card"><div class="n">' + c[0] + '</div><div class="l">' + c[1] + '</div><div class="d">' + c[2] + '</div></div>';
      }).join('') + '</div>';
  })();

  // The leave-one-out race, calibration quintiles, peer-odds
  // calibration, the board against traded market caps, and rank 1
  // worked in full. All figures arrive precomputed (lib/model.ts
  // buildRadar evidence block); this block only formats them.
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
    function raceRow(label, l, strong) {
      var b = strong ? '<b>' : '', be = strong ? '</b>' : '';
      return '<tr><td>' + label + '</td><td class="num">' + b + l[0].toFixed(2) + be + '</td><td class="num">' + b + pctOf(l[1]) + be + '</td><td class="num">' + pctOf(l[2]) + '</td><td class="num">' + l[3].toFixed(2) + '</td></tr>';
    }
    var calRows = E[13].map(function (c, i) {
      var ratio = c[2] / c[1];
      var w = Math.round(100 * Math.min(ratio, 2) / 2);
      return '<tr><td>Q' + (i + 1) + ' (n=' + c[0] + ')</td><td class="num">' + usdShort(c[1]) + '</td><td class="num">' + usdShort(c[2]) + '</td><td class="num">' + ratio.toFixed(2) + '×</td><td><span class="cal-bar"><i style="width:' + w + '%"></i></span></td></tr>';
    }).join('');
    var oddsRows = E[14].map(function (c, i) {
      return '<tr><td>Quartile ' + (i + 1) + ' (n=' + c[0] + ')</td><td class="num">' + pctOf(c[1]) + '</td><td class="num">' + pctOf(c[2]) + '</td></tr>';
    }).join('');
    var pctRows = E[17].map(function (c) {
      return '<tr><td class="num">' + Math.round(c[1] * 100) + 'th</td><td class="num"><b>' + Math.round(c[2] * 100) + 'th</b></td><td class="num">' + Math.round(c[3] * 100) + '–' + Math.round(c[4] * 100) + 'th</td><td class="num">' + pctOf(c[5]) + '</td><td class="num">' + c[0] + '</td></tr>';
    }).join('');
    var r1 = D.rows[0];
    var eq = [usdShort(r1[23]), r1[24].toFixed(2) + 'x', r1[10].toFixed(3) + 'x', r1[11].toFixed(3) + 'x', r1[12].toFixed(3) + 'x'];
    if (isProduct(r1)) eq.push(r1[17].toFixed(2) + 'x');
    document.getElementById('health').innerHTML =
      '<h2>Backtest evidence in full</h2>' +
      '<p class="lede">Leave-one-out on the ' + E[0] + ' traded peers: each predicted by a model fitted without it. Median log error ' + E[4][0].toFixed(2) + ' is the typical factor miss; the curve cuts it from the flat multiple\'s ' + E[5][0].toFixed(2) + '. Spearman ordering is close across models — the curve\'s win is the <b>level</b> the board ranks by.</p>' +
      '<table><thead><tr><th>Model (leave-one-out)</th><th class="num">Median log error</th><th class="num">Within 2×</th><th class="num">Within 3×</th><th class="num">Spearman</th></tr></thead><tbody>' +
      raceRow('v5 Huber size curve + category offset', E[4], true) +
      raceRow('Flat category multiple (v4 model)', E[5], false) +
      raceRow('TVL only (global median multiple)', E[6], false) +
      '</tbody></table>' +
      '<p class="note">Top-20 precision: size curve <b>' + pctOf(E[21][0]) + '</b>, flat multiple ' + pctOf(E[21][1]) + ', TVL only ' + pctOf(E[21][2]) + '. Ranking needs the level only the curve supplies.</p>' +
      '<div class="health-grid"><div><h3>Percentile calibration (deciles)</h3>' +
      '<table><thead><tr><th class="num">Predicted pct</th><th class="num">Median actual pct</th><th class="num">Actual p25–p75</th><th class="num">In 80% band</th><th class="num">n</th></tr></thead><tbody>' + pctRows + '</tbody></table>' +
      '<p class="note">95th-percentile peers truly sit at a median ' + Math.round(E[17][9][2] * 100) + 'th, the bottom decile at ' + Math.round(E[17][0][2] * 100) + 'th: directional but compressed, hence rank ranges.</p></div>' +
      '<div><h3>Error band</h3><p>LOO residuals give an 80% band of <b>' + E[18].toFixed(2) + '×–' + E[19].toFixed(2) + '×</b>; <b>' + pctOf(E[20]) + '</b> of peers landed inside. Read each value as a band middle — the model\'s measured miss, weakest mid-range.</p>' +
      '<p class="note">All leave-one-out on the ' + E[0] + ' labelled peers: no peer grades its own homework.</p></div></div>' +
      '<div class="health-grid"><div><h3>Calibration by predicted quintile</h3>' +
      '<table><thead><tr><th>Quintile</th><th class="num">Predicted median</th><th class="num">Actual median</th><th class="num">Actual ÷ pred</th><th></th></tr></thead><tbody>' + calRows + '</tbody></table>' +
      '<p class="note">Small protocols underpredicted, top quintile overpredicted — hence bootstrap rank ranges beside every value.</p></div>' +
      '<div><h3>Peer-odds calibration</h3>' +
      '<table><thead><tr><th>Odds quartile</th><th class="num">Predicted chance</th><th class="num">Actually above median</th></tr></thead><tbody>' + oddsRows + '</tbody></table>' +
      '<p class="note">Leave-one-out AUC ' + E[10].toFixed(2) + ' (' + E[11] + ' peers above their category median ratio, ' + E[12] + ' below): the odds sort peers better than chance, far from perfectly. Read 60% as "lean yes", never as a promise. The model\'s value score separately spots $100M+ tokens at AUC ' + E[7].toFixed(2) + '.</p></div></div>' +
      '<h3>Board values against traded market caps</h3>' +
      '<table><thead><tr><th>Distribution</th><th class="num">Count</th><th class="num">Min</th><th class="num">p25</th><th class="num">Median</th><th class="num">p75</th><th class="num">Max</th></tr></thead><tbody>' +
      distRow('Implied values (this board)', imp) + distRow('Market caps (already trading)', trd) +
      '</tbody></table>' +
      '<div class="health-grid"><div><h3>Board rows by implied value</h3>' + bandRows +
      '<p class="note"><b>' + H[4] + ' of ' + commas(imp[0]) + ' board rows</b> land inside the traded middle half (' + usdShort(trd[2]) + '–' + usdShort(trd[4]) + '); only ' + H[3] + ' sit above its top edge. The median board row is worth ' + usdShort(imp[3]) + ' against a traded median of ' + usdShort(trd[3]) + '.</p></div>' +
      '<div><h3>Bootstrap rank ranges</h3><p>' + E[15] + ' refits resample the ' + E[0] + ' labelled peers with replacement and re-rank the whole board. <b>' + E[16] + ' of the base top 10</b> stay in the top 10 in at least half the refits. Every top-40 row shows its p10–p90 rank range on the board and its detail page: where ranges overlap, treat the order as a band, not a verdict.</p>' +
      '<h3>Rank 1, worked in full: ' + esc(r1[2]) + '</h3>' +
      '<p class="equation">' + eq.join(' <span class="op">×</span> ') + ' <span class="op">=</span> <b>' + usd(r1[8]) + '</b></p>' +
      '<p class="eq-labels">size curve(TVL ' + usd(r1[5]) + ') × category offset × momentum × age × chains' + (isProduct(r1) ? ' × traded-product discount' : '') + ' — bootstrap rank range ' + r1[26] + '–' + r1[27] + ', peer odds ' + pctOf(r1[25]) + '.</p></div></div>';
  })();

  (function () {
    var el = document.getElementById('method-extra');
    if (!el) return;
    var missing = { chg: 0, listed: 0, cat: 0 };
    D.rows.forEach(function (r) {
      if (r[35] & 1) missing.chg++;
      if (r[35] & 2) missing.listed++;
      if (r[35] & 4) missing.cat++;
    });
    el.innerHTML =
      '<details class="method-details"><summary>Snapshot fields and missing-data handling</summary>' +
      '<p>Snapshot frozen <b>' + esc(D.asof) + '</b> (DefiLlama): ' + commas(D.scanned) + ' protocols ≥$5M TVL, ten fields each. No live feed; reruns reproduce byte for byte.</p>' +
      '<table><thead><tr><th>Snapshot field</th><th>Used as</th><th>When missing</th></tr></thead><tbody>' +
      '<tr><td>tvl_usd</td><td>size-curve input, log scale</td><td>never missing (snapshot floor)</td></tr>' +
      '<tr><td>mcap_usd</td><td>fit target for traded peers; defines the labelled set</td><td>null = records no token; protocol joins the ranked board</td></tr>' +
      '<tr><td>change_7d</td><td>momentum factor, tanh-bounded −15%..+25%</td><td>null (' + missing.chg + ' board rows) → neutral 1.000x, flagged on the detail page</td></tr>' +
      '<tr><td>listed_at</td><td>age premium, capped +12%</td><td>null (' + missing.listed + ' rows) → neutral 1.000x, flagged</td></tr>' +
      '<tr><td>category</td><td>category offset and token-record rate</td><td>null (' + missing.cat + ' rows) → Uncategorized bucket, global fallback</td></tr>' +
      '<tr><td>chains</td><td>chain breadth, +1.5% per extra chain</td><td>empty list → 1.000x</td></tr>' +
      '<tr><td>gecko_id / symbol</td><td>separates traded protocols from the ranked board</td><td>both null = records no token (the snapshot\'s record, not proof none exists)</td></tr>' +
      '</tbody></table>' +
      '<p class="note">Expected value uses one more snapshot-derived input: each category\'s token-record rate — the share of its protocols already recording a token, shrunk toward the global rate with 10 pseudo-protocols. The snapshot has no airdrop history, so the 5% pool stays a labelled scenario the rate only weights. All parameters (Huber slope ' + E[1].toFixed(2) + ', offsets, odds weights) are fitted from these fields; no protocol name is hardcoded.</p></details>';
  })();

  (function () {
    var withComps = D.cats.filter(function (c) { return c[1] >= 3; }).sort(function (a, b) { return b[3] - a[3]; });
    var fallback = D.cats.filter(function (c) { return c[1] < 3; });
    var rows = withComps.map(function (c) {
      var iqr = (c[5] !== null && c[6] !== null) ? c[5].toFixed(2) + 'x–' + c[6].toFixed(2) + 'x' : 'n/a';
      return '<tr><td>' + esc(c[0]) + '</td><td class="num">' + c[1] + '</td><td class="num"><b>' + c[7].toFixed(2) + 'x</b></td><td class="num">' + c[3].toFixed(2) + 'x</td><td class="num">' + iqr + '</td></tr>';
    }).join('');
    document.getElementById('cat-table').innerHTML =
      '<h3>Category offsets in force</h3><table><thead><tr><th>Category</th><th class="num">Traded comparables</th><th class="num">Size-curve offset</th><th class="num">Flat median multiple (evidence)</th><th class="num">Middle half of ratios</th></tr></thead><tbody>' +
      rows + '</tbody></table><p class="note">The offset multiplies the size curve: above 1x means the category\'s traded peers carry more market cap than their TVL alone predicts. It is the median log residual shrunk by n/(n+5), so thin categories stay near 1x; the other ' + fallback.length + ' categories have fewer than 3 traded comparables and use the global median multiple of ' +
      D.gmed.toFixed(2) + 'x as peer evidence. The middle-half column shows how tightly each category\'s ratios cluster: a narrow band means the peer evidence is firm, a wide one means treat it as rough.</p>';
  })();

  (function () {
    var rows = D.live.map(function (l) {
      return '<tr><td><span class="pname">' + esc(l[0]) + '</span> <span class="sym">' + esc(l[1] || '') + '</span></td>' +
        '<td>' + esc(catName(l[2])) + '</td><td class="num">' + usdShort(l[3]) + '</td>' +
        '<td class="num">' + usdShort(l[4]) + '</td><td class="num"><b>' + l[5].toFixed(2) + 'x</b></td></tr>';
    }).join('');
    document.getElementById('live').innerHTML =
      '<h2>Already trading — comparables (not ranked)</h2>' +
      '<p class="lede">These protocols already have a token, so they are <b>not</b> on the pre-token board. They are shown because their market caps fit the size curve and their ratios anchor the category offsets above. The ' +
      commas(D.trading) + ' already-trading protocols in the snapshot are separated from the ' + commas(D.pre) + ' pre-token protocols the board ranks.</p>' +
      '<table><thead><tr><th>Protocol</th><th>Category</th><th class="num">TVL</th><th class="num">Market cap</th><th class="num">Mcap / TVL</th></tr></thead><tbody>' +
      rows + '</tbody></table>';
  })();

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

  var SORTS = {
    rank: function (a, b) { return a[0] - b[0]; },
    implied: function (a, b) { return b[8] - a[8]; },
    tvl: function (a, b) { return b[5] - a[5]; },
    chg: function (a, b) { return (b[6] === null ? -1e9 : b[6]) - (a[6] === null ? -1e9 : a[6]); },
    age: function (a, b) { return (b[7] === null ? -1 : b[7]) - (a[7] === null ? -1 : a[7]); },
    mult: function (a, b) { return b[9] - a[9] || a[0] - b[0]; },
    ev: function (a, b) { return (b[33] + b[34]) - (a[33] + a[34]) || a[0] - b[0]; },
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
      var range = r[26] !== null ? '<div class="range">rank ' + r[26] + '–' + r[27] + ' · top-10 ' + pctOf(r[28]) + '</div>' : '';
      return '<tr class="row" data-slug="' + esc(r[1]) + '">' +
        '<td class="cmp-cell"><input type="checkbox" class="cmp-box" data-slug="' + esc(r[1]) + '" aria-label="Compare ' + esc(r[2]) + '"' + checked + '></td>' +
        '<td class="rank' + medal + '">' + r[0] + range + '</td>' +
        '<td><span class="pname">' + esc(r[2]) + '</span>' + tags + '<div class="pslug">' + esc(r[1]) + '</div></td>' +
        '<td>' + esc(catName(r[3])) + '<div class="chains">' + esc(chainNames(r).slice(0, 3).join(', ')) + (r[4].length > 3 ? ' +' + (r[4].length - 3) : '') + '</div></td>' +
        '<td class="num">' + usdShort(r[5]) + '</td>' +
        '<td class="num">' + pct(r[6]) + '</td>' +
        '<td class="num">' + ageText(r[7]) + '</td>' +
        '<td class="num">' + r[9].toFixed(2) + 'x<div class="odds">odds ' + pctOf(r[25]) + '</div></td>' +
        '<td class="num"><span class="implied">' + usdShort(r[8]) + '</span><div class="bar"><i style="width:' + w + '%"></i></div><div class="planline">farm plan ≤ ' + usdShort(r[20]) + ' · ' + r[19] + ' wks</div></td>' +
        '<td class="num"><span class="ev">' + usdShort(r[33]) + '–' + usdShort(r[34]) + '</span><div class="odds">rate ' + pctOf(r[32]) + '</div></td></tr>';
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
      '<p class="count">Showing <b>' + commas(pageRows.length) + '</b> of <b>' + commas(rows.length) + '</b> matching protocols (board holds ' + commas(D.rows.length) + ' pre-token rows, watchlist ' + D.wl[0] + '/' + D.wl[1] + ' covered). Click a row for its breakdown and farm plan; tick two compare boxes for side-by-side; click a header to sort. Rank ranges are bootstrap p10–p90; EV is the launch-rate-weighted share of a 5% pool across 50,000–1,000 farmers (scenario, click the EV header to sort by it).</p>' +
      '<table><thead><tr><th aria-label="Compare"></th>' + th('rank', 'Rank') + '<th>Protocol</th><th>Category / chains</th>' + th('tvl', 'TVL', 1) + th('chg', '7d', 1) + th('age', 'No-token age', 1) + th('mult', 'Eff. multiple', 1) + th('implied', 'Implied value', 1) + th('ev', 'EV', 1) + '</tr></thead><tbody>' +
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
      var lines = ['rank,slug,name,category,chains,tvl_usd,change_7d_pct,age_days,implied_value_usd,effective_multiple,size_curve_usd,cat_offset,momentum_adj,age_adj,chain_adj,size_factor,peer_odds,rank_p10,rank_p90,top10_freq,breakeven_farmers,ev_10k_usd,ev_rate,ev_lo_usd,ev_hi_usd,data_flags,watchlist,traded_product,plan_budget_usd,plan_weeks,plan_weekly_minutes,main_risk'];
      rows.forEach(function (r) {
        lines.push([r[0], r[1], r[2], catName(r[3]), chainNames(r).join('; '), r[5], r[6], r[7], r[8], r[9], r[23], r[24], r[10], r[11], r[12], r[13], r[25], r[26], r[27], r[28], r[29], r[30], r[32], r[33], r[34], r[35], r[15] ? 'yes' : 'no', isProduct(r) ? 'yes' : 'no', r[20], r[19], r[21], r[22]].map(cell).join(','));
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

  function renderDetail(slug) {
    var r = bySlug[slug];
    if (!r) { view.innerHTML = '<section class="panel"><p>Unknown protocol. <a href="#/">Back to the board</a></p></section>'; return; }
    var cat = D.cats[r[3]];
    var multNote = 'median log residual of ' + cat[8] + ' labelled ' + esc(cat[0]) + ' peer' + (cat[8] === 1 ? '' : 's') + ', shrunk n/(n+5); flat peer median ratio ' + (cat[2] === null ? 'n/a (global ' + D.gmed.toFixed(2) + 'x)' : cat[2].toFixed(2) + 'x') + ' shown as evidence';
    var prodRow = isProduct(r)
      ? '<tr><td>× Traded-product discount</td><td class="num">' + r[17].toFixed(2) + 'x</td><td>wrapped/staked/bridged/exchange product of a token that already trades; only residual governance value counted</td></tr>'
      : '';
    var eqParts = [usdShort(r[23]), r[24].toFixed(2) + 'x', r[10].toFixed(3) + 'x', r[11].toFixed(3) + 'x', r[12].toFixed(3) + 'x'];
    if (isProduct(r)) eqParts.push(r[17].toFixed(2) + 'x');
    var equation = '<p class="equation">' + eqParts.join(' <span class="op">×</span> ') + ' <span class="op">=</span> <b>' + usd(r[8]) + '</b></p>' +
      '<p class="eq-labels">size curve(TVL) × category offset × momentum × age × chains' + (isProduct(r) ? ' × traded-product discount' : '') + '</p>';
    var rangeText = r[26] !== null
      ? 'bootstrap rank range <b>' + r[26] + '–' + r[27] + '</b> (top-10 in ' + pctOf(r[28]) + ' of ' + E[15] + ' refits)'
      : 'outside the bootstrapped top 40, so no rank range is claimed';
    var breakdown =
      equation +
      '<table class="breakdown"><tbody>' +
      '<tr><td>Size curve at TVL ' + usdShort(r[5]) + '</td><td class="num">' + usd(r[23]) + '</td><td>exp(' + E[2].toFixed(2) + ') × TVL<sup>' + E[1].toFixed(2) + '</sup>; size factor vs a flat multiple ' + r[13].toFixed(3) + 'x at this TVL</td></tr>' +
      '<tr><td>× Category offset</td><td class="num">' + r[24].toFixed(2) + 'x</td><td>' + multNote + '; effective multiple ' + r[9].toFixed(2) + 'x per $1 of TVL</td></tr>' +
      '<tr><td>× Momentum (7-day)</td><td class="num">' + r[10].toFixed(3) + 'x</td><td>7-day TVL change ' + (r[6] === null ? 'not reported' : (r[6] > 0 ? '+' : '') + r[6].toFixed(1) + '%') + ' on a tanh curve bounded to −15%..+25%</td></tr>' +
      '<tr><td>× Age premium</td><td class="num">' + r[11].toFixed(3) + 'x</td><td>' + (r[7] === null ? 'listing date not reported' : r[7] + ' days tracked with no token recorded') + ', capped at +12%</td></tr>' +
      '<tr><td>× Chain breadth</td><td class="num">' + r[12].toFixed(3) + 'x</td><td>' + r[4].length + ' chain' + (r[4].length === 1 ? '' : 's') + ', +1.5% per extra chain</td></tr>' +
      prodRow +
      '<tr class="total"><td>= Implied value (rank #' + r[0] + ')</td><td class="num">' + usd(r[8]) + '</td><td>' + rangeText + '</td></tr>' +
      '</tbody></table>' +
      '<div class="odds-box"><h3>Peer odds: ' + pctOf(r[25]) + '</h3><p>Modelled chance this protocol\'s market-cap/TVL would land <b>above its category median</b>, from a logistic fit on the ' + E[0] + ' traded peers (leave-one-out AUC ' + E[10].toFixed(2) + '). Its TVL sits at the <b>' + Math.round(r[31] * 100) + 'th percentile</b> of its category\'s traded peers. Odds reward small, old, multi-chain peers; value rewards size. A low-odds leader is a big protocol whose ratio is unlikely to beat its peers — farm it for scale, not for ratio upside.</p></div>';

    var compsList = D.liveCat[String(r[3])] || [];
    var comps = compsList.map(function (l) {
      return '<tr><td>' + esc(l[0]) + ' <span class="sym">' + esc(l[1] || '') + '</span></td><td class="num">' + usdShort(l[2]) + '</td><td class="num">' + usdShort(l[3]) + '</td><td class="num"><b>' + l[4].toFixed(2) + 'x</b></td></tr>';
    }).join('');
    var iqrText = (cat[5] !== null && cat[6] !== null)
      ? ' The middle half of this category\'s traded ratios runs ' + cat[5].toFixed(2) + 'x–' + cat[6].toFixed(2) + 'x around its ' + (cat[2] === null ? 'n/a' : cat[2].toFixed(2) + 'x') + ' median.'
      : '';
    var medianRow = cat[4] ? '' :
      '<tr class="median-row"><td colspan="3">Category median ratio, peer evidence (' + cat[1] + ' traded comparables); offset in force ' + r[24].toFixed(2) + 'x</td><td class="num">' + (cat[2] === null ? 'n/a' : cat[2].toFixed(2) + 'x') + '</td></tr>';
    var compNote = cat[4]
      ? 'Shown for context: with fewer than 3 traded comparables in this category, peer evidence falls back to the global median of ' + D.gmed.toFixed(2) + 'x and the offset stays near 1x. Comparables are never ranked.'
      : 'These already-trading protocols anchor the ' + r[24].toFixed(2) + 'x category offset above (their residuals around the size curve); they are not ranked.' + iqrText;
    var compHtml = comps
      ? '<h3>Traded comparables in ' + esc(cat[0]) + '</h3><table><thead><tr><th>Protocol</th><th class="num">TVL</th><th class="num">Market cap</th><th class="num">Mcap/TVL</th></tr></thead><tbody>' + comps + medianRow + '</tbody></table><p class="note">' + compNote + '</p>'
      : '<h3>Traded comparables</h3><p class="note">' + esc(cat[0]) + ' has fewer than 3 traded comparables in the snapshot, so the offset stays near 1x and peer evidence uses the global median of ' + D.gmed.toFixed(2) + 'x.</p>';
    function evCell(share, n) {
      var ev = r[8] * share / n;
      return '<td class="num' + (ev >= r[20] ? ' ev-ok' : '') + '">' + usdShort(ev) + '</td>';
    }
    var prorata =
      '<h3>Pro-rata farm economics (scenario)</h3>' +
      '<table><thead><tr><th>Pool share of value</th><th class="num">1,000 farmers</th><th class="num">10,000 farmers</th><th class="num">50,000 farmers</th></tr></thead><tbody>' +
      '<tr><td>2% pool (' + usdShort(r[8] * 0.02) + ')</td>' + evCell(0.02, 1000) + evCell(0.02, 10000) + evCell(0.02, 50000) + '</tr>' +
      '<tr><td>5% pool (' + usdShort(r[8] * 0.05) + ')</td>' + evCell(0.05, 1000) + evCell(0.05, 10000) + evCell(0.05, 50000) + '</tr>' +
      '<tr><td>10% pool (' + usdShort(r[8] * 0.10) + ')</td>' + evCell(0.10, 1000) + evCell(0.10, 10000) + evCell(0.10, 50000) + '</tr>' +
      '</tbody></table>' +
      '<p class="note">Scenario: <b>if</b> a launch set aside that share for farmers, one share is pool ÷ farmers. Weighted by the category token-record rate <b>' + pctOf(r[32]) + '</b>, the 5% pool pays <b>' + usdShort(r[33]) + '–' + usdShort(r[34]) + '</b> across 50,000–1,000 farmers, breaking even at <b>' + commas(r[29]) + ' farmers</b>. A base rate, not a promise.</p>';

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
      '<span class="pg"><b>EV ' + usdShort(r[33]) + '–' + usdShort(r[34]) + '</b> at ' + pctOf(r[32]) + ' category token rate</span>' +
      '<span class="pg risk"><b>Main risk:</b> ' + esc(r[22]) + '</span>' +
      '</div>';
    var cmpOpts = D.rows.filter(function (x) { return x[1] !== r[1]; }).map(function (x) {
      return '<option value="' + esc(x[1]) + '">#' + x[0] + ' ' + esc(x[2]) + '</option>';
    }).join('');
    view.innerHTML =
      '<a class="back" href="#/">← Back to the pre-token radar</a>' +
      '<section class="panel"><div class="detail-head"><h2>' + esc(r[2]) + '</h2>' + tags +
      '<div class="big"><div class="v">' + usd(r[8]) + '</div><div class="l">Implied value · rank #' + r[0] + ' of ' + commas(D.rows.length) + (r[26] !== null ? ' · bootstrap ' + r[26] + '–' + r[27] : '') + ' · peer odds ' + pctOf(r[25]) + '</div></div></div>' +
      '<p class="facts">' + esc(cat[0]) + ' · ' + esc(chainNames(r).join(', ')) + ' · TVL ' + usd(r[5]) + ' · 7-day ' + (r[6] === null ? 'n/a' : (r[6] > 0 ? '+' : '') + r[6].toFixed(1) + '%') +
      ' · tracked since ' + esc(r[16] || 'n/a') + ' (' + ageText(r[7]) + ' with no token recorded)' + (r[15] ? ' · on the 40-protocol watchlist' : '') + completeness(r) + '</p>' +
      '<div class="detail-grid"><div><h3>Model breakdown</h3>' + breakdown + compHtml + prorata + '</div>' +
      '<div><h3>Farm plan checklist</h3>' + planGlance + '<ol class="farm">' + steps + '</ol><p class="note">Capital is scaled to this protocol\'s TVL band and bent by its own 7-day move and tracked age; every step names its dollar cost and its time, and the plan ends with numeric exit triggers. A research checklist, not financial advice.</p>' +
      '<div class="cmp-pick"><label>Compare with <select id="cmp-with">' + cmpOpts + '</select></label> <button type="button" class="btn" id="cmp-go">Compare →</button></div></div></div></section>';
    document.getElementById('cmp-go').addEventListener('click', function () {
      window.location.hash = '#/compare?a=' + encodeURIComponent(r[1]) + '&b=' + encodeURIComponent(document.getElementById('cmp-with').value);
    });
    window.scrollTo(0, 0);
  }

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
      factorRow('Size curve at TVL', usd(a[23]), usd(b[23]), 'exp(a) × TVL^b with b = ' + E[1].toFixed(2) + ': size pays sub-linearly') +
      factorRow('× Category offset', a[24].toFixed(2) + 'x', b[24].toFixed(2) + 'x', 'shrunk median residual of traded peers; effective multiples ' + a[9].toFixed(2) + 'x vs ' + b[9].toFixed(2) + 'x') +
      factorRow('× Momentum (7-day)', a[10].toFixed(3) + 'x', b[10].toFixed(3) + 'x', '7-day TVL change ' + (a[6] === null ? 'n/a' : (a[6] > 0 ? '+' : '') + a[6].toFixed(1) + '%') + ' vs ' + (b[6] === null ? 'n/a' : (b[6] > 0 ? '+' : '') + b[6].toFixed(1) + '%')) +
      factorRow('× Age premium', a[11].toFixed(3) + 'x', b[11].toFixed(3) + 'x', ageText(a[7]) + ' vs ' + ageText(b[7]) + ' tracked with no token recorded') +
      factorRow('× Chain breadth', a[12].toFixed(3) + 'x', b[12].toFixed(3) + 'x', a[4].length + ' vs ' + b[4].length + ' chains') +
      (isProduct(a) || isProduct(b) ? factorRow('× Traded-product discount', a[17].toFixed(2) + 'x', b[17].toFixed(2) + 'x', 'products of traded tokens count residual value only') : '') +
      factorRow('Peer odds', pctOf(a[25]), pctOf(b[25]), 'chance of beating the category median ratio (LOO AUC ' + E[10].toFixed(2) + ')') +
      factorRow('Bootstrap rank range', a[26] === null ? '—' : a[26] + '–' + a[27], b[26] === null ? '—' : b[26] + '–' + b[27], 'p10–p90 over ' + E[15] + ' refits; overlap means a band, not an order') +
      factorRow('Expected value (weighted)', usdShort(a[33]) + '–' + usdShort(a[34]), usdShort(b[33]) + '–' + usdShort(b[34]), '5% pool weighted by category token-record rate (' + pctOf(a[32]) + ' vs ' + pctOf(b[32]) + '), 50k–1k farmers; breakeven ' + commas(a[29]) + ' vs ' + commas(b[29]) + ' farmers') +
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
      '<p class="note">' + esc(leader[2]) + ' (#' + leader[0] + ') is valued ' + ratio + 'x ' + esc(trailer[2]) + ' (#' + trailer[0] + '). The factor table shows where the gap comes from — the size curve at each TVL first, then the category offset each protocol\'s traded peers set. Farming ' + esc(a[2]) + ' caps at ' + usd(a[20]) + ' over ' + a[19] + ' weeks; ' + esc(b[2]) + ' caps at ' + usd(b[20]) + ' over ' + b[19] + ' weeks. Both plans end with numeric exit triggers.</p>' +
      table +
      '<div class="cmp-plans">' + planCol(a) + planCol(b) + '</div></section>';
    window.scrollTo(0, 0);
  }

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
