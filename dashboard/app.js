// Token Launch Radar dashboard. Plain DOM, no framework, no network:
// every figure comes from window.RADAR_DATA (written by main.ts as data.js).
// Routes: #/ board, #/p/<slug> detail, #/?cat=..&chain=..&watch=1&q=..&sort=..
// Screenshot hooks: ?shot=board | detail (rank 1) | filtered (best watchlist
// category). window.__radarReady is set after each render.
(function () {
  var D = window.RADAR_DATA;
  var view = document.getElementById('view');

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function commas(n) {
    var s = String(Math.round(n));
    var out = '';
    while (s.length > 3) { out = ',' + s.slice(-3) + out; s = s.slice(0, -3); }
    return s + out;
  }
  function money(n) {
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return '$' + commas(n);
  }
  function moneyFull(n) { return '$' + commas(n); }
  function pct(c) {
    if (c === null || c === undefined) return '<span class="flat">n/a</span>';
    var cls = c >= 3 ? 'pos' : c <= -3 ? 'neg' : 'flat';
    var sign = c > 0 ? '+' : '';
    return '<span class="' + cls + '">' + sign + c.toFixed(1) + '%</span>';
  }
  function ageText(days) {
    if (days === null || days === undefined) return 'n/a';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return days + 'd';
  }

  if (!D) {
    view.innerHTML = '<div class="empty">Radar data (data.js) did not load. Run main.ts to generate it.</div>';
    window.__radarReady = true;
    return;
  }

  var rows = D.rows;
  var bySlug = {};
  rows.forEach(function (r) { bySlug[r.slug] = r; });
  var maxImplied = rows.length ? rows[0].implied_value_usd : 1;

  var categories = [];
  var chains = [];
  rows.forEach(function (r) {
    if (categories.indexOf(r.category) < 0) categories.push(r.category);
    r.chains.forEach(function (c) { if (chains.indexOf(c) < 0) chains.push(c); });
  });
  categories.sort();
  chains.sort();

  // ------------------------------------------------------------ page chrome
  document.getElementById('meta').innerHTML =
    'Snapshot as of <b>' + esc(D.as_of) + '</b><br>' +
    'Watchlist floor <b>' + moneyFull(D.floor_usd) + '</b> TVL<br>' +
    'Source: DefiLlama protocol list (frozen)';

  document.getElementById('stats').innerHTML =
    stat(D.scanned, 'Protocols scanned') +
    stat(D.pre_token, 'Record no token') +
    stat(D.rankable, 'Rankable pre-token', true) +
    stat(D.watchlist_covered + ' / ' + D.watchlist_total, 'Watchlist covered', true) +
    stat(D.live_count, 'Live token (set aside)');

  function stat(n, label, hl) {
    return '<div class="stat' + (hl ? ' hl' : '') + '"><div class="n">' + esc(n) + '</div><div class="l">' + esc(label) + '</div></div>';
  }

  document.getElementById('model-grid').innerHTML =
    factor('Category multiple', 'Median market cap / TVL of live peers in the category (ratios clamped to [0.02x, 8x]), shrunk toward the global median ' + D.global_median.toFixed(2) + 'x by sample size n/(n+6), capped at 4x.') +
    factor('Growth factor', '7-day TVL change clamped to [-35%, +80%] and mapped onto [0.75, 1.45]; unreported counts as 1.00.') +
    factor('Maturity factor', 'Days tracked with no token recorded, log-scaled onto [0.85, 1.35]; a long tokenless run scores higher.') +
    factor('Breadth factor', '1.00 plus 2% per chain beyond the first, capped at 1.12. Evidence grade A/B/C reflects data completeness.');

  function factor(title, body) {
    return '<div class="factor"><b>' + esc(title) + '</b>' + esc(body) + '</div>';
  }

  renderLive();

  function renderLive() {
    var el = document.getElementById('live');
    var html = '<h2>Already trading: live-token reference (not ranked)</h2>' +
      '<p class="note">These protocols already record a token, so the radar sets them aside. Their market cap / TVL ratios calibrate the category multiples above. Global median ratio: <b>' + D.global_median.toFixed(2) + 'x</b>.</p>';
    html += '<table class="mini"><thead><tr><th>Protocol</th><th>Symbol</th><th>Category</th><th>TVL</th><th>Market cap</th><th>Mcap / TVL</th></tr></thead><tbody>';
    D.live_top.forEach(function (r) {
      html += '<tr><td>' + esc(r.name) + '</td><td>' + esc(r.symbol || '-') + '</td><td>' + esc(r.category) + '</td><td>' + money(r.tvl_usd) + '</td><td>' + money(r.mcap_usd) + '</td><td>' + r.ratio.toFixed(2) + 'x</td></tr>';
    });
    html += '</tbody></table>';
    var used = D.categories.filter(function (c) { return c.n > 0; });
    html += '<p class="catline">Category medians from live peers: ' + used.map(function (c) {
      return '<b>' + esc(c.category) + '</b> ' + c.median.toFixed(2) + 'x (n=' + c.n + ', applied ' + c.multiple.toFixed(2) + 'x)';
    }).join(' &middot; ') + '</p>';
    el.innerHTML = html;
  }

  // ------------------------------------------------------------ routing
  var state = { cat: '', chain: '', watch: false, q: '', sort: 'rank' };

  function parseHash() {
    var h = window.location.hash || '#/';
    var out = { route: 'board', slug: null, params: {} };
    if (h.indexOf('#/p/') === 0) {
      out.route = 'detail';
      out.slug = decodeURIComponent(h.slice(4).split('?')[0]);
      return out;
    }
    var qi = h.indexOf('?');
    if (qi >= 0) {
      h.slice(qi + 1).split('&').forEach(function (pair) {
        var kv = pair.split('=');
        if (kv[0]) out.params[decodeURIComponent(kv[0])] = decodeURIComponent(kv[1] || '');
      });
    }
    return out;
  }

  function boardHash() {
    var parts = [];
    if (state.cat) parts.push('cat=' + encodeURIComponent(state.cat));
    if (state.chain) parts.push('chain=' + encodeURIComponent(state.chain));
    if (state.watch) parts.push('watch=1');
    if (state.q) parts.push('q=' + encodeURIComponent(state.q));
    if (state.sort !== 'rank') parts.push('sort=' + encodeURIComponent(state.sort));
    return '#/' + (parts.length ? '?' + parts.join('&') : '');
  }

  function go(hash) {
    if (window.location.hash === hash) render();
    else window.location.hash = hash;
  }

  function applyParams(p) {
    state.cat = p.cat || '';
    state.chain = p.chain || '';
    state.watch = p.watch === '1';
    state.q = p.q || '';
    state.sort = p.sort || 'rank';
  }

  function filteredRows() {
    var q = state.q.toLowerCase();
    var list = rows.filter(function (r) {
      if (state.cat && r.category !== state.cat) return false;
      if (state.chain && r.chains.indexOf(state.chain) < 0) return false;
      if (state.watch && !r.watchlist) return false;
      if (q && (r.name.toLowerCase().indexOf(q) < 0 && r.slug.indexOf(q) < 0)) return false;
      return true;
    });
    var key = state.sort;
    list = list.slice();
    if (key === 'implied') list.sort(function (a, b) { return b.implied_value_usd - a.implied_value_usd || a.rank - b.rank; });
    else if (key === 'tvl') list.sort(function (a, b) { return b.tvl_usd - a.tvl_usd || a.rank - b.rank; });
    else if (key === 'change') list.sort(function (a, b) { return (b.change_7d === null ? -1e9 : b.change_7d) - (a.change_7d === null ? -1e9 : a.change_7d) || a.rank - b.rank; });
    else if (key === 'age') list.sort(function (a, b) { return (b.age_days === null ? -1 : b.age_days) - (a.age_days === null ? -1 : a.age_days) || a.rank - b.rank; });
    else list.sort(function (a, b) { return a.rank - b.rank; });
    return list;
  }

  // ------------------------------------------------------------ board view
  function sortHead(key, label) {
    var active = state.sort === key;
    return '<th class="sortable" data-sort="' + key + '">' + label + (active ? ' <span class="dir">&#9660;</span>' : '') + '</th>';
  }

  function chainText(chains) {
    if (chains.length <= 4) return chains.join(', ');
    return chains.slice(0, 4).join(', ') + ' +' + (chains.length - 4) + ' more';
  }

  function renderBoard() {
    var list = filteredRows();
    var html = '<div class="controls">' +
      '<label>Search <input type="search" id="f-q" value="' + esc(state.q) + '" placeholder="protocol name"></label>' +
      '<label>Category <select id="f-cat"><option value="">All categories</option>' +
      categories.map(function (c) { return '<option value="' + esc(c) + '"' + (state.cat === c ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') +
      '</select></label>' +
      '<label>Chain <select id="f-chain"><option value="">All chains</option>' +
      chains.map(function (c) { return '<option value="' + esc(c) + '"' + (state.chain === c ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') +
      '</select></label>' +
      '<label class="toggle"><input type="checkbox" id="f-watch"' + (state.watch ? ' checked' : '') + '> Watchlist only</label>' +
      '<label>Sort <select id="f-sort">' +
      [['rank', 'Rank'], ['implied', 'Implied value'], ['tvl', 'TVL'], ['change', '7d change'], ['age', 'Age']].map(function (o) {
        return '<option value="' + o[0] + '"' + (state.sort === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
      }).join('') +
      '</select></label>' +
      '<span class="showing">Showing ' + list.length + ' of ' + rows.length + ' pre-token protocols</span>' +
      '</div>';

    if (!list.length) {
      html += '<div class="empty">No pre-token protocol matches these filters. Clear the search or pick another category.</div>';
      view.innerHTML = html;
      wireControls();
      return;
    }

    html += '<table class="board"><thead><tr>' +
      sortHead('rank', 'Rank') + '<th>Protocol</th>' + sortHead('implied', 'Implied value') +
      sortHead('tvl', 'TVL') + sortHead('change', '7d') + sortHead('age', 'Age') + '<th>Grade</th>' +
      '</tr></thead><tbody>';
    list.forEach(function (r) {
      var w = Math.max(2, Math.round((r.implied_value_usd / maxImplied) * 100));
      html += '<tr data-slug="' + esc(r.slug) + '">' +
        '<td class="rank' + (r.rank <= 3 ? ' top' : '') + '">' + r.rank + '</td>' +
        '<td><span class="pname">' + esc(r.name) + '</span>' + (r.watchlist ? '<span class="badge">Watchlist</span>' : '') +
        '<div class="pmeta">' + esc(r.category) + ' &middot; ' + esc(chainText(r.chains)) + ' &middot; ' + esc(r.tier) + ' tier &middot; ' + esc(r.momentum) + '</div></td>' +
        '<td><span class="val" title="' + moneyFull(r.implied_value_usd) + '">' + money(r.implied_value_usd) + '</span><div class="bar"><i style="width:' + w + '%"></i></div></td>' +
        '<td>' + money(r.tvl_usd) + '</td>' +
        '<td>' + pct(r.change_7d) + '</td>' +
        '<td>' + ageText(r.age_days) + '</td>' +
        '<td><span class="grade ' + r.grade + '">' + r.grade + '</span></td></tr>';
    });
    html += '</tbody></table>';
    view.innerHTML = html;
    wireControls();
    Array.prototype.forEach.call(view.querySelectorAll('tbody tr'), function (tr) {
      tr.addEventListener('click', function () { go('#/p/' + encodeURIComponent(tr.getAttribute('data-slug'))); });
    });
    Array.prototype.forEach.call(view.querySelectorAll('th.sortable'), function (th) {
      th.addEventListener('click', function () { state.sort = th.getAttribute('data-sort'); go(boardHash()); });
    });
  }

  function wireControls() {
    var q = document.getElementById('f-q');
    var cat = document.getElementById('f-cat');
    var chain = document.getElementById('f-chain');
    var watch = document.getElementById('f-watch');
    var sort = document.getElementById('f-sort');
    if (q) q.addEventListener('input', function () { state.q = q.value; go(boardHash()); refocusSearch(); });
    if (cat) cat.addEventListener('change', function () { state.cat = cat.value; go(boardHash()); });
    if (chain) chain.addEventListener('change', function () { state.chain = chain.value; go(boardHash()); });
    if (watch) watch.addEventListener('change', function () { state.watch = watch.checked; go(boardHash()); });
    if (sort) sort.addEventListener('change', function () { state.sort = sort.value; go(boardHash()); });
  }

  function refocusSearch() {
    var q = document.getElementById('f-q');
    if (q) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); }
  }

  // ------------------------------------------------------------ detail view
  function factorBar(label, value, min, max, display, neutral) {
    var t = Math.max(0, Math.min(1, (value - min) / (max - min)));
    var cls = neutral ? '' : value < 1 ? 'down' : value < 1.05 ? 'warn' : '';
    return '<div class="frow"><span class="fl">' + esc(label) + '</span><span class="fbar"><i class="' + cls + '" style="width:' + Math.round(t * 100) + '%"></i></span><span class="fv">' + esc(display) + '</span></div>';
  }

  function stepChips(step) {
    var chips = [];
    var moneyHits = step.match(/\$\d[\d,]*(?:\.\d+)?(?:\s*-\s*\$?\d[\d,]*(?:\.\d+)?)?/g) || [];
    var timeHits = step.match(/\d+(?:\s*-\s*\d+)?\s*(?:minutes|minute|weeks|week|days|day|hours|hour)/gi) || [];
    moneyHits.slice(0, 2).forEach(function (m) { chips.push('<span class="chip">cost <b>' + esc(m) + '</b></span>'); });
    timeHits.slice(0, 2).forEach(function (m) { chips.push('<span class="chip">time <b>' + esc(m) + '</b></span>'); });
    return chips.length ? '<div class="chips">' + chips.join('') + '</div>' : '';
  }

  function renderDetail(slug) {
    var r = bySlug[slug];
    if (!r) {
      view.innerHTML = '<div class="empty">No ranked protocol with slug "' + esc(slug) + '". <a href="#/">Back to the board</a></div>';
      return;
    }
    var peers = (D.live_by_category && D.live_by_category[r.category]) || [];
    var html = '<div class="detail"><a class="back" href="#/">&larr; Back to board</a>' +
      '<div class="dhead"><div><h2>#' + r.rank + ' ' + esc(r.name) + (r.watchlist ? '<span class="badge">Watchlist</span>' : '') + '</h2>' +
      '<div class="pmeta">' + esc(r.category) + ' &middot; ' + esc(r.chains.join(', ')) + ' &middot; slug ' + esc(r.slug) + '</div></div>' +
      '<div class="dval"><div class="n">' + moneyFull(r.implied_value_usd) + '</div><div class="l">Implied token value</div></div></div>' +
      '<p class="thesis">' + esc(r.thesis) + '</p>' +
      '<div class="dgrid">' +
      '<div class="card"><h3>Model breakdown</h3>' +
      factorBar('TVL', Math.log10(Math.max(r.tvl_usd, 1)), 6.5, 10.5, money(r.tvl_usd), true) +
      factorBar('Category multiple', r.multiple, 0, 4, r.multiple.toFixed(2) + 'x', true) +
      factorBar('Growth factor', r.growth_factor, 0.7, 1.5, r.growth_factor.toFixed(2)) +
      factorBar('Maturity factor', r.maturity_factor, 0.8, 1.4, r.maturity_factor.toFixed(2)) +
      factorBar('Breadth factor', r.breadth_factor, 0.95, 1.15, r.breadth_factor.toFixed(2)) +
      '<p class="eq">' + money(r.tvl_usd) + ' &times; ' + r.multiple.toFixed(2) + ' &times; ' + r.growth_factor.toFixed(2) + ' &times; ' + r.maturity_factor.toFixed(2) + ' &times; ' + r.breadth_factor.toFixed(2) + ' = <b>' + moneyFull(r.implied_value_usd) + '</b></p>' +
      '<p class="note">Category median ' + (r.category_median === null ? 'n/a (no live sample, global median used)' : r.category_median.toFixed(2) + 'x') + ' from n=' + r.category_n + ' live peers; global median ' + r.global_median.toFixed(2) + 'x; applied multiple ' + r.multiple.toFixed(2) + 'x after shrinkage.</p></div>' +
      '<div class="card"><h3>Snapshot facts</h3><div class="kv">' +
      kv('TVL', moneyFull(r.tvl_usd)) +
      kv('TVL tier', r.tier) +
      kv('7d change', r.change_7d === null ? 'unreported' : (r.change_7d > 0 ? '+' : '') + r.change_7d.toFixed(1) + '% (' + r.momentum + ')') +
      kv('Tracked since', r.listed_at || 'unreported') +
      kv('Age at snapshot', r.age_days === null ? 'n/a' : r.age_days + ' days (' + ageText(r.age_days) + ')') +
      kv('Chains', r.chains.join(', ')) +
      kv('Evidence grade', r.grade + ' (listing date, 7d change, multi-chain)') +
      kv('Watchlist', r.watchlist ? 'yes, TVL at or above the ' + money(D.floor_usd) + ' floor' : 'no, below the floor or outside the list') +
      '</div></div></div>' +
      '<div class="card" style="margin-top:16px"><h3>Farm plan: ' + r.farm_steps.length + ' steps, each with cost and time</h3><ol class="farm">' +
      r.farm_steps.map(function (s) { return '<li>' + esc(s) + stepChips(s) + '</li>'; }).join('') +
      '</ol><div class="risk">Risk note: this plan spends real funds on a protocol that records no token today. A token may never launch, points may be worth nothing, and deposits carry smart-contract and market risk. The exit triggers in the steps are part of the plan, not an afterthought.</div></div>' +
      '<div class="card" style="margin-top:16px"><h3>Live comparables in ' + esc(r.category) + '</h3>' +
      (peers.length
        ? '<table class="mini"><thead><tr><th>Protocol</th><th>Symbol</th><th>TVL</th><th>Market cap</th><th>Mcap / TVL</th></tr></thead><tbody>' + peers.map(function (x) {
            return '<tr><td>' + esc(x.name) + '</td><td>' + esc(x.symbol || '-') + '</td><td>' + money(x.tvl_usd) + '</td><td>' + money(x.mcap_usd) + '</td><td>' + x.ratio.toFixed(2) + 'x</td></tr>';
          }).join('') + '</tbody></table>'
        : '<p class="note">No live peer in this category has both a market cap and TVL in the snapshot, so the multiple falls back to the global median ' + r.global_median.toFixed(2) + 'x (n=' + r.category_n + ' in-category samples).</p>') +
      '</div></div>';
    view.innerHTML = html;
  }

  function kv(k, v) {
    return '<span class="k">' + esc(k) + '</span><span class="v">' + esc(v) + '</span>';
  }

  // ------------------------------------------------------------ render
  function render() {
    var route = parseHash();
    document.body.classList.toggle('detail-mode', route.route === 'detail');
    if (route.route === 'detail') renderDetail(route.slug);
    else { applyParams(route.params); renderBoard(); }
    window.__radarReady = true;
  }

  function shotMode() {
    var m = /[?&]shot=(board|detail|filtered)/.exec(window.location.search);
    return m ? m[1] : null;
  }

  function bestFilteredHash() {
    var counts = {};
    rows.forEach(function (r) { if (r.watchlist) counts[r.category] = (counts[r.category] || 0) + 1; });
    var best = null;
    Object.keys(counts).sort().forEach(function (c) {
      if (best === null || counts[c] > counts[best]) best = c;
    });
    if (best !== null && counts[best] >= 8) return '#/?cat=' + encodeURIComponent(best) + '&watch=1';
    return '#/?watch=1';
  }

  var shot = shotMode();
  if (shot === 'detail' && rows.length) {
    window.history.replaceState(null, '', window.location.pathname + window.location.search + '#/p/' + encodeURIComponent(rows[0].slug));
  } else if (shot === 'filtered') {
    window.history.replaceState(null, '', window.location.pathname + window.location.search + bestFilteredHash());
  } else if (shot === 'board') {
    window.history.replaceState(null, '', window.location.pathname + window.location.search + '#/');
  }

  window.addEventListener('hashchange', render);
  render();
})();
