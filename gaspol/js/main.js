import * as THREE from 'three';
import { BIKES as BASE_BIKES, DIFFS, TRACK_LEN, LOCATIONS, BANNERS, RIDERS as BASE_RIDERS, MUSIC, PRICES } from './config.js';
import { createWorld } from './scene.js';
import { BikeVisual, preloadGLB } from './bike.js';
import { Rider, loadRiderGLTF } from './rider.js';
import { createRacer, step, launch, shift, useNitro } from './physics.js';
import { createAI, updateAI } from './ai.js';
import { FX } from './fx.js';
import { EngineAudio } from './audio.js';
import { loadBanners, loadBannerUrls, loadManifest } from './assets.js';
import { api, catalogBikes, catalogRiders, catalogBanners } from './api.js';
import { createGarage } from './garage.js';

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

  const game = {
    screen: 'splash', phase: 'idle', clock: 0, light: 0, greenAt: 0, sched: [],
    p: null, a: null, ai: null, shake: 0, endT: 0, seen: 0, starting: false, zoom: 0, launchGrade: ''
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
    const f = (x) => Math.max(0.08, Math.min(1, x));
    return [
      ['Power', f((b.engine.power - 1.8) / 0.9)],
      ['Accel', f((b.engine.power / b.gears[0] - 5) / 5)],
      ['Top speed', f((b.topSpeed - 28) / 26)],
      ['Shifting', f((0.34 - b.shiftTime) / 0.2)]
    ];
  }
  function fillStats(node, b) {
    node.textContent = '';
    for (const [k, v] of bikeStats(b)) {
      node.appendChild(el('span', '', k));
      const seg = el('div', 'seg');
      const on = Math.round(v * 10);
      for (let i = 0; i < 10; i++) seg.appendChild(el('i', i < on ? 'on' : ''));
      node.appendChild(seg);
    }
  }
  const bestOf = (id) => player && player.best && player.best[id] ? player.best[id].et : null;
  function renderLobby() {
    const b = curBike(), l = LOCATIONS[settings.loc];
    $('bName').textContent = b.name;
    fillStats($('bStats'), b);
    const be = $('bBest'); be.textContent = '';
    if (bestOf(b.id)) { be.append('Best 402 m '); be.appendChild(el('b', '', bestOf(b.id).toFixed(3) + ' s')); }
    else be.textContent = 'No best time yet';
    $('lName').textContent = l.name; $('lTime').textContent = l.time;
    $('dName').textContent = DIFFS[settings.diff].name;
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

  function enterLobby() {
    game.screen = 'lobby'; game.p = null; game.a = null; input.gas = false;
    dropVis(aVis); aVis = null;
    fx.clear();
    if (pVis) { pVis.pitch = 0; pVis.update(0, 0, 0, 0); }
    world.setTree(0);
    show('hud', false); show('result', false); show('nameBox', false); show('garage', false); show('lobby', true);
    renderLobby();
    music.play('lobby');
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
    const list = $('gList'); list.textContent = '';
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
    const b = bikeById(gSel);
    $('gTag').textContent = b.custom ? 'New arrival' : b.id === 'kapcai110' ? 'Starter bike' : 'Classic';
    $('gName').textContent = b.name;
    $('gBlurb').textContent = b.blurb || '';
    fillStats($('gStats'), b);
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
    if (reload) garage.show(b, custom[b.id] ? custom[b.id].buf : b.model && b.model.url);
  }
  $('gAct').addEventListener('click', async () => {
    const b = bikeById(gSel);
    if (owns('bike', b.id)) { await equipBike(b.id); renderGarage(false); toast(b.name + ' is ready on the start line.'); return; }
    const btn = $('gAct'); btn.disabled = true; btn.textContent = 'Buying…';
    try {
      player = await api.buy('bike:' + b.id, catalog);
      await equipBike(b.id);
      toast(b.name + ' bought. It is your ride now.');
    } catch (e) { toast(e.message); }
    renderGarage(false);
  });
  $('gBack').addEventListener('click', enterLobby);
  $('gDrag').addEventListener('pointerdown', (e) => { $('gDrag').setPointerCapture(e.pointerId); garage && garage.onDown(e); });
  $('gDrag').addEventListener('pointermove', (e) => garage && garage.onMove(e));
  for (const ev of ['pointerup', 'pointercancel']) $('gDrag').addEventListener(ev, () => garage && garage.onUp());

  // ---------- sheets ----------
  function openSheet(kind) {
    const body = $('sBody'); body.textContent = '';
    const titles = { rider: 'Rider', records: 'Records', settings: 'Settings' };
    $('sTitle').textContent = titles[kind];
    if (kind === 'rider') riderSheet(body);
    if (kind === 'records') recordsSheet(body);
    if (kind === 'settings') settingsSheet(body);
    show('sheet', true);
    $('sClose').focus({ preventScroll: true });
  }
  function closeSheet() { show('sheet', false); }

  function riderSheet(body) {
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
        openSheet('rider');
        await rebuildPreview();
      });
      const row = el('div', 'row'); row.appendChild(b); card.appendChild(row);
      wrap.appendChild(card);
    }
    body.appendChild(wrap);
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
    rows.forEach((r, i) => { const tr = el('tr'); tr.append(el('td', '', `${i + 1}. ${r.name}`), el('td', '', r.et.toFixed(3) + ' s')); lb.appendChild(tr); });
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
  function askName() {
    $('nameIn').value = (player && player.name) || '';
    $('nameErr').textContent = '';
    show('nameBox', true);
    setTimeout(() => $('nameIn').focus(), 50);
  }
  $('nameForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = $('nameIn').value.trim().replace(/\s+/g, '_');
    if (!/^[A-Za-z0-9_.-]{2,14}$/.test(v)) { $('nameErr').textContent = 'Use 2 to 14 letters, numbers, _ . or -'; return; }
    const btn = $('nameForm').querySelector('button'); btn.disabled = true;
    try {
      player = await api.setName(v.toUpperCase());
    } catch (err) {
      $('nameErr').textContent = err.message; btn.disabled = false; return;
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
  async function startRace() {
    if (game.starting) return;
    game.starting = true;
    closeSheet();
    audio.start(); applySfx();
    await locReady;
    const spec = curBike();
    if (!pVis || pVis.spec !== spec) await rebuildPreview();
    dropVis(aVis);
    aVis = await makeVisual(spec, LANE_A, AI_COLOR, rivalRider());
    for (const v of [pVis, aVis]) { v.pitch = 0; v.angle = 0; v.update(0, 0, 0, 0); }
    fx.clear();

    game.p = createRacer(spec);
    game.a = createRacer(spec, DIFFS[settings.diff].perf);
    game.ai = createAI(DIFFS[settings.diff], spec);
    Object.assign(game, { phase: 'stage', clock: 0, light: 0, endT: 0, seen: 0, shake: 0, zoom: 0, launchGrade: '' });
    // 3 - 2 - 1 - GO, one second apart
    const t0 = 1.6;
    game.sched = [t0, t0 + 1, t0 + 2];
    game.greenAt = t0 + 3;
    world.setTree(0);
    buildTacho(spec);
    $('tacho').classList.add('staged');
    $('bNitro').classList.remove('used');
    $('hName').textContent = player.name || 'YOU';
    camera.clearViewOffset();
    show('lobby', false); show('result', false); show('garage', false); show('hud', true);
    game.screen = 'race';
    game.starting = false;
    music.play('race');
    msg('Get ready', 'warn', 'Hold GAS · keep the needle in the white LAUNCH zone');
  }

  function pressShift() {
    audio.start();
    const p = game.p;
    if (game.screen !== 'race' || !p || p.state !== 'racing') return;
    const before = p.gear;
    shift(p);
    if (p.gear !== before) { game.shake = 0.2; audio.clunk(); }
  }
  function pressNitro() { if (game.screen === 'race' && game.p) useNitro(game.p); }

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
    g.clock += dt;
    if (g.phase === 'stage') {
      let l = 0;
      for (const t of g.sched) if (g.clock >= t) l++;
      if (l !== g.light) {
        g.light = l;
        world.setTree(l); count(String(4 - l));
        audio.beep(620, 0.1);
      }
      if (g.clock >= g.greenAt) {
        // GO: the bike leaves on its own, launch quality comes from the revs held
        g.phase = 'race'; g.light = 4;
        world.setTree(4); count('GO!', 'go');
        audio.beep(1240, 0.35);
        p.throttle = input.gas ? 1 : 0;
        launch(p, g.clock);
        g.shake = 0.35;
        $('tacho').classList.remove('staged');
      }
    }
    p.throttle = input.gas && p.state !== 'finished' && g.screen === 'race' ? 1 : 0;
    updateAI(g.ai, a, g);
    step(p, dt);
    step(a, dt);
    for (const r of [p, a]) {
      if (r.state === 'racing' && r.x >= TRACK_LEN) {
        r.state = 'finished'; r.finishClock = g.clock; r.trapV = r.v; r.throttle = 0;
        if (r === p) { const won = a.state !== 'finished'; msg(won ? 'Finish!' : 'Finished', won ? 'good' : 'warn'); }
      }
    }
    if (g.screen === 'race') handleEvents();
    if (g.phase === 'race' && !g.endT) {
      const pd = p.state === 'finished', ad = a.state === 'finished';
      if (pd && (ad || g.clock - p.finishClock > 4)) g.endT = g.clock + 1.6;
      else if (ad && !pd && g.clock - a.finishClock > 20) g.endT = g.clock + 0.3;
    }
    if (g.endT && g.clock >= g.endT && g.screen === 'race') showResult();
  }

  async function showResult() {
    const g = game, p = g.p, a = g.a, spec = p.spec;
    g.screen = 'result';
    input.gas = false;
    const pd = p.state === 'finished', ad = a.state === 'finished';
    const win = pd && (!ad || p.finishClock < a.finishClock);
    const et = (r) => (r.state === 'finished' && r.launchClock !== null ? r.finishClock - r.launchClock : null);
    const pET = et(p), aET = et(a);
    const perfect = p.events.filter((e) => e === 'perfect').length;

    let sub;
    if (!pd) sub = 'You did not reach the finish line.';
    else if (win && ad) sub = `You won by ${(a.finishClock - p.finishClock).toFixed(3)} s.`;
    else if (win) sub = 'The rival never made it to the line.';
    else sub = `You lost by ${(p.finishClock - a.finishClock).toFixed(3)} s.`;

    const t = $('rTitle');
    t.textContent = win ? 'Victory' : 'Defeat';
    t.className = win ? 'win' : 'lose';
    $('rSub').textContent = sub;
    $('rMe').textContent = player.name || 'You';
    const f = (x, d = 3) => (x === null || x === undefined ? '-' : x.toFixed(d));
    const launchOf = (r) => { const e = r.events.find((x) => ['launch', 'spin', 'bog', 'soft'].includes(x)); return e ? EVENTS[e][0] : '-'; };
    const tb = $('rBody'); tb.textContent = '';
    const lr = el('tr'); lr.append(el('td', '', 'Launch'), el('td', '', launchOf(p)), el('td', '', launchOf(a)));
    tb.appendChild(lr);
    const rows = [
      ['402 m time (s)', pET, aET, 3, true],
      ['Trap speed (km/h)', pd ? p.trapV * 3.6 : null, ad ? a.trapV * 3.6 : null, 0, false],
      ['Top speed (km/h)', p.topV * 3.6, a.topV * 3.6, 0, false]
    ];
    for (const [k, x, y, d, low] of rows) {
      const tr = el('tr');
      const better = x !== null && y !== null && (low ? x < y : x > y);
      tr.append(el('td', '', k), el('td', better ? 'w' : '', f(x, d)), el('td', '', f(y, d)));
      tb.appendChild(tr);
    }
    const tr = el('tr');
    const pa = a.events.filter((e) => e === 'perfect').length;
    tr.append(el('td', '', 'Perfect shifts'), el('td', '', `${perfect} / ${spec.gears.length - 1}`), el('td', '', `${pa} / ${spec.gears.length - 1}`));
    tb.appendChild(tr);
    $('rXp').textContent = 'Saving…';
    show('hud', false); show('result', true);
    music.play('lobby');
    $('bAgain').focus({ preventScroll: true });

    const lv0 = level();
    try {
      const r = await api.race({ bike: spec.id, et: pET, trap: pd ? p.trapV * 3.6 : 0, win, finished: pd, perfect });
      if (r.player) player = r.player;
      if (r.reward) {
        const lv1 = level();
        $('rXp').textContent = `+${r.reward.coins} coins · +${r.reward.xp} XP` + (r.reward.record ? ' · New best!' : '') + (lv1 > lv0 ? ` · Level ${lv1}` : '');
      } else $('rXp').textContent = 'Race too soon after the last one, no reward this time.';
    } catch (e) {
      $('rXp').textContent = 'Could not save this race: ' + e.message;
    }
  }

  // ---------- controls ----------
  const GAS = new Set(['ArrowUp', 'KeyW']), SHIFT = new Set(['Space', 'ArrowRight', 'KeyD']), NOS = new Set(['KeyN', 'ShiftLeft', 'ShiftRight']);
  addEventListener('keydown', (e) => {
    if (!$('nameBox').hidden) return;
    if (!$('sheet').hidden) { if (e.code === 'Escape') closeSheet(); return; }
    if (game.screen === 'garage') { if (e.code === 'Escape') enterLobby(); return; }
    if (game.screen === 'lobby' && e.code === 'Enter' && document.activeElement === document.body) { startRace(); return; }
    if (game.screen === 'result') {
      if (e.code === 'KeyR') startRace();
      if (e.code === 'Escape') enterLobby();
      return;
    }
    if (game.screen !== 'race') return;
    if (GAS.has(e.code)) { input.gas = true; audio.start(); e.preventDefault(); }
    else if (SHIFT.has(e.code)) { if (!e.repeat) pressShift(); e.preventDefault(); }
    else if (NOS.has(e.code)) { pressNitro(); e.preventDefault(); }
    else if (e.code === 'Escape') enterLobby();
    else if (e.code === 'KeyR') startRace();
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

  $('bStart').addEventListener('click', startRace);
  $('bAgain').addEventListener('click', startRace);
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
    if (!$('sheet').hidden) closeSheet();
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
  $('pCard').addEventListener('click', askName);
  document.querySelectorAll('.menu button[data-sheet]').forEach((b) => b.addEventListener('click', () => openSheet(b.dataset.sheet)));
  document.querySelector('.menu button[data-open="garage"]').addEventListener('click', openGarage);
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
      audio.set(curBike().engine.idle, 0, false);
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
    if (player) renderLobby();

    const go = () => {
      $('splash').classList.add('out');
      setTimeout(() => show('splash', false), 500);
      if (!player) { game.screen = 'name'; askName(); } else enterLobby();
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
