// Offline asset baker (runs in a browser page driven by tools/bake.cjs).
// Loads a downloaded dog model, flattens every mesh into one textured mesh in a standing rest pose,
// packs all its textures into one atlas, normalises it (feet on y=0, facing +z, height 1),
// then applies per-character sculpt and paint edits (leg length, ears, tail, fluff, coat recolour).
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const b64 = a => { const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const hex = h => { const c = new THREE.Color(h); return [c.r * 255, c.g * 255, c.b * 255]; };

async function load(cfg) {
  const g = await new GLTFLoader().loadAsync(cfg.url);
  const root = g.scene;
  if (cfg.anim != null && g.animations.length) {
    const clip = typeof cfg.anim === 'number' ? g.animations[cfg.anim] : g.animations.find(a => a.name === cfg.anim);
    const mixer = new THREE.AnimationMixer(root); mixer.clipAction(clip).play(); mixer.setTime(cfg.animT || 0);
  }
  root.updateMatrixWorld(true);
  const prims = [], ex = cfg.exclude ? new RegExp(cfg.exclude, 'i') : null;
  root.traverse(o => {
    if (!o.isMesh || !o.visible) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const geo = o.geometry, n = geo.attributes.position.count, v = new THREE.Vector3();
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { if (cfg.bind) v.fromBufferAttribute(geo.attributes.position, i); else o.getVertexPosition(i, v); v.applyMatrix4(o.matrixWorld); pos[i * 3] = v.x; pos[i * 3 + 1] = v.y; pos[i * 3 + 2] = v.z; }
    const uvA = geo.attributes.uv, uv = new Float32Array(n * 2);
    if (uvA) for (let i = 0; i < n; i++) { uv[i * 2] = uvA.getX(i); uv[i * 2 + 1] = uvA.getY(i); }
    const idx = geo.index ? Array.from(geo.index.array) : Array.from({ length: n }, (_, i) => i);
    const groups = geo.groups.length ? geo.groups : [{ start: 0, count: idx.length, materialIndex: 0 }];
    for (const gr of groups) {
      const mat = mats[gr.materialIndex] || mats[0];
      const tag = `${o.name}|${mat.name}`;
      if (ex && ex.test(tag)) continue;
      prims.push({ tag, pos, uv, hasUV: !!uvA, idx: idx.slice(gr.start, gr.start + gr.count), mat });
    }
  });
  return prims;
}

function triArea(P, a, b, c) {
  const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2];
  const vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
  return 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
}

// pack every material into one atlas and merge all primitives into one indexed mesh
function merge(prims, S) {
  const mats = [...new Set(prims.map(p => p.mat))];
  const area = new Map(mats.map(m => [m, 0]));
  for (const p of prims) for (let t = 0; t < p.idx.length; t += 3) area.set(p.mat, area.get(p.mat) + triArea(p.pos, p.idx[t], p.idx[t + 1], p.idx[t + 2]));
  const tot = [...area.values()].reduce((a, b) => a + b, 0) || 1;
  const tiles = mats.map(m => ({ m, tex: m.map && m.map.image && prims.some(p => p.mat === m && p.hasUV), share: area.get(m) / tot }));
  let scale = 1, placed;
  for (let tries = 0; tries < 40; tries++, scale *= 0.92) {
    const pad = 6; let x = pad, y = pad, rowH = 0; placed = true;
    const order = [...tiles].sort((a, b) => b.share - a.share);
    for (const t of order) {
      const sz = t.tex ? Math.max(32, Math.floor(S * Math.sqrt(t.share) * scale)) : 16;
      if (x + sz + pad > S) { x = pad; y += rowH + pad * 2; rowH = 0; }
      if (y + sz + pad > S) { placed = false; break; }
      t.x = x; t.y = y; t.w = sz; t.h = sz; x += sz + pad * 2; rowH = Math.max(rowH, sz);
    }
    if (placed) break;
  }
  const cv = document.createElement('canvas'); cv.width = cv.height = S;
  const g = cv.getContext('2d'); g.fillStyle = '#808080'; g.fillRect(0, 0, S, S);
  for (const t of tiles) {
    const col = t.m.color ? '#' + t.m.color.getHexString(THREE.SRGBColorSpace) : '#ffffff';
    if (t.tex) {
      const im = t.m.map.image;
      for (const p of [5, 2]) g.drawImage(im, t.x - p, t.y - p, t.w + 2 * p, t.h + 2 * p); // bleed
      g.drawImage(im, t.x, t.y, t.w, t.h);
      if (col !== '#ffffff') { g.save(); g.globalCompositeOperation = 'multiply'; g.fillStyle = col; g.fillRect(t.x - 5, t.y - 5, t.w + 10, t.h + 10); g.restore(); }
    } else { g.fillStyle = col; g.fillRect(t.x - 4, t.y - 4, t.w + 8, t.h + 8); }
  }
  const tile = new Map(tiles.map(t => [t.m, t]));
  const P = [], U = [], I = [], part = [];
  for (const p of prims) {
    const t = tile.get(p.mat), used = new Map();
    for (const vi of p.idx) {
      if (!used.has(vi)) {
        used.set(vi, P.length / 3);
        P.push(p.pos[vi * 3], p.pos[vi * 3 + 1], p.pos[vi * 3 + 2]);
        let u = 0.5, v = 0.5;
        if (t.tex) { u = p.uv[vi * 2]; v = p.uv[vi * 2 + 1]; if (t.m.map.repeat) { u = u * t.m.map.repeat.x + t.m.map.offset.x; v = v * t.m.map.repeat.y + t.m.map.offset.y; } u -= Math.floor(u); v -= Math.floor(v); }
        U.push((t.x + u * t.w) / S, (t.y + v * t.h) / S); part.push(prims.indexOf(p));
      }
      I.push(used.get(vi));
    }
  }
  return { pos: new Float32Array(P), uv: new Float32Array(U), idx: new Uint32Array(I), part: new Uint16Array(part), cv, tiles };
}

// ---------- geometry helpers (normalised space: feet y=0, nose towards +z, height 1) ----------
function normalise(M, rotY) {
  const P = M.pos, n = P.length / 3, c = Math.cos(rotY), s = Math.sin(rotY);
  for (let i = 0; i < n; i++) { const x = P[i * 3], z = P[i * 3 + 2]; P[i * 3] = x * c + z * s; P[i * 3 + 2] = -x * s + z * c; }
  const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], P[i * 3 + k]); mx[k] = Math.max(mx[k], P[i * 3 + k]); }
  const H = mx[1] - mn[1], cx = (mn[0] + mx[0]) / 2, cz = (mn[2] + mx[2]) / 2;
  for (let i = 0; i < n; i++) { P[i * 3] = (P[i * 3] - cx) / H; P[i * 3 + 1] = (P[i * 3 + 1] - mn[1]) / H; P[i * 3 + 2] = (P[i * 3 + 2] - cz) / H; }
}
function bounds(P) { const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]; for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], P[i + k]); mx[k] = Math.max(mx[k], P[i + k]); } return { mn, mx }; }
// position-welded vertex normals (UV seams share normals)
function normals(M) {
  const P = M.pos, n = P.length / 3, key = new Map(), rep = new Int32Array(n);
  for (let i = 0; i < n; i++) { const k = `${Math.round(P[i * 3] * 2e4)},${Math.round(P[i * 3 + 1] * 2e4)},${Math.round(P[i * 3 + 2] * 2e4)}`; if (!key.has(k)) key.set(k, i); rep[i] = key.get(k); }
  const N = new Float32Array(n * 3), I = M.idx;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2];
    const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2], vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const v of [a, b, c]) { const r = rep[v]; N[r * 3] += nx; N[r * 3 + 1] += ny; N[r * 3 + 2] += nz; }
  }
  for (let i = 0; i < n; i++) { const r = rep[i]; const l = Math.hypot(N[r * 3], N[r * 3 + 1], N[r * 3 + 2]) || 1; N[i * 3] = N[r * 3] / l; N[i * 3 + 1] = N[r * 3 + 1] / l; N[i * 3 + 2] = N[r * 3 + 2] / l; }
  return { N, rep };
}
// smooth monotone remap of height: slope k below t, 1 above, blended over +-d
function remapY(y, t, k, d) {
  const a = t - d, b = t + d;
  if (y <= a) return y * k;
  const fa = a * k;
  if (y >= b) return fa + (k + 1) / 2 * (b - a) + (y - b);
  const u = (y - a) / (b - a); return fa + (b - a) * (k * u + (1 - k) * u * u / 2);
}
// one pass of midpoint subdivision with Taubin smoothing (for very low poly models)
function subdivide(M) {
  const P = Array.from(M.pos), U = Array.from(M.uv), I = M.idx, out = [], mid = new Map();
  const m = (a, b) => { const k = a < b ? a + ',' + b : b + ',' + a; if (mid.has(k)) return mid.get(k); const i = P.length / 3; for (let c = 0; c < 3; c++) P.push((P[a * 3 + c] + P[b * 3 + c]) / 2); U.push((U[a * 2] + U[b * 2]) / 2, (U[a * 2 + 1] + U[b * 2 + 1]) / 2); mid.set(k, i); return i; };
  for (let t = 0; t < I.length; t += 3) { const a = I[t], b = I[t + 1], c = I[t + 2], ab = m(a, b), bc = m(b, c), ca = m(c, a); out.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca); }
  const part = new Uint16Array(P.length / 3); part.set(M.part); M.pos = new Float32Array(P); M.uv = new Float32Array(U); M.idx = new Uint32Array(out); M.part = part;
}
function smooth(M, iters = 3, lam = 0.5, mu = -0.53) {
  const P = M.pos, n = P.length / 3, { rep } = normals(M), nb = new Map();
  const I = M.idx;
  for (let t = 0; t < I.length; t += 3) for (let e = 0; e < 3; e++) { const a = rep[I[t + e]], b = rep[I[t + (e + 1) % 3]]; if (!nb.has(a)) nb.set(a, new Set()); if (!nb.has(b)) nb.set(b, new Set()); nb.get(a).add(b); nb.get(b).add(a); }
  const reps = [...nb.keys()];
  for (let it = 0; it < iters * 2; it++) {
    const f = it % 2 ? mu : lam, D = new Map();
    for (const r of reps) { const s = nb.get(r); let x = 0, y = 0, z = 0; for (const q of s) { x += P[q * 3]; y += P[q * 3 + 1]; z += P[q * 3 + 2]; } const c = s.size; D.set(r, [(x / c - P[r * 3]) * f, (y / c - P[r * 3 + 1]) * f, (z / c - P[r * 3 + 2]) * f]); }
    for (const [r, d] of D) { P[r * 3] += d[0]; P[r * 3 + 1] += d[1]; P[r * 3 + 2] += d[2]; }
    for (let i = 0; i < n; i++) if (rep[i] !== i) { P[i * 3] = P[rep[i] * 3]; P[i * 3 + 1] = P[rep[i] * 3 + 1]; P[i * 3 + 2] = P[rep[i] * 3 + 2]; }
  }
}

// ---------- texel -> 3D position map (to paint the coat with 3D masks) ----------
function texelMap(M, S) {
  const pos = new Float32Array(S * S * 3), nor = new Float32Array(S * S * 3), cov = new Uint8Array(S * S), prt = new Uint16Array(S * S), P = M.pos, U = M.uv, I = M.idx, { N } = normals(M);
  for (let t = 0; t < I.length; t += 3) {
    const v = [I[t], I[t + 1], I[t + 2]], x = v.map(i => U[i * 2] * S - 0.5), y = v.map(i => U[i * 2 + 1] * S - 0.5);
    const x0 = Math.max(0, Math.floor(Math.min(...x)) - 1), x1 = Math.min(S - 1, Math.ceil(Math.max(...x)) + 1), y0 = Math.max(0, Math.floor(Math.min(...y)) - 1), y1 = Math.min(S - 1, Math.ceil(Math.max(...y)) + 1);
    const den = (y[1] - y[2]) * (x[0] - x[2]) + (x[2] - x[1]) * (y[0] - y[2]); if (Math.abs(den) < 1e-12) continue;
    for (let py = y0; py <= y1; py++) for (let px = x0; px <= x1; px++) {
      let a = ((y[1] - y[2]) * (px - x[2]) + (x[2] - x[1]) * (py - y[2])) / den, b = ((y[2] - y[0]) * (px - x[2]) + (x[0] - x[2]) * (py - y[2])) / den, c = 1 - a - b;
      const e = -0.04; if (a < e || b < e || c < e) continue;
      const k = py * S + px; if (cov[k] === 2) continue;
      a = clamp(a, 0, 1); b = clamp(b, 0, 1); c = clamp(c, 0, 1); const s = a + b + c; a /= s; b /= s; c /= s;
      for (let q = 0; q < 3; q++) { pos[k * 3 + q] = a * P[v[0] * 3 + q] + b * P[v[1] * 3 + q] + c * P[v[2] * 3 + q]; nor[k * 3 + q] = a * N[v[0] * 3 + q] + b * N[v[1] * 3 + q] + c * N[v[2] * 3 + q]; }
      cov[k] = a >= 0 && b >= 0 && c >= 0 && Math.min(a, b, c) > 0.001 ? 2 : 1; prt[k] = M.part[v[0]] | (M.main && !M.main[v[0]] ? 0x8000 : 0) | (M.docked && (M.docked[v[0]] || M.docked[v[1]] || M.docked[v[2]]) ? 0x4000 : 0);
    }
  }
  return { pos, nor, cov, prt };
}
function detailMap(d, S, R = 5) { // luminance / local mean: the fur-strand detail without the coat colours
  const L = new Float32Array(S * S); for (let k = 0; k < S * S; k++) L[k] = (0.3 * d[k * 4] + 0.59 * d[k * 4 + 1] + 0.11 * d[k * 4 + 2]) / 255;
  const blur = (A) => { const B = new Float32Array(S * S), C = new Float32Array(S * S);
    for (let y = 0; y < S; y++) { let acc = 0; for (let x = -R; x <= R; x++) acc += A[y * S + clamp(x, 0, S - 1)]; for (let x = 0; x < S; x++) { B[y * S + x] = acc / (2 * R + 1); acc += A[y * S + clamp(x + R + 1, 0, S - 1)] - A[y * S + clamp(x - R, 0, S - 1)]; } }
    for (let x = 0; x < S; x++) { let acc = 0; for (let y = -R; y <= R; y++) acc += B[clamp(y, 0, S - 1) * S + x]; for (let y = 0; y < S; y++) { C[y * S + x] = acc / (2 * R + 1); acc += B[clamp(y + R + 1, 0, S - 1) * S + x] - B[clamp(y - R, 0, S - 1) * S + x]; } }
    return C; };
  const M1 = blur(blur(L)), D = new Float32Array(S * S); for (let k = 0; k < S * S; k++) D[k] = (L[k] + 0.03) / (M1[k] + 0.03);
  return D;
}
function paint(M, cv, fn, tags = []) {
  const S = cv.width, g = cv.getContext('2d'), img = g.getImageData(0, 0, S, S), d = img.data, T = texelMap(M, S), o = [0, 0, 0];
  const DT = detailMap(d, S); M.detail = DT;
  for (let k = 0; k < S * S; k++) {
    if (!T.cov[k]) continue;
    const r = d[k * 4], gg = d[k * 4 + 1], b = d[k * 4 + 2];
    fn(r, gg, b, T.pos[k * 3], T.pos[k * 3 + 1], T.pos[k * 3 + 2], T.nor[k * 3], T.nor[k * 3 + 1], T.nor[k * 3 + 2], o, tags[T.prt[k] & 0x3fff] || '', !(T.prt[k] & 0x8000), (T.prt[k] & 0x4000) ? 1 : DT[k]);
    d[k * 4] = clamp(o[0], 0, 255); d[k * 4 + 1] = clamp(o[1], 0, 255); d[k * 4 + 2] = clamp(o[2], 0, 255);
  }
  // grow painted texels into the uncovered gutter so mipmaps don't bleed the old colours along UV seams
  const done = new Uint8Array(S * S); for (let k = 0; k < S * S; k++) done[k] = T.cov[k] ? 1 : 0;
  for (let it = 0; it < 6; it++) {
    const add = [];
    for (let y = 1; y < S - 1; y++) for (let x = 1; x < S - 1; x++) { const k = y * S + x; if (done[k]) continue; let r = 0, gg = 0, b = 0, c = 0; for (const q of [k - 1, k + 1, k - S, k + S]) if (done[q]) { r += d[q * 4]; gg += d[q * 4 + 1]; b += d[q * 4 + 2]; c++; } if (c) add.push(k, r / c, gg / c, b / c); }
    for (let i = 0; i < add.length; i += 4) { const k = add[i]; d[k * 4] = add[i + 1]; d[k * 4 + 1] = add[i + 2]; d[k * 4 + 2] = add[i + 3]; done[k] = 1; }
  }
  g.putImageData(img, 0, 0);
}
// value noise for spots
function hash3(x, y, z) { let h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return h - Math.floor(h); }
function spots(x, y, z, f, seed) { // distance to nearest jittered cell point (Worley), 0..~1
  x *= f; y *= f; z *= f; const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z); let best = 9, bi = 0;
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
    const cx = ix + a, cy = iy + b, cz = iz + c, h = hash3(cx + seed, cy, cz), px = cx + h, py = cy + hash3(cx, cy + seed * 1.3, cz), pz = cz + hash3(cx, cy, cz + seed * 0.7);
    const d = Math.hypot(x - px, y - py, z - pz); if (d < best) { best = d; bi = h; }
  }
  return [best, bi];
}


// ---------- sculpt operations (normalised space) ----------
const OPS = {
  // turn the head so the nose points straight down +z
  straighten(M, { z0 = 0.1, z1 = 0.32, y0 = 0.5 }) {
    const P = M.pos, n = P.length / 3, zs = [];
    for (let i = 0; i < n; i++) if (P[i * 3 + 1] > y0) zs.push(P[i * 3 + 2]);
    zs.sort((a, b) => a - b); const zt = zs[Math.floor(zs.length * 0.985)];
    let tx = 0, tz = 0, tc = 0; for (let i = 0; i < n; i++) if (P[i * 3 + 1] > y0 && P[i * 3 + 2] > zt - 0.07 && P[i * 3 + 2] < zt) { tx += P[i * 3]; tz += P[i * 3 + 2]; tc++; }
    tx /= tc; tz /= tc;
    let nx = 0, nc = 0; for (let i = 0; i < n; i++) if (Math.abs(P[i * 3 + 2] - z0) < 0.03 && P[i * 3 + 1] > y0) { nx += P[i * 3]; nc++; }
    nx /= nc || 1;
    const ang = Math.atan2(tx - nx, tz - z0);
    for (let i = 0; i < n; i++) { const w = sstep(z0, z1, P[i * 3 + 2]) * sstep(y0 - 0.15, y0, P[i * 3 + 1]); if (!w) continue; const a = -ang * w, c = Math.cos(a), s = Math.sin(a), x = P[i * 3] - nx, z = P[i * 3 + 2] - z0; P[i * 3] = nx + x * c + z * s; P[i * 3 + 2] = z0 - x * s + z * c; }
    for (let i = 0; i < n; i++) { const w = sstep(z0, z1, P[i * 3 + 2]) * sstep(y0 - 0.15, y0, P[i * 3 + 1]); P[i * 3] -= nx * w; }
    return +(ang * 180 / Math.PI).toFixed(1);
  },
  // piecewise slope along an axis: slope k between a and b (smooth edges of width d), 1 elsewhere; anchored at `at`
  warp(M, { axis = 1, a, b, k, d = 0.04, at = 0 }) {
    const P = M.pos, n = P.length / 3, slope = y => 1 - (1 - k) * sstep(a - d, a + d, y) * (1 - sstep(b - d, b + d, y));
    const F = (y) => { const N = 48, h = (y - at) / N; let s = 0; for (let j = 0; j < N; j++) s += slope(at + (j + 0.5) * h); return at + s * h; };
    for (let i = 0; i < n; i++) P[i * 3 + axis] = F(P[i * 3 + axis]);
  },
  // scale the region above yb (ears) about a per-side base point
  ears(M, { yb, f, fx = f, fz = f * 0.85, zMin = 0, band = 0.035 }) {
    const P = M.pos, n = P.length / 3;
    const base = [-1, 1].map(sd => { let x = 0, z = 0, c = 0; for (let i = 0; i < n; i++) if (P[i * 3] * sd > 0 && P[i * 3 + 1] > yb + 0.02 && P[i * 3 + 1] < yb + 0.06 && P[i * 3 + 2] > zMin) { x += P[i * 3]; z += P[i * 3 + 2]; c++; } return [x / c, yb, z / c]; });
    for (let i = 0; i < n; i++) {
      const y = P[i * 3 + 1], x = P[i * 3]; if (y < yb || P[i * 3 + 2] < zMin) continue;
      const B = base[x < 0 ? 0 : 1], sd = x < 0 ? -1 : 1, inner = (x - B[0]) * sd < 0 ? Math.abs(x - B[0]) : 0;
      const w = sstep(yb, yb + band, y) * (1 - sstep(0.035, 0.06, inner));
      P[i * 3] = B[0] + (x - B[0]) * (1 + (fx - 1) * w); P[i * 3 + 1] = B[1] + (y - B[1]) * (1 + (f - 1) * w); P[i * 3 + 2] = B[2] + (P[i * 3 + 2] - B[2]) * (1 + (fz - 1) * w);
    }
    return base.map(b => b.map(v => +v.toFixed(3)));
  },
  // connected components (position-welded); drop thin ones such as whiskers: keep if area >= minArea or extent small
  dropThin(M, { minArea = 0.0004, maxExt = 0.03, dry = false }) {
    const P = M.pos, I = M.idx, n = P.length / 3, { rep } = normals(M), par = new Int32Array(n).map((_, i) => i);
    const find = a => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
    for (let t = 0; t < I.length; t += 3) { const a = find(rep[I[t]]), b = find(rep[I[t + 1]]), c = find(rep[I[t + 2]]); par[b] = a; par[find(c)] = a; }
    const comp = new Map();
    for (let t = 0; t < I.length; t += 3) { const r = find(rep[I[t]]); if (!comp.has(r)) comp.set(r, { tris: 0, area: 0, mn: [9, 9, 9], mx: [-9, -9, -9] }); const C = comp.get(r); C.tris++; C.area += triArea(P, I[t], I[t + 1], I[t + 2]); for (const v of [I[t], I[t + 1], I[t + 2]]) for (let q = 0; q < 3; q++) { C.mn[q] = Math.min(C.mn[q], P[v * 3 + q]); C.mx[q] = Math.max(C.mx[q], P[v * 3 + q]); } }
    const out = [], drop = new Set();
    for (const [r, C] of comp) { const ext = Math.max(...C.mx.map((v, q) => v - C.mn[q])); const d = C.area < minArea && ext > maxExt; if (d) drop.add(r); out.push([C.tris, +C.area.toFixed(5), +ext.toFixed(3), C.mn.map(v => +v.toFixed(2)), d ? 'DROP' : '']); }
    if (!dry) { const J = []; for (let t = 0; t < I.length; t += 3) if (!drop.has(find(rep[I[t]]))) J.push(I[t], I[t + 1], I[t + 2]); M.idx = new Uint32Array(J); }
    return out.sort((a, b) => b[0] - a[0]).slice(0, 60);
  },
  // remove a tail: flood-fill the mesh from the tail tip without entering a sphere around the root, then shrink it into the root
  dock(M, { root, r = 0.07, seed, f = 0.12, allow, all = false, nub = 0 }) {
    const P = M.pos, I = M.idx, n = P.length / 3, { rep } = normals(M), adj = new Map();
    for (let t = 0; t < I.length; t += 3) for (let e = 0; e < 3; e++) { const a = rep[I[t + e]], b = rep[I[t + (e + 1) % 3]]; if (!adj.has(a)) adj.set(a, []); if (!adj.has(b)) adj.set(b, []); adj.get(a).push(b); adj.get(b).push(a); }
    const al = allow ? new Function('x', 'y', 'z', 'return ' + allow) : () => true;
    const inRoot = v => Math.hypot(P[v * 3] - root[0], P[v * 3 + 1] - root[1], P[v * 3 + 2] - root[2]) < r || !al(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]);
    let s0 = -1, best = 1e9; for (let i = 0; i < n; i++) { const d = Math.hypot(P[i * 3] - seed[0], P[i * 3 + 1] - seed[1], P[i * 3 + 2] - seed[2]); if (d < best) { best = d; s0 = rep[i]; } }
    const seen = new Set([s0]), st = [s0];
    while (st.length) { const v = st.pop(); for (const q of adj.get(v) || []) if (!seen.has(q) && !inRoot(q)) { seen.add(q); st.push(q); } }
    if (all && allow) for (let i = 0; i < n; i++) if (al(P[i * 3], P[i * 3 + 1], P[i * 3 + 2])) seen.add(rep[i]);
    if (M.dryDock) { M.dbg = new Float32Array(n); for (let i = 0; i < n; i++) M.dbg[i] = seen.has(rep[i]) ? 1 : inRoot(i) ? 0.5 : 0; return seen.size; }
    if (nub) { // put the collapse point just outside the ring where the tail joined, so it becomes a small rounded nub instead of a dimple
      const { N } = normals(M), ring = new Set(); for (const v of seen) for (const q of adj.get(v) || []) if (!seen.has(q)) ring.add(q);
      let c = [0, 0, 0], nn = [0, 0, 0]; for (const q of ring) for (let k = 0; k < 3; k++) { c[k] += P[q * 3 + k] / ring.size; nn[k] += N[q * 3 + k]; }
      const l = Math.hypot(...nn) || 1; root = c.map((v, k) => v + nn[k] / l * nub); M.nubAt = root;
    }
    M.docked = M.docked || new Uint8Array(n); for (let i = 0; i < n; i++) if (seen.has(rep[i])) M.docked[i] = 1;
    for (let i = 0; i < n; i++) if (seen.has(rep[i])) for (let q = 0; q < 3; q++) P[i * 3 + q] = root[q] + (P[i * 3 + q] - root[q]) * f;
    return [seen.size, root.map(v => +v.toFixed(3))];
  },
  // enlarge each ear: flood from the ear tip through vertices above yb, scale them about their base
  ears2(M, { yb, f, fx = f, fz = 1, band = 0.04, zMin = 0, allow, dry }) {
    const al = allow ? new Function('x', 'y', 'z', 'return ' + allow) : () => true;
    const P = M.pos, I = M.idx, n = P.length / 3, { rep } = normals(M), adj = new Map();
    for (let t = 0; t < I.length; t += 3) for (let e = 0; e < 3; e++) { const a = rep[I[t + e]], b = rep[I[t + (e + 1) % 3]]; if (!adj.has(a)) adj.set(a, []); if (!adj.has(b)) adj.set(b, []); adj.get(a).push(b); adj.get(b).push(a); }
    const out = [];
    for (const sd of [-1, 1]) {
      let s0 = -1, top = -1e9; for (let i = 0; i < n; i++) if (P[i * 3] * sd > 0.02 && P[i * 3 + 2] > zMin && P[i * 3 + 1] > top && M.main[i]) { top = P[i * 3 + 1]; s0 = rep[i]; }
      const seen = new Set([s0]), st = [s0];
      while (st.length) { const v = st.pop(); for (const q of adj.get(v) || []) if (!seen.has(q) && P[q * 3 + 1] > yb && al(P[q * 3], P[q * 3 + 1], P[q * 3 + 2])) { seen.add(q); st.push(q); } }
      if (dry) { M.dbg = M.dbg || new Float32Array(n); for (let i = 0; i < n; i++) if (seen.has(rep[i])) M.dbg[i] = 1; continue; }
      let bx = 0, by = 0, bz = 0, bc = 0; for (const v of seen) if (P[v * 3 + 1] < yb + 0.02) { bx += P[v * 3]; by += P[v * 3 + 1]; bz += P[v * 3 + 2]; bc++; }
      const B = [bx / bc, yb, bz / bc];
      for (let i = 0; i < n; i++) if (seen.has(rep[i])) { const w = sstep(yb, yb + band, P[i * 3 + 1]); P[i * 3] = B[0] + (P[i * 3] - B[0]) * (1 + (fx - 1) * w); P[i * 3 + 1] = B[1] + (P[i * 3 + 1] - B[1]) * (1 + (f - 1) * w); P[i * 3 + 2] = B[2] + (P[i * 3 + 2] - B[2]) * (1 + (fz - 1) * w); }
      out.push([seen.size, B.map(v => +v.toFixed(3))]);
    }
    return out;
  },
  // local Taubin smoothing inside a sphere (rounds off the docked-tail pinch)
  smoothAt(M, { c, r, it = 6 }) {
    if (c === 'nub') c = M.nubAt;
    const P = M.pos, n = P.length / 3, { rep } = normals(M), I = M.idx, nb = new Map();
    const inR = v => Math.hypot(P[v * 3] - c[0], P[v * 3 + 1] - c[1], P[v * 3 + 2] - c[2]) < r;
    for (let t = 0; t < I.length; t += 3) for (let e = 0; e < 3; e++) { const a = rep[I[t + e]], b = rep[I[t + (e + 1) % 3]]; if (!nb.has(a)) nb.set(a, new Set()); if (!nb.has(b)) nb.set(b, new Set()); nb.get(a).add(b); nb.get(b).add(a); }
    const reps = [...nb.keys()].filter(inR);
    for (let k = 0; k < it * 2; k++) {
      const f = k % 2 ? -0.53 : 0.5, D = [];
      for (const v of reps) { const s = nb.get(v); let x = 0, y = 0, z = 0; for (const q of s) { x += P[q * 3]; y += P[q * 3 + 1]; z += P[q * 3 + 2]; } const m = s.size, w = 1 - Math.hypot(P[v * 3] - c[0], P[v * 3 + 1] - c[1], P[v * 3 + 2] - c[2]) / r; D.push([v, (x / m - P[v * 3]) * f * w, (y / m - P[v * 3 + 1]) * f * w, (z / m - P[v * 3 + 2]) * f * w]); }
      for (const [v, dx, dy, dz] of D) { P[v * 3] += dx; P[v * 3 + 1] += dy; P[v * 3 + 2] += dz; }
    }
    for (let i = 0; i < n; i++) if (rep[i] !== i) { P[i * 3] = P[rep[i] * 3]; P[i * 3 + 1] = P[rep[i] * 3 + 1]; P[i * 3 + 2] = P[rep[i] * 3 + 2]; }
    return reps.length;
  },
  // collapse a region (mask expression over x,y,z) towards point B
  tail(M, { mask, B, f = 0.1 }) {
    const P = M.pos, n = P.length / 3, w = new Function('x', 'y', 'z', 'S', 'return ' + mask);
    for (let i = 0; i < n; i++) { const k = w(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], sstep); if (!(k > 0)) continue; const s = 1 - (1 - f) * Math.min(k, 1); for (let q = 0; q < 3; q++) P[i * 3 + q] = B[q] + (P[i * 3 + q] - B[q]) * s; }
  },
  // push the surface out along its normal (fluffy coats); amt(x,y,z) in height units; parts matching `skip` stay put
  inflate(M, { amt, skip }) {
    const P = M.pos, n = P.length / 3, { N } = normals(M), f0 = new Function('x', 'y', 'z', 'H', 'return ' + amt), f = (x, y, z) => f0(x, y, z, sstep), re = skip ? new RegExp(skip, 'i') : null;
    const D = new Float32Array(n); for (let i = 0; i < n; i++) D[i] = re && re.test(M.tags[M.part[i]]) ? 0 : f(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
    for (let i = 0; i < n; i++) for (let q = 0; q < 3; q++) P[i * 3 + q] += N[i * 3 + q] * D[i];
  },
  scale(M, { s = [1, 1, 1] }) { const P = M.pos; for (let i = 0; i < P.length; i += 3) for (let q = 0; q < 3; q++) P[i + q] *= s[q]; },
  subdivide(M) { subdivide(M); },
  smooth(M, { it = 3 }) { smooth(M, it); },
  mirrorFix() {},
};

function vnoise(x, y, z) { // smooth value noise 0..1
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z), fx = x - ix, fy = y - iy, fz = z - iz, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), w = fz * fz * (3 - 2 * fz);
  const h = (a, b, c) => hash3(ix + a, iy + b, iz + c);
  return lerp(lerp(lerp(h(0, 0, 0), h(1, 0, 0), u), lerp(h(0, 1, 0), h(1, 1, 0), u), v), lerp(lerp(h(0, 0, 1), h(1, 0, 1), u), lerp(h(0, 1, 1), h(1, 1, 1), u), v), w);
}
window.__h = { noise: vnoise, sstep, lerp, clamp, hex, spots, remapY, bounds, normals, subdivide, smooth, paint };

window.bake = async cfg => {
  const prims = await load(cfg);
  const M = merge(prims, cfg.atlas || 2048);
  normalise(M, (cfg.rotY || 0) * Math.PI / 180);
  const info = { prims: prims.map(p => p.tag), tiles: M.tiles.map(t => [t.m.name, !!t.tex, +t.share.toFixed(3)]), verts: M.pos.length / 3, tris: M.idx.length / 3 };
  if (cfg.drop) { // remove primitives (e.g. ground plane) by tag
    const re = new RegExp(cfg.drop, 'i'), keep = prims.map(p => !re.test(p.tag)), I = [];
    for (let t = 0; t < M.idx.length; t += 3) if (keep[M.part[M.idx[t]]]) I.push(M.idx[t], M.idx[t + 1], M.idx[t + 2]);
    M.idx = new Uint32Array(I); normalise(M, 0);
  }
  M.tags = prims.map(p => p.tag); M.dryDock = cfg.dryDock;
  M.main = new Uint8Array(M.pos.length / 3).fill(1);
  for (const [op, a] of cfg.ops || []) info[op] = OPS[op](M, a || {});
  normalise(M, 0);
  { const P = M.pos, I = M.idx, n = P.length / 3, { rep } = normals(M), par = new Int32Array(n).map((_, i) => i);
    const find = a => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
    for (let t = 0; t < I.length; t += 3) { const a = find(rep[I[t]]), b = find(rep[I[t + 1]]), c = find(rep[I[t + 2]]); par[b] = a; par[find(c)] = a; }
    const cnt = new Map(); for (let t = 0; t < I.length; t += 3) { const r = find(rep[I[t]]); cnt.set(r, (cnt.get(r) || 0) + 1); }
    const mx = Math.max(...cnt.values()); M.main = new Uint8Array(n); for (let i = 0; i < n; i++) M.main[i] = (cnt.get(find(rep[i])) || 0) >= mx * (cfg.furMin || 0.08) ? 1 : 0; }
  let NRM = null;
  if (cfg.normal) { const S = M.cv.width, d = M.cv.getContext('2d').getImageData(0, 0, S, S).data, D = detailMap(d, S, 3), nc = document.createElement('canvas'); nc.width = nc.height = S;
    const ng = nc.getContext('2d'), im = ng.createImageData(S, S), o = im.data, h = k => Math.log(Math.max(0.2, Math.min(3, D[k]))), st = cfg.normal;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const k = y * S + x, xl = y * S + Math.max(0, x - 1), xr = y * S + Math.min(S - 1, x + 1), yu = Math.max(0, y - 1) * S + x, yd = Math.min(S - 1, y + 1) * S + x;
      let nx = -(h(xr) - h(xl)) * st, ny = -(h(yd) - h(yu)) * st, nz = 1; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
      o[k * 4] = (nx * 0.5 + 0.5) * 255; o[k * 4 + 1] = (-ny * 0.5 + 0.5) * 255; o[k * 4 + 2] = (nz * 0.5 + 0.5) * 255; o[k * 4 + 3] = 255; }
    ng.putImageData(im, 0, 0); NRM = nc; }
  if (cfg.paint) { const fn = new Function('r', 'g', 'b', 'x', 'y', 'z', 'nx', 'ny', 'nz', 'o', 'tag', 'H', 'main', 'dt', cfg.paint); paint(M, M.cv, (r, g, b, x, y, z, nx, ny, nz, o, tag, main, dt) => { if (!main && !cfg.paintAll) { o[0] = r; o[1] = g; o[2] = b; return; } fn(r, g, b, x, y, z, nx, ny, nz, o, tag, window.__h, main, dt); }, M.tags); }
  if (cfg.edits) await new Function('M', 'H', 'cfg', 'return (async()=>{' + cfg.edits + '})()')(M, window.__h, cfg);
  { const P = M.pos, I = M.idx, J = []; for (let t = 0; t < I.length; t += 3) if (triArea(P, I[t], I[t + 1], I[t + 2]) > 1e-10) J.push(I[t], I[t + 1], I[t + 2]); info.degenerate = (I.length - J.length) / 3; M.idx = new Uint32Array(J); }
  normalise(M, 0);
  { // fur mask: 1 on the main coat surface, 0 on eyes / mouth / small separate parts
    const P = M.pos, I = M.idx, n = P.length / 3, { rep } = normals(M), par = new Int32Array(n).map((_, i) => i);
    const find = a => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
    for (let t = 0; t < I.length; t += 3) { const a = find(rep[I[t]]), b = find(rep[I[t + 1]]), c = find(rep[I[t + 2]]); par[b] = a; par[find(c)] = a; }
    const cnt = new Map(); for (let t = 0; t < I.length; t += 3) { const r = find(rep[I[t]]); cnt.set(r, (cnt.get(r) || 0) + 1); }
    const mx = Math.max(...cnt.values()), skip = cfg.furSkip ? new RegExp(cfg.furSkip, 'i') : null;
    M.fur = new Float32Array(n); for (let i = 0; i < n; i++) M.fur[i] = (cnt.get(find(rep[i])) || 0) >= mx * (cfg.furMin || 0.08) && !(skip && skip.test(M.tags[M.part[i]] || '')) ? 1 : 0;
  }
  info.after = { verts: M.pos.length / 3, tris: M.idx.length / 3, b: bounds(M.pos) };
  const S = cfg.out || 1024, oc = document.createElement('canvas'); oc.width = oc.height = S;
  const og = oc.getContext('2d'); og.imageSmoothingQuality = 'high'; og.drawImage(M.cv, 0, 0, S, S);
  let nrm = null; if (NRM) { const nc2 = document.createElement('canvas'); nc2.width = nc2.height = S; nc2.getContext('2d').drawImage(NRM, 0, 0, S, S); nrm = nc2.toDataURL('image/jpeg', 0.9); }
  return { nrm, pos: b64(M.pos), uv: b64(M.uv), idx: b64(M.idx), fur: b64(M.fur), tex: oc.toDataURL('image/jpeg', 0.92), info, dbg: M.dbg ? b64(M.dbg) : null };
};

// preview: render baked arrays from 3 views (side, front, 3/4) with a 0.05 grid
window.preview = async (r, gridOn = true, focus = null) => {
  const dec = (s, T) => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return new T(u.buffer); };
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(dec(r.pos, Float32Array), 3)); geo.setAttribute('uv', new THREE.BufferAttribute(dec(r.uv, Float32Array), 2));
  geo.setIndex(new THREE.BufferAttribute(dec(r.idx, Uint32Array), 1)); geo.computeVertexNormals();
  const tx = await new THREE.TextureLoader().loadAsync(r.tex); tx.flipY = false; tx.colorSpace = THREE.SRGBColorSpace;
  const W = 1500, H = 500, ren = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); ren.setSize(W, H); document.body.innerHTML = ''; document.body.appendChild(ren.domElement);
  ren.outputColorSpace = THREE.SRGBColorSpace; ren.toneMapping = THREE.ACESFilmicToneMapping;
  const sc = new THREE.Scene(); sc.background = new THREE.Color('#c9d2da');
  sc.add(new THREE.HemisphereLight('#ffffff', '#776655', 1.6)); const dl = new THREE.DirectionalLight('#ffffff', 2.2); dl.position.set(-2, 4, 3); sc.add(dl);
  const mat = new THREE.MeshStandardMaterial({ map: tx, roughness: 0.8 });
  if (r.dbg) { const d = dec(r.dbg, Float32Array), c = new Float32Array(d.length * 3); for (let i = 0; i < d.length; i++) { c[i * 3] = 1; c[i * 3 + 1] = d[i] === 1 ? 0.1 : d[i] ? 0.5 : 1; c[i * 3 + 2] = d[i] === 1 ? 0.1 : d[i] ? 1 : 1; } geo.setAttribute('color', new THREE.BufferAttribute(c, 3)); mat.vertexColors = true; }
  sc.add(new THREE.Mesh(geo, mat));
  const grid = new THREE.Group(); sc.add(grid);
  const line = (a, b, i) => grid.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(...a), new THREE.Vector3(...b)]), new THREE.LineBasicMaterial({ color: i % 10 === 0 ? '#c0392b' : i % 2 ? '#a9b6c2' : '#55697d', transparent: true, opacity: i % 2 ? 0.5 : 0.85 })));
  if (gridOn && !focus) for (let i = -30; i <= 30; i++) { const v = i / 20; line([-1.5, v, -2], [-1.5, v, 2], i); line([-1.5, -1, v], [-1.5, 2, v], i); line([-2, v, 3], [2, v, 3], i); line([v, -1, 3], [v, 2, 3], i); }
  if (gridOn && focus) for (let i = -40; i <= 40; i++) { const k = Math.round(focus[0] * 100) + i, v = k / 100, kz = Math.round(focus[1] * 100) + i, vz = kz / 100, vx = i / 100; line([-1.5, v, -2], [-1.5, v, 2], k * 2); line([-1.5, -1, vz], [-1.5, 2, vz], kz * 2); line([-2, v, 3], [2, v, 3], k * 2); line([vx, -1, 3], [vx, 2, 3], i * 2); }
  const b = bounds(geo.attributes.position.array), cz = (b.mn[2] + b.mx[2]) / 2;
  ren.setScissorTest(true);
  const vps = [[0, 700], [700, 350], [1050, 450]];
  vps.forEach(([x0, w], i) => {
    const asp = w / H; let cam;
    if (focus && i < 2) { const [fy, fz, fv] = focus, hw = fv * asp; cam = new THREE.OrthographicCamera(-hw, hw, fv, -fv, 0.1, 30); if (i === 0) { cam.position.set(-6, fy, fz); cam.lookAt(0, fy, fz); } else { cam.position.set(0, fy, 6); cam.lookAt(0, fy, 0); } }
    else if (i === 0) { let hw = (b.mx[2] - b.mn[2]) / 2 * 1.06, vh = Math.max(hw / asp, 0.62); hw = vh * asp; cam = new THREE.OrthographicCamera(-hw, hw, vh, -vh, 0.1, 30); cam.position.set(-6, 0.55, cz); cam.lookAt(0, 0.55, cz); grid.visible = gridOn; }
    else if (i === 1) { const vh = 0.62, hw = vh * asp; cam = new THREE.OrthographicCamera(-hw, hw, vh, -vh, 0.1, 30); cam.position.set(0, 0.55, 6); cam.lookAt(0, 0.55, 0); }
    else { cam = new THREE.PerspectiveCamera(26, asp, 0.1, 50); cam.position.set(-3.4, 2.0, 3.6); cam.lookAt(0, 0.45, 0); grid.visible = false; }
    ren.setViewport(x0, 0, w, H); ren.setScissor(x0, 0, w, H); ren.render(sc, cam); grid.visible = gridOn;
  });
  return true;
};
