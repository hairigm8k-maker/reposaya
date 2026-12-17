// Buang latar kosong (putih / hitam / hijau) dari gambar, dan potong banner.
// Fungsi tulen: terima data RGBA (Uint8ClampedArray), w, h. Guna dalam browser dan ujian.

const clamp = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);

function cornerKey(d, w, h) {
  let r = 0, g = 0, b = 0, n = 0;
  const s = Math.max(2, Math.round(Math.min(w, h) * 0.008));
  for (const [cx, cy] of [[0, 0], [w - s, 0], [0, h - s], [w - s, h - s]]) {
    for (let y = cy; y < cy + s; y++) for (let x = cx; x < cx + s; x++) {
      const i = (y * w + x) * 4; r += d[i]; g += d[i + 1]; b += d[i + 2]; n++;
    }
  }
  return [r / n, g / n, b / n];
}

function distMap(d, w, h, k) {
  const N = w * h, out = new Uint8Array(N);
  for (let p = 0, i = 0; p < N; p++, i += 4) {
    out[p] = Math.min(255, Math.max(Math.abs(d[i] - k[0]), Math.abs(d[i + 1] - k[1]), Math.abs(d[i + 2] - k[2])));
  }
  return out;
}

// Latar = kawasan warna kosong yang bersambung dengan tepi gambar (flood fill),
// ditambah lubang kecil yang hampir sama warna (celah pagar, celah pokok).
export function keyBackground(d, w, h, opt = {}) {
  const t0 = opt.t0 ?? 10, t1 = opt.t1 ?? 34, hole = opt.hole ?? 7;
  const k = cornerKey(d, w, h);
  const N = w * h, dist = distMap(d, w, h, k);
  const bg = new Uint8Array(N), st = new Int32Array(N);
  let sp = 0;
  const push = (p) => { if (!bg[p] && dist[p] < t1) { bg[p] = 1; st[sp++] = p; } };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  while (sp) {
    const p = st[--sp], x = p % w;
    if (x > 0) push(p - 1);
    if (x < w - 1) push(p + 1);
    if (p >= w) push(p - w);
    if (p < N - w) push(p + w);
  }
  const rows = new Uint32Array(h);
  for (let p = 0, i = 0; p < N; p++, i += 4) {
    const dd = dist[p];
    let a = 255;
    if (bg[p]) a = dd <= t0 ? 0 : Math.round(((dd - t0) / (t1 - t0)) * 255);
    else if (dd < hole) a = 0;
    if (a < 255 && a > 0) {
      // buang warna latar yang bercampur di tepi objek (elak garis putih)
      const f = 255 / a, m = 1 - a / 255;
      d[i] = clamp((d[i] - k[0] * m) * f);
      d[i + 1] = clamp((d[i + 1] - k[1] * m) * f);
      d[i + 2] = clamp((d[i + 2] - k[2] * m) * f);
    }
    d[i + 3] = a;
    if (a > 128) rows[(p / w) | 0]++;
  }
  // baris paling bawah yang ada objek (untuk letak gambar atas tanah)
  let bottom = h - 1;
  while (bottom > 0 && rows[bottom] < w * 0.15) bottom--;
  let top = 0;
  while (top < h - 1 && rows[top] < w * 0.002) top++;
  return { key: k, bottom: (bottom + 1) / h, top: top / h };
}

// Cari kotak isi sebenar (buang jalur kosong di atas/bawah/tepi). Untuk banner.
export function contentBox(d, w, h, thr = 40) {
  const k = cornerKey(d, w, h), dist = distMap(d, w, h, k);
  const rowHit = (y) => { let c = 0; for (let x = 0; x < w; x++) if (dist[y * w + x] > thr) c++; return c > w * 0.04; };
  const colHit = (x, y0, y1) => { let c = 0; for (let y = y0; y < y1; y++) if (dist[y * w + x] > thr) c++; return c > (y1 - y0) * 0.04; };
  let y0 = 0, y1 = h;
  while (y0 < h - 1 && !rowHit(y0)) y0++;
  while (y1 > y0 + 1 && !rowHit(y1 - 1)) y1--;
  let x0 = 0, x1 = w;
  while (x0 < w - 1 && !colHit(x0, y0, y1)) x0++;
  while (x1 > x0 + 1 && !colHit(x1 - 1, y0, y1)) x1--;
  if (y1 - y0 < h * 0.05 || x1 - x0 < w * 0.05) return { x: 0, y: 0, w, h };
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
