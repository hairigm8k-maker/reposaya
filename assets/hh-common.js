// HairiHosting — Common utilities

window.HHT = {
  // Toast notification
  toast(message, type = 'info', duration = 4000) {
    const wrap = document.getElementById('toastWrap');
    if (!wrap) return;

    const el = document.createElement('div');
    el.className = 'hh-toast ' + type;
    el.textContent = message;
    wrap.appendChild(el);

    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translateX(20px)';
      el.style.transition = 'all 0.2s ease';
      setTimeout(() => el.remove(), 200);
    }, duration);
  },

  // Format date
  formatDate(date) {
    return new Date(date).toLocaleString('ms-MY', {
      timeZone: 'Asia/Kuala_Lumpur',
      dateStyle: 'medium',
      timeStyle: 'short'
    });
  },

  // Escape HTML
  esc(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  },

  // Format bytes
  formatBytes(bytes) {
    if (!bytes) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  }
};

// ============================================================
// COOKIE CONSENT BANNER
// ============================================================
(function initCookieBanner() {
  if (localStorage.getItem('hh_cookie_consent') === 'accepted' || localStorage.getItem('hh_cookie_consent') === 'rejected') return;

  function show() {
    if (document.getElementById('hhCookieBanner')) return;

    // Inject CSS
    var css = document.createElement('style');
    css.textContent =
      '#hhCookieBanner{position:fixed;bottom:0;left:0;right:0;z-index:99999;padding:0 16px calc(16px + env(safe-area-inset-bottom));pointer-events:none;animation:hhCkIn .3s ease}' +
      '@keyframes hhCkIn{from{opacity:0;transform:translateY(20px)}to{opacity:1;transform:translateY(0)}}' +
      '#hhCookieBanner.hh-ck-out{opacity:0;transform:translateY(20px);transition:all .25s}' +
      '.hh-ck-content{pointer-events:auto;max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #000;border-radius:8px;padding:18px;box-shadow:rgba(0,0,0,.16) -14px 10px 49px 0;font-family:Inter,system-ui,-apple-system,sans-serif}' +
      '.hh-ck-head{display:flex;gap:12px;align-items:flex-start;margin-bottom:14px}' +
      '.hh-ck-icon{flex-shrink:0;width:38px;height:38px;border-radius:50%;background:#ffc400;display:flex;align-items:center;justify-content:center}' +
      '.hh-ck-icon svg{width:18px;height:18px;stroke:#234386;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}' +
      '.hh-ck-body{flex:1;min-width:0}' +
      '.hh-ck-title{font-family:"Bebas Neue",Impact,sans-serif;font-size:22px;font-weight:400;letter-spacing:.05em;text-transform:uppercase;color:#234386;margin:0 0 2px;line-height:1.1}' +
      '.hh-ck-desc{font-size:13px;color:#5b5b5b;margin:0;line-height:1.5}' +
      '.hh-ck-actions{display:grid;grid-template-columns:1fr 1fr;gap:8px}' +
      '.hh-ck-btn{display:flex;align-items:center;justify-content:center;padding:11px 14px;border-radius:32px;font-family:Jost,Futura,sans-serif;font-size:11.5px;font-weight:500;letter-spacing:.12em;text-transform:uppercase;cursor:pointer;transition:all .12s;text-decoration:none;border:2px solid transparent;white-space:nowrap}' +
      '.hh-ck-btn:active{transform:scale(0.97)}' +
      '.hh-ck-accept{grid-column:1/-1;order:-1;background:#234386;color:#ffffff;border-color:#234386;padding:12px 14px}' +
      '.hh-ck-accept:hover{background:#1b3570;border-color:#1b3570}' +
      '.hh-ck-reject{background:transparent;color:#5b5b5b;border-color:#d9cfbf}' +
      '.hh-ck-reject:hover{color:#000;border-color:#000}' +
      '.hh-ck-learn{background:transparent;color:#ed7328;border-color:#ed7328;text-align:center}' +
      '.hh-ck-learn:hover{background:rgba(237,115,40,0.07)}' +
      '@media(min-width:520px){.hh-ck-actions{grid-template-columns:1fr 1fr 1fr}.hh-ck-accept{grid-column:auto;order:2}.hh-ck-learn{order:1}.hh-ck-reject{order:3}}';
    document.head.appendChild(css);

    // Inject HTML
    var banner = document.createElement('div');
    banner.id = 'hhCookieBanner';
    banner.innerHTML =
      '<div class="hh-ck-content">' +
        '<div class="hh-ck-head">' +
          '<div class="hh-ck-icon">' +
            '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><circle cx="9" cy="10" r="1" fill="#234386"/><circle cx="15" cy="9" r="1" fill="#234386"/><circle cx="14" cy="15" r="1" fill="#234386"/><circle cx="9" cy="15" r="1" fill="#234386"/></svg>' +
          '</div>' +
          '<div class="hh-ck-body">' +
            '<div class="hh-ck-title">We use cookies</div>' +
            '<p class="hh-ck-desc">HairiHosting uses cookies to keep you signed in and, if you accept, to show ads from Google on public pages.</p>' +
          '</div>' +
        '</div>' +
        '<div class="hh-ck-actions">' +
          '<button class="hh-ck-btn hh-ck-learn" id="hhCkLearn">Learn more</button>' +
          '<button class="hh-ck-btn hh-ck-accept" id="hhCkAccept">Accept all</button>' +
          '<button class="hh-ck-btn hh-ck-reject" id="hhCkReject">Reject all</button>' +
        '</div>' +
      '</div>';
    document.body.appendChild(banner);

    function dismiss(choice) {
      localStorage.setItem('hh_cookie_consent', choice);
      try { window.dispatchEvent(new CustomEvent('hh:consent', { detail: choice })); } catch (e) {}
      banner.classList.add('hh-ck-out');
      setTimeout(function(){ banner.remove(); }, 300);
    }

    document.getElementById('hhCkAccept').onclick = function(){ dismiss('accepted'); };
    document.getElementById('hhCkReject').onclick = function(){ dismiss('rejected'); };
    document.getElementById('hhCkLearn').onclick = function(){ window.location.href = '/privacy'; };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function(){ setTimeout(show, 1500); });
  } else {
    setTimeout(show, 1500);
  }
})();
