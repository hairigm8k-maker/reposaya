import * as THREE from 'three';

// Billowy smoke puffs: soft blobs clustered like a cauliflower, 4 variants in a 2x2 atlas.
function smokeAtlas() {
  const S = 256, c = document.createElement('canvas');
  c.width = c.height = S * 2;
  const x = c.getContext('2d');
  let seed = 7;
  const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let cell = 0; cell < 4; cell++) {
    const ox = (cell % 2) * S, oy = Math.floor(cell / 2) * S;
    for (let i = 0; i < 70; i++) {
      // gaussian-ish spread, bigger blobs near the middle
      const a = r() * Math.PI * 2, d = (r() + r() + r()) / 3 * S * 0.3;
      const px = ox + S / 2 + Math.cos(a) * d, py = oy + S / 2 + Math.sin(a) * d * 0.85;
      const rad = S * (0.07 + r() * 0.13) * (1 - d / (S * 0.45));
      const g = x.createRadialGradient(px, py, 0, px, py, rad);
      const al = 0.1 + r() * 0.16;
      g.addColorStop(0, `rgba(255,255,255,${al})`);
      g.addColorStop(0.6, `rgba(255,255,255,${al * 0.5})`);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = g;
      x.beginPath(); x.arc(px, py, rad, 0, Math.PI * 2); x.fill();
    }
  }
  // fade every cell to nothing at its border
  const img = x.getImageData(0, 0, S * 2, S * 2), d = img.data;
  for (let y = 0; y < S * 2; y++) for (let X = 0; X < S * 2; X++) {
    const u = ((X % S) / S - 0.5) * 2, v = ((y % S) / S - 0.5) * 2;
    const f = Math.max(0, 1 - Math.pow(Math.min(1, Math.hypot(u, v)), 2.2));
    d[(y * S * 2 + X) * 4 + 3] *= f;
  }
  x.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function glowTex() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.5, 'rgba(255,255,255,.45)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const MAX = 260;

const VERT = /* glsl */`
  attribute vec4 aP;      // xyz = centre, w = size
  attribute vec4 aQ;      // x = opacity, y = rotation, z = atlas cell, w = shade
  varying vec2 vUv;
  varying float vA;
  varying float vShade;
  varying float vTop;
  #include <fog_pars_vertex>
  void main() {
    float c = cos(aQ.y), s = sin(aQ.y);
    vec2 p = vec2(position.x * c - position.y * s, position.x * s + position.y * c) * aP.w;
    vec4 mv = modelViewMatrix * vec4(aP.xyz, 1.0);
    mv.xy += p;
    gl_Position = projectionMatrix * mv;
    float cell = aQ.z;
    vUv = (uv + vec2(mod(cell, 2.0), floor(cell / 2.0))) * 0.5;
    vA = aQ.x;
    vShade = aQ.w;
    vTop = position.y + 0.5;
    vec4 mvPosition = mv;
    #include <fog_vertex>
  }
`;
const FRAG = /* glsl */`
  uniform sampler2D map;
  uniform vec3 uLit;
  uniform vec3 uShadow;
  varying vec2 vUv;
  varying float vA;
  varying float vShade;
  varying float vTop;
  #include <fog_pars_fragment>
  void main() {
    vec4 t = texture2D(map, vUv);
    // light from above, darker underside; dense centres darker than thin edges
    vec3 col = mix(uShadow, uLit, clamp(vTop * 0.8 + 0.25 - t.a * 0.25, 0.0, 1.0)) * vShade;
    gl_FragColor = vec4(col, t.a * vA);
    #include <fog_fragment>
  }
`;

export class FX {
  constructor(scene) {
    this.scene = scene;
    // ---- smoke: one instanced draw, sorted back to front ----
    const geo = new THREE.InstancedBufferGeometry();
    const quad = new THREE.PlaneGeometry(1, 1);
    geo.index = quad.index;
    geo.setAttribute('position', quad.getAttribute('position'));
    geo.setAttribute('uv', quad.getAttribute('uv'));
    this.aP = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.aQ = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aP', this.aP);
    geo.setAttribute('aQ', this.aQ);
    geo.instanceCount = 0;
    this.uni = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      map: { value: smokeAtlas() },
      uLit: { value: new THREE.Color(0xf2efe9) },
      uShadow: { value: new THREE.Color(0x6d6a66) }
    }]);
    const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: this.uni, transparent: true, depthWrite: false, fog: true });
    this.smokeMesh = new THREE.Mesh(geo, mat);
    this.smokeMesh.frustumCulled = false;
    this.smokeMesh.renderOrder = 5;
    scene.add(this.smokeMesh);
    this.parts = [];
    this.order = [];

    // ---- nitro flame ----
    const tex = glowTex();
    this.flames = new Map();
    this.flameMat = new THREE.MeshBasicMaterial({ color: 0xff7a1a, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
    this.coreMat = new THREE.MeshBasicMaterial({ color: 0x9fd0ff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
    this.glowMat = new THREE.SpriteMaterial({ map: tex, color: 0xff8a3a, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    // ---- speed lines ----
    this.lines = [];
    const lm = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    this.lineMat = lm;
    const lg = new THREE.BoxGeometry(1, 0.012, 0.012);
    for (let i = 0; i < 60; i++) {
      const m = new THREE.Mesh(lg, lm);
      m.visible = false; scene.add(m);
      this.lines.push(m);
    }
  }

  // tint smoke to the location's light (sun colour on top, ambient underneath)
  setLight(light) {
    const sun = new THREE.Color(light.sun[0]), sky = new THREE.Color(light.hemi[0]), gnd = new THREE.Color(light.hemi[1]);
    const k = Math.min(1.15, 0.45 + light.sun[1] * 0.25);
    this.uni.uLit.value.copy(sun).lerp(new THREE.Color(1, 1, 1), 0.55).multiplyScalar(k);
    this.uni.uShadow.value.copy(sky).lerp(gnd, 0.4).multiplyScalar(0.55 + light.hemi[2] * 0.4);
  }

  // kind: 'tyre' = burnout smoke off the rear tyre, 'exhaust' = thin wisps
  puff(pos, amount = 1, spread = 1, kind = 'tyre') {
    if (this.parts.length >= MAX) this.parts.shift();
    const tyre = kind === 'tyre';
    this.parts.push({
      x: pos.x + (Math.random() - 0.5) * 0.25, y: pos.y + Math.random() * 0.08, z: pos.z + (Math.random() - 0.5) * 0.25,
      vx: tyre ? -(0.6 + Math.random() * 1.6) * spread : -0.4 - Math.random() * 0.4,
      vy: tyre ? 0.25 + Math.random() * 0.55 : 0.18 + Math.random() * 0.2,
      vz: (Math.random() - 0.35) * (tyre ? 1.4 : 0.3) * spread,
      size: tyre ? 0.35 + Math.random() * 0.3 : 0.12 + Math.random() * 0.08,
      grow: tyre ? 1.6 + Math.random() * 1.4 * amount : 0.5 + Math.random() * 0.4,
      life: 0, max: tyre ? 2.2 + Math.random() * 2.2 * amount : 0.9 + Math.random() * 0.6,
      rot: Math.random() * 6.28, spin: (Math.random() - 0.5) * (tyre ? 0.9 : 0.4),
      cell: Math.floor(Math.random() * 4),
      alpha: tyre ? 0.55 + Math.random() * 0.25 : 0.22,
      shade: tyre ? 0.92 + Math.random() * 0.12 : 0.78
    });
  }

  flame(key, parentObj) {
    if (this.flames.has(key)) return this.flames.get(key);
    const g = new THREE.Group();
    const outer = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.5, 12, 1, true), this.flameMat);
    outer.rotation.z = Math.PI / 2; outer.position.x = -0.25;
    const core = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.25, 10, 1, true), this.coreMat);
    core.rotation.z = Math.PI / 2; core.position.x = -0.12;
    const glow = new THREE.Sprite(this.glowMat); glow.scale.setScalar(0.9);
    g.add(outer, core, glow);
    g.visible = false;
    parentObj.add(g);
    const f = { g, outer, core, glow };
    this.flames.set(key, f);
    return f;
  }

  setFlame(key, parentObj, localPos, on, t) {
    const f = this.flame(key, parentObj);
    if (f.g.parent !== parentObj) parentObj.add(f.g);
    f.g.position.copy(localPos);
    f.g.visible = on;
    if (on) {
      const k = 0.8 + Math.sin(t * 60) * 0.15 + Math.random() * 0.25;
      f.g.scale.set(k * 1.4, k, k);
      f.glow.material.opacity = 0.6 + Math.random() * 0.3;
    }
  }

  clear() { this.parts.length = 0; this.smokeMesh.geometry.instanceCount = 0; }

  update(dt, camera, speedFrac) {
    // ---- smoke ----
    const ps = this.parts;
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i];
      p.life += dt;
      if (p.life >= p.max) { ps.splice(i, 1); continue; }
      const drag = 1 - Math.min(0.9, dt * 1.6);
      p.vx *= drag; p.vz *= drag; p.vy = p.vy * (1 - dt * 0.5) + dt * 0.12;   // slows, then rises as it warms
      p.x += p.vx * dt + dt * 0.35;                                               // light breeze
      p.y = Math.max(p.size * 0.3, p.y + p.vy * dt);
      p.z += p.vz * dt;
      p.rot += p.spin * dt;
    }
    const cx = camera.position.x, cy = camera.position.y, cz = camera.position.z;
    for (const p of ps) p.d = (p.x - cx) ** 2 + (p.y - cy) ** 2 + (p.z - cz) ** 2;
    const sorted = ps.slice().sort((a, b) => b.d - a.d);
    const P = this.aP.array, Q = this.aQ.array;
    for (let i = 0; i < sorted.length; i++) {
      const p = sorted[i], k = p.life / p.max;
      const size = p.size + p.grow * (1 - Math.pow(1 - k, 2.2));
      const fadeIn = Math.min(1, p.life * 6), fadeOut = Math.pow(1 - k, 1.6);
      P[i * 4] = p.x; P[i * 4 + 1] = p.y + size * 0.25; P[i * 4 + 2] = p.z; P[i * 4 + 3] = size;
      Q[i * 4] = p.alpha * fadeIn * fadeOut; Q[i * 4 + 1] = p.rot; Q[i * 4 + 2] = p.cell; Q[i * 4 + 3] = p.shade;
    }
    this.smokeMesh.geometry.instanceCount = sorted.length;
    this.aP.needsUpdate = true; this.aQ.needsUpdate = true;

    // ---- speed lines past 55% speed ----
    const on = Math.max(0, (speedFrac - 0.55) / 0.45);
    this.lineMat.opacity = on * 0.35;
    for (const m of this.lines) {
      if (on <= 0) { m.visible = false; continue; }
      if (!m.visible || m.position.x < camera.position.x - 14) {
        m.visible = true;
        m.position.set(camera.position.x + 6 + Math.random() * 30, 0.2 + Math.random() * 4, -5 + Math.random() * 10);
      }
      m.scale.x = 1 + on * 7;
    }
  }
}
