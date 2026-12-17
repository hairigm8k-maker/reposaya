/* =====================================================================
   HairiHosting Admin Console
   - Single IIFE, one global: window.AdminApp
   - No inline onclick handlers: buttons use data-action + one delegated listener
   - All requests go through api(); all list loaders go through fill()
   ===================================================================== */
(function () {
  'use strict';

  /* ------------------------------------------------------------------ */
  /* Helpers                                                             */
  /* ------------------------------------------------------------------ */
  function $(id) { return document.getElementById(id); }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function fmtBytes(b) {
    b = Number(b) || 0;
    if (!b) return '0 B';
    if (b < 1024) return b + ' B';
    if (b < 1048576) return (b / 1024).toFixed(1) + ' KB';
    if (b < 1073741824) return (b / 1048576).toFixed(2) + ' MB';
    return (b / 1073741824).toFixed(2) + ' GB';
  }

  // Accepts SQLite "YYYY-MM-DD HH:MM:SS" (UTC) and ISO strings. Returns Date or null.
  function parseDate(s) {
    if (s == null || s === '') return null;
    var str = String(s).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) str += 'T00:00:00Z';
    str = str.replace(' ', 'T');
    if (!/(Z|[+-]\d{2}:?\d{2})$/i.test(str)) str += 'Z';
    var d = new Date(str);
    return isNaN(d.getTime()) ? null : d;
  }

  function shortDur(ms) {
    var m = Math.floor(ms / 60000);
    if (m < 1) return null;
    if (m < 60) return m + 'm';
    var h = Math.floor(m / 60);
    if (h < 24) return h + 'h';
    return Math.floor(h / 24) + 'd';
  }

  // "5m ago" for the past, "in 2d" for the future.
  function timeAgo(s) {
    var d = parseDate(s);
    if (!d) return s ? String(s) : '-';
    var diff = Date.now() - d.getTime();
    if (diff >= 0) { var p = shortDur(diff); return p ? p + ' ago' : 'just now'; }
    var f = shortDur(-diff);
    return f ? 'in ' + f : 'in <1m';
  }

  function fmtDate(s) {
    var d = parseDate(s);
    if (!d) return '-';
    try { return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); }
    catch (e) { return d.toDateString(); }
  }

  function fmtDateTime(s) {
    var d = parseDate(s);
    return d ? d.toLocaleString() : '-';
  }

  function toast(msg, type) {
    var w = $('toastWrap');
    if (!w) return;
    var e = document.createElement('div');
    e.className = 'toast ' + (type || 'info');
    e.textContent = String(msg == null ? '' : msg);
    w.appendChild(e);
    setTimeout(function () {
      e.style.opacity = '0';
      setTimeout(function () { if (e.parentNode) e.parentNode.removeChild(e); }, 300);
    }, type === 'error' ? 5000 : 3500);
  }

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
    return new Promise(function (resolve, reject) {
      var t = document.createElement('textarea');
      t.value = text;
      t.setAttribute('readonly', '');
      t.style.cssText = 'position:fixed;top:-1000px;left:0;opacity:0';
      document.body.appendChild(t);
      t.select();
      try { document.execCommand('copy') ? resolve() : reject(new Error('copy failed')); }
      catch (e) { reject(e); }
      document.body.removeChild(t);
    });
  }

  function copyWithToast(text) {
    copyText(String(text)).then(
      function () { toast('Copied to clipboard', 'success'); },
      function () { toast('Copy failed. Please select the text and copy it manually.', 'error'); }
    );
  }

  // fetch wrapper: always resolves to parsed JSON or throws an Error with a readable message.
  async function api(url, opts) {
    opts = opts || {};
    var init = { method: opts.method || 'GET', headers: {}, credentials: 'same-origin' };
    if (opts.body !== undefined) {
      init.headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(opts.body);
    }
    var r;
    try { r = await fetch(url, init); }
    catch (e) { throw new Error('Network error: ' + e.message); }
    var d;
    try { d = await r.json(); }
    catch (e) { throw new Error('Unexpected server response (HTTP ' + r.status + ')'); }
    if (r.status === 401) {
      var err = new Error((d && d.error) || 'Session expired');
      err.code = 'AUTH';
      throw err;
    }
    return d;
  }

  function must(d) {
    if (!d || !d.ok) throw new Error((d && d.error) || 'Request failed');
    return d;
  }

  function errHtml(e) {
    if (e && e.code === 'AUTH') {
      return '<div class="alert alert-error"><strong>Session expired.</strong> Please <a href="/">sign in</a> again.</div>';
    }
    return '<div class="alert alert-error">' + esc((e && e.message) || 'Something went wrong') + '</div>';
  }

  // Load data into an element. Safe against: errors, element removed mid-request, out-of-order responses.
  var fillSeq = {};
  async function fill(elId, fetcher, build) {
    var el = $(elId);
    if (!el) return;
    var mine = (fillSeq[elId] = (fillSeq[elId] || 0) + 1);
    el.innerHTML = '<div class="loading"><span class="spinner"></span>Loading...</div>';
    try {
      var d = must(await fetcher());
      if (mine !== fillSeq[elId] || !document.body.contains(el)) return;
      el.innerHTML = build(d);
    } catch (e) {
      if (mine !== fillSeq[elId] || !document.body.contains(el)) return;
      el.innerHTML = errHtml(e);
    }
  }

  function header(title, sub, actions) {
    return '<div class="page-header"><div class="page-header-row"><h1>' + esc(title) +
      (sub ? ' <small>' + esc(sub) + '</small>' : '') + '</h1>' +
      (actions ? '<div style="padding-bottom:4px">' + actions + '</div>' : '') + '</div></div>';
  }

  // Small button that dispatches through the delegated click handler.
  function btn(action, label, cls, data) {
    var a = '';
    if (data) for (var k in data) if (Object.prototype.hasOwnProperty.call(data, k)) a += ' data-' + k + '="' + esc(data[k]) + '"';
    return '<button type="button" class="btn btn-sm' + (cls ? ' ' + cls : '') + '" data-action="' + action + '"' + a + '>' + esc(label) + '</button>';
  }

  function emptyRow(msg) { return '<div class="empty">' + esc(msg) + '</div>'; }

  /* ------------------------------------------------------------------ */
  /* Modals                                                              */
  /* ------------------------------------------------------------------ */
  var modalCtx = {};

  function closeModal() {
    var m = $('modalOverlay');
    if (m && m.parentNode) m.parentNode.removeChild(m);
    modalCtx = {};
  }

  function openModal(o) {
    closeModal();
    var ov = document.createElement('div');
    ov.className = 'modal-backdrop';
    ov.id = 'modalOverlay';
    if (o.sticky) ov.setAttribute('data-sticky', '1');
    ov.innerHTML =
      '<div class="modal" role="dialog" aria-modal="true" style="max-width:' + (o.width || 520) + 'px">' +
        '<div class="modal-header"><button type="button" class="close" data-action="close-modal" aria-label="Close">&times;</button><h3>' + esc(o.title) + '</h3></div>' +
        '<div class="modal-body">' + (o.body || '') + '</div>' +
        '<div class="modal-footer">' + (o.footer || '') + '</div>' +
      '</div>';
    document.body.appendChild(ov);
    if (!o.sticky) {
      ov.addEventListener('mousedown', function (e) { if (e.target === ov) closeModal(); });
    }
    setTimeout(function () {
      var f = ov.querySelector('input:not([type=radio]):not([type=hidden]),select,textarea') || ov.querySelector('.btn-primary');
      if (f) f.focus();
    }, 30);
    return ov;
  }

  function showCredentials(o) {
    modalCtx = { copy: o.copy, onDone: o.onDone };
    var rows = o.rows.map(function (r) {
      return '<div class="kv-label">' + esc(r[0]) + '</div>' +
        (r[2] ? '<code class="secret">' + esc(r[1]) + '</code>'
              : '<div style="margin-bottom:12px;word-break:break-all">' + esc(r[1]) + '</div>');
    }).join('');
    var ov = openModal({
      title: o.title, sticky: true, width: 480,
      body: (o.note ? '<p class="muted">' + esc(o.note) + '</p>' : '') + rows +
            (o.warn ? '<div class="alert alert-info" style="margin:0">' + esc(o.warn) + '</div>' : ''),
      footer: '<button type="button" class="btn" data-action="copy-modal">Copy</button>' +
              '<button type="button" class="btn btn-primary" data-action="modal-done">Done</button>'
    });
    modalCtx = { copy: o.copy, onDone: o.onDone };
    return ov;
  }

  /* ------------------------------------------------------------------ */
  /* Plans                                                               */
  /* ------------------------------------------------------------------ */
  var PLANS = [
    { id: 'monthly', label: 'Monthly', price: 'RM9.80 / month' },
    { id: 'pro', label: 'Pro', price: 'RM49 / 5 months' },
    { id: 'bisnes', label: 'Bisnes', price: 'RM117 / 1 year' }
  ];
  var PLAN_INFO = {
    monthly: { label: 'MONTHLY', cls: 'badge-draft', desc: 'Monthly (1 month)' },
    pro: { label: 'PRO', cls: 'badge-info', desc: 'Pro (5 months)' },
    bisnes: { label: 'BISNES', cls: 'badge-warning', desc: 'Business (1 year)' }
  };
  function planInfo(p) { return PLAN_INFO[p] || PLAN_INFO.pro; }

  function planChooser(selected) {
    return PLANS.map(function (p) {
      var on = p.id === selected;
      return '<label class="radio-opt' + (on ? ' selected' : '') + '"><input type="radio" name="plan" value="' + p.id + '"' + (on ? ' checked' : '') + '>' +
        '<span><strong>' + p.label + '</strong><span class="opt-sub">' + p.price + '</span></span></label>';
    }).join('');
  }

  /* ------------------------------------------------------------------ */
  /* App                                                                 */
  /* ------------------------------------------------------------------ */
  var PAGES = {
    'overview': 'pageOverview',
    'mailsender': 'pageMailsender',
    'users': 'pageUsers',
    'sites': 'pageSites',
    'tokens': 'pageTokens',
    'bulk-tokens': 'pageBulkTokens',
    'secret-keys': 'pageSecretKeys',
    'banners': 'pageBanners',
    'gaspol': 'pageGaspol',
    'templates': 'pageTemplates',
    'prompts': 'pagePrompts',
    'notify': 'pageNotify',
    'logs': 'pageLogs',
    'aichat': 'pageAichat',
    'settings': 'pageSettings',
    'admins': 'pageAdmins',
    'admin-sessions': 'pageAdminSessions',
    'security-log': 'pageSecurityLog'
  };

  function hashPage() {
    var h = (location.hash || '').replace(/^#/, '');
    return Object.prototype.hasOwnProperty.call(PAGES, h) ? h : 'overview';
  }

  function closeDropdowns() {
    var open = document.querySelectorAll('.dropdown.open');
    for (var i = 0; i < open.length; i++) open[i].classList.remove('open');
  }

  var App = {
    user: null,
    page: 'overview',
    forms: {},
    actions: {},
    _renderToken: 0,
    _chat: [],

    init: async function () {
      var main = $('main');
      try {
        var d = await api('/api/auth/session');
        if (!d.ok || !d.authenticated) {
          main.innerHTML = '<div class="alert alert-error"><strong>Not logged in.</strong> <a href="/">Sign in</a> to continue.</div>';
          return;
        }
        if (d.user.role !== 'admin' && d.user.role !== 'superadmin') {
          main.innerHTML = '<div class="alert alert-error"><strong>Access denied.</strong> This account is not an administrator.</div>';
          return;
        }
        this.user = d.user;
        $('navUser').textContent = d.user.name || d.user.email || 'Admin';
        $('sidebar').hidden = false;
        $('navToggle').hidden = false;
        this.go(hashPage());
      } catch (e) {
        main.innerHTML = errHtml(e);
      }
    },

    highlight: function (id) {
      var items = document.querySelectorAll('.nav li');
      for (var i = 0; i < items.length; i++) items[i].classList.remove('active');
      var links = document.querySelectorAll('.nav a[data-page]');
      for (var j = 0; j < links.length; j++) {
        if (links[j].getAttribute('data-page') !== id) continue;
        var li = links[j].parentNode;
        li.classList.add('active');
        var dd = links[j].closest('.dropdown');
        if (dd) dd.classList.add('active');
      }
      var link = document.querySelector('.nav a[data-page="' + id + '"]');
      var cp = $('crumbPage'), cg = $('crumbGroup');
      if (cp) cp.textContent = link ? link.textContent.trim() : '';
      if (cg) { var grp = link && link.closest('[data-group]'); cg.textContent = grp ? grp.getAttribute('data-group') : ''; }
    },

    go: function (id) {
      if (!this.user) return;
      if (!Object.prototype.hasOwnProperty.call(PAGES, id)) id = 'overview';
      this.page = id;
      this.highlight(id);
      closeDropdowns();
      var nc = $('sidebar');
      if (nc) nc.classList.remove('in');
      if (location.hash !== '#' + id) location.hash = '#' + id;
      return this.render(id);
    },

    setPage: function (id) { return this.go(id); },

    render: async function (page) {
      var main = $('main');
      var token = ++this._renderToken;
      main.innerHTML = '<div class="loading"><span class="spinner"></span>Loading...</div>';
      window.scrollTo(0, 0);
      try {
        var fnName = PAGES[page];
        var fn = fnName && this[fnName];
        if (typeof fn !== 'function') throw new Error('This page is not available (its script did not load). Try refreshing.');
        await fn.call(this, main, token);
      } catch (e) {
        if (token === this._renderToken) main.innerHTML = errHtml(e);
      }
    }
  };
  window.AdminApp = App;

  /* ------------------------------------------------------------------ */
  /* Delegated events                                                    */
  /* ------------------------------------------------------------------ */
  document.addEventListener('click', function (e) {
    var el = e.target.closest ? e.target.closest('[data-action]') : null;
    if (!e.target.closest || !e.target.closest('.dropdown')) closeDropdowns();
    if (!el) return;
    var fn = App.actions[el.getAttribute('data-action')];
    if (!fn) return;
    e.preventDefault();
    fn.call(App, el.dataset, el);
  });

  document.addEventListener('submit', function (e) {
    var name = e.target.getAttribute && e.target.getAttribute('data-form');
    if (!name || !App.forms[name]) return;
    e.preventDefault();
    App.forms[name].call(App, e.target);
  });

  document.addEventListener('change', function (e) {
    var t = e.target;
    if (!t || t.type !== 'radio') return;
    var scope = t.closest('form') || document;
    var radios = scope.querySelectorAll('input[type=radio]');
    for (var i = 0; i < radios.length; i++) {
      if (radios[i].name !== t.name) continue;
      var lab = radios[i].closest('.radio-opt');
      if (lab) lab.classList.toggle('selected', radios[i].checked);
    }
  });

  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    closeDropdowns();
    var m = $('modalOverlay');
    if (m && m.getAttribute('data-sticky') !== '1') closeModal();
  });

  window.addEventListener('hashchange', function () {
    if (!App.user) return;
    var h = hashPage();
    if (h !== App.page) App.go(h);
  });

  App.actions['go'] = function (d) { App.go(d.page); };
  App.actions['toggle-dropdown'] = function (d, el) {
    var li = el.closest('.dropdown');
    var was = li.classList.contains('open');
    closeDropdowns();
    if (!was) li.classList.add('open');
  };
  App.actions['toggle-nav'] = function () { $('sidebar').classList.toggle('in'); };
  App.actions['logout'] = function () {
    if (!confirm('Log out?')) return;
    fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' })
      .catch(function () {})
      .then(function () { window.location.href = '/'; });
  };
  App.actions['close-modal'] = function () { closeModal(); };
  App.actions['copy-modal'] = function () { if (modalCtx.copy != null) copyWithToast(modalCtx.copy); };
  App.actions['modal-done'] = function () {
    var cb = modalCtx.onDone;
    closeModal();
    if (typeof cb === 'function') cb();
  };

  /* ------------------------------------------------------------------ */
  /* Overview                                                            */
  /* ------------------------------------------------------------------ */
  function tile(page, title, value, meta, color) {
    return '<a class="tile tile-' + color + '" href="#' + page + '" data-action="go" data-page="' + page + '">' +
      '<div class="tile-title">' + esc(title) + '</div>' +
      '<div class="tile-value">' + esc(value) + '</div>' +
      '<div class="tile-meta">' + esc(meta) + '</div></a>';
  }

  App.pageOverview = function (main) {
    main.innerHTML = header('Dashboard', 'Welcome back, ' + ((this.user && this.user.name) || 'Admin')) +
      '<div id="ovBody"></div>';
    return fill('ovBody', function () { return api('/api/admin/stats'); }, function (d) {
      var s = d.stats || {};
      var ru = d.recent_users || [];
      var rs = d.recent_sites || [];
      return '<div class="row-4">' +
          tile('users', 'Users', s.users || 0, (s.active_users || 0) + ' active', 'blue') +
          tile('sites', 'Sites', s.sites || 0, (s.live_sites || 0) + ' live', 'green') +
          tile('tokens', 'Tokens', s.active_tokens || 0, 'active now', 'orange') +
          tile('logs', 'Visitors', s.visitors || 0, 'all time', 'teal') +
        '</div>' +
        '<div class="hero"><h2>System Status</h2><p>' + esc(fmtBytes(s.storage_bytes)) + ' storage used across ' + esc(s.files || 0) + ' files &middot; Cloudflare edge network</p></div>' +
        '<div class="row-2">' +
          '<div class="card"><div class="card-head">Recent Users</div><div class="card-body flush">' +
            (ru.length ? '<table class="table table-striped"><tbody>' + ru.map(function (u) {
              return '<tr><td><strong>' + esc(u.name || '-') + '</strong><div class="small muted mono">' + esc(u.email) + '</div></td>' +
                '<td class="text-right small muted nowrap vmid">' + esc(timeAgo(u.created_at)) + '</td></tr>';
            }).join('') + '</tbody></table>' : emptyRow('No users yet')) +
          '</div></div>' +
          '<div class="card"><div class="card-head">Recent Sites</div><div class="card-body flush">' +
            (rs.length ? '<table class="table table-striped"><tbody>' + rs.map(function (x) {
              return '<tr><td><strong>' + esc(x.name) + '</strong><div class="small muted mono">' + esc(x.subdomain) + '</div></td>' +
                '<td class="text-right vmid"><span class="badge badge-' + (x.status === 'live' ? 'live' : 'draft') + '">' + esc(x.status) + '</span></td></tr>';
            }).join('') + '</tbody></table>' : emptyRow('No sites yet')) +
          '</div></div>' +
        '</div>';
    });
  };

  /* ------------------------------------------------------------------ */
  /* Users                                                               */
  /* ------------------------------------------------------------------ */
  function bindSearch(inputId, loader) {
    var s = $(inputId), t = null;
    if (!s) return;
    s.addEventListener('input', function () {
      clearTimeout(t);
      t = setTimeout(function () { loader(s.value); }, 300);
    });
  }

  function currentSearch(id) { var s = $(id); return s ? s.value : ''; }

  App.pageUsers = function (main) {
    main.innerHTML = header('Users', 'Manage all HairiHosting accounts',
        '<button type="button" class="btn btn-primary" data-action="new-user">+ New User</button>') +
      '<div class="card"><div class="card-body search-bar"><input class="input" id="userSearch" placeholder="Search by name, email or username..." autocomplete="off"></div></div>' +
      '<div class="card"><div class="card-body flush" id="userList"></div></div>';
    bindSearch('userSearch', function (q) { App.loadUsers(q); });
    return App.loadUsers('');
  };

  App.loadUsers = function (q) {
    return fill('userList', function () { return api('/api/admin/users?q=' + encodeURIComponent(q || '')); }, function (d) {
      if (!d.users || !d.users.length) return emptyRow('No users found');
      return '<div class="table-wrap"><table class="table table-striped table-hover"><thead><tr>' +
        '<th>User</th><th>Plan</th><th>Expires</th><th>Status</th><th>Sites</th><th class="text-right">Actions</th></tr></thead><tbody>' +
        d.users.map(function (u) {
          var p = planInfo(u.plan);
          var exp = parseDate(u.plan_expires_at);
          var expired = !!(exp && exp.getTime() < Date.now());
          var active = u.status === 'active';
          return '<tr><td><strong>' + esc(u.name || '-') + '</strong><div class="small muted mono">' + esc(u.email) + '</div>' +
              (u.username ? '<div class="small muted">@' + esc(u.username) + '</div>' : '') + '</td>' +
            '<td class="vmid"><span class="badge ' + p.cls + '">' + p.label + '</span></td>' +
            '<td class="nowrap vmid' + (expired ? ' text-error' : '') + '">' + esc(fmtDate(u.plan_expires_at)) + (expired ? ' <span class="small">(expired)</span>' : '') + '</td>' +
            '<td class="vmid"><span class="badge badge-' + (active ? 'active' : 'suspended') + '">' + esc(u.status) + '</span></td>' +
            '<td class="vmid">' + esc(u.site_count || 0) + '</td>' +
            '<td class="text-right nowrap vmid actions">' +
              (active ? btn('login-as', 'Login as', 'btn-primary', { id: u.id, email: u.email }) : '') +
              btn('extend-user', 'Extend', '', { id: u.id, name: u.name || u.email }) +
              btn('change-plan', 'Plan', '', { id: u.id, plan: u.plan || 'pro', name: u.name || u.email }) +
              btn('toggle-user', active ? 'Suspend' : 'Activate', '', { id: u.id, status: u.status, email: u.email }) +
              btn('reset-student', 'Reset', 'btn-warning', { id: u.id, email: u.email }) +
              btn('delete-user', 'Delete', 'btn-danger', { id: u.id, email: u.email }) +
            '</td></tr>';
        }).join('') + '</tbody></table></div>';
    });
  };

  function refreshUsers() { if ($('userList')) App.loadUsers(currentSearch('userSearch')); }

  App.extendUser = async function (id, name) {
    if (!confirm('Extend plan for ' + name + '?\n\nThe same duration as the current plan will be added.')) return;
    try {
      must(await api('/api/admin/users?id=' + encodeURIComponent(id), { method: 'PATCH', body: { extend: true } }));
      toast('Plan extended', 'success');
      refreshUsers();
    } catch (e) { toast(e.message, 'error'); }
  };

  App.changePlan = function (id, current, name) {
    openModal({
      title: 'Change Plan', width: 440,
      body: '<form id="changePlanForm" data-form="change-plan" data-id="' + esc(id) + '" data-name="' + esc(name) + '">' +
        '<p>Choose a new plan for <strong>' + esc(name) + '</strong>.</p>' + planChooser(PLAN_INFO[current] ? current : 'pro') +
        '<p class="help-block">The expiry date is reset to the full duration of the selected plan.</p></form>',
      footer: '<button type="button" class="btn" data-action="close-modal">Cancel</button>' +
              '<button type="submit" class="btn btn-primary" id="cpSave" form="changePlanForm">Save Plan</button>'
    });
  };

  App.forms['change-plan'] = async function (f) {
    var picked = f.querySelector('input[name=plan]:checked');
    if (!picked) { toast('Select a plan', 'error'); return; }
    var b = $('cpSave');
    if (b) { b.disabled = true; b.textContent = 'Saving...'; }
    try {
      must(await api('/api/admin/users?id=' + encodeURIComponent(f.getAttribute('data-id')), { method: 'PATCH', body: { plan: picked.value } }));
      closeModal();
      toast('Plan updated', 'success');
      refreshUsers();
    } catch (e) {
      toast(e.message, 'error');
      if (b) { b.disabled = false; b.textContent = 'Save Plan'; }
    }
  };

  App.showNewUserModal = function () {
    openModal({
      title: 'New User', width: 500,
      body: '<form id="newUserForm" data-form="new-user" novalidate>' +
        '<div class="form-group"><label for="nName">Name</label><input class="input" id="nName" placeholder="Full name" autocomplete="off"></div>' +
        '<div class="form-group"><label for="nEmail">Email</label><input class="input" id="nEmail" type="email" placeholder="user@example.com" autocomplete="off"></div>' +
        '<div class="form-group" style="margin-bottom:0"><label>Plan</label>' + planChooser('pro') + '</div></form>',
      footer: '<button type="button" class="btn" data-action="close-modal">Cancel</button>' +
              '<button type="submit" class="btn btn-primary" id="nCreate" form="newUserForm">Create User</button>'
    });
  };

  App.forms['new-user'] = function () { return App.createUser(); };

  App.createUser = async function () {
    var name = ($('nName') || {}).value || '';
    var email = ($('nEmail') || {}).value || '';
    name = name.trim(); email = email.trim();
    var planEl = document.querySelector('#newUserForm input[name=plan]:checked');
    var plan = planEl ? planEl.value : 'pro';
    if (!name || !email) { toast('Name and email required', 'error'); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { toast('Enter a valid email address', 'error'); return; }
    var b = $('nCreate');
    b.disabled = true; b.textContent = 'Creating...';
    try {
      var d = must(await api('/api/admin/users', { method: 'POST', body: { name: name, email: email, plan: plan } }));
      closeModal();
      App.showTempPassword(d.user.email, d.user.temp_password, d.user.plan);
    } catch (e) {
      toast(e.message, 'error');
      b.disabled = false; b.textContent = 'Create User';
    }
  };

  App.showTempPassword = function (email, pass, plan) {
    var planLabel = planInfo(plan).desc;
    showCredentials({
      title: 'User Created',
      note: 'Share these credentials with the user. They can change the password after logging in.',
      rows: [['Email', email], ['Plan', planLabel], ['Temp Password', pass, true]],
      copy: 'Email: ' + email + '\nPlan: ' + planLabel + '\nPassword: ' + pass,
      onDone: refreshUsers
    });
  };

  App.toggleUser = async function (id, status, email) {
    var newStatus = status === 'active' ? 'suspended' : 'active';
    if (!confirm((status === 'active' ? 'Suspend' : 'Activate') + ' user ' + email + '?')) return;
    try {
      must(await api('/api/admin/users?id=' + encodeURIComponent(id), { method: 'PATCH', body: { status: newStatus } }));
      toast('User ' + newStatus, 'success');
      refreshUsers();
    } catch (e) { toast(e.message, 'error'); }
  };

  App.deleteUser = async function (id, email) {
    if (!confirm('DELETE user ' + email + '?\n\nPermanently removes ALL their data. Cannot be undone.')) return;
    if (!confirm('Final confirm?')) return;
    try {
      must(await api('/api/admin/users?id=' + encodeURIComponent(id), { method: 'DELETE' }));
      toast('User deleted', 'success');
      refreshUsers();
    } catch (e) { toast(e.message, 'error'); }
  };

  App.resetStudent = async function (id, email) {
    if (!confirm('Reset the account for ' + email + '? The student will be signed out and get a new password.')) return;
    try {
      var d = must(await api('/api/admin/reset-student', { method: 'POST', body: { user_id: parseInt(id, 10) } }));
      showCredentials({
        title: 'Reset Complete',
        note: 'A new password has been generated for ' + email + '.',
        rows: [['New Password', d.new_password, true]],
        warn: 'Give this password to the student. It will not be shown again.',
        copy: d.new_password,
        onDone: refreshUsers
      });
      refreshUsers();
    } catch (e) { toast('Failed: ' + e.message, 'error'); }
  };

  App.loginAs = async function (id, email) {
    if (!confirm('Log in as ' + email + '?\n\nYou will see their dashboard exactly as they do, for up to 2 hours. ' +
      'Password, API keys, sessions and account deletion are locked. Use "Return to admin" on their dashboard to come back.')) return;
    try {
      var d = must(await api('/api/admin/impersonate', { method: 'POST', body: { user_id: parseInt(id, 10) } }));
      window.location.href = d.redirect || '/dashboard/';
    } catch (e) { toast(e.message, 'error'); }
  };

  App.actions['login-as'] = function (d) { App.loginAs(d.id, d.email); };
  App.actions['new-user'] = function () { App.showNewUserModal(); };
  App.actions['extend-user'] = function (d) { App.extendUser(d.id, d.name); };
  App.actions['change-plan'] = function (d) { App.changePlan(d.id, d.plan, d.name); };
  App.actions['toggle-user'] = function (d) { App.toggleUser(d.id, d.status, d.email); };
  App.actions['reset-student'] = function (d) { App.resetStudent(d.id, d.email); };
  App.actions['delete-user'] = function (d) { App.deleteUser(d.id, d.email); };

  /* ------------------------------------------------------------------ */
  /* Login tokens                                                        */
  /* ------------------------------------------------------------------ */
  App.pageTokens = function (main) {
    main.innerHTML = header('Login Tokens', 'Single-use tokens for user access',
        '<button type="button" class="btn btn-primary" data-action="new-token">+ Generate</button>') +
      '<div class="card"><div class="card-body flush" id="tokenList"></div></div>';
    return App.loadTokens();
  };

  App.loadTokens = function () {
    return fill('tokenList', function () { return api('/api/admin/tokens'); }, function (d) {
      if (!d.tokens || !d.tokens.length) return emptyRow('No tokens yet');
      var now = Date.now();
      return '<div class="table-wrap"><table class="table table-striped table-hover"><thead><tr>' +
        '<th>User</th><th>Label</th><th>Prefix</th><th>Status</th><th>Expires</th><th class="text-right">Actions</th></tr></thead><tbody>' +
        d.tokens.map(function (t) {
          var exp = parseDate(t.expires_at);
          var status = t.used_at ? 'USED' : (exp && exp.getTime() < now ? 'EXPIRED' : 'ACTIVE');
          var cls = status === 'ACTIVE' ? 'active' : (status === 'USED' ? 'used' : 'suspended');
          return '<tr><td><strong>' + esc(t.name || '-') + '</strong><div class="small muted mono">' + esc(t.email) + '</div></td>' +
            '<td class="vmid">' + esc(t.label || '-') + '</td>' +
            '<td class="vmid mono small">' + esc(t.token_prefix) + '...</td>' +
            '<td class="vmid"><span class="badge badge-' + cls + '">' + status + '</span></td>' +
            '<td class="vmid small nowrap" title="' + esc(fmtDateTime(t.expires_at)) + '">' + esc(timeAgo(t.expires_at)) + '</td>' +
            '<td class="text-right vmid">' + btn('revoke-token', 'Revoke', 'btn-danger', { id: t.id }) + '</td></tr>';
        }).join('') + '</tbody></table></div>';
    });
  };

  App.showNewTokenModal = async function () {
    var d;
    try { d = must(await api('/api/admin/users')); }
    catch (e) { toast(e.message, 'error'); return; }
    if (!d.users || !d.users.length) { toast('No users available to generate a token for', 'error'); return; }
    var opts = d.users.map(function (u) {
      return '<option value="' + esc(u.id) + '">' + esc(u.name || u.email) + ' - ' + esc(u.email) + '</option>';
    }).join('');
    openModal({
      title: 'Generate Login Token', width: 480,
      body: '<form id="tokenForm" data-form="new-token" novalidate>' +
        '<div class="form-group"><label for="tkUser">User</label><select class="input" id="tkUser">' + opts + '</select></div>' +
        '<div class="form-group"><label for="tkLabel">Label (optional)</label><input class="input" id="tkLabel" placeholder="e.g. First login" maxlength="80"></div>' +
        '<div class="form-group" style="margin-bottom:0"><label for="tkExp">Expires in</label><select class="input" id="tkExp"><option value="1">1 day</option><option value="7" selected>7 days</option><option value="30">30 days</option></select></div></form>',
      footer: '<button type="button" class="btn" data-action="close-modal">Cancel</button>' +
              '<button type="submit" class="btn btn-primary" id="tkGen" form="tokenForm">Generate</button>'
    });
  };

  App.forms['new-token'] = function () { return App.createToken(); };

  App.createToken = async function () {
    var uid = parseInt($('tkUser').value, 10);
    var label = $('tkLabel').value.trim();
    var exp = parseInt($('tkExp').value, 10);
    if (!uid) { toast('Select a user', 'error'); return; }
    var b = $('tkGen');
    b.disabled = true; b.textContent = 'Generating...';
    try {
      var d = must(await api('/api/admin/tokens', { method: 'POST', body: { user_id: uid, label: label, expires_days: exp } }));
      closeModal();
      App.showTokenResult(d.token, d.expires_at);
    } catch (e) {
      toast(e.message, 'error');
      b.disabled = false; b.textContent = 'Generate';
    }
  };

  App.showTokenResult = function (token, expiresAt) {
    showCredentials({
      title: 'Token Generated',
      note: 'Copy it now. It is only shown once. The user pastes this on the login page.',
      rows: [['Token', token, true], ['Expires', fmtDateTime(expiresAt)]],
      copy: token,
      onDone: function () { if ($('tokenList')) App.loadTokens(); }
    });
    if ($('tokenList')) App.loadTokens();
  };

  App.revokeToken = async function (id) {
    if (!confirm('Revoke this token?')) return;
    try {
      must(await api('/api/admin/tokens?id=' + encodeURIComponent(id), { method: 'DELETE' }));
      toast('Token revoked', 'success');
      if ($('tokenList')) App.loadTokens();
    } catch (e) { toast(e.message, 'error'); }
  };

  App.actions['new-token'] = function () { App.showNewTokenModal(); };
  App.actions['revoke-token'] = function (d) { App.revokeToken(d.id); };

  /* ------------------------------------------------------------------ */
  /* Sites                                                               */
  /* ------------------------------------------------------------------ */
  App.pageSites = function (main) {
    main.innerHTML = header('Sites', 'All websites across all users') +
      '<div class="card"><div class="card-body search-bar"><input class="input" id="siteSearch" placeholder="Search name, subdomain or owner..." autocomplete="off"></div></div>' +
      '<div class="card"><div class="card-body flush" id="siteList"></div></div>';
    bindSearch('siteSearch', function (q) { App.loadSites(q); });
    return App.loadSites('');
  };

  App.loadSites = function (q) {
    return fill('siteList', function () { return api('/api/admin/sites?q=' + encodeURIComponent(q || '')); }, function (d) {
      if (!d.sites || !d.sites.length) return emptyRow('No sites found');
      return '<div class="table-wrap"><table class="table table-striped table-hover"><thead><tr>' +
        '<th>Site</th><th>Owner</th><th>Status</th><th>Updated</th><th class="text-right">Actions</th></tr></thead><tbody>' +
        d.sites.map(function (x) {
          return '<tr><td><strong>' + esc(x.name) + '</strong><div class="small muted mono">' + esc(x.subdomain) + '.hairiamri.buzz</div></td>' +
            '<td><div>' + esc(x.owner_name || '-') + '</div><div class="small muted mono">' + esc(x.owner_email) + '</div></td>' +
            '<td class="vmid"><span class="badge badge-' + (x.status === 'live' ? 'live' : 'draft') + '">' + esc(x.status) + '</span></td>' +
            '<td class="vmid small nowrap">' + esc(timeAgo(x.updated_at)) + '</td>' +
            '<td class="text-right vmid">' + btn('delete-site', 'Delete', 'btn-danger', { id: x.id, sub: x.subdomain }) + '</td></tr>';
        }).join('') + '</tbody></table></div>';
    });
  };

  App.deleteSite = async function (id, sub) {
    if (!confirm('DELETE site ' + sub + '?\n\nRemoves site and all its files. Cannot be undone.')) return;
    try {
      must(await api('/api/admin/sites?id=' + encodeURIComponent(id), { method: 'DELETE' }));
      toast('Site deleted', 'success');
      if ($('siteList')) App.loadSites(currentSearch('siteSearch'));
    } catch (e) { toast(e.message, 'error'); }
  };

  App.actions['delete-site'] = function (d) { App.deleteSite(d.id, d.sub); };

  /* ------------------------------------------------------------------ */
  /* Broadcast (in-app notification)                                     */
  /* ------------------------------------------------------------------ */
  async function fillUserOptions(selectId, prefix) {
    try {
      var d = await api('/api/admin/users');
      var sel = $(selectId);
      if (!d || !d.ok || !sel) return;
      (d.users || []).forEach(function (u) {
        var o = document.createElement('option');
        o.value = 'user:' + u.id;
        o.textContent = prefix + (u.name || u.email);
        sel.appendChild(o);
      });
    } catch (e) { /* the form still works for "All Users" */ }
  }

  App.pageNotify = function (main) {
    main.innerHTML = header('Broadcast', 'Send a notification to all users or a specific user') +
      '<div class="card" style="max-width:700px"><div class="card-body"><form data-form="notify" novalidate>' +
        '<div class="form-group"><label for="nTarget">Target</label><select class="input" id="nTarget"><option value="all">All Users</option></select></div>' +
        '<div class="form-group"><label for="nTitle">Title</label><input class="input" id="nTitle" placeholder="Notification title" maxlength="120"></div>' +
        '<div class="form-group"><label for="nBody">Body (HTML allowed)</label><textarea class="input mono" id="nBody" style="min-height:160px;font-size:12.5px;line-height:1.6" placeholder="&lt;p&gt;Message...&lt;/p&gt;"></textarea></div>' +
        '<button type="submit" class="btn btn-primary" id="btnSend">Send Notification</button>' +
      '</form></div></div>';
    fillUserOptions('nTarget', 'User - ');
  };

  App.forms['notify'] = function () { return App.sendNotify(); };

  App.sendNotify = async function () {
    var target = $('nTarget').value;
    var title = $('nTitle').value.trim();
    var body = $('nBody').value.trim();
    if (!title || !body) { toast('Title and body required', 'error'); return; }
    if (target === 'all' && !confirm('Send this notification to ALL users?')) return;
    var payload = { title: title, body: body, target: 'all' };
    if (target.indexOf('user:') === 0) { payload.target = 'user'; payload.user_id = parseInt(target.slice(5), 10); }
    var b = $('btnSend');
    b.disabled = true; b.textContent = 'Sending...';
    try {
      var d = must(await api('/api/admin/notify', { method: 'POST', body: payload }));
      toast('Sent to ' + d.sent + ' user(s)', 'success');
      if ($('nTitle')) { $('nTitle').value = ''; $('nBody').value = ''; }
    } catch (e) { toast(e.message, 'error'); }
    if ($('btnSend')) { $('btnSend').disabled = false; $('btnSend').textContent = 'Send Notification'; }
  };

  /* ------------------------------------------------------------------ */
  /* Audit log                                                           */
  /* ------------------------------------------------------------------ */
  App.pageLogs = function (main) {
    main.innerHTML = header('Audit Log', 'Recent admin actions') +
      '<div class="card"><div class="card-body flush" id="logList"></div></div>';
    return fill('logList', function () { return api('/api/admin/logs'); }, function (d) {
      if (!d.logs || !d.logs.length) return emptyRow('No logs yet');
      return '<div class="table-wrap"><table class="table table-striped table-hover"><thead><tr>' +
        '<th>Time</th><th>Admin</th><th>Action</th><th>Target</th><th>Details</th></tr></thead><tbody>' +
        d.logs.map(function (l) {
          return '<tr><td class="small nowrap" title="' + esc(fmtDateTime(l.created_at)) + '">' + esc(timeAgo(l.created_at)) + '</td>' +
            '<td>' + esc(l.admin_name || l.admin_email || '-') + '</td>' +
            '<td><span class="badge badge-info">' + esc(l.action) + '</span></td>' +
            '<td class="small mono">' + esc(l.target_type || '-') + (l.target_id ? ' #' + esc(l.target_id) : '') + '</td>' +
            '<td class="small">' + esc(l.details || '-') + '</td></tr>';
        }).join('') + '</tbody></table></div>';
    });
  };

  /* ------------------------------------------------------------------ */
  /* Settings                                                            */
  /* ------------------------------------------------------------------ */
  function onOffOptions(val, first) {
    var order = first === 'on' ? ['on', 'off'] : ['off', 'on'];
    return order.map(function (v) {
      return '<option value="' + v + '"' + (val === v ? ' selected' : '') + '>' + v.toUpperCase() + '</option>';
    }).join('');
  }

  App.pageSettings = function (main) {
    main.innerHTML = header('Settings', 'Global configuration for HairiHosting') + '<div id="setBody"></div>';
    return fill('setBody', function () { return api('/api/admin/settings'); }, function (d) {
      var s = d.settings || {};
      var mMain = s.maintenance_mode === 'on', mSites = s.maintenance_sites === 'on';
      var live = [];
      if (mMain) live.push('the main website');
      if (mSites) live.push('all published sites');
      return '<div class="card" style="max-width:660px"><div class="card-body"><form data-form="settings" novalidate>' +
        '<h3 style="margin:0 0 6px;font-size:16px">Maintenance</h3>' +
        (live.length
          ? '<div class="alert alert-error" style="margin:0 0 15px"><strong>Maintenance is ON</strong> for ' + live.join(' and ') + '. Visitors see the maintenance page.</div>'
          : '<div class="help-block" style="margin:0 0 15px">Everything is live. Turn a switch ON to show visitors a maintenance page (HTTP 503).</div>') +
        '<div class="setting-row"><div><label for="sMaint" style="margin:0">Main Website</label><div class="help-block" style="margin:0">Homepage, user dashboard, sign-up and every user API (CLI deploys included). Admins still get in: sign in at <a href="/?staff=1" target="_blank" rel="noopener">/?staff=1</a>.</div></div>' +
          '<select class="input" id="sMaint">' + onOffOptions(s.maintenance_mode, 'off') + '</select></div>' +
        '<div class="setting-row"><div><label for="sMaintSites" style="margin:0">Published Sites</label><div class="help-block" style="margin:0">Every user site on a subdomain or custom domain shows a maintenance page. Served by the sitehost-router worker.</div></div>' +
          '<select class="input" id="sMaintSites">' + onOffOptions(s.maintenance_sites, 'off') + '</select></div>' +
        '<div class="form-group" style="padding-bottom:15px;margin-bottom:22px;border-bottom:1px solid #eee"><label for="sMaintMsg">Maintenance Message <span class="small" style="font-weight:400">(optional, plain text, max 300)</span></label>' +
          '<textarea class="input" id="sMaintMsg" maxlength="300" placeholder="e.g. Upgrading our servers. Back by 3:00 AM (MYT)." style="min-height:70px">' + esc(s.maintenance_message || '') + '</textarea></div>' +
        '<h3 style="margin:0 0 12px;font-size:16px">General</h3>' +
        '<div class="setting-row"><div><label for="sSignup" style="margin:0">Signups Enabled</label><div class="help-block" style="margin:0">ON: hidden sign-up page <a href="/h/h/register" target="_blank" rel="noopener">/h/h/register</a> is live (email + verification code). OFF: that page returns 404.</div></div>' +
          '<select class="input" id="sSignup">' + onOffOptions(s.signup_enabled, 'off') + '</select></div>' +
        '<div class="setting-row"><div><label for="sGrace" style="margin:0">Expired Plan Grace (days)</label><div class="help-block" style="margin:0">After a paid or student plan expires, it keeps working this many days. Then the user cannot create, edit or publish, and their live sites show a &ldquo;paused&rdquo; page. Nothing is deleted; Extend unlocks at once. 0 = lock immediately.</div></div>' +
          '<input class="input" id="sGrace" type="number" min="0" max="365" value="' + esc(s.expiry_grace_days == null ? '7' : s.expiry_grace_days) + '"></div>' +
        '<div class="setting-row"><div><label for="sMaxSites" style="margin:0">Max Sites per User</label><div class="help-block" style="margin:0">New sites are refused once a user has this many. Admins are not limited. 0 = no limit.</div></div>' +
          '<input class="input" id="sMaxSites" type="number" min="0" value="' + esc(s.max_sites_per_user) + '"></div>' +
        '<div class="form-group"><label for="sAnnounce">Announcement Banner</label>' +
          '<textarea class="input" id="sAnnounce" placeholder="Shown at the top of every user\'s dashboard. Allowed: &lt;b&gt; &lt;i&gt; &lt;u&gt; &lt;a href&gt; &lt;br&gt;. Leave empty to hide." style="min-height:100px">' + esc(s.announcement || '') + '</textarea></div>' +
        '<button type="submit" class="btn btn-primary" id="sSave">Save Settings</button>' +
      '</form></div></div>';
    });
  };

  App.forms['settings'] = async function () {
    var maxSites = parseInt($('sMaxSites').value, 10);
    if (isNaN(maxSites) || maxSites < 0) { toast('Max sites must be a number (0 or more)', 'error'); return; }
    var grace = parseInt($('sGrace').value, 10);
    if (isNaN(grace) || grace < 0 || grace > 365) { toast('Grace period must be 0 to 365 days', 'error'); return; }
    var payload = {
      maintenance_mode: $('sMaint').value,
      maintenance_sites: $('sMaintSites').value,
      maintenance_message: $('sMaintMsg').value,
      signup_enabled: $('sSignup').value,
      max_sites_per_user: String(maxSites),
      expiry_grace_days: String(grace),
      announcement: $('sAnnounce').value
    };
    var b = $('sSave');
    b.disabled = true; b.textContent = 'Saving...';
    try {
      must(await api('/api/admin/settings', { method: 'PATCH', body: payload }));
      toast('Settings saved', 'success');
      App.pageSettings($('main'));
    } catch (e) { toast(e.message, 'error'); }
    if ($('sSave')) { $('sSave').disabled = false; $('sSave').textContent = 'Save Settings'; }
  };

  /* ------------------------------------------------------------------ */
  /* Admin users                                                         */
  /* ------------------------------------------------------------------ */
  App.pageAdmins = function (main) {
    main.innerHTML = header('Admin Users', 'Manage who has admin access',
        '<button type="button" class="btn btn-primary" data-action="new-admin">+ New Admin</button>') +
      '<div class="card"><div class="card-body flush" id="adminList"></div></div>';
    return App.loadAdmins();
  };

  App.loadAdmins = function () {
    return fill('adminList', function () { return api('/api/admin/admins'); }, function (d) {
      if (!d.admins || !d.admins.length) return emptyRow('No admins yet');
      return '<div class="table-wrap"><table class="table table-striped table-hover"><thead><tr>' +
        '<th>Admin</th><th>Role</th><th>Status</th><th>Joined</th><th class="text-right">Actions</th></tr></thead><tbody>' +
        d.admins.map(function (a) {
          var isMe = App.user && a.id === App.user.id;
          return '<tr><td><strong>' + esc(a.name || '-') + '</strong>' + (isMe ? ' <span class="small text-success">(you)</span>' : '') +
              '<div class="small muted mono">' + esc(a.email) + '</div></td>' +
            '<td class="vmid"><span class="badge badge-info">' + esc(a.role) + '</span></td>' +
            '<td class="vmid"><span class="badge badge-' + (a.status === 'active' ? 'active' : 'suspended') + '">' + esc(a.status) + '</span></td>' +
            '<td class="vmid small nowrap">' + esc(timeAgo(a.created_at)) + '</td>' +
            '<td class="text-right vmid">' + (isMe ? '<span class="muted">&mdash;</span>' : btn('demote-admin', 'Demote', 'btn-danger', { id: a.id, email: a.email })) + '</td></tr>';
        }).join('') + '</tbody></table></div>';
    });
  };

  App.showNewAdminModal = function () {
    openModal({
      title: 'New Admin', width: 480,
      body: '<form id="adminForm" data-form="new-admin" novalidate>' +
        '<div class="form-group"><label for="aName">Name</label><input class="input" id="aName" placeholder="Full name" autocomplete="off"></div>' +
        '<div class="form-group" style="margin-bottom:0"><label for="aEmail">Email</label><input class="input" id="aEmail" type="email" placeholder="admin@example.com" autocomplete="off">' +
        '<span class="help-block">If the email already belongs to a user, that user is promoted to admin.</span></div></form>',
      footer: '<button type="button" class="btn" data-action="close-modal">Cancel</button>' +
              '<button type="submit" class="btn btn-primary" id="aCreate" form="adminForm">Create Admin</button>'
    });
  };

  App.forms['new-admin'] = async function () {
    var name = $('aName').value.trim();
    var email = $('aEmail').value.trim();
    if (!name || !email) { toast('Name and email required', 'error'); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { toast('Enter a valid email address', 'error'); return; }
    var b = $('aCreate');
    b.disabled = true; b.textContent = 'Creating...';
    try {
      var d = must(await api('/api/admin/admins', { method: 'POST', body: { name: name, email: email } }));
      closeModal();
      if (d.promoted) {
        toast('User promoted to admin', 'success');
        if ($('adminList')) App.loadAdmins();
      } else {
        showCredentials({
          title: 'Admin Created',
          note: 'Share these credentials with the new admin.',
          rows: [['Email', d.admin.email], ['Temp Password', d.admin.temp_password, true]],
          copy: 'Email: ' + d.admin.email + '\nPassword: ' + d.admin.temp_password,
          onDone: function () { if ($('adminList')) App.loadAdmins(); }
        });
        if ($('adminList')) App.loadAdmins();
      }
    } catch (e) {
      toast(e.message, 'error');
      b.disabled = false; b.textContent = 'Create Admin';
    }
  };

  App.demoteAdmin = async function (id, email) {
    if (!confirm('Demote ' + email + ' to regular user?\n\nTheir sessions will be revoked.')) return;
    try {
      must(await api('/api/admin/admins?id=' + encodeURIComponent(id), { method: 'DELETE' }));
      toast('Admin demoted', 'success');
      if ($('adminList')) App.loadAdmins();
    } catch (e) { toast(e.message, 'error'); }
  };

  App.actions['new-admin'] = function () { App.showNewAdminModal(); };
  App.actions['demote-admin'] = function (d) { App.demoteAdmin(d.id, d.email); };

  /* ------------------------------------------------------------------ */
  /* Admin sessions                                                      */
  /* ------------------------------------------------------------------ */
  function deviceType(ua) {
    if (!ua) return 'Unknown';
    var u = ua.toLowerCase();
    if (/ipad|tablet/.test(u)) return 'Tablet';
    if (/mobile|iphone|android/.test(u)) return 'Mobile';
    return 'Desktop';
  }
  function browserName(ua) {
    if (!ua) return 'Unknown';
    if (/edg\//i.test(ua)) return 'Edge';
    if (/chrome\//i.test(ua)) return 'Chrome';
    if (/firefox\//i.test(ua)) return 'Firefox';
    if (/safari\//i.test(ua)) return 'Safari';
    return 'Browser';
  }

  App.pageAdminSessions = function (main) {
    main.innerHTML = header('Active Admin Sessions', 'Devices currently signed in as admin') +
      '<div class="card"><div class="card-body flush" id="sessionsList"></div></div>';
    return fill('sessionsList', function () { return api('/api/admin/admin-sessions'); }, function (d) {
      if (!d.sessions || !d.sessions.length) return emptyRow('No active sessions');
      return '<div class="table-wrap"><table class="table table-striped table-hover"><thead><tr>' +
        '<th>Admin</th><th>Device</th><th>IP</th><th>Last Active</th><th class="text-right">Actions</th></tr></thead><tbody>' +
        d.sessions.map(function (s) {
          return '<tr><td><strong>' + esc(s.name || '-') + '</strong><div class="small muted mono">' + esc(s.email) + '</div></td>' +
            '<td class="vmid">' + esc(browserName(s.user_agent)) + ' on ' + esc(deviceType(s.user_agent)) + '</td>' +
            '<td class="vmid small mono">' + esc(s.ip || '-') + '</td>' +
            '<td class="vmid small nowrap">' + esc(timeAgo(s.last_active)) + '</td>' +
            '<td class="text-right vmid">' + btn('revoke-session', 'Revoke', 'btn-danger', { prefix: s.token_prefix }) + '</td></tr>';
        }).join('') + '</tbody></table></div>';
    });
  };

  App.revokeAdminSession = async function (prefix) {
    if (!confirm('Revoke this admin session?\n\nIf this is your own current session you will be signed out.')) return;
    try {
      must(await api('/api/admin/admin-sessions?prefix=' + encodeURIComponent(prefix), { method: 'DELETE' }));
      toast('Session revoked', 'success');
      if (App.page === 'admin-sessions') App.render('admin-sessions');
    } catch (e) { toast(e.message, 'error'); }
  };

  App.actions['revoke-session'] = function (d) { App.revokeAdminSession(d.prefix); };

  /* ------------------------------------------------------------------ */
  /* Security log                                                        */
  /* ------------------------------------------------------------------ */
  App.pageSecurityLog = function (main) {
    main.innerHTML = header('Security Log', 'All login attempts - success and failed') +
      '<div class="card"><div class="card-body search-bar"><div class="btn-group" id="secFilters">' +
        '<button type="button" class="btn btn-sm active" data-action="sec-filter" data-filter="all">All</button>' +
        '<button type="button" class="btn btn-sm" data-action="sec-filter" data-filter="success">Success</button>' +
        '<button type="button" class="btn btn-sm" data-action="sec-filter" data-filter="failed">Failed</button>' +
      '</div></div></div>' +
      '<div class="card"><div class="card-body flush" id="secLogList"></div></div>';
    return App.loadSecurityLog('all');
  };

  App.loadSecurityLog = function (filter) {
    var btns = document.querySelectorAll('#secFilters .btn');
    for (var i = 0; i < btns.length; i++) btns[i].classList.toggle('active', btns[i].getAttribute('data-filter') === filter);
    return fill('secLogList', function () { return api('/api/admin/security?filter=' + encodeURIComponent(filter)); }, function (d) {
      if (!d.logs || !d.logs.length) return emptyRow('No entries');
      return '<div class="table-wrap"><table class="table table-striped table-hover"><thead><tr>' +
        '<th>Time</th><th>Email</th><th>Status</th><th>Reason</th><th>IP</th></tr></thead><tbody>' +
        d.logs.map(function (l) {
          var ok = l.status === 'success';
          return '<tr><td class="small nowrap" title="' + esc(fmtDateTime(l.created_at)) + '">' + esc(timeAgo(l.created_at)) + '</td>' +
            '<td class="mono small">' + esc(l.email || '-') + '</td>' +
            '<td><span class="badge badge-' + (ok ? 'active' : 'suspended') + '">' + esc(l.status) + '</span></td>' +
            '<td class="small">' + esc(l.reason || '-') + '</td>' +
            '<td class="mono small">' + esc(l.ip || '-') + '</td></tr>';
        }).join('') + '</tbody></table></div>';
    });
  };

  App.actions['sec-filter'] = function (d) { App.loadSecurityLog(d.filter); };

  /* ------------------------------------------------------------------ */
  /* Send email                                                          */
  /* ------------------------------------------------------------------ */
  App.mailTemplates = {
    'welcome': {
      subject: 'Welcome to HairiHosting',
      body: '<p style="margin:0 0 12px;font-family:Jost,Helvetica,Arial,sans-serif;font-size:15px;color:#000000;line-height:1.6">Welcome to <strong style="color:#234386">HairiHosting</strong> &mdash; we&rsquo;re glad you&rsquo;re here.</p><p style="margin:0 0 12px;font-family:Jost,Helvetica,Arial,sans-serif;font-size:14px;color:#5b5b5b;line-height:1.6">Your first site takes less than 2 minutes. Pick a template, edit in the browser, and go live.</p><p style="margin:0;font-family:Jost,Helvetica,Arial,sans-serif;font-size:14px;color:#5b5b5b;line-height:1.6">Reply to this email if you need help.</p>'
    },
    'feature': {
      subject: 'New Feature: Custom Domain',
      body: '<p style="margin:0 0 12px;font-family:Jost,Helvetica,Arial,sans-serif;font-size:15px;color:#000000;line-height:1.6">We&rsquo;ve just launched <strong style="color:#234386">Custom Domain</strong> support.</p><p style="margin:0 0 12px;font-family:Jost,Helvetica,Arial,sans-serif;font-size:14px;color:#5b5b5b;line-height:1.6">Connect your own domain to any site &mdash; no coding needed.</p><p style="margin:0;font-family:Jost,Helvetica,Arial,sans-serif;font-size:14px;color:#5b5b5b;line-height:1.6">Head to <strong style="color:#000000">Sites &rarr; Custom Domain</strong> to get started.</p>'
    },
    'maintenance': {
      subject: 'Scheduled Maintenance',
      body: '<p style="margin:0 0 12px;font-family:Jost,Helvetica,Arial,sans-serif;font-size:15px;color:#000000;line-height:1.6">Scheduled maintenance on <strong style="color:#ed7328">25 Oct, 2:00&ndash;4:00 AM</strong>.</p><p style="margin:0 0 12px;font-family:Jost,Helvetica,Arial,sans-serif;font-size:14px;color:#5b5b5b;line-height:1.6">All sites will be temporarily offline during this window. No data will be lost.</p><p style="margin:0;font-family:Jost,Helvetica,Arial,sans-serif;font-size:14px;color:#5b5b5b;line-height:1.6">We&rsquo;ll post an update once the work is complete.</p>'
    },
    'security': {
      subject: 'Security Notice',
      body: '<p style="margin:0 0 12px;font-family:Jost,Helvetica,Arial,sans-serif;font-size:15px;color:#000000;line-height:1.6"><strong style="color:#b42318">Security notice:</strong> please review your account.</p><p style="margin:0 0 12px;font-family:Jost,Helvetica,Arial,sans-serif;font-size:14px;color:#5b5b5b;line-height:1.6">We detected unusual activity. If this wasn&rsquo;t you, change your password immediately from <strong style="color:#000000">Settings &rarr; Security</strong>.</p><p style="margin:0;font-family:Jost,Helvetica,Arial,sans-serif;font-size:14px;color:#5b5b5b;line-height:1.6">Contact feedback@hairiamri.buzz if you need help.</p>'
    },
    'expiry': {
      subject: 'Your plan expires soon',
      body: '<p style="margin:0 0 12px;font-family:Jost,Helvetica,Arial,sans-serif;font-size:15px;color:#000000;line-height:1.6">Your <strong style="color:#ed7328">plan expires in 3 days</strong>.</p><p style="margin:0 0 12px;font-family:Jost,Helvetica,Arial,sans-serif;font-size:14px;color:#5b5b5b;line-height:1.6">To keep your sites online and avoid interruption, please renew your plan from the dashboard.</p><p style="margin:0;font-family:Jost,Helvetica,Arial,sans-serif;font-size:14px;color:#5b5b5b;line-height:1.6">Head to <strong style="color:#000000">Settings &rarr; Billing</strong> to renew.</p>'
    },
    'payment': {
      subject: 'Payment Received',
      body: '<p style="margin:0 0 12px;font-family:Jost,Helvetica,Arial,sans-serif;font-size:15px;color:#000000;line-height:1.6"><strong style="color:#2e7d4f">Payment received.</strong> Thank you!</p><p style="margin:0 0 12px;font-family:Jost,Helvetica,Arial,sans-serif;font-size:14px;color:#5b5b5b;line-height:1.6">Your plan has been renewed and is valid until <strong style="color:#000000">25 Nov 2026</strong>.</p><p style="margin:0;font-family:Jost,Helvetica,Arial,sans-serif;font-size:14px;color:#5b5b5b;line-height:1.6">A receipt has been sent to your email.</p>'
    },
    'promo': {
      subject: 'Special offer for you',
      body: '<p style="margin:0 0 12px;font-family:Jost,Helvetica,Arial,sans-serif;font-size:15px;color:#000000;line-height:1.6">Get <strong style="color:#234386">30% off</strong> when you upgrade to Pro.</p><p style="margin:0 0 12px;font-family:Jost,Helvetica,Arial,sans-serif;font-size:14px;color:#5b5b5b;line-height:1.6">Limited time only. Unlock unlimited sites, custom domains, and priority support.</p><p style="margin:0;font-family:Jost,Helvetica,Arial,sans-serif;font-size:14px;color:#5b5b5b;line-height:1.6">Use code <strong style="font-family:monospace;color:#234386">PRO30</strong> at checkout.</p>'
    },
    'storage': {
      subject: 'Storage almost full',
      body: '<p style="margin:0 0 12px;font-family:Jost,Helvetica,Arial,sans-serif;font-size:15px;color:#000000;line-height:1.6">Your storage is <strong style="color:#ed7328">90% full</strong>.</p><p style="margin:0 0 12px;font-family:Jost,Helvetica,Arial,sans-serif;font-size:14px;color:#5b5b5b;line-height:1.6">Once you reach the limit, you won&rsquo;t be able to upload new files until you free up space or upgrade your plan.</p><p style="margin:0;font-family:Jost,Helvetica,Arial,sans-serif;font-size:14px;color:#5b5b5b;line-height:1.6">Manage your files from the dashboard.</p>'
    },
    'reengagement': {
      subject: 'We miss you',
      body: '<p style="margin:0 0 12px;font-family:Jost,Helvetica,Arial,sans-serif;font-size:15px;color:#000000;line-height:1.6">It&rsquo;s been a while since your last visit.</p><p style="margin:0 0 12px;font-family:Jost,Helvetica,Arial,sans-serif;font-size:14px;color:#5b5b5b;line-height:1.6">We&rsquo;ve added new templates, faster deploys, and better analytics since you were last here.</p><p style="margin:0;font-family:Jost,Helvetica,Arial,sans-serif;font-size:14px;color:#5b5b5b;line-height:1.6">Come back and see what&rsquo;s new in your dashboard.</p>'
    },
    'milestone': {
      subject: 'Congrats on 1000 visits!',
      body: '<p style="margin:0 0 12px;font-family:Jost,Helvetica,Arial,sans-serif;font-size:15px;color:#000000;line-height:1.6"><strong style="color:#2e7d4f">Milestone unlocked!</strong> Your site just hit <strong style="color:#234386">1,000 visits</strong>.</p><p style="margin:0 0 12px;font-family:Jost,Helvetica,Arial,sans-serif;font-size:14px;color:#5b5b5b;line-height:1.6">Great work &mdash; keep building and sharing. Check your analytics for insights.</p><p style="margin:0;font-family:Jost,Helvetica,Arial,sans-serif;font-size:14px;color:#5b5b5b;line-height:1.6">View your stats in the dashboard.</p>'
    }
  };

  App.pageMailsender = function (main) {
    main.innerHTML = header('Send Email', 'Send a custom email to all users or a specific user') +
      '<div class="card" style="max-width:700px"><div class="card-body"><form data-form="send-email" novalidate>' +
        '<div class="form-group"><label for="eTemplate">Quick Template</label><select class="input" id="eTemplate">' +
          '<option value="">-- Select a template --</option>' +
          '<option value="welcome">Welcome</option>' +
          '<option value="feature">Feature Launch</option>' +
          '<option value="maintenance">Maintenance</option>' +
          '<option value="security">Security Alert</option>' +
          '<option value="expiry">Plan Expiry</option>' +
          '<option value="payment">Payment Success</option>' +
          '<option value="promo">Promo / Discount</option>' +
          '<option value="storage">Storage Warning</option>' +
          '<option value="reengagement">Re-engagement</option>' +
          '<option value="milestone">Milestone</option>' +
        '</select></div>' +
        '<div class="form-group"><label for="eTarget">Target</label><select class="input" id="eTarget">' +
          '<option value="all">All Users</option><option value="custom">Custom Email...</option></select>' +
          '<input type="email" class="input" id="eCustomEmail" placeholder="Enter email address" style="display:none;margin-top:10px" autocomplete="off"></div>' +
        '<div class="form-group"><label for="eSubject">Subject</label><input type="text" class="input" id="eSubject" placeholder="Email subject" maxlength="200"></div>' +
        '<div class="form-group"><label for="eBody">Body (HTML allowed)</label><textarea class="input mono" id="eBody" style="min-height:220px;font-size:12.5px;line-height:1.6" placeholder="&lt;p&gt;Your message...&lt;/p&gt;"></textarea></div>' +
        '<button type="submit" class="btn btn-primary" id="btnSendEmail">Send Email</button>' +
      '</form></div></div>';

    $('eTemplate').addEventListener('change', function () {
      var t = App.mailTemplates[this.value];
      if (!t) return;
      $('eSubject').value = t.subject;
      $('eBody').value = t.body;
    });
    $('eTarget').addEventListener('change', function () {
      var c = $('eCustomEmail');
      if (c) c.style.display = this.value === 'custom' ? 'block' : 'none';
    });
    fillUserOptions('eTarget', 'User - ');
  };

  App.forms['send-email'] = function () { return App.sendEmailBroadcast(); };

  App.sendEmailBroadcast = async function () {
    var target = $('eTarget').value;
    var subject = $('eSubject').value.trim();
    var body = $('eBody').value.trim();
    if (!subject || !body) { toast('Subject and body required', 'error'); return; }
    var payload = { subject: subject, body: body, target: target };
    if (target === 'custom') {
      var ce = $('eCustomEmail').value.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ce)) { toast('Enter a valid email address', 'error'); return; }
      payload.custom_email = ce;
    } else if (target.indexOf('user:') === 0) {
      payload.target = 'user';
      payload.user_id = parseInt(target.slice(5), 10);
    } else if (target === 'all' && !confirm('Send this email to ALL active users?')) {
      return;
    }
    var b = $('btnSendEmail');
    b.disabled = true; b.textContent = 'Sending...';
    try {
      var d = must(await api('/api/admin/send-email', { method: 'POST', body: payload }));
      toast('Sent to ' + d.sent + ' user(s)' + (d.failed ? ' (' + d.failed + ' failed)' : ''), d.failed ? 'info' : 'success');
      if ($('eSubject')) { $('eSubject').value = ''; $('eBody').value = ''; }
    } catch (e) { toast(e.message, 'error'); }
    if ($('btnSendEmail')) { $('btnSendEmail').disabled = false; $('btnSendEmail').textContent = 'Send Email'; }
  };

  /* ------------------------------------------------------------------ */
  /* AI assistant                                                        */
  /* ------------------------------------------------------------------ */
  function fmtReply(t) {
    return esc(t)
      .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
      .replace(/`([^`\n]+)`/g, '<code>$1</code>');
  }

  function addChatMsg(role, text, id) {
    var log = $('chatLog');
    if (!log) return null;
    var e = document.createElement('div');
    e.className = 'msg ' + (role === 'me' ? 'msg-me' : role === 'err' ? 'msg-err' : role === 'wait' ? 'msg-wait' : 'msg-ai');
    if (id) e.id = id;
    if (role === 'ai') e.innerHTML = fmtReply(text); else e.textContent = text;
    log.appendChild(e);
    log.scrollTop = log.scrollHeight;
    return e;
  }

  App.pageAichat = function (main) {
    main.innerHTML = header('AI Assistant', 'Chat with AI to manage your platform via MCP') +
      '<div class="card chat"><div class="chat-log" id="chatLog"></div>' +
      '<div class="chat-form"><textarea id="chatInput" class="input" placeholder="Type a command here..." aria-label="Message"></textarea>' +
      '<button type="button" class="btn btn-primary" id="btnSendChat" data-action="chat-send">Send</button></div></div>';
    App._chat.forEach(function (m) { addChatMsg(m.r, m.t); });
    $('chatInput').addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); App.sendAIChat(); }
    });
  };

  App.sendAIChat = async function () {
    var input = $('chatInput'), b = $('btnSendChat');
    if (!input || input.disabled) return;
    var msg = input.value.trim();
    if (!msg) return;
    App._chat.push({ r: 'me', t: msg });
    addChatMsg('me', msg);
    input.value = '';
    input.disabled = true; b.disabled = true; b.textContent = '...';
    var waitId = 'chatWait' + Date.now();
    addChatMsg('wait', 'Thinking...', waitId);

    var role, text;
    try {
      var d = await api('/api/admin/ai-chat', { method: 'POST', body: { message: msg } });
      if (d.ok) { role = 'ai'; text = String(d.reply == null ? '' : d.reply); }
      else { role = 'err'; text = 'Error: ' + (d.error || 'Request failed'); }
    } catch (e) {
      role = 'err';
      text = e.code === 'AUTH' ? 'Session expired. Please sign in again.' : 'Error: ' + e.message;
    }
    App._chat.push({ r: role, t: text });
    var w = $(waitId);
    if (w && w.parentNode) w.parentNode.removeChild(w);
    addChatMsg(role, text);

    var i2 = $('chatInput'), b2 = $('btnSendChat');
    if (i2) { i2.disabled = false; i2.focus(); }
    if (b2) { b2.disabled = false; b2.textContent = 'Send'; }
  };

  App.actions['chat-send'] = function () { App.sendAIChat(); };

  /* ------------------------------------------------------------------ */
  /* Shared toolkit for extension scripts (e.g. bulk-tokens.js)          */
  /* ------------------------------------------------------------------ */
  App.ui = {
    $: $, esc: esc, toast: toast, api: api, must: must, fill: fill, header: header,
    copyText: copyText, copyWithToast: copyWithToast, errHtml: errHtml,
    timeAgo: timeAgo, fmtDate: fmtDate, fmtDateTime: fmtDateTime, emptyRow: emptyRow,
    openModal: openModal, closeModal: closeModal
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { App.init(); });
  } else {
    App.init();
  }
})();
