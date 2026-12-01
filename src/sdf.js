// Signed-distance sculpting + surface-nets meshing.
// Shapes blend with smooth unions into one seamless surface; "paint" shapes colour the surface (and fur length) without changing it.
import * as THREE from 'three';
import { noise3 } from './util.js';

const C = h => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
function rotInv(r) {
  if (!r) return null;
  const e = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(r[0] || 0, r[1] || 0, r[2] || 0)).elements;
  return [e[0], e[1], e[2], e[4], e[5], e[6], e[8], e[9], e[10]];
}
function wrap(o, f, c, r) {
  const nz = o.nz;
  const ff = nz ? (x, y, z) => f(x, y, z) + nz[0] * noise3(x * nz[1] + 7.3, y * nz[1], z * nz[1]) : f;
  return { op: 'add', k: 0.06, soft: 0.02, a: 1, ...o, col: o.col ? C(o.col) : null, f: ff, c, r: r + (nz ? nz[0] : 0) };
}
const rot = (M, px, py, pz) => [M[0] * px + M[1] * py + M[2] * pz, M[3] * px + M[4] * py + M[5] * pz, M[6] * px + M[7] * py + M[8] * pz];

export const sph = (c, r, o = {}) => wrap(o, (x, y, z) => Math.hypot(x - c[0], y - c[1], z - c[2]) - r, c, r);
export const ell = (c, rad, o = {}) => {
  const M = rotInv(o.rot), [a, b, d] = rad;
  const ia2 = 1 / (a * a), ib2 = 1 / (b * b), id2 = 1 / (d * d), mn = Math.min(a, b, d);
  return wrap(o, (x, y, z) => {
    let px = x - c[0], py = y - c[1], pz = z - c[2];
    if (M) [px, py, pz] = rot(M, px, py, pz);
    const k0 = Math.sqrt(px * px * ia2 + py * py * ib2 + pz * pz * id2);
    const k1 = Math.sqrt(px * px * ia2 * ia2 + py * py * ib2 * ib2 + pz * pz * id2 * id2);
    return k1 < 1e-9 ? -mn : (k0 * (k0 - 1)) / k1;
  }, c, Math.max(a, b, d));
};
// round cone between A and B; o.squash=[nx,ny,nz,factor] flattens it along a direction
export const cone = (A, B, r1, r2, o = {}) => {
  const bx = B[0] - A[0], by = B[1] - A[1], bz = B[2] - A[2];
  const l2 = bx * bx + by * by + bz * bz, rr = r1 - r2, a2 = l2 - rr * rr, il2 = 1 / l2, sq = o.squash;
  const sg = Math.sign(rr);
  return wrap(o, (x, y, z) => {
    let px = x - A[0], py = y - A[1], pz = z - A[2], s = 1;
    if (sq) { const m = (sq[3] - 1) * (px * sq[0] + py * sq[1] + pz * sq[2]); px += sq[0] * m; py += sq[1] * m; pz += sq[2] * m; s = sq[3]; }
    const yy = px * bx + py * by + pz * bz, zz = yy - l2;
    const xx = px * l2 - bx * yy, xy = py * l2 - by * yy, xz = pz * l2 - bz * yy;
    const x2 = xx * xx + xy * xy + xz * xz, y2 = yy * yy * l2, z2 = zz * zz * l2, k = sg * rr * rr * x2;
    let d;
    if (Math.sign(zz) * a2 * z2 > k) d = Math.sqrt(x2 + z2) * il2 - r2;
    else if (Math.sign(yy) * a2 * y2 < k) d = Math.sqrt(x2 + y2) * il2 - r1;
    else d = (Math.sqrt(x2 * a2 * il2) + yy * rr) * il2 - r1;
    return d / s;
  }, [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2, (A[2] + B[2]) / 2], Math.sqrt(l2) / 2 + Math.max(r1, r2));
};
export const tor = (c, R, r, o = {}) => {
  const M = rotInv(o.rot);
  return wrap(o, (x, y, z) => {
    let px = x - c[0], py = y - c[1], pz = z - c[2];
    if (M) [px, py, pz] = rot(M, px, py, pz);
    return Math.hypot(Math.hypot(px, pz) - R, py) - r;
  }, c, R + r);
};
export const box = (c, b, rad, o = {}) => {
  const M = rotInv(o.rot);
  return wrap(o, (x, y, z) => {
    let px = x - c[0], py = y - c[1], pz = z - c[2];
    if (M) [px, py, pz] = rot(M, px, py, pz);
    const qx = Math.abs(px) - b[0] + rad, qy = Math.abs(py) - b[1] + rad, qz = Math.abs(pz) - b[2] + rad;
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - rad;
  }, c, Math.hypot(b[0], b[1], b[2]));
};

function D(P, x, y, z) {
  let d = 1e9;
  for (let i = 0; i < P.length; i++) {
    const p = P[i], op = p.op;
    if (op === 'paint') continue;
    const k = p.k, c = p.c;
    if (d < 1e8) {
      const lb = Math.sqrt((x - c[0]) * (x - c[0]) + (y - c[1]) * (y - c[1]) + (z - c[2]) * (z - c[2])) - p.r;
      if (op === 'add' ? lb > d + k : lb > k - d) continue;
    }
    const e = p.f(x, y, z);
    if (op === 'add') {
      if (d >= 1e8) { d = e; continue; }
      if (k <= 1e-5) { if (e < d) d = e; continue; }
      const h = Math.min(Math.max(0.5 + 0.5 * (d - e) / k, 0), 1);
      d = d + (e - d) * h - k * h * (1 - h);
    } else {
      if (k <= 1e-5) { if (-e > d) d = -e; continue; }
      const h = Math.min(Math.max(0.5 - 0.5 * (d + e) / k, 0), 1);
      d = d + (-e - d) * h + k * h * (1 - h);
    }
  }
  return d;
}
function Col(P, x, y, z, out) {
  let d = 1e9, r = 0.5, g = 0.5, b = 0.5, fu = 1;
  for (let i = 0; i < P.length; i++) {
    const p = P[i], op = p.op, c = p.c;
    if (d < 1e8 || op === 'paint') {
      const lb = Math.sqrt((x - c[0]) * (x - c[0]) + (y - c[1]) * (y - c[1]) + (z - c[2]) * (z - c[2])) - p.r;
      if (op === 'paint' ? lb > p.soft : op === 'add' ? lb > d + p.k : lb > p.k - d) continue;
    }
    const e = p.f(x, y, z);
    if (op === 'paint') {
      const s = p.soft, t = Math.min(Math.max((s - e) / (2 * s), 0), 1), w = t * t * (3 - 2 * t) * p.a;
      if (w > 0) { if (p.col) { r += (p.col[0] - r) * w; g += (p.col[1] - g) * w; b += (p.col[2] - b) * w; } if (p.fur != null) fu += (p.fur - fu) * w; }
      continue;
    }
    if (op === 'add') {
      if (d >= 1e8) { d = e; if (p.col) [r, g, b] = p.col; if (p.fur != null) fu = p.fur; continue; }
      const k = Math.max(p.k, 1e-4), h = Math.min(Math.max(0.5 + 0.5 * (d - e) / k, 0), 1);
      d = d + (e - d) * h - k * h * (1 - h);
      if (p.col) { r += (p.col[0] - r) * h; g += (p.col[1] - g) * h; b += (p.col[2] - b) * h; }
      if (p.fur != null) fu += (p.fur - fu) * h;
    } else {
      const k = Math.max(p.k, 1e-4), h = Math.min(Math.max(0.5 - 0.5 * (d + e) / k, 0), 1);
      d = d + (-e - d) * h + k * h * (1 - h);
    }
  }
  out[0] = r; out[1] = g; out[2] = b; out[3] = fu;
}

const EDGES = [];
for (let i = 0; i < 8; i++) for (let j = 1; j <= 4; j <<= 1) { const p = i ^ j; if (i <= p) EDGES.push([i, p]); }

export function polygonize(P, cell = 0.03) { const it = polygonizeGen(P, cell); let r; while (!(r = it.next()).done); return r.value; }
export function* polygonizeGen(P, cell = 0.03) {
  const solid = P.filter(p => p.op === 'add');
  const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  for (const p of solid) for (let i = 0; i < 3; i++) { mn[i] = Math.min(mn[i], p.c[i] - p.r); mx[i] = Math.max(mx[i], p.c[i] + p.r); }
  for (let i = 0; i < 3; i++) { mn[i] -= cell * 3; mx[i] += cell * 3; }
  const nx = Math.ceil((mx[0] - mn[0]) / cell) + 1, ny = Math.ceil((mx[1] - mn[1]) / cell) + 1, nz = Math.ceil((mx[2] - mn[2]) / cell) + 1;
  const G = P.filter(p => p.op !== 'paint');
  const F = new Float32Array(nx * ny * nz);
  const B = 4, thr = B * cell * 1.9;
  for (let bz = 0; bz < nz; bz += B) for (let by = 0; by < ny; by += B) for (let bx = 0; bx < nx; bx += B) {
    const ez = Math.min(bz + B, nz), ey = Math.min(by + B, ny), ex = Math.min(bx + B, nx);
    const dc = D(G, mn[0] + (bx + (B - 1) / 2) * cell, mn[1] + (by + (B - 1) / 2) * cell, mn[2] + (bz + (B - 1) / 2) * cell);
    const far = Math.abs(dc) > thr;
    for (let z = bz; z < ez; z++) for (let y = by; y < ey; y++) for (let x = bx; x < ex; x++)
      F[x + nx * (y + ny * z)] = far ? dc : D(G, mn[0] + x * cell, mn[1] + y * cell, mn[2] + z * cell);
    if (!far) yield;
  }
  const vid = new Int32Array(nx * ny * nz).fill(-1), pos = [], tri = [], v = new Float32Array(8);
  const I = (x, y, z) => x + nx * (y + ny * z);
  for (let z = 0; z < nz - 1; z++) for (let y = 0; y < ny - 1; y++) for (let x = 0; x < nx - 1; x++) {
    let mask = 0;
    for (let i = 0; i < 8; i++) { const val = F[I(x + (i & 1), y + ((i >> 1) & 1), z + ((i >> 2) & 1))]; v[i] = val; if (val < 0) mask |= 1 << i; }
    if (mask === 0 || mask === 255) continue;
    let sx = 0, sy = 0, sz = 0, cnt = 0;
    for (let e = 0; e < 12; e++) {
      const a = EDGES[e][0], b = EDGES[e][1];
      if (((mask >> a) & 1) === ((mask >> b) & 1)) continue;
      const t = v[a] / (v[a] - v[b]);
      sx += (a & 1) + t * ((b & 1) - (a & 1)); sy += ((a >> 1) & 1) + t * (((b >> 1) & 1) - ((a >> 1) & 1)); sz += ((a >> 2) & 1) + t * (((b >> 2) & 1) - ((a >> 2) & 1)); cnt++;
    }
    const id = pos.length / 3; vid[I(x, y, z)] = id;
    pos.push(mn[0] + (x + sx / cnt) * cell, mn[1] + (y + sy / cnt) * cell, mn[2] + (z + sz / cnt) * cell);
    for (let i = 0; i < 3; i++) {
      if ((mask & 1) === ((mask >> (1 << i)) & 1)) continue;
      const j = (i + 1) % 3, k = (i + 2) % 3, o = [x, y, z];
      if (o[j] === 0 || o[k] === 0) continue;
      const cj = o.slice(); cj[j]--; const ck = o.slice(); ck[k]--; const cjk = cj.slice(); cjk[k]--;
      const b = vid[I(cj[0], cj[1], cj[2])], c = vid[I(cjk[0], cjk[1], cjk[2])], d = vid[I(ck[0], ck[1], ck[2])];
      if (b < 0 || c < 0 || d < 0) continue;
      if (mask & 1) tri.push(id, b, c, id, c, d); else tri.push(id, d, c, id, c, b);
    }
  }
  const nV = pos.length / 3, nor = new Float32Array(nV * 3), colr = new Float32Array(nV * 3), fur = new Float32Array(nV), tmp = [0, 0, 0, 0], e = cell * 0.5;
  for (let i = 0; i < nV; i++) {
    if ((i & 1023) === 0) yield;
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    let gx = D(G, x + e, y, z) - D(G, x - e, y, z), gy = D(G, x, y + e, z) - D(G, x, y - e, z), gz = D(G, x, y, z + e) - D(G, x, y, z - e);
    const l = Math.hypot(gx, gy, gz) || 1; nor[i * 3] = gx / l; nor[i * 3 + 1] = gy / l; nor[i * 3 + 2] = gz / l;
    Col(P, x, y, z, tmp); colr[i * 3] = tmp[0]; colr[i * 3 + 1] = tmp[1]; colr[i * 3 + 2] = tmp[2]; fur[i] = tmp[3];
  }
  // make winding agree with the gradient normals
  let agree = 0;
  for (let t = 0; t < tri.length; t += 3 * 7) {
    const a = tri[t] * 3, b = tri[t + 1] * 3, c = tri[t + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    agree += (uy * vz - uz * vy) * nor[a] + (uz * vx - ux * vz) * nor[a + 1] + (ux * vy - uy * vx) * nor[a + 2];
  }
  if (agree < 0) for (let t = 0; t < tri.length; t += 3) { const s = tri[t + 1]; tri[t + 1] = tri[t + 2]; tri[t + 2] = s; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(colr, 3));
  g.setAttribute('fur', new THREE.BufferAttribute(fur, 1));
  g.setIndex(nV > 65535 ? new THREE.Uint32BufferAttribute(tri, 1) : new THREE.Uint16BufferAttribute(tri, 1));
  g.computeBoundingSphere();
  return g;
}
