import * as THREE from 'three';
import { BIKES as BASE_BIKES, DIFFS, TRACK_LEN, LOCATIONS, BANNERS, RIDERS as BASE_RIDERS, MUSIC, PRICES } from './config.js';
import { createWorld } from './scene.js';
import { BikeVisual, preloadGLB } from './bike.js';
import { Rider, loadRiderGLTF } from './rider.js';
import { createRacer, step } from './physics.js';
import { LIGHT_K, GREEN_K, drive, tapeDriver, tapeRecorder } from './sim.js';
import { connectLive, shareLink, share, whatsapp } from './live.js';
import { createAI, updateAI } from './ai.js';
import { FX } from './fx.js';
import { EngineAudio } from './audio.js';
import { soundOf } from './sounds.js';
import { applySetup, cleanSetup, PARTS, PART_IDS, TUNES, TUNE_IDS, MAX_LVL, partPrice } from './tune.js';
import { loadBanners, loadBannerUrls, loadManifest } from './assets.js';
import { api, catalogBikes, catalogRiders, catalogBanners } from './api.js';
import { createGarage } from './garage.js';
import { KINGS, careerOf, kingTape, kingSetup, kingBikeId } from './career.js';

{
  const $ = (id) => document.getElementById(id);
  const LANE_P = 1.6, LANE_A = -1.6, AI_COLOR = 0xf0f0f0, DT = 1 / 120;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const store = {
    get(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
  };

  const world = createWorld($('stage'));
  const { scene, camera } = world;
  const fx = new FX(scene);
  const audio = new EngineAudio();
  let garage = null;

  // ---------- content: built-in + added from Admin ----------
  let BIKES = BASE_BIKES.map((b) => ({ ...b, price: PRICES.bike[b.id] ?? 0 }));
  let RIDERS = BASE_RIDERS.map((r) => ({ ...r, price: PRICES.rider[r.id] ?? 0 }));
  let catalog = [];
  const bikeById = (id) => BIKES.find((b) => b.id === id) || BIKES[0];
  const riderById = (id) => RIDERS.find((r) => r.id === id) || RIDERS[0];

  // ---------- player (server, or local when offline) ----------
  let player = null;
  const owns = (kind, id) => !!player && player.owned.includes(kind + ':' + id);
  const ownedBikes = () => BIKES.filter((b) => owns('bike', b.id));

  const settings = Object.assign({ music: true, sfx: true, quality: 'auto', diff: 1, bike: 'kapcai110', rider: 'drag', loc: 1 }, store.get('gaspol-settings', {}));
  if (typeof settings.bike === 'number') settings.bike = (BASE_BIKES[settings.bike] || BASE_BIKES[0]).id;
  if (typeof settings.rider === 'number') settings.rider = (BASE_RIDERS[settings.rider] || BASE_RIDERS[2]).id;
  settings.loc = Math.min(LOCATIONS.length - 1, Math.max(0, settings.loc | 0));
  settings.diff = Math.min(DIFFS.length - 1, Math.max(0, settings.diff | 0));
  const saveSettings = () => store.set('gaspol-settings', settings);
  const lvlAt = (n) => 150 * (n - 1) * (n - 1);
  const level = () => { let n = 1; while (player && player.xp >= lvlAt(n + 1)) n++; return n; };
  const curBike = () => bikeById(settings.bike);
  // upgrades + tuning: the bike as the player races it
  const setupOf = (id) => cleanSetup(player && player.setups && player.setups[id]);
  const rideSpec = (b) => applySetup(b, setupOf(b.id));
  // the class line under the bike name, from its engine sound
  const CLASSES = { ex5: 'Kapcai 110cc', kapcai_racing: 'Kapcai 100cc', y15: 'Underbone 150cc', rs150: 'Underbone 150cc', rxz: 'Two-stroke 135cc',
    thumper: 'Single cylinder', twin: 'Parallel twin', vtwin: 'V-twin cruiser', inline4: 'Inline four' };
  const bikeClass = (b) => CLASSES[b.sound] || 'Motorcycle';

  const game = {
    screen: 'splash', phase: 'idle', clock: 0, light: 0, greenAt: 0, sched: [],
    p: null, a: null, ai: null, shake: 0, endT: 0, seen: 0, starting: false, zoom: 0, launchGrade: '',
    // multiplayer: mode 'ai' | 'ghost' | 'live'; k = sim step; rec = the player's inputs
    mode: 'ai', opts: {}, k: 0, rec: null, queue: [], ghostDrv: null, rivalName: 'RIVAL', remote: null, liveResult: null, sentDone: false
  };
  const custom = {};   // bike id -> { buf, name } a GLB the player picked from disk
  const input = { gas: false };
  let pVis = null, aVis = null, banners = [], locReady = Promise.resolve();

  // ---------- UI helpers ----------
  let toastT;
  function toast(text) {
    const t = $('toast'); t.textContent = text; t.classList.add('show');
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 3000);
  }
  function restart(node, cls) { node.className = ''; void node.offsetWidth; node.className = cls; }
  function msg(text, cls = 'good', sub = '') {
    const m = $('msg');
    m.textContent = text;
    if (sub) { const s = document.createElement('small'); s.textContent = sub; m.appendChild(s); }
    restart(m, 'show ' + cls);
  }
  function count(text, cls = '') { const c = $('count'); c.textContent = text; restart(c, 'show ' + cls); }
  const show = (id, on) => { $(id).hidden = !on; };
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const svg = (id) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); const u = document.createElementNS('http://www.w3.org/2000/svg', 'use'); u.setAttribute('href', '#' + id); s.appendChild(u); return s; };
  const fmt = (n) => Number(n || 0).toLocaleString('en-US');

  // ---------- music ----------
  const music = {
    el: {}, cur: null,
    fade(a, to, pause) {
      clearInterval(a._f);
      a._f = setInterval(() => {
        const d = to - a.volume;
        if (Math.abs(d) < 0.03) { a.volume = to; clearInterval(a._f); if (pause && to === 0) a.pause(); }
        else a.volume = Math.min(1, Math.max(0, a.volume + Math.sign(d) * 0.03));
      }, 40);
    },
    play(name) {
      this.cur = name;
      for (const [k, a] of Object.entries(this.el)) if (k !== name) this.fade(a, 0, true);
      if (!settings.music || !MUSIC[name]) return;
      let a = this.el[name];
      if (!a) { a = this.el[name] = new Audio(MUSIC[name]); a.loop = true; a.volume = 0; a.preload = 'auto'; }
      a.play().catch(() => {});
      this.fade(a, name === 'race' ? 0.22 : 0.5);
    },
    refresh() { if (settings.music && this.cur) this.play(this.cur); else for (const a of Object.values(this.el)) this.fade(a, 0, true); }
  };
  const applySfx = () => audio.setMuted(!settings.sfx);

  // ---------- bikes + riders in the world ----------
  const rivalRider = () => { const i = RIDERS.indexOf(riderById(settings.rider)); return RIDERS[(i + 1) % RIDERS.length]; };
  async function makeRider(r) {
    try { return new Rider(await loadRiderGLTF(r.url), { height: r.height || 1.72 }); }
    catch (e) { console.warn(e); return null; }
  }
  async function makeVisual(spec, lane, color, rider) {
    const v = new BikeVisual(scene, spec, lane, color);
    const c = custom[spec.id];
    const src = c ? c.buf : spec.model && spec.model.url;
    const [, rd] = await Promise.all([
      src ? v.loadGLB(src).catch((e) => { console.warn(e); toast('Bike model failed to load. Using the built-in model.'); }) : null,
      makeRider(rider)
    ]);
    if (rd) v.setRider(rd);
    return v;
  }
  const dropVis = (v) => { if (v) scene.remove(v.root); };
  let pvTok = 0;
  async function rebuildPreview() {
    const t = ++pvTok;
    const v = await makeVisual(curBike(), LANE_P, undefined, riderById(settings.rider));
    if (t !== pvTok) { dropVis(v); return pVis; }
    dropVis(pVis); pVis = v;
    dropVis(aVis); aVis = null;
    return v;
  }

  function applyLocation(i) {
    settings.loc = i;
    fx.setLight(LOCATIONS[i].light);
    locReady = world.setLocation(LOCATIONS[i], banners);
    return locReady;
  }

  // ---------- lobby ----------
  function bikeStats(b) {
    const f = (x) => Math.max(1, Math.min(10, Math.round(x * 10)));
    return [
      ['Power', 'i-bolt', f((b.engine.power - 1.7) / 1.8)],
      ['Accel', 'i-accel', f((b.engine.power / b.gears[0] - 5) / 9)],
      ['Top speed', 'i-speed', f((b.topSpeed - 30) / 32)],
      ['Shifting', 'i-shift', f((0.36 - b.shiftTime) / 0.24)]
    ];
  }
  // base: the stock bike, so upgrades show as brighter segments
  function fillStats(node, b, base) {
    node.textContent = '';
    const was = base ? bikeStats(base) : null;
    bikeStats(b).forEach(([k, icon, on], j) => {
      const old = was ? Math.min(on, was[j][2]) : on;
      const ic = el('span', 'ic'); ic.appendChild(svg(icon));
      const seg = el('div', 'seg');
      for (let i = 0; i < 10; i++) seg.appendChild(el('i', i < old ? 'on' : i < on ? 'on up' : ''));
      node.append(ic, el('span', 'k', k), seg, el('b', 'v', on + '/10'));
    });
  }
  const bestOf = (id) => player && player.best && player.best[id] ? player.best[id].et : null;
  // ---------- bans (set by the admin panel; the server enforces them) ----------
  const banOf = (p) => (p && p.ban && (!p.ban.until || p.ban.until > Date.now()) ? p.ban : null);
  function banText(b) {
    const when = b.until
      ? 'until ' + new Date(b.until).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
      : 'for good';
    return `This rider is banned ${when}${b.reason ? ': ' + b.reason : '.'} You can still race the AI, but nothing is saved.`;
  }
  // true when the server said this rider is banned (then the lobby shows it)
  function gotBanned(e) {
    if (!e || e.code !== 'BANNED') return false;
    if (player && e.ban) { player.ban = e.ban; renderLobby(); }
    return true;
  }
  // engine sound of a bike for the player ('me') or the rival
  const bikeSound = (who, b) => { try { audio.setSound(who, soundOf(b.sound), b.engine.redline); } catch (e) { console.warn(e); } };
  function renderLobby() {
    const b = curBike(), l = LOCATIONS[settings.loc], rb = rideSpec(b);
    bikeSound('me', rb);
    $('bName').textContent = b.name;
    $('bClass').textContent = bikeClass(b);
    fillStats($('bStats'), rb, b);
    const be = $('bBest'); be.textContent = '';
    if (bestOf(b.id)) { be.append('Best 402 m '); be.appendChild(el('b', '', bestOf(b.id).toFixed(3) + ' s')); }
    else be.textContent = 'No best time yet';
    $('lName').textContent = l.name; $('lTime').textContent = l.time;
    $('dName').textContent = DIFFS[settings.diff].name;
    refNotice();
    if (game.screen === 'lobby') kingNotice();
    else $('tKings').classList.toggle('ready', careerOf(player && player.career).ready);
    const ban = banOf(player);
    $('banBar').hidden = !ban;
    if (ban) $('banBar').textContent = banText(ban);
    $('bOnline').classList.toggle('locked', !!ban);
    const many = ownedBikes().length > 1;
    $('bPrev').style.visibility = $('bNext').style.visibility = many ? '' : 'hidden';
    renderCard();
  }
  function renderCard() {
    const n = level();
    $('pName').textContent = (player && player.name) || 'RIDER';
    $('pLv').textContent = n;
    $('pXp').style.width = Math.round((((player ? player.xp : 0) - lvlAt(n)) / (lvlAt(n + 1) - lvlAt(n))) * 100) + '%';
    $('pWins').textContent = player ? player.wins : 0;
    $('pCoins').textContent = fmt(player ? player.coins : 0);
  }

  async function equipBike(id) {
    settings.bike = id; saveSettings();
    renderLobby();
    await rebuildPreview();
  }
  function stepBike(dir) {
    const list = ownedBikes();
    const i = list.findIndex((b) => b.id === settings.bike);
    equipBike(list[(i + dir + list.length) % list.length].id);
  }
  async function pickLoc(i) {
    applyLocation((i + LOCATIONS.length) % LOCATIONS.length); saveSettings();
    renderLobby();
    $('bStart').disabled = true;
    await locReady;
    $('bStart').disabled = false;
  }

  function enterLobby(leaveLive = true) {
    if (leaveLive) liveStop();
    game.screen = 'lobby'; game.p = null; game.a = null; input.gas = false;
    dropVis(aVis); aVis = null;
    fx.clear();
    if (pVis) { pVis.pitch = 0; pVis.update(0, 0, 0, 0); }
    world.setTree(0);
    show('hud', false); show('result', false); show('nameBox', false); show('garage', false); show('lobby', true);
    renderLobby();
    music.play('lobby');
    if (pendingLink) setTimeout(handleLink, 300);
  }

  // ---------- garage ----------
  let gSel = null;
  function openGarage() {
    closeSheet();
    if (!garage) garage = createGarage(world.renderer, { mobile: world.mobile, banner: banners[0] });
    game.screen = 'garage';
    gSel = settings.bike;
    show('lobby', false); show('garage', true);
    renderGarage(true);
  }
  function renderGarage(reload) {
    $('gCoins').textContent = fmt(player.coins);
    const list = $('gList'), sx = list.scrollLeft, sy = list.scrollTop;
    list.textContent = '';
    for (const b of BIKES) {
      const card = el('button', 'gcard');
      card.type = 'button';
      card.setAttribute('role', 'option');
      card.setAttribute('aria-selected', b.id === gSel);
      card.append(el('b', '', b.name), el('small', '', `${b.gears.length}-speed · ${Math.round(b.topSpeed * 3.6)} km/h`));
      const st = el('span', 'st');
      if (b.id === settings.bike) { st.classList.add('eq'); st.textContent = 'Riding'; }
      else if (owns('bike', b.id)) { st.classList.add('own'); st.append(svg('i-check'), 'Owned'); }
      else { st.classList.add('lock'); st.append(svg('i-coin'), fmt(b.price)); }
      card.appendChild(st);
      card.addEventListener('click', () => { gSel = b.id; renderGarage(true); });
      list.appendChild(card);
    }
    list.scrollLeft = sx; list.scrollTop = sy;
    const b = bikeById(gSel);
    $('gTag').textContent = b.custom ? 'New arrival' : b.id === 'kapcai110' ? 'Starter bike' : 'Classic';
    $('gName').textContent = b.name;
    $('gBlurb').textContent = b.blurb || '';
    $('gSnd').textContent = soundOf(b.sound).name;
    if (reload) revStop();
    fillStats($('gStats'), rideSpec(b), b);
    const price = $('gPrice'), act = $('gAct'), note = $('gNote');
    price.textContent = ''; note.textContent = '';
    act.className = 'cta'; act.disabled = false;
    if (b.id === settings.bike) {
      price.textContent = bestOf(b.id) ? `Best ${bestOf(b.id).toFixed(3)} s` : 'Your bike';
      act.textContent = 'Riding'; act.disabled = true; act.classList.add('own');
    } else if (owns('bike', b.id)) {
      price.textContent = bestOf(b.id) ? `Best ${bestOf(b.id).toFixed(3)} s` : 'Owned';
      act.textContent = 'Ride this';
    } else {
      price.append(svg('i-coin'), fmt(b.price));
      act.textContent = 'Buy';
      if (player.coins < b.price) { act.disabled = true; note.textContent = `You need ${fmt(b.price - player.coins)} more coins. Win races to earn them.`; }
    }
    if (reload) {
      const src = custom[b.id] ? custom[b.id].buf : b.model && b.model.url;
      garage.show(b, src, (on) => { $('gLoad').hidden = !on; }).then((ok) => {
        if (!ok && gSel === b.id && game.screen === 'garage') toast(`Could not load the ${b.name} model. Check your connection and tap it again.`);
      });
    }
  }
  $('gAct').addEventListener('click', async () => {
    const b = bikeById(gSel);
    if (owns('bike', b.id)) { await equipBike(b.id); renderGarage(false); toast(b.name + ' is ready on the start line.'); return; }
    const btn = $('gAct'); btn.disabled = true; btn.textContent = 'Buying…';
    try {
      player = await api.buy('bike:' + b.id, catalog);
      await equipBike(b.id);
      toast(b.name + ' bought. It is your ride now.');
    } catch (e) { gotBanned(e); toast(e.message); }
    renderGarage(false);
  });
  $('gBack').addEventListener('click', enterLobby);
  // "Hear it": a short rev of the shown bike: idle, rev to the limiter, let go, idle
  let rev = null;
  function revStop() { rev = null; $('gListen').classList.remove('on'); }
  $('gListen').addEventListener('click', () => {
    const b = bikeById(gSel);
    audio.start(); applySfx();
    bikeSound('me', rideSpec(b));
    rev = { t0: performance.now(), b: rideSpec(b) };
    $('gListen').classList.add('on');
    if (!settings.sfx) toast('Sound effects are off in Settings.');
  });
  function revFrame(now) {
    const e = rev.b.engine, t = (now - rev.t0) / 1000;
    let rpm = e.idle, load = 0;
    if (t < 0.7) rpm = e.idle;
    else if (t < 1.25) { rpm = e.idle + (e.redline * 0.55 - e.idle) * ((t - 0.7) / 0.55); load = 1; }      // blip
    else if (t < 1.9) { rpm = e.redline * 0.55 - (e.redline * 0.55 - e.idle * 1.3) * ((t - 1.25) / 0.65); }
    else if (t < 3.3) { rpm = e.idle * 1.3 + (e.limiter - e.idle * 1.3) * Math.min(1, (t - 1.9) / 1.2); load = 1; }  // full rev
    else if (t < 4.6) { rpm = e.limiter - (e.limiter - e.idle) * Math.min(1, (t - 3.3) / 1.1); }              // let go: pops
    else if (t > 5.6) { revStop(); }
    if (t >= 3.1 && t < 3.3) rpm = e.limiter - (Math.floor(t * 30) % 2) * 600;                                 // bounce off the limiter
    audio.set(rpm, load, true);
  }
  $('gDrag').addEventListener('pointerdown', (e) => { $('gDrag').setPointerCapture(e.pointerId); garage && garage.onDown(e); });
  $('gDrag').addEventListener('pointermove', (e) => garage && garage.onMove(e));
  for (const ev of ['pointerup', 'pointercancel']) $('gDrag').addEventListener(ev, () => garage && garage.onUp());

  // ---------- sheets ----------
  function openSheet(kind) {
    const body = $('sBody'); body.textContent = '';
    const titles = { rider: 'Rider', records: 'Records', settings: 'Settings', online: 'Online', invite: 'Rewards', profile: 'Profile',
      upgrade: 'Upgrade · ' + curBike().name, tune: 'Tune · ' + curBike().name, chat: 'Bang Jai · Crew chief', kings: 'Street Kings' };
    $('sTitle').textContent = titles[kind];
    $('sheet').dataset.kind = kind;
    if (kind === 'rider') riderSheet(body);
    if (kind === 'records') recordsSheet(body);
    if (kind === 'profile') profileSheet(body);
    if (kind === 'settings') settingsSheet(body);
    if (kind === 'online') onlineSheet(body);
    if (kind === 'invite') inviteSheet(body);
    if (kind === 'upgrade') upgradeSheet(body);
    if (kind === 'tune') tuneSheet(body);
    if (kind === 'chat') chatSheet(body);
    if (kind === 'kings') kingsSheet(body);
    setTab({ invite: 'rewards', upgrade: 'upgrade', tune: 'tune', kings: 'kings' }[kind] || 'home');
    show('sheet', true);
    $('sClose').focus({ preventScroll: true });
  }
  function closeSheet() {
    if (sheetLive && !live.matched) { liveStop(); onlineView = 'menu'; }
    sheetLive = false;
    show('sheet', false);
    setTab('home');
  }
  function setTab(id) {
    document.querySelectorAll('.tabs button').forEach((b) => {
      const on = b.dataset.tab === id;
      b.classList.toggle('on', on);
      if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
  }

  // ---------- profile: rider, records ----------
  function profileSheet(body) {
    body.appendChild(el('h3', 'lbh', 'Your rider'));
    riderSheet(body, 'profile');
    body.appendChild(el('h3', 'lbh', 'Records'));
    recordsSheet(body);
  }

  // ---------- upgrade: parts bought with coins, per bike ----------
  function upgradeSheet(body) {
    const b = curBike(), set = setupOf(b.id);
    const head = el('div', 'uphead');
    const st = el('div', 'stats'); fillStats(st, rideSpec(b), b);
    head.append(st, el('p', 'note', `Parts stay on the ${b.name}. Brighter segments show what your parts add. Coins: ${fmt(player.coins)}.`));
    body.appendChild(head);
    const grid = el('div', 'parts');
    for (const id of PART_IDS) {
      const P = PARTS[id], lvl = set.parts[id], price = partPrice(id, lvl);
      const card = el('article', 'part' + (lvl ? ' got' : ''));
      const ic = el('span', 'pic'); ic.appendChild(svg(P.icon));
      const pips = el('span', 'pips'); for (let i = 0; i < MAX_LVL; i++) pips.appendChild(el('i', i < lvl ? 'on' : ''));
      const top = el('div', 'ptop'); top.append(ic, el('b', '', P.name), pips);
      card.append(top, el('small', 'stage', 'Stage ' + lvl + ' · ' + P.stages[lvl]), el('p', '', P.blurb));
      const buy = el('button', 'mini buy');
      buy.type = 'button';
      if (price === null) { buy.textContent = 'Maxed'; buy.disabled = true; }
      else {
        buy.append('Stage ' + (lvl + 1) + ' · ', svg('i-coin'), fmt(price));
        if (player.coins < price) buy.disabled = true;
        buy.addEventListener('click', async () => {
          buy.disabled = true;
          try {
            player = await api.setup(b.id, 'buy', { part: id });
            toast(`${P.name}: ${P.stages[lvl + 1]} fitted.`);
            renderLobby(); openSheet('upgrade');
          } catch (e) { gotBanned(e); toast(e.message); buy.disabled = false; }
        });
      }
      card.appendChild(buy);
      grid.appendChild(card);
    }
    body.appendChild(grid);
    if (!api.online) body.appendChild(el('p', 'note', 'Offline: parts are kept on this device only.'));
  }

  // ---------- tune: free settings with trade-offs ----------
  function tuneSheet(body) {
    const b = curBike(), saved = setupOf(b.id);
    const tune = Object.assign({}, saved.tune);
    const st = el('div', 'stats');
    const draw = () => fillStats(st, applySetup(b, { parts: saved.parts, tune }), b);
    draw();
    const head = el('div', 'uphead'); head.append(st);
    body.appendChild(head);
    const list = el('div', 'tunes');
    for (const id of TUNE_IDS) {
      const T = TUNES[id];
      const row = el('div', 'tunerow');
      const val = el('b', 'tv');
      const show1 = () => { const v = tune[id]; val.textContent = id === 'limiter' ? '+' + v + ' rpm' : (v > 0 && id !== 'tyre' ? '+' : '') + v + (id === 'tyre' ? ' psi lower' : T.unit ? ' ' + T.unit : ''); };
      const r = document.createElement('input');
      r.type = 'range'; r.min = T.min; r.max = T.max; r.step = T.step; r.value = tune[id];
      r.setAttribute('aria-label', T.name);
      r.addEventListener('input', () => { tune[id] = Number(r.value); show1(); draw(); });
      show1();
      const lab = el('div', 'tl'); lab.append(el('span', '', T.name), val);
      const ends = el('div', 'ends'); ends.append(el('small', '', T.lo), el('small', '', T.hi));
      row.append(lab, r, ends, el('p', '', T.blurb));
      list.appendChild(row);
    }
    body.appendChild(list);
    const save = btn('cta', 'Save tune', async () => {
      save.disabled = true;
      try { player = await api.setup(b.id, 'tune', { tune }); toast('Tune saved. Go test it.'); renderLobby(); openSheet('tune'); }
      catch (e) { gotBanned(e); toast(e.message); save.disabled = false; }
    });
    const reset = btn('ghost', 'Stock', () => { for (const id of TUNE_IDS) tune[id] = TUNES[id].def; openSheetWith('tune', tune); });
    const ask = btn('mini crewbtn', '', () => openSheet('chat'));
    ask.append(svg('i-headset'), 'Ask Bang Jai');
    const row = el('div', 'tuneact'); row.append(save, reset, ask);
    body.appendChild(row);
    if (pendingTune) { const t = pendingTune; pendingTune = null; Object.assign(tune, t); list.querySelectorAll('input').forEach((r, i) => { r.value = tune[TUNE_IDS[i]]; r.dispatchEvent(new Event('input')); }); }
  }
  let pendingTune = null;
  function openSheetWith(kind, tune) { pendingTune = Object.assign({}, tune); openSheet(kind); }

  // ---------- Bang Jai: the crew chief chat (Workers AI on the server) ----------
  const chatLog = [];
  const STARTERS = ['Macam mana nak launch power?', 'Tune apa sesuai untuk motor aku?', 'Upgrade mana dulu?', 'Bila nak tekan nitro?'];
  function chatSheet(body) {
    const w = el('div', 'chat');
    const list = el('div', 'msgs');
    list.setAttribute('aria-live', 'polite');
    const bubble = (role, text) => { const m = el('div', 'm ' + role); m.textContent = text; list.appendChild(m); return m; };
    bubble('assistant', `Yo ${player.name}. Aku Bang Jai, crew chief kau. Motor ${curBike().name} kau tu, nak aku tolong apa? Launch, gear, tune, upgrade, tanya je.`);
    for (const m of chatLog) bubble(m.role, m.content);
    const starters = el('div', 'starters');
    if (!chatLog.length) for (const q of STARTERS) starters.appendChild(btn('mini', q, () => send(q)));
    const form = el('form', 'chatin');
    const inp = document.createElement('input');
    inp.maxLength = 500; inp.placeholder = 'Tanya Bang Jai…'; inp.setAttribute('aria-label', 'Message to Bang Jai'); inp.autocomplete = 'off';
    const go = el('button', 'cta'); go.type = 'submit'; go.setAttribute('aria-label', 'Send'); go.appendChild(svg('i-send'));
    form.append(inp, go);
    const foot = el('small', 'note', 'Bang Jai is an AI. He can get things wrong. Race on the track only.');
    w.append(list, starters, form, foot);
    body.appendChild(w);
    const down = () => { body.scrollTop = body.scrollHeight; };
    let busy = false;
    async function send(text) {
      text = String(text || '').trim();
      if (!text || busy) return;
      if (!api.online) { toast('Bang Jai only works in the online game.'); return; }
      busy = true; go.disabled = true; starters.textContent = '';
      chatLog.push({ role: 'user', content: text });
      bubble('user', text);
      const wait = bubble('assistant typing', 'Bang Jai tengah fikir…');
      inp.value = ''; down();
      try {
        const d = await api.chat(settings.bike, chatLog.slice(-10));
        chatLog.push({ role: 'assistant', content: d.reply });
        wait.className = 'm assistant'; wait.textContent = d.reply;
        if (d.left <= 3) foot.textContent = `${d.left} messages left today.`;
      } catch (e) {
        chatLog.pop();
        gotBanned(e);
        wait.className = 'm assistant err'; wait.textContent = e.message;
      }
      busy = false; go.disabled = false; down();
      inp.focus({ preventScroll: true });
    }
    form.addEventListener('submit', (e) => { e.preventDefault(); send(inp.value); });
    setTimeout(down, 0);
  }

  function riderSheet(body, from = 'rider') {
    const wrap = el('div', 'cards');
    for (const r of RIDERS) {
      const mine = owns('rider', r.id) || !r.price;
      const card = el('article', 'card' + (r.id === settings.rider ? ' on' : ''));
      card.append(el('span', 'tagline', r.id === settings.rider ? 'Your rider' : r.id === rivalRider().id ? 'Current rival' : mine ? 'Rider' : fmt(r.price) + ' coins'), el('h3', '', r.name), el('p', '', r.blurb));
      const b = el('button', 'mini', r.id === settings.rider ? 'Selected' : mine ? 'Select' : 'Buy');
      b.type = 'button';
      b.addEventListener('click', async () => {
        if (!mine) {
          try { player = await api.buy('rider:' + r.id, catalog); renderCard(); }
          catch (e) { toast(e.message); return; }
        }
        settings.rider = r.id; saveSettings();
        openSheet(from);
        await rebuildPreview();
      });
      const row = el('div', 'row'); row.appendChild(b); card.appendChild(row);
      wrap.appendChild(card);
    }
    body.appendChild(wrap);
  }

  // ---------- Street Kings: the career ladder (js/career.js) ----------
  function kingsSheet(body) {
    const c = careerOf(player.career);
    const wrap = el('div', 'kwrap');
    const side = el('div', '');
    if (c.done) {
      const d = el('div', 'kdone');
      d.append(el('span', 'tagline', 'Street Kings'), el('h3', '', 'Raja Gaspol'), el('p', 'note', 'Every king is down. The strip is yours. Keep your best times on the leaderboard.'));
      side.appendChild(d);
    } else {
      const K = c.next;
      const bike = bikeById(kingBikeId(BIKES, c.king));
      const parts = kingSetup(c.king).parts.exhaust;
      const box = el('article', 'knext');
      box.append(el('span', 'tagline', `#${K.rank} · ${LOCATIONS[K.loc].name}`), el('h3', '', K.name), el('p', 'quote', `"${K.taunt}"`), el('p', '', K.tag));
      const dl = el('dl');
      const row = (k, v, cls) => { dl.append(el('dt', '', k), el('dd', cls || '', v)); };
      row('Rides', bike.name + (parts ? ` · Stage ${parts} parts` : ' · Stock'));
      row('Format', K.bo > 1 ? `Best of ${K.bo * 2 - 1}` + (c.w || c.l ? ` · now ${c.w}-${c.l}` : '') : 'One race');
      row('Prize', `${fmt(K.coins)} coins` + (owns('bike', bike.id) ? '' : ` + the ${bike.name}`), 'prize');
      box.appendChild(dl);
      const rep = el('div', 'rep');
      const bar = el('div', 'bar'); const fill = el('i'); fill.style.width = Math.min(100, (c.rep / c.need) * 100) + '%'; bar.appendChild(fill);
      rep.append(el('small', '', `Rep ${Math.min(c.rep, c.need)} / ${c.need}`), bar,
        el('small', '', c.ready ? `${K.name} is waiting on the line.` : `Win ${c.need - c.rep} more race${c.need - c.rep === 1 ? '' : 's'} (AI, ghost or online) to call out ${K.name}.`));
      box.appendChild(rep);
      const go = btn('cta', `Call out ${K.name}`, challengeKing);
      go.disabled = !c.ready || !!banOf(player);
      box.appendChild(go);
      side.appendChild(box);
    }
    const list = el('ol', 'klist');
    list.setAttribute('aria-label', 'The ten kings');
    for (let i = KINGS.length - 1; i >= 0; i--) {
      const K = KINGS[i];
      const state = i < c.king ? 'down' : i === c.king ? 'next' : 'lock';
      const li = el('li', state);
      const who = el('span', ''); who.append(el('b', '', K.name), el('small', '', LOCATIONS[K.loc].name));
      const st = el('span', 'st');
      if (state === 'down') st.append(svg('i-check'), 'Beaten');
      else if (state === 'next') st.append(c.ready ? 'Ready' : 'Next');
      else st.append(svg('i-lock'));
      li.append(el('span', 'rk', '#' + K.rank), who, st);
      list.appendChild(li);
    }
    wrap.append(side, list);
    body.appendChild(wrap);
    // #1 sits on top like a chart: bring the king you are on into view
    const cur = list.querySelector('.next');
    if (cur) requestAnimationFrame(() => { list.scrollTop = Math.max(0, cur.offsetTop - list.clientHeight / 2 + cur.offsetHeight / 2); });
    if (!api.online) body.appendChild(el('p', 'note', 'Offline: your king progress is kept on this device only.'));
  }

  let kingBusy = false;
  async function challengeKing() {
    if (kingBusy || game.starting) return;
    if (banOf(player)) { toast(banText(banOf(player))); return; }
    kingBusy = true;
    try {
      const race = await api.careerStart(BIKES);
      const K = KINGS[race.king];
      if (settings.loc !== K.loc) { applyLocation(K.loc); saveSettings(); }
      await startRace({ mode: 'boss', race });
    } catch (e) { gotBanned(e); toast(e.message); }
    finally { kingBusy = false; }
  }

  // the Kings tab lights up when the next king can be called out; one toast per king
  function kingNotice() {
    const c = careerOf(player && player.career);
    $('tKings').classList.toggle('ready', c.ready);
    if (!c.ready) return;
    const key = 'gaspol-king-told';
    if (store.get(key, -1) === c.king) return;
    store.set(key, c.king);
    toast(`${c.next.name} heard about you. Open Kings to call them out.`);
  }

  // ---------- invite friends: share a link, earn coins when they race ----------
  function inviteSheet(body) {
    const w = el('div', 'wait invite');
    const ref = player && player.ref;
    if (!api.online || !ref || !ref.code) {
      w.append(el('span', 'tagline', 'Invite friends'), el('h3', '', 'Go online first'), el('p', '', 'Your invite link comes with your online rider. Tap Online once, then come back here.'));
      body.appendChild(w); return;
    }
    const url = shareLink({ ref: ref.code });
    const text = `Race me in GASPOL, a 402 m motorbike drag race in your browser. Join with my link:`;
    w.append(
      el('span', 'tagline', 'Invite a friend'),
      el('h3', '', `Get ${fmt(ref.reward)} coins`),
      el('p', '', `For each new friend who joins with your link and finishes ${ref.races} races.`)
    );
    const box = document.createElement('input');
    box.readOnly = true; box.className = 'reflink'; box.value = url; box.setAttribute('aria-label', 'Your invite link');
    box.addEventListener('focus', () => box.select());
    const row = el('div', 'row');
    const wa = el('a', 'cta wa', 'WhatsApp'); wa.href = whatsapp(text, url); wa.target = '_blank'; wa.rel = 'noopener';
    row.append(wa,
      btn('mini', 'Copy link', async () => { try { await navigator.clipboard.writeText(url); toast('Invite link copied.'); } catch { box.focus(); toast('Copy the link from the box.'); } }),
      btn('mini', 'Share', async () => { const r = await share(text, url); if (r === 'copied') toast('Invite link copied.'); }));
    const stats = el('div', 'refstats');
    for (const [n, label] of [[ref.invited, 'Joined'], [ref.waiting, 'Racing now'], [fmt(ref.earned), 'Coins earned']]) {
      const s = el('div', ''); s.append(el('b', '', String(n)), el('small', '', label)); stats.appendChild(s);
    }
    w.append(box, row, stats, el('p', 'note', `"Racing now" means they joined but have not finished ${ref.races} races yet. Riders on your own Wi-Fi or network do not count.`));
    body.appendChild(w);
  }
  // tell the rider when a friend's races paid out since they last looked
  function refNotice() {
    const r = player && player.ref;
    if (!r || !api.online) return;
    const key = 'gaspol-ref-seen';
    let seen = null;
    try { seen = localStorage.getItem(key); } catch {}
    const save = () => { try { localStorage.setItem(key, String(r.paid)); } catch {} };
    if (seen === null) { save(); return; }
    const n = r.paid - Number(seen);
    if (n > 0) toast(`${n === 1 ? 'A friend' : n + ' friends'} you invited finished ${r.races} races: +${fmt(n * r.reward)} coins!`);
    if (n !== 0) save();
  }

  async function recordsSheet(body) {
    const k = el('div', 'kpis');
    const rate = player.races ? Math.round((player.wins / player.races) * 100) + '%' : '-';
    for (const [v, t] of [[level(), 'Level'], [player.races, 'Races'], [player.wins, 'Wins'], [rate, 'Win rate']]) {
      const d = el('div'); d.append(el('b', '', String(v)), el('span', '', t)); k.appendChild(d);
    }
    const tb = el('table', 'tbl');
    const head = el('tr'); for (const h of ['Bike', 'Your best 402 m']) head.appendChild(el('th', '', h));
    const th = el('thead'); th.appendChild(head); tb.appendChild(th);
    const tbody = el('tbody');
    for (const b of BIKES) { const tr = el('tr'); tr.append(el('td', '', b.name), el('td', '', bestOf(b.id) ? bestOf(b.id).toFixed(3) + ' s' : '-')); tbody.appendChild(tr); }
    tb.appendChild(tbody);
    body.append(k, tb);
    if (!api.online) return;
    const h = el('h3', 'lbh', 'Top riders · ' + curBike().name);
    const lb = el('table', 'tbl');
    body.append(h, lb);
    const rows = await api.leaderboard(curBike().id);
    if (!rows || !rows.length) { lb.appendChild(el('caption', '', 'No times yet. Be the first.')); return; }
    ghostRows(lb, rows);
  }

  function settingsSheet(body) {
    const opt = (label, sub, choices, cur, set) => {
      const row = el('div', 'opt');
      const l = el('span', '', label); if (sub) l.appendChild(el('small', '', sub));
      const g = el('div', 'segbtn');
      choices.forEach(([v, t]) => {
        const b = el('button', v === cur ? 'on' : '', t); b.type = 'button';
        b.setAttribute('aria-pressed', v === cur);
        b.addEventListener('click', () => { set(v); saveSettings(); openSheet('settings'); });
        g.appendChild(b);
      });
      row.append(l, g); body.appendChild(row);
    };
    opt('Music', 'Lobby and race tracks', [[true, 'On'], [false, 'Off']], settings.music, (v) => { settings.music = v; music.refresh(); });
    opt('Sound effects', 'Engine, tyres and lights', [[true, 'On'], [false, 'Off']], settings.sfx, (v) => { settings.sfx = v; applySfx(); });
    opt('Graphics', 'Auto lowers resolution when the frame rate drops', [['auto', 'Auto'], ['high', 'High'], ['low', 'Low']], settings.quality, (v) => { settings.quality = v; applyQuality(); });
    opt('Rival', 'How fast the AI reacts and shifts', DIFFS.map((d, i) => [i, d.name]), settings.diff, (v) => { settings.diff = v; renderLobby(); });
    const row = el('div', 'opt');
    const l = el('span', '', 'Rider name'); l.appendChild(el('small', '', player.name));
    const b = el('button', 'mini', 'Change'); b.type = 'button';
    b.addEventListener('click', () => { closeSheet(); askName(); });
    row.append(l, b); body.appendChild(row);
    if (api.online && api.key) {
      const kr = el('div', 'opt');
      const kl = el('span', '', 'Rider key'); kl.appendChild(el('small', '', 'Keep this rider on another phone, browser or home-screen app. Do not share it.'));
      const kb = el('div', 'segbtn');
      const out = document.createElement('input'); out.readOnly = true; out.className = 'keyout'; out.hidden = true; out.value = api.key; out.setAttribute('aria-label', 'Your rider key');
      const copy = el('button', 'mini', 'Copy key'); copy.type = 'button';
      copy.addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(api.key); toast('Rider key copied. On the other phone: Enter your rider name, then Use your rider key.'); }
        catch { out.hidden = false; out.focus(); out.select(); toast('Copy the key from the box.'); }
      });
      const use = el('button', 'mini', 'Use a key'); use.type = 'button';
      use.addEventListener('click', () => { closeSheet(); askName({ key: true }); });
      kb.append(copy, use); kr.append(kl, kb); body.append(kr, out);
    }
    // load a GLB from this device to try a model before it goes in through Admin
    const r2 = el('div', 'opt');
    const l2 = el('span', '', 'Try a bike model'); l2.appendChild(el('small', '', 'Load a .glb from this device onto ' + curBike().name + ' (only on this device)'));
    const lab = el('label', 'mini');
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.glb,model/gltf-binary';
    lab.append('Load GLB', inp);
    inp.addEventListener('change', async () => {
      const f = inp.files[0]; if (!f) return;
      const id = settings.bike;
      custom[id] = { buf: await f.arrayBuffer(), name: f.name };
      const v = await rebuildPreview();
      if (v.model.wheelsFound === undefined) { delete custom[id]; toast('That file could not be read as a GLB model.'); await rebuildPreview(); }
      else toast(v.model.wheelsFound ? 'Model loaded. Wheels found.' : 'Model loaded, but no wheels were found, so they will not spin.');
      closeSheet();
    });
    r2.append(l2, lab); body.appendChild(r2);
  }

  // ---------- name ----------
  // opts: { note, key } - key opens straight in "use your rider key" mode
  function askName(opts = {}) {
    nameMode(opts.key ? 'key' : 'name');
    if (!opts.key) $('nameIn').value = (player && player.name) || api.localName() || '';
    $('nameErr').textContent = opts.note || '';
    $('nameErr').classList.toggle('info', !!opts.note);
    // a rider who already has a name can always back out without changing anything
    $('nameCancel').hidden = !player;
    show('nameBox', true);
    setTimeout(() => $('nameIn').focus(), 50);
  }
  function nameMode(m) {
    const f = $('nameForm'); f.dataset.mode = m;
    const key = m === 'key';
    f.querySelector('h2').textContent = key ? 'Use your rider key' : 'Enter your rider name';
    f.querySelector('p').textContent = key ? 'Copy it on your other phone or browser: Settings, Rider key. Your name, coins and bikes come with it.' : 'This is how your name shows on the start line.';
    const i = $('nameIn');
    i.value = ''; i.maxLength = key ? 60 : 14; i.placeholder = key ? 'gp_…' : 'RIDER_01';
    i.setAttribute('aria-label', key ? 'Rider key' : 'Rider name');
    $('nameKeyT').textContent = key ? 'Back to rider name' : 'Raced before on another phone? Use your rider key';
    $('nameKeyT').hidden = !api.online;
    $('nameErr').textContent = ''; $('nameErr').classList.remove('info');
  }
  $('nameCancel').addEventListener('click', () => { if (player) show('nameBox', false); });
  $('nameKeyT').addEventListener('click', () => { nameMode($('nameForm').dataset.mode === 'key' ? 'name' : 'key'); $('nameIn').focus(); });
  $('nameForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    if ($('nameForm').dataset.mode === 'key') {
      const btn = $('nameForm').querySelector('button[type=submit]'); btn.disabled = true;
      try { player = await api.useKey($('nameIn').value); }
      catch (err) { $('nameErr').classList.remove('info'); $('nameErr').textContent = err.message; btn.disabled = false; return; }
      btn.disabled = false;
      show('nameBox', false);
      if (!owns('bike', settings.bike)) settings.bike = BASE_BIKES[0].id;
      toast('Welcome back, ' + player.name + '.');
      if (game.screen !== 'lobby') enterLobby(); else renderLobby();
      return;
    }
    const v = $('nameIn').value.trim().replace(/\s+/g, '_');
    if (!/^[A-Za-z0-9_.-]{2,14}$/.test(v)) { $('nameErr').textContent = 'Use 2 to 14 letters, numbers, _ . or -'; return; }
    const btn = $('nameForm').querySelector('button[type=submit]'); btn.disabled = true;
    try {
      player = await api.setName(v.toUpperCase());
    } catch (err) {
      gotBanned(err);
      $('nameErr').classList.remove('info');
      $('nameErr').textContent = err.status === 409
        ? (player ? 'That name is taken. Pick another one.' : 'That name is taken. If it is yours, tap "Use your rider key" below. Lost your key? Ask the GASPOL admin for a new one. Do not make a new rider.')
        : err.message;
      btn.disabled = false; return;
    }
    btn.disabled = false;
    show('nameBox', false);
    if (game.screen !== 'lobby') enterLobby(); else renderCard();
  });

  // ---------- RPM gauge ----------
  let tachoMax = 11000, segs = [], lit = -1;
  const CX = 200, CY = 178, A0 = Math.PI + 0.42, A1 = 2 * Math.PI - 0.42;
  const pol = (a, r) => [CX + Math.cos(a) * r, CY + Math.sin(a) * r];
  function buildTacho(spec) {
    const e = spec.engine;
    tachoMax = Math.ceil(e.limiter / 1000) * 1000 + 1000;
    const N = 36;
    const ang = (f) => A0 + (A1 - A0) * f;
    const [ox0, oy0] = pol(A0, 176), [ox1, oy1] = pol(A1, 176);
    let s = `<path class="bg" d="M${ox0.toFixed(1)} ${oy0.toFixed(1)}A176 176 0 0 1 ${ox1.toFixed(1)} ${oy1.toFixed(1)}L388 148H12Z"/>`;
    const z0 = (e.redline * 0.88) / tachoMax, z1 = e.redline / tachoMax;
    for (let i = 0; i < N; i++) {
      const f0 = i / N, f1 = (i + 0.78) / N, f = (i + 0.5) / N;
      const [a, b] = pol(ang(f0), 168), [c, d] = pol(ang(f1), 168), [g, h] = pol(ang(f1), 146), [k, l] = pol(ang(f0), 146);
      const hue = Math.round(125 * (1 - Math.min(1, f / 0.95)));
      s += `<path class="sg${f >= z0 && f <= z1 ? ' zone' : ''}" d="M${a.toFixed(1)} ${b.toFixed(1)}L${c.toFixed(1)} ${d.toFixed(1)}L${g.toFixed(1)} ${h.toFixed(1)}L${k.toFixed(1)} ${l.toFixed(1)}Z" fill="hsl(${hue} 95% 52%)" opacity=".16"/>`;
    }
    // launch window: rpm that gives a clean launch (physics.launch: 55% to 85% of redline)
    const l0 = ang((e.redline * 0.55) / tachoMax), l1 = ang((e.redline * 0.85) / tachoMax);
    const [p0, q0] = pol(l0, 140), [p1, q1] = pol(l1, 140);
    s += `<path class="lz" d="M${p0.toFixed(1)} ${q0.toFixed(1)}A140 140 0 0 1 ${p1.toFixed(1)} ${q1.toFixed(1)}"/><text class="lzl" x="${CX}" y="104">LAUNCH ZONE</text>`;
    for (let r = 0; r <= tachoMax; r += 2000) {
      const [x, y] = pol(ang(r / tachoMax), 116);
      s += `<text class="num${r >= e.redline ? ' red' : ''}" x="${x.toFixed(1)}" y="${(y + 7).toFixed(1)}">${r / 1000}</text>`;
    }
    s += `<text class="unit" x="${CX}" y="84">x1000 RPM</text>`;
    $('tacho').innerHTML = s;
    segs = [...$('tacho').querySelectorAll('.sg')];
    lit = -1;
  }

  // ---------- race ----------
  // opts: { mode: 'ai' } | { mode: 'ghost', ghost } | { mode: 'live', opp: { name, bike, rider } }
  //     | { mode: 'boss', race: { king, seed, bike, setup } } (a Street King, from api.careerStart)
  async function prepareRace(opts = {}) {
    sheetLive = false;
    closeSheet();
    audio.start(); applySfx();
    await locReady;
    const stock = curBike(), spec = rideSpec(stock);
    if (!pVis || pVis.spec !== stock) await rebuildPreview();
    const mode = opts.mode || 'ai';
    // the AI rides the stock bike, so upgrades pay off against it
    let rBike = stock, rSpec = stock, rRider = rivalRider(), rName = 'RIVAL';
    if (mode === 'ghost') { rBike = BIKES.find((b) => b.id === opts.ghost.bike) || stock; rSpec = applySetup(rBike, opts.ghost.setup); rRider = riderById(opts.ghost.rider); rName = opts.ghost.name; }
    if (mode === 'live') { rBike = rSpec = BIKES.find((b) => b.id === opts.opp.bike) || stock; rRider = riderById(opts.opp.rider); rName = opts.opp.name; }
    let bossTape = null;
    if (mode === 'boss') {
      const K = KINGS[opts.race.king];
      rBike = BIKES.find((b) => b.id === opts.race.bike) || stock;
      rSpec = applySetup(rBike, opts.race.setup);
      rRider = riderById(K.rider); rName = K.name.toUpperCase();
      bossTape = kingTape(rSpec, K, opts.race.seed);
    }
    bikeSound('me', spec);
    bikeSound('rival', rSpec);
    dropVis(aVis);
    aVis = await makeVisual(rBike, LANE_A, AI_COLOR, rRider);
    for (const v of [pVis, aVis]) { v.pitch = 0; v.angle = 0; v.update(0, 0, 0, 0); }
    fx.clear();
    game.p = createRacer(spec);
    game.a = createRacer(rSpec, mode === 'ai' ? DIFFS[settings.diff].perf : 1, mode === 'ghost' ? opts.ghost.seed : mode === 'boss' ? opts.race.seed : undefined);
    game.ai = mode === 'ai' ? createAI(DIFFS[settings.diff], rSpec) : null;
    game.ghostDrv = mode === 'ghost' ? tapeDriver(opts.ghost.tape) : mode === 'boss' ? tapeDriver(bossTape) : null;
    Object.assign(game, { mode, opts, rivalName: rName, remote: null, liveResult: null, liveMsg: null });
  }

  async function startRace(opts = { mode: 'ai' }) {
    if (game.starting) return;
    game.starting = true;
    try { await prepareRace(opts); beginRace(); }
    finally { game.starting = false; }
  }

  function beginRace() {
    const spec = game.p.spec;
    Object.assign(game, { phase: 'stage', k: 0, clock: 0, light: 0, endT: 0, seen: 0, shake: 0, zoom: 0, launchGrade: '', queue: [], rec: tapeRecorder(), sentDone: false });
    // 3 - 2 - 1 - GO, one second apart (steps fixed in sim.js so replays match)
    game.greenAt = GREEN_K * DT;
    world.setTree(0);
    buildTacho(spec);
    $('tacho').classList.add('staged');
    $('bNitro').classList.remove('used');
    $('hName').textContent = player.name || 'YOU';
    $('hRival').textContent = game.rivalName;
    camera.clearViewOffset();
    show('lobby', false); show('result', false); show('garage', false); show('hud', true);
    game.screen = 'race';
    music.play('race');
    if (game.mode === 'boss') {
      const K = KINGS[game.opts.race.king], c = careerOf(player.career);
      const series = K.bo > 1 ? `Race ${c.w + c.l + 1} · ${c.w}-${c.l} · first to ${K.bo}` : 'One race, winner takes it';
      msg(`#${K.rank} ${K.name}`, 'warn', `"${K.taunt}" · ${series}`);
    } else msg('Get ready', 'warn', 'Hold GAS · keep the needle in the white LAUNCH zone');
  }

  function pressShift() {
    audio.start();
    const p = game.p;
    if (game.screen !== 'race' || !p || p.state !== 'racing') return;
    game.queue.push('s');
  }
  function pressNitro() { if (game.screen === 'race' && game.p && game.p.state === 'racing') game.queue.push('n'); }

  const EVENTS = {
    launch: ['Great launch', 'good'], spin: ['Wheelspin!', 'warn'], bog: ['Bogged down', 'bad'],
    soft: ['Soft launch', 'warn'], perfect: ['Perfect shift', 'good'], good: ['Good shift', 'good'],
    early: ['Too early', 'warn'], late: ['Too late', 'bad'], nitro: ['Nitro!', 'nos']
  };
  const LAUNCH_SUB = { launch: 'Right in the launch zone', spin: 'Too many revs, the tyre lit up', bog: 'Hold GAS before the green light', soft: 'Not enough revs' };
  function handleEvents() {
    const p = game.p;
    while (game.seen < p.events.length) {
      const ev = p.events[game.seen++];
      const [t, c] = EVENTS[ev] || [ev, 'good'];
      if (LAUNCH_SUB[ev]) { game.launchGrade = t; msg(t, c, LAUNCH_SUB[ev]); } else msg(t, c);
      if (ev === 'nitro') { audio.burst(260, 0.8, 0.5); game.shake = 0.5; $('bNitro').classList.add('used'); }
    }
  }

  function simStep(dt) {
    const g = game, p = g.p, a = g.a;
    g.k++;
    g.clock = g.k * DT;
    if (g.phase === 'stage') {
      let l = 0;
      for (const k of LIGHT_K) if (g.k >= k) l++;
      if (l !== g.light) {
        g.light = l;
        world.setTree(l); count(String(4 - l));
        audio.beep(620, 0.1);
      }
      if (g.k === GREEN_K) {
        // GO: the bike leaves on its own (in drive()), launch quality comes from the revs held
        g.phase = 'race'; g.light = 4;
        world.setTree(4); count('GO!', 'go');
        audio.beep(1240, 0.35);
        g.shake = 0.35;
        $('tacho').classList.remove('staged');
      }
    }
    // the player's inputs for this step, recorded so the server can replay the race
    const gas = !!(input.gas && g.screen === 'race');
    const acts = g.queue.splice(0);
    g.rec.gas(g.k, gas);
    for (const c of acts) g.rec.act(g.k, c);
    const gear0 = p.gear;
    drive(p, g.k, gas, acts);
    if (p.gear !== gear0) { g.shake = 0.2; audio.clunk(); }
    step(p, dt);
    // the rival: AI, a replayed ghost, or a live rider's snapshots
    if (g.mode === 'ai') { updateAI(g.ai, a, g); step(a, dt); }
    else if (g.mode === 'ghost' || g.mode === 'boss') { g.ghostDrv.pre(a, g.k); step(a, dt); }
    else remoteStep(a);
    for (const r of g.mode === 'live' ? [p] : [p, a]) {
      if (r.state === 'racing' && r.x >= TRACK_LEN) {
        r.state = 'finished'; r.finishClock = g.clock; r.trapV = r.v; r.throttle = 0;
        if (r === p) { const won = a.state !== 'finished'; msg(won ? 'Finish!' : 'Finished', won ? 'good' : 'warn'); }
      }
    }
    if (g.screen === 'race') handleEvents();
    if (g.mode === 'live' && g.screen === 'race') liveTick();
    if (g.phase === 'race' && !g.endT) {
      const pd = p.state === 'finished', ad = a.state === 'finished';
      if (pd && (ad || g.clock - p.finishClock > 4)) g.endT = g.clock + 1.6;
      else if (ad && !pd && g.clock - a.finishClock > 20) g.endT = g.clock + 0.3;
      else if (g.mode === 'live' && !pd && g.clock - g.greenAt > 60) g.endT = g.clock + 0.3;
    }
    if (g.endT && g.clock >= g.endT && g.screen === 'race') showResult();
  }

  // ---------- live: snapshots out, the other rider's snapshots in ----------
  const ST = { staged: 0, racing: 1, finished: 2 };
  function liveTick() {
    const g = game, p = g.p;
    if (!live.conn) return;
    if (g.k % 6 === 0 && !g.sentDone) {
      live.conn.send({ t: 'st', k: g.k, x: +p.x.toFixed(2), v: +p.v.toFixed(2), a: +p.a.toFixed(2), rpm: Math.round(p.rpm), g: p.gear, s: ST[p.state], th: p.throttle, n: p.nitroT > 0 ? 1 : 0, sp: p.spinT > 0 ? 1 : 0, c: p.clutchT > 0 ? 1 : 0, fk: p.finishClock ? Math.round(p.finishClock / DT) : 0 });
    }
    if (p.state === 'finished' && !g.sentDone) sendDone();
  }
  function sendDone() {
    if (game.sentDone || !live.conn) return;
    game.sentDone = true;
    live.conn.send({ t: 'done', seed: game.p.seed, tape: game.rec.tape });
  }
  function remoteStep(a) {
    const s = game.remote;
    if (!s) { a.rpm += (a.spec.engine.idle - a.rpm) * 0.05; return; }
    const ahead = Math.min(0.5, Math.max(0, (game.k - s.k) * DT));
    const tx = s.s === 2 ? s.x : s.x + s.v * ahead;
    a.x += (tx - a.x) * 0.25;
    a.v = s.v; a.a = s.a; a.gear = s.g; a.throttle = s.th;
    a.rpm += (s.rpm - a.rpm) * 0.3;
    a.nitroT = s.n ? 1 : 0; a.spinT = s.sp ? 1 : 0; a.clutchT = s.c ? 0.3 : 0;
    a.topV = Math.max(a.topV, a.v);
    a.state = ['staged', 'racing', 'finished'][s.s] || 'staged';
    if (a.state !== 'staged' && a.launchClock === null) a.launchClock = game.greenAt;
    if (a.state === 'finished' && !a.finishClock) { a.finishClock = (s.fk || game.k) * DT; a.trapV = s.v; }
  }

  async function showResult() {
    const g = game, p = g.p, a = g.a, spec = p.spec;
    g.screen = 'result';
    input.gas = false;
    if (g.mode === 'live') sendDone();
    const pd = p.state === 'finished', ad = a.state === 'finished';
    let win = pd && (!ad || p.finishClock < a.finishClock);
    const et = (r) => (r.state === 'finished' && r.launchClock !== null ? r.finishClock - r.launchClock : null);
    let pET = et(p), aET = et(a), aTrap = ad ? a.trapV * 3.6 : null, aTop = a.topV * 3.6;
    const perfect = p.events.filter((e) => e === 'perfect').length;
    let pa = a.events.filter((e) => e === 'perfect').length;
    const launchOf = (r) => { const e = r.events.find((x) => ['launch', 'spin', 'bog', 'soft'].includes(x)); return e ? EVENTS[e][0] : '-'; };
    let aLaunch = g.mode === 'live' ? '-' : launchOf(a);
    const king = g.mode === 'boss' ? KINGS[g.opts.race.king] : null;
    g.kingSeries = false;
    const vsName = g.mode === 'ghost' ? g.rivalName + ' (ghost)' : g.mode === 'live' ? g.rivalName : king ? king.name : 'Rival';

    const t = $('rTitle');
    const paint = (sub) => {
      t.textContent = win ? 'Victory' : 'Defeat';
      t.className = win ? 'win' : 'lose';
      $('rSub').textContent = sub;
      $('rMe').textContent = player.name || 'You';
      $('rOpp').textContent = vsName;
      const f = (x, d = 3) => (x === null || x === undefined ? '-' : x.toFixed(d));
      const tb = $('rBody'); tb.textContent = '';
      const lr = el('tr'); lr.append(el('td', '', 'Launch'), el('td', '', launchOf(p)), el('td', '', aLaunch));
      tb.appendChild(lr);
      const rows = [
        ['402 m time (s)', pET, aET, 3, true],
        ['Trap speed (km/h)', pd ? p.trapV * 3.6 : null, aTrap, 0, false],
        ['Top speed (km/h)', p.topV * 3.6, aTop, 0, false]
      ];
      for (const [k, x, y, d, low] of rows) {
        const tr = el('tr');
        const better = x !== null && y !== null && (low ? x < y : x > y);
        tr.append(el('td', '', k), el('td', better ? 'w' : '', f(x, d)), el('td', '', f(y, d)));
        tb.appendChild(tr);
      }
      const tr = el('tr');
      tr.append(el('td', '', 'Perfect shifts'), el('td', '', `${perfect} / ${spec.gears.length - 1}`), el('td', '', pa === null ? '-' : `${pa} / ${spec.gears.length - 1}`));
      tb.appendChild(tr);
    };
    const subOf = () => {
      if (!pd) return 'You did not reach the finish line.';
      if (win && aET !== null) return `You beat ${vsName} by ${Math.abs(aET - pET).toFixed(3)} s.`;
      if (win) return `${vsName} never made it to the line.`;
      return aET !== null && pET !== null ? `${vsName} won by ${Math.abs(pET - aET).toFixed(3)} s.` : `${vsName} won.`;
    };
    if (g.mode === 'live') { pa = null; paint('Waiting for the official times…'); }
    else paint(subOf());
    $('bAgain').textContent = g.mode === 'live' ? (live.kind === 'room' && live.conn ? 'Rematch' : 'Find another') : g.mode === 'boss' ? 'Kings' : 'Race again';
    renderShare(spec.id);
    $('rXp').textContent = 'Saving…';
    show('hud', false); show('result', true);
    music.play('lobby');
    $('bAgain').focus({ preventScroll: true });

    const lv0 = level();
    const rewardText = (r) => {
      const lv1 = level();
      return `+${r.coins} coins · +${r.xp} XP` + (r.record ? ' · New best!' : '') + (lv1 > lv0 ? ` · Level ${lv1}` : '');
    };
    if (g.mode === 'live') {
      const m = g.liveMsg || await Promise.race([new Promise((res) => { g.liveResult = res; }), sleep(30000).then(() => null)]);
      if (g.screen !== 'result') return;
      if (!m) { $('rSub').textContent = 'No answer from the race server.'; $('rXp').textContent = ''; return; }
      win = m.win;
      pET = m.you.et; aET = m.opp ? m.opp.et : null; aTrap = m.opp && m.opp.finished ? m.opp.trap : null; aTop = m.opp ? m.opp.top : null; pa = m.opp ? m.opp.perfect : null;
      let sub = subOf();
      if (m.tie) sub = 'Dead heat. Same time to the thousandth.';
      if (m.opp && m.opp.left && !m.opp.finished) sub = `${vsName} left the race.` + (win ? ' The win is yours.' : '');
      paint(sub);
      if (m.player) { player = m.player; }
      $('rXp').textContent = m.reward ? rewardText(m.reward) : '';
      renderShare(spec.id);
      return;
    }
    try {
      const r = await api.race({
        bike: spec.id, rider: settings.rider, seed: p.seed, tape: g.rec.tape, mode: g.mode,
        ghost: g.mode === 'ghost' ? g.opts.ghost.id : undefined, win,
        et: pET, trap: pd ? p.trapV * 3.6 : 0, finished: pd, perfect
      });
      if (r.player) player = r.player;
      if (r.reward) {
        // ghost and king races: the server's replay decides the winner
        if ((g.mode === 'ghost' || g.mode === 'boss') && r.reward.win !== win && pd) { win = r.reward.win; paint(subOf()); }
        $('rXp').textContent = rewardText(r.reward) + (r.reward.note ? ' · ' + r.reward.note : '');
      } else $('rXp').textContent = 'Race too soon after the last one, no reward this time.';
      if (king) kingResult(king, r.career);
      renderShare(spec.id);
    } catch (e) {
      gotBanned(e);
      $('rXp').textContent = 'Could not save this race: ' + e.message;
    }
  }

  // the series line under a king race, and the big moment when he falls
  function kingResult(K, c) {
    game.kingSeries = false;
    if (!c) { $('rSub').textContent += ' This king race was not counted.'; return; }
    let line;
    if (c.beat) {
      const b = c.bike ? bikeById(c.bike) : null;
      line = `You took down #${K.rank} ${K.name}! +${fmt(c.coins)} coins · +${fmt(c.xp)} XP` + (b ? ` · The ${b.name} is yours now.` : '');
      $('rTitle').textContent = K.rank === 1 ? 'Raja Gaspol' : 'King down';
      toast(`${K.name}: "${K.lose}"`);
    } else if (c.lost) {
      line = `${K.name} keeps the crown. Series over. Call ${K.name} out again from Kings.`;
    } else {
      line = `Series ${c.w}-${c.l} · first to ${c.need}`;
      game.kingSeries = true;
      $('bAgain').textContent = 'Next race';
    }
    $('rSub').textContent += ' ' + line;
    renderLobby();
  }

  // "Challenge" button: shares a link to race your best run on this bike
  function renderShare(bike) {
    const b = $('bShare');
    const best = player && player.best && player.best[bike];
    b.hidden = !(api.online && best && best.ghost);
    if (!b.hidden) b.dataset.ghost = best.ghost;
  }
  async function shareGhost(id, bike) {
    const b = bikeById(bike);
    const best = player.best[bike];
    const text = `I ran 402 m in ${best.et.toFixed(3)} s on the ${b.name} in GASPOL. Can you beat my ghost?`;
    const url = shareLink({ g: id });
    const r = await share(text, url);
    if (r === 'copied') toast('Link copied. Paste it to a friend.');
    else if (r === 'fail') window.open(whatsapp(text, url), '_blank', 'noopener');
  }

  function raceAgain() {
    if (game.mode === 'ghost') return startRace(game.opts);
    if (game.mode === 'boss') {
      // series still on: straight into the next race; otherwise back to the ladder
      if (game.kingSeries) return challengeKing();
      enterLobby(); return openSheet('kings');
    }
    if (game.mode === 'live') {
      if (live.kind === 'room' && live.conn) {
        live.conn.send({ t: 'again' });
        $('bAgain').disabled = true;
        $('bAgain').textContent = 'Waiting for ' + game.rivalName;
        return;
      }
      return quickMatch();
    }
    return startRace({ mode: 'ai' });
  }

  // ---------- live 1v1 ----------
  const live = { conn: null, kind: null, room: '', opp: null, matched: false, timer: null, left: 0 };
  let sheetLive = false;   // the Online sheet is showing a waiting screen
  function liveStop(cancel = true) {
    clearInterval(live.timer); live.timer = null;
    if (cancel && live.kind === 'quick' && !live.matched && live.room) api.live('cancel', { room: live.room }).catch(() => {});
    if (live.conn) live.conn.close();
    Object.assign(live, { conn: null, kind: null, room: '', opp: null, matched: false });
  }
  // Ready for online? Reconnects after a failed start and signs up riders who
  // only played offline, so nobody is asked for a name they already gave.
  let onlineBusy = false;
  const canOnline = async () => {
    if (onlineBusy) return false;
    if (banOf(player)) { toast(banText(banOf(player))); return false; }
    onlineBusy = true;
    try {
      if (!api.online) {
        toast('Connecting…');
        const p = await api.reconnect();
        if (!api.online) { toast('Could not reach the game server. Check your connection and try again.'); return false; }
        if (p) { player = p; renderLobby(); }
      }
      if (!api.token) {
        const n = (player && player.name) || api.localName();
        if (n) {
          try { player = await api.setName(n); renderLobby(); return true; }
          catch (e) { askName({ note: e.status === 409 ? `"${n}" is taken online. Pick another name, or use your rider key if it is yours.` : e.message }); return false; }
        }
        askName({ note: 'Pick your rider name for online races.' });
        return false;
      }
      return true;
    } finally { onlineBusy = false; }
  };
  function liveJoin(room, kind) {
    live.kind = kind; live.room = room; live.matched = false;
    live.conn = connectLive({ room, bike: settings.bike, rider: settings.rider }, onLive);
  }
  async function quickMatch() {
    if (!(await canOnline())) return;
    liveStop();
    show('result', false);
    if (game.screen !== 'lobby') enterLobby();
    onlineView = 'quick'; openSheet('online');
    let d;
    try { d = await api.live('match'); }
    catch (e) { toast(e.offline ? 'Live races are not available right now.' : e.message); return ghostFallback(); }
    if (onlineView !== 'quick' || !sheetLive) return;
    liveJoin(d.room, 'quick');
    live.left = 12;
    live.timer = setInterval(() => {
      live.left--;
      const c = $('qCount'); if (c) c.textContent = String(Math.max(0, live.left));
      if (live.left <= 0 && !live.matched) { liveStop(); ghostFallback(); }
    }, 1000);
  }
  async function ghostFallback() {
    const g = await api.ghostNear(curBike().id, bestOf(curBike().id));
    sheetLive = false;
    if (g) { toast(`No riders online right now. Racing ${g.name}'s ghost.`); startRace({ mode: 'ghost', ghost: g }); }
    else { toast('No riders online right now. Racing the AI.'); startRace({ mode: 'ai' }); }
  }
  async function createRoom() {
    if (!(await canOnline())) return;
    liveStop();
    try { const d = await api.live('room'); liveJoin(d.room, 'room'); onlineView = 'room'; openSheet('online'); }
    catch (e) { toast(e.offline ? 'Live races are not available right now.' : e.message); }
  }
  async function joinRoom(code) {
    code = String(code || '').trim().toUpperCase();
    if (!(await canOnline())) { pendingLink = { room: code }; return; }
    if (!/^[A-Z0-9]{5}$/.test(code)) { toast('Room codes have 5 letters and numbers.'); return; }
    liveStop();
    liveJoin(code, 'room');
    onlineView = 'join'; openSheet('online');
  }
  async function onLive(m) {
    if (m.t === 'opp') {
      live.matched = true; live.opp = m;
      clearInterval(live.timer); live.timer = null;
      show('result', false);
      $('bAgain').disabled = false;
      if (game.screen === 'race') return;
      if (game.screen !== 'lobby') enterLobby(false);
      toast('vs ' + m.name + ' · getting ready');
      game.starting = true;
      try { await prepareRace({ mode: 'live', opp: m }); } finally { game.starting = false; }
      if (live.conn) live.conn.send({ t: 'ready' });
    } else if (m.t === 'go') {
      if (game.mode === 'live' && game.p) beginRace();
    } else if (m.t === 'ost') {
      game.remote = m;
    } else if (m.t === 'result') {
      game.liveMsg = m;
      if (game.liveResult) game.liveResult(m);
    } else if (m.t === 'left') {
      toast(m.name + ' left');
      if (game.screen === 'result' && live.kind === 'room') { $('bAgain').disabled = false; $('bAgain').textContent = 'Find another'; live.kind = 'quick'; if (live.conn) live.conn.close(); live.conn = null; }
      if (sheetLive && live.kind === 'room') openSheet('online');
    } else if (m.t === 'again') {
      if (game.screen === 'result') toast((live.opp ? live.opp.name : 'Your rival') + ' wants a rematch');
    } else if (m.t === 'full') {
      toast(m.error || 'That room is full.');
      liveStop(false); if (sheetLive) { onlineView = 'menu'; openSheet('online'); }
    } else if (m.t === 'closed') {
      const was = live.conn; live.conn = null;
      if (!was) return;
      if (game.screen === 'race' && game.mode === 'live') toast('Connection lost. Finish the run, it still counts here.');
      else if (sheetLive) { toast('Could not reach the race server.'); onlineView = 'menu'; openSheet('online'); }
    }
  }

  // links: ?room=CODE (join a friend) and ?g=ID (race a ghost)
  let pendingLink = (() => {
    const q = new URLSearchParams(location.search);
    const l = { room: q.get('room'), g: q.get('g'), ref: q.get('ref') };
    // an invite counts only for a phone with no rider yet
    if (l.ref) { l.refNew = !api.token; api.keepRef(l.ref); }
    if (l.room || l.g || l.ref) { try { history.replaceState(history.state, '', location.pathname); } catch {} return l; }
    return null;
  })();
  async function handleLink() {
    if (!pendingLink || !player) return;
    const l = pendingLink; pendingLink = null;
    if (l.ref && !l.refNew) toast('Invite links are for new riders. Share your own from Invite to earn coins.');
    if (!api.online) return;
    if (l.room) return joinRoom(l.room);
    if (l.g) {
      try { const g = await api.ghost(l.g); challenge = g; onlineView = 'challenge'; openSheet('online'); }
      catch (e) { toast(e.message); }
    }
  }
  let challenge = null, onlineView = 'menu';

  function onlineSheet(body) {
    sheetLive = false;
    if (!api.online) { body.appendChild(el('p', 'note', 'Online racing works when you play at hairiamri.buzz/gaspol.')); return; }
    const v = onlineView;
    if (v === 'quick') {
      sheetLive = true;
      const w = el('div', 'wait');
      w.append(el('span', 'tagline', 'Quick match · ' + curBike().name), el('h3', '', 'Finding a rider'), el('b', 'big', ''), el('p', '', "If nobody is online, you race a real player's ghost."));
      w.querySelector('b').id = 'qCount'; w.querySelector('b').textContent = String(live.left || 12);
      w.appendChild(btn('ghost', 'Cancel', () => { liveStop(); onlineView = 'menu'; openSheet('online'); }));
      body.appendChild(w); return;
    }
    if (v === 'room' || v === 'join') {
      sheetLive = true;
      const w = el('div', 'wait');
      if (v === 'room') {
        const url = shareLink({ room: live.room });
        const text = `Race me in GASPOL. Room ${live.room}:`;
        w.append(el('span', 'tagline', 'Your room'), el('b', 'code', live.room), el('p', '', 'Send this to a friend. The race starts when they join.'));
        const row = el('div', 'row');
        const wa = el('a', 'cta wa', 'WhatsApp'); wa.href = whatsapp(text, url); wa.target = '_blank'; wa.rel = 'noopener';
        row.append(wa, btn('mini', 'Share link', async () => { const r = await share(text, url); if (r === 'copied') toast('Link copied.'); }));
        w.appendChild(row);
      } else w.append(el('span', 'tagline', 'Room ' + live.room), el('h3', '', 'Joining'));
      w.appendChild(el('p', 'note', live.matched ? 'Rider found.' : 'Waiting for the other rider…'));
      w.appendChild(btn('ghost', 'Cancel', () => { liveStop(); onlineView = 'menu'; openSheet('online'); }));
      body.appendChild(w); return;
    }
    if (v === 'challenge' && challenge) {
      const c = el('article', 'card on chal');
      const cb = BIKES.find((b) => b.id === challenge.bike);
      c.append(el('span', 'tagline', 'Challenge'), el('h3', '', challenge.name + ' · ' + challenge.et.toFixed(3) + ' s'), el('p', '', 'Their best 402 m run' + (cb ? ' on the ' + cb.name : '') + '. Beat the ghost.'));
      const g = challenge;
      const row = el('div', 'row'); row.appendChild(btn('mini', 'Race now', () => { onlineView = 'menu'; startRace({ mode: 'ghost', ghost: g }); }));
      c.appendChild(row);
      body.appendChild(c);
    }
    const cards = el('div', 'cards');
    const card = (tag, title, text) => { const c = el('article', 'card'); c.append(el('span', 'tagline', tag), el('h3', '', title), el('p', '', text)); cards.appendChild(c); return c; };
    const q = card('Live', 'Quick match', "Race a rider online right now. Nobody there in 12 seconds? You race a real player's ghost.");
    const r1 = el('div', 'row'); r1.appendChild(btn('mini', 'Find a race', quickMatch)); q.appendChild(r1);
    const f = card('Live', 'Race a friend', 'Make a room and send the code, or type the code a friend sent you.');
    const r2 = el('div', 'row'); r2.appendChild(btn('mini', 'Make a room', createRoom)); f.appendChild(r2);
    const form = el('form', 'join');
    const inp = document.createElement('input'); inp.maxLength = 5; inp.placeholder = 'CODE'; inp.autocomplete = 'off'; inp.setAttribute('aria-label', 'Room code'); inp.autocapitalize = 'characters';
    const jb = el('button', 'mini', 'Join'); jb.type = 'submit';
    form.append(inp, jb);
    form.addEventListener('submit', (e) => { e.preventDefault(); joinRoom(inp.value); });
    f.appendChild(form);
    const best = player && player.best && player.best[curBike().id];
    const gc = card('Ghost', 'Your ghost', best && best.ghost ? `Your best ${best.et.toFixed(3)} s on the ${curBike().name}. Send it to a friend to beat.` : 'Finish a race on this bike and your best run becomes a ghost friends can race.');
    if (best && best.ghost) { const r3 = el('div', 'row'); r3.appendChild(btn('mini', 'Challenge a friend', () => shareGhost(best.ghost, curBike().id))); gc.appendChild(r3); }
    body.appendChild(cards);
    ghostList(body);
  }
  async function ghostList(body) {
    const h = el('h3', 'lbh', 'Ghosts to beat · ' + curBike().name);
    const lb = el('table', 'tbl');
    body.append(h, lb);
    const rows = await api.leaderboard(curBike().id);
    if (!rows || !rows.length) { lb.appendChild(el('caption', '', 'No ghosts on this bike yet.')); return; }
    ghostRows(lb, rows);
  }
  function ghostRows(lb, rows) {
    rows.forEach((r, i) => {
      const tr = el('tr');
      const td = el('td', 'go');
      if (r.ghost && r.name !== player.name) {
        const b = btn('mini', 'Race', async () => {
          try { const g = await api.ghost(r.ghost); startRace({ mode: 'ghost', ghost: g }); } catch (e) { toast(e.message); }
        });
        b.setAttribute('aria-label', 'Race the ghost of ' + r.name);
        td.appendChild(b);
      }
      tr.append(el('td', '', `${i + 1}. ${r.name}`), el('td', '', r.et.toFixed(3) + ' s'), td);
      lb.appendChild(tr);
    });
  }
  function btn(cls, text, fn) { const b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', fn); return b; }

  // ---------- controls ----------
  const GAS = new Set(['ArrowUp', 'KeyW']), SHIFT = new Set(['Space', 'ArrowRight', 'KeyD']), NOS = new Set(['KeyN', 'ShiftLeft', 'ShiftRight']);
  addEventListener('keydown', (e) => {
    if (!$('nameBox').hidden) return;
    if (!$('sheet').hidden) { if (e.code === 'Escape') closeSheet(); return; }
    if (game.screen === 'garage') { if (e.code === 'Escape') enterLobby(); return; }
    if (game.screen === 'lobby' && e.code === 'Enter' && document.activeElement === document.body) { startRace({ mode: 'ai' }); return; }
    if (game.screen === 'result') {
      if (e.code === 'KeyR') raceAgain();
      if (e.code === 'Escape') enterLobby();
      return;
    }
    if (game.screen !== 'race') return;
    if (GAS.has(e.code)) { input.gas = true; audio.start(); e.preventDefault(); }
    else if (SHIFT.has(e.code)) { if (!e.repeat) pressShift(); e.preventDefault(); }
    else if (NOS.has(e.code)) { pressNitro(); e.preventDefault(); }
    else if (e.code === 'Escape') enterLobby();
    else if (e.code === 'KeyR' && game.mode === 'ai') startRace({ mode: 'ai' });
  });
  addEventListener('keyup', (e) => { if (GAS.has(e.code)) input.gas = false; });
  addEventListener('blur', () => { input.gas = false; });

  const hold = (btn, on, off) => {
    btn.addEventListener('pointerdown', (e) => { e.preventDefault(); btn.setPointerCapture(e.pointerId); btn.classList.add('down'); on(); });
    const up = () => { if (!btn.classList.contains('down')) return; btn.classList.remove('down'); off(); };
    btn.addEventListener('pointerup', up);
    btn.addEventListener('pointercancel', up);
    btn.addEventListener('lostpointercapture', up);
    btn.addEventListener('contextmenu', (e) => e.preventDefault());
  };
  hold($('bGas'), () => { input.gas = true; audio.start(); }, () => { input.gas = false; });
  $('bShift').addEventListener('pointerdown', (e) => { e.preventDefault(); $('bShift').classList.add('down'); pressShift(); });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) $('bShift').addEventListener(ev, () => $('bShift').classList.remove('down'));
  $('bNitro').addEventListener('pointerdown', (e) => { e.preventDefault(); pressNitro(); });
  for (const b of [$('bShift'), $('bNitro')]) b.addEventListener('contextmenu', (e) => e.preventDefault());

  $('bStart').addEventListener('click', () => startRace({ mode: 'ai' }));
  $('bOnline').addEventListener('click', async () => { if (!(await canOnline())) return; onlineView = challenge ? 'challenge' : 'menu'; openSheet('online'); });
  $('bAgain').addEventListener('click', raceAgain);
  $('bShare').addEventListener('click', () => shareGhost($('bShare').dataset.ghost, game.p.spec.id));
  $('bMenu').addEventListener('click', enterLobby);
  $('bQuit').addEventListener('click', enterLobby);
  // ---- full screen ----
  const root = document.documentElement;
  const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement;
  const fsOk = !!(root.requestFullscreen || root.webkitRequestFullscreen);
  const enterFs = () => {
    const req = root.requestFullscreen || root.webkitRequestFullscreen;
    if (!req || fsEl()) return;
    Promise.resolve(req.call(root, { navigationUI: 'hide' })).then(() => screen.orientation?.lock?.('landscape').catch(() => {})).catch(() => {});
  };
  const iosTab = /iP(hone|od|ad)/.test(navigator.userAgent) && !navigator.standalone && !matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches;
  const toggleFs = () => {
    if (!fsOk) { toast('For full screen on iPhone: tap Share, then Add to Home Screen, and open GASPOL from there.'); return; }
    if (fsEl()) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    else enterFs();
  };
  const syncFs = () => {
    const on = !!fsEl();
    for (const b of [$('lFs'), $('bFs'), $('rFs')]) {
      b.hidden = !fsOk && !iosTab;
      b.querySelector('use').setAttribute('href', on ? '#i-shrink' : '#i-expand');
      if (b.id === 'rFs') { b.hidden = on || !fsOk; continue; }
      b.setAttribute('aria-label', on ? 'Exit full screen' : 'Full screen');
    }
  };
  for (const b of [$('lFs'), $('bFs')]) b.addEventListener('click', toggleFs);
  $('rFs').addEventListener('click', enterFs);
  document.addEventListener('fullscreenchange', syncFs);
  document.addEventListener('webkitfullscreenchange', syncFs);
  syncFs();
  window.gaspolEnterFs = enterFs;

  // ---- phone/browser back button: stay in the game ----
  // A guard history entry sits on top; back pops it, we handle it in-game and put it back.
  let exitArmed = 0;
  const guard = () => { try { history.pushState({ gaspol: 1 }, ''); } catch {} };
  guard();
  addEventListener('popstate', () => {
    if (!$('nameBox').hidden && player) show('nameBox', false);
    else if (!$('sheet').hidden) closeSheet();
    else if (game.screen === 'garage') enterLobby();
    else if (game.screen === 'race' || game.screen === 'result') enterLobby();
    else if (game.screen === 'lobby') {
      if (performance.now() - exitArmed < 2000) { history.back(); return; }
      exitArmed = performance.now();
      toast('Press back again to leave GASPOL');
    }
    guard();
  });

  $('bMute').addEventListener('click', () => {
    const on = !(settings.sfx || settings.music);
    settings.sfx = on; settings.music = on; saveSettings();
    applySfx(); music.refresh();
    $('bMute').classList.toggle('off', !on);
  });
  $('bPrev').addEventListener('click', () => stepBike(-1));
  $('bNext').addEventListener('click', () => stepBike(1));
  $('lPrev').addEventListener('click', () => pickLoc(settings.loc - 1));
  $('lNext').addEventListener('click', () => pickLoc(settings.loc + 1));
  $('dPrev').addEventListener('click', () => { settings.diff = Math.max(0, settings.diff - 1); saveSettings(); renderLobby(); });
  $('dNext').addEventListener('click', () => { settings.diff = Math.min(DIFFS.length - 1, settings.diff + 1); saveSettings(); renderLobby(); });
  $('pCard').addEventListener('click', () => openSheet('profile'));
  $('lSet').addEventListener('click', () => openSheet('settings'));
  $('lChat').addEventListener('click', () => openSheet('chat'));
  document.querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => {
    const t = b.dataset.tab;
    if (t === 'home') closeSheet();
    else if (t === 'garage') openGarage();
    else openSheet(t === 'rewards' ? 'invite' : t);
  }));
  $('sClose').addEventListener('click', closeSheet);
  $('sheet').addEventListener('pointerdown', (e) => { if (e.target === $('sheet')) closeSheet(); });

  // ---------- frame loop ----------
  const tmp = new THREE.Vector3();
  let last = performance.now(), acc = 0;

  function riderPhase(r, isPlayer) {
    if (r.state === 'staged') return { phase: game.phase === 'stage' || game.phase === 'race' ? 'staged' : 'idle' };
    if (r.state === 'racing') return { phase: 'race' };
    const p = game.p, a = game.a;
    const won = isPlayer ? p.finishClock && (!a.finishClock || p.finishClock < a.finishClock)
      : a.finishClock && (!p.finishClock || a.finishClock < p.finishClock);
    return { phase: 'finish', win: !!won };
  }

  function visuals(dt, t) {
    const g = game;
    for (const [r, v, key, isP] of [[g.p, pVis, 'p', true], [g.a, aVis, 'a', false]]) {
      if (!r || !v) continue;
      let wh = 0;
      if (r.state === 'racing') wh = Math.max(0, Math.min(0.3, (r.a - 3.5) * 0.045 + (r.nitroT > 0 ? 0.06 : 0) + (r.clutchT > 0 ? 0.08 : 0)));
      v.update(r.x, r.v, dt, wh);
      v.riderUpdate({ dt, speed01: r.v / r.spec.topSpeed, rpm01: r.rpm / r.spec.engine.limiter, ...riderPhase(r, isP) });
      // tyre smoke: a burnout on a wheelspin launch, a little on every hard launch
      if (r.state === 'racing' && (r.spinT > 0 || r.clutchT > 0.2)) {
        const n = r.spinT > 0 ? 3 : 1;
        for (let i = 0; i < n; i++) {
          tmp.set(r.x - 0.05, 0.12, v.root.position.z + (Math.random() - 0.5) * 0.1);
          fx.puff(tmp, r.spinT > 0 ? 1.4 : 0.7, r.spinT > 0 ? 1.3 : 0.8, 'tyre');
        }
      }
      // exhaust wisps while revving on the line
      if (r.state === 'staged' && r.rpm > r.spec.engine.idle * 2 && Math.random() < 0.3) {
        v.root.updateMatrixWorld(); v.exhaustWorld(tmp); fx.puff(tmp, 0.5, 0.4, 'exhaust');
      }
      fx.setFlame(key, v.tilt, v.model.exhaust, r.nitroT > 0, t);
    }
  }

  function cameraRace(dt) {
    const g = game, p = g.p;
    const sp = p.v / p.spec.topSpeed, nos = p.nitroT > 0 ? 1 : 0;
    g.zoom += (sp + nos * 0.2 - g.zoom) * Math.min(1, dt * 1.8);
    const z = g.zoom;
    const px = pVis.root.position.x;
    const tx = px + 1.0 + z * 2.2;
    camera.position.set(tx - 0.6, 1.5 + z * 0.9, LANE_P + 6.4 + z * 4.6);
    g.shake = Math.max(0, g.shake - dt * 1.6);
    const sh = g.shake * 0.12 + nos * 0.02 + (p.state === 'racing' ? sp * 0.008 : 0);
    camera.position.x += (Math.random() - 0.5) * sh;
    camera.position.y += (Math.random() - 0.5) * sh;
    camera.lookAt(tx + 0.4, 0.45, LANE_A * 0.35);
    const fov = 38 + z * 10 + nos * 4;
    if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
    world.followShadow(px);
    world.tree.visible = true;
  }

  function cameraLobby(t) {
    const st = $('stage'), w = st.clientWidth, h = st.clientHeight, portrait = h > w;
    const cx = 0.72, cz = LANE_P, r = portrait ? 6.2 : 4.4;
    const a = 0.32 + Math.sin(t * 0.12) * 0.1;
    camera.position.set(cx + Math.sin(a) * r, 0.9 + Math.sin(t * 0.21) * 0.04, cz + Math.cos(a) * r);
    camera.lookAt(cx, portrait ? 0.95 : 0.78, cz);
    if (camera.fov !== 34) { camera.fov = 34; camera.updateProjectionMatrix(); }
    if (portrait) camera.setViewOffset(w, h, 0, h * 0.06, w, h);
    else camera.setViewOffset(w, h, -w * 0.05, h * 0.07, w, h);
    world.followShadow(0);
    world.tree.visible = false;
  }

  function hud() {
    const p = game.p, a = game.a;
    if (!p) return;
    const e = p.spec.engine;
    const n = Math.round(Math.min(1, p.rpm / tachoMax) * segs.length);
    if (n !== lit) { segs.forEach((s, i) => s.setAttribute('opacity', i < n ? '1' : '.16')); lit = n; }
    const shiftNow = p.state === 'racing' && p.rpm / e.redline >= 0.88 && p.gear < p.spec.gears.length - 1;
    $('tacho').classList.toggle('shiftnow', shiftNow);
    $('bShift').classList.toggle('ready', shiftNow);
    $('gear').textContent = String(p.gear + 1);
    $('spd').textContent = Math.round(p.v * 3.6);
    $('mP').style.left = Math.min(100, (p.x / TRACK_LEN) * 100) + '%';
    $('mA').style.left = Math.min(100, (a.x / TRACK_LEN) * 100) + '%';
    $('nBar').style.width = (p.nitroT > 0 ? (p.nitroT / 2.6) * 100 : p.nitro * 100) + '%';
  }

  function sound() {
    const p = game.p, a = game.a;
    if (!p) return;
    audio.set(p.rpm, p.throttle && p.shiftT <= 0 ? 1 : 0.05, true);
    const gap = Math.abs(a.x - p.x);
    audio.setRival(a.rpm, a.throttle && a.shiftT <= 0 ? 1 : 0.05, Math.max(0, 1 - gap / 60));
    audio.setRoad(Math.min(1, p.v / p.spec.topSpeed), p.state === 'racing' && p.spinT > 0 ? 1 : 0);
  }

  // resolution: auto adapts to the frame rate; high/low are fixed
  let perfT = 0, perfN = 0, perfCool = 0;
  function applyQuality() {
    if (settings.quality === 'high') for (let i = 0; i < 8; i++) world.setQuality(1);
    if (settings.quality === 'low') { for (let i = 0; i < 8; i++) world.setQuality(-1); world.setQuality(1); }
  }
  function autoQuality(raw) {
    if (settings.quality !== 'auto' || document.hidden) return;
    perfT += raw; perfN++;
    if (perfT < 2) return;
    const fps = perfN / perfT;
    perfT = 0; perfN = 0;
    if (perfCool > 0) { perfCool--; return; }
    if (fps < 48 && world.setQuality(-1)) perfCool = 1;
    else if (fps > 58 && world.setQuality(1)) perfCool = 3;
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const raw = Math.min(0.25, (now - last) / 1000);
    const dt = Math.min(0.05, raw);
    last = now;
    autoQuality(raw);
    const t = now / 1000;
    if (game.screen === 'garage' && garage) {
      if (rev) revFrame(now); else audio.set(curBike().engine.idle, 0, false);
      audio.setRival(0, 0, 0); audio.setRoad(0, 0);
      garage.render(dt, t);
      return;
    }
    if ((game.screen === 'race' || game.screen === 'result') && game.p) {
      acc += dt;
      while (acc >= DT) { simStep(DT); acc -= DT; }
      visuals(dt, t);
      cameraRace(dt);
      if (game.screen === 'race') hud();
      sound();
    } else {
      acc = 0;
      if (pVis) { pVis.update(0, 0, dt, 0); pVis.riderUpdate({ dt, speed01: 0, rpm01: 0.12, phase: 'idle' }); }
      cameraLobby(t);
      audio.set(curBike().engine.idle, 0, game.screen === 'lobby');
      audio.setRival(0, 0, 0); audio.setRoad(0, 0);
    }
    fx.update(dt, camera, game.p ? game.p.v / game.p.spec.topSpeed : 0);
    world.render();
  }

  // ---------- splash, loading, start ----------
  const TIPS = [
    'Hold GAS on the lights and keep the needle in the white LAUNCH zone.',
    'Too many revs at green and the tyre spins up in smoke.',
    'Shift when the green segments flash for a PERFECT shift.',
    'Save your nitro for the second half of the strip.',
    'Win races to earn coins, then buy a faster bike in the Garage.'
  ];
  let done = 0, total = 1;
  function progress(label) {
    done++;
    const pct = Math.min(100, Math.round((done / total) * 100));
    $('loadBar').style.width = pct + '%';
    $('loadPct').textContent = pct + '%';
    if (label) $('loadTxt').textContent = label;
  }
  const job = (p, label) => Promise.resolve(p).catch((e) => console.warn(e)).finally(() => progress(label));

  function unlock() { audio.start(); applySfx(); music.play('lobby'); }

  async function boot(d = {}) {
    const t0 = performance.now();
    let tip = 0;
    $('loadTip').textContent = TIPS[0];
    const tipT = setInterval(() => { tip = (tip + 1) % TIPS.length; $('loadTip').textContent = TIPS[tip]; }, 2600);
    applyQuality();
    requestAnimationFrame((n) => { last = n; frame(n); });

    total = 6 + BASE_BIKES.length;
    await Promise.all([
      job(loadManifest(), 'Reading garage'),
      job(api.boot().then((r) => {
        player = r.player; catalog = r.catalog;
        BIKES = BIKES.concat(catalogBikes(catalog));
        RIDERS = RIDERS.concat(catalogRiders(catalog));
      }), 'Signing in')
    ]);
    if (player && !owns('bike', settings.bike)) settings.bike = BASE_BIKES[0].id;
    if (!RIDERS.some((r) => r.id === settings.rider)) settings.rider = 'drag';
    await Promise.all([
      job(Promise.all([loadBanners(BANNERS.folder, BANNERS.max), loadBannerUrls(catalogBanners(catalog))]).then(([a, b]) => { banners = a.concat(b).slice(0, 16); }), 'Hanging banners'),
      ...BASE_BIKES.map((b) => job(preloadGLB(b.model.url), 'Rolling out ' + b.name)),
      job(loadRiderGLTF(riderById(settings.rider).url), 'Suiting up ' + riderById(settings.rider).name),
      job(loadRiderGLTF(rivalRider().url), 'Rival arriving')
    ]);
    await job(applyLocation(settings.loc), 'Building ' + LOCATIONS[settings.loc].name);
    await job(rebuildPreview(), 'Warming tyres');
    while (performance.now() - t0 < 2800) await sleep(100);
    clearInterval(tipT);
    // nothing in the lobby may keep a rider stuck on the splash
    try { if (player) renderLobby(); } catch (e) { console.error(e); }

    const go = () => {
      $('splash').classList.add('out');
      setTimeout(() => show('splash', false), 500);
      try {
        if (!player) {
          game.screen = 'name'; askName();
          const code = api.online && api.pendingRef;
          if (code) api.refName(code).then((n) => {
            if (n && !player && !$('nameBox').hidden) {
              $('nameErr').textContent = `${n} invited you. Finish 3 races and ${n} gets 1,300 coins.`;
              $('nameErr').classList.add('info');
            }
          });
        } else enterLobby();
      }
      catch (e) { console.error(e); toast('Something went wrong. Pull down to reload.'); }
    };
    if (d.screen) {
      addEventListener('pointerdown', unlock, { once: true });
      go();
      return;
    }
    show('loadBox', false);
    show('bTap', true);
    $('bTap').focus({ preventScroll: true });
    $('bTap').addEventListener('click', () => { if (matchMedia('(pointer: coarse)').matches) window.gaspolEnterFs?.(); unlock(); go(); }, { once: true });
  }

  window.claude?.hot?.snapshot?.(() => ({ screen: game.screen === 'splash' ? '' : 'lobby' }));
  window.claude?.hot?.ready ? window.claude.hot.ready(boot) : boot(window.claude?.hot?.data ?? {});
}
