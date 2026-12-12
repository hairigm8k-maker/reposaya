/* Google AdSense loader.
   Loads adsbygoogle.js only after the visitor accepts cookies (hh_cookie_consent = 'accepted').
   Ad placement is handled by AdSense Auto ads: turn it on in the AdSense dashboard.
   Include this only on public content pages (not login / forms / dashboard). */
(function () {
  var CLIENT = 'ca-pub-2213918728499241';

  function load() {
    if (window.__hhAdsLoaded) return;
    window.__hhAdsLoaded = true;
    var s = document.createElement('script');
    s.async = true;
    s.crossOrigin = 'anonymous';
    s.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + CLIENT;
    document.head.appendChild(s);
  }

  var choice = null;
  try { choice = localStorage.getItem('hh_cookie_consent'); } catch (e) {}

  if (choice === 'accepted') {
    load();
  } else if (choice !== 'rejected') {
    window.addEventListener('hh:consent', function (e) {
      if (e && e.detail === 'accepted') load();
    });
  }
})();
