var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

var escapeHtml = /* @__PURE__ */ __name((s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]), "escapeHtml");
var maintenancePage = /* @__PURE__ */ __name((note) => {
  const msg = escapeHtml(note || "This website is temporarily unavailable while we carry out scheduled maintenance. Please check back in a few minutes.");
  const html = '<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><meta name="robots" content="noindex"><title>Under Maintenance</title><style>*{margin:0;padding:0;box-sizing:border-box}body{min-height:100vh;display:flex;align-items:center;justify-content:center;padding:32px 24px;text-align:center;background:#fbf9f6;color:#16213f;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}.wrap{max-width:520px}.icon{width:76px;height:76px;margin:0 auto 24px;border-radius:50%;background:#efeaf7;display:flex;align-items:center;justify-content:center}.icon svg{width:34px;height:34px;stroke:#234386;fill:none;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}.eyebrow{font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:#ed7328;font-weight:600;margin-bottom:10px}h1{font-size:30px;line-height:1.2;margin-bottom:14px}p{font-size:15px;color:#5b5b5b;line-height:1.65}.by{margin-top:28px;font-size:12.5px;color:#8a8a8a}.by a{color:#234386;text-decoration:none}</style></head><body><div class="wrap"><div class="icon"><svg viewBox="0 0 24 24"><path d="M14.7 6.3a1 1 0 000 1.4l1.6 1.6a1 1 0 001.4 0l3.77-3.77a6 6 0 01-7.94 7.94l-6.91 6.91a2.12 2.12 0 01-3-3l6.91-6.91a6 6 0 017.94-7.94l-3.76 3.76z"/></svg></div><div class="eyebrow">Maintenance</div><h1>We\'ll be back soon</h1><p>' + msg + '</p><p class="by">Hosted on <a href="https://hairiamri.buzz/">HairiHosting</a></p></div></body></html>';
  return new Response(html, { status: 503, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Retry-After": "300", "X-Robots-Tag": "noindex" } });
}, "maintenancePage");

var index_default = {
  async fetch(request, env) {
    try {
      const url = new URL(request.url);
      const host = url.hostname;
      const parts = host.split(".");
      const path = url.pathname;

      // 1. Maintenance Check (Admin Panel > Settings > "Published sites")
      // Uses maintenance_sites, separate from maintenance_mode (main website).
      try {
        const { results } = await env.DB.prepare("SELECT key, value FROM global_settings WHERE key IN ('maintenance_sites', 'maintenance_message')").all();
        let on = false, note = "";
        (results || []).forEach(function (r) {
          if (r.key === "maintenance_sites") on = r.value === "on";
          else if (r.key === "maintenance_message") note = String(r.value || "").slice(0, 300);
        });
        if (on) return maintenancePage(note);
      } catch (e) {}

      // 2. Custom Domain / Subdomain Lookup
      let site = null;
      let subdomain = null;
      
      if (host.indexOf("hairiamri.buzz") < 0 && host.indexOf("workers.dev") < 0) {
        site = await env.DB.prepare("SELECT d.domain, d.site_id, s.id, s.html, s.css, s.js, s.status, s.subdomain FROM custom_domains d JOIN sites s ON s.id = d.site_id WHERE d.domain = ? AND d.verified = 1").bind(host).first();
      }

      if (site) {
        subdomain = site.subdomain;
      } else {
        subdomain = parts[0];
        if (!subdomain || subdomain === "www") return new Response("Invalid subdomain", { status: 400 });
        site = await env.DB.prepare("SELECT id, name, subdomain, html, css, js, status FROM sites WHERE subdomain = ?").bind(subdomain).first();
      }

      if (!site) return new Response("Website tidak dijumpai", { status: 404 });
      if (site.status !== "live") return new Response("Website belum publish", { status: 403 });

      // 3. File Serving
      if (path !== "/" && path.indexOf(".") > 0) {
        const filename = path.substring(1).split("/").pop();
        try {
          const file = await env.DB.prepare("SELECT mime_type, data FROM files WHERE site_id = ? AND filename = ?").bind(site.id, filename).first();
          if (file) {
            const binary = atob(file.data);
            const bytes = new Uint8Array(binary.length);
            for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
            return new Response(bytes, { headers: { "Content-Type": file.mime_type } });
          }
        } catch (e) {}
      }

      // 4. Build Page
      let finalHtml = site.html || "<h1>Site</h1>";
      if (site.css) finalHtml = "<style>" + site.css + "</style>" + finalHtml;
      if (site.js) finalHtml = finalHtml + "<script>" + site.js + "<\/script>";

      return new Response(finalHtml, { headers: { "Content-Type": "text/html; charset=utf-8" } });

    } catch (error) {
      return new Response("Error: " + error.message, { status: 500 });
    }
  }
};

export { index_default as default };
