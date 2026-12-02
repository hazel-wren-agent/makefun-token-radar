// Token Radar's dashboard (radar-2). It reads window.RADAR (written beside dashboard/ by main.ts)
// and renders the ranked board, a live-token view, the set-aside view with its reasons, a
// per-protocol detail view with the model's factors and the protocol's farm plan, the calibration
// table the model's multiples came from, and a sandbox that re-scores the board live under other
// constants. No network: every byte it shows is in data.js, which main.ts writes from the same
// board it hands in, so the page and board.json cannot disagree.
(function () {
  'use strict';

  var DATA = window.RADAR;
  var app = document.getElementById('board');
  if (!DATA || !app) return;
  var M = DATA.model;
  var state = {
    q: '', category: 'all', chain: 'all', band: 'all', wlOnly: false,
    tab: 'pre-token', sort: 'implied', dir: -1, selected: null,
    sb: { gw: M.growth_weight, mr: M.maturity_range, bw: M.breadth_weight, scale: 1 }
  };

  var usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(1) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function fmtMult(n) { return (Math.round(n * 100) / 100).toFixed(2) + 'x'; }

  // The model in one function, the same arithmetic lib/model.ts runs for board.json: a category
  // multiple calibrated on the snapshot's launched protocols, seven-day growth, maturity (how long
  // the protocol has run with no token) and chain breadth. The detail view recomputes a row with it
  // and checks the number against the board's, so the page's code and the board's data are visibly
  // the same arithmetic. The sandbox passes other constants; the published board uses DATA.model's.
  function impliedOf(row, sb) {
    var growthPct = Math.min(M.growth_cap, Math.max(M.growth_floor, row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d));
    var growthMult = 1 + (growthPct / 100) * sb.gw;
    var age = row.age_days === null || row.age_days === undefined ? M.unknown_age_days : row.age_days;
    var maturity = M.maturity_floor + (Math.min(Math.max(age, 0), M.maturity_days) / M.maturity_days) * sb.mr;
    var breadth = 1 + sb.bw * Math.min(Math.max((row.chains ? row.chains.length : 1) - 1, 0), M.breadth_max_extra_chains);
    return Math.max(1, Math.round(row.tvl_usd * row.base_multiple * sb.scale * growthMult * maturity * breadth));
  }
  function sandboxActive() {
    return state.sb.gw !== M.growth_weight || state.sb.mr !== M.maturity_range || state.sb.bw !== M.breadth_weight || state.sb.scale !== 1;
  }
  // Every row under the current constants, with its rank under them. At the published constants
  // this reproduces the board exactly; in the sandbox it shows what the model is sensitive to.
  function scoredRows() {
    var scored = DATA.rows.map(function (r) { return { row: r, value: impliedOf(r, state.sb) }; });
    scored.sort(function (a, b) { return b.value - a.value || (a.row.slug < b.row.slug ? -1 : 1); });
    scored.forEach(function (s, i) { s.rankNow = i + 1; });
    return scored;
  }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('q')) state.q = params.get('q');
    if (params.get('p')) state.selected = params.get('p');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('chain')) state.chain = params.get('chain');
    if (params.get('band')) state.band = params.get('band');
    if (params.get('tab')) state.tab = params.get('tab');
    if (params.get('wl') === '1') state.wlOnly = true;
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.chain !== 'all') params.set('chain', state.chain);
    if (state.band !== 'all') params.set('band', state.band);
    if (state.wlOnly) params.set('wl', '1');
    if (state.tab !== 'pre-token') params.set('tab', state.tab);
    if (state.selected) params.set('p', state.selected);
    var next = params.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  function inBand(tvl) {
    if (state.band === 'b1') return tvl >= 1e9;
    if (state.band === 'b2') return tvl >= 2.5e8 && tvl < 1e9;
    if (state.band === 'b3') return tvl >= 5e7 && tvl < 2.5e8;
    if (state.band === 'b4') return tvl < 5e7;
    return true;
  }
  function filtered(scored) {
    var q = state.q.trim().toLowerCase();
    return scored.filter(function (s) {
      var r = s.row;
      if (state.category !== 'all' && (r.category || 'Other') !== state.category) return false;
      if (state.chain !== 'all' && (r.chains || []).indexOf(state.chain) < 0) return false;
      if (state.wlOnly && !r.on_watchlist) return false;
      if (!inBand(r.tvl_usd)) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function sorted(list) {
    var key = state.sort;
    var bySlug = function (a, b) { return a.row.slug < b.row.slug ? -1 : 1; };
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = a.row.name.toLowerCase(); bv = b.row.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.row.tvl_usd; bv = b.row.tvl_usd; }
      else if (key === 'growth') { av = a.row.change_7d === null ? -Infinity : a.row.change_7d; bv = b.row.change_7d === null ? -Infinity : b.row.change_7d; }
      else if (key === 'age') { av = a.row.age_days === null ? Infinity : a.row.age_days; bv = b.row.age_days === null ? Infinity : b.row.age_days; }
      else if (key === 'multiple') { av = a.row.base_multiple; bv = b.row.base_multiple; }
      else if (key === 'rank') { av = a.rankNow; bv = b.rankNow; }
      else { av = a.value; bv = b.value; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return bySlug(a, b);
    });
  }

  function header() {
    return el('header', { class: 'top' },
      el('div', { class: 'brand' }, el('span', { class: 'mark' }), el('span', { class: 'brand-name', text: 'Token Radar' })),
      el('div', { class: 'top-meta' },
        el('span', null, 'Snapshot ', el('b', { text: DATA.as_of })),
        el('span', null, 'Universe ', el('b', { text: String(DATA.universe.protocols) + ' protocols' })),
        el('span', null, 'Model ', el('b', { text: DATA.model_version }))
      )
    );
  }

  function lede() {
    return el('section', { class: 'lede' },
      el('div', null,
        el('h1', null, DATA.board_size + ' pre-token protocols, ranked by ', el('em', { text: 'implied value' })),
        el('p', { text: 'Which protocol that records no token yet is worth farming next, and what to do about it. The watchlist is the floor: all ' + DATA.watchlist_size + ' of its protocols are ranked, and the radar adds every rankable pre-token protocol below the $' + Math.round(DATA.floor_usd / 1e6) + 'M floor. Implied value is a model, stated in full below, not a promise.' })
      ),
      el('div', { class: 'facts' },
        el('div', { class: 'fact' }, el('span', { text: 'Watchlist covered' }), el('b', { text: DATA.watchlist_size + ' / ' + DATA.watchlist_size })),
        el('div', { class: 'fact' }, el('span', { text: 'Rows ranked' }), el('b', { text: String(DATA.board_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Early rows below the floor' }), el('b', { text: String(DATA.early_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Set aside with a reason' }), el('b', { text: String(DATA.aside_size) }))
      )
    );
  }

  function controls() {
    var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var chainCounts = {};
    DATA.rows.forEach(function (r) { (r.chains || []).forEach(function (c) { chainCounts[c] = (chainCounts[c] || 0) + 1; }); });
    var chains = Object.keys(chainCounts).sort(function (a, b) { return chainCounts[b] - chainCounts[a] || (a < b ? -1 : 1); }).slice(0, 40);
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Search name, category or chain', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); updateBoard(); });
    function select(id, label, values, current, onchange) {
      var sel = el('select', { id: id, 'aria-label': label },
        values.map(function (v) { return el('option', { value: v[0], text: v[1], selected: current === v[0] ? 'selected' : null }); }));
      sel.addEventListener('change', function () { onchange(sel.value); writeHash(); updateBoard(); });
      return el('div', { class: 'field' }, el('label', { for: id, text: label }), sel);
    }
    var catSel = select('category', 'Category', [['all', 'All categories']].concat(categories.map(function (c) { return [c, c]; })), state.category, function (v) { state.category = v; });
    var chainSel = select('chain', 'Chain', [['all', 'All chains']].concat(chains.map(function (c) { return [c, c]; })), state.chain, function (v) { state.chain = v; });
    var bandSel = select('band', 'TVL band', [['all', 'Any TVL'], ['b1', '$1B and up'], ['b2', '$250M to $1B'], ['b3', '$50M to $250M'], ['b4', 'Under $50M']], state.band, function (v) { state.band = v; });
    var wl = el('input', { type: 'checkbox', id: 'wl', checked: state.wlOnly ? 'checked' : null });
    wl.addEventListener('change', function () { state.wlOnly = wl.checked; writeHash(); updateBoard(); });
    var tabs = el('div', { class: 'tabs' },
      [['pre-token', 'Pre-token board'], ['live', 'Live tokens'], ['aside', 'Set aside']].map(function (t) {
        return el('button', { type: 'button', 'aria-pressed': state.tab === t[0] ? 'true' : 'false', text: t[1], onclick: function () { state.tab = t[0]; writeHash(); render(); } });
      }));
    return el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
      catSel, chainSel, bandSel,
      el('div', { class: 'field check' }, wl, el('label', { for: 'wl', text: 'Watchlist only' })),
      el('div', { class: 'field' }, el('span', { class: 'sub', text: 'View' }), tabs),
      el('span', { class: 'count', id: 'row-count' })
    );
  }

  function sortHeader(key, label) {
    return el('th', { scope: 'col' },
      el('button', { type: 'button', onclick: function () { if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = key === 'name' ? 1 : -1; } updateBoard(); } },
        label,
        state.sort === key ? el('span', { 'aria-hidden': 'true', text: state.dir < 0 ? ' v' : ' ^' }) : null
      )
    );
  }

  function nameCell(r) {
    return el('td', null, el('div', { class: 'name' },
      el('b', { text: r.name }),
      r.on_watchlist ? el('span', { class: 'wl', text: 'WATCHLIST' }) : null,
      el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 3).join(', ') + (r.chains.length > 3 ? ' +' + (r.chains.length - 3) : '') : 'an unnamed chain') })
    ));
  }

  function boardTable() {
    var scored = scoredRows();
    var list = sorted(filtered(scored));
    var count = document.getElementById('row-count');
    if (count) count.textContent = list.length + ' of ' + DATA.board_size + ' rows shown' + (sandboxActive() ? ' (sandbox model)' : '');
    if (list.length === 0) {
      return el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('h2', { text: 'No protocol matches that filter' }),
        el('p', { text: 'Clear the search or widen the filters to see the board again.' }),
        el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; state.chain = 'all'; state.band = 'all'; state.wlOnly = false; writeHash(); render(); } })
      ));
    }
    var max = Math.max.apply(null, list.map(function (s) { return s.value; })) || 1;
    var tbody = el('tbody');
    list.forEach(function (s) {
      var r = s.row;
      var delta = s.rankNow - r.rank;
      var rankCell = el('td', { class: 'rank num' }, String(s.rankNow),
        sandboxActive() ? el('span', { class: 'delta ' + (delta < 0 ? 'up' : delta > 0 ? 'down' : ''), text: delta === 0 ? 'board #' + r.rank : (delta < 0 ? 'up ' + (-delta) + ' from #' + r.rank : 'down ' + delta + ' from #' + r.rank) }) : null
      );
      var tr = el('tr', {
        'data-selected': state.selected === r.slug ? 'true' : 'false',
        tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        rankCell,
        nameCell(r),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', { class: 'num', text: fmtMult(r.base_multiple) }),
        el('td', null, el('div', { class: 'implied' },
          el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((s.value / max) * 100)) + '%' })),
          el('span', { class: 'num', text: fmtUsd(s.value) })
        )),
        el('td', null, el('span', { class: 'status', text: 'no token on record' }))
      );
      tbody.appendChild(tr);
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: sandboxActive() ? 'Sandbox model: re-scored under your constants. The published board uses the radar-2 defaults stated below.' : 'Pre-token protocols, strongest implied value first. Select a row for its factors and farm plan.' }),
          el('thead', null, el('tr', null,
            sortHeader('rank', 'Rank'),
            sortHeader('name', 'Protocol'),
            sortHeader('tvl', 'TVL'),
            sortHeader('growth', '7d'),
            sortHeader('age', 'Age'),
            sortHeader('multiple', 'Multiple'),
            sortHeader('implied', 'Implied value'),
            el('th', { scope: 'col', text: 'Token' })
          )),
          tbody
        )
      )
    );
  }

  function liveTable() {
    var tbody = el('tbody');
    DATA.live.forEach(function (r) {
      tbody.appendChild(el('tr', { class: 'static' },
        el('td', null, el('span', { class: 'status live', text: 'live' })),
        nameCell({ name: r.name, category: r.category, chains: r.chains, on_watchlist: false }),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', { class: 'num', text: r.tvl_usd > 0 && r.mcap_usd ? fmtMult(r.mcap_usd / r.tvl_usd) : 'n/a' })
      ));
    });
    var count = document.getElementById('row-count');
    if (count) count.textContent = DATA.live.length + ' of ' + DATA.universe.live_token + ' live-token protocols shown';
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Already trading: these protocols have a token, so their market cap is a fact, not a model. They are set aside from the ranking, and their market-cap / TVL ratios are what calibrates the board\u2019s multiples. The largest ' + DATA.live.length + ' by market cap are shown.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Status' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: '7d' }), el('th', { scope: 'col', text: 'Market cap' }), el('th', { scope: 'col', text: 'Mcap / TVL' }))),
          tbody
        )
      )
    );
  }

  function asideTable() {
    var tbody = el('tbody');
    DATA.aside.forEach(function (r) {
      tbody.appendChild(el('tr', { class: 'static' },
        el('td', null, el('span', { class: 'status', text: 'set aside' })),
        nameCell({ name: r.name, category: r.category, chains: r.chains, on_watchlist: false }),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'reason', text: r.reason })
      ));
    });
    var count = document.getElementById('row-count');
    if (count) count.textContent = DATA.aside.length + ' pre-token protocols set aside, each with its reason';
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Records no token, but not a launch to come: wrapped, staked or bridged products of tokens that already trade, exchange products and versioned pools. The radar names them and says why each is off the board, rather than ranking a wrapped asset as an undiscovered launch.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Status' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: 'Why it is set aside' }))),
          tbody
        )
      )
    );
  }

  function calibrationTable() {
    var used = {};
    DATA.rows.forEach(function (r) { used[r.category || 'Other'] = true; });
    var entries = DATA.calibration.entries.filter(function (e) { return used[e.category]; });
    entries.sort(function (a, b) { return b.samples - a.samples || (a.category < b.category ? -1 : 1); });
    var tbody = el('tbody');
    entries.forEach(function (e) {
      tbody.appendChild(el('tr', { class: 'static' },
        el('td', { text: e.category }),
        el('td', { class: 'num', text: String(e.samples) }),
        el('td', { class: 'num', text: fmtMult(e.median_multiple) }),
        el('td', { class: 'num', text: fmtMult(e.multiple) }, e.samples < 3 ? el('span', { class: 'thin', text: ' THIN' }) : null),
        el('td', { class: 'sub', text: e.samples < 3 ? 'Few launched peers: the multiple leans on the market median.' : e.samples >= 10 ? 'A deep peer set: the multiple is mostly the category\u2019s own.' : 'Shrunk toward the market median by sample size.' })
      ));
    });
    return el('div', { class: 'table-wrap' }, el('table', null,
      el('caption', { class: 'sub', text: 'The calibration: market-cap / TVL of the snapshot\u2019s launched protocols, by category (' + DATA.calibration.global_samples + ' measured, market median ' + fmtMult(DATA.calibration.global_median) + ').' }),
      el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Category' }), el('th', { scope: 'col', text: 'Launched peers' }), el('th', { scope: 'col', text: 'Median multiple' }), el('th', { scope: 'col', text: 'Multiple used' }), el('th', { scope: 'col', text: 'Reading' }))),
      tbody
    ));
  }

  function slider(label, min, max, step, value, format, oninput) {
    var val = el('b', { text: format(value) });
    var input = el('input', { type: 'range', min: String(min), max: String(max), step: String(step), value: String(value), 'aria-label': label });
    input.addEventListener('input', function () { var v = parseFloat(input.value); val.textContent = format(v); oninput(v); });
    return el('div', { class: 'slider' }, el('label', null, label, val), input);
  }

  function modelPanel() {
    var panel = el('section', { class: 'panel model' },
      el('h2', { text: 'How implied value is computed' }),
      el('p', { class: 'sub', text: 'One function of the snapshot\u2019s own figures scores every row. No protocol name is special-cased, no row is hand-picked, and nothing outside the snapshot is fetched. The multiple is not a guess: it is measured on the protocols in this same snapshot whose token already trades.' }),
      el('div', { class: 'formula', text: 'implied = round( tvl_usd x category_multiple x (1 + clamp(change_7d, -60, 120) / 100 x growth_weight) x (0.6 + min(age_days, 1095) / 1095 x maturity_range) x (1 + breadth_weight x min(chains - 1, 8)) )' }),
      el('p', { class: 'sub', text: 'Category multiple: the median market-cap / TVL of the category\u2019s launched protocols, shrunk toward the market median by sample size (k = ' + M.shrink_k + ') and capped between ' + M.multiple_floor + 'x and ' + M.multiple_cap + 'x; a category with no launched peer uses the market median. Growth weight ' + M.growth_weight + ': a hot week lifts a row, a bad one dents it, and neither can dominate TVL. Maturity: a protocol that has run for years with no token has proved it can survive to a launch; an unrecorded age scores as ' + M.unknown_age_days + ' days. Breadth weight ' + M.breadth_weight + ' per extra chain: more chains, more surface for a launch to reach. Try the constants yourself: the sandbox re-scores the whole board live, and the published ranks always use the defaults.' }),
      calibrationTable(),
      el('div', { class: 'sandbox' },
        slider('Growth weight', 0, 0.8, 0.05, state.sb.gw, function (v) { return v.toFixed(2); }, function (v) { state.sb.gw = v; updateBoard(); }),
        slider('Maturity range', 0, 0.8, 0.05, state.sb.mr, function (v) { return v.toFixed(2); }, function (v) { state.sb.mr = v; updateBoard(); }),
        slider('Breadth weight per chain', 0, 0.06, 0.005, state.sb.bw, function (v) { return v.toFixed(3); }, function (v) { state.sb.bw = v; updateBoard(); }),
        slider('Multiple scale', 0.25, 3, 0.05, state.sb.scale, function (v) { return 'x' + v.toFixed(2); }, function (v) { state.sb.scale = v; updateBoard(); })
      ),
      el('div', { class: 'sandbox-note' },
        el('span', { class: 'sub', id: 'sandbox-state', text: 'The board above shows the published radar-2 constants.' }),
        el('button', { class: 'button', type: 'button', text: 'Reset to the published model', onclick: function () { state.sb = { gw: M.growth_weight, mr: M.maturity_range, bw: M.breadth_weight, scale: 1 }; render(); } })
      )
    );
    return panel;
  }

  var dialog = el('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
  dialog.addEventListener('close', function () { state.selected = null; writeHash(); render(); });

  function openDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    state.selected = slug;
    writeHash();
    var cal = DATA.calibration.entries.filter(function (e) { return e.category === (row.category || 'Other'); })[0];
    var recomputed = impliedOf(row, { gw: M.growth_weight, mr: M.maturity_range, bw: M.breadth_weight, scale: 1 });
    dialog.textContent = '';
    dialog.appendChild(el('div', { class: 'detail-head' },
      el('div', null,
        el('span', { class: 'brand-name', text: 'Rank ' + row.rank + ' of ' + DATA.board_size }),
        el('h2', { id: 'detail-title', text: row.name }, row.on_watchlist ? el('span', { class: 'wl', text: 'WATCHLIST' }) : null),
        el('p', { class: 'sub', text: (row.category || 'Other') + ' on ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') + ' · first tracked ' + (row.listed_at || 'on an unrecorded date') })
      ),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: function () { dialog.close(); } })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Why this rank' }),
      el('p', { class: 'why', text: row.why })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Implied value, factor by factor' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'TVL' }), el('b', { class: 'num', text: fmtUsd(row.tvl_usd) })),
        el('div', null, el('span', { text: 'Category multiple' }), el('b', { class: 'num', text: fmtMult(row.base_multiple) })),
        el('div', null, el('span', { text: 'Growth ' + fmtPct(row.change_7d) }), el('b', { class: 'num', text: fmtMult(row.growth_multiplier) })),
        el('div', null, el('span', { text: 'Age with no token: ' + fmtAge(row.age_days) }), el('b', { class: 'num', text: fmtMult(row.maturity_multiplier) })),
        el('div', null, el('span', { text: 'Breadth: ' + (row.chains ? row.chains.length : 0) + ' chains' }), el('b', { class: 'num', text: fmtMult(row.breadth_multiplier) })),
        el('div', { class: 'total' }, el('span', { text: 'Implied value' }), el('b', { class: 'num', text: fmtUsd(row.implied_value_usd) }))
      ),
      el('p', { class: 'sub', text: cal
        ? 'The ' + fmtMult(row.base_multiple) + ' multiple is the ' + (row.category || 'Other') + ' calibration: median ' + fmtMult(cal.median_multiple) + ' over ' + cal.samples + ' launched peer' + (cal.samples === 1 ? '' : 's') + ' in this snapshot, shrunk toward the market median ' + fmtMult(DATA.calibration.global_median) + '.'
        : 'No launched ' + (row.category || 'Other') + ' protocol is in this snapshot, so the multiple is the market median ' + fmtMult(DATA.calibration.global_median) + '.' }),
      el('p', { class: 'sub', text: 'Model ' + DATA.model_version + ': the page recomputes this row as ' + fmtUsd(recomputed) + (recomputed === row.implied_value_usd ? ', the same number the board carries.' : ', which differs from the board: the data would be stale.') + ' An implied value is what a token could be worth if the record held, not a prediction that one is issued.' })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm plan' }),
      el('ol', { class: 'steps' }, row.farm_steps.map(function (s) {
        var at = s.indexOf(' Cost: ');
        var action = at >= 0 ? s.slice(0, at) : s;
        var tail = at >= 0 ? s.slice(at + 1) : '';
        return el('li', null, el('b', { text: action }), el('span', { class: 'cost', text: tail }));
      }))
    ));
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  }

  var boardSlot = el('div', { id: 'board-slot' });
  function updateBoard() {
    var note = document.getElementById('sandbox-state');
    if (note) note.textContent = sandboxActive() ? 'Sandbox constants: the board above is re-scored live, and its rank deltas are measured against the published board.' : 'The board above shows the published radar-2 constants.';
    var next = state.tab === 'live' ? liveTable() : state.tab === 'aside' ? asideTable() : boardTable();
    boardSlot.textContent = '';
    boardSlot.appendChild(next);
  }

  function footer() {
    return el('footer', null,
      el('p', { text: 'Data: ' + DATA.source + '. The snapshot is frozen: running the program again on it writes the same board, byte for byte.' }),
      el('p', { text: 'Wording matters: a protocol here records no token on DefiLlama\u2019s index. That is a record, not proof none exists; the radar ranks the record and says so. Implied values are this entry\u2019s model (' + DATA.model_version + '), never a price or a promise, and a farm plan is a plan, not financial advice.' }),
      el('p', { text: 'Universe: ' + DATA.universe.protocols + ' protocols at or above $5M TVL: ' + DATA.universe.live_token + ' already trade, ' + DATA.board_size + ' are ranked, ' + DATA.aside_size + ' are set aside with a reason. Every protocol is accounted for.' })
    );
  }

  function render() {
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(header());
    shell.appendChild(lede());
    shell.appendChild(controls());
    shell.appendChild(boardSlot);
    if (state.tab === 'pre-token') shell.appendChild(modelPanel());
    shell.appendChild(footer());
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    if (!dialog.isConnected) app.appendChild(dialog);
    updateBoard();
    if (state.selected) openDetail(state.selected);
  }

  readHash();
  render();
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && dialog.open) dialog.close();
  });
})();
