import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { resolve } from './assets.js';

// Rigged rider placed on the bike with two-bone IK (hands on grips, feet on pegs)
// and a spring-damper torso driven by the bike's real acceleration.
// Bike space: +X forward, +Y up, +Z = right side (towards the camera), origin = rear tyre contact.

const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);
const cache = new Map();
export function loadRiderGLTF(url) {
  const src = resolve(url);
  if (!cache.has(src)) cache.set(src, loader.loadAsync(src).catch((e) => { cache.delete(src); throw e; }));
  return cache.get(src);
}

const norm = (n) => (n || '').toLowerCase().replace(/^mixamorig:?/, '').replace(/[^a-z0-9]/g, '');
const NAMES = {
  hips: ['hips', 'pelvis'],
  neck: ['neck'], head: ['head'],
  uaL: ['upperarml', 'leftupperarm', 'leftarm'], faL: ['forearml', 'leftlowerarm', 'leftforearm'], hL: ['handl', 'lefthand'],
  uaR: ['upperarmr', 'rightupperarm', 'rightarm'], faR: ['forearmr', 'rightlowerarm', 'rightforearm'], hR: ['handr', 'righthand'],
  thL: ['thighl', 'leftupperleg', 'leftupleg'], shL: ['shinl', 'leftlowerleg', 'leftleg', 'calfl'], ftL: ['footl', 'leftfoot'],
  thR: ['thighr', 'rightupperleg', 'rightupleg'], shR: ['shinr', 'rightlowerleg', 'rightleg', 'calfr'], ftR: ['footr', 'rightfoot']
};

const V = () => new THREE.Vector3();
const t1 = V(), t2 = V(), t3 = V(), t4 = V(), t5 = V(), t6 = V(), t7 = V();
const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), q3 = new THREE.Quaternion(), q4 = new THREE.Quaternion();
const AX_Y = new THREE.Vector3(0, 1, 0), AX_Z = new THREE.Vector3(0, 0, 1);
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

function setWorldQuat(bone, qWorld) {
  bone.parent.getWorldQuaternion(q4).invert();
  bone.quaternion.copy(q4.multiply(qWorld));
  bone.updateMatrixWorld(true);
}

// rotate `bone` so the point `from` (world) moves towards `to` (world)
function aim(bone, from, to) {
  const o = bone.getWorldPosition(t1);
  const a = t2.copy(from).sub(o), b = t3.copy(to).sub(o);
  if (a.lengthSq() < 1e-8 || b.lengthSq() < 1e-8) return;
  q1.setFromUnitVectors(a.normalize(), b.normalize());
  bone.getWorldQuaternion(q2);
  setWorldQuat(bone, q1.multiply(q2));
}

// two-bone IK: upper → mid → end reaches target, the middle joint bends towards pole
function ik2(up, mid, end, target, pole) {
  const A = up.getWorldPosition(t4), B = mid.getWorldPosition(t5).clone(), C = end.getWorldPosition(t6);
  const a = A.distanceTo(B), b = B.distanceTo(C);
  const dir = t7.copy(target).sub(A);
  const d = clamp(dir.length(), 0.02, (a + b) * 0.999);
  dir.normalize();
  const x = (a * a - b * b + d * d) / (2 * d), h = Math.sqrt(Math.max(0, a * a - x * x));
  const perp = pole.clone().sub(A);
  perp.addScaledVector(dir, -perp.dot(dir));
  if (perp.lengthSq() < 1e-8) perp.set(0, -1, 0);
  perp.normalize();
  const Bn = A.clone().addScaledVector(dir, x).addScaledVector(perp, h);
  const T = A.clone().addScaledVector(dir, d);
  aim(up, B, Bn);
  aim(mid, end.getWorldPosition(V()), T);
}

export class Rider {
  constructor(gltf, opts = {}) {
    this.root = new THREE.Group();
    const model = this.model = SkeletonUtils.clone(gltf.scene);
    model.rotation.y = Math.PI / 2;          // glTF faces +Z; the bike faces +X
    this.root.add(model);
    this.root.updateMatrixWorld(true);
    const size = new THREE.Box3().setFromObject(model).getSize(V());
    model.scale.setScalar((opts.height || 1.72) / Math.max(0.5, size.y));
    model.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });

    const all = {};
    model.traverse((o) => { if (o.isBone) all[norm(o.name)] = o; });
    this.b = {};
    for (const [k, list] of Object.entries(NAMES)) this.b[k] = list.map((n) => all[n]).find(Boolean) || null;
    this.ok = ['hips', 'neck', 'head', 'uaL', 'faL', 'hL', 'uaR', 'faR', 'hR', 'thL', 'shL', 'ftL', 'thR', 'shR', 'ftR'].every((k) => this.b[k]);
    // spine chain = bones between hips and neck
    this.spine = [];
    if (this.ok) { let p = this.b.neck.parent; while (p && p !== this.b.hips) { this.spine.unshift(p); p = p.parent; } }

    this.bones = [];
    model.traverse((o) => { if (o.isBone) this.bones.push([o, o.quaternion.clone()]); });

    // rest orientations relative to the rider root (used to keep feet, hands and head natural)
    this.root.updateMatrixWorld(true);
    const rootQi = this.root.getWorldQuaternion(new THREE.Quaternion()).invert();
    const relQ = (bone) => rootQi.clone().multiply(bone.getWorldQuaternion(new THREE.Quaternion()));
    if (this.ok) {
      this.restQ = { head: relQ(this.b.head), ftL: relQ(this.b.ftL), ftR: relQ(this.b.ftR), hL: relQ(this.b.hL), hR: relQ(this.b.hR) };
      this.hipRest = this.root.worldToLocal(this.b.hips.getWorldPosition(V()));
      const wp = (b) => b.getWorldPosition(V());
      this.armLen = wp(this.b.uaL).distanceTo(wp(this.b.faL)) + wp(this.b.faL).distanceTo(wp(this.b.hL));
    }
    this.reach = 0;
    this.lean = 0.3; this.leanV = 0; this.foot = 1; this.wave = 0; this.t = Math.random() * 10;
    this.anchor = opts.anchor;
  }

  setAnchor(a) { this.anchor = a; }

  // s: { dt, accel, speed01, pitch, phase: 'idle'|'staged'|'race'|'finish', win, rpm01 }
  update(s) {
    if (!this.ok || !this.anchor) return;
    const dt = Math.min(0.05, s.dt || 0.016);
    this.t += dt;
    const A = this.anchor;
    const racing = s.phase === 'race';

    // ---- spring-damper torso ----
    const base = s.phase === 'idle' ? 0.38 : s.phase === 'staged' ? 0.5 : s.phase === 'finish' ? 0.3 : 0.66 + 0.32 * clamp(s.speed01, 0, 1);
    const target = base + (A.lean || 0) - clamp((s.accel || 0) * 0.05, -0.3, 0.55) + (s.pitch || 0) * 0.9;
    const k = 70, c = 2 * Math.sqrt(k) * 0.5;
    this.leanV += (k * (target - this.lean) - c * this.leanV) * dt;
    this.lean += this.leanV * dt;
    const shake = (s.rpm01 || 0) * 0.012 * Math.sin(this.t * 63) + (racing ? 0.004 * Math.sin(this.t * 17) : 0);
    const lean = this.lean + shake;
    const slide = clamp((base - this.lean) * 0.12, -0.04, 0.07);

    this.foot += ((s.phase === 'race' || (s.phase === 'finish' && s.speed01 > 0.05) ? 0 : 1) - this.foot) * Math.min(1, dt * (racing ? 7 : 2.5));
    this.wave += ((s.phase === 'finish' && s.win && s.speed01 < 0.35 ? 1 : 0) - this.wave) * Math.min(1, dt * 3);

    // ---- reset to rest pose, then place hips on the seat ----
    for (const [b, q] of this.bones) b.quaternion.copy(q);
    this.model.position.set(A.seat[0] - this.hipRest.x - slide, A.seat[1] - this.hipRest.y + this.foot * 0.02, -this.hipRest.z);
    this.root.updateMatrixWorld(true);
    const rootQ = this.root.getWorldQuaternion(q3).clone();
    const W = (x, y, z) => this.root.localToWorld(V().set(x, y, z));
    const zW = AX_Z.clone().applyQuaternion(rootQ);

    // ---- lean forward: most of it from the pelvis, the rest curls the back ----
    this.b.hips.getWorldQuaternion(q2);
    setWorldQuat(this.b.hips, q1.setFromAxisAngle(zW, -lean * 0.6).multiply(q2));
    const n = this.spine.length || 1;
    this.spine.forEach((bone) => {
      bone.getWorldQuaternion(q2);
      setWorldQuat(bone, q1.setFromAxisAngle(zW, (-lean * 0.4) / n).multiply(q2));
    });

    // ---- short arms: fold forward at the hips until the shoulders can reach the grips ----
    if (this.wave < 0.5) {
      const hp = this.root.worldToLocal(this.b.hips.getWorldPosition(V()));
      const sp = this.root.worldToLocal(this.b.uaL.getWorldPosition(V()));
      const gx = A.grip[0] - hp.x, gy = A.grip[1] - hp.y, dz = Math.abs(A.grip[2]) - Math.abs(sp.z);
      const rx = sp.x - hp.x, ry = sp.y - hp.y, L2 = (this.armLen * 0.97) ** 2 - dz * dz;
      let extra = 0;
      for (; extra < 1.0; extra += 0.04) {
        const c = Math.cos(-extra), s2 = Math.sin(-extra);
        const x = rx * c - ry * s2 - gx, y = rx * s2 + ry * c - gy;
        if (x * x + y * y <= L2) break;
      }
      this.reach += (extra - this.reach) * Math.min(1, dt * 8);
      if (this.reach > 0.005) {
        this.b.hips.getWorldQuaternion(q2);
        setWorldQuat(this.b.hips, q1.setFromAxisAngle(zW, -this.reach).multiply(q2));
      }
    }

    // ---- head looks ahead ----
    setWorldQuat(this.b.head, rootQ.clone().multiply(q1.setFromAxisAngle(AX_Z, -0.12 + clamp(lean - 0.5, -0.4, 0.4) * 0.25)).multiply(this.restQ.head));

    // ---- arms to the grips (elbows down and out) ----
    const g = A.grip;
    const gripL = W(g[0], g[1], -g[2]), gripR = W(g[0], g[1], g[2]);
    let handR = gripR;
    if (this.wave > 0.01) {
      const sh = this.root.worldToLocal(this.b.uaR.getWorldPosition(V()));
      handR = gripR.clone().lerp(W(sh.x + 0.1, sh.y + 0.62 + Math.sin(this.t * 9) * 0.05, sh.z + 0.18), this.wave);
    }
    ik2(this.b.uaL, this.b.faL, this.b.hL, gripL, W(g[0] - 0.5, g[1] - 0.6, -g[2] - 0.5));
    ik2(this.b.uaR, this.b.faR, this.b.hR, handR, W(g[0] - 0.5, g[1] - 0.6, g[2] + 0.5));
    const hy = (side) => q1.setFromAxisAngle(AX_Y, side);
    setWorldQuat(this.b.hL, rootQ.clone().multiply(hy(-Math.PI / 2)).multiply(this.restQ.hL));
    if (this.wave < 0.5) setWorldQuat(this.b.hR, rootQ.clone().multiply(hy(Math.PI / 2)).multiply(this.restQ.hR));

    // ---- legs to the pegs; left foot goes down when stopped ----
    const p = A.peg;
    const pegL = W(p[0], p[1], -p[2]), pegR = W(p[0], p[1], p[2]);
    const groundL = W(A.seat[0] + 0.18, 0.03, -0.36);
    const footL = pegL.clone().lerp(groundL, this.foot);
    ik2(this.b.thL, this.b.shL, this.b.ftL, footL, W(p[0] + 0.9, p[1] + 0.5, -p[2] - 0.35));
    ik2(this.b.thR, this.b.shR, this.b.ftR, pegR, W(p[0] + 0.9, p[1] + 0.5, p[2] + 0.35));
    setWorldQuat(this.b.ftL, rootQ.clone().multiply(this.restQ.ftL));
    setWorldQuat(this.b.ftR, rootQ.clone().multiply(this.restQ.ftR));
  }
}
