/* Secret Keys page - extends AdminApp (loaded after admin.js) */
(function () {
  'use strict';
  if (typeof AdminApp === 'undefined' || !AdminApp.ui) return;

  var ui = AdminApp.ui;
  var $ = ui.$, esc = ui.esc, toast = ui.toast;

  function intVal(id) { return parseInt(($(id) || {}).value, 10); }

  function actionBtn(action, label, cls, id, extra) {
    return '<button type="button" class="btn btn-sm' + (cls ? ' ' + cls : '') + '" data-action="' + action + '" data-id="' + esc(id) + '"' + (extra || '') + '>' + esc(label) + '</button>';
  }

  function statusOf(k) {
    if (!k.active) return ['DISABLED', 'used'];
    if (k.expires_at && new Date(k.expires_at).getTime() < Date.now()) return ['EXPIRED', 'suspended'];
    if (k.uses >= k.max_uses) return ['FULL', 'warning'];
    return ['ACTIVE', 'active'];
  }

  function loadKeys() {
    return ui.fill('skList', function () { return ui.api('/api/admin/secret-keys'); }, function (d) {
      if (!d.keys || !d.keys.length) return ui.emptyRow('No secret keys yet');
      return '<div class="table-wrap"><table class="table table-striped table-hover"><thead><tr>' +
        '<th>Key</th><th>Class</th><th class="text-right">Used</th><th>Status</th><th>Expires</th><th class="text-right">Actions</th></tr></thead><tbody>' +
        d.keys.map(function (k) {
          var st = statusOf(k);
          return '<tr><td><span class="mono small">' + esc(k.key_hint) + '…</span>' + (k.label ? '<div class="small muted">' + esc(k.label) + '</div>' : '') + '</td>' +
            '<td class="vmid"><strong class="mono small">' + esc(k.class_code) + '</strong><div class="small muted">' + esc(k.cohort || 'class deleted') + '</div></td>' +
            '<td class="vmid text-right">' + esc(k.uses) + ' / ' + esc(k.max_uses) + '</td>' +
            '<td class="vmid"><span class="badge badge-' + st[1] + '">' + st[0] + '</span></td>' +
            '<td class="vmid small nowrap">' + (k.expires_at ? esc(ui.fmtDateTime(k.expires_at)) : '<span class="muted">Never</span>') + '</td>' +
            '<td class="vmid text-right actions nowrap">' +
              (k.active ? actionBtn('sk-toggle', 'Disable', '', k.id, ' data-active="0"')
                        : actionBtn('sk-toggle', 'Enable', 'btn-success', k.id, ' data-active="1"')) +
              actionBtn('sk-delete', 'Delete', 'btn-danger', k.id) +
            '</td></tr>';
        }).join('') + '</tbody></table></div>';
    });
  }

  AdminApp.pageSecretKeys = async function (main) {
    main.innerHTML = ui.header('Secret Keys', 'One key per class: students enter it at /secret-key to get their own class token') +
      '<div class="row-2">' +
        '<div class="card"><div class="card-head">Create Secret Key</div><div class="card-body" id="skFormWrap"><div class="loading"><span class="spinner"></span>Loading classes...</div></div></div>' +
        '<div class="card"><div class="card-head">How it works</div><div class="card-body">' +
          '<ol style="margin:0 0 0 18px;padding:0;line-height:24px">' +
            '<li>Create a class batch in <a href="#bulk-tokens" data-action="go" data-page="bulk-tokens">Class Tokens</a> (it can be 1 token).</li>' +
            '<li>Create a secret key for that class here.</li>' +
            '<li>Tell students to open <code>/secret-key</code> and enter the key.</li>' +
            '<li>Each student gets their own single-use token, then joins at <code>/redeem</code>.</li>' +
          '</ol>' +
          '<p class="muted small" style="margin:12px 0 0">The key is only shown once. If you lose it, delete it and create a new one.</p>' +
        '</div></div>' +
      '</div>' +
      '<div class="card"><div class="card-head">Secret Keys</div><div class="card-body flush" id="skList"></div></div>';

    var classes = [];
    try { classes = (ui.must(await ui.api('/api/admin/bulk-tokens')).classes) || []; }
    catch (e) { $('skFormWrap').innerHTML = ui.errHtml(e); return loadKeys(); }

    if (!classes.length) {
      $('skFormWrap').innerHTML = '<div class="alert alert-info" style="margin:0">No classes yet. Create one in <a href="#bulk-tokens" data-action="go" data-page="bulk-tokens">Class Tokens</a> first.</div>';
    } else {
      var opts = classes.map(function (c) {
        return '<option value="' + esc(c.code) + '">' + esc(c.cohort) + ' (' + esc(c.code) + ')</option>';
      }).join('');
      $('skFormWrap').innerHTML =
        '<form data-form="secret-key" novalidate>' +
          '<div class="form-group"><label for="skClass">Class</label><select class="input" id="skClass">' + opts + '</select></div>' +
          '<div class="form-group"><label for="skLabel">Label (optional)</label><input class="input" id="skLabel" maxlength="80" placeholder="e.g. Kelas Sabtu" autocomplete="off"></div>' +
          '<div class="form-group"><label for="skCustom">Custom key (optional)</label><input class="input mono" id="skCustom" maxlength="40" placeholder="Leave empty to auto-generate" autocomplete="off" style="text-transform:uppercase">' +
            '<span class="help-block">6-40 letters, numbers or dashes. Not case-sensitive.</span></div>' +
          '<div class="row-3" style="margin-bottom:15px">' +
            '<div><label for="skMax">Max students</label><input class="input" id="skMax" type="number" value="30" min="1" max="500"></div>' +
            '<div><label for="skKeyExp">Key expires (h)</label><input class="input" id="skKeyExp" type="number" value="168" min="0" max="8760"></div>' +
            '<div><label for="skTokExp">Token valid (h)</label><input class="input" id="skTokExp" type="number" value="24" min="1" max="8760"></div>' +
          '</div>' +
          '<span class="help-block" style="margin:-8px 0 15px">Key expires 0 = never.</span>' +
          '<button type="submit" class="btn btn-primary btn-block" id="skGen">Create Secret Key</button>' +
        '</form>';
    }
    return loadKeys();
  };

  AdminApp.forms['secret-key'] = async function () {
    var body = {
      class_code: $('skClass').value,
      label: $('skLabel').value.trim(),
      custom_key: $('skCustom').value.trim(),
      max_uses: intVal('skMax'),
      expires_hours: intVal('skKeyExp'),
      token_hours: intVal('skTokExp')
    };
    if (isNaN(body.max_uses) || body.max_uses < 1 || body.max_uses > 500) { toast('Max students must be between 1 and 500', 'error'); return; }
    if (isNaN(body.expires_hours) || body.expires_hours < 0 || body.expires_hours > 8760) { toast('Key expires must be between 0 and 8760', 'error'); return; }
    if (isNaN(body.token_hours) || body.token_hours < 1 || body.token_hours > 8760) { toast('Token valid must be between 1 and 8760', 'error'); return; }
    if (body.custom_key && !/^[A-Za-z0-9-]{6,40}$/.test(body.custom_key)) { toast('Custom key: 6-40 letters, numbers or dashes', 'error'); return; }

    var b = $('skGen');
    b.disabled = true; b.textContent = 'Creating...';
    try {
      var d = ui.must(await ui.api('/api/admin/secret-keys', { method: 'POST', body: body }));
      var link = location.origin + '/secret-key';
      var copy = 'Secret key: ' + d.key + '\nOpen: ' + link;
      ui.openModal({
        title: 'Secret Key Created', width: 480, sticky: true,
        body: '<p class="muted">Copy it now. It is only shown once.</p>' +
          '<div class="kv-label">Secret Key</div><code class="secret" style="font-size:20px;letter-spacing:2px;text-align:center">' + esc(d.key) + '</code>' +
          '<div class="kv-label">Students open</div><div style="margin-bottom:12px" class="mono">' + esc(link) + '</div>' +
          '<div class="kv-label">Limit</div><div style="margin-bottom:12px">' + esc(d.max_uses) + ' students · ' +
            (d.expires_at ? 'key expires ' + esc(ui.fmtDateTime(d.expires_at)) : 'key never expires') + '</div>',
        footer: '<button type="button" class="btn" id="skCopy">Copy</button>' +
                '<button type="button" class="btn btn-primary" data-action="close-modal">Done</button>'
      });
      $('skCopy').onclick = function () { ui.copyWithToast(copy); };
      $('skLabel').value = ''; $('skCustom').value = '';
      loadKeys();
    } catch (e) {
      toast(e.message, 'error');
    }
    if ($('skGen')) { $('skGen').disabled = false; $('skGen').textContent = 'Create Secret Key'; }
  };

  AdminApp.actions['sk-toggle'] = async function (d) {
    try {
      ui.must(await ui.api('/api/admin/secret-keys', { method: 'PATCH', body: { id: parseInt(d.id, 10), active: d.active === '1' } }));
      toast(d.active === '1' ? 'Key enabled' : 'Key disabled', 'success');
      loadKeys();
    } catch (e) { toast(e.message, 'error'); }
  };

  AdminApp.actions['sk-delete'] = async function (d) {
    if (!confirm('Delete this secret key? Tokens already given out keep working.')) return;
    try {
      ui.must(await ui.api('/api/admin/secret-keys?id=' + encodeURIComponent(d.id), { method: 'DELETE' }));
      toast('Key deleted', 'success');
      loadKeys();
    } catch (e) { toast(e.message, 'error'); }
  };
})();
