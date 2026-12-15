var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

var escapeHtml = /* @__PURE__ */ __name((s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]), "escapeHtml");
var noticePage = /* @__PURE__ */ __name((status, eyebrow, title, msg, extraHeaders) => {
  const html = '<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><meta name="robots" content="noindex"><title>' + escapeHtml(title) + '</title><style>*{margin:0;padding:0;box-sizing:border-box}body{min-height:100vh;display:flex;align-items:center;justify-content:center;padding:32px 24px;text-align:center;background:#fbf9f6;color:#16213f;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}.wrap{max-width:520px}.eyebrow{font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:#ed7328;font-weight:600;margin-bottom:10px}h1{font-size:30px;line-height:1.2;margin-bottom:14px}p{font-size:15px;color:#5b5b5b;line-height:1.65}.by{margin-top:28px;font-size:12.5px;color:#8a8a8a}.by a{color:#234386;text-decoration:none}</style></head><body><div class="wrap"><div class="eyebrow">' + escapeHtml(eyebrow) + '</div><h1>' + escapeHtml(title) + '</h1><p>' + escapeHtml(msg) + '</p><p class="by">Hosted on <a href="https://hairiamri.buzz/">HairiHosting</a></p></div></body></html>';
  return new Response(html, { status, headers: Object.assign({ "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" }, extraHeaders || {}) });
}, "noticePage");
var parseDbDate = /* @__PURE__ */ __name((v) => {
  if (!v) return NaN;
  let t = String(v).trim();
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2})?$/.test(t)) t = t.replace(" ", "T") + "Z";
  return Date.parse(t);
}, "parseDbDate");
// Same rule as functions/_plan.js: paid/student plan past expiry + grace days.
var ownerLocked = /* @__PURE__ */ __name((site, graceDays) => {
  if (!site || site.owner_role !== "user" || !site.owner_plan || site.owner_plan === "free") return false;
  const exp = parseDbDate(site.owner_exp);
  if (isNaN(exp)) return false;
  return Date.now() >= exp + graceDays * 86400000;
}, "ownerLocked");
var maintenancePage = /* @__PURE__ */ __name((note) => {
  const msg = escapeHtml(note || "This website is temporarily unavailable while we carry out scheduled maintenance. Please check back in a few minutes.");
  const html = '<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><meta name="robots" content="noindex"><title>Under Maintenance</title><style>*{margin:0;padding:0;box-sizing:border-box}body{min-height:100vh;display:flex;align-items:center;justify-content:center;padding:32px 24px;text-align:center;background:#fbf9f6;color:#16213f;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}.wrap{max-width:520px}.icon{width:76px;height:76px;margin:0 auto 24px;border-radius:50%;background:#efeaf7;display:flex;align-items:center;justify-content:center}.icon svg{width:34px;height:34px;stroke:#234386;fill:none;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}.eyebrow{font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:#ed7328;font-weight:600;margin-bottom:10px}h1{font-size:30px;line-height:1.2;margin-bottom:14px}p{font-size:15px;color:#5b5b5b;line-height:1.65}.by{margin-top:28px;font-size:12.5px;color:#8a8a8a}.by a{color:#234386;text-decoration:none}</style></head><body><div class="wrap"><div class="icon"><svg viewBox="0 0 24 24"><path d="M14.7 6.3a1 1 0 000 1.4l1.6 1.6a1 1 0 001.4 0l3.77-3.77a6 6 0 01-7.94 7.94l-6.91 6.91a2.12 2.12 0 01-3-3l6.91-6.91a6 6 0 017.94-7.94l-3.76 3.76z"/></svg></div><div class="eyebrow">Maintenance</div><h1>We\'ll be back soon</h1><p>' + msg + '</p><p class="by">Hosted on <a href="https://hairiamri.buzz/">HairiHosting</a></p></div></body></html>';
  return new Response(html, { status: 503, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Retry-After": "300", "X-Robots-Tag": "noindex" } });
}, "maintenancePage");

// Settings change rarely: keep them in this isolate for 15 s instead of
// querying D1 on every page view (a maintenance switch lands within 15 s).
var settingsCache = { at: 0, on: false, note: "", grace: 7 };
var SETTINGS_TTL_MS = 15000;
var loadSettings = /* @__PURE__ */ __name(async (env) => {
  if (Date.now() - settingsCache.at < SETTINGS_TTL_MS) return settingsCache;
  const next = { at: Date.now(), on: false, note: "", grace: 7 };
  try {
    const { results } = await env.DB.prepare("SELECT key, value FROM global_settings WHERE key IN ('maintenance_sites', 'maintenance_message', 'expiry_grace_days')").all();
    (results || []).forEach(function (r) {
      if (r.key === "maintenance_sites") next.on = r.value === "on";
      else if (r.key === "maintenance_message") next.note = String(r.value || "").slice(0, 300);
      else if (r.key === "expiry_grace_days") { const n = parseInt(r.value, 10); if (!isNaN(n) && n >= 0 && n <= 365) next.grace = n; }
    });
  } catch (e) {}
  settingsCache = next;
  return next;
}, "loadSettings");

// Edge cache for published pages and files. A normal visit is served from the
// Cloudflare cache; a reload (Cache-Control: no-cache / max-age=0) always goes
// to D1, so an owner who just published only needs to refresh.
var HTML_TTL = 60;    // seconds
var FILE_TTL = 300;   // seconds
var wantsFresh = /* @__PURE__ */ __name((request) => {
  const cc = (request.headers.get("Cache-Control") || "").toLowerCase();
  return cc.indexOf("no-cache") >= 0 || cc.indexOf("max-age=0") >= 0 || (request.headers.get("Pragma") || "").toLowerCase() === "no-cache";
}, "wantsFresh");
var cacheable = /* @__PURE__ */ __name((body, contentType, ttl) => {
  return new Response(body, { headers: { "Content-Type": contentType, "Cache-Control": "public, max-age=" + ttl, "X-HH-Cache": "MISS" } });
}, "cacheable");
var toVisitor = /* @__PURE__ */ __name((res, isHtml, hit) => {
  const out = new Response(res.body, res);
  // browsers re-check HTML every time (edge cache still applies); files may sit in the browser
  out.headers.set("Cache-Control", isHtml ? "public, max-age=0, must-revalidate" : "public, max-age=" + FILE_TTL);
  out.headers.set("X-HH-Cache", hit ? "HIT" : "MISS");
  return out;
}, "toVisitor");

var index_default = {
  async fetch(request, env, ctx) {
    try {
      const url = new URL(request.url);
      const host = url.hostname;
      const parts = host.split(".");
      const path = url.pathname;

      // 1. Maintenance Check (Admin Panel > Settings > "Published sites")
      // Uses maintenance_sites, separate from maintenance_mode (main website).
      const settings = await loadSettings(env);
      if (settings.on) return maintenancePage(settings.note);
      const graceDays = settings.grace;

      // 2. Edge cache (GET only, skipped on reload)
      const useCache = (request.method === "GET" || request.method === "HEAD") && typeof caches !== "undefined";
      const cacheKey = new Request(url.origin + url.pathname + url.search, { method: "GET" });
      const isFilePath = path !== "/" && path.indexOf(".") > 0;
      if (useCache && !wantsFresh(request)) {
        const hit = await caches.default.match(cacheKey);
        if (hit) return toVisitor(hit, (hit.headers.get("Content-Type") || "").indexOf("text/html") === 0, true);
      }

      // 3. Custom Domain / Subdomain Lookup
      let site = null;
      let subdomain = null;

      if (host.indexOf("hairiamri.buzz") < 0 && host.indexOf("workers.dev") < 0) {
        site = await env.DB.prepare("SELECT d.domain, d.site_id, s.id, s.html, s.css, s.js, s.status, s.subdomain, u.role AS owner_role, u.plan AS owner_plan, u.plan_expires_at AS owner_exp FROM custom_domains d JOIN sites s ON s.id = d.site_id LEFT JOIN users u ON u.id = s.user_id WHERE d.domain = ? AND d.verified = 1").bind(host).first();
      }

      if (site) {
        subdomain = site.subdomain;
      } else {
        subdomain = parts[0];
        if (!subdomain || subdomain === "www") {
          return noticePage(404, "Not found", "No website here", "This address doesn't point to a website. Check the link and try again.");
        }
        site = await env.DB.prepare("SELECT s.id, s.name, s.subdomain, s.html, s.css, s.js, s.status, u.role AS owner_role, u.plan AS owner_plan, u.plan_expires_at AS owner_exp FROM sites s LEFT JOIN users u ON u.id = s.user_id WHERE s.subdomain = ?").bind(subdomain).first();
      }

      if (!site) {
        return noticePage(404, "Not found", "Website not found", "There's no website at " + host + " yet. Check the spelling, or create one on HairiHosting.");
      }
      if (site.status !== "live") {
        return noticePage(404, "Not published", "This site isn't live yet", "The owner hasn't published this website. If it's yours, open it in your HairiHosting dashboard and press Publish.");
      }
      if (ownerLocked(site, graceDays)) {
        return noticePage(402, "Paused", "This site is paused", "This website is temporarily offline because its hosting plan has ended. If this is your site, sign in to HairiHosting to renew it.");
      }

      // 4. File Serving
      if (isFilePath) {
        const filename = path.substring(1).split("/").pop();
        try {
          const file = await env.DB.prepare("SELECT mime_type, data FROM files WHERE site_id = ? AND filename = ?").bind(site.id, filename).first();
          if (file) {
            const binary = atob(file.data);
            const bytes = new Uint8Array(binary.length);
            for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
            const res = cacheable(bytes, file.mime_type || "application/octet-stream", FILE_TTL);
            if (useCache && ctx && ctx.waitUntil) ctx.waitUntil(caches.default.put(cacheKey, res.clone()));
            return toVisitor(res, false, false);
          }
        } catch (e) {}
      }

      // 5. Build Page
      let finalHtml = site.html || "<h1>Site</h1>";
      if (site.css) finalHtml = "<style>" + site.css + "</style>" + finalHtml;
      if (site.js) finalHtml = finalHtml + "<script>" + site.js + "<\/script>";

      const page = cacheable(finalHtml, "text/html; charset=utf-8", HTML_TTL);
      if (useCache && ctx && ctx.waitUntil) ctx.waitUntil(caches.default.put(cacheKey, page.clone()));
      return toVisitor(page, true, false);

    } catch (error) {
      console.error("sitehost-router error", error && error.stack || error);
      return noticePage(500, "Error", "Something went wrong", "We couldn't load this website right now. Please try again in a moment.");
    }
  }
};

export { index_default as default };
