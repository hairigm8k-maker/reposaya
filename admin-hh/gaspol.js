/* GASPOL game page - bikes, riders, banners and players (loaded after admin.js) */
(function () {
  'use strict';
  if (typeof AdminApp === 'undefined' || !AdminApp.ui) return;

  var ui = AdminApp.ui;
  var $ = ui.$, esc = ui.esc, toast = ui.toast;
  var items = [];
  var tab = 'bike';
  var KIND = {
    bike: { label: 'Bikes', one: 'Bike', accept: '.glb,model/gltf-binary', hint: 'GLB model, max 24 MB. Bike facing any side; wheels named with "wheel" or "roda" will spin. Run big models through tools/optimize.mjs first.' },
    rider: { label: 'Riders', one: 'Rider', accept: '.glb,model/gltf-binary', hint: 'Rigged humanoid GLB in T-pose (Mixamo, VRM or Blender Rigify bone names). Max 24 MB.' },
    banner: { label: 'Banners', one: 'Banner', accept: 'image/jpeg,image/png,image/webp', hint: 'Trackside banner, JPG / PNG / WebP. Wide is best, about 4:1 (2048 x 512).' }
  };

  function kb(n) { return n >= 1048576 ? (n / 1048576).toFixed(2) + ' MB' : Math.round(n / 1024) + ' KB'; }
  function b(action, label, cls, id, extra) {
    return '<button type="button" class="btn btn-sm' + (cls ? ' ' + cls : '') + '" data-action="' + action + '" data-id="' + esc(id) + '"' + (extra || '') + '>' + label + '</button>';
  }
  function mimeOf(f) {
    var n = f.name.toLowerCase();
    if (/\.glb$/.test(n)) return 'model/gltf-binary';
    if (/\.jpe?g$/.test(n)) return 'image/jpeg';
    if (/\.png$/.test(n)) return 'image/png';
    if (/\.webp$/.test(n)) return 'image/webp';
    return f.type || '';
  }

  // POST (start) -> PUT every chunk -> PATCH (finish). Returns the file id.
  async function uploadFile(file, onProgress) {
    var init = ui.must(await ui.api('/api/admin/gaspol/files', { method: 'POST', body: { name: file.name, mime: mimeOf(file), size: file.size } }));
    for (var i = 0; i < init.chunks; i++) {
      var part = file.slice(i * init.chunk_bytes, Math.min(file.size, (i + 1) * init.chunk_bytes));
      var r = await fetch('/api/admin/gaspol/files?id=' + init.id + '&idx=' + i, {
        method: 'PUT', body: part, credentials: 'same-origin', headers: { 'Content-Type': 'application/octet-stream' }
      });
      var d = await r.json().catch(function () { return {}; });
      if (!d.ok) throw new Error(d.error || ('Upload failed (HTTP ' + r.status + ')'));
      if (onProgress) onProgress((i + 1) / init.chunks);
    }
    ui.must(await ui.api('/api/admin/gaspol/files', { method: 'PATCH', body: { id: init.id } }));
    return init.id;
  }

  // engine sound presets (same ids as gaspol/js/sounds.js)
  var SOUNDS = [
    ['ex5', 'Kapcai stock (EX5, Wave, Kriss)'], ['kapcai_racing', 'Kapcai ekzos racing'], ['y15', 'Y15ZR / LC135 (4T 150, rev tinggi)'],
    ['rs150', 'RS150 / Raider (DOHC 150)'], ['rxz', 'RXZ / 2-lejang (Y125Z, NSR, KR)'], ['thumper', 'Thumper besar (supermoto, adventure)'],
    ['twin', 'Twin (street, naked, scrambler)'], ['vtwin', 'V-twin cruiser (dug-dug)'], ['inline4', '4 silinder superbike (wiii)']
  ];
  function soundSelect(id, cur) {
    return '<div class="form-group"><label for="' + id + '">Engine sound</label><select class="input" id="' + id + '"><option value="">Auto (from the bike name)</option>' +
      SOUNDS.map(function (x) { return '<option value="' + x[0] + '"' + (cur === x[0] ? ' selected' : '') + '>' + esc(x[1]) + '</option>'; }).join('') +
      '</select><span class="help-block">Players can hear it in the Garage</span></div>';
  }
  var STYLES = [['auto', 'Auto (from the engine sound)'], ['kapcai', 'Kapcai / underbone'], ['sport', 'Sport (tucked, rearsets)'], ['naked', 'Naked / street'], ['cruiser', 'Cruiser (upright, feet forward)'], ['dirt', 'Dirt / enduro']];
  function styleSelect(id, cur) {
    return '<div class="form-group"><label for="' + id + '">Riding style</label><select class="input" id="' + id + '">' +
      STYLES.map(function (x) { return '<option value="' + x[0] + '"' + ((cur || 'auto') === x[0] ? ' selected' : '') + '>' + esc(x[1]) + '</option>'; }).join('') +
      '</select><span class="help-block">Where the feet go and how far the rider leans</span></div>';
  }
  function specFields(kind, s, p) {
    s = s || {};
    if (kind === 'bike') {
      return '<p class="help-block">Stock spec: set the bike as it leaves the factory. Riders add their own upgrades and tuning in the game. Changing it makes old records on this bike unfair, so reset them if you change a lot.</p>' +
        '<div class="row-3">' +
        field(p + 'Power', 'Engine power', 'number', s.power != null ? s.power : 2.3, 'step="0.05" min="1.6" max="3.2"', '1.6 to 3.2. EX5 is 2.3') +
        field(p + 'Top', 'Top speed (km/h)', 'number', s.topSpeed != null ? s.topSpeed : 135, 'min="90" max="220"', '') +
        field(p + 'Red', 'Redline (rpm)', 'number', s.redline != null ? s.redline : 9500, 'step="100" min="6000" max="14000"', '') +
        '</div><div class="row-3">' +
        '<div class="form-group"><label for="' + p + 'Gears">Gears</label><select class="input" id="' + p + 'Gears"><option value="4"' + (s.gears === 5 ? '' : ' selected') + '>4-speed</option><option value="5"' + (s.gears === 5 ? ' selected' : '') + '>5-speed</option></select></div>' +
        field(p + 'Shift', 'Shift time (s)', 'number', s.shiftTime != null ? s.shiftTime : 0.22, 'step="0.01" min="0.12" max="0.4"', '') +
        field(p + 'Len', 'Bike length (m)', 'number', s.length != null ? s.length : 1.92, 'step="0.01" min="1.6" max="2.4"', 'The model is scaled to this') +
        '</div><div class="row-3">' +
        field(p + 'Rot', 'Turn model (degrees)', 'number', s.rotationY || 0, 'step="90" min="-180" max="180"', 'Only if it loads backwards') +
        field(p + 'Color', 'Accent colour', 'color', s.color || '#c8102e', '', '') +
        soundSelect(p + 'Sound', s.sound) + '</div><div class="row-3">' +
        field(p + 'SeatX', 'Rider seat forward/back (cm)', 'number', s.seatX || 0, 'step="1" min="-40" max="40"', '+ moves the rider forward') +
        field(p + 'SeatY', 'Rider seat up/down (cm)', 'number', s.seatY || 0, 'step="1" min="-40" max="40"', '- sits the rider lower') +
        styleSelect(p + 'Style', s.style) + '</div>';
    }
    if (kind === 'rider') return field(p + 'Height', 'Rider height (m)', 'number', s.height || 1.72, 'step="0.01" min="1.5" max="1.95"', '');
    return '';
  }
  function field(id, label, type, val, attrs, help) {
    return '<div class="form-group"><label for="' + id + '">' + esc(label) + '</label><input class="input" id="' + id + '" type="' + type + '" value="' + esc(val) + '" ' + attrs + '>' +
      (help ? '<span class="help-block">' + esc(help) + '</span>' : '') + '</div>';
  }
  function readSpec(kind, p) {
    var v = function (id) { var e = $(p + id); return e ? e.value : undefined; };
    if (kind === 'bike') return { power: +v('Power'), topSpeed: +v('Top'), redline: +v('Red'), gears: +v('Gears'), shiftTime: +v('Shift'), length: +v('Len'), rotationY: +v('Rot'), color: v('Color'), sound: v('Sound') || undefined, seatX: +v('SeatX') || 0, seatY: +v('SeatY') || 0, style: v('Style') || 'auto' };
    if (kind === 'rider') return { height: +v('Height') };
    return {};
  }

  function load() {
    return ui.fill('gpList', function () { return ui.api('/api/admin/gaspol/items'); }, function (d) {
      items = d.items || [];
      $('gpStats').textContent = d.players + ' players · ' + d.races + ' races';
      var list = items.filter(function (x) { return x.kind === tab; });
      if (!list.length) return ui.emptyRow('No ' + KIND[tab].label.toLowerCase() + ' added yet. The game still has its built-in ones.');
      return '<div class="table-wrap"><table class="table table-striped"><thead><tr><th>Item</th><th>File</th>' +
        (tab === 'banner' ? '' : '<th>Price</th>') + '<th>Status</th><th class="text-right">Actions</th></tr></thead><tbody>' +
        list.map(function (x, i) {
          var preview = tab === 'banner' && x.url ? '<img src="' + esc(x.url) + '" alt="" style="width:160px;height:40px;object-fit:cover;border-radius:4px;border:1px solid #ddd;display:block;margin-bottom:4px">' : '';
          return '<tr><td class="vmid">' + preview + '<strong>' + esc(x.name) + '</strong><div class="small muted">' + esc(x.blurb || '') + '</div><div class="small muted mono">' + esc(x.slug) + '</div></td>' +
            '<td class="vmid small">' + (x.size ? esc(kb(x.size)) : '-') + (x.ready ? '' : ' <span class="badge badge-warning">INCOMPLETE</span>') + '</td>' +
            (tab === 'banner' ? '' : '<td class="vmid">' + (x.price ? esc(x.price) + ' coins' : 'Free') + '</td>') +
            '<td class="vmid"><span class="badge badge-' + (x.active ? 'active' : 'used') + '">' + (x.active ? 'IN GAME' : 'HIDDEN') + '</span></td>' +
            '<td class="vmid text-right actions nowrap">' +
              b('gp-move', '&uarr;', '', x.id, ' data-dir="-1" title="Move up"' + (i === 0 ? ' disabled' : '')) +
              b('gp-move', '&darr;', '', x.id, ' data-dir="1" title="Move down"' + (i === list.length - 1 ? ' disabled' : '')) +
              b('gp-edit', 'Edit', '', x.id) +
              (x.active ? b('gp-toggle', 'Hide', '', x.id, ' data-active="0"') : b('gp-toggle', 'Show', 'btn-success', x.id, ' data-active="1"')) +
              b('gp-delete', 'Delete', 'btn-danger', x.id) +
            '</td></tr>';
        }).join('') + '</tbody></table></div>';
    });
  }

  function renderForm() {
    var k = KIND[tab];
    $('gpFormHead').textContent = 'Add ' + k.one;
    $('gpForm').innerHTML =
      '<div class="form-group"><label for="gpFile">' + (tab === 'banner' ? 'Image' : 'GLB model') + '</label><input class="input" id="gpFile" type="file" accept="' + k.accept + '" style="height:auto;padding:6px"><span class="help-block">' + esc(k.hint) + '</span></div>' +
      '<div class="form-group"><label for="gpName">Name</label><input class="input" id="gpName" maxlength="40" autocomplete="off" placeholder="' + (tab === 'bike' ? 'e.g. Y15 Street' : tab === 'rider' ? 'e.g. Mat Rempit' : 'e.g. hairiamri.buzz promo') + '"></div>' +
      (tab === 'banner' ? '' :
        '<div class="form-group"><label for="gpBlurb">Short description</label><input class="input" id="gpBlurb" maxlength="160" autocomplete="off"></div>' +
        '<div class="form-group"><label for="gpPrice">Price (coins, 0 = free)</label><input class="input" id="gpPrice" type="number" min="0" step="50" value="' + (tab === 'bike' ? 2000 : 0) + '"><span class="help-block">Players earn about 40 coins a race and 140 for a win.</span></div>') +
      specFields(tab, null, 'gpN') +
      '<div id="gpProg" class="small muted" style="margin-bottom:8px"></div>' +
      '<button type="submit" class="btn btn-primary btn-block" id="gpSubmit">Upload and add to game</button>';
  }

  AdminApp.pageGaspol = function (main) {
    main.innerHTML = ui.header('GASPOL Game', 'Bikes, riders and banners for /gaspol', '<a class="btn btn-sm" href="/gaspol/" target="_blank" rel="noopener">Open game</a>') +
      '<div class="card"><div class="card-body" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">' +
        Object.keys(KIND).map(function (k) { return '<button type="button" class="btn btn-sm' + (k === tab ? ' btn-primary' : '') + '" data-action="gp-tab" data-kind="' + k + '">' + KIND[k].label + '</button>'; }).join('') +
        '<button type="button" class="btn btn-sm' + (tab === 'players' ? ' btn-primary' : '') + '" data-action="gp-tab" data-kind="players">Players</button>' +
        '<span class="muted small" id="gpStats" style="margin-left:auto"></span>' +
      '</div></div>' +
      (tab === 'players' ?
        '<div class="card"><div class="card-head">Players</div><div class="card-body"><form data-form="gp-psearch" novalidate style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:12px"><input class="input" id="gpQ" placeholder="Search name" autocomplete="off" style="flex:1;min-width:160px"><label class="small" style="display:flex;gap:6px;align-items:center;margin:0"><input type="checkbox" id="gpBannedOnly"> Banned only</label><button class="btn" type="submit">Search</button></form><div id="gpPlayers"></div></div></div>' :
        '<div class="row-2">' +
          '<div class="card"><div class="card-head" id="gpFormHead"></div><div class="card-body"><form data-form="gp-add" id="gpForm" novalidate></form></div></div>' +
          '<div class="card"><div class="card-head">How it works</div><div class="card-body"><ul style="margin:0 0 0 18px;padding:0;line-height:24px">' +
            '<li>New items show in the game garage within a minute.</li>' +
            '<li>Bikes with a price must be bought with coins. Built-in bikes: EX5 (free) and Kapcai Classic (1500).</li>' +
            '<li>The rider seat, grips and footpegs are found from the bike shape, so any underbone or kapcai model works.</li>' +
            '<li><strong>Hide</strong> takes an item out of the game without deleting it. Players who bought it keep it.</li>' +
          '</ul></div></div>' +
        '</div>' +
        '<div class="card"><div class="card-head">' + KIND[tab].label + '</div><div class="card-body flush" id="gpList"></div></div>');
    if (tab === 'players') return loadPlayers('');
    renderForm();
    return load();
  };

  function banText(p) {
    if (!p.banned) return '';
    return p.ban_forever ? 'Banned for good' : 'Banned until ' + (ui.fmtDateTime ? ui.fmtDateTime(new Date(p.banned_until).toISOString()) : new Date(p.banned_until).toLocaleString());
  }
  function curQuery() { return { q: $('gpQ') ? $('gpQ').value.trim() : '', banned: $('gpBannedOnly') && $('gpBannedOnly').checked }; }
  function reloadPlayers() { var c = curQuery(); return loadPlayers(c.q, c.banned); }
  function loadPlayers(q, banned) {
    return ui.fill('gpPlayers', function () { return ui.api('/api/admin/gaspol/players?q=' + encodeURIComponent(q || '') + (banned ? '&banned=1' : '')); }, function (d) {
      var list = d.players || [];
      if (!list.length) return ui.emptyRow(banned ? 'No banned players.' : 'No players yet.');
      return '<div class="table-wrap"><table class="table table-striped"><thead><tr><th>Name</th><th>Coins</th><th>XP</th><th>Wins / races</th><th>Last seen</th><th>Status</th><th class="text-right"></th></tr></thead><tbody>' +
        list.map(function (p) {
          var nm = ' data-name="' + esc(p.name) + '"';
          var status = p.banned
            ? '<span class="badge badge-suspended">BANNED</span><div class="small muted">' + esc(banText(p)) + (p.ban_reason ? '<br>' + esc(p.ban_reason) : '') + '</div>'
            : '<span class="badge badge-active">OK</span>';
          return '<tr><td class="vmid"><strong>' + esc(p.name) + '</strong></td><td class="vmid">' + esc(p.coins) + '</td><td class="vmid">' + esc(p.xp) + '</td><td class="vmid">' + esc(p.wins) + ' / ' + esc(p.races) + '</td><td class="small muted vmid">' + esc(ui.timeAgo ? ui.timeAgo(p.updated_at) : p.updated_at) + '</td>' +
            '<td class="vmid">' + status + '</td>' +
            '<td class="text-right vmid" style="white-space:nowrap">' + b('gp-coins', 'Coins', '', p.id, nm) + ' ' + b('gp-rename', 'Rename', '', p.id, nm) + ' ' + b('gp-newkey', 'New key', '', p.id, nm) + ' ' +
            (p.banned ? b('gp-unban', 'Unban', 'btn-primary', p.id, nm) : b('gp-ban', 'Ban', 'btn-danger', p.id, nm)) + '</td></tr>';
        }).join('') + '</tbody></table></div>';
    });
  }

  AdminApp.actions['gp-ban'] = function (d) {
    ui.openModal({
      title: 'Ban ' + d.name, width: 460,
      body: '<form id="gpBanForm" data-form="gp-ban" data-id="' + esc(d.id) + '" data-name="' + esc(d.name) + '" novalidate>' +
        '<div class="form-group"><label for="gpBanDays">How long</label><select class="input" id="gpBanDays">' +
          '<option value="1">1 day</option><option value="3">3 days</option><option value="7" selected>7 days</option><option value="30">30 days</option><option value="0">For good</option></select></div>' +
        '<div class="form-group"><label for="gpBanReason">Reason (the player sees this)</label><input class="input" id="gpBanReason" maxlength="120" placeholder="Rude name, cheating, ..."></div>' +
        '<div class="form-group"><label style="display:flex;gap:8px;align-items:flex-start;font-weight:normal"><input type="checkbox" id="gpBanIp" style="margin-top:3px"> <span>Also stop new riders from their network<br><span class="help-block" style="margin:0">Stops them making a new name to get around the ban. Phone data networks are shared by many people, so use this only for repeat offenders.</span></span></label></div>' +
        '<p class="help-block">A banned rider can still race the AI offline, but cannot race online, save times, earn coins, buy or rename. Their times leave the leaderboard and their ghosts stop being used.</p></form>',
      footer: '<button type="button" class="btn" data-action="close-modal">Cancel</button>' +
              '<button type="submit" class="btn btn-danger" id="gpBanSave" form="gpBanForm">Ban</button>'
    });
  };
  AdminApp.forms['gp-ban'] = async function (f) {
    var btn = $('gpBanSave'); if (btn) btn.disabled = true;
    var wantIp = $('gpBanIp').checked;
    try {
      var r = ui.must(await ui.api('/api/admin/gaspol/players', { method: 'PATCH', body: {
        id: parseInt(f.getAttribute('data-id'), 10), action: 'ban',
        days: parseInt($('gpBanDays').value, 10), reason: $('gpBanReason').value.trim(), ip: wantIp
      } }));
      ui.closeModal();
      toast(f.getAttribute('data-name') + ' banned' + (r.ip_blocked ? ' (network blocked too)' : ''), 'success');
      if (wantIp && !r.ip_known) toast('No network known for this rider yet, so only the rider is banned.', 'error');
      reloadPlayers();
    } catch (e) { toast(e.message, 'error'); if (btn) btn.disabled = false; }
  };
  AdminApp.actions['gp-unban'] = async function (d) {
    if (!confirm('Lift the ban on ' + d.name + '?')) return;
    try {
      ui.must(await ui.api('/api/admin/gaspol/players', { method: 'PATCH', body: { id: parseInt(d.id, 10), action: 'unban' } }));
      toast(d.name + ' unbanned', 'success'); reloadPlayers();
    } catch (e) { toast(e.message, 'error'); }
  };
  AdminApp.actions['gp-rename'] = async function (d) {
    var v = prompt('New name for ' + d.name + ' (2 to 14 letters, numbers, _ . -):', '');
    if (v === null || !v.trim()) return;
    try {
      ui.must(await ui.api('/api/admin/gaspol/players', { method: 'PATCH', body: { id: parseInt(d.id, 10), action: 'rename', name: v.trim() } }));
      toast('Renamed', 'success'); reloadPlayers();
    } catch (e) { toast(e.message, 'error'); }
  };

  AdminApp.actions['gp-newkey'] = async function (d) {
    if (!confirm('Make a new rider key for ' + d.name + '?\n\nOnly do this when the rider asks. Their old key and every phone still signed in with it stop working.')) return;
    try {
      var r = ui.must(await ui.api('/api/admin/gaspol/players', { method: 'PATCH', body: { id: parseInt(d.id, 10), action: 'newkey' } }));
      ui.openModal({
        title: 'New key for ' + r.name, width: 520,
        body: '<p>Send this key to the rider privately. In the game: tap <b>Use your rider key</b> on the name screen (or Settings, Rider key, Use a key) and paste it.</p>' +
          '<input class="input mono" readonly value="' + esc(r.key) + '" onfocus="this.select()" style="width:100%">' +
          '<p class="help-block">It is shown only now. Anyone with it can use this rider.</p>',
        footer: '<button type="button" class="btn btn-primary" data-action="close-modal">Done</button>'
      });
    } catch (e) { toast(e.message, 'error'); }
  };
  AdminApp.actions['gp-tab'] = function (d) { tab = d.kind; AdminApp.pageGaspol($('main')); };

  AdminApp.forms['gp-psearch'] = function () { reloadPlayers(); };

  AdminApp.forms['gp-add'] = async function () {
    var f = $('gpFile').files[0];
    var name = $('gpName').value.trim();
    if (!f) { toast('Choose a file', 'error'); return; }
    if (!name) { toast('Name required', 'error'); return; }
    if (f.size > 24 * 1024 * 1024) { toast('File is over 24 MB', 'error'); return; }
    var btn = $('gpSubmit'); btn.disabled = true;
    try {
      var id = await uploadFile(f, function (p) { $('gpProg').textContent = 'Uploading ' + Math.round(p * 100) + '%'; btn.textContent = 'Uploading ' + Math.round(p * 100) + '%'; });
      ui.must(await ui.api('/api/admin/gaspol/items', { method: 'POST', body: {
        kind: tab, name: name, file_id: id,
        blurb: $('gpBlurb') ? $('gpBlurb').value : '', price: $('gpPrice') ? +$('gpPrice').value : 0,
        spec: readSpec(tab, 'gpN')
      } }));
      toast(KIND[tab].one + ' added to the game', 'success');
      renderForm(); load();
    } catch (e) {
      toast(e.message, 'error');
      if ($('gpSubmit')) { btn.disabled = false; btn.textContent = 'Upload and add to game'; }
    }
  };

  AdminApp.actions['gp-move'] = async function (d) {
    var ids = items.filter(function (x) { return x.kind === tab; }).map(function (x) { return x.id; });
    var i = ids.indexOf(parseInt(d.id, 10)), j = i + parseInt(d.dir, 10);
    if (i < 0 || j < 0 || j >= ids.length) return;
    ids.splice(j, 0, ids.splice(i, 1)[0]);
    try { ui.must(await ui.api('/api/admin/gaspol/items', { method: 'PATCH', body: { order: ids } })); load(); }
    catch (e) { toast(e.message, 'error'); }
  };

  AdminApp.actions['gp-toggle'] = async function (d) {
    try {
      ui.must(await ui.api('/api/admin/gaspol/items', { method: 'PATCH', body: { id: parseInt(d.id, 10), active: d.active === '1' } }));
      toast(d.active === '1' ? 'Showing in game' : 'Hidden from game', 'success'); load();
    } catch (e) { toast(e.message, 'error'); }
  };

  AdminApp.actions['gp-edit'] = function (d) {
    var x = items.filter(function (y) { return String(y.id) === String(d.id); })[0];
    if (!x) return;
    ui.openModal({
      title: 'Edit ' + KIND[x.kind].one, width: 620,
      body: '<form id="gpEditForm" data-form="gp-edit" data-id="' + esc(x.id) + '" data-kind="' + esc(x.kind) + '" novalidate>' +
        field('gpEName', 'Name', 'text', x.name, 'maxlength="40"', '') +
        (x.kind === 'banner' ? '' : field('gpEBlurb', 'Short description', 'text', x.blurb || '', 'maxlength="160"', '') + field('gpEPrice', 'Price (coins)', 'number', x.price, 'min="0" step="50"', '')) +
        specFields(x.kind, x.spec, 'gpE') +
        '<div class="form-group" style="margin-bottom:0"><label for="gpEFile">Replace file (optional)</label><input class="input" id="gpEFile" type="file" accept="' + KIND[x.kind].accept + '" style="height:auto;padding:6px"><span class="help-block" id="gpEProg"></span></div>' +
        '</form>',
      footer: '<button type="button" class="btn" data-action="close-modal">Cancel</button><button type="submit" class="btn btn-primary" form="gpEditForm" id="gpESave">Save</button>'
    });
  };

  AdminApp.forms['gp-edit'] = async function (form) {
    var kind = form.getAttribute('data-kind');
    var body = { id: parseInt(form.getAttribute('data-id'), 10), name: $('gpEName').value, spec: readSpec(kind, 'gpE') };
    if ($('gpEBlurb')) body.blurb = $('gpEBlurb').value;
    if ($('gpEPrice')) body.price = +$('gpEPrice').value;
    var save = $('gpESave'); save.disabled = true;
    try {
      var f = $('gpEFile').files[0];
      if (f) body.file_id = await uploadFile(f, function (p) { $('gpEProg').textContent = 'Uploading ' + Math.round(p * 100) + '%'; });
      ui.must(await ui.api('/api/admin/gaspol/items', { method: 'PATCH', body: body }));
      ui.closeModal(); toast('Saved', 'success'); load();
    } catch (e) { toast(e.message, 'error'); save.disabled = false; }
  };

  AdminApp.actions['gp-delete'] = async function (d) {
    if (!confirm('Delete this item and its file? Players who bought it lose it. This cannot be undone.')) return;
    try {
      ui.must(await ui.api('/api/admin/gaspol/items?id=' + encodeURIComponent(d.id), { method: 'DELETE' }));
      toast('Deleted', 'success'); load();
    } catch (e) { toast(e.message, 'error'); }
  };

  AdminApp.actions['gp-coins'] = async function (d) {
    var v = prompt('Coins to give ' + d.name + ' (use a minus sign to take):', '500');
    if (v === null) return;
    var n = parseInt(v, 10);
    if (!n) { toast('Enter a number', 'error'); return; }
    try {
      ui.must(await ui.api('/api/admin/gaspol/players', { method: 'PATCH', body: { id: parseInt(d.id, 10), coins_delta: n } }));
      toast('Coins updated', 'success'); reloadPlayers();
    } catch (e) { toast(e.message, 'error'); }
  };
})();
