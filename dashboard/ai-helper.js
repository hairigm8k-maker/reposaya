(function(){
  if (typeof App === 'undefined') return;

  var chars = [];
  var usage = null;
  var current = null;
  var sending = false;
  var codeStore = [];
  var brokenAvatars = {};
  var MAX_KEEP = 40;
  var MAX_CHARS = 2000;

  function esc(s){ return String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
  function uid(){ return (App.user && App.user.id) || 'me'; }
  function key(id){ return 'aih_' + uid() + '_' + id; }
  function loadThread(id){ try { var a = JSON.parse(localStorage.getItem(key(id)) || '[]'); return Array.isArray(a) ? a : []; } catch(e){ return []; } }
  function saveThread(id, list){ try { localStorage.setItem(key(id), JSON.stringify(list.slice(-MAX_KEEP))); } catch(e){} }

  function injectCSS(){
    if (document.getElementById('aihCSS')) return;
    var s = document.createElement('style');
    s.id = 'aihCSS';
    s.textContent =
      '.aih-usage{display:flex;align-items:center;gap:14px;flex-wrap:wrap;background:var(--card);border:1.5px solid var(--border);border-radius:16px;padding:12px 18px;margin-bottom:18px}' +
      '.aih-usage-txt{font-family:var(--label);font-size:13px;letter-spacing:.06em;color:var(--fog)}' +
      '.aih-usage-txt b{color:var(--indigo);font-size:15px}' +
      '.aih-bar{flex:1;min-width:120px;height:8px;border-radius:99px;background:var(--panel);overflow:hidden}' +
      '.aih-bar i{display:block;height:100%;background:var(--indigo);border-radius:99px;transition:width .3s}' +
      '.aih-bar.warn i{background:var(--orange)}' +
      '.aih-reset{font-size:12px;color:var(--ash)}' +
      '.aih{display:grid;grid-template-columns:270px minmax(0,1fr);gap:18px;align-items:start}' +
      '.aih-list{display:flex;flex-direction:column;gap:10px}' +
      '.aih-ch{display:flex;gap:12px;align-items:center;text-align:left;width:100%;background:var(--card);border:1.5px solid var(--border);border-radius:16px;padding:12px;cursor:pointer;font:inherit;color:inherit;transition:border-color .15s,transform .15s,box-shadow .15s}' +
      '.aih-ch:hover{border-color:var(--border2);transform:translateY(-1px)}' +
      '.aih-ch.active{border-color:var(--indigo);box-shadow:3px 3px 0 var(--indigo)}' +
      '.aih-av{position:relative;overflow:hidden;flex:none;width:44px;height:44px;display:flex;align-items:center;justify-content:center;border-radius:58% 42% 55% 45%/48% 55% 45% 52%;font-family:var(--display);font-size:22px;letter-spacing:.04em;line-height:1}' +
      '.aih-av.sm{width:34px;height:34px;font-size:17px}' +
      '.aih-av.two{font-size:17px}.aih-av.sm.two{font-size:13px}' +
      '.aih-av img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block}' +
      '.aih-ch-name,.aih-ch-role,.aih-ch-blurb{display:block}' +
      '.aih-ch-name{font-family:var(--display);font-size:21px;letter-spacing:.04em;color:var(--indigo);line-height:1}' +
      '.aih-ch-role{font-family:var(--label);font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:var(--fog);margin-top:3px}' +
      '.aih-ch-blurb{font-size:12px;color:var(--ash);line-height:1.45;margin-top:5px}' +
      '.aih-panel{background:var(--card);border:1.5px solid var(--border);border-radius:20px;display:flex;flex-direction:column;height:calc(100vh - 360px);min-height:420px;overflow:hidden}' +
      '.aih-head{display:flex;align-items:center;gap:12px;padding:14px 18px;border-bottom:1.5px solid var(--border)}' +
      '.aih-head-txt{flex:1;min-width:0}' +
      '.aih-head-txt .aih-ch-role{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.aih-clear{flex:none}' +
      '.aih-clear{background:transparent;border:1.5px solid var(--border2);color:var(--fog);border-radius:99px;padding:6px 14px;font:500 12px var(--label);letter-spacing:.06em;cursor:pointer}' +
      '.aih-clear:hover{border-color:var(--orange);color:var(--orange)}' +
      '.aih-msgs{flex:1;overflow-y:auto;padding:18px;display:flex;flex-direction:column;gap:14px;background:var(--paper)}' +
      '.aih-row{display:flex;gap:10px;align-items:flex-end;max-width:100%}' +
      '.aih-row.me{justify-content:flex-end}' +
      '.aih-bub{max-width:min(78%,640px);padding:11px 15px;border-radius:18px;font-size:14px;line-height:1.6;word-wrap:break-word;overflow-wrap:anywhere}' +
      '.aih-row.bot .aih-bub{background:var(--card);border:1.5px solid var(--border);border-bottom-left-radius:6px;color:var(--text)}' +
      '.aih-row.me .aih-bub{background:var(--indigo);color:#fff;border-bottom-right-radius:6px;white-space:pre-wrap}' +
      '.aih-bub p{margin:0 0 8px}.aih-bub p:last-child{margin-bottom:0}' +
      '.aih-bub ul,.aih-bub ol{margin:4px 0 8px;padding-left:20px}.aih-bub li{margin:2px 0}' +
      '.aih-bub code{font-family:var(--mono);font-size:12.5px;background:var(--panel);padding:1px 6px;border-radius:6px}' +
      '.aih-code{margin:8px 0;border-radius:12px;overflow:hidden;border:1.5px solid #1d2b4f;background:#16213f}' +
      '.aih-code-bar{display:flex;justify-content:space-between;align-items:center;padding:6px 10px 6px 14px;background:#1d2b4f;color:#c6d2f0;font:500 11px var(--label);letter-spacing:.12em;text-transform:uppercase}' +
      '.aih-copy{background:transparent;border:1px solid #3a4c7d;color:#e5ecff;border-radius:99px;padding:3px 10px;font:500 11px var(--label);cursor:pointer}' +
      '.aih-copy:hover{background:#2a3c6b}' +
      '.aih-code pre{margin:0;padding:12px 14px;overflow-x:auto;color:#e8edf9;font:12.5px/1.6 var(--mono);white-space:pre}' +
      '.aih-code pre code{background:none;padding:0;color:inherit}' +
      '.aih-note{align-self:center;max-width:90%;text-align:center;font-size:12.5px;color:var(--fog);background:var(--panel);border:1px dashed var(--border2);border-radius:12px;padding:8px 14px}' +
      '.aih-note.err{color:#b4321c;border-color:#efb9a8;background:#fdf1ec}' +
      '.aih-typing span{display:inline-block;width:7px;height:7px;margin:0 2px;border-radius:50%;background:var(--ash);animation:aihDot 1s infinite}' +
      '.aih-typing span:nth-child(2){animation-delay:.15s}.aih-typing span:nth-child(3){animation-delay:.3s}' +
      '@keyframes aihDot{0%,60%,100%{opacity:.3;transform:translateY(0)}30%{opacity:1;transform:translateY(-3px)}}' +
      '.aih-starters{display:flex;flex-wrap:wrap;gap:8px;margin-top:4px}' +
      '.aih-starter{background:var(--card);border:1.5px solid var(--border2);color:var(--indigo);border-radius:99px;padding:8px 14px;font:500 13px var(--sans);cursor:pointer;text-align:left}' +
      '.aih-starter:hover{border-color:var(--indigo)}' +
      '.aih-form{display:flex;gap:10px;align-items:flex-end;padding:12px 14px;border-top:1.5px solid var(--border);background:var(--card)}' +
      '.aih-input{flex:1;resize:none;min-height:44px;max-height:160px;padding:11px 14px;border:1.5px solid var(--border2);border-radius:14px;font:14px/1.45 var(--sans);color:var(--text);background:var(--pure);outline:none}' +
      '.aih-input:focus{border-color:var(--indigo)}' +
      '.aih-send{flex:none;width:46px;height:46px;border-radius:50%;border:none;background:var(--indigo);color:#fff;cursor:pointer;display:flex;align-items:center;justify-content:center;box-shadow:2px 2px 0 var(--honey)}' +
      '.aih-send:disabled{opacity:.45;cursor:not-allowed;box-shadow:none}' +
      '.aih-send svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}' +
      '.aih-count{font-size:11px;color:var(--ash);text-align:right;padding:0 16px 8px;background:var(--card)}' +
      '.aih-count.over{color:#b4321c}' +
      '@media(max-width:900px){.aih{grid-template-columns:1fr}.aih-list{flex-direction:row;overflow-x:auto;padding-bottom:4px;scrollbar-width:none}.aih-list::-webkit-scrollbar{display:none}.aih-ch{flex:none;width:auto;padding:8px 14px 8px 8px}.aih-ch-blurb{display:none}.aih-ch-role{font-size:10px;letter-spacing:.1em;white-space:nowrap}.aih-av{width:36px;height:36px;font-size:18px}.aih-av.two{font-size:14px}.aih-ch-name{font-size:18px}.aih-panel{height:calc(100vh - 250px);min-height:420px}}' +
      '@media(max-width:640px){.aih-bub{max-width:88%}.aih-msgs{padding:12px}.aih-head{padding:12px}.aih-row.bot .aih-av{display:none}.aih-usage{padding:10px 14px}.aih-list .aih-ch-role{display:none}.aih-list .aih-ch{align-items:center}}';
    document.head.appendChild(s);
  }

  // Image from /assets/ai-helper/; if it is missing the coloured initial underneath shows instead.
  function avatar(c, small){
    var ini = c.initial || c.name.charAt(0);
    var img = c.avatar && !brokenAvatars[c.id] ? '<img src="' + esc(c.avatar) + '" alt="" loading="lazy" data-av="' + esc(c.id) + '">' : '';
    return '<span class="aih-av' + (small ? ' sm' : '') + (ini.length > 1 ? ' two' : '') + '" style="background:' + esc(c.color) + ';color:' + esc(c.ink) + '" aria-hidden="true">' + esc(ini) + img + '</span>';
  }

  // Minimal, safe markdown: text is escaped first; only code fences, inline code, bold, lists and paragraphs.
  function inline(t){
    return t.replace(/`([^`\n]+)`/g, '<code>$1</code>').replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
  }
  function renderText(text){
    var out = '';
    var parts = String(text).split(/```/);
    parts.forEach(function(part, i){
      if (i % 2 === 1){
        var nl = part.indexOf('\n');
        var lang = nl > -1 ? part.slice(0, nl).trim() : '';
        var code = nl > -1 ? part.slice(nl + 1) : part;
        if (!/^[\w+#.-]{0,20}$/.test(lang)) { code = part; lang = ''; }
        code = code.replace(/\n+$/, '');
        var idx = codeStore.push(code) - 1;
        out += '<div class="aih-code"><div class="aih-code-bar"><span>' + esc(lang || 'code') + '</span><button type="button" class="aih-copy" data-code="' + idx + '">Copy</button></div><pre><code>' + esc(code) + '</code></pre></div>';
        return;
      }
      var blocks = esc(part).split(/\n{2,}/);
      blocks.forEach(function(b){
        b = b.replace(/^\n+|\n+$/g, '');
        if (!b) return;
        var lines = b.split('\n');
        if (lines.every(function(l){ return /^\s*[-*•]\s+/.test(l); })){
          out += '<ul>' + lines.map(function(l){ return '<li>' + inline(l.replace(/^\s*[-*•]\s+/, '')) + '</li>'; }).join('') + '</ul>';
        } else if (lines.every(function(l){ return /^\s*\d+[.)]\s+/.test(l); })){
          out += '<ol>' + lines.map(function(l){ return '<li>' + inline(l.replace(/^\s*\d+[.)]\s+/, '')) + '</li>'; }).join('') + '</ol>';
        } else {
          out += '<p>' + inline(lines.join('<br>')) + '</p>';
        }
      });
    });
    return out;
  }

  function fmtReset(iso){
    try { return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); } catch(e){ return 'midnight'; }
  }

  function renderUsage(){
    var el = document.getElementById('aihUsage');
    if (!el || !usage) return;
    var pct = usage.limit ? Math.min(100, Math.round(usage.used / usage.limit * 100)) : 0;
    el.innerHTML =
      '<div class="aih-usage-txt">Messages today: <b>' + usage.used + '</b> / ' + usage.limit + '</div>' +
      '<div class="aih-bar' + (usage.remaining <= 3 ? ' warn' : '') + '"><i style="width:' + pct + '%"></i></div>' +
      '<div class="aih-reset">' + (usage.remaining > 0 ? usage.remaining + ' left · resets ' + esc(fmtReset(usage.resets_at)) : 'Daily limit reached · resets ' + esc(fmtReset(usage.resets_at))) + '</div>';
    syncSend();
  }

  function syncSend(){
    var btn = document.getElementById('aihSend');
    var inp = document.getElementById('aihInput');
    if (!btn || !inp) return;
    var noQuota = usage && usage.remaining <= 0;
    var len = inp.value.length;
    btn.disabled = sending || noQuota || !inp.value.trim() || len > MAX_CHARS;
    inp.disabled = !!noQuota;
    inp.placeholder = noQuota ? 'Daily message limit reached. Come back tomorrow!' : 'Ask ' + current.name + '...  (Enter to send, Shift+Enter for a new line)';
    var cnt = document.getElementById('aihCount');
    if (cnt){ cnt.textContent = len > MAX_CHARS * 0.8 ? len + ' / ' + MAX_CHARS : ''; cnt.classList.toggle('over', len > MAX_CHARS); }
  }

  function renderList(){
    var el = document.getElementById('aihList');
    if (!el) return;
    el.innerHTML = chars.map(function(c){
      return '<button type="button" class="aih-ch' + (current && c.id === current.id ? ' active' : '') + '" data-ch="' + esc(c.id) + '"' + (current && c.id === current.id ? ' aria-pressed="true"' : ' aria-pressed="false"') + '>' +
        avatar(c) +
        '<span style="min-width:0"><span class="aih-ch-name">' + esc(c.name) + '</span><span class="aih-ch-role">' + esc(c.role) + '</span><span class="aih-ch-blurb">' + esc(c.blurb) + '</span></span>' +
      '</button>';
    }).join('');
  }

  function renderMessages(extra){
    var box = document.getElementById('aihMsgs');
    if (!box) return;
    codeStore = [];
    var thread = loadThread(current.id);
    var html = '<div class="aih-row bot">' + avatar(current, true) + '<div class="aih-bub">' + renderText(current.greeting) + '</div></div>';
    if (!thread.length){
      html += '<div class="aih-starters">' + current.starters.map(function(s){ return '<button type="button" class="aih-starter" data-q="' + esc(s) + '">' + esc(s) + '</button>'; }).join('') + '</div>';
    }
    thread.forEach(function(m){
      if (m.role === 'user') html += '<div class="aih-row me"><div class="aih-bub">' + esc(m.content) + '</div></div>';
      else html += '<div class="aih-row bot">' + avatar(current, true) + '<div class="aih-bub">' + renderText(m.content) + '</div></div>';
    });
    if (extra) html += extra;
    box.innerHTML = html;
    box.scrollTop = box.scrollHeight;
  }

  function renderPanel(){
    var el = document.getElementById('aihPanel');
    if (!el) return;
    el.innerHTML =
      '<div class="aih-head">' + avatar(current) +
        '<div class="aih-head-txt"><div class="aih-ch-name">' + esc(current.name) + '</div><div class="aih-ch-role">' + esc(current.role) + '</div></div>' +
        '<button type="button" class="aih-clear" id="aihClear">Clear chat</button>' +
      '</div>' +
      '<div class="aih-msgs" id="aihMsgs" aria-live="polite"></div>' +
      '<form class="aih-form" id="aihForm">' +
        '<textarea class="aih-input" id="aihInput" rows="1" maxlength="' + (MAX_CHARS + 500) + '" aria-label="Message"></textarea>' +
        '<button type="submit" class="aih-send" id="aihSend" aria-label="Send"><svg viewBox="0 0 24 24"><path d="M4 12 20 4l-4 16-4-7z"/><path d="M12 13 20 4"/></svg></button>' +
      '</form>' +
      '<div class="aih-count" id="aihCount"></div>';
    renderMessages();
    syncSend();
  }

  function pick(id){
    var c = chars.filter(function(x){ return x.id === id; })[0];
    if (!c || sending) return;
    current = c;
    try { localStorage.setItem('aih_last', id); } catch(e){}
    renderList();
    renderPanel();
  }

  async function send(text){
    text = String(text || '').trim();
    if (!text || sending || (usage && usage.remaining <= 0)) return;
    if (text.length > MAX_CHARS){ toast('Message too long (max ' + MAX_CHARS + ' characters)', 'error'); return; }
    var ch = current;
    var thread = loadThread(ch.id);
    thread.push({ role: 'user', content: text });
    saveThread(ch.id, thread);
    var inp = document.getElementById('aihInput');
    if (inp){ inp.value = ''; inp.style.height = ''; }
    sending = true;
    renderMessages('<div class="aih-row bot" id="aihTyping">' + avatar(ch, true) + '<div class="aih-bub aih-typing"><span></span><span></span><span></span></div></div>');
    syncSend();
    var note = '';
    try {
      var r = await fetch('/api/ai-helper', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ character: ch.id, messages: thread.slice(-12) })
      });
      var d = await r.json().catch(function(){ return {}; });
      if (d.usage) usage = d.usage;
      if (r.ok && d.ok){
        thread.push({ role: 'assistant', content: d.reply });
        saveThread(ch.id, thread);
      } else if (d.code === 'LIMIT'){
        note = '<div class="aih-note">Daily message limit reached. Try again after ' + esc(fmtReset(usage && usage.resets_at)) + ' 🌙</div>';
      } else {
        note = '<div class="aih-note err">' + esc(d.error || 'Something went wrong') + ' — this message did not count toward your limit.</div>';
      }
    } catch(e){
      note = '<div class="aih-note err">Network error. Please try again.</div>';
    }
    if (note){
      // Drop the unanswered message so it can be re-sent, and put the text back in the box.
      var t = loadThread(ch.id);
      if (t.length && t[t.length - 1].role === 'user') { t.pop(); saveThread(ch.id, t); }
    }
    sending = false;
    if (current && current.id === ch.id){
      renderMessages(note ? '<div class="aih-row me"><div class="aih-bub" style="opacity:.55">' + esc(text) + '</div></div>' + note : '');
      if (note){ var i2 = document.getElementById('aihInput'); if (i2 && !i2.value) i2.value = text; }
    }
    renderUsage();
  }

  function bind(c){
    c.addEventListener('click', function(e){
      var t = e.target.closest('[data-ch],[data-q],[data-code],#aihClear');
      if (!t || !t.closest('#aihRoot')) return;
      if (t.dataset.ch) return pick(t.dataset.ch);
      if (t.dataset.q) return send(t.dataset.q);
      if (t.dataset.code != null){
        var code = codeStore[+t.dataset.code] || '';
        navigator.clipboard.writeText(code).then(function(){ t.textContent = 'Copied!'; setTimeout(function(){ t.textContent = 'Copy'; }, 1500); }).catch(function(){ toast('Copy failed', 'error'); });
        return;
      }
      if (t.id === 'aihClear'){
        if (sending) return;
        App.confirm('Delete your whole chat with ' + current.name + '? Messages already used today will not be refunded.', { title: 'Clear chat', okText: 'Clear', danger: true }).then(function(ok){
          if (!ok) return;
          try { localStorage.removeItem(key(current.id)); } catch(e){}
          renderMessages();
        });
      }
    });
    c.addEventListener('error', function(e){
      var t = e.target;
      if (t && t.tagName === 'IMG' && t.dataset && t.dataset.av){ brokenAvatars[t.dataset.av] = true; t.remove(); }
    }, true);
    c.addEventListener('submit', function(e){
      if (e.target.id !== 'aihForm') return;
      e.preventDefault();
      send(document.getElementById('aihInput').value);
    });
    c.addEventListener('input', function(e){
      if (e.target.id !== 'aihInput') return;
      e.target.style.height = 'auto';
      e.target.style.height = Math.min(160, e.target.scrollHeight + 2) + 'px';
      syncSend();
    });
    c.addEventListener('keydown', function(e){
      if (e.target.id === 'aihInput' && e.key === 'Enter' && !e.shiftKey && !e.isComposing){
        e.preventDefault();
        send(e.target.value);
      }
    });
  }

  App.pageAiHelper = async function(){
    injectCSS();
    var c = document.getElementById('content');
    var r = await fetch('/api/ai-helper');
    var d = await r.json().catch(function(){ return {}; });
    if (!r.ok || !d.ok) throw new Error(d.error || 'Could not load AI Helper');
    chars = d.characters || [];
    usage = d.usage || null;
    if (!chars.length) throw new Error('No characters available');
    var last = null;
    try { last = localStorage.getItem('aih_last'); } catch(e){}
    current = chars.filter(function(x){ return x.id === last; })[0] || chars[0];
    sending = false;

    c.innerHTML =
      '<div id="aihRoot"><div class="page-head"><div class="eyebrow">Help</div><h1 class="page-title">AI Helper</h1><p class="page-sub">Pick a character — each one is an expert in their own field</p></div>' +
      '<div class="aih-usage" id="aihUsage"></div>' +
      '<div class="aih"><div class="aih-list" id="aihList" role="group" aria-label="Characters"></div><div class="aih-panel" id="aihPanel"></div></div></div>';
    if (!c._aihBound){ c._aihBound = true; bind(c); }
    renderList();
    renderPanel();
    renderUsage();
  };

  var origLoad = App.load.bind(App);
  App.load = function(id){
    if (id === 'ai-helper') {
      document.getElementById('content').innerHTML = '<div class="loading-wrap"><div class="spinner"></div></div>';
      return this.pageAiHelper().catch(function(e){
        document.getElementById('content').innerHTML = '<div class="card" style="text-align:center;padding:40px"><p style="color:#f87171">Error: ' + esc(e.message) + '</p></div>';
      });
    }
    return origLoad(id);
  };
})();
