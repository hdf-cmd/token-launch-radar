// Token Launch Radar dashboard v7. Plain DOM, no network: every figure
// comes from RADAR_DATA (zdata.js, written by main.ts).
// Routes: #/ board, #/p/<slug> detail, #/compare?a=<slug>&b=<slug>.
// Rows: [rank, slug, name, catIdx, chainIdx[], tvl, change7d, ageDays,
//  implied, multiple, momentumAdj, ageAdj, chainAdj, sizeFactor, compCount,
//  watchlistFlag, listedAt, productAdj, farmSteps[], planWeeks, planBudgetUsd,
//  planWeeklyMinutes, planRisk, sizeCurveUsd, catOffset, peerOdds, rankP10,
//  rankP90, top10Freq, breakevenFarmers, ev10kUsd, peerTvlPct, evRate,
//  evLoUsd, evHiUsd, dataFlags]
// Evidence: [labelled, slopeB, interceptA, doubling, tunedLine, catLine,
//  tvlLine, auc100m, aucPos, aucNeg, oddsAuc, oddsPos, oddsNeg, calib,
//  oddsCalib, bootstrapRuns, bootTop10Stable, pctCalib, bandLo, bandHi,
//  bandCoverage, topHit[tuned, cat, tvl], grid[combos, shrink, wMom,
//  wAge, wChain, keptDefault, maeDefault, maeChosen, top20Default,
//  top20Chosen, top5Rows]]
(function () {
 'use strict';
 var D = window.RADAR_DATA;
 var view = el('view');
 function el(id) { return document.getElementById(id); }
 function qsa(sel, fn) { Array.prototype.forEach.call(view.querySelectorAll(sel), fn); }
 function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
 }
 function cm(n) {
  var neg = n < 0; var s = String(Math.round(Math.abs(n))); var out = '';
  while (s.length > 3) { out = ',' + s.slice(-3) + out; s = s.slice(0, -3); }
  return (neg ? '-' : '') + s + out;
 }
 function usd(n) { return '$' + cm(n); }
 function us(n) {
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
 function ag(days) {
  if (days === null || days === undefined) return 'n/a';
  if (days >= 365) return (days / 365).toFixed(1) + ' yrs';
  if (days >= 30) return Math.round(days / 30) + ' mo';
  return days + ' d';
 }
 function catN(i) { return D.cats[i][0]; }
 function chn(r) { return r[4].map(function (i) { return D.chains[i]; }); }
 function isProd(r) { return r[17] < 1; }
 var G = D.evidence[22]; // grid search: chosen shrink + adjustment weights
 function dataShort(r) {
  var miss = [];
  if (r[35] & 1) miss.push('7d');
  if (r[35] & 2) miss.push('listed');
  if (r[35] & 4) miss.push('category');
  return miss.length ? 'gaps: ' + miss.join(', ') : 'complete';
 }
 function completeness(r) {
  var miss = [];
  if (r[35] & 1) miss.push('7-day change');
  if (r[35] & 2) miss.push('listing date');
  if (r[35] & 4) miss.push('category');
  return miss.length
   ? ' · <span class="flat">snapshot gaps: ' + miss.join(', ') + ' not reported (neutral factor)</span>'
   : ' · snapshot complete';
 }
 var maxImplied = D.rows.length ? D.rows[0][8] : 1;
 var bySlug = {};
 D.rows.forEach(function (r) { bySlug[r[1]] = r; });
 el('meta').innerHTML =
  'Snapshot as of <b>' + esc(D.asof) + '</b> (UTC)<br>Source: DefiLlama protocol list, frozen<br>' +
  'Global median multiple <b>' + D.gmed.toFixed(2) + 'x</b>';
 var topCat = D.cats.slice().sort(function (a, b) { return b[3] - a[3]; })[0];
 el('stats').innerHTML = [
  [cm(D.scanned), 'protocols scanned', 'every protocol at or above $5M TVL'],
  [cm(D.pre), 'pre-token ranked', 'every protocol recording no token'],
  [D.wl[0] + ' / ' + D.wl[1], 'watchlist covered', 'all 40 house-watchlist protocols'],
  [us(D.rows[0][8]), 'top implied value', esc(D.rows[0][2]) + ' leads the board'],
 ].map(function (s) {
  return '<div class="stat"><div class="n">' + s[0] + '</div><div class="l">' + s[1] + '</div><div class="d">' + s[2] + '</div></div>';
 }).join('');
 var E = D.evidence;
 (function () {
  var chips = [
   ['Huber size curve', 'log mcap on log TVL over ' + E[0] + ' traded peers; slope b = ' + E[1].toFixed(2) + ', so doubling TVL multiplies value ×' + E[3].toFixed(2) + ', not ×2'],
   ['Offset & adjustments', 'category offset = median log residual of traded peers, shrunk n/(n+' + G[1] + '); momentum ' + ((Math.pow(0.85, G[2]) - 1) * 100).toFixed(1) + '%..+' + ((Math.pow(1.25, G[2]) - 1) * 100).toFixed(1) + '%, age up to +' + ((Math.pow(1.12, G[3]) - 1) * 100).toFixed(1) + '%, chains +' + ((Math.pow(1.015, G[4]) - 1) * 100).toFixed(1) + '% each — shrink and weights grid-searched leave-one-out, table below'],
   ['Odds, ranges, separation', 'peer odds = chance of beating the category median ratio; bootstrap ranges on the top 40; ' + cm(D.trading) + ' traded fit only, ' + cm(D.pre) + ' pre-token ranked, traded-token products ×0.08'],
  ];
  el('model-strip').innerHTML =
   '<div class="ms-head"><span class="ms-title">The model, on one line</span>' +
   '<span class="ms-eq">implied = exp(' + E[2].toFixed(2) + ') × TVL<sup>' + E[1].toFixed(2) + '</sup> × offset × momentum × age × chains</span>' +
   '<button type="button" class="ms-health" id="ms-health">Backtest evidence ↓</button></div>' +
   '<div class="ms-grid">' + chips.map(function (c) {
    return '<div class="chip"><span class="chip-k">' + c[0] + '</span><span class="chip-v">' + c[1] + '</span></div>';
   }).join('') + '</div>';
  el('ms-health').addEventListener('click', function () {
   el('health').scrollIntoView();
  });
 })();
 function po(x) { return Math.round(x * 100) + '%'; }
 function nh(t) { return '<th class="num">' + t + '</th>'; }
 function nc(x) { return '<td class="num">' + x + '</td>'; }
 function tc(x) { return '<td>' + x + '</td>'; }
 (function () {
  var v5 = E[4], cm = E[5], tv = E[6];
  var topCal = E[13][4];
  var cards = [
   [po(v5[1]) + ' within 2×', 'leave-one-out accuracy', 'flat multiple: ' + po(cm[1]) + ' · TVL-only: ' + po(tv[1]) + ' (n = ' + E[0] + ' traded peers)'],
   [v5[0].toFixed(2) + ' log error', 'median |log(pred/actual)|', 'flat ' + cm[0].toFixed(2) + ' · TVL-only ' + tv[0].toFixed(2) + '; lower is better'],
   ['AUC ' + E[7].toFixed(2), 'spotting a $100M+ token', E[8] + ' peers ≥$100M vs ' + E[9] + ' below; odds AUC ' + E[10].toFixed(2)],
   [E[16] + ' of top 10 hold', 'bootstrap stability', E[15] + ' refits resampling ' + E[0] + ' peers; top-40 ranks carry p10–p90 ranges'],
  ];
  el('evidence-cover').innerHTML =
   '<div class="ec-head"><h2>Evidence first: does this model predict traded tokens?</h2>' +
   '<span class="ec-tag">LOO backtest · n = ' + E[0] + '</span></div>' +
   '<p class="lede">No launch outcomes exist in the snapshot, so the model is tested where outcomes do: each of the ' + E[0] + ' traded protocols with a market cap is predicted by a model fitted <b>without it</b>, and the size curve beats the flat multiple on every error measure. Caveat: the top quintile\'s median prediction (' + us(topCal[1]) + ') runs ' + (topCal[1] / topCal[2]).toFixed(1) + '× its median outcome (' + us(topCal[2]) + ') — read top values with that haircut.</p>' +
   '<div class="ec-grid">' + cards.map(function (c) {
    return '<div class="ec-card"><div class="n">' + c[0] + '</div><div class="l">' + c[1] + '</div><div class="d">' + c[2] + '</div></div>';
   }).join('') + '</div>';
 })();
 (function () {
  var H = D.health, imp = H[0], trd = H[1], bands = H[2];
  var bandLabels = ['under $10M', '$10M–$100M', '$100M–$1B', '$1B and up'];
  var bandMax = Math.max.apply(null, bands.concat([1]));
  var bandRows = bands.map(function (n, i) {
   var w = Math.round(100 * n / bandMax);
   return '<div class="band"><span class="band-l">' + bandLabels[i] + '</span><span class="band-bar"><i style="width:' + w + '%"></i></span><span class="band-n">' + n + ' protocols</span></div>';
  }).join('');
  function distRow(label, d) {
   return '<tr>' + tc(label) + nc(cm(d[0])) + nc(us(d[1])) + nc(us(d[2])) + nc('<b>' + us(d[3]) + '</b>') + nc(us(d[4])) + nc(us(d[5])) + '</tr>';
  }
  function raceRow(label, l, strong) {
   var b = strong ? '<b>' : '', be = strong ? '</b>' : '';
   return '<tr>' + tc(label) + nc(b + l[0].toFixed(2) + be) + nc(b + po(l[1]) + be) + nc(po(l[2])) + nc(l[3].toFixed(2)) + '</tr>';
  }
  var calRows = E[13].map(function (c, i) {
   var ratio = c[2] / c[1];
   var w = Math.round(100 * Math.min(ratio, 2) / 2);
   return '<tr>' + tc('Q' + (i + 1) + ' (n=' + c[0] + ')') + nc(us(c[1])) + nc(us(c[2])) + nc(ratio.toFixed(2) + '×') + tc('<span class="cal-bar"><i style="width:' + w + '%"></i></span>') + '</tr>';
  }).join('');
  var oddsRows = E[14].map(function (c, i) {
   return '<tr>' + tc('Quartile ' + (i + 1) + ' (n=' + c[0] + ')') + nc(po(c[1])) + nc(po(c[2])) + '</tr>';
  }).join('');
  var pctRows = E[17].map(function (c) {
   return '<tr>' + nc(Math.round(c[1] * 100) + 'th') + nc('<b>' + Math.round(c[2] * 100) + 'th</b>') + nc(Math.round(c[3] * 100) + '–' + Math.round(c[4] * 100) + 'th') + nc(po(c[5])) + nc(c[0]) + '</tr>';
  }).join('');
  var r1 = D.rows[0];
  var eq = [us(r1[23]), r1[24].toFixed(2) + 'x', r1[10].toFixed(3) + 'x', r1[11].toFixed(3) + 'x', r1[12].toFixed(3) + 'x'];
  if (isProd(r1)) eq.push(r1[17].toFixed(2) + 'x');
  el('health').innerHTML =
   '<h2>Backtest evidence</h2>' +
   '<p class="lede">Leave-one-out on the ' + E[0] + ' traded peers. Median log error ' + E[4][0].toFixed(2) + ' is the typical factor miss; the curve cuts it from the flat multiple\'s ' + E[5][0].toFixed(2) + '. Ordering is close across models — the curve\'s win is the <b>level</b> the board ranks by.</p>' +
   '<table><thead><tr><th>Model (leave-one-out)</th>' + nh('Median log error') + '' + nh('Within 2×') + '' + nh('Within 3×') + '' + nh('Spearman') + '</tr></thead><tbody>' +
   raceRow('Tuned size curve + category offset (grid-searched)', E[4], true) +
   raceRow('Flat category multiple (v4 model)', E[5], false) +
   raceRow('TVL only (global median multiple)', E[6], false) +
   '</tbody></table>' +
   '<p class="note">Top-20 precision: curve <b>' + po(E[21][0]) + '</b>, flat multiple ' + po(E[21][1]) + ', TVL only ' + po(E[21][2]) + '. Ranking needs the level only the curve gives.</p>' +
   '<h3>Parameter grid search (LOO)</h3>' +
   '<p>' + G[0] + ' combos raced on the ' + E[0] + ' peers: offset shrink 2/5/10/20 × momentum/age/chain weights 0.5/1/1.5 (adj<sup>w</sup>). Objective: mean |log(pred/actual)|, precision@20 breaks ties. A combo must beat the default (shrink 5, weights 1) by 0.5% to replace it; weights floor at 0.5, so the search tunes strength only.</p>' +
   '<table><thead><tr>' + nh('Shrink') + '' + nh('w momentum') + '' + nh('w age') + '' + nh('w chains') + '' + nh('MAE log') + '' + nh('Top-20') + '<th></th></tr></thead><tbody>' +
   G[10].map(function (c, i) {
    var win = !G[5] && i === 0;
    return '<tr' + (win ? ' class="gridwin"' : '') + '>' + nc(c[0]) + nc(c[1]) + nc(c[2]) + nc(c[3]) + nc('<b>' + c[4].toFixed(3) + '</b>') + nc(po(c[5])) + tc(win ? 'in force' : '') + '</tr>';
   }).join('') +
   '<tr>' + nc(5) + nc(1) + nc(1) + nc(1) + nc(G[6].toFixed(3)) + nc(po(G[8])) + tc('default' + (G[5] ? ' — in force' : '')) + '</tr>' +
   '</tbody></table>' +
   '<p class="note">' + (G[5]
    ? 'No combo beat the default by the 0.5% margin, so the default parameters stay in force; the table is the evidence.'
    : 'In force: shrink ' + G[1] + ', weights ' + G[2] + '/' + G[3] + '/' + G[4] + ' — MAE ' + G[7].toFixed(3) + ' vs default ' + G[6].toFixed(3) + ' (−' + ((1 - G[7] / G[6]) * 100).toFixed(1) + '%), top-20 ' + po(G[9]) + ' either way. Every leader uses shrink ' + G[10][0][0] + ': at shrink 5 offsets chase peer noise, so the search pulls them toward the curve and halves each bend.') + '</p>' +
   '<div class="health-grid"><div><h3>Percentile calibration (deciles)</h3>' +
   '<table><thead><tr>' + nh('Predicted pct') + '' + nh('Median actual pct') + '' + nh('Actual p25–p75') + '' + nh('In 80% band') + '' + nh('n') + '</tr></thead><tbody>' + pctRows + '</tbody></table>' +
   '<p class="note">95th-percentile peers truly sit at ' + Math.round(E[17][9][2] * 100) + 'th, the bottom decile at ' + Math.round(E[17][0][2] * 100) + 'th: directional but compressed — hence rank ranges.</p></div>' +
   '<div><h3>Error band</h3><p>LOO residuals give an 80% band <b>' + E[18].toFixed(2) + '×–' + E[19].toFixed(2) + '×</b>; <b>' + po(E[20]) + '</b> of peers landed inside. Read each value as a band middle, weakest mid-range.</p>' +
   '<p class="note">All leave-one-out: no peer grades its own homework.</p></div></div>' +
   '<div class="health-grid"><div><h3>Calibration by quintile</h3>' +
   '<table><thead><tr><th>Quintile</th>' + nh('Predicted median') + '' + nh('Actual median') + '' + nh('Actual ÷ pred') + '<th></th></tr></thead><tbody>' + calRows + '</tbody></table>' +
   '<p class="note">Small protocols underpredicted, top quintile overpredicted — hence rank ranges.</p></div>' +
   '<div><h3>Peer-odds calibration</h3>' +
   '<table><thead><tr><th>Odds quartile</th>' + nh('Predicted chance') + '' + nh('Actually above median') + '</tr></thead><tbody>' + oddsRows + '</tbody></table>' +
   '<p class="note">Leave-one-out AUC ' + E[10].toFixed(2) + ' (' + E[11] + ' peers above their category median ratio, ' + E[12] + ' below): better than chance, far from perfect. Read 60% as "lean yes". The value score spots $100M+ tokens at AUC ' + E[7].toFixed(2) + '.</p></div></div>' +
   '<h3>Board values vs traded market caps</h3>' +
   '<table><thead><tr><th>Distribution</th>' + nh('Count') + '' + nh('Min') + '' + nh('p25') + '' + nh('Median') + '' + nh('p75') + '' + nh('Max') + '</tr></thead><tbody>' +
   distRow('Implied values (board)', imp) + distRow('Market caps (trading)', trd) +
   '</tbody></table>' +
   '<div class="health-grid"><div><h3>Board rows by implied value</h3>' + bandRows +
   '<p class="note"><b>' + H[4] + ' of ' + cm(imp[0]) + ' rows</b> land inside the traded middle half (' + us(trd[2]) + '–' + us(trd[4]) + '); only ' + H[3] + ' sit above it. Median board row ' + us(imp[3]) + ' vs traded median ' + us(trd[3]) + '.</p></div>' +
   '<div><h3>Bootstrap rank ranges</h3><p>' + E[15] + ' refits resample the ' + E[0] + ' peers and re-rank the board. <b>' + E[16] + ' of the base top 10</b> stay top-10 in at least half. Top-40 rows carry p10–p90 ranges: where they overlap, treat the order as a band, not a verdict.</p>' +
   '<h3>Rank 1 worked in full: ' + esc(r1[2]) + '</h3>' +
   '<p class="equation">' + eq.join(' <span class="op">×</span> ') + ' <span class="op">=</span> <b>' + usd(r1[8]) + '</b></p>' +
   '<p class="eq-labels">size curve(TVL ' + usd(r1[5]) + ') × category offset × momentum × age × chains' + (isProd(r1) ? ' × traded-product discount' : '') + ' — bootstrap ' + r1[26] + '–' + r1[27] + ', odds ' + po(r1[25]) + '.</p></div></div>';
 })();
 (function () {
  var mx = el('method-extra');
  if (!mx) return;
  var missing = { chg: 0, listed: 0, cat: 0 };
  D.rows.forEach(function (r) {
   if (r[35] & 1) missing.chg++;
   if (r[35] & 2) missing.listed++;
   if (r[35] & 4) missing.cat++;
  });
  mx.innerHTML =
   '<details class="method-details"><summary>Snapshot fields and missing data</summary>' +
   '<p>Snapshot frozen <b>' + esc(D.asof) + '</b> (DefiLlama): ' + cm(D.scanned) + ' protocols ≥$5M TVL, ten fields each. No live feed; reruns are byte-identical.</p>' +
   '<table><thead><tr><th>Snapshot field</th><th>Used as</th><th>When missing</th></tr></thead><tbody>' +
   '<tr><td>tvl_usd</td><td>size-curve input (log)</td><td>never missing</td></tr>' +
   '<tr><td>mcap_usd</td><td>fit target; defines the labelled set</td><td>null = no token recorded; joins the board</td></tr>' +
   '<tr><td>change_7d</td><td>momentum factor, tanh curve at grid weight ' + G[2] + ' (' + ((Math.pow(0.85, G[2]) - 1) * 100).toFixed(1) + '%..+' + ((Math.pow(1.25, G[2]) - 1) * 100).toFixed(1) + '%)</td><td>null (' + missing.chg + ' board rows) → neutral 1.000x, flagged on the detail page</td></tr>' +
   '<tr><td>listed_at</td><td>age premium at grid weight ' + G[3] + ', capped +' + ((Math.pow(1.12, G[3]) - 1) * 100).toFixed(1) + '%</td><td>null (' + missing.listed + ' rows) → neutral 1.000x, flagged</td></tr>' +
   '<tr><td>category</td><td>offset (shrink n/(n+' + G[1] + ')) and token-record rate</td><td>null (' + missing.cat + ' rows) → Uncategorized, global fallback</td></tr>' +
   '<tr><td>chains</td><td>chain breadth at grid weight ' + G[4] + ', +' + ((Math.pow(1.015, G[4]) - 1) * 100).toFixed(1) + '% per extra chain</td><td>empty list → 1.000x</td></tr>' +
   '<tr><td>gecko_id / symbol</td><td>separates traded protocols from the ranked board</td><td>both null = records no token (the snapshot\'s record, not proof none exists)</td></tr>' +
   '</tbody></table>' +
   '<p class="note">EV weights each category\'s token-record rate (share already recording a token, shrunk toward the global rate with 10 pseudo-protocols). The snapshot has no airdrop history, so the 5% pool stays a labelled scenario. Every parameter — Huber slope ' + E[1].toFixed(2) + ', offsets, odds weights, grid-searched shrink and weights — is fitted from these fields; no name is hardcoded.</p></details>';
 })();
 (function () {
  var withComps = D.cats.filter(function (c) { return c[1] >= 3; }).sort(function (a, b) { return b[3] - a[3]; });
  var fallback = D.cats.filter(function (c) { return c[1] < 3; });
  var rows = withComps.map(function (c) {
   var iqr = (c[5] !== null && c[6] !== null) ? c[5].toFixed(2) + 'x–' + c[6].toFixed(2) + 'x' : 'n/a';
   return '<tr>' + tc(esc(c[0])) + nc(c[1]) + nc('<b>' + c[7].toFixed(2) + 'x</b>') + nc(c[3].toFixed(2) + 'x') + nc(iqr) + '</tr>';
  }).join('');
  el('cat-table').innerHTML =
   '<h3>Category offsets</h3><table><thead><tr><th>Category</th>' + nh('Comparables') + '' + nh('Size-curve offset') + '' + nh('Flat median (evidence)') + '' + nh('Middle half') + '</tr></thead><tbody>' +
   rows + '</tbody></table><p class="note">The offset multiplies the curve: above 1x, peers carry more market cap than TVL predicts. Median log residual shrunk by n/(n+' + G[1] + ') (grid-picked), so thin categories stay near 1x; the other ' + fallback.length + ' categories have fewer than 3 traded comparables and use the global median multiple of ' +
   D.gmed.toFixed(2) + 'x as peer evidence. A narrow middle half means firm peer evidence; a wide one, treat it as rough.</p>';
 })();
 (function () {
  var rows = D.live.map(function (l) {
   return '<tr><td><span class="pname">' + esc(l[0]) + '</span> <span class="sym">' + esc(l[1] || '') + '</span></td>' +
    tc(esc(catN(l[2]))) + nc(us(l[3])) + nc(us(l[4])) + nc('<b>' + l[5].toFixed(2) + 'x</b>') + '</tr>';
  }).join('');
  el('live').innerHTML =
   '<h2>Already trading — comparables</h2>' +
   '<p class="lede">These protocols already have a token, so they are <b>not</b> ranked. Their market caps fit the size curve and their ratios anchor the offsets. The ' +
   cm(D.trading) + ' trading protocols are separated from the ' + cm(D.pre) + ' pre-token rows the board ranks.</p>' +
   '<table><thead><tr><th>Protocol</th><th>Category</th>' + nh('TVL') + '' + nh('Market cap') + '' + nh('Mcap / TVL') + '</tr></thead><tbody>' +
   rows + '</tbody></table>';
 })();
 function parseHash() {
  var h = location.hash || '#/';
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
  ['q', 'cat', 'chain', 'min', 'status', 'sort', 'dir', 'page', 'cmp'].forEach(function (k) {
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
   status: p.status || '', sort: p.sort || 'rank', dir: p.dir || '', page: p.page || '1',
   cmp: p.cmp || '',
  };
  var cmpSet = state.cmp ? state.cmp.split(',').filter(function (s) { return bySlug[s]; }).slice(0, 2) : [];
  var rows = D.rows.filter(function (r) {
   if (state.q && (r[2] + ' ' + r[1] + ' ' + catN(r[3]) + ' ' + chn(r).join(' ')).toLowerCase().indexOf(state.q.toLowerCase()) < 0) return false;
   if (state.cat && catN(r[3]) !== state.cat) return false;
   if (state.chain && chn(r).indexOf(state.chain) < 0) return false;
   if (state.min && r[5] < Number(state.min)) return false;
   if (state.status === 'genuine' && isProd(r)) return false;
   if (state.status === 'product' && !isProd(r)) return false;
   if (state.status === 'watchlist' && !r[15]) return false;
   return true;
  });
  var filtering = !!(state.q || state.cat || state.chain || state.min || state.status);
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
  var nGenuine = D.rows.filter(function (r) { return !isProd(r); }).length;
  var statusOpts = [['', 'All token statuses (' + cm(D.rows.length) + ')'], ['genuine', 'Pre-token · genuine (' + cm(nGenuine) + ')'], ['product', 'Traded products · token live (' + cm(D.rows.length - nGenuine) + ')'], ['watchlist', 'Watchlist only (' + D.wl[1] + ')']].map(function (o) {
   return '<option value="' + o[0] + '"' + (state.status === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
  }).join('');
  var catCounts = {};
  D.rows.forEach(function (r) { var n = catN(r[3]); catCounts[n] = (catCounts[n] || 0) + 1; });
  var topCats = Object.keys(catCounts).sort(function (a, b) { return catCounts[b] - catCounts[a]; }).slice(0, 6);
  var chips = '<button type="button" class="fchip' + (!state.cat ? ' on' : '') + '" data-cat="">All categories</button>' + topCats.map(function (n) {
   return '<button type="button" class="fchip' + (state.cat === n ? ' on' : '') + '" data-cat="' + esc(n) + '">' + esc(n) + ' · ' + catCounts[n] + '</button>';
  }).join('');
  function th(key, label, num) {
   var active = state.sort === key;
   var arr = active ? ' <span class="arr">' + (state.dir === 'asc' ? '▲' : '▼') + '</span>' : '';
   return '<th class="sortable' + (num ? ' num' : '') + '" data-sort="' + key + '">' + label + arr + '</th>';
  }
  var body = pageRows.map(function (r) {
   var tags = (r[15] ? '<span class="tag wl">Watchlist</span>' : '') + (isProd(r) ? '<span class="tag prod">Traded product</span>' : '');
   var w = Math.max(2, Math.round(100 * Math.log10(r[8] + 1) / Math.log10(maxImplied + 1)));
   var medal = r[0] <= 3 ? ' medal m' + r[0] : '';
   var checked = cmpSet.indexOf(r[1]) >= 0 ? ' checked' : '';
   var range = r[26] !== null ? '<div class="range">rank ' + r[26] + '–' + r[27] + ' · top-10 ' + po(r[28]) + '</div>' : '';
   return '<tr class="row" data-slug="' + esc(r[1]) + '">' +
    '<td class="cmp-cell"><input type="checkbox" class="cmp-box" data-slug="' + esc(r[1]) + '"' + checked + '></td>' +
    '<td class="rank' + medal + '">' + r[0] + range + '</td>' +
    '<td><span class="pname">' + esc(r[2]) + '</span>' + tags + '<div class="pslug">' + esc(r[1]) + '</div></td>' +
    '<td>' + esc(catN(r[3])) + '<div class="chains">' + esc(chn(r).slice(0, 3).join(', ')) + (r[4].length > 3 ? ' +' + (r[4].length - 3) : '') + '</div></td>' +
    nc(us(r[5])) +
    nc(pct(r[6])) +
    nc(ag(r[7])) +
    nc(r[9].toFixed(2) + 'x<div class="odds">odds ' + po(r[25]) + '</div>') +
    nc('<span class="implied">' + us(r[8]) + '</span><div class="bar"><i style="width:' + w + '%"></i></div><div class="planline">plan ≤ ' + us(r[20]) + ' · ' + r[19] + ' wks</div>') +
    nc('<span class="ev">' + us(r[33]) + '–' + us(r[34]) + '</span><div class="odds">rate ' + po(r[32]) + '</div>') + '</tr>';
  }).join('');
  var cmpBar = cmpSet.length
   ? '<div class="cmp-bar"><span>Compare: <b>' + cmpSet.map(function (s) { return esc(bySlug[s][2]); }).join('</b> vs <b>') + '</b>' +
    (cmpSet.length === 2 ? '' : ' — tick one more') + '</span>' +
    (cmpSet.length === 2 ? '<a class="btn" href="#/compare?a=' + encodeURIComponent(cmpSet[0]) + '&b=' + encodeURIComponent(cmpSet[1]) + '">Compare side by side →</a>' : '') +
    '<button type="button" class="btn ghost" id="cmp-clear">Clear</button></div>'
   : '';
  view.innerHTML =
   '<section class="panel"><div class="board-head"><h2>Pre-token radar</h2>' +
   '<div class="filters">' +
   '<input type="search" id="f-q" placeholder="Search name, slug, category, chain… ( / )" value="' + esc(state.q) + '">' +
   '<select id="f-status">' + statusOpts + '</select>' +
   '<select id="f-cat">' + catOpts + '</select><select id="f-chain">' + chainOpts + '</select><select id="f-min">' + minOpts + '</select>' +
   (filtering ? '<button type="button" class="btn ghost" id="f-clear">Clear filters</button>' : '') +
   '<button type="button" class="btn" id="csv-btn">Export CSV (' + cm(rows.length) + ' rows)</button>' +
   '</div><div class="fchips">' + chips + '</div></div>' + cmpBar +
   '<p class="count">Showing <b>' + cm(pageRows.length) + '</b> of <b>' + cm(rows.length) + '</b> matching protocols (board: ' + cm(D.rows.length) + ' pre-token rows, watchlist ' + D.wl[0] + '/' + D.wl[1] + '). Click a row for its breakdown and farm plan; tick two boxes to compare; click a header to sort. Rank ranges are bootstrap p10–p90; EV is the token-rate-weighted share of a 5% pool across 50,000–1,000 farmers (scenario).</p>' +
   '<table><thead><tr><th aria-label="Compare"></th>' + th('rank', 'Rank') + '<th>Protocol</th><th>Category / chains</th>' + th('tvl', 'TVL', 1) + th('chg', '7d', 1) + th('age', 'No-token age', 1) + th('mult', 'Eff. multiple', 1) + th('implied', 'Implied value', 1) + th('ev', 'EV', 1) + '</tr></thead><tbody>' +
   (body || '<tr><td colspan="9">No protocols match these filters.</td></tr>') + '</tbody></table>' +
   '<div class="pager"><button id="pg-prev"' + (page <= 1 ? ' disabled' : '') + '>← Prev</button><span>Page ' + page + ' of ' + Math.max(1, Math.ceil(rows.length / PAGE)) + '</span><button id="pg-next"' + (page * PAGE >= rows.length ? ' disabled' : '') + '>Next →</button></div>' +
   '</section>';
  function go(patch) {
   var next = Object.assign({}, state, patch);
   if (!patch.page) next.page = '1';
   location.hash = boardHash(next);
  }
  [['f-q', 'input', 'q'], ['f-cat', 'change', 'cat'], ['f-chain', 'change', 'chain'], ['f-min', 'change', 'min'], ['f-status', 'change', 'status']].forEach(function (f) {
   el(f[0]).addEventListener(f[1], function (e) { var patch = {}; patch[f[2]] = e.target.value; go(patch); });
  });
  qsa('.fchip', function (el) {
   el.addEventListener('click', function () { go({ cat: el.getAttribute('data-cat') }); });
  });
  var fClear = el('f-clear');
  if (fClear) fClear.addEventListener('click', function () { go({ q: '', cat: '', chain: '', min: '', status: '' }); });
  qsa('th.sortable', function (el) {
   el.addEventListener('click', function () {
    var k = el.getAttribute('data-sort');
    go({ sort: k, dir: state.sort === k && state.dir !== 'asc' ? 'asc' : '' });
   });
  });
  qsa('tr.row', function (el) {
   el.addEventListener('click', function () { location.hash = '#/p/' + el.getAttribute('data-slug'); });
  });
  qsa('.cmp-box', function (el) {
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
  var cmpClear = el('cmp-clear');
  if (cmpClear) cmpClear.addEventListener('click', function () { go({ cmp: '', page: state.page }); });
  el('csv-btn').addEventListener('click', function () {
   function cell(v) {
    var s = String(v === null || v === undefined ? '' : v);
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
   }
   var lines = ['rank,slug,name,category,chains,tvl_usd,chg7d_pct,age_days,implied_usd,multiple,size_curve_usd,cat_offset,momentum,age_adj,chain_adj,size_factor,peer_odds,rank_p10,rank_p90,top10_freq,breakeven,ev_10k_usd,ev_rate,ev_lo,ev_hi,data_flags,watchlist,traded_product,budget_usd,weeks,weekly_min,main_risk'];
   rows.forEach(function (r) {
    lines.push([r[0], r[1], r[2], catN(r[3]), chn(r).join('; '), r[5], r[6], r[7], r[8], r[9], r[23], r[24], r[10], r[11], r[12], r[13], r[25], r[26], r[27], r[28], r[29], r[30], r[32], r[33], r[34], r[35], r[15] ? 'yes' : 'no', isProd(r) ? 'yes' : 'no', r[20], r[19], r[21], r[22]].map(cell).join(','));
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
  var prev = el('pg-prev'), next = el('pg-next');
  if (prev) prev.addEventListener('click', function () { go({ page: String(page - 1) }); });
  if (next) next.addEventListener('click', function () { go({ page: String(page + 1) }); });
 }
 function renderDetail(slug) {
  var r = bySlug[slug];
  if (!r) { view.innerHTML = '<section class="panel"><p>Unknown protocol. <a href="#/">Back to the board</a></p></section>'; return; }
  var cat = D.cats[r[3]];
  var multNote = 'median log residual of ' + cat[8] + ' labelled ' + esc(cat[0]) + ' peer' + (cat[8] === 1 ? '' : 's') + ', shrunk n/(n+' + G[1] + ') by the grid search; flat peer median ratio ' + (cat[2] === null ? 'n/a (global ' + D.gmed.toFixed(2) + 'x)' : cat[2].toFixed(2) + 'x') + ' shown as evidence';
  var prodRow = isProd(r)
   ? '<tr>' + tc('× Traded-product discount') + nc(r[17].toFixed(2) + 'x') + tc('wrapped/staked/bridged/exchange product of a traded token; only residual governance value counted') + '</tr>'
   : '';
  var eqParts = [us(r[23]), r[24].toFixed(2) + 'x', r[10].toFixed(3) + 'x', r[11].toFixed(3) + 'x', r[12].toFixed(3) + 'x'];
  if (isProd(r)) eqParts.push(r[17].toFixed(2) + 'x');
  var equation = '<p class="equation">' + eqParts.join(' <span class="op">×</span> ') + ' <span class="op">=</span> <b>' + usd(r[8]) + '</b></p>' +
   '<p class="eq-labels">size curve(TVL) × category offset × momentum × age × chains' + (isProd(r) ? ' × traded-product discount' : '') + '</p>';
  var rangeText = r[26] !== null
   ? 'bootstrap rank range <b>' + r[26] + '–' + r[27] + '</b> (top-10 in ' + po(r[28]) + ' of ' + E[15] + ' refits)'
   : 'outside the bootstrapped top 40: no rank range claimed';
  var breakdown =
   equation +
   '<table class="breakdown"><tbody>' +
   '<tr>' + tc('Size curve at TVL ' + us(r[5])) + nc(usd(r[23])) + tc('exp(' + E[2].toFixed(2) + ') × TVL<sup>' + E[1].toFixed(2) + '</sup>; size factor vs flat multiple ' + r[13].toFixed(3) + 'x') + '</tr>' +
   '<tr>' + tc('× Category offset') + nc(r[24].toFixed(2) + 'x') + tc(multNote + '; effective multiple ' + r[9].toFixed(2) + 'x per $1 of TVL') + '</tr>' +
   '<tr>' + tc('× Momentum (7-day)') + nc(r[10].toFixed(3) + 'x') + tc('7-day TVL change ' + (r[6] === null ? 'not reported' : (r[6] > 0 ? '+' : '') + r[6].toFixed(1) + '%') + ' on a tanh curve at grid weight ' + G[2] + ' (' + ((Math.pow(0.85, G[2]) - 1) * 100).toFixed(1) + '%..+' + ((Math.pow(1.25, G[2]) - 1) * 100).toFixed(1) + '%)') + '</tr>' +
   '<tr>' + tc('× Age premium') + nc(r[11].toFixed(3) + 'x') + tc((r[7] === null ? 'listing date not reported' : r[7] + ' days with no token recorded') + ', grid weight ' + G[3] + ', capped at +' + ((Math.pow(1.12, G[3]) - 1) * 100).toFixed(1) + '%') + '</tr>' +
   '<tr>' + tc('× Chain breadth') + nc(r[12].toFixed(3) + 'x') + tc(r[4].length + ' chain' + (r[4].length === 1 ? '' : 's') + ', grid weight ' + G[4] + ': +' + ((Math.pow(1.015, G[4]) - 1) * 100).toFixed(1) + '% per extra chain') + '</tr>' +
   prodRow +
   '<tr class="total">' + tc('= Implied value (rank #' + r[0] + ')') + nc(usd(r[8])) + tc(rangeText) + '</tr>' +
   '</tbody></table>' +
   '<div class="odds-box"><h3>Peer odds: ' + po(r[25]) + '</h3><p>Modelled chance its market-cap/TVL lands <b>above the category median</b> (logistic fit on ' + E[0] + ' traded peers, LOO AUC ' + E[10].toFixed(2) + '). Its TVL is at the <b>' + Math.round(r[31] * 100) + 'th percentile</b> of category peers. Odds reward small, old, multi-chain peers; value rewards size — a low-odds leader is farmed for scale, not ratio upside.</p></div>';
  var compsList = D.liveCat[String(r[3])] || [];
  var comps = compsList.map(function (l) {
   return '<tr>' + tc(esc(l[0]) + ' <span class="sym">' + esc(l[1] || '') + '</span>') + nc(us(l[2])) + nc(us(l[3])) + nc('<b>' + l[4].toFixed(2) + 'x</b>') + '</tr>';
  }).join('');
  var iqrText = (cat[5] !== null && cat[6] !== null)
   ? ' The middle half of this category\'s traded ratios runs ' + cat[5].toFixed(2) + 'x–' + cat[6].toFixed(2) + 'x around its ' + (cat[2] === null ? 'n/a' : cat[2].toFixed(2) + 'x') + ' median.'
   : '';
  var medianRow = cat[4] ? '' :
   '<tr class="median-row"><td colspan="3">Category median ratio, peer evidence (' + cat[1] + ' traded comparables); offset in force ' + r[24].toFixed(2) + 'x</td>' + nc(cat[2] === null ? 'n/a' : cat[2].toFixed(2) + 'x') + '</tr>';
  var compNote = cat[4]
   ? 'Context only: under 3 traded comparables here, so peer evidence falls back to the global median ' + D.gmed.toFixed(2) + 'x and the offset stays near 1x. Comparables are never ranked.'
   : 'These trading protocols anchor the ' + r[24].toFixed(2) + 'x offset (their residuals around the curve); they are not ranked.' + iqrText;
  var compHtml = comps
   ? '<h3>Comparables in ' + esc(cat[0]) + '</h3><table><thead><tr><th>Protocol</th>' + nh('TVL') + '' + nh('Market cap') + '' + nh('Mcap/TVL') + '</tr></thead><tbody>' + comps + medianRow + '</tbody></table><p class="note">' + compNote + '</p>'
   : '<h3>Traded comparables</h3><p class="note">' + esc(cat[0]) + ' has under 3 traded comparables, so the offset stays near 1x and peer evidence uses the global median ' + D.gmed.toFixed(2) + 'x.</p>';
  function evCell(share, n) {
   var ev = r[8] * share / n;
   return '<td class="num' + (ev >= r[20] ? ' ev-ok' : '') + '">' + us(ev) + '</td>';
  }
  var prorata =
   '<h3>Pro-rata farm economics</h3>' +
   '<table><thead><tr><th>Pool share of value</th>' + nh('1,000 farmers') + '' + nh('10,000 farmers') + '' + nh('50,000 farmers') + '</tr></thead><tbody>' +
   '<tr><td>2% pool (' + us(r[8] * 0.02) + ')</td>' + evCell(0.02, 1000) + evCell(0.02, 10000) + evCell(0.02, 50000) + '</tr>' +
   '<tr><td>5% pool (' + us(r[8] * 0.05) + ')</td>' + evCell(0.05, 1000) + evCell(0.05, 10000) + evCell(0.05, 50000) + '</tr>' +
   '<tr><td>10% pool (' + us(r[8] * 0.10) + ')</td>' + evCell(0.10, 1000) + evCell(0.10, 10000) + evCell(0.10, 50000) + '</tr>' +
   '</tbody></table>' +
   '<p class="note">Scenario: <b>if</b> a launch set aside that share, one share is pool ÷ farmers. Weighted by the category token-record rate <b>' + po(r[32]) + '</b>, the 5% pool pays <b>' + us(r[33]) + '–' + us(r[34]) + '</b> across 50,000–1,000 farmers, breaking even at <b>' + cm(r[29]) + '</b>. A base rate, not a promise.</p>';
  var peers = D.rows.filter(function (x) { return x[3] === r[3]; }).sort(function (a, b) { return b[8] - a[8]; });
  var pi = 0;
  peers.forEach(function (x, i) { if (x[1] === r[1]) pi = i; });
  var peerRows = peers.slice(Math.max(0, pi - 2), pi + 3).map(function (x) {
   var cur = x[1] === r[1];
   return '<tr' + (cur ? ' class="peer-cur"' : '') + '>' + tc(cur ? '<b>' + esc(x[2]) + '</b> · this protocol' : '<a href="#/p/' + esc(x[1]) + '">' + esc(x[2]) + '</a>') + nc('#' + x[0]) + nc(us(x[8])) + nc(us(x[33]) + '–' + us(x[34])) + tc(dataShort(x)) + '</tr>';
  }).join('');
  var peerHtml = '<h3>Neighbours in ' + esc(cat[0]) + '</h3>' +
   '<table><thead><tr><th>Protocol</th>' + nh('Rank') + '' + nh('Implied value') + '' + nh('EV range') + '<th>Snapshot data</th></tr></thead><tbody>' + peerRows + '</tbody></table>' +
   '<p class="note">Nearest by implied value among ' + peers.length + ' ' + esc(cat[0]) + ' rows (position ' + (pi + 1) + ' in category). The offset is set by traded peers; these are the rows it prices against.</p>';
  function stepWeek(s) {
  var w = null, m;
  var re = /week (\d+)|(\d+) weeks/gi;
  while ((m = re.exec(s)) !== null) { var n = Number(m[1] || m[2]); if (w === null || n < w) w = n; }
  return w;
 }
 function stepTitle(s) {
  var c = s.indexOf(':');
  if (c > 0 && c < 48) return s.slice(0, c);
  return s.split(' ').slice(0, 7).join(' ') + '…';
 }
 function stepMeta(s) {
  var cost = s.match(/\$[\d,]*\d/);
  var time = s.match(/\d+\s*(?:minutes|min|hours|hour)/i);
  return [cost ? cost[0] : '', time ? time[0] : ''].filter(Boolean).join(' · ');
 }
 // Week one = the plan's opening steps (setup, core, cadence run
 // from day one whatever later weeks they mention), steps naming
 // no week (standing guards and triggers), and deadline steps
 // ("before week 3"). Deadline steps always make the list.
 var fwDays = [1, 2, 3, 5, 7];
 var fwCand = r[18].map(function (s, i) { return { s: s, i: i, dl: /before week/i.test(s), w: stepWeek(s) }; })
  .filter(function (x) { return x.i < 3 || x.w === null || x.dl; });
 var fwDl = fwCand.filter(function (x) { return x.dl; });
 var fwPicked = fwCand.length > 5 ? fwCand.slice(0, 5 - fwDl.length).concat(fwDl) : fwCand;
 var fwItems = fwPicked.map(function (x, i) {
  var meta = stepMeta(x.s);
  return '<li><b>Day ' + fwDays[i] + '</b> ' + esc(stepTitle(x.s)) + (meta ? ' <span class="fw-meta">' + esc(meta) + '</span>' : '') + '</li>';
 }).join('');
 var firstWeek = fwItems
  ? '<h3>First 7 days</h3><ol class="fw">' + fwItems + '</ol><p class="note">Week-one slice of the plan below, in step order; week-3+ steps stay in the full checklist.</p>'
  : '';

 var steps = r[18].map(function (s, i) {
   return '<li><label><input type="checkbox" id="step-' + i + '">' + esc(s) + '</label></li>';
  }).join('');
  var tags = (r[15] ? '<span class="tag wl">Watchlist</span>' : '') + (isProd(r) ? '<span class="tag prod">Traded product</span>' : '');
  var planGlance =
   '<div class="plan-glance">' +
   '<span class="pg"><b>' + usd(r[20]) + '</b> all-in cost cap</span>' +
   '<span class="pg"><b>' + r[19] + ' weeks</b> horizon</span>' +
   '<span class="pg"><b>' + r[21] + ' min</b> a week</span>' +
   '<span class="pg"><b>' + r[18].length + ' steps</b>, each costed</span>' +
   '<span class="pg"><b>EV ' + us(r[33]) + '–' + us(r[34]) + '</b> at ' + po(r[32]) + ' category token rate</span>' +
   '<span class="pg risk"><b>Main risk:</b> ' + esc(r[22]) + '</span>' +
   '</div>';
  var cmpOpts = D.rows.filter(function (x) { return x[1] !== r[1]; }).map(function (x) {
   return '<option value="' + esc(x[1]) + '">#' + x[0] + ' ' + esc(x[2]) + '</option>';
  }).join('');
  view.innerHTML =
   '<a class="back" href="#/">← Back to the pre-token radar</a>' +
   '<section class="panel"><div class="detail-head"><h2>' + esc(r[2]) + '</h2>' + tags +
   '<div class="big"><div class="v">' + usd(r[8]) + '</div><div class="l">Implied value · rank #' + r[0] + ' of ' + cm(D.rows.length) + (r[26] !== null ? ' · bootstrap ' + r[26] + '–' + r[27] : '') + ' · peer odds ' + po(r[25]) + '</div></div></div>' +
   '<p class="facts">' + esc(cat[0]) + ' · ' + esc(chn(r).join(', ')) + ' · TVL ' + usd(r[5]) + ' · 7-day ' + (r[6] === null ? 'n/a' : (r[6] > 0 ? '+' : '') + r[6].toFixed(1) + '%') +
   ' · tracked since ' + esc(r[16] || 'n/a') + ' (' + ag(r[7]) + ' with no token recorded)' + (r[15] ? ' · on the 40-protocol watchlist' : '') + completeness(r) + '</p>' +
   '<div class="detail-grid"><div><h3>Model breakdown</h3>' + breakdown + peerHtml + compHtml + prorata + '</div>' +
   '<div><h3>Farm plan checklist</h3>' + planGlance + firstWeek + '<ol class="farm">' + steps + '</ol><p class="note">Capital is scaled to the TVL band and bent by the 7-day move and tracked age; every step names its cost and time, and the plan ends with numeric exit triggers. A research checklist, not financial advice.</p>' +
   '<div class="cmp-pick"><label>Compare with <select id="cmp-with">' + cmpOpts + '</select></label> <button type="button" class="btn" id="cmp-go">Compare →</button></div></div></div></section>';
  el('cmp-go').addEventListener('click', function () {
   location.hash = '#/compare?a=' + encodeURIComponent(r[1]) + '&b=' + encodeURIComponent(el('cmp-with').value);
  });
  scrollTo(0, 0);
 }
 function renderCompare(p) {
  var a = bySlug[p.a || ''], b = bySlug[p.b || ''];
  if (!a || !b || a === b) {
   view.innerHTML = '<section class="panel"><p>Pick two different protocols to compare. <a href="#/">Back to the board</a></p></section>';
   return;
  }
  function factorRow(label, va, vb, note) {
   return '<tr>' + tc(label) + nc(va) + nc(vb) + tc(note) + '</tr>';
  }
  function head(r) {
   var tags = (r[15] ? '<span class="tag wl">Watchlist</span>' : '') + (isProd(r) ? '<span class="tag prod">Traded product</span>' : '');
   return '<div class="cmp-head"><div class="cmp-rank">#' + r[0] + '</div><h3><a href="#/p/' + esc(r[1]) + '">' + esc(r[2]) + '</a></h3>' + tags +
    '<div class="cmp-val">' + usd(r[8]) + '</div><div class="cmp-sub">implied value · ' + esc(catN(r[3])) + ' · ' + esc(chn(r).join(', ')) + '</div></div>';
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
   '<table class="breakdown"><thead><tr><th>Factor</th>' + nh('' + esc(a[2]) + '') + '' + nh('' + esc(b[2]) + '') + '<th>Reading</th></tr></thead><tbody>' +
   factorRow('TVL (snapshot)', usd(a[5]), usd(b[5]), 'locked at the snapshot date') +
   factorRow('Size curve at TVL', usd(a[23]), usd(b[23]), 'exp(a) × TVL^b, b = ' + E[1].toFixed(2) + ': size pays sub-linearly') +
   factorRow('× Category offset', a[24].toFixed(2) + 'x', b[24].toFixed(2) + 'x', 'shrunk median peer residual; multiples ' + a[9].toFixed(2) + 'x vs ' + b[9].toFixed(2) + 'x') +
   factorRow('× Momentum (7-day)', a[10].toFixed(3) + 'x', b[10].toFixed(3) + 'x', '7-day TVL change ' + (a[6] === null ? 'n/a' : (a[6] > 0 ? '+' : '') + a[6].toFixed(1) + '%') + ' vs ' + (b[6] === null ? 'n/a' : (b[6] > 0 ? '+' : '') + b[6].toFixed(1) + '%')) +
   factorRow('× Age premium', a[11].toFixed(3) + 'x', b[11].toFixed(3) + 'x', ag(a[7]) + ' vs ' + ag(b[7]) + ' with no token recorded') +
   factorRow('× Chain breadth', a[12].toFixed(3) + 'x', b[12].toFixed(3) + 'x', a[4].length + ' vs ' + b[4].length + ' chains') +
   (isProd(a) || isProd(b) ? factorRow('× Traded-product discount', a[17].toFixed(2) + 'x', b[17].toFixed(2) + 'x', 'traded-token products count residual value only') : '') +
   factorRow('Peer odds', po(a[25]), po(b[25]), 'chance of beating the category median (LOO AUC ' + E[10].toFixed(2) + ')') +
   factorRow('Bootstrap rank range', a[26] === null ? '—' : a[26] + '–' + a[27], b[26] === null ? '—' : b[26] + '–' + b[27], 'p10–p90 over ' + E[15] + ' refits; overlap = a band, not an order') +
   factorRow('Expected value (weighted)', us(a[33]) + '–' + us(a[34]), us(b[33]) + '–' + us(b[34]), '5% pool × token-record rate (' + po(a[32]) + ' vs ' + po(b[32]) + '), 50k–1k farmers; breakeven ' + cm(a[29]) + ' vs ' + cm(b[29]) + ' farmers') +
   '<tr class="total">' + tc('= Implied value') + nc(usd(a[8])) + nc(usd(b[8])) + tc(esc(leader[2]) + ' leads by ' + ratio + 'x') + '</tr>' +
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
   '<div class="cmp-bars"><div>' + bar(a) + '<span>' + esc(a[2]) + ' · ' + us(a[8]) + '</span></div><div>' + bar(b) + '<span>' + esc(b[2]) + ' · ' + us(b[8]) + '</span></div></div>' +
   '<p class="note">' + esc(leader[2]) + ' (#' + leader[0] + ') is valued ' + ratio + 'x ' + esc(trailer[2]) + ' (#' + trailer[0] + '). The factor table shows where the gap comes from — size curve first, then each category offset. Farming caps: ' + esc(a[2]) + ' ' + usd(a[20]) + ' over ' + a[19] + ' weeks; ' + esc(b[2]) + ' ' + usd(b[20]) + ' over ' + b[19] + ' weeks. Both plans end with numeric exit triggers.</p>' +
   table +
   '<div class="cmp-plans">' + planCol(a) + planCol(b) + '</div></section>';
  scrollTo(0, 0);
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
 addEventListener('hashchange', render);
 document.addEventListener('keydown', function (e) {
  var tag = (e.target && e.target.tagName) || '';
  var typing = tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA';
  if (e.key === '/' && !typing) {
   var q = el('f-q');
   if (q) { e.preventDefault(); q.focus(); q.select(); }
  } else if (e.key === 'Escape') {
   var h = parseHash();
   if (h.path !== '#/' && h.path !== '#') location.hash = '#/';
  }
 });
 render();
})();