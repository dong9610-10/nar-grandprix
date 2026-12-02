import * as THREE from 'three';
import { wrapA, lerp } from './util.js';

export const ZN = ['stadium', 'park', 'hill', 'town', 'bridge', 'bedroom', 'lake'];
// [x, z, y, zone]
export const TP = [
  [-60, 0, 0, 0], [40, 0, 0, 0], [140, 0, 0, 0],
  [215, -30, 0, 1], [245, -105, 3, 1], [205, -175, 0.5, 1], [232, -250, 3, 1],
  [305, -296, 7, 2], [390, -302, 13, 2], [458, -268, 17, 2], [492, -205, 15, 2], [500, -130, 4, 2],
  [478, -60, 0, 3], [482, 30, 3.5, 3], [432, 100, 0.5, 3], [345, 122, 0, 3],
  [266, 146, 5.5, 4], [195, 166, 2, 4],
  [122, 214, 0, 5], [40, 268, 0, 5], [-60, 284, 0, 5],
  [-152, 250, 0, 6], [-216, 176, 3.5, 6], [-236, 90, 0.4, 6], [-192, 24, 1.5, 6], [-130, 2, 0, 0],
];
const curve = new THREE.CatmullRomCurve3(TP.map(p => new THREE.Vector3(p[0], p[2], p[1])), true, 'centripetal');
export const N = 2400;
const sp = curve.getSpacedPoints(N);
export const LEN = curve.getLength(), SEG = LEN / N;
export const CX = new Float32Array(N), CY = new Float32Array(N), CZ = new Float32Array(N);
export const TX = new Float32Array(N), TZ = new Float32Array(N), RX = new Float32Array(N), RZ = new Float32Array(N);
export const SLOPE = new Float32Array(N), CURV = new Float32Array(N), ZONE = new Uint8Array(N);
export const wi = i => ((i % N) + N) % N;
for (let i = 0; i < N; i++) { CX[i] = sp[i].x; CY[i] = sp[i].y; CZ[i] = sp[i].z; }
// rolling humps on top of the spline: [centre index, height, half-width in samples]. Sharp enough that a fast dog takes off a little.
export const BUMPS = [[328, 1.7, 17], [366, 1.9, 17], [404, 1.7, 17], [1172, 2.3, 22], [1948, 1.8, 17], [1990, 2.0, 18]];
for (const [c, h, w] of BUMPS) for (let k = -w; k <= w; k++) { const i = ((c + k) % N + N) % N; CY[i] += h * (0.5 + 0.5 * Math.cos(Math.PI * k / w)); }
for (let i = 0; i < N; i++) {
  const a = wi(i + 1), b = wi(i - 1);
  const tx = CX[a] - CX[b], tz = CZ[a] - CZ[b], l = Math.hypot(tx, tz);
  TX[i] = tx / l; TZ[i] = tz / l; RX[i] = -TZ[i]; RZ[i] = TX[i];
  SLOPE[i] = (CY[a] - CY[b]) / (2 * SEG);
  let best = 0, bd = 1e9;
  for (let k = 0; k < TP.length; k++) { const d = Math.hypot(CX[i] - TP[k][0], CZ[i] - TP[k][1]); if (d < bd) { bd = d; best = k; } }
  ZONE[i] = TP[best][3];
}
for (let i = 0; i < N; i++) {
  const a = wi(i + 18), b = wi(i - 18);
  CURV[i] = wrapA(Math.atan2(TX[a], TZ[a]) - Math.atan2(TX[b], TZ[b]));
}
export const ROAD = 12, WALL = 18.5;

export function project(o, full) {
  let best = o.idx, bd = 1e12; const r = full ? N : 16;
  for (let k = -r; k <= r; k++) { const i = wi(o.idx + k), dx = o.x - CX[i], dz = o.z - CZ[i], d = dx * dx + dz * dz; if (d < bd) { bd = d; best = i; } }
  o.idx = best; o.lat = (o.x - CX[best]) * RX[best] + (o.z - CZ[best]) * RZ[best];
}
export function at(idxF, lat, dy = 0) {
  const i = Math.floor(idxF), f = idxF - i, a = wi(i), b = wi(i + 1);
  return [lerp(CX[a], CX[b], f) + RX[a] * lat, lerp(CY[a], CY[b], f) + dy, lerp(CZ[a], CZ[b], f) + RZ[a] * lat];
}
export function heightAtIdx(idxF) { const i = Math.floor(idxF), f = idxF - i; return lerp(CY[wi(i)], CY[wi(i + 1)], f); }
export function nearestIdx(x, z) { let best = 0, bd = 1e12; for (let i = 0; i < N; i += 2) { const d = (x - CX[i]) ** 2 + (z - CZ[i]) ** 2; if (d < bd) { bd = d; best = i; } } return best; }
export const heading = i => Math.atan2(TX[wi(i)], TZ[wi(i)]);
// contiguous index runs where pred(i) holds: [[start, length], ...]
export function runs(pred) {
  const out = []; let start = -1;
  let first = 0; while (first < N && pred(first)) first++;
  if (first === N) return [[0, N]];
  for (let k = 1; k <= N; k++) {
    const i = wi(first + k), p = pred(i);
    if (p && start < 0) start = first + k;
    if ((!p || k === N) && start >= 0) { out.push([wi(start), first + k - start + (p ? 1 : 0)]); start = -1; }
  }
  return out;
}
// special spots
export const JUMP = nearestIdx(497, -178);
export const BRIDGE = nearestIdx(266, 146);
export const TUNNEL = nearestIdx(-8, 280);
