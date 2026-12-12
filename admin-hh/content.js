/* Site Templates + Prompt Gallery pages - extends AdminApp (loaded after admin.js) */
(function () {
  'use strict';
  if (typeof AdminApp === 'undefined' || !AdminApp.ui) return;

  var ui = AdminApp.ui;
  var $ = ui.$, esc = ui.esc, toast = ui.toast;

  function kb(n) { n = Number(n || 0); return n >= 1024 ? Math.round(n / 1024) + ' KB' : n + ' B'; }
  function words(s) { return String(s || '').split(/\s+/).filter(Boolean).length; }
  function b(action, label, cls, id, extra) {
    return '<button type="button" class="btn btn-sm' + (cls ? ' ' + cls : '') + '" data-action="' + action + '" data-id="' + esc(id) + '"' + (extra || '') + '>' + label + '</button>';
  }
  function rowActions(kind, x, i, n) {
    return b(kind + '-move', '&uarr;', '', x.id, ' data-dir="-1" title="Move up"' + (i === 0 ? ' disabled' : '')) +
      b(kind + '-move', '&darr;', '', x.id, ' data-dir="1" title="Move down"' + (i === n - 1 ? ' disabled' : '')) +
      b(kind + '-edit', 'Edit', '', x.id) +
      (x.active ? b(kind + '-toggle', 'Hide', '', x.id, ' data-active="0"') : b(kind + '-toggle', 'Show', 'btn-success', x.id, ' data-active="1"')) +
      b(kind + '-delete', 'Delete', 'btn-danger', x.id);
  }
  function badge(active) {
    return '<span class="badge badge-' + (active ? 'active' : 'used') + '">' + (active ? 'SHOWING' : 'HIDDEN') + '</span>';
  }
  async function move(url, list, d, reload) {
    var ids = list.map(function (x) { return x.id; });
    var i = ids.indexOf(parseInt(d.id, 10)), j = i + parseInt(d.dir, 10);
    if (i < 0 || j < 0 || j >= ids.length) return;
    ids.splice(j, 0, ids.splice(i, 1)[0]);
    try { ui.must(await ui.api(url, { method: 'PATCH', body: { order: ids } })); reload(); }
    catch (e) { toast(e.message, 'error'); }
  }
  async function toggle(url, d, reload) {
    try {
      ui.must(await ui.api(url, { method: 'PATCH', body: { id: parseInt(d.id, 10), active: d.active === '1' } }));
      toast(d.active === '1' ? 'Now showing in dashboard' : 'Hidden from dashboard', 'success'); reload();
    } catch (e) { toast(e.message, 'error'); }
  }
  async function remove(url, d, what, reload) {
    if (!confirm('Delete this ' + what + '? This cannot be undone.')) return;
    try { ui.must(await ui.api(url + '?id=' + encodeURIComponent(d.id), { method: 'DELETE' })); toast('Deleted', 'success'); reload(); }
    catch (e) { toast(e.message, 'error'); }
  }

  /* ================================================================ */
  /* Site Templates                                                    */
  /* ================================================================ */
  var TPL = '/api/admin/templates', templates = [];

  function loadTemplates() {
    return ui.fill('tplList', function () { return ui.api(TPL); }, function (d) {
      templates = d.templates || [];
      $('tplCount').textContent = templates.length + ' total';
      if (!templates.length) return ui.emptyRow('No templates yet. Users see an empty Templates page until you add one.');
      return '<div class="table-wrap"><table class="table table-striped"><thead><tr><th>Template</th><th>Category</th><th class="text-right">Size</th><th>Status</th><th class="text-right">Actions</th></tr></thead><tbody>' +
        templates.map(function (x, i) {
          return '<tr><td class="vmid"><strong>' + esc(x.name) + '</strong><div class="small muted">' + esc(x.description || '') + '</div></td>' +
            '<td class="vmid">' + (x.category ? '<span class="badge badge-info">' + esc(x.category) + '</span>' : '<span class="muted">-</span>') + '</td>' +
            '<td class="vmid text-right small">' + esc(kb(x.size)) + '</td>' +
            '<td class="vmid">' + badge(x.active) + '</td>' +
            '<td class="vmid text-right actions nowrap">' + b('tpl-preview', 'Preview', '', x.id) + rowActions('tpl', x, i, templates.length) + '</td></tr>';
        }).join('') + '</tbody></table></div>';
    });
  }

  AdminApp.pageTemplates = function (main) {
    main.innerHTML = ui.header('Site Templates', 'HTML templates users can preview, copy and download',
        '<button type="button" class="btn btn-primary" data-action="tpl-new">+ New Template</button>') +
      '<div class="card"><div class="card-head">Templates <span class="muted" id="tplCount" style="font-weight:normal"></span></div><div class="card-body flush" id="tplList"></div></div>';
    return loadTemplates();
  };

  function templateForm(t) {
    t = t || {};
    ui.openModal({
      title: t.id ? 'Edit Template' : 'New Template', width: 860, sticky: true,
      body: '<form id="tplForm" data-form="tpl-save" data-id="' + esc(t.id || '') + '" novalidate>' +
        '<div class="row-3" style="margin-bottom:15px;grid-template-columns:2fr 1fr">' +
          '<div><label for="tfName">Name</label><input class="input" id="tfName" maxlength="100" value="' + esc(t.name || '') + '" placeholder="e.g. Hero Minimal"></div>' +
          '<div><label for="tfCat">Category</label><input class="input" id="tfCat" maxlength="40" value="' + esc(t.category || '') + '" placeholder="hero, pricing, faq..." list="tfCats"></div>' +
        '</div>' +
        '<datalist id="tfCats">' + ['hero', 'features', 'pricing', 'faq', 'testimonials', 'cta', 'contact', 'footer', 'landing', 'utility'].map(function (c) { return '<option value="' + c + '">'; }).join('') + '</datalist>' +
        '<div class="form-group"><label for="tfDesc">Short description</label><input class="input" id="tfDesc" maxlength="300" value="' + esc(t.description || '') + '" placeholder="One line about this template"></div>' +
        '<div class="form-group"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:5px"><label for="tfHtml" style="margin:0">HTML</label><span><label class="btn btn-sm" style="margin:0;font-weight:normal;display:inline-block">Load .html file<input type="file" id="tfFile" accept=".html,.htm,text/html" hidden></label> <button type="button" class="btn btn-sm" id="tfPrev">Preview</button></span></div>' +
          '<textarea class="input mono" id="tfHtml" rows="16" style="font-size:12px;white-space:pre" spellcheck="false" placeholder="<!DOCTYPE html>...">' + esc(t.html || '') + '</textarea>' +
          '<span class="help-block">Full HTML document, max 500 KB.</span></div>' +
        '</form>',
      footer: '<button type="button" class="btn" data-action="close-modal">Cancel</button>' +
              '<button type="submit" class="btn btn-primary" id="tfSave" form="tplForm">' + (t.id ? 'Save' : 'Add Template') + '</button>'
    });
    $('tfFile').addEventListener('change', function () {
      var f = this.files && this.files[0]; if (!f) return;
      if (f.size > 500000) { toast('File is over 500 KB', 'error'); return; }
      var r = new FileReader();
      r.onload = function () {
        $('tfHtml').value = r.result;
        if (!$('tfName').value.trim()) $('tfName').value = f.name.replace(/\.html?$/i, '').replace(/^\d+[-_]/, '').replace(/[-_]+/g, ' ').replace(/\b\w/g, function (c) { return c.toUpperCase(); });
      };
      r.readAsText(f);
    });
    $('tfPrev').onclick = function () { previewHtml($('tfHtml').value, $('tfName').value || 'Preview'); };
  }

  // Sandboxed preview: template scripts run, but cannot reach the admin page.
  function previewHtml(html, title) {
    var w = window.open('', '_blank');
    if (!w) { toast('Allow pop-ups to preview', 'error'); return; }
    w.document.write('<!DOCTYPE html><title>' + esc(title) + '</title><style>html,body{margin:0;height:100%}iframe{border:0;width:100%;height:100%}</style><iframe sandbox="allow-scripts"></iframe>');
    w.document.close();
    w.document.querySelector('iframe').srcdoc = html;
  }

  AdminApp.actions['tpl-new'] = function () { templateForm(); };
  AdminApp.actions['tpl-edit'] = async function (d) {
    try { templateForm(ui.must(await ui.api(TPL + '?id=' + encodeURIComponent(d.id))).template); }
    catch (e) { toast(e.message, 'error'); }
  };
  AdminApp.actions['tpl-preview'] = async function (d) {
    try { var t = ui.must(await ui.api(TPL + '?id=' + encodeURIComponent(d.id))).template; previewHtml(t.html, t.name); }
    catch (e) { toast(e.message, 'error'); }
  };
  AdminApp.forms['tpl-save'] = async function (form) {
    var id = form.getAttribute('data-id');
    var body = { name: $('tfName').value.trim(), category: $('tfCat').value.trim(), description: $('tfDesc').value.trim(), html: $('tfHtml').value };
    if (!body.name) { toast('Name required', 'error'); return; }
    if (!body.html.trim()) { toast('HTML required', 'error'); return; }
    if (id) body.id = parseInt(id, 10);
    var btn = $('tfSave'); btn.disabled = true;
    try {
      ui.must(await ui.api(TPL, { method: id ? 'PATCH' : 'POST', body: body }));
      ui.closeModal(); toast(id ? 'Template saved' : 'Template added', 'success'); loadTemplates();
    } catch (e) { toast(e.message, 'error'); btn.disabled = false; }
  };
  AdminApp.actions['tpl-move'] = function (d) { return move(TPL, templates, d, loadTemplates); };
  AdminApp.actions['tpl-toggle'] = function (d) { return toggle(TPL, d, loadTemplates); };
  AdminApp.actions['tpl-delete'] = function (d) { return remove(TPL, d, 'template', loadTemplates); };

  /* ================================================================ */
  /* Prompt Gallery                                                    */
  /* ================================================================ */
  var PR = '/api/admin/prompts', prompts = [];

  function loadPrompts() {
    return ui.fill('prList', function () { return ui.api(PR); }, function (d) {
      prompts = d.prompts || [];
      $('prCount').textContent = prompts.length + ' total';
      if (!prompts.length) return ui.emptyRow('No prompts yet. Users see an empty Prompt Gallery until you add one.');
      return '<div class="table-wrap"><table class="table table-striped"><thead><tr><th>Prompt</th><th>Categories</th><th class="text-right">Length</th><th>Status</th><th class="text-right">Actions</th></tr></thead><tbody>' +
        prompts.map(function (x, i) {
          var cats = (x.categories || '').split(',').filter(Boolean);
          return '<tr><td class="vmid">' + (x.tag ? '<span class="badge badge-warning">' + esc(x.tag) + '</span> ' : '') + '<strong>' + esc(x.title) + '</strong><div class="small muted">' + esc(x.description || '') + '</div></td>' +
            '<td class="vmid">' + (cats.length ? cats.map(function (c) { return '<span class="badge badge-info" style="margin:0 3px 3px 0">' + esc(c) + '</span>'; }).join('') : '<span class="muted">-</span>') + '</td>' +
            '<td class="vmid text-right small nowrap">' + words(x.body) + ' words</td>' +
            '<td class="vmid">' + badge(x.active) + '</td>' +
            '<td class="vmid text-right actions nowrap">' + rowActions('pr', x, i, prompts.length) + '</td></tr>';
        }).join('') + '</tbody></table></div>';
    });
  }

  AdminApp.pagePrompts = function (main) {
    main.innerHTML = ui.header('Prompt Gallery', 'AI prompts users copy into ChatGPT, Claude or Copilot',
        '<button type="button" class="btn btn-primary" data-action="pr-new">+ New Prompt</button>') +
      '<div class="card"><div class="card-head">Prompts <span class="muted" id="prCount" style="font-weight:normal"></span></div><div class="card-body flush" id="prList"></div></div>';
    return loadPrompts();
  };

  function promptForm(p) {
    p = p || {};
    ui.openModal({
      title: p.id ? 'Edit Prompt' : 'New Prompt', width: 860, sticky: true,
      body: '<form id="prForm" data-form="pr-save" data-id="' + esc(p.id || '') + '" novalidate>' +
        '<div class="row-3" style="margin-bottom:15px;grid-template-columns:2fr 1fr">' +
          '<div><label for="pfTitle">Title</label><input class="input" id="pfTitle" maxlength="120" value="' + esc(p.title || '') + '" placeholder="e.g. Bold Agency Landing"></div>' +
          '<div><label for="pfTag">Card label</label><input class="input" id="pfTag" maxlength="30" value="' + esc(p.tag || '') + '" placeholder="Landing"></div>' +
        '</div>' +
        '<div class="form-group"><label for="pfCats">Filter categories</label><input class="input" id="pfCats" maxlength="250" value="' + esc(p.categories || '') + '" placeholder="Landing, Dark, Agency">' +
          '<span class="help-block">Comma separated. These become the filter buttons in the gallery.</span></div>' +
        '<div class="form-group"><label for="pfDesc">Short description</label><input class="input" id="pfDesc" maxlength="300" value="' + esc(p.description || '') + '"></div>' +
        '<div class="form-group"><label for="pfBody">Prompt text</label>' +
          '<textarea class="input mono" id="pfBody" rows="16" style="font-size:12px" spellcheck="false">' + esc(p.body || '') + '</textarea>' +
          '<span class="help-block" id="pfWords">' + words(p.body) + ' words</span></div>' +
        '</form>',
      footer: '<button type="button" class="btn" data-action="close-modal">Cancel</button>' +
              '<button type="submit" class="btn btn-primary" id="pfSave" form="prForm">' + (p.id ? 'Save' : 'Add Prompt') + '</button>'
    });
    $('pfBody').addEventListener('input', function () { $('pfWords').textContent = words(this.value) + ' words'; });
  }

  AdminApp.actions['pr-new'] = function () { promptForm(); };
  AdminApp.actions['pr-edit'] = function (d) {
    var p = prompts.filter(function (x) { return String(x.id) === String(d.id); })[0];
    if (p) promptForm(p);
  };
  AdminApp.forms['pr-save'] = async function (form) {
    var id = form.getAttribute('data-id');
    var body = { title: $('pfTitle').value.trim(), tag: $('pfTag').value.trim(), categories: $('pfCats').value, description: $('pfDesc').value.trim(), body: $('pfBody').value };
    if (!body.title) { toast('Title required', 'error'); return; }
    if (!body.body.trim()) { toast('Prompt text required', 'error'); return; }
    if (id) body.id = parseInt(id, 10);
    var btn = $('pfSave'); btn.disabled = true;
    try {
      ui.must(await ui.api(PR, { method: id ? 'PATCH' : 'POST', body: body }));
      ui.closeModal(); toast(id ? 'Prompt saved' : 'Prompt added', 'success'); loadPrompts();
    } catch (e) { toast(e.message, 'error'); btn.disabled = false; }
  };
  AdminApp.actions['pr-move'] = function (d) { return move(PR, prompts, d, loadPrompts); };
  AdminApp.actions['pr-toggle'] = function (d) { return toggle(PR, d, loadPrompts); };
  AdminApp.actions['pr-delete'] = function (d) { return remove(PR, d, 'prompt', loadPrompts); };
})();
