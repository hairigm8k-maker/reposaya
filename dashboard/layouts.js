/* ==========================================================================
   Dashboard page layouts (see layouts.css).
   - Tags #content with the page's layout type so each kind of page has its
     own shape instead of one template everywhere.
   - Rebuilds Home (bento) and My Sites (toolbar + grid/list).
   - Rearranges other pages after they render (wizard, account nav, timeline,
     gallery banner, analytics) by MOVING their nodes, so every original
     event handler and id keeps working.
   Load after every other dashboard script.
   ========================================================================== */
(function () {
  'use strict';
  if (!window.App) return;

  var content = document.getElementById('content');
  if (!content) return;

  var TYPE = {
    home: 'overview',
    sites: 'list', files: 'list', deployments: 'list', notifications: 'list', activity: 'list',
    preview: 'list', domains: 'list', publish: 'list',
    templates: 'gallery', prompts: 'gallery',
    'sites-new': 'form', profile: 'form', security: 'form', settings: 'form', 'api-keys': 'form',
    usage: 'form', support: 'form', 'import-zip': 'form',
    stats: 'tool', traffic: 'tool', devices: 'tool', 'ai-helper': 'tool', editor: 'tool'
  };
  var ACCOUNT = [
    ['profile', 'Profile', '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>'],
    ['security', 'Security', '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>'],
    ['api-keys', 'API Keys', '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M17 6l3 3M15 8l2 2"/>'],
    ['usage', 'Usage & Storage', '<path d="M3 12a9 9 0 1 0 9-9v9z"/><path d="M12 3a9 9 0 0 1 9 9h-9"/>'],
    ['settings', 'Settings', '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>']
  ];
  var ACCOUNT_IDS = ACCOUNT.map(function (a) { return a[0]; });

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function svg(paths, cls) { return '<svg viewBox="0 0 24 24" aria-hidden="true"' + (cls ? ' class="' + cls + '"' : '') + '>' + paths + '</svg>'; }
  function ago(d) { try { return App.timeAgo ? App.timeAgo(d) : ''; } catch (e) { return ''; } }
  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } }
  function pageKey(id) { return String(id || 'home').split('/')[0]; }

  var current = 'home';
  function setLayout(id) {
    current = pageKey(id);
    var t = TYPE[current] || 'form';
    content.setAttribute('data-layout', t);
    content.setAttribute('data-page', current);
    document.body.classList.toggle('hh-layout-overview', t === 'overview');
  }

  /* ------------------------------------------------------------------
     Router hook + re-apply after async renders
     ------------------------------------------------------------------ */
  var origLoad = App.load;
  App.load = async function (id) {
    setLayout(id);
    try { return await origLoad.apply(this, arguments); }
    finally { schedule(); }
  };

  var applying = false, timer = null;
  function schedule() { clearTimeout(timer); timer = setTimeout(apply, 40); }
  new MutationObserver(function () { if (!applying) schedule(); }).observe(content, { childList: true, subtree: true });

  function apply() {
    applying = true;
    try {
      emptyStates();
      var h = HOOKS[current];
      if (h) h();
    } catch (e) {
      if (window.console) console.warn('[layouts]', e);
    } finally {
      // observer callbacks for our own changes run as microtasks before this
      setTimeout(function () { applying = false; }, 0);
    }
  }

  /* ------------------------------------------------------------------
     Shared helpers
     ------------------------------------------------------------------ */
  var EMPTY_ART = '<svg class="es-art" viewBox="0 0 120 96" aria-hidden="true"><rect x="14" y="18" width="92" height="64" rx="10" fill="#fff" stroke="#234386" stroke-width="2.5"/><path d="M14 32h92" stroke="#234386" stroke-width="2.5"/><circle cx="24" cy="25" r="2.6" fill="#ed7328"/><circle cx="32" cy="25" r="2.6" fill="#ffc400"/><circle cx="40" cy="25" r="2.6" fill="#9fdcb0"/><path d="M38 66c6-10 14-14 22-8s14 2 22-8" fill="none" stroke="#234386" stroke-width="2.5" stroke-linecap="round"/><circle cx="92" cy="14" r="9" fill="#ffc400"/></svg>';

  function emptyStates() {
    var cards = content.querySelectorAll('.card[style*="text-align:center"]:not(.empty-state)');
    for (var i = 0; i < cards.length; i++) {
      var c = cards[i];
      var title = c.querySelector(':scope > div[style*="font-family"]');
      if (!title || !c.querySelector(':scope > p')) continue; // empty states have a title + a sentence
      c.classList.add('empty-state');
      c.insertAdjacentHTML('afterbegin', EMPTY_ART);
    }
  }

  function headOf() { return content.querySelector(':scope > .page-head'); }

  /* ------------------------------------------------------------------
     HOME: bento
     ------------------------------------------------------------------ */
  App.pageHome = function () {
    var u = this.user || {};
    var name = (u.name || u.email || 'there').trim().split(/\s+/)[0];
    var isStudent = u.is_student === 1 || u.plan === 'student';
    var plan = u.plan || 'free';
    var planLabel = isStudent ? 'Student' : ({ bisnes: 'Bisnes', monthly: 'Monthly', free: 'Free', pro: 'Pro' }[plan] || plan);
    var expText = 'No expiry', expired = false;
    if (u.plan_expires_at) {
      var ed = new Date(String(u.plan_expires_at).replace(' ', 'T'));
      if (!isNaN(ed)) {
        expText = (ed.getTime() < Date.now() ? 'Expired ' : 'Renews ') + ed.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
        expired = ed.getTime() < Date.now();
      }
    }
    var Q = [
      ['assets', 'Upload images', '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/>'],
      ['prompts', 'Prompt gallery', '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/>'],
      ['ai-helper', 'Ask AI Helper', '<rect x="4" y="7" width="16" height="12" rx="3"/><path d="M12 3v4M9 13h.01M15 13h.01"/>'],
      ['stats', 'Visitor stats', '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>']
    ];
    content.innerHTML =
      '<div class="bento">' +
        '<section class="bt bt-hero" aria-labelledby="btHi">' +
          '<div><div class="hi">Overview</div><h1 class="big" id="btHi">Hey, ' + esc(name) + '</h1><div class="tag">build something lovely today</div></div>' +
          '<div class="acts"><button class="btn btn-primary btn-sm" type="button" onclick="App.go(\'sites-new\')">+ New site</button>' +
          '<button class="btn btn-ghost btn-sm" type="button" onclick="App.go(\'templates\')">Browse templates</button></div>' +
        '</section>' +
        '<section class="bt bt-latest" id="btLatest"><h3>Latest site</h3><div class="ago">Loading&hellip;</div></section>' +
        '<section class="bt bt-stat"><h3>My sites</h3><div class="v" id="statSites">&ndash;</div><div class="m" id="btLive">&nbsp;</div></section>' +
        '<section class="bt bt-stat alt"><h3>Visitors &middot; 7 days</h3><div class="v" id="btVisits">&ndash;</div><div class="bt-spark" id="btSpark"></div></section>' +
        '<section class="bt bt-quick"><h3>Quick actions</h3><ul>' +
          Q.map(function (q) { return '<li><a href="#/' + q[0] + '" onclick="event.preventDefault();App.go(\'' + q[0] + '\')">' + svg(q[2]) + esc(q[1]) + '</a></li>'; }).join('') +
        '</ul></section>' +
        '<section class="bt bt-stat' + (expired ? ' warn' : '') + '"><h3>Plan</h3><div class="v">' + esc(planLabel) + '</div><div class="m">' + esc(expText) + '</div></section>' +
        '<section class="bt bt-stat"><h3>Status</h3><div class="v" style="color:#2e7d4f">&#9679; Live</div><div class="m">All systems normal</div></section>' +
      '</div>';
    loadHomeData();
  };

  async function loadHomeData() {
    try {
      var r = await fetch('/api/site', { credentials: 'same-origin' });
      var d = await r.json();
      var sites = (d && d.ok && d.sites) || [];
      var el = document.getElementById('statSites'); if (el) el.textContent = sites.length;
      var live = sites.filter(function (s) { return s.status === 'live'; }).length;
      var lv = document.getElementById('btLive'); if (lv) lv.textContent = live + ' live · ' + (sites.length - live) + ' draft';
      loadChecklist(sites);
      var box = document.getElementById('btLatest');
      if (box) {
        if (!sites.length) {
          box.innerHTML = '<h3>Latest site</h3><div class="nm">No sites yet</div><div class="url">Your first site is one click away.</div>' +
            '<div class="row"><button class="btn btn-primary btn-sm" type="button" onclick="App.go(\'sites-new\')">Create my first site</button></div>';
        } else {
          var s = sites[0]; // API returns most recently updated first
          var url = 'https://' + s.subdomain + '.hairiamri.buzz';
          box.innerHTML = '<h3>Latest site</h3><div class="nm">' + esc(s.name) + '</div>' +
            '<a class="url" href="' + esc(url) + '" target="_blank" rel="noopener">' + esc(url.replace('https://', '')) + '</a>' +
            '<div class="row"><span class="badge ' + (s.status === 'live' ? 'badge-live">● LIVE' : 'badge-draft">○ DRAFT') + '</span>' +
            '<button class="btn btn-primary btn-sm" type="button" onclick="App.go(\'editor/' + Number(s.id) + '\')">Open editor</button>' +
            '<span class="ago">Updated ' + esc(ago(s.updated_at || s.created_at)) + '</span></div>';
        }
      }
    } catch (e) {}
    try {
      var r2 = await fetch('/api/analytics-overview', { credentials: 'same-origin' });
      var a = await r2.json();
      if (a && a.ok) {
        var v = document.getElementById('btVisits'); if (v) v.textContent = a.last7 != null ? a.last7 : 0;
        var days = (a.daily || []).slice(-14);
        var sp = document.getElementById('btSpark');
        if (sp && days.length) {
          var max = Math.max.apply(null, days.map(function (x) { return x.count; })) || 1;
          sp.innerHTML = days.map(function (x) { return '<i style="height:' + Math.max(8, x.count / max * 100) + '%" title="' + esc(x.date + ': ' + x.count) + '"></i>'; }).join('');
        }
      }
    } catch (e) {}
  }

  /* ------------------------------------------------------------------
     MY SITES: toolbar, filters, grid / list
     ------------------------------------------------------------------ */
  var PALETTE = [['#234386', '#3a5cb0'], ['#ed7328', '#f6a15c'], ['#2e7d4f', '#56b07c'], ['#7a4bc4', '#a07be0'], ['#c2410c', '#f08a4b'], ['#0f766e', '#2fb3a6']];
  var TRASH = '<polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>';

  App.pageSites = async function () {
    var r = await fetch('/api/site', { credentials: 'same-origin' });
    var d = await r.json();
    if (!d.ok) throw new Error(d.error);
    var sites = d.sites || [];
    var head = '<div class="page-head"><div><div class="eyebrow">Sites</div><h1 class="page-title">My Sites</h1>' +
      '<p class="page-sub">' + sites.length + ' website' + (sites.length === 1 ? '' : 's') + '</p></div>' +
      '<button class="btn btn-primary btn-sm" type="button" onclick="App.go(\'sites-new\')">+ New site</button></div>';
    if (!sites.length) {
      content.innerHTML = head + '<div class="card" style="text-align:center;padding:56px 32px"><div style="font-family:var(--serif);font-size:28px;margin-bottom:10px">No websites yet</div>' +
        '<p style="color:var(--fog);font-size:15px;margin-bottom:22px">Create one from scratch or start from a template.</p>' +
        '<div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap"><button class="btn btn-primary btn-sm" type="button" onclick="App.go(\'sites-new\')">+ Create website</button>' +
        '<button class="btn btn-sm" type="button" style="background:#eef1fa;color:var(--indigo)" onclick="App.go(\'templates\')">Browse templates</button></div></div>';
      return;
    }
    var live = sites.filter(function (s) { return s.status === 'live'; }).length;
    var view = store('hh_sites_view') === 'list' ? 'list' : 'grid';
    var state = { q: '', f: 'all', view: view };
    content.innerHTML = head +
      '<div class="lt-toolbar" role="search">' +
        '<input class="lt-search" id="ltQ" type="search" placeholder="Search by name or address" aria-label="Search sites">' +
        '<div class="lt-chips" role="group" aria-label="Filter">' +
          '<button class="lt-chip on" type="button" data-f="all">All<b>' + sites.length + '</b></button>' +
          '<button class="lt-chip" type="button" data-f="live">Live<b>' + live + '</b></button>' +
          '<button class="lt-chip" type="button" data-f="draft">Draft<b>' + (sites.length - live) + '</b></button></div>' +
        '<div class="lt-view" role="group" aria-label="View">' +
          '<button type="button" data-v="grid" aria-label="Grid view" title="Grid">' + svg('<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>') + '</button>' +
          '<button type="button" data-v="list" aria-label="List view" title="List">' + svg('<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>') + '</button></div>' +
      '</div><div id="ltOut"></div>';

    function draw() {
      var q = state.q.toLowerCase();
      var list = sites.filter(function (s) {
        if (state.f !== 'all' && s.status !== state.f) return false;
        return !q || (s.name + ' ' + s.subdomain).toLowerCase().indexOf(q) >= 0;
      });
      var out = document.getElementById('ltOut');
      if (!out) return;
      var tb = content.querySelectorAll('.lt-view button');
      for (var i = 0; i < tb.length; i++) tb[i].classList.toggle('on', tb[i].getAttribute('data-v') === state.view);
      if (!list.length) { out.innerHTML = '<p style="padding:30px;text-align:center;color:var(--fog)">No sites match.</p>'; return; }
      function badge(s) { return s.status === 'live' ? '<span class="badge badge-live">● LIVE</span>' : '<span class="badge badge-draft">○ DRAFT</span>'; }
      function del(s, cls) {
        return '<button class="' + cls + '" type="button" aria-label="Delete ' + esc(s.name) + '" data-del="' + Number(s.id) + '" data-name="' + esc(s.name) + '">' + svg(TRASH) + '</button>';
      }
      if (state.view === 'grid') {
        out.innerHTML = '<div class="site-grid">' + list.map(function (s) {
          var c = PALETTE[sites.indexOf(s) % PALETTE.length];
          return '<div class="site-tile" role="link" tabindex="0" data-open="' + Number(s.id) + '">' +
            '<div class="st-thumb" style="background:linear-gradient(135deg,' + c[0] + ',' + c[1] + ')"><div class="chrome"><i></i><i></i><i></i></div>' +
            '<div class="ini">' + esc((s.name || '?').trim().charAt(0).toUpperCase()) + '</div></div>' +
            del(s, 'st-del') +
            '<div class="st-body"><div class="st-name">' + esc(s.name) + '</div><div class="st-url">' + esc(s.subdomain) + '.hairiamri.buzz</div>' +
            '<div class="st-foot">' + badge(s) + '<span class="st-ago">' + esc(ago(s.updated_at || s.created_at)) + '</span></div></div></div>';
        }).join('') + '</div>';
      } else {
        out.innerHTML = '<div class="site-list">' + list.map(function (s) {
          return '<div class="site-row" role="link" tabindex="0" data-open="' + Number(s.id) + '"><div class="site-row-main"><div class="site-row-name">' + esc(s.name) + '</div>' +
            '<div class="site-row-sub">' + esc(s.subdomain) + '.hairiamri.buzz</div></div>' +
            '<div class="site-row-meta"><span class="ago">' + esc(ago(s.updated_at || s.created_at)) + '</span>' + badge(s) + del(s, 'btn btn-danger btn-sm') + '</div></div>';
        }).join('') + '</div>';
      }
    }

    var toolbar = content.querySelector('.lt-toolbar');
    toolbar.addEventListener('click', function (e) {
      var chip = e.target.closest('[data-f]');
      if (chip) {
        state.f = chip.getAttribute('data-f');
        var all = toolbar.querySelectorAll('[data-f]');
        for (var i = 0; i < all.length; i++) all[i].classList.toggle('on', all[i] === chip);
        draw(); return;
      }
      var v = e.target.closest('[data-v]');
      if (v) { state.view = v.getAttribute('data-v'); store('hh_sites_view', state.view); draw(); }
    });
    document.getElementById('ltQ').addEventListener('input', function (e) { state.q = e.target.value.trim(); draw(); });
    var out = document.getElementById('ltOut');
    out.addEventListener('click', function (e) {
      var d = e.target.closest('[data-del]');
      if (d) { e.stopPropagation(); App.confirmDelete(Number(d.getAttribute('data-del')), d.getAttribute('data-name')); return; }
      var o = e.target.closest('[data-open]');
      if (o) App.go('editor/' + o.getAttribute('data-open'));
    });
    out.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      var o = e.target.closest('[data-open]');
      if (o && e.target === o) { e.preventDefault(); App.go('editor/' + o.getAttribute('data-open')); }
    });
    draw();
  };

  /* ------------------------------------------------------------------
     Per-page rearrangements (idempotent)
     ------------------------------------------------------------------ */
  var HOOKS = {};

  // Create New Site: 3-step wizard + live address preview
  HOOKS['sites-new'] = function () {
    var card = content.querySelector(':scope > .card');
    if (!card || card.getAttribute('data-wiz')) return;
    var fName = card.querySelector('#fName'), fSub = card.querySelector('#fSub');
    var adv = card.querySelector('#advToggle'), panel = card.querySelector('#advPanel'), btn = card.querySelector('#fBtn');
    if (!fName || !fSub || !adv || !panel || !btn) return;
    card.setAttribute('data-wiz', '1');

    var fields = [fName.closest('.field'), fSub.closest('.field')];
    var advWrap = adv.parentNode;

    var wrap = document.createElement('div');
    wrap.className = 'wiz';
    card.parentNode.insertBefore(wrap, card);
    wrap.appendChild(card);

    var steps = document.createElement('ol');
    steps.className = 'wiz-steps';
    steps.innerHTML = '<li class="on">Name &amp; address</li><li>Options</li><li>Review</li>';
    var s1 = document.createElement('div'); s1.className = 'wiz-step';
    var s2 = document.createElement('div'); s2.className = 'wiz-step'; s2.hidden = true;
    var s3 = document.createElement('div'); s3.className = 'wiz-step'; s3.hidden = true;
    fields.forEach(function (f) { s1.appendChild(f); });
    adv.style.display = 'none';
    panel.style.display = 'block'; panel.style.borderTop = '0'; panel.style.paddingTop = '0'; panel.style.marginTop = '0';
    s2.appendChild(panel);
    s3.innerHTML = '<dl class="wiz-sum" id="wizSum"></dl>';
    btn.style.marginTop = '18px';
    s3.appendChild(btn);
    if (advWrap && advWrap.parentNode) advWrap.parentNode.removeChild(advWrap);

    var nav = document.createElement('div');
    nav.className = 'wiz-nav';
    nav.innerHTML = '<button type="button" class="btn btn-ghost btn-sm" data-wz="back">Back</button><button type="button" class="btn btn-primary btn-sm" data-wz="next">Next</button>';

    card.insertBefore(steps, card.firstChild);
    card.appendChild(s1); card.appendChild(s2); card.appendChild(s3); card.appendChild(nav);

    var aside = document.createElement('aside');
    aside.className = 'wiz-aside';
    aside.setAttribute('aria-label', 'Preview');
    aside.innerHTML = '<div class="bar"><i></i><i></i><i></i><div class="addr" id="wizAddr">yoursite.hairiamri.buzz</div></div>' +
      '<div class="pv"><div class="t" id="wizT">Your site</div><div class="s">coming soon&hellip;</div></div>' +
      '<div class="meta"><span>Starts as</span><span id="wizSt" class="badge badge-draft">○ DRAFT</span></div>';
    wrap.appendChild(aside);

    var step = 0, all = [s1, s2, s3];
    function sub() {
      var cs = fSub.value.trim().toLowerCase();
      var a = fName.value.trim().toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 30);
      return cs || a;
    }
    function status() { var r = card.querySelector('input[name=initStat]:checked'); return r ? r.value : 'draft'; }
    function preview() {
      var sd = sub();
      document.getElementById('wizAddr').textContent = (sd || 'yoursite') + '.hairiamri.buzz';
      document.getElementById('wizT').textContent = fName.value.trim() || 'Your site';
      var st = document.getElementById('wizSt'), live = status() === 'live';
      st.className = 'badge ' + (live ? 'badge-live' : 'badge-draft');
      st.textContent = live ? '● LIVE' : '○ DRAFT';
    }
    function summary() {
      var dup = card.querySelector('#fDup');
      var desc = card.querySelector('#fDesc');
      var an = card.querySelector('#fAnalytics');
      var rows = [
        ['Name', fName.value.trim()],
        ['Address', sub() + '.hairiamri.buzz'],
        ['Starts as', status() === 'live' ? 'Published' : 'Draft'],
        ['Analytics', an && an.checked ? 'On' : 'Off']
      ];
      if (desc && desc.value.trim()) rows.push(['Description', desc.value.trim()]);
      if (dup && dup.value !== '0') rows.push(['Copied from', dup.options[dup.selectedIndex].text]);
      document.getElementById('wizSum').innerHTML = rows.map(function (r) { return '<dt>' + esc(r[0]) + '</dt><dd>' + esc(r[1]) + '</dd>'; }).join('');
    }
    function show(n) {
      step = n;
      all.forEach(function (el, i) { el.hidden = i !== n; });
      var li = steps.querySelectorAll('li');
      for (var i = 0; i < li.length; i++) { li[i].classList.toggle('on', i === n); li[i].classList.toggle('done', i < n); }
      nav.querySelector('[data-wz="back"]').style.visibility = n === 0 ? 'hidden' : 'visible';
      nav.querySelector('[data-wz="next"]').style.display = n === 2 ? 'none' : '';
      if (n === 2) summary();
      var focus = n === 0 ? fName : n === 2 ? btn : all[n].querySelector('input,textarea,select');
      if (focus) focus.focus({ preventScroll: true });
    }
    function valid() {
      if (!fName.value.trim()) { fName.focus(); fName.style.borderColor = '#b3261e'; return false; }
      if (!/^[a-z0-9][a-z0-9-]*$/.test(sub())) { fSub.focus(); fSub.style.borderColor = '#b3261e'; return false; }
      fName.style.borderColor = ''; fSub.style.borderColor = '';
      return true;
    }
    nav.addEventListener('click', function (e) {
      var b = e.target.closest('[data-wz]');
      if (!b) return;
      if (b.getAttribute('data-wz') === 'next') { if (step === 0 && !valid()) return; show(Math.min(2, step + 1)); }
      else show(Math.max(0, step - 1));
    });
    [fName, fSub].forEach(function (el) {
      el.addEventListener('input', preview);
      el.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); if (valid()) show(1); } });
    });
    card.addEventListener('change', preview);
    preview();
    show(0);
  };

  // Account pages: side navigation + danger zone
  function accountNav() {
    if (content.querySelector('.acct-wrap')) return dangerZone();
    var head = headOf();
    if (!head) return;
    var rest = [].slice.call(content.children).filter(function (n) { return n !== head; });
    if (!rest.length || (rest.length === 1 && rest[0].classList.contains('loading-wrap'))) return;
    var wrap = document.createElement('div');
    wrap.className = 'acct-wrap';
    var nav = document.createElement('nav');
    nav.className = 'acct-nav';
    nav.setAttribute('aria-label', 'Account');
    nav.innerHTML = ACCOUNT.map(function (a) {
      return '<a href="#/' + a[0] + '"' + (a[0] === current ? ' class="on" aria-current="page"' : '') + ' onclick="event.preventDefault();App.go(\'' + a[0] + '\')">' + svg(a[2]) + esc(a[1]) + '</a>';
    }).join('');
    var main = document.createElement('div');
    main.className = 'acct-main';
    rest.forEach(function (n) { main.appendChild(n); });
    wrap.appendChild(nav); wrap.appendChild(main);
    content.appendChild(wrap);
    dangerZone();
  }
  function dangerZone() {
    var btns = content.querySelectorAll('.btn-danger');
    for (var i = 0; i < btns.length; i++) {
      if (!/delete|deactivate|close account/i.test(btns[i].textContent)) continue;
      var card = btns[i].closest('.card');
      if (card && !card.classList.contains('danger-zone')) card.classList.add('danger-zone');
    }
  }
  ACCOUNT_IDS.forEach(function (id) { HOOKS[id] = accountNav; });

  // Usage: storage split as a ring inside the total card
  var usageRing = { busy: false };
  HOOKS.usage = function () {
    accountNav();
    var total = content.querySelector('.acct-main .card');
    if (!total || total.querySelector('.use-ring') || usageRing.busy) return;
    usageRing.busy = true;
    fetch('/api/usage', { credentials: 'same-origin' }).then(function (r) { return r.json(); }).then(function (d) {
      usageRing.busy = false;
      if (!d || !d.ok || total.querySelector('.use-ring') || !document.body.contains(total)) return;
      var img = d.files_bytes || 0, code = d.code_bytes || 0, sum = img + code;
      var C = 2 * Math.PI * 52, a = sum ? img / sum : 0;
      var ring = '<svg viewBox="0 0 132 132" role="img" aria-label="Images ' + Math.round(a * 100) + '%, code ' + Math.round((1 - a) * 100) + '%">' +
        '<circle cx="66" cy="66" r="52" fill="none" stroke="#eef1fa" stroke-width="16"/>' +
        (sum ? '<circle cx="66" cy="66" r="52" fill="none" stroke="#ffc400" stroke-width="16" stroke-dasharray="' + (C * (1 - a)) + ' ' + C + '" transform="rotate(-90 66 66)"/>' +
               '<circle cx="66" cy="66" r="52" fill="none" stroke="#234386" stroke-width="16" stroke-dasharray="' + (C * a) + ' ' + C + '" stroke-dashoffset="' + (-C * (1 - a)) + '" transform="rotate(-90 66 66)"/>' : '') +
        '<text x="66" y="72" text-anchor="middle" font-family="Bebas Neue,Oswald,sans-serif" font-size="26" fill="#234386">' + (sum ? Math.round(a * 100) + '%' : '0') + '</text></svg>';
      var box = document.createElement('div');
      box.className = 'use-ring';
      box.style.marginTop = '16px';
      box.innerHTML = ring + '<div class="lg"><div><span style="background:#234386"></span>Images</div><div><span style="background:#ffc400"></span>Code (HTML, CSS, JS)</div></div>';
      total.appendChild(box);
    }).catch(function () { usageRing.busy = false; });
  };

  // Deployments + notifications: vertical timeline
  function timeline() {
    var cards = content.querySelectorAll('.card:not(.empty-state)');
    if (cards.length < 1) return;
    var parent = cards[0].parentNode;
    if (parent.classList.contains('tl')) return;
    if (parent === content) {
      var box = document.createElement('div');
      box.className = 'tl';
      content.insertBefore(box, cards[0]);
      for (var i = 0; i < cards.length; i++) if (cards[i].parentNode === content) box.appendChild(cards[i]);
    } else {
      parent.classList.add('tl');
    }
  }
  HOOKS.deployments = timeline;
  HOOKS.notifications = timeline;

  // Templates: filters move into the banner
  HOOKS.templates = function () {
    var head = headOf(), search = content.querySelector('#tplSearch');
    if (!head || !search) return;
    var row = search.parentNode;
    if (row.classList.contains('gal-tools')) return;
    row.classList.add('gal-tools');
    head.appendChild(row);
  };

  // Analytics: big chart first, numbers as one strip
  function chartFirst() {
    var grid = content.querySelector(':scope > .grid-4');
    var chart = content.querySelector('.chart');
    if (grid && !grid.classList.contains('stat-strip')) grid.classList.add('stat-strip');
    if (!chart) return;
    var card = chart.closest('.card');
    if (!card || card.classList.contains('chart-lead')) return;
    card.classList.add('chart-lead');
    var head = headOf();
    if (head && head.nextSibling !== card) content.insertBefore(card, head.nextSibling);
  }
  HOOKS.stats = chartFirst;
  HOOKS.traffic = chartFirst;
  HOOKS.devices = chartFirst;

  /* ------------------------------------------------------------------
     Announcement banner (Admin > Settings > Announcement Banner)
     ------------------------------------------------------------------ */
  var ALLOWED = { B: 1, STRONG: 1, I: 1, EM: 1, U: 1, BR: 1, A: 1, SPAN: 1, SMALL: 1, P: 1 };
  function cleanHtml(html) {
    var doc = new DOMParser().parseFromString('<div>' + html + '</div>', 'text/html');
    var root = doc.body.firstChild;
    (function walk(node) {
      var kids = [].slice.call(node.childNodes);
      kids.forEach(function (k) {
        if (k.nodeType === 3) return;
        if (k.nodeType === 1 && /^(SCRIPT|STYLE|IFRAME|OBJECT|NOSCRIPT|TEMPLATE)$/.test(k.tagName)) { node.removeChild(k); return; }
        if (k.nodeType !== 1 || !ALLOWED[k.tagName]) {
          node.replaceChild(doc.createTextNode(k.textContent || ''), k);
          return;
        }
        var href = k.tagName === 'A' ? (k.getAttribute('href') || '') : '';
        while (k.attributes.length) k.removeAttribute(k.attributes[0].name);
        if (k.tagName === 'A') {
          if (/^(https?:|mailto:|\/|#)/i.test(href.trim())) {
            k.setAttribute('href', href.trim());
            if (/^https?:/i.test(href.trim())) { k.setAttribute('target', '_blank'); k.setAttribute('rel', 'noopener noreferrer'); }
          }
        }
        walk(k);
      });
    })(root);
    return root.innerHTML;
  }

  async function loadAnnouncement() {
    try {
      var r = await fetch('/api/announcement', { credentials: 'same-origin' });
      var d = await r.json();
      var a = d && d.announcement;
      if (!a || !a.html || store('hh_ann_closed') === a.id) return;
      var bar = document.createElement('div');
      bar.id = 'hhAnnounce';
      bar.className = 'hh-ann';
      bar.setAttribute('role', 'status');
      bar.innerHTML = '<span class="hh-ann-ic" aria-hidden="true">' + svg('<path d="M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1zM16 8a5 5 0 0 1 0 8M19 5a9 9 0 0 1 0 14"/>') + '</span>' +
        '<div class="hh-ann-txt">' + cleanHtml(a.html) + '</div>' +
        '<button type="button" class="hh-ann-x" aria-label="Dismiss announcement">&times;</button>';
      bar.querySelector('.hh-ann-x').onclick = function () { store('hh_ann_closed', a.id); bar.remove(); };
      content.parentNode.insertBefore(bar, content);
    } catch (e) {}
  }

  /* ------------------------------------------------------------------
     Settings > Appearance > Reduce animations
     ------------------------------------------------------------------ */
  function applyReduceMotion(on) { document.documentElement.classList.toggle('hh-reduce-motion', !!on); }
  async function loadAppearance() {
    try {
      var r = await fetch('/api/auth/settings', { credentials: 'same-origin' });
      var d = await r.json();
      applyReduceMotion(d && d.ok && d.settings && d.settings.appearance && d.settings.appearance.reduceAnimations);
    } catch (e) {}
  }
  // settings.js calls App.applyZoomLock after a successful save: pick up the new value there too
  var origZoom = App.applyZoomLock;
  App.applyZoomLock = function (on) {
    var cb = document.getElementById('setReduceAnim');
    if (cb) applyReduceMotion(cb.checked);
    return origZoom ? origZoom.apply(this, arguments) : undefined;
  };

  /* ------------------------------------------------------------------
     Getting started checklist (inside the Home bento)
     ------------------------------------------------------------------ */
  async function loadChecklist(sites) {
    var uid = (App.user && App.user.id) || 'me';
    if (store('hh_gs_hidden_' + uid) === '1') return;
    var live = sites.filter(function (s) { return s.status === 'live'; });
    var hasImage = false;
    try {
      var r = await fetch('/api/usage', { credentials: 'same-origin' });
      var u = await r.json();
      hasImage = !!(u && u.ok && u.files_bytes > 0);
    } catch (e) {}
    var shared = store('hh_gs_shared_' + uid) === '1';
    var steps = [
      [sites.length > 0, 'Create your first site', 'sites-new'],
      [live.length > 0, 'Publish it so it goes live', sites.length ? 'editor/' + Number(sites[0].id) : 'sites-new'],
      [hasImage, 'Upload an image', 'assets'],
      [shared, 'Share your link', null]
    ];
    var done = steps.filter(function (s) { return s[0]; }).length;
    var bento = content.querySelector('.bento');
    if (!bento || bento.querySelector('.bt-check')) return;
    var tile = document.createElement('section');
    tile.className = 'bt bt-check';
    tile.setAttribute('aria-label', 'Getting started');
    var liveUrl = live.length ? 'https://' + live[0].subdomain + '.hairiamri.buzz' : '';
    tile.innerHTML = '<div class="gs-head"><h3>Getting started</h3><span class="gs-n">' + done + ' / ' + steps.length + '</span>' +
      '<button type="button" class="gs-hide" aria-label="Hide checklist" title="Hide">&times;</button></div>' +
      '<div class="gs-bar"><i style="width:' + (done / steps.length * 100) + '%"></i></div>' +
      (done === steps.length ? '<p class="gs-done">All done &mdash; nice work!</p>' : '') +
      '<ol class="gs-list">' + steps.map(function (s, i) {
        var act = s[0] ? '' : (s[2]
          ? '<button type="button" class="gs-go" data-go="' + esc(s[2]) + '">Go</button>'
          : '<button type="button" class="gs-go" data-share' + (liveUrl ? '' : ' disabled title="Publish a site first"') + '>Copy link</button>');
        return '<li class="' + (s[0] ? 'ok' : '') + '"><span class="gs-dot" aria-hidden="true">' + (s[0] ? '&#10003;' : i + 1) + '</span><span class="gs-t">' + esc(s[1]) + '</span>' + act + '</li>';
      }).join('') + '</ol>';
    tile.addEventListener('click', function (e) {
      var g = e.target.closest('[data-go]');
      if (g) { App.go(g.getAttribute('data-go')); return; }
      if (e.target.closest('[data-share]') && liveUrl) {
        var ok = function () { store('hh_gs_shared_' + uid, '1'); if (window.toast) toast('Link copied: ' + liveUrl, 'success'); tile.remove(); bento.classList.remove('has-check'); loadChecklist(sites); };
        if (navigator.clipboard) navigator.clipboard.writeText(liveUrl).then(ok, ok); else ok();
        return;
      }
      if (e.target.closest('.gs-hide')) { store('hh_gs_hidden_' + uid, '1'); tile.remove(); bento.classList.remove('has-check'); }
    });
    var anchor = bento.querySelector('.bt-quick');
    bento.insertBefore(tile, anchor);
    bento.classList.add('has-check');
  }

  // App.init runs on DOMContentLoaded (after this file), so the first route
  // already goes through the wrapper above; just tag the layout early.
  setLayout(window.location.hash.replace('#/', '') || 'home');
  document.addEventListener('DOMContentLoaded', function () { loadAnnouncement(); loadAppearance(); });
})();
