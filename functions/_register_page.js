// HTML for the hidden /h/h/register page. Kept inside Functions (not a static file) so it
// cannot be opened directly while signups are switched off.
export const REGISTER_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"><script src="/assets/hh-preloader.js"></script>
<meta name="viewport" content="width=device-width,initial-scale=1.0">
<title>Create Account — HairiHosting</title>
<meta name="robots" content="noindex, nofollow">
<link rel="icon" type="image/png" href="/favicon.png">
<meta name="theme-color" content="#fbf9f6">
<link rel="stylesheet" href="/assets/hh-theme.css">
<style>
*{margin:0;padding:0;box-sizing:border-box}
body{min-height:100vh;display:flex;align-items:center;justify-content:center;padding:48px 20px}
.card{width:100%;max-width:440px;background:#fff;border-radius:8px;box-shadow:var(--t-shadow-lg);padding:40px;position:relative}
.card::before{content:'';position:absolute;right:-46px;top:-40px;width:150px;height:130px;background:var(--t-blob) no-repeat center/contain;z-index:-1;transform:rotate(14deg)}
.card::after{content:'';position:absolute;left:-40px;bottom:-34px;width:120px;height:110px;background:var(--t-blob-sage) no-repeat center/contain;z-index:-1}
.logo{display:block;width:auto;height:40px;margin:0 auto 22px}
.eyebrow{text-align:center;margin-bottom:10px}
h1{text-align:center;font-size:44px;margin-bottom:6px}
.sub{text-align:center;font-size:23px;line-height:1.2;margin-bottom:24px;text-wrap:balance}
.field{margin-bottom:14px}
.btn{width:100%;margin-top:8px}
.btn:disabled{opacity:.5;cursor:not-allowed}
.alert{padding:12px 16px;border-radius:8px;font-size:13.5px;line-height:1.5;margin-bottom:16px;display:none;border-left:4px solid}
.alert.error{background:#fdf0ef;border-color:var(--t-red);color:var(--t-red);display:block}
.alert.success{background:#eef7ef;border-color:var(--t-sage);color:var(--t-green);display:block}
.hint{font-size:12px;color:var(--t-muted);margin-top:6px}
.pw{position:relative}
.pw .input{padding-right:64px}
.pw-toggle{position:absolute;right:10px;top:50%;transform:translateY(-50%);background:none;border:none;font-family:var(--t-label);font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:var(--t-indigo);cursor:pointer;padding:6px}
.ts{margin:4px 0 12px;display:flex;justify-content:center;min-height:65px}
.code{font-family:var(--t-mono);font-size:30px;letter-spacing:.5em;text-align:center;padding-left:.5em}
.sent-to{text-wrap:balance;text-align:center;font-size:14px;color:var(--t-muted);margin-bottom:18px;line-height:1.5}
.sent-to b{color:var(--t-indigo);word-break:break-all}
.row-links{display:flex;justify-content:space-between;gap:12px;margin-top:16px;flex-wrap:wrap}
.linkbtn{background:none;border:none;font-family:var(--t-label);font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:var(--t-indigo);cursor:pointer;padding:4px 0}
.linkbtn:hover:not(:disabled){color:var(--t-orange)}
.linkbtn:disabled{opacity:.45;cursor:not-allowed}
.back{text-align:center;margin-top:22px;display:flex;justify-content:center;gap:16px;flex-wrap:wrap}
.back a{font-family:var(--t-label);font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:var(--t-indigo);text-decoration:none}
.back a:hover{color:var(--t-orange)}
.terms{font-size:12px;color:var(--t-muted);text-align:center;margin-top:12px;line-height:1.5}
.terms a{color:var(--t-indigo)}
.spinner{width:14px;height:14px;border:2px solid rgba(255,255,255,.3);border-top-color:#fff;border-radius:50%;animation:spin .7s linear infinite;display:inline-block;vertical-align:-2px;margin-right:6px}
@keyframes spin{to{transform:rotate(360deg)}}
.step{display:none}.step.show{display:block}
@media(max-width:480px){.card{padding:28px 22px}h1{font-size:36px}.code{font-size:24px;letter-spacing:.35em;padding-left:.35em}}
</style>
<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>
</head>
<body class="t-deco">
<div class="card">
  <img class="logo" src="/assets/logoUtama/logoUtama.png" alt="HairiHosting">
  <div class="alert" id="alert" role="alert"></div>

  <div class="step show" id="step1">
    <div class="eyebrow t-eyebrow">New Account</div>
    <h1 class="t-title">Create Account</h1>
    <p class="sub t-script">Join us and start building something lovely.</p>
    <form id="f1" novalidate>
      <div class="field">
        <label class="label t-label" for="name">Full Name</label>
        <input type="text" class="input t-input" id="name" autocomplete="name" maxlength="60" placeholder="Your name">
      </div>
      <div class="field">
        <label class="label t-label" for="email">Email</label>
        <input type="email" class="input t-input" id="email" autocomplete="email" maxlength="254" placeholder="you@example.com" spellcheck="false">
      </div>
      <div class="field">
        <label class="label t-label" for="pw">Password</label>
        <div class="pw"><input type="password" class="input t-input" id="pw" autocomplete="new-password" maxlength="128" placeholder="At least 8 characters"><button type="button" class="pw-toggle" data-pw="pw">Show</button></div>
      </div>
      <div class="field">
        <label class="label t-label" for="pw2">Confirm Password</label>
        <div class="pw"><input type="password" class="input t-input" id="pw2" autocomplete="new-password" maxlength="128" placeholder="Type it again"><button type="button" class="pw-toggle" data-pw="pw2">Show</button></div>
      </div>
      <div class="ts"><div class="cf-turnstile" data-sitekey="0x4AAAAAAFXYkp4-x-R1aMji" data-theme="light"></div></div>
      <button type="submit" class="btn t-btn" id="b1">Send Verification Code</button>
      <p class="terms">By creating an account you agree to our <a href="/terma">Terms</a> and <a href="/privacy">Privacy Policy</a>.</p>
    </form>
  </div>

  <div class="step" id="step2">
    <div class="eyebrow t-eyebrow">Verify Email</div>
    <h1 class="t-title">Check Your Email</h1>
    <p class="sent-to">We sent a 6-digit code to<br><b id="sentTo">-</b></p>
    <form id="f2" novalidate>
      <div class="field">
        <label class="label t-label" for="code">Verification Code</label>
        <input type="text" class="input t-input code" id="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="000000">
        <div class="hint">The code expires in 10 minutes. Check your spam folder if you can't find it.</div>
      </div>
      <button type="submit" class="btn t-btn" id="b2">Verify &amp; Create Account</button>
    </form>
    <div class="row-links">
      <button type="button" class="linkbtn" id="back">← Change email</button>
      <button type="button" class="linkbtn" id="resend" disabled>Resend code</button>
    </div>
  </div>

  <div class="back"><a href="/">Already have an account? Sign in</a></div>
</div>

<script>
(function(){
  var $ = function(id){ return document.getElementById(id); };
  var alertEl = $('alert');
  var state = { email: '', name: '', password: '' };
  var timer = null;

  function showAlert(msg, type){ alertEl.className = 'alert ' + (type || 'error'); alertEl.textContent = msg; }
  function clearAlert(){ alertEl.className = 'alert'; alertEl.textContent = ''; }
  function busy(btn, on, label){ btn.disabled = on; btn.innerHTML = on ? '<span class="spinner"></span>' + label : label; }
  function tsToken(){ var el = document.querySelector('[name="cf-turnstile-response"]'); return el ? el.value : ''; }
  function tsReset(){ if (window.turnstile) try { turnstile.reset(); } catch(e) {} }
  function go(step){ $('step1').className = 'step' + (step === 1 ? ' show' : ''); $('step2').className = 'step' + (step === 2 ? ' show' : ''); }

  async function post(url, data){
    var opts = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) };
    var r = window.HHLoader && HHLoader.fetch ? await HHLoader.fetch(url, opts) : await fetch(url, opts);
    var d = await r.json().catch(function(){ return { ok: false, error: 'Unexpected server response' }; });
    d._status = r.status;
    return d;
  }

  function startCooldown(sec){
    var b = $('resend'); clearInterval(timer);
    var left = sec || 60;
    b.disabled = true; b.textContent = 'Resend in ' + left + 's';
    timer = setInterval(function(){
      left--;
      if (left <= 0){ clearInterval(timer); b.disabled = false; b.textContent = 'Resend code'; }
      else b.textContent = 'Resend in ' + left + 's';
    }, 1000);
  }

  document.querySelectorAll('[data-pw]').forEach(function(t){
    t.onclick = function(){ var i = $(t.getAttribute('data-pw')); var show = i.type === 'password'; i.type = show ? 'text' : 'password'; t.textContent = show ? 'Hide' : 'Show'; };
  });

  $('f1').onsubmit = async function(e){
    e.preventDefault(); clearAlert();
    var name = $('name').value.trim(), email = $('email').value.trim().toLowerCase(), pw = $('pw').value, pw2 = $('pw2').value;
    if (!name) return showAlert('Please enter your name');
    if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]{2,}$/.test(email)) return showAlert('Please enter a valid email address');
    if (pw.length < 8) return showAlert('Password must be at least 8 characters');
    if (pw !== pw2) return showAlert('Passwords do not match');
    var ts = tsToken();
    if (!ts) return showAlert('Please complete the captcha');
    var b = $('b1'); busy(b, true, 'Sending code...');
    try {
      var d = await post('/api/register/send-code', { name: name, email: email, turnstile_token: ts });
      if (d.ok){
        state = { email: email, name: name, password: pw };
        $('sentTo').textContent = email;
        go(2); $('code').value = ''; $('code').focus();
        showAlert('Code sent! Check your inbox.', 'success');
        startCooldown(d.resend_after || 60);
      } else {
        showAlert(d.error || 'Something went wrong');
        if (d.retry_after){ state = { email: email, name: name, password: pw }; }
      }
    } catch(err){ showAlert('Connection error. Please try again.'); }
    tsReset(); busy(b, false, 'Send Verification Code');
  };

  $('code').addEventListener('input', function(){ this.value = this.value.replace(/\\D/g, '').slice(0, 6); if (this.value.length === 6) $('f2').requestSubmit ? $('f2').requestSubmit() : null; });

  $('f2').onsubmit = async function(e){
    e.preventDefault(); clearAlert();
    var code = $('code').value.trim();
    if (code.length !== 6) return showAlert('Enter the 6-digit code from your email');
    var b = $('b2'); if (b.disabled) return; busy(b, true, 'Creating account...');
    try {
      var d = await post('/api/register/verify', { email: state.email, code: code, name: state.name, password: state.password });
      if (d.ok){
        state.password = '';
        showAlert('Account created! Taking you to your dashboard...', 'success');
        setTimeout(function(){ location.href = d.redirect || '/dashboard/'; }, 700);
        return;
      }
      showAlert(d.error || 'Verification failed');
      if (d.code === 'NEW_CODE_NEEDED'){ clearInterval(timer); $('resend').disabled = false; $('resend').textContent = 'Resend code'; }
      $('code').select();
    } catch(err){ showAlert('Connection error. Please try again.'); }
    busy(b, false, 'Verify &amp; Create Account');
  };

  $('resend').onclick = async function(){
    clearAlert();
    var b = this; b.disabled = true; b.textContent = 'Sending...';
    try {
      var d = await post('/api/register/send-code', { name: state.name, email: state.email });
      if (d.ok){ showAlert('A new code has been sent.', 'success'); startCooldown(d.resend_after || 60); return; }
      showAlert(d.error || 'Could not resend the code');
      if (d.retry_after) return startCooldown(d.retry_after);
    } catch(err){ showAlert('Connection error. Please try again.'); }
    b.disabled = false; b.textContent = 'Resend code';
  };

  $('back').onclick = function(){ clearInterval(timer); clearAlert(); state.password = ''; $('pw').value = ''; $('pw2').value = ''; go(1); tsReset(); };
})();
</script>
<script src="/assets/hh-common.js?v=20261213"></script>
</body>
</html>`;
