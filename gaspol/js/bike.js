import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { resolve } from './assets.js';

// Semua model: titik asal (0,0,0) = tapak roda belakang, motor menghala +X,
// sisi kanan motor menghadap kamera (+Z).

const V = (x, y, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);

function std(color, roughness = 0.6, metalness = 0, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
}

// silinder/kapsul antara dua titik
function rod(a, b, r, mat, capsule = false) {
  const d = b.clone().sub(a), len = d.length();
  const geo = capsule ? new THREE.CapsuleGeometry(r, Math.max(0.001, len - r * 2), 4, 10) : new THREE.CylinderGeometry(r, r, len, 12);
  const m = new THREE.Mesh(geo, mat);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(UP, d.normalize());
  return m;
}

// panel badan dari profil sisi (x,y) yang ditebalkan ke arah Z
function panel(pts, width, mat, bevel = 0.03, z = 0) {
  const s = new THREE.Shape();
  s.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i];
    if (p.length === 4) s.quadraticCurveTo(p[0], p[1], p[2], p[3]);
    else s.lineTo(p[0], p[1]);
  }
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: width - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 10 });
  g.translate(0, 0, -(width - bevel * 2) / 2 + z);
  return new THREE.Mesh(g, mat);
}

function makeWheel(R, M, sport) {
  const w = new THREE.Group();
  w.add(new THREE.Mesh(new THREE.TorusGeometry(R - 0.05, 0.052, 14, 40), M.rubber));
  const rim = new THREE.Mesh(new THREE.TorusGeometry(R - 0.1, 0.016, 8, 36), M.rim);
  w.add(rim);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.12, 16), M.rim);
  hub.rotation.x = Math.PI / 2; w.add(hub);
  const n = sport ? 6 : 5, L = R - 0.15;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    for (const off of sport ? [-0.12, 0.12] : [0]) {
      const sp = new THREE.Mesh(new THREE.BoxGeometry(L, 0.024, 0.02), M.rim);
      sp.position.set(Math.cos(a + off) * (0.055 + L / 2), Math.sin(a + off) * (0.055 + L / 2), 0);
      sp.rotation.z = a + off; w.add(sp);
    }
  }
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.006, 28), M.chrome);
  disc.rotation.x = Math.PI / 2; disc.position.z = 0.05; w.add(disc);
  return w;
}

function makeMaterials(spec, colorOverride) {
  return {
    paint: new THREE.MeshPhysicalMaterial({ color: colorOverride ?? spec.color, metalness: 0.35, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.08 }),
    accent: std(spec.accent, 0.45, 0.1),
    black: std(0x141416, 0.7),
    plastic: std(0x1c1c1f, 0.55),
    rubber: std(0x141414, 0.95),
    chrome: std(0xe0e0e0, 0.15, 1),
    rim: std(spec.rim, 0.35, 0.7),
    engine: std(0x7b7f86, 0.42, 0.75),
    seat: std(0x1a1a1a, 0.75),
    lamp: std(0xffffff, 0.2, 0, { emissive: 0xfff1cc, emissiveIntensity: 2.2 }),
    tail: std(0x550000, 0.3, 0, { emissive: 0xff2010, emissiveIntensity: 1.6 }),
    suit: std(0x1d1f24, 0.8),
    suit2: std(colorOverride ?? spec.color, 0.6),
    helmet: new THREE.MeshPhysicalMaterial({ color: colorOverride ?? spec.color, roughness: 0.25, clearcoat: 1 }),
    visor: new THREE.MeshPhysicalMaterial({ color: 0x111418, roughness: 0.05, metalness: 0.9 }),
    skin: std(0x9c6b4e, 0.7)
  };
}

export function buildRider(M, s = 1) {
  const g = new THREE.Group();
  const hip = V(0.22, 0.92), sh = V(0.6, 1.3), hand = V(0.9, 1.06), head = V(0.74, 1.45);
  g.add(rod(hip, sh, 0.14, M.suit, true));
  // jalur warna pada baju
  const stripe = rod(hip.clone().add(V(0.02, 0.05)), sh.clone().add(V(-0.02, -0.02)), 0.142, M.suit2, true);
  stripe.scale.set(0.35, 1, 1.02); g.add(stripe);
  const hel = new THREE.Mesh(new THREE.SphereGeometry(0.15, 20, 14), M.helmet);
  hel.position.copy(head); hel.scale.set(1.12, 1, 1); g.add(hel);
  const vis = new THREE.Mesh(new THREE.SphereGeometry(0.152, 20, 14, -0.9, 1.8, 1.0, 0.75), M.visor);
  vis.position.copy(head); vis.scale.set(1.12, 1, 1); vis.rotation.y = Math.PI / 2; g.add(vis);
  for (const z of [0.19, -0.19]) {
    const shz = sh.clone().setZ(z * 0.8), elbow = V(0.72, 1.12, z * 1.1), hz = hand.clone().setZ(z * 1.45);
    g.add(rod(shz, elbow, 0.055, M.suit, true), rod(elbow, hz, 0.048, M.suit, true));
    const glove = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), M.black); glove.position.copy(hz); g.add(glove);
    const hipz = hip.clone().setZ(z * 0.7), knee = V(0.6, 0.78, z * 1.05), foot = V(0.62, 0.44, z * 0.95);
    g.add(rod(hipz, knee, 0.075, M.suit, true), rod(knee, foot, 0.06, M.suit, true));
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.08, 0.1), M.black); shoe.position.copy(foot).add(V(0.06, -0.02)); g.add(shoe);
  }
  g.scale.setScalar(s);
  return g;
}

export function buildProceduralBike(spec, colorOverride) {
  const M = makeMaterials(spec, colorOverride);
  const sport = spec.style === 'sport';
  const R = spec.wheelR, WB = spec.wheelbase;
  const g = new THREE.Group();

  const wr = makeWheel(R, M, sport); wr.position.set(0, R, 0); g.add(wr);
  const wf = makeWheel(R, M, sport); wf.position.set(WB, R, 0); g.add(wf);

  // fork depan
  const rake = 0.46, FL = 0.76;
  const fa = V(WB, R), ft = V(WB - Math.sin(rake) * FL, R + Math.cos(rake) * FL);
  for (const z of [0.085, -0.085]) {
    g.add(rod(fa.clone().setZ(z), fa.clone().lerp(ft, 0.55).setZ(z), 0.024, M.chrome));
    g.add(rod(fa.clone().lerp(ft, 0.5).setZ(z), ft.clone().setZ(z), 0.03, M.black));
  }
  // handle
  const bar = ft.clone().add(V(-0.02, 0.1));
  g.add(rod(bar.clone().setZ(-0.32), bar.clone().setZ(0.32), 0.014, M.chrome));
  for (const z of [0.3, -0.3]) {
    g.add(rod(bar.clone().setZ(z - 0.05), bar.clone().setZ(z + 0.05), 0.022, M.black));
    g.add(rod(bar.clone().setZ(z * 0.8), bar.clone().add(V(-0.06, 0.22)).setZ(z * 1.05), 0.008, M.chrome));
    const mir = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), M.black);
    mir.scale.set(0.4, 0.75, 1.2); mir.position.copy(bar).add(V(-0.06, 0.24)).setZ(z * 1.08); g.add(mir);
  }

  // fender depan
  const fend = new THREE.Mesh(new THREE.TorusGeometry(R + 0.03, 0.05, 6, 20, 1.6), M.paint);
  fend.scale.z = 1.4; fend.position.copy(fa); fend.rotation.z = 0.35; g.add(fend);

  if (!sport) {
    // ---- Kapcai (gaya underbone klasik) ----
    // kepala lampu
    const head = panel([[ft.x - 0.14, ft.y + 0.06], [ft.x + 0.16, ft.y + 0.04], [ft.x + 0.18, ft.y + 0.2, ft.x + 0.06, ft.y + 0.24], [ft.x - 0.12, ft.y + 0.22]], 0.34, M.paint, 0.04);
    g.add(head);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.075, 16, 10), M.lamp);
    lamp.scale.set(0.5, 0.8, 1.2); lamp.position.set(ft.x + 0.18, ft.y + 0.13, 0); g.add(lamp);
    // pelindung kaki
    g.add(panel([[0.86, 1.0], [0.98, 0.98], [1.06, 0.8, 1.02, 0.6], [0.95, 0.43], [0.82, 0.4], [0.86, 0.62, 0.83, 0.86]], 0.36, M.paint));
    // badan belakang
    g.add(panel([[-0.32, 0.7], [-0.12, 0.8, 0.1, 0.8], [0.56, 0.8], [0.64, 0.7, 0.63, 0.52], [0.5, 0.42], [0.3, 0.42], [0.16, 0.62], [-0.16, 0.64], [-0.3, 0.68]], 0.3, M.paint));
    // jalur
    const st = panel([[-0.2, 0.735], [0.5, 0.75], [0.52, 0.72], [-0.18, 0.705]], 0.31, M.accent, 0.005);
    g.add(st);
    // tempat letak kaki
    const floor = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.05, 0.3), M.black); floor.position.set(0.68, 0.4, 0); g.add(floor);
    // tempat duduk
    g.add(panel([[-0.22, 0.79], [0.56, 0.79], [0.55, 0.85, 0.42, 0.88], [0.1, 0.9], [-0.18, 0.88, -0.24, 0.82]], 0.26, M.seat, 0.035));
  } else {
    // ---- Sport (gaya underbone sport 150) ----
    g.add(panel([[ft.x - 0.2, ft.y - 0.05], [ft.x + 0.2, ft.y - 0.1], [ft.x + 0.28, ft.y + 0.06, ft.x + 0.12, ft.y + 0.2], [ft.x - 0.14, ft.y + 0.24], [ft.x - 0.22, ft.y + 0.1]], 0.4, M.paint, 0.04));
    for (const z of [0.09, -0.09]) {
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.05, 0.11), M.lamp);
      lamp.position.set(ft.x + 0.25, ft.y + 0.02, z); lamp.rotation.z = -0.5; g.add(lamp);
    }
    const scr = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.18, 0.22), new THREE.MeshPhysicalMaterial({ color: 0x223040, roughness: 0.05, transmission: 0.3, transparent: true, opacity: 0.7 }));
    scr.position.set(ft.x + 0.02, ft.y + 0.3, 0); scr.rotation.z = 0.55; g.add(scr);
    // perisai depan + tangki tengah
    g.add(panel([[0.84, 1.0], [1.0, 0.95], [1.08, 0.72, 0.98, 0.5], [0.86, 0.4], [0.74, 0.44], [0.8, 0.72, 0.8, 0.9]], 0.38, M.paint));
    g.add(panel([[0.56, 0.86], [0.84, 0.92], [0.82, 0.6], [0.6, 0.56]], 0.3, M.plastic, 0.03));
    g.add(panel([[-0.36, 0.86], [-0.1, 0.84, 0.2, 0.82], [0.58, 0.84], [0.62, 0.7, 0.58, 0.54], [0.42, 0.44], [0.2, 0.46], [0.14, 0.64], [-0.14, 0.68], [-0.34, 0.8]], 0.3, M.paint));
    g.add(panel([[-0.28, 0.79], [0.5, 0.71], [0.54, 0.66], [-0.24, 0.75]], 0.31, M.accent, 0.005));
    g.add(panel([[-0.26, 0.85], [0.58, 0.83], [0.56, 0.9, 0.42, 0.92], [0.05, 0.92], [-0.22, 0.92, -0.28, 0.88]], 0.24, M.seat, 0.035));
    const peg = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.5, 8), M.chrome); peg.rotation.x = Math.PI / 2; peg.position.set(0.55, 0.38, 0); g.add(peg);
  }

  // enjin
  const crank = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.22, 0.26), M.engine); crank.position.set(0.56, 0.27, 0); g.add(crank);
  const cover = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.06, 20), M.engine); cover.rotation.x = Math.PI / 2; cover.position.set(0.5, 0.26, 0.15); g.add(cover);
  g.add(rod(V(0.68, 0.3), V(0.88, 0.34), 0.08, M.engine));
  for (let i = 0; i < 4; i++) { const fin = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.2, 0.2), M.engine); fin.position.set(0.74 + i * 0.035, 0.32, 0); fin.rotation.z = -0.2; g.add(fin); }
  // swingarm & absorber
  for (const z of [0.11, -0.11]) {
    g.add(rod(V(0.42, 0.32, z), V(0, R, z), 0.025, M.black));
    g.add(rod(V(0.04, R + 0.04, z * 1.1), V(-0.1, 0.68, z * 1.1), 0.018, M.chrome));
    g.add(rod(V(0.01, R + 0.12, z * 1.1), V(-0.08, 0.62, z * 1.1), 0.034, M.accent));
  }
  // ekzos (sebelah kanan, menghadap kamera)
  const ez = 0.16;
  g.add(rod(V(0.86, 0.28, 0.06), V(0.7, 0.13, ez), 0.025, M.chrome));
  g.add(rod(V(0.7, 0.13, ez), V(0.1, 0.2, ez), 0.025, M.chrome));
  const muff = rod(V(0.12, 0.2, ez), V(-0.36, sport ? 0.4 : 0.32, ez), sport ? 0.06 : 0.055, sport ? M.black : M.chrome);
  g.add(muff);
  const tip = V(-0.38, sport ? 0.41 : 0.33, ez);
  // ekor
  const tl = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.06, 0.18), M.tail); tl.position.set(sport ? -0.37 : -0.33, sport ? 0.82 : 0.7, 0); g.add(tl);
  const rf = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.02, 0.14), M.black); rf.position.set(-0.4, 0.62, 0); rf.rotation.z = -0.5; g.add(rf);
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.1, 0.2), std(0xf0f0f0, 0.5)); plate.position.set(-0.48, 0.55, 0); plate.rotation.z = 0.3; g.add(plate);

  const rider = buildRider(M);
  if (sport) rider.position.set(-0.02, 0.03, 0);
  g.add(rider);

  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });

  const spin = (w) => (angle) => { w.rotation.z = -angle; };
  return { group: g, spinF: spin(wf), spinR: spin(wr), exhaust: tip, rider, radius: R, length: WB + 0.7 };
}

// ---------------- GLB ----------------
const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);

function findNode(root, names) {
  const want = names.map(n => n.toLowerCase().replace(/[\s.\-]/g, '_'));
  let hit = null;
  root.traverse(o => {
    if (hit) return;
    const n = (o.name || '').toLowerCase().replace(/[\s.\-]/g, '_');
    if (n && want.some(w => n === w || n.startsWith(w) || n.includes(w))) hit = o;
  });
  return hit;
}

// Buat pivot di tengah roda supaya ia berpusing pada paksinya sendiri
function pivotize(node) {
  const parent = node.parent;
  parent.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(node);
  const center = box.getCenter(V(0, 0, 0)), size = box.getSize(V(0, 0, 0));
  const pivot = new THREE.Group();
  parent.add(pivot);
  pivot.position.copy(parent.worldToLocal(center.clone()));
  pivot.updateMatrixWorld(true);
  pivot.attach(node);
  const q = parent.getWorldQuaternion(new THREE.Quaternion()).invert();
  const axis = V(0, 0, 1).applyQuaternion(q).normalize();
  const q0 = pivot.quaternion.clone(), tmp = new THREE.Quaternion();
  return { radius: size.y / 2, spin: (angle) => { pivot.quaternion.copy(q0).multiply(tmp.setFromAxisAngle(axis, -angle)); } };
}

// Satu muat turun untuk setiap fail; motor pemain dan AI guna salinan
const gltfCache = new Map();
function loadGLTF(src) {
  if (typeof src !== 'string') return new Promise((res, rej) => loader.parse(src, '', res, rej));
  src = resolve(src);   // guna versi ringan dari models/optimized/ kalau ada
  if (!gltfCache.has(src)) gltfCache.set(src, loader.loadAsync(src).catch((e) => { gltfCache.delete(src); throw e; }));
  return gltfCache.get(src);
}
export const preloadGLB = (src) => loadGLTF(src).catch(() => null);

export async function loadGLBBike(spec, src, colorOverride) {
  const gltf = await loadGLTF(src);
  const cfg = spec.model || {};
  const model = gltf.scene.clone(true);
  const holder = new THREE.Group();
  const orient = new THREE.Group();
  orient.add(model); holder.add(orient);
  orient.rotation.y = THREE.MathUtils.degToRad(cfg.rotationY || 0);

  const box = new THREE.Box3();
  const measure = () => { holder.updateMatrixWorld(true); box.setFromObject(orient); return box.getSize(V(0, 0, 0)); };
  let size = measure();
  // pastikan panjang motor di paksi X
  if (size.z > size.x * 1.15) { orient.rotation.y += Math.PI / 2; size = measure(); }
  orient.scale.multiplyScalar((cfg.length || 1.95) / size.x);
  measure();

  let nf = findNode(model, cfg.wheelFront || []);
  let nr = findNode(model, cfg.wheelRear || []);
  if (nf === nr) nr = null;
  const cx = (n) => new THREE.Box3().setFromObject(n).getCenter(V(0, 0, 0)).x;
  // pusing 180° kalau roda depan berada di belakang
  if (nf && nr && cx(nf) < cx(nr)) { orient.rotation.y += Math.PI; measure(); }

  const rearX = nr ? cx(nr) : box.min.x + (box.max.x - box.min.x) * 0.17;
  const cz = (box.min.z + box.max.z) / 2;
  orient.position.set(-rearX, -box.min.y, -cz);
  measure();

  let exhaust = V(box.min.x + 0.05, 0.35, 0.15);
  const ne = findNode(model, cfg.exhaust || ['exhaust', 'ekzos', 'muffler']);
  if (ne) {
    const eb = new THREE.Box3().setFromObject(ne);
    exhaust = V(eb.min.x + 0.02, eb.max.y - (eb.max.y - eb.min.y) * 0.3, eb.max.z - 0.03);
  }

  const anchors = measureAnchors(holder, spec);
  const wf = nf ? pivotize(nf) : null;
  const wr = nr ? pivotize(nr) : null;
  model.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });

  const len = box.max.x - box.min.x;
  let rider = null;
  if (cfg.withRider !== false) {
    rider = buildRider(makeMaterials(spec, colorOverride), len / 1.95);
    const off = cfg.riderOffset || [0, 0];
    rider.position.set(off[0], off[1], 0);
    rider.traverse(o => { if (o.isMesh) o.castShadow = true; });
    holder.add(rider);
  }
  return {
    group: holder,
    spinF: wf ? wf.spin : () => {},
    spinR: wr ? wr.spin : () => {},
    exhaust,
    rider,
    radius: (wr && wr.radius) || spec.wheelR,
    length: len,
    anchors,
    wheelsFound: !!(wf && wr)
  };
}

// Riding styles: where the feet go and how far the rider leans over.
const STYLES = {
  kapcai: { lean: 0, peg: (s, g) => [Math.min(s[0] + 0.38, g[0] - 0.3), 0.26, 0.22] },
  sport: { lean: 0.2, peg: (s) => [s[0] + 0.24, 0.42, 0.2] },
  naked: { lean: 0.06, peg: (s) => [s[0] + 0.3, 0.34, 0.21] },
  cruiser: { lean: -0.26, peg: (s) => [s[0] + 0.6, 0.3, 0.27] },
  dirt: { lean: 0.04, peg: (s) => [s[0] + 0.32, 0.36, 0.22] }
};
const STYLE_OF_SOUND = { inline4: 'sport', vtwin: 'cruiser', twin: 'naked', thumper: 'dirt' };
function riderStyle(spec) {
  const s = (spec.rider && spec.rider.style) || 'auto';
  return STYLES[s] ? s : STYLE_OF_SOUND[spec.sound] || 'kapcai';
}

// Where a rider sits, read from the model's own shape so any uploaded bike works:
// seat = the top of the rear-half profile, grips = the widest points up front.
// Values in the spec (spec.rider.grip / .peg) win over the measured ones.
function measureAnchors(holder, spec) {
  holder.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(holder);
  const len = box.max.x - box.min.x, x0 = box.min.x;
  const BIN = 0.02, nb = Math.ceil(len / BIN) + 1;
  const top = new Float32Array(nb).fill(-1);
  let gz = 0;
  const front = [];
  const v = new THREE.Vector3();
  holder.traverse((o) => {
    if (!o.isMesh || !o.geometry.attributes.position) return;
    const pos = o.geometry.attributes.position, step = Math.max(1, Math.floor(pos.count / 40000));
    for (let i = 0; i < pos.count; i += step) {
      v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
      if (Math.abs(v.z) < 0.12) { const b = Math.floor((v.x - x0) / BIN); if (v.y > top[b]) top[b] = v.y; }
      if (v.x > x0 + len * 0.55 && v.y > 0.6) { front.push(v.x, v.y, Math.abs(v.z)); if (Math.abs(v.z) > gz) gz = Math.abs(v.z); }
    }
  });
  // seat: highest flat run over the rear 55% of the bike
  const rear = [];
  for (let b = 0; b < nb; b++) { const x = x0 + b * BIN; if (x > x0 + len * 0.08 && x < x0 + len * 0.55 && top[b] > 0) rear.push([x, top[b]]); }
  rear.sort((a, b) => b[1] - a[1]);
  const seatY = rear.length ? rear[Math.floor(rear.length * 0.15)][1] : 0.78;
  let seatFront = 0.4;
  for (const [x, y] of rear) if (y > seatY - 0.05 && x > seatFront) seatFront = x;
  const r = spec.rider || {};
  // admin can move the seat (dx, dy in metres) when the shape fools the measuring
  const seat = r.seat || [seatFront - 0.24 + (r.dx || 0), seatY + 0.085 + (r.dy || 0)];
  // grips: the widest points ahead of the seat (bar ends)
  let gx = 0, gy = 0, n = 0;
  for (let i = 0; i < front.length; i += 3) if (front[i + 2] > gz - 0.035) { gx += front[i]; gy += front[i + 1]; n++; }
  const grip = n ? [gx / n - 0.02, gy / n, Math.max(0.2, gz - 0.06)] : [0.88, 1.0, 0.31];
  const st = STYLES[riderStyle(spec)];
  return {
    seat,
    grip: r.grip || grip,
    peg: r.peg || st.peg(seat, grip),
    lean: st.lean
  };
}

// --------- paparan motor dalam dunia (pegang model, wheelie, roda) ---------
export class BikeVisual {
  constructor(scene, spec, lane, colorOverride) {
    this.spec = spec;
    this.color = colorOverride;
    this.root = new THREE.Group();
    this.tilt = new THREE.Group();
    this.root.add(this.tilt);
    this.root.position.z = lane;
    scene.add(this.root);
    this.angle = 0;
    this.pitch = 0;
    this.useModel(buildProceduralBike(spec, colorOverride));
  }
  useModel(m) {
    if (this.model) this.tilt.remove(this.model.group);
    this.model = m;
    this.tilt.add(m.group);
    if (m.rider) m.rider.visible = !this.rider;
    if (this.rider) this.rider.setAnchor(this.anchors());
  }
  anchors() { const r = this.spec.rider; return this.model.anchors || (r && r.seat && r.grip && r.peg ? r : null); }
  // rigged rider (rider.js) replaces the simple built-in one
  setRider(r) {
    if (this.rider) this.tilt.remove(this.rider.root);
    this.rider = r;
    if (r) { r.setAnchor(this.anchors()); this.tilt.add(r.root); }
    if (this.model.rider) this.model.rider.visible = !r;
  }
  riderUpdate(s) {
    if (!this.rider) return;
    s.pitch = this.pitch; s.accel = this.acc;
    this.rider.update(s);
  }
  async loadGLB(src) {
    const m = await loadGLBBike(this.spec, src, this.color);
    this.useModel(m);
    return m;
  }
  resetModel() { this.useModel(buildProceduralBike(this.spec, this.color)); }
  exhaustWorld(out) { return out.copy(this.model.exhaust).applyMatrix4(this.tilt.matrixWorld); }
  update(x, v, dt, targetPitch) {
    if (dt > 0) {
      const a = (v - (this.lastV ?? v)) / dt;
      this.acc = (this.acc || 0) + (a - (this.acc || 0)) * Math.min(1, dt * 10);
    }
    this.lastV = v;
    this.root.position.x = x;
    this.angle += (v / this.model.radius) * dt;
    this.model.spinF(this.angle);
    this.model.spinR(this.angle);
    this.pitch += (targetPitch - this.pitch) * Math.min(1, dt * (targetPitch > this.pitch ? 6 : 3));
    this.tilt.rotation.z = this.pitch;
    if (this.model.rider) this.model.rider.rotation.z = -this.pitch * 0.4;
  }
}
