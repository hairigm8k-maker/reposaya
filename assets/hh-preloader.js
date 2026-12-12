/* HairiHosting preloader.
   Load it synchronously as early as possible in <head>:
     <script src="/assets/hh-preloader.js"></script>
   - Full-screen overlay until window "load" (min 600ms, max 8s), then fades out in 0.4s.
   - window.HHLoader.show() / .hide() for a small (120px) loader while waiting on the server.
   The SVG carries its own animation; it is used untouched through an <img>. */
(function () {
  'use strict';
  if (window.HHLoader) return;

  var SRC = '/assets/loading-hairiamri.svg';
  var MIN_MS = 600, MAX_MS = 8000, FADE_MS = 400;
  var start = Date.now();

  var css =
    '#hh-preloader,.hh-mini-loader{position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;transition:opacity ' + FADE_MS + 'ms ease}' +
    '#hh-preloader{background:#FAF8F4}' +
    '#hh-preloader img{width:170px;height:auto;display:block}' +
    '@media(min-width:768px){#hh-preloader img{width:200px}}' +
    '#hh-preloader.hh-out,.hh-mini-loader.hh-out{opacity:0;pointer-events:none}' +
    '.hh-mini-loader{background:rgba(250,248,244,.72);opacity:0}' +
    '.hh-mini-loader.hh-in{opacity:1}' +
    '.hh-mini-loader img{width:120px;height:auto;display:block}';

  var style = document.createElement('style');
  style.id = 'hh-preloader-style';
  style.textContent = css;
  (document.head || document.documentElement).appendChild(style);

  function makeOverlay(id, cls) {
    var el = document.createElement('div');
    if (id) el.id = id;
    if (cls) el.className = cls;
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    var img = document.createElement('img');
    img.src = SRC;
    img.alt = 'Loading...';
    el.appendChild(img);
    return el;
  }

  // ---------- full-page preloader ----------
  // Appended to <html> so it shows even before <body> exists.
  var overlay = makeOverlay('hh-preloader');
  document.documentElement.appendChild(overlay);

  var done = false;
  function remove() {
    if (done) return;
    done = true;
    overlay.classList.add('hh-out');
    setTimeout(function () { if (overlay.parentNode) overlay.parentNode.removeChild(overlay); }, FADE_MS + 50);
  }
  function onLoad() {
    setTimeout(remove, Math.max(0, MIN_MS - (Date.now() - start)));
  }
  if (document.readyState === 'complete') onLoad();
  else window.addEventListener('load', onLoad);
  setTimeout(remove, MAX_MS);

  // ---------- small loader for server waits ----------
  var mini = null, depth = 0, hideTimer = null;
  window.HHLoader = {
    show: function () {
      depth++;
      clearTimeout(hideTimer);
      if (!mini) {
        mini = makeOverlay(null, 'hh-mini-loader');
        (document.body || document.documentElement).appendChild(mini);
        void mini.offsetWidth; // let the fade-in run
      }
      mini.classList.remove('hh-out');
      mini.classList.add('hh-in');
    },
    hide: function () {
      depth = Math.max(0, depth - 1);
      if (depth || !mini) return;
      var el = mini;
      el.classList.remove('hh-in');
      el.classList.add('hh-out');
      hideTimer = setTimeout(function () {
        if (el.parentNode) el.parentNode.removeChild(el);
        if (mini === el) mini = null;
      }, FADE_MS);
    },
    // Runs fn (returning a promise) with the small loader shown.
    wrap: function (fn) {
      var self = this;
      self.show();
      return Promise.resolve().then(fn).then(
        function (v) { self.hide(); return v; },
        function (e) { self.hide(); throw e; }
      );
    },
    // fetch() with the small loader shown until the response arrives.
    fetch: function (url, opts) {
      return this.wrap(function () { return fetch(url, opts); });
    }
  };
})();
