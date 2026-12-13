export async function sendEmail(env, to, subject, html) {
  if (!env.RESEND_API_KEY) return { ok: false, error: 'No API key' };
  try {
    const from = env.RESEND_FROM || 'HairiHosting <feedback@hairiamri.buzz>';
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': 'Bearer ' + env.RESEND_API_KEY,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ from: from, to: [to], subject: subject, html: html })
    });
    const d = await r.json();
    return { ok: r.ok, data: d };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

/* ==================================================================
   Cream paper + deep indigo theme (same as the website).
   Email clients ignore <style> and most web fonts, so everything is
   inline, table-based, and every font has a safe fallback.
   ================================================================== */
const SITE = 'https://hairiamri.buzz';
const C = {
  paper: '#fbf9f6', indigo: '#234386', honey: '#ffc400', orange: '#ed7328',
  sage: '#a2d3a6', ink: '#000000', muted: '#5b5b5b', line: '#e7e1d6',
  red: '#b42318', green: '#2e7d4f'
};
const F = {
  display: "'Bebas Neue',Impact,'Arial Narrow Bold','Helvetica Neue',Arial,sans-serif",
  script: "'Caveat','Segoe Print','Bradley Hand',Georgia,serif",
  body: "'Jost','Helvetica Neue',Helvetica,Arial,sans-serif",
  mono: "'JetBrains Mono',ui-monospace,SFMono-Regular,Menlo,Consolas,monospace"
};

export function esc(v) {
  return String(v == null ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// ---------- building blocks (all return HTML strings) ----------

function eyebrow(text) {
  return '<p style="margin:0 0 10px;font-family:' + F.body + ';font-size:11px;font-weight:500;letter-spacing:0.22em;text-transform:uppercase;color:' + C.indigo + '">' + text + '</p>';
}

function p(html, opts) {
  opts = opts || {};
  return '<p style="margin:0 0 ' + (opts.mb == null ? 16 : opts.mb) + 'px;font-family:' + F.body + ';font-size:' + (opts.size || 15) + 'px;line-height:1.65;color:' + (opts.color || C.ink) + '">' + html + '</p>';
}

function button(href, label) {
  return '<table cellpadding="0" cellspacing="0" border="0" role="presentation" style="margin:4px 0 22px"><tr>' +
    '<td style="background:' + C.indigo + ';border-radius:999px">' +
    '<a href="' + esc(href) + '" style="display:inline-block;padding:14px 30px;font-family:' + F.body + ';font-size:13px;font-weight:600;letter-spacing:0.14em;text-transform:uppercase;color:#ffffff;text-decoration:none;border-radius:999px">' + label + '</a>' +
    '</td></tr></table>';
}

// rows: [[label, value, {mono, strong, color}], ...]  values must already be escaped
function infoBox(rows) {
  return '<table width="100%" cellpadding="0" cellspacing="0" border="0" role="presentation" style="background:' + C.paper + ';border:1px solid ' + C.ink + ';border-radius:8px;margin:0 0 22px">' +
    rows.map(function (r, i) {
      var o = r[2] || {};
      return '<tr><td style="padding:13px 18px;' + (i ? 'border-top:1px dashed ' + C.line + ';' : '') + '">' +
        '<p style="margin:0 0 4px;font-family:' + F.body + ';font-size:10px;font-weight:500;letter-spacing:0.2em;text-transform:uppercase;color:' + C.indigo + '">' + r[0] + '</p>' +
        '<p style="margin:0;font-family:' + (o.mono ? F.mono : F.body) + ';font-size:' + (o.mono ? 13 : 14) + 'px;' + (o.strong ? 'font-weight:600;' : '') + 'color:' + (o.color || C.ink) + ';word-break:break-all;line-height:1.45">' + r[1] + '</p>' +
        '</td></tr>';
    }).join('') + '</table>';
}

// tone: 'info' (orange), 'ok' (sage/green), 'warn' (red)
function note(title, html, tone) {
  var bar = tone === 'ok' ? C.sage : (tone === 'warn' ? C.red : C.orange);
  return '<table width="100%" cellpadding="0" cellspacing="0" border="0" role="presentation" style="margin:0 0 22px"><tr>' +
    '<td style="background:#fffaf0;border-left:4px solid ' + bar + ';border-radius:0 8px 8px 0;padding:14px 18px">' +
    (title ? '<p style="margin:0 0 4px;font-family:' + F.body + ';font-size:13px;font-weight:600;color:' + C.indigo + '">' + title + '</p>' : '') +
    '<p style="margin:0;font-family:' + F.body + ';font-size:13px;line-height:1.6;color:' + C.muted + '">' + html + '</p>' +
    '</td></tr></table>';
}

function linkBox(url) {
  return '<p style="margin:0 0 22px;padding:12px 16px;background:' + C.paper + ';border:1px dashed ' + C.indigo + ';border-radius:8px;font-family:' + F.mono + ';font-size:12px;line-height:1.5;color:' + C.indigo + ';word-break:break-all">' + esc(url) + '</p>';
}

function step(n, title, text) {
  return '<table width="100%" cellpadding="0" cellspacing="0" border="0" role="presentation" style="margin:0 0 16px"><tr>' +
    '<td width="40" valign="top"><div style="width:30px;height:30px;border-radius:50%;background:' + C.honey + ';text-align:center;line-height:30px;font-family:' + F.display + ';font-size:17px;color:' + C.indigo + '">' + n + '</div></td>' +
    '<td valign="top" style="padding-left:10px">' +
      '<p style="margin:0 0 3px;font-family:' + F.body + ';font-size:15px;font-weight:600;color:' + C.indigo + ';line-height:1.4">' + title + '</p>' +
      '<p style="margin:0;font-family:' + F.body + ';font-size:13px;color:' + C.muted + ';line-height:1.6">' + text + '</p>' +
    '</td></tr></table>';
}

function divider() {
  return '<table width="100%" cellpadding="0" cellspacing="0" border="0" role="presentation" style="margin:6px 0 24px"><tr><td style="border-top:2px dotted ' + C.indigo + ';opacity:.35;font-size:0;line-height:0">&nbsp;</td></tr></table>';
}

/**
 * Full email page.
 * o = { preheader, eyebrow, title, script, body, footerNote }
 */
function layout(o) {
  return '<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1.0">' +
    '<meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light">' +
    '<title>' + (o.title || 'HairiHosting') + '</title>' +
    '<link href="https://fonts.googleapis.com/css2?family=Bebas+Neue&family=Caveat:wght@500&family=Jost:wght@400;500;600&display=swap" rel="stylesheet">' +
    '</head>' +
    '<body style="margin:0;padding:0;background:' + C.paper + ';-webkit-font-smoothing:antialiased">' +
    (o.preheader ? '<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all">' + esc(o.preheader) + '</div>' : '') +
    '<table width="100%" cellpadding="0" cellspacing="0" border="0" role="presentation" style="background:' + C.paper + ';padding:36px 14px">' +
    '<tr><td align="center">' +

    // honey accent above the card
    '<table width="100%" cellpadding="0" cellspacing="0" border="0" role="presentation" style="max-width:560px"><tr>' +
      '<td align="right" style="padding:0 18px 0 0;font-size:0;line-height:0">' +
        '<div style="display:inline-block;width:70px;height:14px;background:' + C.honey + ';border-radius:14px 14px 0 0">&nbsp;</div>' +
      '</td></tr></table>' +

    '<table width="100%" cellpadding="0" cellspacing="0" border="0" role="presentation" style="max-width:560px;background:#ffffff;border:1px solid ' + C.ink + ';border-radius:10px">' +

      // header
      '<tr><td style="padding:24px 34px 20px;border-bottom:1px solid ' + C.line + '">' +
        '<table width="100%" cellpadding="0" cellspacing="0" border="0" role="presentation"><tr>' +
          '<td><a href="' + SITE + '" style="text-decoration:none"><img src="' + SITE + '/assets/logoUtama/logoUtama.png" alt="HairiHosting" height="28" style="height:28px;width:auto;display:block;border:0"></a></td>' +
          '<td align="right" style="font-family:' + F.script + ';font-size:18px;color:' + C.indigo + '">build something lovely</td>' +
        '</tr></table>' +
      '</td></tr>' +

      // title block
      '<tr><td style="padding:34px 34px 6px">' +
        (o.eyebrow ? eyebrow(o.eyebrow) : '') +
        '<h1 style="margin:0 0 6px;font-family:' + F.display + ';font-weight:400;font-size:40px;line-height:1.02;letter-spacing:0.02em;text-transform:uppercase;color:' + C.indigo + '">' + o.title + '</h1>' +
        (o.script ? '<p style="margin:0 0 4px;font-family:' + F.script + ';font-size:22px;line-height:1.3;color:' + C.indigo + '">' + o.script + '</p>' : '') +
      '</td></tr>' +

      '<tr><td style="padding:22px 34px 12px">' + o.body + '</td></tr>' +

      // footer
      '<tr><td style="padding:20px 34px 24px;background:' + C.paper + ';border-top:1px solid ' + C.line + ';border-radius:0 0 10px 10px">' +
        p('Questions? Email <a href="mailto:feedback@hairiamri.buzz" style="color:' + C.indigo + ';text-decoration:underline">feedback@hairiamri.buzz</a>.', { size: 12, color: C.muted, mb: 8 }) +
        (o.footerNote ? p(o.footerNote, { size: 11, color: '#9a958c', mb: 8 }) : '') +
        '<p style="margin:0;font-family:' + F.body + ';font-size:11px;letter-spacing:0.16em;text-transform:uppercase;color:' + C.indigo + '">' +
          '<a href="' + SITE + '/dashboard/" style="color:' + C.indigo + ';text-decoration:none">Dashboard</a> &nbsp;&middot;&nbsp; ' +
          '<a href="' + SITE + '/terma" style="color:' + C.indigo + ';text-decoration:none">Terma</a> &nbsp;&middot;&nbsp; ' +
          '<a href="' + SITE + '/privacy" style="color:' + C.indigo + ';text-decoration:none">Privacy</a>' +
        '</p>' +
      '</td></tr>' +

    '</table>' +
    '<p style="margin:16px 0 0;font-family:' + F.body + ';font-size:11px;color:#9a958c">HairiHosting &middot; hairiamri.buzz</p>' +
    '</td></tr></table></body></html>';
}

/* ==================================================================
   Templates
   ================================================================== */

export function welcomeEmail(name, email, tempPassword, plan) {
  const planLabel = plan === 'bisnes' ? 'Bisnes' : (plan === 'pro' ? 'Pro' : (plan === 'monthly' ? 'Monthly' : 'Free'));
  return layout({
    preheader: 'Your HairiHosting account is ready. Sign in to get started.',
    eyebrow: 'New Account',
    title: 'Welcome to HairiHosting',
    script: 'Your account is ready, ' + esc(name) + '.',
    footerNote: 'This email was generated automatically.',
    body:
      p('Let&rsquo;s get your first website live in under 2 minutes. Here are your sign-in details:') +
      infoBox([
        ['Email', esc(email), { mono: true }],
        ['Temporary Password', esc(tempPassword), { mono: true, strong: true }],
        ['Plan', esc(planLabel), { strong: true, color: C.indigo }]
      ]) +
      button(SITE + '/dashboard/', 'Open Dashboard &rarr;') +
      divider() +
      '<p style="margin:0 0 16px;font-family:' + F.display + ';font-size:24px;letter-spacing:0.04em;text-transform:uppercase;color:' + C.indigo + '">Get started in 3 steps</p>' +
      step(1, 'Create your first site', 'Click &ldquo;Create New Site&rdquo; and pick a template, or start from a blank page.') +
      step(2, 'Build it your way', 'Write HTML, CSS and JS in the editor, or upload your own files.') +
      step(3, 'Publish &amp; share', 'Your site goes live instantly at <span style="font-family:' + F.mono + ';font-size:12px;color:' + C.indigo + '">yourname.hairiamri.buzz</span>') +
      note('Prefer the command line?', 'Deploy straight from your terminal with the HairiHosting CLI. <a href="' + SITE + '/cli-docs/" style="color:' + C.orange + ';font-weight:600;text-decoration:none">Read the CLI docs &rarr;</a>') +
      note('Security tip', 'Change your password after your first sign-in, and never share it with anyone.', 'warn')
  });
}

export function loginAlertEmail(name, ip, browser, time) {
  return layout({
    preheader: 'New sign-in to your HairiHosting account.',
    eyebrow: 'Security',
    title: 'New sign-in',
    script: 'Just checking it was you.',
    footerNote: 'You get this email whenever someone signs in to your account.',
    body:
      p('Hi ' + esc(name) + ',') +
      p('We noticed a new sign-in to your HairiHosting account.', { color: C.muted }) +
      infoBox([
        ['Device', esc(browser)],
        ['IP Address', esc(ip || 'Unknown'), { mono: true }],
        ['Time', esc(time)]
      ]) +
      note('Wasn&rsquo;t you?', 'Change your password right away and sign out other devices from the Security page in your dashboard.', 'warn') +
      button(SITE + '/dashboard/', 'Review Account')
  });
}

export function publishEmail(name, siteName, url) {
  return layout({
    preheader: siteName + ' is now live.',
    eyebrow: 'Published',
    title: 'Your site is live!',
    script: 'Go on, show it off.',
    body:
      p('Hi ' + esc(name) + ',') +
      p('Your website <strong style="color:' + C.indigo + '">' + esc(siteName) + '</strong> is now online.', { color: C.muted }) +
      linkBox(url) +
      button(url, 'Visit Site &rarr;')
  });
}

export function testEmail() {
  return layout({
    eyebrow: 'Test',
    title: 'Test Email',
    script: 'Everything looks lovely.',
    body:
      p('This is a test email from HairiHosting.') +
      note('', 'Email delivery is working correctly.', 'ok')
  });
}

export function resetPasswordEmail(name, resetUrl, expiresMinutes) {
  return layout({
    preheader: 'Reset your HairiHosting password.',
    eyebrow: 'Reset Password',
    title: 'Reset your password',
    script: 'It happens to the best of us.',
    footerNote: 'If you did not request this, you can safely ignore this email. Your password will not change.',
    body:
      p('Hi ' + esc(name) + ',') +
      p('We received a request to reset your HairiHosting password. Click the button below to choose a new one.', { color: C.muted }) +
      button(resetUrl, 'Reset Password') +
      p('Or copy this link into your browser:', { size: 13, color: C.muted, mb: 8 }) +
      linkBox(resetUrl) +
      note('', 'This link expires in ' + esc(expiresMinutes) + ' minutes and can only be used once.')
  });
}

export function receiptEmail(name, email, plan, price, invoiceId, expiryDate) {
  const dateStr = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const amount = 'RM ' + Number(price || 0).toFixed(2);
  const planName = String(plan || '').charAt(0).toUpperCase() + String(plan || '').slice(1);
  const cell = 'font-family:' + F.body + ';font-size:13px;color:' + C.muted + ';padding:8px 0';
  const num = 'font-family:' + F.mono + ';font-size:13px;color:' + C.ink + ';padding:8px 0';
  return layout({
    preheader: 'Receipt ' + invoiceId + ' for your HairiHosting purchase.',
    eyebrow: 'Receipt',
    title: 'Payment received',
    script: 'Thank you for choosing HairiHosting.',
    footerNote: 'This is an automatically generated receipt. Please keep it for your records.',
    body:
      '<table width="100%" cellpadding="0" cellspacing="0" border="0" role="presentation" style="margin:0 0 22px"><tr>' +
        '<td valign="top">' +
          '<p style="margin:0 0 4px;font-family:' + F.body + ';font-size:10px;letter-spacing:0.2em;text-transform:uppercase;color:' + C.indigo + '">Billed To</p>' +
          '<p style="margin:0;font-family:' + F.body + ';font-size:14px;font-weight:600;color:' + C.ink + '">' + esc(name) + '</p>' +
          '<p style="margin:0;font-family:' + F.body + ';font-size:13px;color:' + C.muted + '">' + esc(email) + '</p>' +
        '</td>' +
        '<td valign="top" align="right">' +
          '<p style="margin:0 0 4px;font-family:' + F.body + ';font-size:10px;letter-spacing:0.2em;text-transform:uppercase;color:' + C.indigo + '">Invoice No.</p>' +
          '<p style="margin:0 0 10px;font-family:' + F.mono + ';font-size:13px;font-weight:600;color:' + C.ink + '">' + esc(invoiceId) + '</p>' +
          '<p style="margin:0 0 4px;font-family:' + F.body + ';font-size:10px;letter-spacing:0.2em;text-transform:uppercase;color:' + C.indigo + '">Date</p>' +
          '<p style="margin:0;font-family:' + F.body + ';font-size:13px;color:' + C.ink + '">' + esc(dateStr) + '</p>' +
        '</td>' +
      '</tr></table>' +

      '<table width="100%" cellpadding="0" cellspacing="0" border="0" role="presentation" style="background:' + C.paper + ';border:1px solid ' + C.ink + ';border-radius:8px;margin:0 0 18px">' +
        '<tr><td style="padding:12px 18px;border-bottom:1px dashed ' + C.line + ';font-family:' + F.body + ';font-size:10px;letter-spacing:0.2em;text-transform:uppercase;color:' + C.indigo + '">Description</td>' +
            '<td align="right" style="padding:12px 18px;border-bottom:1px dashed ' + C.line + ';font-family:' + F.body + ';font-size:10px;letter-spacing:0.2em;text-transform:uppercase;color:' + C.indigo + '">Amount</td></tr>' +
        '<tr><td style="padding:16px 18px">' +
              '<p style="margin:0 0 3px;font-family:' + F.body + ';font-size:15px;font-weight:600;color:' + C.indigo + '">' + esc(planName) + ' Plan</p>' +
              '<p style="margin:0;font-family:' + F.body + ';font-size:12px;color:' + C.muted + '">Valid until ' + esc(expiryDate) + '</p></td>' +
            '<td align="right" style="padding:16px 18px;font-family:' + F.mono + ';font-size:14px;font-weight:600;color:' + C.ink + '">' + amount + '</td></tr>' +
      '</table>' +

      '<table cellpadding="0" cellspacing="0" border="0" role="presentation" align="right" style="margin:0 0 22px">' +
        '<tr><td align="right" style="' + cell + '">Subtotal</td><td width="110" align="right" style="' + num + '">' + amount + '</td></tr>' +
        '<tr><td align="right" style="' + cell + ';border-bottom:1px solid ' + C.line + '">Tax</td><td align="right" style="' + num + ';border-bottom:1px solid ' + C.line + '">RM 0.00</td></tr>' +
        '<tr><td align="right" style="padding:12px 0 0;font-family:' + F.display + ';font-size:22px;letter-spacing:0.04em;text-transform:uppercase;color:' + C.indigo + '">Total Paid</td>' +
            '<td align="right" style="padding:12px 0 0;font-family:' + F.mono + ';font-size:17px;font-weight:700;color:' + C.green + '">' + amount + '</td></tr>' +
      '</table>' +
      '<div style="clear:both;height:0;line-height:0;font-size:0">&nbsp;</div>' +
      note('', '<strong style="color:' + C.green + '">&#10003; Payment successful.</strong> Your plan is active.', 'ok')
  });
}

// Wraps admin-written HTML (Send Email page) in the same layout.
export function customEmail(subject, contentHtml) {
  return layout({
    preheader: subject,
    eyebrow: 'HairiHosting',
    title: esc(subject),
    body: contentHtml,
    footerNote: 'This email was sent by the HairiHosting team.'
  });
}

// Sign-up email verification code (hidden register page).
export function verificationCodeEmail(name, code, expiresMinutes) {
  var digits = String(code).split('').map(function (d) {
    return '<td style="padding:0 4px"><div style="width:42px;height:54px;line-height:54px;text-align:center;background:' + C.paper + ';border:1px solid ' + C.ink + ';border-radius:8px;font-family:' + F.mono + ';font-size:26px;font-weight:600;color:' + C.indigo + '">' + esc(d) + '</div></td>';
  }).join('');
  return layout({
    preheader: 'Your HairiHosting verification code is ' + code,
    eyebrow: 'Verify Email',
    title: 'Your verification code',
    script: 'Almost there, ' + esc(name) + '.',
    footerNote: 'If you did not try to create a HairiHosting account, you can safely ignore this email.',
    body:
      p('Enter this code on the sign-up page to confirm your email address:') +
      '<table cellpadding="0" cellspacing="0" border="0" role="presentation" style="margin:4px 0 22px"><tr>' + digits + '</tr></table>' +
      note('', 'This code expires in ' + esc(expiresMinutes) + ' minutes. Never share it with anyone &mdash; HairiHosting staff will never ask for it.')
  });
}
