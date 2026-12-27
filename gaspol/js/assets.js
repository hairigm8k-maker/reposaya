import * as THREE from 'three';
import { keyBackground, contentBox } from './imgkey.js';

// Muat gambar dari folder assets/. Fail yang tiada = null (game guna grafik kod).
const imgCache = new Map(), outCache = new Map();

// Fail yang dah dioptimumkan oleh tools/optimize.mjs (WebP, latar dibuang, banner dipotong)
let MAN = { files: {}, meta: {} };
export async function loadManifest() {
  try {
    const r = await fetch('assets/optimized/manifest.json', { cache: 'no-cache' });
    if (r.ok) MAN = await r.json();
  } catch {}
}
export const resolve = (u) => (MAN.files && MAN.files[u]) || u;
const metaOf = (u) => (MAN.meta && MAN.meta[u]) || {};

export function loadImage(url) {
  if (!imgCache.has(url)) {
    imgCache.set(url, new Promise((res) => {
      const im = new Image();
      im.decoding = 'async';
      im.onload = () => res(im);
      im.onerror = () => res(null);
      im.src = url;
    }));
  }
  return imgCache.get(url);
}

function memo(key, fn) {
  if (!outCache.has(key)) outCache.set(key, fn());
  return outCache.get(key);
}

function toTex(src) {
  const t = src instanceof HTMLCanvasElement ? new THREE.CanvasTexture(src) : new THREE.Texture(src);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

function canvasFrom(im, box = { x: 0, y: 0, w: im.naturalWidth, h: im.naturalHeight }) {
  const c = document.createElement('canvas');
  c.width = box.w; c.height = box.h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(im, box.x, box.y, box.w, box.h, 0, 0, box.w, box.h);
  return { c, ctx };
}

// Latar jauh (langit.jpg). Juga kira warna di garis horizon untuk kabus.
export function loadPhoto(url, horizon = 0.7) {
  return memo('photo:' + url, async () => {
    const im = await loadImage(resolve(url));
    if (!im) return null;
    const W = 192, H = Math.max(8, Math.round(W * im.naturalHeight / im.naturalWidth));
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(im, 0, 0, W, H);
    const y0 = Math.max(0, Math.floor(H * (horizon - 0.035))), y1 = Math.max(y0 + 1, Math.floor(H * (horizon - 0.005)));
    const d = ctx.getImageData(0, y0, W, y1 - y0).data;
    let r = 0, g = 0, b = 0, n = d.length / 4;
    for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
    const color = new THREE.Color().setRGB(r / n / 255, g / n / 255, b / n / 255, THREE.SRGBColorSpace);
    return { tex: toTex(im), aspect: im.naturalWidth / im.naturalHeight, horizon: color };
  });
}

// Lapisan tengah (belakang.png). Latar putih/hitam dibuang automatik kalau gambar tiada lutsinar.
export function loadKeyed(url) {
  return memo('keyed:' + url, async () => {
    const m = metaOf(url);
    const im = await loadImage(resolve(url));
    if (!im) return null;
    if (m.keyed && resolve(url) !== url) {
      // dah diproses: terus guna sebagai tekstur
      return { tex: toTex(im), aspect: im.naturalWidth / im.naturalHeight, bottom: m.bottom ?? 1 };
    }
    const { c, ctx } = canvasFrom(im);
    const id = ctx.getImageData(0, 0, c.width, c.height);
    const d = id.data;
    let hasAlpha = false;
    for (let i = 3; i < d.length; i += 4 * 97) if (d[i] < 250) { hasAlpha = true; break; }
    let bottom = 1;
    if (!hasAlpha) {
      bottom = keyBackground(d, c.width, c.height).bottom;
      ctx.putImageData(id, 0, 0);
    } else {
      // gambar dah lutsinar: cari baris bawah yang ada objek
      for (let y = c.height - 1; y > 0; y--) {
        let n = 0;
        for (let x = 0; x < c.width; x += 4) if (d[(y * c.width + x) * 4 + 3] > 128) n++;
        if (n > c.width / 4 * 0.15) { bottom = (y + 1) / c.height; break; }
      }
    }
    return { tex: toTex(c), aspect: c.width / c.height, bottom };
  });
}

// Banner tepi trek: assets/banner/banner-01.jpg ... (jalur kosong di atas/bawah dipotong)
export function loadBanners(folder, max) {
  return memo('banners:' + folder, async () => {
    const one = async (i) => {
      const base = folder + 'banner-' + String(i).padStart(2, '0');
      const key = base + '.jpg';
      if (resolve(key) !== key) {
        const o = await loadImage(resolve(key));
        if (o) return { tex: toTex(o), aspect: o.naturalWidth / o.naturalHeight };
      }
      // ada manifest banner tapi fail ni tiada: jangan cari fail asal
      if (Object.keys(MAN.files || {}).some(k => k.startsWith(folder))) return null;
      let im = await loadImage(base + '.jpg');
      if (!im) im = await loadImage(base + '.png');
      if (!im) return null;
      const full = canvasFrom(im);
      const box = contentBox(full.ctx.getImageData(0, 0, full.c.width, full.c.height).data, full.c.width, full.c.height);
      const { c } = canvasFrom(im, box);
      const t = toTex(c);
      return { tex: t, aspect: box.w / box.h };
    };
    const list = await Promise.all(Array.from({ length: max }, (_, i) => one(i + 1)));
    return list.filter(Boolean);
  });
}

// Banners uploaded through Admin (full URLs), cropped the same way
export function loadBannerUrls(urls) {
  return Promise.all(urls.map(async (u) => {
    const im = await loadImage(u);
    if (!im) return null;
    const full = canvasFrom(im);
    const box = contentBox(full.ctx.getImageData(0, 0, full.c.width, full.c.height).data, full.c.width, full.c.height);
    const { c } = canvasFrom(im, box);
    return { tex: toTex(c), aspect: box.w / box.h };
  })).then((l) => l.filter(Boolean));
}
