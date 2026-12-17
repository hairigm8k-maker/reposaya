import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { surface, fbm } from './road.js';
import { BikeVisual } from './bike.js';

// A small workshop the garage screen renders instead of the track:
// polished concrete floor, block walls, roller shutter, strip lights,
// tyres, tool cabinet, workbench, oil drum and a turntable for the bike.

const W = 9, D = 7, H = 3.6;          // room size (x, z, y)
const rnd = (a, b) => a + Math.random() * (b - a);

function cv(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  return c;
}
function T(c, color = true, rep) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 8;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (rep) t.repeat.set(rep[0], rep[1]);
  return t;
}
const std = (o) => new THREE.MeshStandardMaterial(o);

function blockWall() {
  return cv(512, 512, (x, w, h) => {
    const n = fbm(128, 128, 4, 3, 21);
    x.fillStyle = '#d9d6cf'; x.fillRect(0, 0, w, h);
    // grey band along the bottom half, like most workshops
    x.fillStyle = '#4a4d52'; x.fillRect(0, h * 0.55, w, h * 0.45);
    x.fillStyle = '#b8141f'; x.fillRect(0, h * 0.53, w, h * 0.025);
    // block joints 40 x 20 cm (tile = 1.6 m)
    x.strokeStyle = 'rgba(0,0,0,.18)'; x.lineWidth = 2;
    const bw = w / 4, bh = h / 8;
    for (let r = 0; r < 8; r++) {
      x.beginPath(); x.moveTo(0, r * bh); x.lineTo(w, r * bh); x.stroke();
      for (let c = 0; c <= 4; c++) { const px = c * bw + (r % 2 ? bw / 2 : 0); x.beginPath(); x.moveTo(px, r * bh); x.lineTo(px, (r + 1) * bh); x.stroke(); }
    }
    const img = x.getImageData(0, 0, w, h), d = img.data;
    for (let y = 0; y < h; y++) for (let X = 0; X < w; X++) {
      const g = 0.88 + n[((y >> 2) * 128) + (X >> 2)] * 0.2 - (y / h) * 0.06, i = (y * w + X) * 4;
      d[i] *= g; d[i + 1] *= g; d[i + 2] *= g;
    }
    x.putImageData(img, 0, 0);
  });
}

function shutter() {
  const c = cv(512, 512, (x, w, h) => {
    for (let y = 0; y < h; y += 16) {
      const g = x.createLinearGradient(0, y, 0, y + 16);
      g.addColorStop(0, '#9aa0a8'); g.addColorStop(0.45, '#c9ced4'); g.addColorStop(0.55, '#7d838b'); g.addColorStop(1, '#5d6269');
      x.fillStyle = g; x.fillRect(0, y, w, 16);
    }
    x.fillStyle = 'rgba(60,40,20,.18)';
    for (let i = 0; i < 40; i++) x.fillRect(rnd(0, w), rnd(h * 0.6, h), rnd(1, 3), rnd(10, 60));
  });
  const n = cv(16, 512, (x, w, h) => {
    for (let y = 0; y < h; y += 16) {
      const g = x.createLinearGradient(0, y, 0, y + 16);
      g.addColorStop(0, 'rgb(128,60,255)'); g.addColorStop(0.5, 'rgb(128,128,255)'); g.addColorStop(1, 'rgb(128,196,255)');
      x.fillStyle = g; x.fillRect(0, y, w, 16);
    }
  });
  return { c, n };
}

function pegboard() {
  return cv(512, 256, (x, w, h) => {
    x.fillStyle = '#6b4f33'; x.fillRect(0, 0, w, h);
    x.fillStyle = 'rgba(0,0,0,.45)';
    for (let y = 8; y < h; y += 16) for (let X = 8; X < w; X += 16) { x.beginPath(); x.arc(X, y, 2, 0, 7); x.fill(); }
    // tool outlines: spanners and screwdrivers
    x.lineCap = 'round';
    for (let i = 0; i < 9; i++) {
      const px = 40 + i * 50, len = 60 + (i % 3) * 25;
      x.strokeStyle = i % 2 ? '#c9ccd1' : '#d32f2f'; x.lineWidth = i % 2 ? 7 : 9;
      x.beginPath(); x.moveTo(px, 40); x.lineTo(px, 40 + len); x.stroke();
      x.strokeStyle = '#c9ccd1'; x.lineWidth = 4;
      x.beginPath(); x.arc(px, 34, 9, 0.6, Math.PI * 2 - 0.6); x.stroke();
    }
    x.fillStyle = '#2b2d31'; x.fillRect(40, 190, 420, 40);
  });
}

function neon(text) {
  return cv(1024, 192, (x, w, h) => {
    x.clearRect(0, 0, w, h);
    x.font = 'italic 900 132px "Barlow Condensed", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.shadowColor = '#ff2d40'; x.shadowBlur = 28;
    x.strokeStyle = '#ff5a66'; x.lineWidth = 6; x.strokeText(text, w / 2, h / 2 + 6);
    x.shadowBlur = 0; x.fillStyle = '#ffd5d9'; x.fillText(text, w / 2, h / 2 + 6);
  });
}

function diamondPlate() {
  return cv(256, 256, (x, w, h) => {
    x.fillStyle = '#8c9096'; x.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 32) for (let X = 0; X < w; X += 32) {
      for (const [ox, oy, r] of [[8, 8, 0.6], [24, 24, -0.6]]) {
        x.save(); x.translate(X + ox, y + oy); x.rotate(r);
        const g = x.createLinearGradient(-8, 0, 8, 0); g.addColorStop(0, '#5e6268'); g.addColorStop(0.5, '#d9dde2'); g.addColorStop(1, '#6a6e74');
        x.fillStyle = g; x.beginPath(); x.ellipse(0, 0, 9, 2.6, 0, 0, 7); x.fill(); x.restore();
      }
    }
  });
}

function shadowBlob() {
  return cv(256, 128, (x, w, h) => {
    const g = x.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(0,0,0,.7)'); g.addColorStop(0.5, 'rgba(0,0,0,.35)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.setTransform(1, 0, 0, 0.5, 0, h / 4);
    x.fillStyle = g; x.fillRect(0, 0, w, w);
  });
}

export function createGarage(renderer, { mobile, banner }) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x101114);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.03).texture;
  const camera = new THREE.PerspectiveCamera(38, 1, 0.05, 60);

  // ---- floor: polished concrete with oil stains ----
  const fs = surface(mobile ? 256 : 512, 128, 150, mobile ? 1200 : 4000, 31);
  const fx = fs.color.getContext('2d');
  for (let i = 0; i < 18; i++) {
    const g = fx.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, 'rgba(20,18,16,.35)'); g.addColorStop(1, 'rgba(20,18,16,0)');
    fx.save(); fx.translate(rnd(0, fs.color.width), rnd(0, fs.color.height)); fx.scale(rnd(10, 50), rnd(8, 30)); fx.fillStyle = g; fx.fillRect(-1, -1, 2, 2); fx.restore();
  }
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), std({
    map: T(fs.color, true, [3, 2.3]), normalMap: T(fs.normal, false, [3, 2.3]), normalScale: new THREE.Vector2(0.25, 0.25),
    roughnessMap: T(fs.rough, false, [3, 2.3]), roughness: 0.42, envMapIntensity: 1.1
  }));
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);
  // yellow safety line around the work bay
  const yl = std({ color: 0xf2c200, roughness: 0.5 });
  for (const [x, z, w, d] of [[0, -1.9, 5.2, 0.08], [0, 1.9, 5.2, 0.08], [-2.56, 0, 0.08, 3.8], [2.56, 0, 0.08, 3.8]]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), yl);
    m.rotation.x = -Math.PI / 2; m.position.set(x, 0.003, z); scene.add(m);
  }

  // ---- walls ----
  const wallMat = std({ map: T(blockWall(), true, [W / 1.6, H / 1.6]), roughness: 0.85 });
  const sideMat = std({ map: T(blockWall(), true, [D / 1.6, H / 1.6]), roughness: 0.85 });
  const wall = (w, mat, x, z, ry) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, H), mat); m.position.set(x, H / 2, z); m.rotation.y = ry; scene.add(m); return m; };
  wall(W, wallMat, 0, -D / 2, 0);
  wall(D, sideMat, -W / 2, 0, Math.PI / 2);
  wall(D, sideMat, W / 2, 0, -Math.PI / 2);
  wall(W, wallMat, 0, D / 2, Math.PI);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, D), std({ color: 0x2a2b2e, roughness: 0.9 }));
  ceil.rotation.x = Math.PI / 2; ceil.position.y = H; scene.add(ceil);

  // roller shutter on the back wall
  const sh = shutter();
  const shut = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 2.9), std({ map: T(sh.c, true, [1, 2.2]), normalMap: T(sh.n, false, [1, 2.2 * 512 / 512]), metalness: 0.6, roughness: 0.45 }));
  shut.position.set(0.6, 1.45, -D / 2 + 0.02); scene.add(shut);
  const frame = std({ color: 0x2c2f33, metalness: 0.5, roughness: 0.5 });
  for (const x of [-1.15, 2.35]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.1, 3, 0.1), frame); p.position.set(x, 1.5, -D / 2 + 0.06); scene.add(p); }
  const box = new THREE.Mesh(new THREE.BoxGeometry(3.7, 0.35, 0.3), frame); box.position.set(0.6, 3.05, -D / 2 + 0.16); scene.add(box);

  // neon sign
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.6), new THREE.MeshBasicMaterial({ map: T(neon('GASPOL GARAGE')), transparent: true, toneMapped: false }));
  sign.position.set(-2.4, 2.45, -D / 2 + 0.03); sign.scale.setScalar(0.7); scene.add(sign);
  const neonLight = new THREE.PointLight(0xff2d40, 3, 5, 2); neonLight.position.set(-2.6, 2.6, -D / 2 + 0.5); scene.add(neonLight);

  // pegboard + workbench on the left wall
  const peg = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.2), std({ map: T(pegboard()), roughness: 0.8 }));
  peg.position.set(-W / 2 + 0.02, 1.75, -1.2); peg.rotation.y = Math.PI / 2; scene.add(peg);
  const wood = std({ color: 0x7a5a3a, roughness: 0.7 });
  const bench = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.08, 2.4), wood); bench.position.set(-W / 2 + 0.4, 0.92, -1.2); scene.add(bench);
  for (const z of [-2.3, -0.1]) for (const x of [-W / 2 + 0.12, -W / 2 + 0.68]) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.9, 0.06), frame); l.position.set(x, 0.45, z); scene.add(l); }

  // red tool cabinet
  const cab = new THREE.Group();
  const red = new THREE.MeshPhysicalMaterial({ color: 0xb3121e, metalness: 0.3, roughness: 0.35, clearcoat: 0.6 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.0, 0.5), red); body.position.y = 0.6; cab.add(body);
  const chrome = std({ color: 0xd8dbe0, metalness: 1, roughness: 0.2 });
  for (let i = 0; i < 5; i++) { const hnd = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.02, 0.02), chrome); hnd.position.set(0, 0.25 + i * 0.18, 0.26); cab.add(hnd); }
  for (const x of [-0.45, 0.45]) for (const z of [-0.18, 0.18]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.04, 12), frame); w.rotation.x = Math.PI / 2; w.position.set(x, 0.06, z); cab.add(w); }
  cab.position.set(W / 2 - 0.9, 0, -D / 2 + 0.5); scene.add(cab);

  // tyre stack and oil drum on the right
  const rubber = std({ color: 0x141414, roughness: 0.92 });
  for (let i = 0; i < 4; i++) {
    const t = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.09, 12, 28), rubber);
    t.rotation.x = Math.PI / 2; t.position.set(W / 2 - 0.6, 0.09 + i * 0.18, 0.6 + (i % 2) * 0.03); scene.add(t);
  }
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.29, 0.88, 24), new THREE.MeshPhysicalMaterial({ color: 0x1d4fa8, metalness: 0.4, roughness: 0.4, clearcoat: 0.4 }));
  drum.position.set(W / 2 - 0.55, 0.44, 1.5); scene.add(drum);
  for (const y of [0.25, 0.63]) { const r = new THREE.Mesh(new THREE.TorusGeometry(0.29, 0.012, 6, 24), frame); r.rotation.x = Math.PI / 2; r.position.set(W / 2 - 0.55, y, 1.5); scene.add(r); }

  // trackside banner on the right wall
  if (banner) {
    const b = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.4 / banner.aspect), std({ map: banner.tex, roughness: 0.7, emissive: 0xffffff, emissiveMap: banner.tex, emissiveIntensity: 0.12 }));
    b.position.set(W / 2 - 0.02, 2.2, -0.6); b.rotation.y = -Math.PI / 2; scene.add(b);
  }

  // ---- turntable ----
  const plate = T(diamondPlate(), true, [3, 3]);
  const table = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.5, 0.06, 64), std({ map: plate, metalness: 0.85, roughness: 0.38 }));
  table.position.y = 0.03; scene.add(table);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.48, 0.012, 6, 96), new THREE.MeshBasicMaterial({ color: 0xff2d40, toneMapped: false }));
  ring.rotation.x = Math.PI / 2; ring.position.y = 0.062; scene.add(ring);
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.1), new THREE.MeshBasicMaterial({ map: T(shadowBlob()), transparent: true, depthWrite: false }));
  blob.rotation.x = -Math.PI / 2; blob.position.y = 0.065;
  const spinner = new THREE.Group(); spinner.position.y = 0.06; spinner.add(blob); scene.add(spinner);

  // ---- light: three strip lights, warm fill, a key spot on the bike ----
  scene.add(new THREE.HemisphereLight(0xdfe6ff, 0x3a3430, 0.55));
  const tubeMat = new THREE.MeshBasicMaterial({ color: 0xf4f8ff, toneMapped: false });
  for (const x of [-2.6, 0, 2.6]) {
    const tube = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.04, 0.12), tubeMat); tube.position.set(x, H - 0.08, 0.2); scene.add(tube);
    const hous = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.06, 0.2), frame); hous.position.set(x, H - 0.03, 0.2); scene.add(hous);
    const pl = new THREE.PointLight(0xf1f5ff, 9, 9, 1.6); pl.position.set(x, H - 0.25, 0.2); scene.add(pl);
  }
  const key = new THREE.SpotLight(0xfff2e0, 45, 12, 0.55, 0.6, 1.5);
  key.position.set(2.2, 3.3, 3); key.target.position.set(0, 0.5, 0); scene.add(key, key.target);
  const back = new THREE.DirectionalLight(0x9fc0ff, 0.8); back.position.set(-3, 3, -4); scene.add(back);

  // ---- the bike on show ----
  let vis = null, token = 0;
  // The new bike is built off stage and swapped in once its model is ready,
  // so a slow first download never puts two bikes on the turntable.
  async function show(spec, src, onLoading) {
    const t = ++token;
    const v = new BikeVisual(scene, spec, 0);
    scene.remove(v.root);
    let ok = true;
    if (src) {
      if (onLoading) onLoading(true);
      await v.loadGLB(src).catch((e) => { console.warn(e); ok = false; });
    }
    if (t !== token) return true;
    if (onLoading) onLoading(false);
    if (vis) spinner.remove(vis.root);
    vis = v;
    spinner.add(v.root);
    // centre the bike on the turntable
    const len = v.model.length || 1.9;
    v.root.position.set(-len * 0.42, 0, 0);
    v.update(0, 0, 0, 0);
    v.root.position.x = -len * 0.42;
    return ok;
  }

  let angle = -0.5, drag = null, vel = 0.18;
  function onDown(e) { drag = { x: e.clientX, a: angle }; vel = 0; }
  function onMove(e) { if (drag) { const na = drag.a + (e.clientX - drag.x) * 0.008; vel = (na - angle) * 30; angle = na; } }
  function onUp() { drag = null; if (Math.abs(vel) < 0.1) vel = 0.18 * Math.sign(vel || 1); }

  function render(dt, t) {
    if (!drag) { angle += vel * dt; vel += (0.18 * Math.sign(vel || 1) - vel) * Math.min(1, dt * 1.5); }
    spinner.rotation.y = angle;
    const el = renderer.domElement, w = el.clientWidth, h = el.clientHeight, portrait = h > w;
    camera.aspect = w / h;
    const r = portrait ? 6.2 : 4.6;
    camera.position.set(Math.sin(0.35) * r + (portrait ? 0 : 0.4), 1.55 + Math.sin(t * 0.3) * 0.03, Math.cos(0.35) * r);
    camera.lookAt(portrait ? 0 : 0.55, portrait ? 0.9 : 0.62, 0);
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
  }

  return { scene, camera, show, render, onDown, onMove, onUp };
}
