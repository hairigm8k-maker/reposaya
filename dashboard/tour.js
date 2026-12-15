/* ==========================================================================
   First-login guide for the dashboard.
   - Opens by itself once for a new account (GET /api/auth/onboarding).
   - Can be replayed any time from Help > Take the Tour.
   - Spotlights the real buttons; falls back to a centred card when a target
     is hidden (collapsed group, closed mobile sidebar).
   ========================================================================== */
(function () {
  'use strict';

  var STEPS = [
    { center: true, hero: true,
      title: function (n) { return 'Welcome, ' + n + '!'; },
      body: 'Let’s take a one-minute tour so you know where everything is. You can skip it now and replay it later from <b>Help › Take the Tour</b>.' },
    { target: '#sbCta', side: 'right', sidebar: true,
      title: 'Create a new site',
      body: 'Start here. Pick a name and a subdomain like <b>yourname.hairiamri.buzz</b>, then paste or write your HTML, CSS and JS.' },
    { target: '.nb-link[href="#/sites"]', side: 'right', sidebar: true,
      title: 'My Sites',
      body: 'All your websites live here. Open one to edit it, <b>Publish</b> it to make it live, or switch it back to draft.' },
    { target: '.nb-link[href="#/templates"]', side: 'right', sidebar: true,
      title: 'Templates',
      body: 'No idea where to start? Choose a ready-made design and make it yours.' },
    { target: '.nb-link[href="#/prompts"]', side: 'right', sidebar: true,
      title: 'Prompt Gallery',
      body: 'Copy a prompt, paste it into your favourite AI, and get a full website you can publish here.' },
    { target: '.nb-link[href="#/assets"]', side: 'right', sidebar: true,
      title: 'Asset Upload',
      body: 'Upload images and files, then use them in your pages.' },
    { target: '.nb-link[href="#/stats"]', side: 'right', sidebar: true,
      title: 'Visitor Stats',
      body: 'See how many people visit your sites, where they come from and which devices they use.' },
    { target: '#tbBell', side: 'bottom',
      title: 'Notifications',
      body: 'Updates from us show up here. The bell shakes when there is something new.' },
    { target: '.nb-link[href="#/ai-helper"]', side: 'right', sidebar: true,
      title: 'Stuck? Ask the AI Helper',
      body: 'Chat with our helpers about code, design or deploying. They answer in plain English.' },
    { target: '.nb-link[href="#/tutorials"]', side: 'right', sidebar: true,
      title: 'Video tutorials',
      body: 'Watch a short step-by-step video on building and publishing your first site.' },
    { target: '#tbUser', side: 'bottom',
      title: 'Your account',
      body: 'Tap your initial to log out. Profile, password and security live under <b>Account</b> in the sidebar.' },
    { center: true, final: true,
      title: 'You’re all set!',
      body: 'Ready to put something online? Create your first site now. You can replay this tour any time from <b>Help › Take the Tour</b>.' }
  ];

  var CSS = '' +
    '.hht-layer{position:fixed;inset:0;z-index:100000;pointer-events:auto}' +
    '.hht-dim{position:fixed;inset:0;background:rgba(22,33,63,.55)}' +
    '.hht-spot{position:fixed;border-radius:14px;box-shadow:0 0 0 9999px rgba(22,33,63,.55),0 0 0 3px #ffc400,0 0 24px 4px rgba(255,196,0,.55);transition:all .3s ease;pointer-events:none}' +
    '.hht-card{position:fixed;width:340px;max-width:calc(100vw - 32px);padding:22px 22px 18px;border-radius:18px;background:#fbf9f6;color:#16213f;' +
      'box-shadow:0 18px 50px rgba(22,33,63,.35);font:15px/1.55 Inter,system-ui,sans-serif;transition:top .3s ease,left .3s ease,opacity .2s}' +
    '.hht-card.center{width:420px}' +
    '.hht-card.center:before{content:"";position:absolute;right:-18px;top:-18px;width:76px;height:76px;border-radius:50%;background:#ffc400;opacity:.35;z-index:-1}' +
    '.hht-eyebrow{font:600 11px/1 Jost,Futura,sans-serif;letter-spacing:.16em;text-transform:uppercase;color:#ed7328;margin-bottom:8px}' +
    '.hht-title{margin:0 0 8px;font:400 30px/1 "Bebas Neue",Oswald,Impact,sans-serif;letter-spacing:.02em;color:#234386}' +
    '.hht-card.center .hht-title{font-size:38px}' +
    '.hht-body{margin:0;color:#3d4559}' +
    '.hht-body b{color:#16213f}' +
    '.hht-script{display:block;margin:6px 0 2px;font:22px/1.2 Caveat,cursive;color:#234386}' +
    '.hht-foot{display:flex;align-items:center;gap:10px;margin-top:18px}' +
    '.hht-dots{display:flex;gap:5px;margin-right:auto;flex-wrap:wrap}' +
    '.hht-dots i{width:7px;height:7px;border-radius:50%;background:#d9d2c3}' +
    '.hht-dots i.on{width:18px;border-radius:4px;background:#234386}' +
    '.hht-btn{border:0;border-radius:999px;padding:9px 18px;font:600 13px/1 Jost,Futura,sans-serif;letter-spacing:.08em;text-transform:uppercase;cursor:pointer}' +
    '.hht-next{background:#234386;color:#fff}' +
    '.hht-next:hover{background:#16213f}' +
    '.hht-back{background:transparent;color:#234386;padding:9px 10px}' +
    '.hht-skip{position:absolute;top:12px;right:14px;border:0;background:none;font:500 12px Jost,sans-serif;color:#7a8195;cursor:pointer;text-decoration:underline}' +
    '.hht-cta{background:#ffc400;color:#16213f;box-shadow:0 3px 0 #16213f}' +
    '.hht-arrow{position:absolute;width:14px;height:14px;background:#fbf9f6;transform:rotate(45deg)}' +
    '.hht-btn:focus-visible,.hht-skip:focus-visible{outline:3px solid #ffc400;outline-offset:2px}' +
    '@media (max-width:600px){.hht-card,.hht-card.center{left:16px!important;right:16px;width:auto;max-width:none;top:auto!important;bottom:16px}.hht-arrow{display:none}.hht-title{font-size:26px}.hht-card.center .hht-title{font-size:32px}}' +
    '@media (prefers-reduced-motion:reduce){.hht-spot,.hht-card{transition:none}}';

  var state = { i: 0, layer: null, spot: null, card: null, openedSidebar: false, user: null, onKey: null, onResize: null };

  function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function firstName() { var u = state.user || {}; var n = (u.name || '').trim().split(/\s+/)[0] || (u.email || 'there').split('@')[0]; return esc(n); }
  function isMobile() { return window.innerWidth <= 900; }

  function save(status) {
    try { fetch('/api/auth/onboarding', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: status }) }); } catch (e) {}
  }

  function visibleTarget(sel) {
    var t = document.querySelector(sel);
    if (!t) return null;
    // open a collapsed sidebar group for this step only (not saved)
    var sec = t.closest && t.closest('.nb-sec.collapsed');
    if (sec) { sec.classList.remove('collapsed'); sec.setAttribute('data-hht-reopen', '1'); }
    var r = t.getBoundingClientRect();
    if (!r.width || !r.height || r.right < 0 || r.left > window.innerWidth) return null;
    return t;
  }

  function restoreGroups() {
    var list = document.querySelectorAll('[data-hht-reopen]');
    for (var i = 0; i < list.length; i++) { list[i].classList.add('collapsed'); list[i].removeAttribute('data-hht-reopen'); }
  }

  function render() {
    var s = STEPS[state.i];
    var last = state.i === STEPS.length - 1;

    // mobile: the sidebar is off-canvas, so slide it in for sidebar steps
    if (isMobile() && window.App && App.openSidebar && App.closeSidebar) {
      if (s.sidebar && !state.openedSidebar) {
        App.openSidebar(); state.openedSidebar = true;
        // wait for the slide-in so the spotlight lands on the real position
        clearTimeout(state.wait); state.wait = setTimeout(render, 380);
      }
      else if (!s.sidebar && state.openedSidebar) { App.closeSidebar(); state.openedSidebar = false; }
    }
    restoreGroups();

    var target = s.target ? visibleTarget(s.target) : null;
    if (target && target.scrollIntoView) target.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    state.target = target; state.side = s.side;
    var center = s.center || !target;

    var dots = '';
    for (var d = 1; d < STEPS.length - 1; d++) dots += '<i class="' + (d === state.i ? 'on' : '') + '"></i>';
    var title = typeof s.title === 'function' ? s.title(firstName()) : s.title;

    var foot;
    if (s.hero) {
      foot = '<div class="hht-foot"><button class="hht-btn hht-back" data-hht="skip">Skip</button><span style="margin-right:auto"></span><button class="hht-btn hht-next" data-hht="next">Start tour</button></div>';
    } else if (last) {
      foot = '<div class="hht-foot"><button class="hht-btn hht-back" data-hht="done">Maybe later</button><span style="margin-right:auto"></span><button class="hht-btn hht-cta" data-hht="create">Create my first site</button></div>';
    } else {
      foot = '<div class="hht-foot"><div class="hht-dots">' + dots + '</div>' +
        '<button class="hht-btn hht-back" data-hht="back">Back</button>' +
        '<button class="hht-btn hht-next" data-hht="next">' + (state.i === STEPS.length - 2 ? 'Finish' : 'Next') + '</button></div>';
    }

    state.card.className = 'hht-card' + (center ? ' center' : '');
    state.card.innerHTML =
      (s.hero || last ? '' : '<button class="hht-skip" data-hht="skip">Skip tour</button>') +
      '<div class="hht-eyebrow">' + (s.hero ? 'Getting started' : last ? 'Done' : 'Step ' + state.i + ' of ' + (STEPS.length - 2)) + '</div>' +
      '<h2 class="hht-title" id="hhtTitle">' + title + '</h2>' +
      (s.hero ? '<span class="hht-script">build something lovely today</span>' : '') +
      '<p class="hht-body">' + s.body + '</p>' + foot;
    state.card.setAttribute('aria-labelledby', 'hhtTitle');

    if (center) {
      state.spot.style.display = 'none';
      state.dim.style.display = 'block';
      place(null);
    } else {
      state.dim.style.display = 'none';
      state.spot.style.display = 'block';
      place(target, s.side);
    }
    var btn = state.card.querySelector('.hht-next,.hht-cta');
    if (btn) btn.focus({ preventScroll: true });
  }

  function place(target, side) {
    var card = state.card;
    var old = card.querySelector('.hht-arrow'); if (old) old.remove();
    if (!target) {
      card.style.left = Math.max(16, (window.innerWidth - card.offsetWidth) / 2) + 'px';
      card.style.top = Math.max(16, (window.innerHeight - card.offsetHeight) / 2) + 'px';
      return;
    }
    var r = target.getBoundingClientRect(), pad = 6;
    var sp = state.spot.style;
    sp.left = (r.left - pad) + 'px'; sp.top = (r.top - pad) + 'px';
    sp.width = (r.width + pad * 2) + 'px'; sp.height = (r.height + pad * 2) + 'px';
    if (window.innerWidth <= 600) return; // bottom sheet on phones (CSS)

    var cw = card.offsetWidth, ch = card.offsetHeight, gap = 18, x, y;
    if (side === 'bottom') { x = r.left + r.width / 2 - cw / 2; y = r.bottom + gap; }
    else { x = r.right + gap; y = r.top + r.height / 2 - ch / 2; }
    if (x + cw > window.innerWidth - 16) { x = window.innerWidth - cw - 16; }
    x = Math.max(16, x);
    y = Math.max(16, Math.min(y, window.innerHeight - ch - 16));
    card.style.left = x + 'px'; card.style.top = y + 'px';

    var a = el('i', 'hht-arrow');
    if (side === 'bottom') { a.style.top = '-7px'; a.style.left = Math.max(18, Math.min(cw - 32, r.left + r.width / 2 - x - 7)) + 'px'; }
    else { a.style.left = '-7px'; a.style.top = Math.max(18, Math.min(ch - 32, r.top + r.height / 2 - y - 7)) + 'px'; }
    card.appendChild(a);
  }

  function close(status) {
    if (!state.layer) return;
    restoreGroups();
    if (state.openedSidebar && window.App && App.closeSidebar) App.closeSidebar();
    state.openedSidebar = false;
    document.removeEventListener('keydown', state.onKey, true);
    window.removeEventListener('resize', state.onResize);
    window.removeEventListener('scroll', state.onScroll, true);
    clearTimeout(state.wait);
    state.layer.remove();
    state.layer = null;
    if (status) save(status);
  }

  function onClick(e) {
    var b = e.target.closest('[data-hht]');
    if (!b) return;
    var act = b.getAttribute('data-hht');
    if (act === 'next') { if (state.i < STEPS.length - 1) { state.i++; render(); } }
    else if (act === 'back') { if (state.i > 0) { state.i--; render(); } }
    else if (act === 'skip') close('skipped');
    else if (act === 'done') close('done');
    else if (act === 'create') { close('done'); if (window.App && App.go) App.go('sites-new'); }
  }

  function start(user) {
    if (state.layer) return;
    state.user = user || (window.App && App.user) || null;
    state.i = 0;
    if (!document.getElementById('hhtCss')) { var st = el('style'); st.id = 'hhtCss'; st.textContent = CSS; document.head.appendChild(st); }
    state.layer = el('div', 'hht-layer');
    state.layer.setAttribute('role', 'dialog');
    state.layer.setAttribute('aria-modal', 'true');
    state.dim = el('div', 'hht-dim');
    state.spot = el('div', 'hht-spot');
    state.card = el('div', 'hht-card');
    state.layer.appendChild(state.dim);
    state.layer.appendChild(state.spot);
    state.layer.appendChild(state.card);
    state.layer.addEventListener('click', onClick);
    document.body.appendChild(state.layer);
    state.onKey = function (e) {
      if (e.key === 'Escape') { e.preventDefault(); close('skipped'); }
      else if (e.key === 'ArrowRight' && state.i < STEPS.length - 1) { state.i++; render(); }
      else if (e.key === 'ArrowLeft' && state.i > 0) { state.i--; render(); }
    };
    state.onResize = function () { if (state.layer) render(); };
    // keep the spotlight on its target when the page or the sidebar scrolls
    state.onScroll = function () {
      if (!state.layer || !state.target || state.spot.style.display === 'none') return;
      cancelAnimationFrame(state.raf);
      state.raf = requestAnimationFrame(function () { if (state.layer && state.target) place(state.target, state.side); });
    };
    window.addEventListener('scroll', state.onScroll, true);
    document.addEventListener('keydown', state.onKey, true);
    window.addEventListener('resize', state.onResize);
    render();
  }

  // Called from App.init: opens the guide once for a brand-new account.
  async function autoStart(user, impersonating) {
    if (impersonating) return;
    try {
      var r = await fetch('/api/auth/onboarding', { credentials: 'same-origin' });
      var d = await r.json();
      if (d && d.ok && d.show) setTimeout(function () { start(user); }, 700);
    } catch (e) {}
  }

  window.HHTour = { start: start, autoStart: autoStart, close: close };
})();
