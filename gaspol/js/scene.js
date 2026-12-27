import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { TRACK_LEN } from './config.js';
import { loadPhoto, loadKeyed } from './assets.js';
import { buildRoad } from './road.js';

const rnd = (a, b) => a + Math.random() * (b - a);

function canvasTex(w, h, draw, repeat) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.userData.own = true;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  return t;
}

// bintik rawak terus pada piksel (laju, walaupun di phone)
function noise(ctx, w, h, base, spread, count, size = 2) {
  ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
  const id = ctx.getImageData(0, 0, w, h), d = id.data;
  const dens = Math.min(1, (count * size * size) / (w * h));
  for (let i = 0; i < d.length; i += 4) {
    if (Math.random() > dens) continue;
    const v = (Math.random() * 2 - 1) * spread * 0.6;
    d[i] += v; d[i + 1] += v; d[i + 2] += v;
  }
  ctx.putImageData(id, 0, 0);
}
// banyak garisan halus dalam beberapa laluan sahaja (bukan satu laluan setiap garisan)
function blades(c, w, h, n, color, len) {
  for (let b = 0; b < 6; b++) {
    c.strokeStyle = color(); c.beginPath();
    for (let i = 0; i < n / 6; i++) { const x = rnd(0, w), y = rnd(0, h); c.moveTo(x, y); c.lineTo(x + rnd(-2, 2), y - rnd(len[0], len[1])); }
    c.stroke();
  }
}

function signTex(text, bg, fg, w = 512, h = 128, font = 'italic 800 84px "Barlow Condensed", sans-serif') {
  return canvasTex(w, h, (c) => {
    c.fillStyle = bg; c.fillRect(0, 0, w, h);
    c.fillStyle = fg; c.font = font; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(text, w / 2, h / 2 + 4);
  });
}

function glowTex(inner = 'rgba(255,255,255,1)') {
  return canvasTex(128, 128, (c, w) => {
    const g = c.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    g.addColorStop(0, inner); g.addColorStop(0.35, 'rgba(255,255,255,.35)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.fillRect(0, 0, w, w);
  });
}

// tekstur tanah ikut lokasi
const GROUND = {
  'rumput-kering': (c, w, h) => {
    noise(c, w, h, '#6d7142', 50, 14000, 2);
    blades(c, w, h, 5000, () => `rgba(${rnd(120, 170) | 0},${rnd(120, 150) | 0},${rnd(60, 80) | 0},${rnd(0.15, 0.4)})`, [3, 7]);
    for (let i = 0; i < 30; i++) { c.fillStyle = `rgba(90,80,50,${rnd(0.05, 0.15)})`; c.beginPath(); c.ellipse(rnd(0, w), rnd(0, h), rnd(10, 50), rnd(6, 24), rnd(0, 3), 0, 7); c.fill(); }
  },
  rumput: (c, w, h) => {
    noise(c, w, h, '#4f7a2a', 45, 12000, 2);
    blades(c, w, h, 7000, () => `rgba(${rnd(60, 120) | 0},${rnd(130, 175) | 0},${rnd(40, 70) | 0},${rnd(0.2, 0.5)})`, [3, 8]);
    for (let i = 0; i < 25; i++) { c.fillStyle = `rgba(40,60,20,${rnd(0.06, 0.16)})`; c.beginPath(); c.ellipse(rnd(0, w), rnd(0, h), rnd(10, 50), rnd(6, 24), rnd(0, 3), 0, 7); c.fill(); }
  },
  turapan: (c, w, h) => {
    noise(c, w, h, '#3a3b40', 40, 16000, 2);
    c.strokeStyle = 'rgba(15,15,18,.55)'; c.lineWidth = 2;
    for (let x = 0; x <= w; x += w / 4) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h); c.stroke(); }
    for (let y = 0; y <= h; y += h / 4) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); }
    for (let i = 0; i < 20; i++) { c.fillStyle = `rgba(10,10,14,${rnd(0.1, 0.3)})`; c.beginPath(); c.ellipse(rnd(0, w), rnd(0, h), rnd(10, 40), rnd(5, 18), rnd(0, 3), 0, 7); c.fill(); }
  }
};

function disposeTree(root) {
  root.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of mats) {
      for (const k of ['map', 'emissiveMap', 'roughnessMap', 'alphaMap']) if (m[k] && m[k].userData.own) m[k].dispose();
      m.dispose();
    }
  });
}

export function createWorld(container) {
  const mobile = matchMedia('(pointer:coarse)').matches;
  const renderer = new THREE.WebGLRenderer({ antialias: !mobile || devicePixelRatio < 2, powerPreference: 'high-performance' });
  // resolusi maksimum; turun sendiri kalau FPS rendah (lihat setQuality)
  const maxDPR = Math.min(devicePixelRatio, mobile ? 1.5 : 1.75);
  let dpr = maxDPR;
  renderer.setPixelRatio(dpr);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xd9926e, 60, 430);
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 2000);

  // pantulan cahaya (krom, cat, cermin). Diganti dengan gambar langit lokasi bila ada.
  const pmrem = new THREE.PMREMGenerator(renderer);
  const roomEnv = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  let locEnv = null;
  scene.environment = roomEnv;

  // ---------- langit (bila tiada gambar) ----------
  const sunDir = new THREE.Vector3(-0.55, 0.1, -0.83).normalize();
  const skyU = {
    top: { value: new THREE.Color(0x203a6e) }, mid: { value: new THREE.Color(0xb07a8a) },
    bot: { value: new THREE.Color(0xffa463) }, sunDir: { value: sunDir }, glow: { value: 1 }
  };
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(1200, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyU,
      vertexShader: 'varying vec3 vP;void main(){vP=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
      fragmentShader: `uniform vec3 top,mid,bot,sunDir;uniform float glow;varying vec3 vP;
        void main(){float h=vP.y;vec3 c=h>0.1?mix(mid,top,smoothstep(0.1,0.55,h)):mix(bot,mid,smoothstep(-0.03,0.1,h));
        float s=max(dot(vP,sunDir),0.0);c+=(vec3(1.0,0.8,0.5)*pow(s,900.0)*3.0+vec3(1.0,0.55,0.3)*pow(s,12.0)*0.45)*glow;
        gl_FragColor=vec4(c,1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        }`
    })
  );
  sky.renderOrder = -3;
  scene.add(sky);

  // ---------- cahaya ----------
  const hemi = new THREE.HemisphereLight(0xc4d4ff, 0x5a4636, 0.6);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffd3a1, 2.4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(mobile ? 512 : 1024, mobile ? 512 : 1024);
  Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 10, bottom: -10, near: 1, far: 90 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);
  const sunOff = new THREE.Vector3(-18, 26, 30);
  // rim light from behind: outlines the bike and rider against the background
  const rim = new THREE.DirectionalLight(0xbfd4ff, 0.9);
  scene.add(rim, rim.target);
  const rimOff = new THREE.Vector3(10, 8, -24);

  // ---------- road (same for every location) ----------
  const strip = buildRoad(scene, { mobile });
  const { L, CX, X0 } = strip;

  const checker = canvasTex(256, 64, (c) => {
    for (let x = 0; x < 16; x++) for (let y = 0; y < 4; y++) { c.fillStyle = (x + y) % 2 ? '#111' : '#f5f5f5'; c.fillRect(x * 16, y * 16, 16, 16); }
  });
  const fin = new THREE.Mesh(new THREE.PlaneGeometry(12.4, 1.4), new THREE.MeshStandardMaterial({ map: checker, roughness: 0.6 }));
  fin.rotation.set(-Math.PI / 2, 0, Math.PI / 2); fin.position.set(TRACK_LEN, 0.008, 0); fin.receiveShadow = true;
  scene.add(fin);

  const curbTex = canvasTex(128, 16, (c) => { for (let i = 0; i < 8; i++) { c.fillStyle = i % 2 ? '#e8e8e8' : '#c8102e'; c.fillRect(i * 16, 0, 16, 16); } }, [L / 4, 1]);
  const curb = new THREE.Mesh(new THREE.BoxGeometry(L, 0.12, 0.5), new THREE.MeshStandardMaterial({ map: curbTex, roughness: 0.7 }));
  curb.position.set(CX, 0.06, 7.25); curb.receiveShadow = true; scene.add(curb);

  const steel = new THREE.MeshStandardMaterial({ color: 0x8a8f96, metalness: 0.7, roughness: 0.4 });

  // gerbang FINISH
  const gantry = new THREE.Group();
  for (const z of [7.6, -7.6]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.4, 6, 0.4), steel); p.position.set(0, 3, z); gantry.add(p); }
  const fsign = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.4, 15.6), [steel, steel, steel, steel,
    new THREE.MeshStandardMaterial({ map: signTex('FINISH 402M', '#111', '#fff', 1024, 128, 'italic 800 100px "Barlow Condensed", sans-serif'), emissive: 0xffffff, emissiveIntensity: 0.15 }), steel]);
  fsign.material[4].emissiveMap = fsign.material[4].map;
  fsign.position.set(0, 6.4, 0); fsign.rotation.y = Math.PI / 2; gantry.add(fsign);
  gantry.position.set(TRACK_LEN, 0, 0); gantry.traverse(o => { o.castShadow = true; });
  scene.add(gantry);

  // papan jarak
  for (const d of [100, 200, 300]) {
    const s = new THREE.Mesh(new THREE.PlaneGeometry(2, 1), new THREE.MeshStandardMaterial({ map: signTex(d + 'm', '#fff', '#111', 256, 128) }));
    s.position.set(d, 2.0, -7.7); scene.add(s);
  }

  // lampu mula (christmas tree)
  const tree = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.0, 0.16), new THREE.MeshStandardMaterial({ color: 0x222222, metalness: 0.4, roughness: 0.6 }));
  pole.position.y = 1; tree.add(pole);
  const bulbs = [];
  const defs = [[0xffaa00, 1.95], [0xffaa00, 1.75], [0xffaa00, 1.55], [0x22ff55, 1.3], [0xff2222, 1.1]];
  for (const [c, y] of defs) {
    const m = new THREE.MeshStandardMaterial({ color: 0x222222, emissive: c, emissiveIntensity: 0 });
    for (const z of [0.15, -0.15]) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 8), m); b.position.set(0, y, z); tree.add(b); }
    bulbs.push(m);
  }
  tree.position.set(1.2, 0, 0); scene.add(tree);
  const setTree = (stage) => {
    bulbs.forEach((m, i) => { m.emissiveIntensity = (i < 3 && stage >= i + 1 && stage < 4) || (i === 3 && stage === 4) || (i === 4 && stage === 5) ? 3 : 0; });
  };

  // ============ LOKASI ============
  let locGroup = null, backdrop = null, token = 0;

  // grafik kod (bila gambar lokasi tiada)
  function propsFallback(g, loc) {
    const m4 = new THREE.Matrix4();
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6d5a45, roughness: 1 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x3f6b2c, roughness: 0.9, side: THREE.DoubleSide });
    const leafGeo = new THREE.PlaneGeometry(3.2, 0.55, 6, 1);
    { const p = leafGeo.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i) + 1.6; p.setX(i, x); p.setY(i, p.getY(i) * (1 - x / 3.4)); p.setZ(i, -0.11 * x * x); } leafGeo.computeVertexNormals(); }
    const palm = (x, z, h) => {
      const p = new THREE.Group(), lean = rnd(-0.15, 0.15);
      const t = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.26, h, 8), trunkMat);
      t.position.y = h / 2; t.rotation.z = lean; p.add(t);
      const top = new THREE.Group(); top.position.set(-Math.sin(lean) * h, h, 0);
      for (let i = 0; i < 9; i++) { const l = new THREE.Mesh(leafGeo, leafMat); l.rotation.set(rnd(-0.2, 0.2), (i / 9) * Math.PI * 2, rnd(0.1, 0.5)); top.add(l); }
      p.add(top); p.position.set(x, 0, z); p.traverse(o => { o.castShadow = true; }); g.add(p);
    };
    if (loc.id === 'litar') {
      const standMat = new THREE.MeshStandardMaterial({ color: 0x9c978f, roughness: 0.9 });
      const roofMat = new THREE.MeshStandardMaterial({ color: 0xe6e6e6, roughness: 0.5, metalness: 0.3, side: THREE.DoubleSide });
      const crowd = new THREE.InstancedMesh(new THREE.BoxGeometry(0.42, 0.75, 0.32), new THREE.MeshStandardMaterial({ roughness: 0.85 }), 1400);
      const shirt = [0xc8102e, 0x1f4fd1, 0xf2f2f2, 0x222222, 0xffd21a, 0x0e6b3c, 0xff7a1a, 0x7a3fbf, 0x555555];
      const col = new THREE.Color();
      let ci = 0;
      const stand = (x0, len) => {
        for (let s = 0; s < 7; s++) {
          const st = new THREE.Mesh(new THREE.BoxGeometry(len, 0.55, 1.1), standMat);
          st.scale.y = 1 + s * 2; st.position.set(x0 + len / 2, (0.55 * (1 + s * 2)) / 2, -10.5 - s * 1.1);
          st.receiveShadow = true; g.add(st);
          for (let x = x0 + 0.4; x < x0 + len - 0.3 && ci < crowd.count; x += rnd(0.55, 1.4)) {
            m4.makeTranslation(x, 0.55 * (1 + s * 2) + 0.38, -10.5 - s * 1.1); crowd.setMatrixAt(ci, m4);
            crowd.setColorAt(ci, col.setHex(shirt[(Math.random() * shirt.length) | 0])); ci++;
          }
        }
        const roof = new THREE.Mesh(new THREE.PlaneGeometry(len + 2, 10), roofMat);
        roof.rotation.x = -Math.PI / 2 + 0.18; roof.position.set(x0 + len / 2, 9.4, -13.8); roof.castShadow = true; g.add(roof);
      };
      stand(-50, 70); stand(40, 60); stand(300, 70);
      crowd.count = ci; crowd.instanceColor.needsUpdate = true; g.add(crowd);
    }
    if (loc.id !== 'bandar') {
      for (let x = X0; x < X0 + L + 40; x += rnd(14, 32)) palm(x, rnd(-34, -28), rnd(8, 13));
    }
    if (loc.id === 'bandar') {
      const win = canvasTex(64, 128, (c, w, h) => {
        c.fillStyle = '#2a2c36'; c.fillRect(0, 0, w, h);
        for (let y = 4; y < h; y += 10) for (let x = 4; x < w; x += 10) { c.fillStyle = Math.random() < 0.45 ? '#ffcf7a' : '#151722'; c.fillRect(x, y, 6, 6); }
      });
      win.wrapS = win.wrapT = THREE.RepeatWrapping;
      const bMat = new THREE.MeshStandardMaterial({ map: win, emissiveMap: win, emissive: 0xffffff, emissiveIntensity: 0.8, roughness: 0.8 });
      for (let x = X0 - 60; x < X0 + L + 60; x += rnd(9, 16)) {
        const h = rnd(7, 16), w = rnd(7, 12);
        const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, 8), bMat); b.position.set(x, h / 2, rnd(-28, -24)); g.add(b);
      }
    }
  }

  function farFallback(g, loc) {
    const night = loc.light.wet;
    const win = canvasTex(64, 128, (c, w, h) => {
      c.fillStyle = night ? '#1d2030' : '#5d5f6a'; c.fillRect(0, 0, w, h);
      for (let y = 4; y < h; y += 10) for (let x = 4; x < w; x += 10) { c.fillStyle = Math.random() < 0.35 ? '#ffcf7a' : '#2c2f3a'; c.fillRect(x, y, 6, 6); }
    });
    win.wrapS = win.wrapT = THREE.RepeatWrapping;
    const bMat = new THREE.MeshStandardMaterial({ map: win, emissiveMap: win, emissive: 0xffffff, emissiveIntensity: night ? 0.9 : 0.25, roughness: 0.8 });
    if (loc.id !== 'kampung') {
      for (let x = X0 - 100; x < X0 + L + 150; x += rnd(14, 30)) {
        const h = rnd(14, 70), w = rnd(10, 22);
        const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, rnd(10, 20)), bMat);
        b.position.set(x, h / 2, rnd(-170, -110)); g.add(b);
      }
    }
    const hillMat = new THREE.MeshStandardMaterial({ color: loc.id === 'kampung' ? 0x4a6a4a : 0x4d5a4a, roughness: 1 });
    for (let x = X0 - 200; x < X0 + L + 300; x += rnd(60, 120)) {
      const r = rnd(40, 90);
      const h = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), hillMat);
      h.scale.y = rnd(0.3, 0.55); h.position.set(x, 0, rnd(-330, -260)); g.add(h);
    }
  }

  async function setLocation(loc, banners = []) {
    const my = ++token;
    const im = loc.img || {};
    const [far, mid] = await Promise.all([
      im.langit ? loadPhoto(im.langit, im.horizon ?? 0.7) : null,
      im.belakang ? loadKeyed(im.belakang) : null
    ]);
    if (my !== token) return;

    if (locGroup) { scene.remove(locGroup); disposeTree(locGroup); }
    const g = locGroup = new THREE.Group();
    scene.add(g);
    backdrop = null;

    // --- cahaya & langit ---
    const S = loc.light;
    skyU.top.value.setHex(S.sky[0]); skyU.mid.value.setHex(S.sky[1]); skyU.bot.value.setHex(S.sky[2]); skyU.glow.value = S.glow;
    hemi.color.setHex(S.hemi[0]); hemi.groundColor.setHex(S.hemi[1]); hemi.intensity = S.hemi[2];
    sun.color.setHex(S.sun[0]); sun.intensity = S.sun[1];
    rim.color.setHex(S.wet ? 0x8fb4ff : 0xffe2c4); rim.intensity = S.wet ? 1.4 : 0.8;
    renderer.toneMappingExposure = S.exposure;
    scene.fog.color.setHex(S.fog[0]); scene.fog.near = S.fog[1]; scene.fog.far = S.fog[2];
    strip.setWet(S.wet);

    if (locEnv) { locEnv.dispose(); locEnv = null; }
    scene.environment = roomEnv;

    // --- latar jauh: silinder gambar mengelilingi kamera ---
    if (far) {
      const R = 620, H = (Math.PI * R) / far.aspect, hf = im.horizon ?? 0.7;
      const t = far.tex.clone();
      t.wrapS = THREE.MirroredRepeatWrapping; t.repeat.set(-2, 1); t.offset.set(1, 0); t.needsUpdate = true; t.userData.own = true;
      backdrop = new THREE.Mesh(
        new THREE.CylinderGeometry(R, R, H, 96, 1, true, Math.PI / 2, Math.PI * 2),
        new THREE.MeshBasicMaterial({ map: t, side: THREE.BackSide, fog: false, toneMapped: false, depthWrite: false })
      );
      backdrop.position.y = H * (hf - 0.5);
      backdrop.renderOrder = -2;
      g.add(backdrop);
      scene.fog.color.copy(far.horizon);
      // pantulan dari gambar langit lokasi
      const e = far.tex.clone(); e.mapping = THREE.EquirectangularReflectionMapping; e.needsUpdate = true;
      locEnv = pmrem.fromEquirectangular(e).texture;
      e.dispose();
      scene.environment = locEnv;
    } else {
      farFallback(g, loc);
    }

    // --- tanah ---
    const gTex = canvasTex(512, 512, GROUND[loc.ground] || GROUND.rumput, [450, 450]);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(3600, 3600), new THREE.MeshStandardMaterial({ map: gTex, roughness: S.wet ? 0.6 : 1, envMapIntensity: 0.45 }));
    ground.rotation.x = -Math.PI / 2; ground.position.set(CX, -0.03, 0); ground.receiveShadow = true;
    g.add(ground);

    // --- tembok, banner, pagar (sebelah jauh trek) ---
    const wall = new THREE.Mesh(new THREE.BoxGeometry(L, 1.1, 0.5), new THREE.MeshStandardMaterial({ color: loc.wall, roughness: 0.95 }));
    wall.position.set(CX, 0.55, -8); wall.castShadow = wall.receiveShadow = true; g.add(wall);

    const glowB = S.wet ? 0.55 : 0.08;
    let mats;
    if (banners.length) {
      mats = banners.map(b => ({ mat: new THREE.MeshStandardMaterial({ map: b.tex, emissiveMap: b.tex, emissive: 0xffffff, emissiveIntensity: glowB, roughness: 0.6 }), aspect: b.aspect }));
    } else {
      mats = [
        ['GASPOL', '#c8102e', '#fff'], ['DRAG FEST', '#111', '#ffd21a'], ['MINYAK 2T', '#0e6b3c', '#fff'],
        ['BENGKEL AH SENG', '#fff', '#c8102e'], ['TAYAR LAJU', '#1f4fd1', '#fff'], ['402 METER', '#ffd21a', '#111'],
        ['KEDAI KOPI PAK ALI', '#fff', '#222'], ['SPORT RIM', '#222', '#fff']
      ].map(([t, b, f]) => { const m = signTex(t, b, f); return { mat: new THREE.MeshStandardMaterial({ map: m, emissiveMap: m, emissive: 0xffffff, emissiveIntensity: glowB, roughness: 0.7 }), aspect: 8 }; });
    }
    const BW = 7.6;
    for (let x = X0 + 6, i = 0; x < X0 + L; x += 9, i++) {
      const { mat, aspect } = mats[i % mats.length];
      const bh = Math.min(1.6, Math.max(0.6, BW / aspect));
      const b = new THREE.Mesh(new THREE.PlaneGeometry(BW, bh), mat);
      b.position.set(x, 0.1 + bh / 2, -7.74); g.add(b);
    }
    const rail = new THREE.Mesh(new THREE.BoxGeometry(L, 0.05, 0.05), steel);
    rail.position.set(CX, 2.2, -8.1); g.add(rail);
    const posts = new THREE.InstancedMesh(new THREE.BoxGeometry(0.06, 1.1, 0.06), steel, Math.ceil(L / 3));
    const m4 = new THREE.Matrix4();
    for (let i = 0; i < posts.count; i++) { m4.makeTranslation(X0 + i * 3, 1.65, -8.1); posts.setMatrixAt(i, m4); }
    g.add(posts);

    // --- lapisan tengah dari gambar ---
    if (mid) {
      const M = loc.mid || { z: -24, h: 13 };
      const tileW = M.h * mid.aspect, len = L + 260;
      const t = mid.tex;
      t.wrapS = THREE.MirroredRepeatWrapping; t.repeat.set(len / tileW, 1); t.needsUpdate = true;
      const p = new THREE.Mesh(new THREE.PlaneGeometry(len, M.h), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false, color: M.tint ?? 0xffffff }));
      p.position.set(CX, mid.bottom * M.h - M.h / 2 - 0.1, M.z);
      p.renderOrder = -1;
      g.add(p);
    } else {
      propsFallback(g, loc);
    }

    // --- tiang lampu jalan (waktu malam) ---
    if (loc.lamps) {
      const lampMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffc070, emissiveIntensity: 4 });
      const pool = new THREE.MeshBasicMaterial({ map: glowTex(), color: 0xffa64a, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
      const halo = new THREE.SpriteMaterial({ map: glowTex(), color: 0xffb060, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
      const neon = [0xff2d95, 0x23d5ff, 0x39ff7a, 0xffd23a, 0x8a5cff];
      for (let x = X0 + 10, i = 0; x < X0 + L; x += 30, i++) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 7, 8), steel);
        post.position.set(x, 3.5, -8.7); post.castShadow = true; g.add(post);
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 1.6), steel);
        arm.position.set(x, 6.95, -7.95); g.add(arm);
        const head = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, 0.28), lampMat);
        head.position.set(x, 6.88, -7.2); g.add(head);
        const s = new THREE.Sprite(halo); s.position.set(x, 6.8, -7.2); s.scale.set(2.6, 2.6, 1); g.add(s);
        const pl = new THREE.Mesh(new THREE.PlaneGeometry(14, 9), pool);
        pl.rotation.x = -Math.PI / 2; pl.position.set(x, 0.012, -5.5); pl.renderOrder = 1; g.add(pl);
        // pantulan neon pada jalan basah
        const nm = new THREE.MeshBasicMaterial({ map: glowTex(), color: neon[i % neon.length], transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
        const n = new THREE.Mesh(new THREE.PlaneGeometry(3, 10), nm);
        n.rotation.x = -Math.PI / 2; n.position.set(x + 15, 0.011, -9.5); n.renderOrder = 1; g.add(n);
      }
    }
  }

  function resize() {
    const w = container.clientWidth, h = container.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  resize();
  const ro = new ResizeObserver(resize);
  ro.observe(container);

  function followShadow(x) {
    sun.target.position.set(x + 4, 0, 0);
    sun.position.copy(sun.target.position).add(sunOff);
    rim.target.position.copy(sun.target.position);
    rim.position.copy(sun.target.position).add(rimOff);
  }

  function render() {
    sky.position.copy(camera.position);
    if (backdrop) backdrop.position.set(camera.position.x * 0.92, backdrop.position.y, camera.position.z * 0.92);
    renderer.render(scene, camera);
  }

  // FPS rendah → kurangkan resolusi; FPS tinggi → naikkan semula
  function setQuality(dir) {
    const next = Math.max(0.75, Math.min(maxDPR, dpr + dir * 0.25));
    if (next === dpr) return false;
    dpr = next;
    renderer.setPixelRatio(dpr);
    resize();
    return true;
  }

  return { renderer, scene, camera, tree, setTree, followShadow, render, setLocation, setQuality, mobile };
}
