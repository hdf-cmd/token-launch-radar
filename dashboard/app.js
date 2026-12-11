// Token Launch Radar dashboard. Plain DOM, no network: every figure
// comes from RADAR_DATA (zdata.js, written by main.ts).
// Routes: #/ board, #/p/<slug> detail, #/compare?a=<slug>&b=<slug>.
// Row/evidence array layouts are documented in lib/model.ts dataScript.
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
 var G = D.evidence[20]; // launch grid: [combos, shrink, wMom, wAge, wChain, maeC, maeV7, w2C, w2V7, t20C, t20V7, top5, ablation]
 var OD = D.evidence[13]; // odds: [n, pos, auc, brier, baseBrier, terms, coef, ablation, calib]
 var ODDS_NAMES = ['log TVL', 'tracked age', 'chain breadth', '7-day momentum', 'category token rate', 'listing date unreported'];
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
  [cm(D.pre), 'genuine pre-token ranked', 'no token recorded, not a traded-token product'],
  [D.wl[0] + ' / ' + D.wl[1], 'watchlist covered', 'all 40 house-watchlist protocols'],
  [us(D.rows[0][8]), 'top implied value', esc(D.rows[0][2]) + ' leads the board'],
 ].map(function (s) {
  return '<div class="stat"><div class="n">' + s[0] + '</div><div class="l">' + s[1] + '</div><div class="d">' + s[2] + '</div></div>';
 }).join('');
 (function () {
  var A = D.acct;
  el('accounting').innerHTML =
   '<div class="ec-head"><h2>Universe accounting: every protocol counted once</h2><span class="ec-tag">snapshot rule, no floor</span></div>' +
   '<div class="acct-flow">' +
   '<span class="acct-n"><b>' + cm(A[0]) + '</b> scanned</span><span class="acct-op">=</span>' +
   '<span class="acct-n"><b>' + cm(A[7]) + '</b> ranked (genuine pre-token)</span><span class="acct-op">+</span>' +
   '<span class="acct-n"><b>' + cm(A[1]) + '</b> already trading (comparables)</span><span class="acct-op">+</span>' +
   '<span class="acct-n"><b>' + cm(A[2]) + '</b> traded-token products excluded</span></div>' +
   '<p class="note">Excluded: ' + cm(A[3]) + ' product categories (Bridge, Liquid Staking, CEX…), ' + cm(A[4]) + ' version-marked, ' + cm(A[5]) + ' wrapped/staked, ' + cm(A[6]) + ' exchange-named. A discounted board let exchanges into its top 50; this one excludes them. The watchlist sits inside the ranked ' + cm(A[7]) + '.</p>';
 })();
 var E = D.evidence;
 (function () {
  var chips = [
   ['Launch value', 'Huber curve over ' + E[0] + ' traded peers (slope ' + E[1].toFixed(2) + ', doubling TVL ×' + E[3].toFixed(2) + '), offset shrunk n/(n+' + G[1] + '), momentum weight ' + G[2] + '; age/chains dropped from launch by LOO selection'],
   ['Launch odds', 'ridge logistic on ' + OD[0] + ' protocols (' + OD[1] + ' record a token): ' + OD[5].map(function (t) { return ODDS_NAMES[t]; }).join(', ') + '. LOO AUC ' + OD[2].toFixed(2) + ', Brier ' + OD[3].toFixed(3) + ' vs ' + OD[4].toFixed(3)],
   ['Implied = launch × odds', 'expected value, not a promise. ' + cm(D.acct[2]) + ' products excluded, ' + cm(D.pre) + ' genuine ranked, bootstrap ranges on the top 40'],
  ];
  el('model-strip').innerHTML =
   '<div class="ms-head"><span class="ms-title">The model, on one line</span>' +
   '<span class="ms-eq">implied = [exp(' + E[2].toFixed(2) + ') × TVL<sup>' + E[1].toFixed(2) + '</sup> × offset × momentum] × launch odds</span>' +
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
  var L8 = E[4], L7 = E[5];
  var topCal = E[14][4];
  var cards = [
   ['MAE ' + E[8].toFixed(3), 'v8 launch LOO log error', 'v7 model ' + E[9].toFixed(3) + ' on the same ' + E[0] + ' peers; median ' + L8[0].toFixed(2) + ' vs ' + L7[0].toFixed(2)],
   [po(L8[1]) + ' within 2×', 'v8 launch accuracy', 'v7 ' + po(L7[1]) + ' · flat multiple ' + po(E[6][1]) + ' · two-fold MAE ' + E[21][0].toFixed(3) + ' vs v7 ' + E[21][2].toFixed(3)],
   ['AUC ' + OD[2].toFixed(2), 'launch-odds discrimination', 'Brier ' + OD[3].toFixed(3) + ' vs base-rate ' + OD[4].toFixed(3) + ' (n = ' + OD[0] + '); every kept term priced below'],
   [E[23] + ' of top 10 hold', 'bootstrap stability', E[22] + ' refits resampling peers and odds universe; top-40 ranks carry p10–p90 ranges'],
  ];
  el('evidence-cover').innerHTML =
   '<div class="ec-head"><h2>Evidence first: held-out tests for both halves of the model</h2>' +
   '<span class="ec-tag">LOO · launch n = ' + E[0] + ' · odds n = ' + OD[0] + '</span></div>' +
   '<p class="lede">Launch value is tested where outcomes exist: each traded peer is predicted by a model fitted <b>without it</b>, v8 raced against v7 on the identical protocol. Odds are tested on the token-record label. Caveat: the top launch quintile\'s median prediction (' + us(topCal[1]) + ') runs ' + (topCal[1] / topCal[2]).toFixed(1) + '× its median outcome (' + us(topCal[2]) + ') — read top launch values with that haircut.</p>' +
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
  var calRows = E[14].map(function (c, i) {
   var ratio = c[2] / c[1];
   var w = Math.round(100 * Math.min(ratio, 2) / 2);
   return '<tr>' + tc('Q' + (i + 1) + ' (n=' + c[0] + ')') + nc(us(c[1])) + nc(us(c[2])) + nc(ratio.toFixed(2) + '×') + tc('<span class="cal-bar"><i style="width:' + w + '%"></i></span>') + '</tr>';
  }).join('');
  var oddsRows = OD[8].map(function (c, i) {
   return '<tr>' + tc('Quartile ' + (i + 1) + ' (n=' + c[0] + ')') + nc(po(c[1])) + nc(po(c[2])) + '</tr>';
  }).join('');
  var pctRows = E[15].map(function (c) {
   return '<tr>' + nc(Math.round(c[1] * 100) + 'th') + nc('<b>' + Math.round(c[2] * 100) + 'th</b>') + nc(Math.round(c[3] * 100) + '–' + Math.round(c[4] * 100) + 'th') + nc(po(c[5])) + nc(c[0]) + '</tr>';
  }).join('');
  var r1 = D.rows[0];
  var TERM_NAMES = ['Category offset', 'Momentum', 'Age', 'Chains'];
  var ablRows = G[12].map(function (a) {
   var kept = a[0] === 0 || a[1] !== 0;
   return '<tr>' + tc(TERM_NAMES[a[0]]) + nc(a[0] === 0 ? 'shrink ' + a[1] : a[1]) + nc('<b>' + G[5].toFixed(3) + '</b>') + nc(a[2].toFixed(3)) + tc(kept ? 'kept: removing it worsens MAE' : 'dropped: switching it on at ' + a[3] + ' worsens MAE') + '</tr>';
  }).join('');
  var oddsAblRows = OD[7].map(function (a) {
   return '<tr>' + tc(ODDS_NAMES[a[0]]) + nc(OD[6][a[0] + 1].toFixed(2)) + nc('<b>' + OD[3].toFixed(3) + '</b>') + nc(a[1].toFixed(3)) + nc(a[2].toFixed(2)) + '</tr>';
  }).join('');
  var droppedOdds = ODDS_NAMES.filter(function (_, i) { return OD[5].indexOf(i) < 0; });
  el('health').innerHTML =
   '<h2>Backtest evidence: v8 vs v7, same held-out protocol</h2>' +
   '<p class="lede">Launch value, leave-one-out on the ' + E[0] + ' traded peers. The v7 combo sits inside the v8 grid, so v8 keeps it unless a change improves held-out error; launch gains are small — the ranking change comes from odds weighting and product exclusion.</p>' +
   '<table><thead><tr><th>Model (leave-one-out)</th>' + nh('MAE log') + '' + nh('Median log error') + '' + nh('Within 2×') + '' + nh('Within 3×') + '' + nh('Spearman') + '' + nh('Top-20') + '</tr></thead><tbody>' +
   '<tr>' + tc('<b>v8 launch (shrink ' + G[1] + ', weights ' + G[2] + '/' + G[3] + '/' + G[4] + ')</b>') + nc('<b>' + E[8].toFixed(3) + '</b>') + nc('<b>' + E[4][0].toFixed(2) + '</b>') + nc('<b>' + po(E[4][1]) + '</b>') + nc(po(E[4][2])) + nc(E[4][3].toFixed(2)) + nc(po(E[19][0])) + '</tr>' +
   '<tr>' + tc('v7 model (shrink 20, weights 0.5/0.5/0.5)') + nc(E[9].toFixed(3)) + nc(E[5][0].toFixed(2)) + nc(po(E[5][1])) + nc(po(E[5][2])) + nc(E[5][3].toFixed(2)) + nc(po(E[19][1])) + '</tr>' +
   '<tr>' + tc('Flat category multiple') + nc('—') + nc(E[6][0].toFixed(2)) + nc(po(E[6][1])) + nc(po(E[6][2])) + nc(E[6][3].toFixed(2)) + nc(po(E[19][2])) + '</tr>' +
   '<tr>' + tc('TVL only (global median)') + nc('—') + nc(E[7][0].toFixed(2)) + nc(po(E[7][1])) + nc(po(E[7][2])) + nc(E[7][3].toFixed(2)) + nc(po(E[19][3])) + '</tr>' +
   '</tbody></table>' +
   '<p class="note">Two-fold check (split by slug hash, fit one half, predict the other): v8 MAE ' + E[21][0].toFixed(3) + ' / within-2× ' + po(E[21][1]) + ' vs v7 ' + E[21][2].toFixed(3) + ' / ' + po(E[21][3]) + ' — the edge survives a split the selection never saw. Launch spots $100M+ tokens at AUC ' + E[10].toFixed(2) + '.</p>' +
   '<h3>Launch term selection (' + G[0] + ' combos, LOO)</h3>' +
   '<table><thead><tr><th>Term</th>' + nh('In force') + '' + nh('MAE in force') + '' + nh('MAE altered') + '<th>Verdict</th></tr></thead><tbody>' + ablRows + '</tbody></table>' +
   '<p class="note">Best combos: ' + G[11].map(function (c) { return 'shrink ' + c[0] + ' w ' + c[1] + '/' + c[2] + '/' + c[3] + ' (MAE ' + c[4].toFixed(3) + ')'; }).join(' · ') + '. Age leaves launch and enters through odds.</p>' +
   '<h3>Launch-odds model (LOO, n = ' + OD[0] + ')</h3>' +
   '<table><thead><tr><th>Term</th>' + nh('Coefficient') + '' + nh('Brier in force') + '' + nh('Brier without') + '' + nh('AUC without') + '</tr></thead><tbody>' + oddsAblRows + '</tbody></table>' +
   '<p class="note">Backward selection on LOO Brier: AUC <b>' + OD[2].toFixed(2) + '</b>, Brier <b>' + OD[3].toFixed(3) + '</b> vs base-rate ' + OD[4].toFixed(3) + '.' + (droppedOdds.length ? ' Dropped: ' + droppedOdds.join(', ') + '.' : '') + ' A cross-sectional base rate: read 70% as "protocols like this usually record a token", never as a date.</p>' +
   '<div class="health-grid"><div><h3>Launch calibration by quintile</h3>' +
   '<table><thead><tr><th>Quintile</th>' + nh('Predicted median') + '' + nh('Actual median') + '' + nh('Actual ÷ pred') + '<th></th></tr></thead><tbody>' + calRows + '</tbody></table>' +
   '<p class="note">Small protocols underpredicted, top quintile overpredicted.</p></div>' +
   '<div><h3>Odds calibration</h3>' +
   '<table><thead><tr><th>Odds quartile</th>' + nh('Predicted chance') + '' + nh('Actually records token') + '</tr></thead><tbody>' + oddsRows + '</tbody></table>' +
   '<p class="note">Predicted chances track actual rates by quartile.</p></div></div>' +
   '<div class="health-grid"><div><h3>Percentile calibration (deciles)</h3>' +
   '<table><thead><tr>' + nh('Predicted pct') + '' + nh('Median actual pct') + '' + nh('Actual p25–p75') + '' + nh('In 80% band') + '' + nh('n') + '</tr></thead><tbody>' + pctRows + '</tbody></table>' +
   '<p class="note">Directional but compressed — hence rank ranges.</p></div>' +
   '<div><h3>Error band</h3><p>Launch LOO residuals give an 80% band <b>' + E[16].toFixed(2) + '×–' + E[17].toFixed(2) + '×</b>; <b>' + po(E[18]) + '</b> of peers landed inside. Read launch values as band middles.</p>' +
   '<p class="note">All leave-one-out: no peer grades its own homework.</p></div></div>' +
   '<h3>Board values vs traded market caps</h3>' +
   '<table><thead><tr><th>Distribution</th>' + nh('Count') + '' + nh('Min') + '' + nh('p25') + '' + nh('Median') + '' + nh('p75') + '' + nh('Max') + '</tr></thead><tbody>' +
   distRow('Launch values (board)', H[5]) + distRow('Implied values (launch × odds)', imp) + distRow('Market caps (trading)', trd) +
   '</tbody></table>' +
   '<div class="health-grid"><div><h3>Board rows by implied value</h3>' + bandRows +
   '<p class="note"><b>' + H[4] + ' of ' + cm(imp[0]) + ' rows</b> land inside the traded middle half (' + us(trd[2]) + '–' + us(trd[4]) + '); only ' + H[3] + ' sit above it.</p></div>' +
   '<div><h3>Bootstrap rank ranges</h3><p>' + E[22] + ' refits resample peers and the odds universe and re-rank the board. <b>' + E[23] + ' of the base top 10</b> stay top-10 in at least half; overlapping ranges are a band, not an order.</p>' +
   '<h3>Rank 1 worked in full: ' + esc(r1[2]) + '</h3>' +
   '<p class="equation">' + us(r1[36]) + ' <span class="op">×</span> ' + po(r1[25]) + ' odds <span class="op">=</span> <b>' + usd(r1[8]) + '</b></p>' +
   '<p class="eq-labels">launch ' + us(r1[23]) + ' curve × ' + r1[24].toFixed(2) + 'x offset × ' + r1[10].toFixed(3) + 'x momentum at TVL ' + usd(r1[5]) + '; odds from ' + r1[37] + '/' + r1[38] + ' category token rate and its own figures — bootstrap ' + r1[26] + '–' + r1[27] + '.</p></div></div>';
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
   '<p>Snapshot frozen <b>' + esc(D.asof) + '</b>: ' + cm(D.scanned) + ' protocols ≥$5M TVL. Reruns are byte-identical.</p>' +
   '<table><thead><tr><th>Snapshot field</th><th>Used as</th><th>When missing</th></tr></thead><tbody>' +
   '<tr><td>tvl_usd</td><td>size-curve and odds input (log)</td><td>never missing</td></tr>' +
   '<tr><td>mcap_usd</td><td>launch fit target; defines labelled peers</td><td>null = no token recorded</td></tr>' +
   '<tr><td>change_7d</td><td>launch momentum (tanh, weight ' + G[2] + ') and odds momentum</td><td>null (' + missing.chg + ' board rows) → neutral factor, flagged</td></tr>' +
   '<tr><td>listed_at</td><td>tracked age in launch odds (dropped from launch value by LOO selection)</td><td>null (' + missing.listed + ' rows) → age 0 plus the unreported-listing indicator, flagged</td></tr>' +
   '<tr><td>category</td><td>launch offset (shrink n/(n+' + G[1] + ')) and odds category token rate</td><td>null (' + missing.cat + ' rows) → Uncategorized, global fallback</td></tr>' +
   '<tr><td>chains</td><td>chain breadth term, tested in both models (kept only where it earns its place)</td><td>empty list → log1p(0)</td></tr>' +
   '<tr><td>gecko_id / symbol</td><td>separates traded protocols from the board</td><td>both null = records no token (not proof none exists)</td></tr>' +
   '</tbody></table>' +
   '<p class="note">Implied already weights launch by odds, so pool scenarios are expected values. No airdrop history exists in the snapshot; pools stay labelled scenarios. No name is hardcoded.</p></details>';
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
   rows + '</tbody></table><p class="note">The offset multiplies the curve. Median log residual shrunk by n/(n+' + G[1] + ') (grid-picked), so thin categories stay near 1x; the other ' + fallback.length + ' categories have under 3 comparables and use the global median ' +
   D.gmed.toFixed(2) + 'x as peer evidence.</p>';
 })();
 (function () {
  var rows = D.live.map(function (l) {
   return '<tr><td><span class="pname">' + esc(l[0]) + '</span> <span class="sym">' + esc(l[1] || '') + '</span></td>' +
    tc(esc(catN(l[2]))) + nc(us(l[3])) + nc(us(l[4])) + nc('<b>' + l[5].toFixed(2) + 'x</b>') + '</tr>';
  }).join('');
  el('live').innerHTML =
   '<h2>Already trading — comparables</h2>' +
   '<p class="lede">These protocols already have a token, so they are <b>not</b> ranked; their market caps fit the launch curve and anchor the offsets. The ' +
   cm(D.trading) + ' trading protocols and ' + cm(D.acct[2]) + ' traded-token products are separated from the ' + cm(D.pre) + ' genuine pre-token rows the board ranks.</p>' +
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
  launch: function (a, b) { return b[36] - a[36] || a[0] - b[0]; },
  odds: function (a, b) { return b[25] - a[25] || a[0] - b[0]; },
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
  var statusOpts = [['', 'All genuine pre-token (' + cm(D.rows.length) + ')'], ['watchlist', 'Watchlist only (' + D.wl[1] + ')']].map(function (o) {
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
   var tags = (r[15] ? '<span class="tag wl">Watchlist</span>' : '');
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
    nc(us(r[36]) + '<div class="odds">' + r[9].toFixed(2) + 'x TVL</div>') +
    nc('<span class="oddsbig">' + po(r[25]) + '</span><div class="odds">cat ' + r[37] + '/' + r[38] + '</div>') +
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
   '<p class="count">Showing <b>' + cm(pageRows.length) + '</b> of <b>' + cm(rows.length) + '</b> matching protocols (board: ' + cm(D.rows.length) + ' genuine pre-token rows, watchlist ' + D.wl[0] + '/' + D.wl[1] + '). Implied = launch × odds. Click a row for its breakdown and farm plan; tick two boxes to compare. Rank ranges are bootstrap p10–p90; EV is the odds-weighted 5% pool share (scenario).</p>' +
   '<table><thead><tr><th aria-label="Compare"></th>' + th('rank', 'Rank') + '<th>Protocol</th><th>Category / chains</th>' + th('tvl', 'TVL', 1) + th('chg', '7d', 1) + th('age', 'No-token age', 1) + th('launch', 'Launch value', 1) + th('odds', 'Launch odds', 1) + th('implied', 'Implied value', 1) + th('ev', 'EV', 1) + '</tr></thead><tbody>' +
   (body || '<tr><td colspan="10">No protocols match these filters.</td></tr>') + '</tbody></table>' +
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
   var lines = ['rank,slug,name,category,chains,tvl_usd,chg7d_pct,age_days,launch_value_usd,launch_odds,implied_usd,launch_multiple,size_curve_usd,cat_offset,momentum,age_adj,chain_adj,size_factor,rank_p10,rank_p90,top10_freq,breakeven,ev_10k_usd,cat_token_rate,cat_traded,cat_total,ev_lo,ev_hi,data_flags,watchlist,budget_usd,weeks,weekly_min,main_risk'];
   rows.forEach(function (r) {
    lines.push([r[0], r[1], r[2], catN(r[3]), chn(r).join('; '), r[5], r[6], r[7], r[36], r[25], r[8], r[9], r[23], r[24], r[10], r[11], r[12], r[13], r[26], r[27], r[28], r[29], r[30], r[32], r[37], r[38], r[33], r[34], r[35], r[15] ? 'yes' : 'no', r[20], r[19], r[21], r[22]].map(cell).join(','));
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
  var eqParts = [us(r[23]), r[24].toFixed(2) + 'x', r[10].toFixed(3) + 'x'];
  var equation = '<p class="equation">' + eqParts.join(' <span class="op">×</span> ') + ' <span class="op">=</span> ' + us(r[36]) + ' launch <span class="op">×</span> ' + po(r[25]) + ' odds <span class="op">=</span> <b>' + usd(r[8]) + '</b></p>' +
   '<p class="eq-labels">size curve(TVL) × category offset × momentum = launch value; × launch odds = implied value</p>';
  var rangeText = r[26] !== null
   ? 'bootstrap rank range <b>' + r[26] + '–' + r[27] + '</b> (top-10 in ' + po(r[28]) + ' of ' + E[22] + ' refits)'
   : 'outside the bootstrapped top 40: no rank range claimed';
  function droppedNote(w, where) {
   return w === 0 ? 'dropped from launch value by LOO selection; enters through ' + where : 'weight ' + w + ' in force';
  }
  var breakdown =
   equation +
   '<table class="breakdown"><tbody>' +
   '<tr>' + tc('Size curve at TVL ' + us(r[5])) + nc(usd(r[23])) + tc('exp(' + E[2].toFixed(2) + ') × TVL<sup>' + E[1].toFixed(2) + '</sup>; size factor vs flat multiple ' + r[13].toFixed(3) + 'x') + '</tr>' +
   '<tr>' + tc('× Category offset') + nc(r[24].toFixed(2) + 'x') + tc(multNote + '; launch multiple ' + r[9].toFixed(2) + 'x per $1 of TVL') + '</tr>' +
   '<tr>' + tc('× Momentum (7-day)') + nc(r[10].toFixed(3) + 'x') + tc('7-day TVL change ' + (r[6] === null ? 'not reported' : (r[6] > 0 ? '+' : '') + r[6].toFixed(1) + '%') + ' on a tanh curve, LOO weight ' + G[2]) + '</tr>' +
   '<tr>' + tc('Age / chains in launch') + nc(r[11].toFixed(3) + 'x / ' + r[12].toFixed(3) + 'x') + tc('age: ' + droppedNote(G[3], 'launch odds') + '; chains: ' + droppedNote(G[4], 'the odds term test') + ' (' + (r[7] === null ? 'listing unreported' : r[7] + ' days tracked') + ', ' + r[4].length + ' chain' + (r[4].length === 1 ? '' : 's') + ')') + '</tr>' +
   '<tr>' + tc('= Launch value') + nc('<b>' + usd(r[36]) + '</b>') + tc('value if the token launched; LOO MAE ' + E[8].toFixed(3) + ', 80% band ' + E[16].toFixed(2) + '×–' + E[17].toFixed(2) + '×') + '</tr>' +
   '<tr>' + tc('× Launch odds') + nc('<b>' + po(r[25]) + '</b>') + tc('category base: ' + r[37] + '/' + r[38] + ' ' + esc(cat[0]) + ' protocols record a token; TVL percentile ' + Math.round(r[31] * 100)) + '</tr>' +
   '<tr class="total">' + tc('= Implied value (rank #' + r[0] + ')') + nc(usd(r[8])) + tc(rangeText) + '</tr>' +
   '</tbody></table>' +
   '<div class="odds-box"><h3>Launch odds: ' + po(r[25]) + '</h3><p>Chance a protocol with these figures records a token (ridge logistic, LOO AUC ' + OD[2].toFixed(2) + ', Brier ' + OD[3].toFixed(3) + '). Drivers: category base rate ' + po(r[32]) + ' (' + r[37] + '/' + r[38] + '), TVL ' + us(r[5]) + ', ' + (r[7] === null ? 'listing date unreported (pre-records protocol)' : ag(r[7]) + ' tracked with no token recorded') + ', 7-day ' + (r[6] === null ? 'n/a' : (r[6] > 0 ? '+' : '') + r[6].toFixed(1) + '%') + '. A base rate, not a launch date: high odds can outrank a giant at low odds.</p></div>';
  var compsList = D.liveCat[String(r[3])] || [];
  var comps = compsList.map(function (l) {
   return '<tr>' + tc(esc(l[0]) + ' <span class="sym">' + esc(l[1] || '') + '</span>') + nc(us(l[2])) + nc(us(l[3])) + nc('<b>' + l[4].toFixed(2) + 'x</b>') + '</tr>';
  }).join('');
  var iqrText = (cat[5] !== null && cat[6] !== null)
   ? ' Middle half of traded ratios: ' + cat[5].toFixed(2) + 'x–' + cat[6].toFixed(2) + 'x.'
   : '';
  var medianRow = cat[4] ? '' :
   '<tr class="median-row"><td colspan="3">Category median ratio, peer evidence (' + cat[1] + ' traded comparables); offset in force ' + r[24].toFixed(2) + 'x</td>' + nc(cat[2] === null ? 'n/a' : cat[2].toFixed(2) + 'x') + '</tr>';
  var compNote = cat[4]
   ? 'Under 3 traded comparables here: peer evidence falls back to the global median ' + D.gmed.toFixed(2) + 'x, offset near 1x. Comparables are never ranked.'
   : 'These anchor the ' + r[24].toFixed(2) + 'x offset; not ranked.' + iqrText;
  var compHtml = comps
   ? '<h3>Comparables in ' + esc(cat[0]) + '</h3><table><thead><tr><th>Protocol</th>' + nh('TVL') + '' + nh('Market cap') + '' + nh('Mcap/TVL') + '</tr></thead><tbody>' + comps + medianRow + '</tbody></table><p class="note">' + compNote + '</p>'
   : '<h3>Traded comparables</h3><p class="note">' + esc(cat[0]) + ' has under 3 traded comparables; peer evidence uses the global median ' + D.gmed.toFixed(2) + 'x.</p>';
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
   '<p class="note">Scenario on the <b>implied</b> value (odds-weighted at ' + po(r[25]) + '): one share is pool ÷ farmers. The 5% pool pays <b>' + us(r[33]) + '–' + us(r[34]) + '</b> across 50,000–1,000 farmers, breaking even at <b>' + cm(r[29]) + '</b> farmers against the plan cap.</p>';
  var peers = D.rows.filter(function (x) { return x[3] === r[3]; }).sort(function (a, b) { return b[8] - a[8]; });
  var pi = 0;
  peers.forEach(function (x, i) { if (x[1] === r[1]) pi = i; });
  var peerRows = peers.slice(Math.max(0, pi - 2), pi + 3).map(function (x) {
   var cur = x[1] === r[1];
   return '<tr' + (cur ? ' class="peer-cur"' : '') + '>' + tc(cur ? '<b>' + esc(x[2]) + '</b> · this protocol' : '<a href="#/p/' + esc(x[1]) + '">' + esc(x[2]) + '</a>') + nc('#' + x[0]) + nc(us(x[36]) + ' × ' + po(x[25])) + nc(us(x[8])) + tc(dataShort(x)) + '</tr>';
  }).join('');
  var peerHtml = '<h3>Neighbours in ' + esc(cat[0]) + '</h3>' +
   '<table><thead><tr><th>Protocol</th>' + nh('Rank') + '' + nh('Launch × odds') + '' + nh('Implied value') + '<th>Snapshot data</th></tr></thead><tbody>' + peerRows + '</tbody></table>' +
   '<p class="note">Nearest by implied value among ' + peers.length + ' ' + esc(cat[0]) + ' rows (position ' + (pi + 1) + ' in category).</p>';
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
  ? '<h3>First 7 days</h3><ol class="fw">' + fwItems + '</ol><p class="note">Week-one slice of the plan below.</p>'
  : '';

 var steps = r[18].map(function (s, i) {
   return '<li><label><input type="checkbox" id="step-' + i + '">' + esc(s) + '</label></li>';
  }).join('');
  var tags = (r[15] ? '<span class="tag wl">Watchlist</span>' : '');
  var planGlance =
   '<div class="plan-glance">' +
   '<span class="pg"><b>' + usd(r[20]) + '</b> all-in cost cap</span>' +
   '<span class="pg"><b>' + r[19] + ' weeks</b> horizon</span>' +
   '<span class="pg"><b>' + r[21] + ' min</b> a week</span>' +
   '<span class="pg"><b>' + r[18].length + ' steps</b>, each costed</span>' +
   '<span class="pg"><b>EV ' + us(r[33]) + '–' + us(r[34]) + '</b> at ' + po(r[25]) + ' launch odds</span>' +
   '<span class="pg risk"><b>Main risk:</b> ' + esc(r[22]) + '</span>' +
   '</div>';
  var cmpOpts = D.rows.filter(function (x) { return x[1] !== r[1]; }).map(function (x) {
   return '<option value="' + esc(x[1]) + '">#' + x[0] + ' ' + esc(x[2]) + '</option>';
  }).join('');
  view.innerHTML =
   '<a class="back" href="#/">← Back to the pre-token radar</a>' +
   '<section class="panel"><div class="detail-head"><h2>' + esc(r[2]) + '</h2>' + tags +
   '<div class="big"><div class="v">' + usd(r[8]) + '</div><div class="l">Implied = launch ' + us(r[36]) + ' × odds ' + po(r[25]) + ' · rank #' + r[0] + ' of ' + cm(D.rows.length) + (r[26] !== null ? ' · bootstrap ' + r[26] + '–' + r[27] : '') + '</div></div></div>' +
   '<p class="facts">' + esc(cat[0]) + ' · ' + esc(chn(r).join(', ')) + ' · TVL ' + usd(r[5]) + ' · 7-day ' + (r[6] === null ? 'n/a' : (r[6] > 0 ? '+' : '') + r[6].toFixed(1) + '%') +
   ' · tracked since ' + esc(r[16] || 'n/a') + ' (' + ag(r[7]) + ' with no token recorded)' + (r[15] ? ' · on the 40-protocol watchlist' : '') + completeness(r) + '</p>' +
   '<div class="detail-grid"><div><h3>Model breakdown</h3>' + breakdown + peerHtml + compHtml + prorata + '</div>' +
   '<div><h3>Farm plan checklist</h3>' + planGlance + firstWeek + '<ol class="farm">' + steps + '</ol><p class="note">Capital scales to the TVL band, bent by the 7-day move and age; ends with numeric exit triggers. Not financial advice.</p>' +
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
   var tags = (r[15] ? '<span class="tag wl">Watchlist</span>' : '');
   return '<div class="cmp-head"><div class="cmp-rank">#' + r[0] + '</div><h3><a href="#/p/' + esc(r[1]) + '">' + esc(r[2]) + '</a></h3>' + tags +
    '<div class="cmp-val">' + usd(r[8]) + '</div><div class="cmp-sub">implied = launch ' + us(r[36]) + ' × odds ' + po(r[25]) + ' · ' + esc(catN(r[3])) + ' · ' + esc(chn(r).join(', ')) + '</div></div>';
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
   factorRow('= Launch value', usd(a[36]), usd(b[36]), 'value if the token launched; multiples ' + a[9].toFixed(2) + 'x vs ' + b[9].toFixed(2) + 'x TVL') +
   factorRow('× Launch odds', po(a[25]), po(b[25]), 'category base ' + a[37] + '/' + a[38] + ' vs ' + b[37] + '/' + b[38] + ' record a token (LOO AUC ' + OD[2].toFixed(2) + ')') +
   factorRow('Bootstrap rank range', a[26] === null ? '—' : a[26] + '–' + a[27], b[26] === null ? '—' : b[26] + '–' + b[27], 'p10–p90 over ' + E[22] + ' refits; overlap = a band, not an order') +
   factorRow('Expected value', us(a[33]) + '–' + us(a[34]), us(b[33]) + '–' + us(b[34]), '5% of implied (already odds-weighted), 50k–1k farmers; breakeven ' + cm(a[29]) + ' vs ' + cm(b[29]) + ' farmers') +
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
   '<p class="note">' + esc(leader[2]) + ' (#' + leader[0] + ') is valued ' + ratio + 'x ' + esc(trailer[2]) + ' (#' + trailer[0] + '); the factor table shows where the gap comes from. Farming caps: ' + esc(a[2]) + ' ' + usd(a[20]) + ' over ' + a[19] + ' weeks; ' + esc(b[2]) + ' ' + usd(b[20]) + ' over ' + b[19] + ' weeks.</p>' +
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