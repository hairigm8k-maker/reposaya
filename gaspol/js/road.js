import * as THREE from 'three';
import { TRACK_LEN } from './config.js';

// Drag strip surface, all generated at start-up (no image files):
//  - tiling asphalt: aggregate stones with a normal map and roughness variation
//  - concrete launch pad with expansion joints for the first 60 m
//  - one long overlay with rubbered lanes, burnout marks, oil and patch repairs
//  - worn paint lines

const rnd = (a, b) => a + Math.random() * (b - a);

// tileable value-noise fBm in [0,1]
export function fbm(w, h, cells, oct = 4, seed = 1) {
  const out = new Float32Array(w * h);
  let amp = 1, total = 0;
  for (let o = 0; o < oct; o++) {
    const n = cells << o, g = new Float32Array(n * n);
    let s = seed * 9301 + o * 49297;
    for (let i = 0; i < g.length; i++) { s = (s * 16807) % 2147483647; g[i] = s / 2147483647; }
    for (let y = 0; y < h; y++) {
      const fy = (y / h) * n, y0 = Math.floor(fy), ty = fy - y0, sy = ty * ty * (3 - 2 * ty);
      const r0 = (y0 % n) * n, r1 = ((y0 + 1) % n) * n;
      for (let x = 0; x < w; x++) {
        const fx = (x / w) * n, x0 = Math.floor(fx), tx = fx - x0, sx = tx * tx * (3 - 2 * tx);
        const a = g[r0 + (x0 % n)], b = g[r0 + ((x0 + 1) % n)], c = g[r1 + (x0 % n)], d = g[r1 + ((x0 + 1) % n)];
        out[y * w + x] += amp * ((a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy);
      }
    }
    total += amp; amp *= 0.5;
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

function tex(canvas, color, repeat) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 8;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (repeat) t.repeat.set(repeat[0], repeat[1]);
  return t;
}
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

// height field -> tangent-space normal map
function normalFrom(hgt, w, h, strength) {
  const c = canvas(w, h), x = c.getContext('2d'), img = x.createImageData(w, h), d = img.data;
  for (let y = 0; y < h; y++) for (let X = 0; X < w; X++) {
    const l = hgt[y * w + ((X - 1 + w) % w)], r = hgt[y * w + ((X + 1) % w)];
    const u = hgt[((y - 1 + h) % h) * w + X], dn = hgt[((y + 1) % h) * w + X];
    let nx = (l - r) * strength, ny = (u - dn) * strength, nz = 1;
    const k = 1 / Math.hypot(nx, ny, nz);
    const i = (y * w + X) * 4;
    d[i] = (nx * k * 0.5 + 0.5) * 255; d[i + 1] = (ny * k * 0.5 + 0.5) * 255; d[i + 2] = (nz * k * 0.5 + 0.5) * 255; d[i + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  return c;
}

// aggregate surface: stones of different greys pressed into dark binder
export function surface(S, base, stoneTone, stones, seed) {
  const hgt = fbm(S, S, 8, 4, seed);
  const col = new Float32Array(S * S * 3);
  const macro = fbm(S, S, 3, 3, seed + 7);
  for (let i = 0; i < S * S; i++) {
    const m = 0.85 + macro[i] * 0.3, v = base * m * (0.9 + hgt[i] * 0.2);
    col[i * 3] = v; col[i * 3 + 1] = v; col[i * 3 + 2] = v * 1.03;
    hgt[i] *= 0.35;
  }
  const rough = new Float32Array(S * S).fill(0.92);
  for (let n = 0; n < stones; n++) {
    const cx = Math.random() * S, cy = Math.random() * S, r = rnd(0.5, 1.8) * (S / 1024) * 1.4;
    const tone = stoneTone * rnd(0.55, 1.1), polish = rnd(0.72, 0.9);
    const r2 = r * r, R = Math.ceil(r);
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const q = (dx * dx + dy * dy) / r2;
      if (q > 1) continue;
      const X = ((Math.floor(cx) + dx) % S + S) % S, Y = ((Math.floor(cy) + dy) % S + S) % S, i = Y * S + X;
      const e = 1 - q;
      col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = col[i * 3] * (1 - e) + tone * e;
      hgt[i] = Math.max(hgt[i], 0.35 + e * 0.65);
      rough[i] = Math.min(rough[i], polish + (1 - e) * 0.3);
    }
  }
  const c = canvas(S, S), x = c.getContext('2d'), img = x.createImageData(S, S), d = img.data;
  const rc = canvas(S, S), rx = rc.getContext('2d'), rimg = rx.createImageData(S, S), rd = rimg.data;
  for (let i = 0; i < S * S; i++) {
    d[i * 4] = Math.min(255, col[i * 3]); d[i * 4 + 1] = Math.min(255, col[i * 3 + 1]); d[i * 4 + 2] = Math.min(255, col[i * 3 + 2]); d[i * 4 + 3] = 255;
    const r = rough[i] * 255; rd[i * 4] = r; rd[i * 4 + 1] = r; rd[i * 4 + 2] = r; rd[i * 4 + 3] = 255;
  }
  x.putImageData(img, 0, 0); rx.putImageData(rimg, 0, 0);
  return { color: c, rough: rc, normal: normalFrom(hgt, S, S, 2.2) };
}

export function buildRoad(scene, { mobile }) {
  const L = TRACK_LEN + 260, X0 = -90, CX = X0 + L / 2, W = 14;
  const S = mobile ? 512 : 1024, TILE = 4;     // one texture tile = 4 m x 4 m
  const group = new THREE.Group();
  scene.add(group);

  // ---- asphalt ----
  const a = surface(S, 58, 92, mobile ? 9000 : 32000, 3);
  const rep = [L / TILE, W / TILE];
  const roadMat = new THREE.MeshStandardMaterial({
    map: tex(a.color, true, rep), roughnessMap: tex(a.rough, false, rep), normalMap: tex(a.normal, false, rep),
    normalScale: new THREE.Vector2(0.6, 0.6), roughness: 1, metalness: 0, envMapIntensity: 0.3
  });
  const road = new THREE.Mesh(new THREE.PlaneGeometry(L, W), roadMat);
  road.rotation.x = -Math.PI / 2; road.position.set(CX, 0, 0); road.receiveShadow = true;
  group.add(road);

  // ---- concrete launch pad: x -14 .. 60, between the outer lines ----
  const PAD0 = -14, PAD1 = 60, PW = 12.4;
  const cS = mobile ? 256 : 512;
  const cs = surface(cS, 150, 175, mobile ? 1500 : 6000, 11);
  const padCanvas = canvas(cS, cS), pc = padCanvas.getContext('2d');
  pc.drawImage(cs.color, 0, 0);
  // brushed finish across the lane
  pc.globalAlpha = 0.07; pc.strokeStyle = '#000';
  for (let y = 0; y < cS; y += 3) { pc.beginPath(); pc.moveTo(0, y + rnd(-1, 1)); pc.lineTo(cS, y + rnd(-1, 1)); pc.stroke(); }
  pc.globalAlpha = 1;
  const padRep = [(PAD1 - PAD0) / 5, PW / 5];
  const padMat = new THREE.MeshStandardMaterial({
    map: tex(padCanvas, true, padRep), roughnessMap: tex(cs.rough, false, padRep), normalMap: tex(cs.normal, false, padRep),
    normalScale: new THREE.Vector2(0.4, 0.4), roughness: 1, envMapIntensity: 0.35,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1
  });
  const pad = new THREE.Mesh(new THREE.PlaneGeometry(PAD1 - PAD0, PW), padMat);
  pad.rotation.x = -Math.PI / 2; pad.position.set((PAD0 + PAD1) / 2, 0.002, 0); pad.receiveShadow = true;
  group.add(pad);
  // expansion joints every 5 m and down the middle
  const jointMat = new THREE.MeshBasicMaterial({ color: 0x1a1a1a, transparent: true, opacity: 0.55, depthWrite: false });
  for (let x = PAD0 + 5; x < PAD1; x += 5) {
    const j = new THREE.Mesh(new THREE.PlaneGeometry(0.025, PW), jointMat);
    j.rotation.x = -Math.PI / 2; j.position.set(x, 0.004, 0); group.add(j);
  }

  // ---- overlay: rubber lanes, burnouts, oil, patches (no tiling) ----
  const OW = mobile ? 2048 : 4096, OH = 256, pxm = OW / L, pzm = OH / W;
  const ov = canvas(OW, OH), o = ov.getContext('2d');
  const X = (x) => (x - X0) * pxm, Z = (z) => (z + W / 2) * pzm;
  // faded patch repairs and surface wear
  for (let i = 0; i < 26; i++) {
    const x = rnd(X0 + 70, X0 + L - 10), w = rnd(3, 14), z = rnd(-6, 6), h = rnd(1, 4);
    o.fillStyle = Math.random() < 0.5 ? `rgba(22,22,24,${rnd(0.25, 0.45)})` : `rgba(120,120,126,${rnd(0.08, 0.16)})`;
    o.fillRect(X(x), Z(z - h / 2), w * pxm, h * pzm);
  }
  // rubber laid down in each lane: heavy at the launch, fading down the strip
  for (const lane of [1.6, -1.6]) {
    for (let k = 0; k < 14; k++) {
      const off = rnd(-0.28, 0.28), width = rnd(0.08, 0.2);
      for (let x = -6; x < TRACK_LEN + 10; x += 2) {
        const f = x < 0 ? 0.55 : x < 60 ? 0.95 - x / 120 : Math.max(0.12, 0.45 - (x - 60) / 900);
        o.fillStyle = `rgba(8,8,9,${f * rnd(0.12, 0.3)})`;
        o.fillRect(X(x), Z(lane + off + Math.sin(x * 0.07 + k) * 0.05 - width / 2), 2 * pxm + 1, width * pzm);
      }
    }
    // burnout box behind the line: thick black donut marks
    for (let i = 0; i < 40; i++) {
      o.fillStyle = `rgba(5,5,6,${rnd(0.1, 0.25)})`;
      o.beginPath(); o.ellipse(X(rnd(-9, -1)), Z(lane + rnd(-0.3, 0.3)), rnd(1, 4) * pxm, rnd(0.1, 0.25) * pzm, 0, 0, 7); o.fill();
    }
  }
  // oil drips at the start and some random ones
  for (let i = 0; i < 40; i++) {
    const x = i < 16 ? rnd(-10, 6) : rnd(0, TRACK_LEN), z = rnd(-5.5, 5.5);
    o.fillStyle = `rgba(4,4,8,${rnd(0.15, 0.4)})`;
    o.beginPath(); o.ellipse(X(x), Z(z), rnd(0.1, 0.5) * pxm, rnd(0.1, 0.4) * pzm, rnd(0, 3), 0, 7); o.fill();
  }
  const ovTex = tex(ov, true);
  ovTex.wrapS = ovTex.wrapT = THREE.ClampToEdgeWrapping;
  const overlay = new THREE.Mesh(new THREE.PlaneGeometry(L, W), new THREE.MeshStandardMaterial({
    map: ovTex, transparent: true, depthWrite: false, roughness: 0.6, metalness: 0, envMapIntensity: 0.5,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
  }));
  overlay.rotation.x = -Math.PI / 2; overlay.position.set(CX, 0.005, 0); overlay.receiveShadow = true;
  group.add(overlay);

  // ---- worn paint lines ----
  const paint = canvas(512, 32), p = paint.getContext('2d');
  p.fillStyle = '#f4f4f0'; p.fillRect(0, 0, 512, 32);
  const pimg = p.getImageData(0, 0, 512, 32), pd = pimg.data, wear = fbm(512, 32, 16, 3, 5);
  for (let i = 0; i < 512 * 32; i++) pd[i * 4 + 3] = Math.max(0, Math.min(255, (wear[i] * 1.9 - 0.45) * 255 + (Math.random() - 0.5) * 60));
  p.putImageData(pimg, 0, 0);
  const lineMat = (len) => new THREE.MeshStandardMaterial({
    map: tex(paint, true, [len / 6, 1]), transparent: true, depthWrite: false, roughness: 0.55,
    polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3
  });
  const line = (x, z, w, d, along = true) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(along ? w : d, along ? d : w), lineMat(along ? w : d));
    m.rotation.x = -Math.PI / 2;
    if (!along) m.rotation.z = Math.PI / 2;
    m.position.set(x, 0.007, z); m.receiveShadow = true; group.add(m);
  };
  line(CX, 0, L, 0.14);
  line(CX, 6.2, L, 0.18);
  line(CX, -6.2, L, 0.18);
  line(0, 0, 12.4, 0.35, false);
  for (const d of [100, 200, 300]) line(d, 0, 12.4, 0.12, false);

  function setWet(wet) {
    roadMat.roughness = wet ? 0.62 : 1;
    roadMat.envMapIntensity = wet ? 0.7 : 0.3;
    roadMat.color.setHex(wet ? 0x9a9aa2 : 0xffffff);
    padMat.roughness = wet ? 0.6 : 1;
    padMat.envMapIntensity = wet ? 0.65 : 0.35;
    overlay.material.roughness = wet ? 0.25 : 0.6;
  }

  return { group, roadMat, setWet, L, X0, CX };
}
