/* Login Banners page - extends AdminApp (loaded after admin.js) */
(function () {
  'use strict';
  if (typeof AdminApp === 'undefined' || !AdminApp.ui) return;

  var ui = AdminApp.ui;
  var $ = ui.$, esc = ui.esc, toast = ui.toast;
  var current = [];

  function kb(n) { return n >= 1048576 ? (n / 1048576).toFixed(2) + ' MB' : Math.round(n / 1024) + ' KB'; }

  function b(action, label, cls, id, extra) {
    return '<button type="button" class="btn btn-sm' + (cls ? ' ' + cls : '') + '" data-action="' + action + '" data-id="' + esc(id) + '"' + (extra || '') + '>' + label + '</button>';
  }

  function loadBanners() {
    return ui.fill('bnList', function () { return ui.api('/api/admin/banners'); }, function (d) {
      current = d.banners || [];
      var active = current.filter(function (x) { return x.active; }).length;
      $('bnCount').textContent = current.length + ' banner' + (current.length === 1 ? '' : 's') + ' · ' + active + ' showing';
      if (!current.length) return ui.emptyRow('No banners yet. The login page shows the default banner until you upload one.');
      return '<div class="table-wrap"><table class="table table-striped"><thead><tr>' +
        '<th style="width:200px">Image</th><th>Details</th><th>Status</th><th class="text-right">Actions</th></tr></thead><tbody>' +
        current.map(function (x, i) {
          return '<tr>' +
            '<td class="vmid"><img src="' + esc(x.src) + '" alt="" style="width:180px;height:68px;object-fit:cover;border-radius:4px;border:1px solid #ddd;display:block;background:#f5f5f5"></td>' +
            '<td class="vmid"><strong>' + esc(x.title || 'Untitled') + '</strong>' +
              '<div class="small muted mono" style="word-break:break-all">' + (x.link_url ? esc(x.link_url) : 'No link') + '</div>' +
              '<div class="small muted">' + esc(kb(x.size)) + ' · ' + esc(x.mime.replace('image/', '').toUpperCase()) + '</div></td>' +
            '<td class="vmid"><span class="badge badge-' + (x.active ? 'active' : 'used') + '">' + (x.active ? 'SHOWING' : 'HIDDEN') + '</span></td>' +
            '<td class="vmid text-right actions nowrap">' +
              b('bn-move', '&uarr;', '', x.id, ' data-dir="-1" title="Move up"' + (i === 0 ? ' disabled' : '')) +
              b('bn-move', '&darr;', '', x.id, ' data-dir="1" title="Move down"' + (i === current.length - 1 ? ' disabled' : '')) +
              b('bn-edit', 'Edit', '', x.id) +
              (x.active ? b('bn-toggle', 'Hide', '', x.id, ' data-active="0"') : b('bn-toggle', 'Show', 'btn-success', x.id, ' data-active="1"')) +
              b('bn-delete', 'Delete', 'btn-danger', x.id) +
            '</td></tr>';
        }).join('') + '</tbody></table></div>';
    });
  }

  AdminApp.pageBanners = function (main) {
    main.innerHTML = ui.header('Login Banners', 'Carousel on the sign-in page. Slides change every 5 seconds.') +
      '<div class="row-2">' +
        '<div class="card"><div class="card-head">Upload Banner</div><div class="card-body">' +
          '<form data-form="banner-upload" novalidate>' +
            '<div class="form-group"><label for="bnFile">Image</label><input class="input" id="bnFile" type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple style="height:auto;padding:6px">' +
              '<span class="help-block">JPG, PNG, WebP or GIF, max 1.5 MB each. Best size 2048 &times; 768 (wide). You can pick several at once.</span></div>' +
            '<div id="bnPreview" style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px"></div>' +
            '<div class="form-group"><label for="bnTitle">Title / alt text (optional)</label><input class="input" id="bnTitle" maxlength="120" placeholder="e.g. Promo Disember" autocomplete="off"></div>' +
            '<div class="form-group"><label for="bnLink">Link when clicked (optional)</label><input class="input" id="bnLink" maxlength="500" placeholder="https://wa.me/60... or /redeem" autocomplete="off"></div>' +
            '<button type="submit" class="btn btn-primary btn-block" id="bnUpload">Upload</button>' +
          '</form>' +
        '</div></div>' +
        '<div class="card"><div class="card-head">Tips</div><div class="card-body">' +
          '<ul style="margin:0 0 0 18px;padding:0;line-height:24px">' +
            '<li>No limit on how many banners you add.</li>' +
            '<li>Use &uarr; &darr; to change the order. <strong>Hide</strong> keeps a banner without showing it.</li>' +
            '<li>Keep text big and centred: on phones the banner is small.</li>' +
            '<li>With no banners showing, the login page falls back to the default <code>assets/login-banner.jpg</code>.</li>' +
          '</ul>' +
        '</div></div>' +
      '</div>' +
      '<div class="card"><div class="card-head">Banners <span class="muted" id="bnCount" style="font-weight:normal"></span></div><div class="card-body flush" id="bnList"></div></div>';

    $('bnFile').addEventListener('change', function () {
      var box = $('bnPreview'); box.innerHTML = '';
      Array.prototype.forEach.call(this.files, function (f) {
        var img = document.createElement('img');
        img.style.cssText = 'width:120px;height:45px;object-fit:cover;border-radius:4px;border:1px solid #ddd';
        img.src = URL.createObjectURL(f);
        box.appendChild(img);
      });
    });
    return loadBanners();
  };

  AdminApp.forms['banner-upload'] = async function () {
    var files = $('bnFile').files;
    if (!files || !files.length) { toast('Choose an image', 'error'); return; }
    var big = Array.prototype.filter.call(files, function (f) { return f.size > 1.5 * 1024 * 1024; });
    if (big.length) { toast(big[0].name + ' is over 1.5 MB', 'error'); return; }

    var title = $('bnTitle').value.trim(), link = $('bnLink').value.trim();
    var btn = $('bnUpload'); btn.disabled = true;
    var ok = 0;
    for (var i = 0; i < files.length; i++) {
      btn.textContent = 'Uploading ' + (i + 1) + ' / ' + files.length + '...';
      var fd = new FormData();
      fd.append('file', files[i]);
      fd.append('title', title);
      fd.append('link_url', link);
      try {
        var r = await fetch('/api/admin/banners', { method: 'POST', body: fd, credentials: 'same-origin' });
        var d = await r.json();
        if (!d.ok) throw new Error(d.error || 'Upload failed');
        ok++;
      } catch (e) { toast(files[i].name + ': ' + e.message, 'error'); }
    }
    if (ok) toast(ok + ' banner' + (ok === 1 ? '' : 's') + ' uploaded', 'success');
    if ($('bnUpload')) {
      btn.disabled = false; btn.textContent = 'Upload';
      $('bnFile').value = ''; $('bnPreview').innerHTML = ''; $('bnTitle').value = ''; $('bnLink').value = '';
      loadBanners();
    }
  };

  AdminApp.actions['bn-move'] = async function (d) {
    var ids = current.map(function (x) { return x.id; });
    var i = ids.indexOf(parseInt(d.id, 10)), j = i + parseInt(d.dir, 10);
    if (i < 0 || j < 0 || j >= ids.length) return;
    ids.splice(j, 0, ids.splice(i, 1)[0]);
    try { ui.must(await ui.api('/api/admin/banners', { method: 'PATCH', body: { order: ids } })); loadBanners(); }
    catch (e) { toast(e.message, 'error'); }
  };

  AdminApp.actions['bn-toggle'] = async function (d) {
    try {
      ui.must(await ui.api('/api/admin/banners', { method: 'PATCH', body: { id: parseInt(d.id, 10), active: d.active === '1' } }));
      toast(d.active === '1' ? 'Banner showing' : 'Banner hidden', 'success');
      loadBanners();
    } catch (e) { toast(e.message, 'error'); }
  };

  AdminApp.actions['bn-edit'] = function (d) {
    var x = current.filter(function (y) { return String(y.id) === String(d.id); })[0];
    if (!x) return;
    ui.openModal({
      title: 'Edit Banner', width: 480,
      body: '<form id="bnEditForm" data-form="banner-edit" data-id="' + esc(x.id) + '" novalidate>' +
        '<img src="' + esc(x.src) + '" alt="" style="width:100%;border-radius:4px;border:1px solid #ddd;margin-bottom:12px">' +
        '<div class="form-group"><label for="bnETitle">Title / alt text</label><input class="input" id="bnETitle" maxlength="120" value="' + esc(x.title || '') + '"></div>' +
        '<div class="form-group" style="margin-bottom:0"><label for="bnELink">Link</label><input class="input" id="bnELink" maxlength="500" value="' + esc(x.link_url || '') + '" placeholder="https://... or /path"></div></form>',
      footer: '<button type="button" class="btn" data-action="close-modal">Cancel</button>' +
              '<button type="submit" class="btn btn-primary" form="bnEditForm">Save</button>'
    });
  };

  AdminApp.forms['banner-edit'] = async function (form) {
    try {
      ui.must(await ui.api('/api/admin/banners', { method: 'PATCH', body: {
        id: parseInt(form.getAttribute('data-id'), 10), title: $('bnETitle').value, link_url: $('bnELink').value
      } }));
      ui.closeModal(); toast('Banner saved', 'success'); loadBanners();
    } catch (e) { toast(e.message, 'error'); }
  };

  AdminApp.actions['bn-delete'] = async function (d) {
    if (!confirm('Delete this banner? This cannot be undone.')) return;
    try {
      ui.must(await ui.api('/api/admin/banners?id=' + encodeURIComponent(d.id), { method: 'DELETE' }));
      toast('Banner deleted', 'success'); loadBanners();
    } catch (e) { toast(e.message, 'error'); }
  };
})();
