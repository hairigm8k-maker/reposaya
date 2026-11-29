/* Class Tokens page - extends AdminApp (loaded after admin.js) */
(function () {
  'use strict';
  if (typeof AdminApp === 'undefined' || !AdminApp.ui) return;

  var ui = AdminApp.ui;
  var $ = ui.$, esc = ui.esc, toast = ui.toast;

  function intVal(id) { return parseInt(($(id) || {}).value, 10); }

  function loadBatches() {
    return ui.fill('btList', function () { return ui.api('/api/admin/bulk-tokens'); }, function (d) {
      if (!d.classes || !d.classes.length) return ui.emptyRow('No batches yet');
      return '<div class="table-wrap"><table class="table table-striped table-condensed"><thead><tr>' +
        '<th>Code</th><th>Cohort</th><th class="text-right">Used</th><th class="text-right">Plan</th></tr></thead><tbody>' +
        d.classes.map(function (c) {
          return '<tr><td class="mono small"><strong>' + esc(c.code) + '</strong></td>' +
            '<td>' + esc(c.cohort) + '</td>' +
            '<td class="text-right">' + esc(c.tokens_used) + ' / ' + esc(c.token_count) + '</td>' +
            '<td class="text-right">' + esc(c.plan_days) + 'd</td></tr>';
        }).join('') + '</tbody></table></div>';
    });
  }

  AdminApp.pageBulkTokens = function (main) {
    main.innerHTML = ui.header('Class Tokens', 'Generate access tokens for your class students') +
      '<div class="row-2">' +
        '<div class="card"><div class="card-head">Generate New Batch</div><div class="card-body">' +
          '<form data-form="bulk-tokens" novalidate>' +
            '<div class="form-group"><label for="btCohort">Cohort Name</label><input class="input" id="btCohort" placeholder="AI Web Class Jan 2026" maxlength="80" autocomplete="off"></div>' +
            '<div class="row-3" style="margin-bottom:15px">' +
              '<div><label for="btCount">How many</label><input class="input" id="btCount" type="number" value="30" min="1" max="200"></div>' +
              '<div><label for="btExp">Expires (h)</label><input class="input" id="btExp" type="number" value="24" min="1" max="8760"></div>' +
              '<div><label for="btPlan">Plan (days)</label><input class="input" id="btPlan" type="number" value="90" min="1" max="3650"></div>' +
            '</div>' +
            '<button type="submit" class="btn btn-primary btn-block" id="btGen">Generate Tokens</button>' +
          '</form>' +
        '</div></div>' +
        '<div class="card"><div class="card-head">Recent Batches</div><div class="card-body flush" id="btList"></div></div>' +
      '</div>' +
      '<div id="btResult"></div>';
    return loadBatches();
  };

  AdminApp.forms['bulk-tokens'] = async function () {
    var cohort = $('btCohort').value.trim();
    var count = intVal('btCount');
    var exp = intVal('btExp');
    var plan = intVal('btPlan');
    if (!cohort) { toast('Cohort name required', 'error'); return; }
    if (isNaN(count) || count < 1 || count > 200) { toast('How many must be between 1 and 200', 'error'); return; }
    if (isNaN(exp) || exp < 1 || exp > 8760) { toast('Expires (h) must be between 1 and 8760', 'error'); return; }
    if (isNaN(plan) || plan < 1 || plan > 3650) { toast('Plan (days) must be between 1 and 3650', 'error'); return; }

    var btn = $('btGen');
    btn.disabled = true; btn.textContent = 'Generating...';
    try {
      var d = ui.must(await ui.api('/api/admin/bulk-tokens', {
        method: 'POST',
        body: { cohort: cohort, count: count, expires_hours: exp, plan_days: plan }
      }));
      var lines = [
        'Class Code: ' + d.class_code,
        'Cohort: ' + d.cohort,
        'Plan: ' + d.plan_days + ' days',
        'Expires: ' + ui.fmtDateTime(d.expires_at),
        '',
        'Tokens:'
      ];
      d.tokens.forEach(function (t, i) { lines.push((i + 1) + '. ' + t.username + ' → ' + t.token); });
      var text = lines.join('\n');

      var res = $('btResult');
      if (res) {
        res.innerHTML = '<div class="card"><div class="card-head">Batch: ' + esc(d.cohort) + '</div><div class="card-body">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:12px">' +
            '<div>Class Code: <strong class="mono">' + esc(d.class_code) + '</strong> <span class="muted">&middot; ' + esc(d.count) + ' tokens &middot; copy them now, they are only shown once</span></div>' +
            '<button type="button" class="btn btn-primary btn-sm" id="btCopy">Copy All</button>' +
          '</div>' +
          '<pre class="pre-box mono" id="btText"></pre>' +
        '</div></div>';
        $('btText').textContent = text;
        $('btCopy').onclick = function () { ui.copyWithToast(text); };
        res.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      toast('Generated ' + d.count + ' tokens', 'success');
      loadBatches();
    } catch (e) {
      toast(e.message, 'error');
    }
    if ($('btGen')) { $('btGen').disabled = false; $('btGen').textContent = 'Generate Tokens'; }
  };
})();
