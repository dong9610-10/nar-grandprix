// Shortcuts: a narrow dirt trail that leaves the road on the inside of a long bend, crosses the infield and rejoins
// further on. Only the active course's trail is open; the others keep their barrier closed.
//
// How it fits the rest of the game:
//  - progress/laps still come from projecting the dog onto the main centre line; a trail cuts the INSIDE of a bend, so
//    that projection only ever moves forward and can never jump the start line (all trails are far from index 0)
//  - the trail sits outside the walls, so inside its corridor the wall clamp is replaced by a corridor clamp; leaving
//    the corridor anywhere but through the two barrier gaps is impossible
//  - ground height on the trail is the centre-line height (what groundY already returns); the terrain is flattened to match
import * as THREE from 'three';
import * as T from './track.js';
import { canvas, tex, clamp, lerp } from './util.js';
const { N, CX, CY, CZ, RX, RZ, SEG, wi } = T;
const sIdx = d => Math.round(d / SEG);
const along = (a, b) => wi(b - a + N / 2) - N / 2;

// a, b: centre-line indices where the trail leaves and rejoins. hazards at s = fraction of the trail length.
export const SC_DEFS = {
  park: { a: 200, b: 460, name: '공원 잔디 지름길', hazards: [{ s: 0.5, type: 'puddle', len: 9 }] },
  lake: { a: 2060, b: 2320, name: '호숫가 오솔길', hazards: [{ s: 0.5, type: 'log' }] },
  hill: { a: 660, b: 920, name: '언덕 통나무길', hazards: [{ s: 0.37, type: 'log' }, { s: 0.65, type: 'log' }] },
};
export const PW = 3.8;            // half width of the packed trail (full speed)
export const CW = PW + 3.2;       // corridor half width: grass verge, slow but allowed
const M = 220;                    // trail samples

const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export function buildShortcuts(scene, W) {
  const SC = { list: [], act: null };
  // ---- geometry of every trail ----
  for (const id in SC_DEFS) {
    const D = SC_DEFS[id], a = D.a, b = D.b;
    // which side is the inside of the bend: the chord's midpoint lies there
    const mx = (CX[a] + CX[b]) / 2, mz = (CZ[a] + CZ[b]) / 2, mo = { x: mx, z: mz, idx: wi(a + Math.round(along(a, b) / 2)), lat: 0 }; T.project(mo, true);
    const side = Math.sign(mo.lat) || 1, out = T.WALL + 7;
    const P = [T.at(a, side * 6), T.at(wi(a + sIdx(34)), side * out), T.at(wi(b - sIdx(34)), side * out), T.at(b, side * 6)];
    const mid1 = P[1], mid2 = P[2];
    const ctrl = [P[0], P[1], [(mid1[0] * 2 + mid2[0]) / 3, 0, (mid1[2] * 2 + mid2[2]) / 3], [(mid1[0] + mid2[0] * 2) / 3, 0, (mid1[2] + mid2[2] * 2) / 3], P[2], P[3]];
    const curve = new THREE.CatmullRomCurve3(ctrl.map(p => new THREE.Vector3(p[0], 0, p[2])), false, 'centripetal');
    const pts = curve.getSpacedPoints(M - 1), len = curve.getLength();
    const S = { id, D, side, a, b, len, x: new Float32Array(M), z: new Float32Array(M), y: new Float32Array(M), idx: new Int32Array(M), lat: new Float32Array(M), g: null, fill: [], inst: [], hz: [] };
    let hint = a;
    for (let j = 0; j < M; j++) {
      const o = { x: pts[j].x, z: pts[j].z, idx: hint, lat: 0 }; T.project(o); hint = o.idx;
      S.x[j] = o.x; S.z[j] = o.z; S.idx[j] = o.idx; S.lat[j] = o.lat; S.y[j] = T.heightAtIdx(o.idx);
    }
    SC.list.push(S);
  }
  const byId = {}; SC.list.forEach(S => (byId[S.id] = S));

  // nearest trail sample (coarse then fine)
  function near(S, x, z) {
    let bj = 0, bd = 1e18;
    for (let j = 0; j < M; j += 6) { const d = (x - S.x[j]) ** 2 + (z - S.z[j]) ** 2; if (d < bd) { bd = d; bj = j; } }
    for (let j = Math.max(0, bj - 6); j <= Math.min(M - 1, bj + 6); j++) { const d = (x - S.x[j]) ** 2 + (z - S.z[j]) ** 2; if (d < bd) { bd = d; bj = j; } }
    return { j: bj, d: Math.sqrt(bd) };
  }
  SC.near = near;
  // barrier gaps = exactly the stretches of wall line that the trail corridor overlaps (plus a little margin), so the
  // opening that is drawn and the opening a dog can pass through are the same thing
  for (const S of SC.list) {
    S.gaps = []; let run = null;
    const span = along(wi(S.a - 60), wi(S.b + 60));
    for (let k = 0; k <= span; k++) {
      const i = wi(S.a - 60 + k), x = CX[i] + RX[i] * S.side * T.WALL, z = CZ[i] + RZ[i] * S.side * T.WALL;
      const open = near(S, x, z).d <= CW + 0.5;
      if (open && !run) run = [i, i]; else if (open) run[1] = i;
      if ((!open || k === span) && run) { S.gaps.push([wi(run[0] - 2), wi(run[1] + 2)]); run = null; }
    }
  }
  for (const S of SC.list) {
    // hazards in world space
    for (const h of S.D.hazards) { const j = clamp(Math.round(h.s * (M - 1)), 1, M - 2); S.hz.push({ ...h, j, x: S.x[j], z: S.z[j], y: S.y[j], dx: S.x[j + 1] - S.x[j - 1], dz: S.z[j + 1] - S.z[j - 1] }); }
  }
  // is a world point inside a gap's wall band (where the barrier is cut)?
  function inGapBand(S, x, z, lo, hi) {
    for (const [g0, g1] of S.gaps) {
      const n = along(g0, g1); let bi = -1, bd = 1e18;
      for (let k = 0; k <= n; k++) { const i = wi(g0 + k), d = (x - CX[i]) ** 2 + (z - CZ[i]) ** 2; if (d < bd) { bd = d; bi = i; } }
      if (bi === g0 || bi === wi(g0 + n)) continue;
      const lat = ((x - CX[bi]) * RX[bi] + (z - CZ[bi]) * RZ[bi]) * S.side;
      if (lat > lo && lat < hi) return true;
    }
    return false;
  }

  // ---- terrain: flatten a lane along every trail so the dog's ground height and the grass agree ----
  if (W.terrain && W.terrainH) {
    const pos = W.terrain.geometry.attributes.position, col = W.terrain.geometry.attributes.color, H = W.terrainH, dirt = new THREE.Color('#9b8463'), c = new THREE.Color();
    for (const S of SC.list) {
      let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let j = 0; j < M; j++) { x0 = Math.min(x0, S.x[j]); x1 = Math.max(x1, S.x[j]); z0 = Math.min(z0, S.z[j]); z1 = Math.max(z1, S.z[j]); }
      const R = CW + 14;
      for (let v = 0; v < pos.count; v++) {
        const x = pos.getX(v), z = pos.getZ(v); if (x < x0 - R || x > x1 + R || z < z0 - R || z > z1 + R) continue;
        const n = near(S, x, z); if (n.d > R) continue;
        const nt = W.nearest(x, z, 60); if (nt.d < T.WALL + 1.5) continue; // the road corridor already sits at road height
        const t = smooth(CW + 1, R, n.d), h = lerp(S.y[n.j] - 0.12, H[v], t); H[v] = h; pos.setY(v, h);
        if (col && n.d < CW + 5) { c.fromArray(col.array, v * 3).lerp(dirt, 0.55 * (1 - smooth(CW - 1, CW + 5, n.d))); c.toArray(col.array, v * 3); }
      }
    }
    pos.needsUpdate = true; if (col) col.needsUpdate = true; W.terrain.geometry.computeVertexNormals();
  }

  // ---- clear the infield along each trail: trees, benches, grass ----
  scene.updateMatrixWorld(true);
  const m4 = new THREE.Matrix4(), zero = new THREE.Matrix4().makeScale(0, 0, 0), v3 = new THREE.Vector3(), sph = new THREE.Sphere();
  const offRoad = (S, x, z) => { const n = near(S, x, z); if (n.d > CW + 5) return false; const o = { x, z, idx: S.idx[n.j], lat: 0 }; T.project(o); return Math.abs(o.lat) > T.WALL + 1.2; };
  const victims = [];
  scene.traverse(o => {
    if (!o.isMesh || o === W.terrain) return;
    if (o.isInstancedMesh) {
      for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m4); v3.setFromMatrixPosition(m4).applyMatrix4(o.matrixWorld); for (const S of SC.list) if (offRoad(S, v3.x, v3.z)) { o.setMatrixAt(i, zero); o.instanceMatrix.needsUpdate = true; break; } }
      return;
    }
    if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
    sph.copy(o.geometry.boundingSphere).applyMatrix4(o.matrixWorld); if (sph.radius > 25) return;
    for (const S of SC.list) if (offRoad(S, sph.center.x, sph.center.z)) { victims.push(o); break; }
  });
  victims.forEach(o => { o.visible = false; });

  // ---- cut the barriers at each gap; the cut pieces become per-trail "doors" shown when the trail is closed ----
  scene.updateMatrixWorld(true);
  const meshes = []; scene.traverse(o => { if (o.isMesh && !o.isInstancedMesh && o !== W.terrain && o.visible && o.geometry && o.geometry.attributes.position) meshes.push(o); });
  const refs = new Map(); scene.traverse(o => { if (o.isMesh && o.geometry) refs.set(o.geometry, (refs.get(o.geometry) || 0) + 1); });
  for (const S of SC.list) {
    let gx0 = 1e9, gx1 = -1e9, gz0 = 1e9, gz1 = -1e9;
    for (const [g0, g1] of S.gaps) for (let k = 0; k <= along(g0, g1); k++) { const i = wi(g0 + k); for (const l of [T.WALL - 1, T.WALL + 4]) { const x = CX[i] + RX[i] * l * S.side, z = CZ[i] + RZ[i] * l * S.side; gx0 = Math.min(gx0, x); gx1 = Math.max(gx1, x); gz0 = Math.min(gz0, z); gz1 = Math.max(gz1, z); } }
    const box = new THREE.Box3(new THREE.Vector3(gx0, -1e4, gz0), new THREE.Vector3(gx1, 1e4, gz1));
    for (const o of meshes) {
      if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
      sph.copy(o.geometry.boundingSphere).applyMatrix4(o.matrixWorld); if (!box.intersectsSphere(sph)) continue;
      const g = o.geometry, p = g.attributes.position, cnt = g.index ? g.index.count : p.count, idxOf = k => (g.index ? g.index.getX(k) : k);
      const keep = [], cut = []; const w = new THREE.Vector3(), inside = new Map();
      const test = vi => { if (inside.has(vi)) return inside.get(vi); w.fromBufferAttribute(p, vi).applyMatrix4(o.matrixWorld); const r = w.x > gx0 - 1 && w.x < gx1 + 1 && w.z > gz0 - 1 && w.z < gz1 + 1 && inGapBand(S, w.x, w.z, T.WALL - 0.6, T.WALL + 3.5); inside.set(vi, r); return r; };
      for (let k = 0; k + 2 < cnt; k += 3) { const A = idxOf(k), B = idxOf(k + 1), C = idxOf(k + 2); (test(A) && test(B) && test(C) ? cut : keep).push(A, B, C); }
      if (!cut.length) continue;
      if (refs.get(g) > 1) { o.geometry = g.clone(); refs.set(g, refs.get(g) - 1); }
      const og = o.geometry;
      const big = p.count > 65535;
      const ng = g.clone(); ng.setIndex(cut); const door = new THREE.Mesh(ng, o.material); door.matrixAutoUpdate = false; door.matrix.copy(o.matrixWorld); door.matrixWorld.copy(o.matrixWorld);
      door.castShadow = o.castShadow; door.receiveShadow = o.receiveShadow; door.userData.dyn = true; scene.add(door); S.fill.push(door);
      og.setIndex(big ? new THREE.Uint32BufferAttribute(keep, 1) : keep);
    }
    // instanced barrier pieces (fence posts, tyre stacks): remember and zero the ones in the gap
    scene.traverse(o => {
      if (!o.isInstancedMesh) return;
      for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m4); v3.setFromMatrixPosition(m4).applyMatrix4(o.matrixWorld); if (v3.x < gx0 - 1 || v3.x > gx1 + 1 || v3.z < gz0 - 1 || v3.z > gz1 + 1) continue; if (inGapBand(S, v3.x, v3.z, T.WALL - 0.6, T.WALL + 3.5)) S.inst.push({ o, i, m: m4.clone() }); }
    });
  }

  // ---- visuals of each trail: packed dirt ribbon, little flags along it, a sign at the entrance, hazards ----
  const dirtTex = tex(canvas(128, 256, g => {
    g.fillStyle = '#b99a6b'; g.fillRect(0, 0, 128, 256);
    for (let k = 0; k < 900; k++) { g.fillStyle = `rgba(${90 + Math.random() * 60 | 0},${70 + Math.random() * 40 | 0},${40 + Math.random() * 30 | 0},${0.25 + Math.random() * 0.3})`; g.fillRect(Math.random() * 128, Math.random() * 256, 2 + Math.random() * 4, 2 + Math.random() * 4); }
    g.fillStyle = 'rgba(255,255,255,.55)'; for (let y = 0; y < 256; y += 64) { g.fillRect(4, y, 6, 34); g.fillRect(118, y, 6, 34); }
  }));
  dirtTex.wrapS = dirtTex.wrapT = THREE.RepeatWrapping;
  const dirtMat = new THREE.MeshStandardMaterial({ map: dirtTex, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2 });
  const signTex = name => tex(canvas(512, 192, g => {
    g.fillStyle = '#35d6a0'; g.beginPath(); g.roundRect(6, 6, 500, 180, 26); g.fill(); g.lineWidth = 10; g.strokeStyle = '#241b2f'; g.stroke();
    g.fillStyle = '#241b2f'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '64px "Black Han Sans", Jua, sans-serif'; g.fillText('지름길 →', 256, 70);
    g.font = '36px Jua, sans-serif'; g.fillText(name, 256, 140);
  }));
  const flagMat = new THREE.MeshStandardMaterial({ color: '#ff6f91', side: THREE.DoubleSide, roughness: 0.6 }), poleMat = new THREE.MeshStandardMaterial({ color: '#fff8e7', roughness: 0.5 });
  const logMat = new THREE.MeshStandardMaterial({ color: '#8a5a33', roughness: 0.85 }), endMat = new THREE.MeshStandardMaterial({ color: '#e9c98e', roughness: 0.8 });
  const puddleMat = new THREE.MeshStandardMaterial({ color: '#4fa3d1', roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.85, polygonOffset: true, polygonOffsetFactor: -4 });
  for (const S of SC.list) {
    const g = new THREE.Group(); g.userData.dyn = true; S.g = g;
    // ribbon
    const P = [], U = [], I = []; let acc = 0;
    for (let j = 0; j < M; j++) {
      const j0 = Math.max(0, j - 1), j1 = Math.min(M - 1, j + 1), tx = S.x[j1] - S.x[j0], tz = S.z[j1] - S.z[j0], l = Math.hypot(tx, tz) || 1, nx = tz / l, nz = -tx / l;
      if (j) acc += Math.hypot(S.x[j] - S.x[j - 1], S.z[j] - S.z[j - 1]);
      const y = S.y[j] + 0.1;
      P.push(S.x[j] + nx * PW, y, S.z[j] + nz * PW, S.x[j] - nx * PW, y, S.z[j] - nz * PW); U.push(0, acc / 14, 1, acc / 14);
      if (j < M - 1) { const q = j * 2; I.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); }
    }
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); rg.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); rg.setIndex(I); rg.computeVertexNormals();
    const ribbon = new THREE.Mesh(rg, dirtMat); ribbon.receiveShadow = true; g.add(ribbon);
    // flags every ~10 m along both edges, outside the walls only
    const poleG = new THREE.CylinderGeometry(0.06, 0.06, 1.6, 6).translate(0, 0.8, 0), flagG = new THREE.PlaneGeometry(0.7, 0.45).translate(0.35, 1.35, 0);
    const poles = [], flags = [];
    for (let j = 4; j < M - 4; j += 7) {
      if (Math.abs(S.lat[j]) < T.WALL + 2) continue;
      const tx = S.x[j + 1] - S.x[j - 1], tz = S.z[j + 1] - S.z[j - 1], l = Math.hypot(tx, tz) || 1, nx = tz / l, nz = -tx / l;
      for (const sd of [-1, 1]) { const x = S.x[j] + nx * sd * (PW + 0.6), z = S.z[j] + nz * sd * (PW + 0.6); poles.push([x, S.y[j], z]); flags.push([x, S.y[j], z, Math.atan2(tx, tz)]); }
    }
    const pim = new THREE.InstancedMesh(poleG, poleMat, poles.length), fim = new THREE.InstancedMesh(flagG, flagMat, flags.length), e = new THREE.Euler(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
    poles.forEach((p, k) => { m4.makeTranslation(p[0], p[1], p[2]); pim.setMatrixAt(k, m4); });
    flags.forEach((p, k) => { e.set(0, p[3] - Math.PI / 2, 0); q.setFromEuler(e); m4.compose(v3.set(p[0], p[1], p[2]), q, one); fim.setMatrixAt(k, m4); });
    pim.castShadow = true; g.add(pim, fim);
    // sign at the entrance, facing the dogs coming up the road
    { const i = wi(S.a - sIdx(12)), [x, y, z] = T.at(i, S.side * (T.WALL + 2.6)); const sg = new THREE.Group(); sg.position.set(x, y, z); sg.rotation.y = T.heading(i) + Math.PI;
      const board = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 1.72), new THREE.MeshStandardMaterial({ map: signTex(S.D.name), side: THREE.DoubleSide, roughness: 0.6 })); board.position.y = 3.1; sg.add(board);
      for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 3.2, 8), poleMat); p.position.set(s * 1.8, 1.6, 0.05); sg.add(p); }
      g.add(sg); }
    // hazards
    for (const h of S.hz) {
      const yaw = Math.atan2(h.dx, h.dz);
      if (h.type === 'log') {
        const lg = new THREE.Group(); lg.position.set(h.x, h.y, h.z); lg.rotation.y = yaw;
        const log = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.46, CW * 2 + 0.6, 14).rotateZ(Math.PI / 2), logMat); log.position.y = 0.42; log.castShadow = true; lg.add(log);
        for (const s of [-1, 1]) { const cap = new THREE.Mesh(new THREE.CircleGeometry(0.42, 14), endMat); cap.position.set(s * (CW + 0.31), 0.42, 0); cap.rotation.y = s * Math.PI / 2; lg.add(cap); }
        g.add(lg);
      } else if (h.type === 'puddle') {
        const pd = new THREE.Mesh(new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2), puddleMat); pd.scale.set(PW + 0.8, 1, h.len / 2); pd.position.set(h.x, h.y + 0.13, h.z); pd.rotation.y = yaw; g.add(pd);
      }
    }
    g.visible = false; scene.add(g);
  }

  // ---- open one trail (or none) ----
  SC.setCourse = id => {
    SC.act = byId[id] || null;
    for (const S of SC.list) {
      const open = S === SC.act;
      S.g.visible = open; S.fill.forEach(d => (d.visible = !open));
      for (const r of S.inst) { r.o.setMatrixAt(r.i, open ? zero : r.m); r.o.instanceMatrix.needsUpdate = true; }
    }
  };
  SC.setCourse(null);

  // ---- per dog: corridor clamp + where on the trail it is ----
  // returns true when the trail corridor took over from the wall clamp
  // is track index i inside one of the trail's two barrier gaps (where the wall is actually cut)?
  const inGap = (S, i) => S.gaps.some(([g0, g1]) => along(g0, i) >= 0 && along(i, g1) >= 0);
  SC.inGap = i => !!SC.act && inGap(SC.act, i);
  SC.reset = k => { k.scOut = false; k.onSC = false; k.scJ = -1; k.scJp = -1; };
  const OUT = T.WALL + 1;   // outer face of the barrier: a dog outside the wall stays beyond this except at a gap
  SC.constrain = (k, dt) => {
    k.onSC = false; const S = SC.act; if (!S) { k.scOut = false; k.scJ = -1; return false; }
    const ls = k.lat * S.side;
    if (!k.scOut && ls < T.ROAD - 1) { k.scJ = -1; return false; }
    let n = near(S, k.x, k.z);
    k.scJp = k.scJ == null ? -1 : k.scJ;
    if (!k.scOut) {
      // on the road side. Crossing the wall line is only possible where the barrier is cut, into the corridor
      if (ls <= T.WALL - 1) { k.scJ = n.d < CW + 1 ? n.j : -1; k.onSC = n.d < PW; return false; }
      if (!inGap(S, k.idx) || n.d > CW + 1.5) { k.scJ = -1; return false; }   // solid wall here: the normal wall clamp applies
      k.scOut = true;
    } else if (ls < OUT) {
      if (inGap(S, k.idx)) { if (ls <= T.WALL - 1) { k.scOut = false; k.scJ = n.d < CW + 1 ? n.j : -1; k.onSC = n.d < PW; return false; } }
      else {
        // trying to come back through a solid stretch of barrier: push back out and bounce off it
        const i = k.idx, nx = RX[i] * S.side, nz = RZ[i] * S.side;
        k.x = CX[i] + nx * OUT; k.z = CZ[i] + nz * OUT; k.lat = S.side * OUT;
        const vn = k.vx * nx + k.vz * nz; if (vn < 0) { k.vx -= nx * vn * 1.15; k.vz -= nz * vn * 1.15; k.speed *= 1 - 0.45 * clamp(-vn / (Math.abs(k.speed) + 1), 0, 1); }
        n = near(S, k.x, k.z);
      }
    }
    // inside the corridor: its edge works like a soft wall
    if (n.d > CW) {
      const px = S.x[n.j], pz = S.z[n.j], nx = (k.x - px) / n.d, nz = (k.z - pz) / n.d;
      k.x = px + nx * CW; k.z = pz + nz * CW;
      const vn = k.vx * nx + k.vz * nz; if (vn > 0) { k.vx -= nx * vn * 1.1; k.vz -= nz * vn * 1.1; k.speed *= 1 - 0.3 * clamp(vn / (Math.abs(k.speed) + 1), 0, 1); }
      T.project(k); n = near(S, k.x, k.z);
    }
    k.scJ = n.d < CW + 1 ? n.j : -1; k.onSC = n.d < PW;
    return true;
  };
  // hazards the dog passed since the last frame (logs span the whole corridor, so there is no way around them)
  SC.crossed = k => {
    const S = SC.act; if (!S || k.scJ < 0 || k.scJp < 0) return null;
    for (const h of S.hz) if (h.type === 'log' && k.scJp < h.j && k.scJ >= h.j) return h;
    return null;
  };
  // inside the drawn puddle ellipse (lateral radius PW + 0.8, length h.len)
  SC.inPuddle = k => {
    const S = SC.act; if (!S || k.scJ < 0) return false;
    const step = S.len / (M - 1);
    for (const h of S.hz) if (h.type === 'puddle') {
      const da = (k.scJ - h.j) * step / (h.len / 2); if (Math.abs(da) > 1) continue;
      const n = near(S, k.x, k.z), dl = n.d / (PW + 0.8); if (da * da + dl * dl <= 1) return true;
    }
    return false;
  };
  // AI: decide once per lap whether to take the trail, then follow it
  SC.aiTarget = (k, chance) => {
    const S = SC.act; if (!S) return null;
    const toA = along(k.idx, S.a) * SEG;
    if (toA > 0 && toA < 80 && k.scLap !== k.lap) { k.scLap = k.lap; k.scGo = Math.random() < chance; }
    if (!k.scGo) return null;
    if (along(k.idx, S.b) <= 0 && Math.abs(k.lat) < T.WALL - 2) { k.scGo = false; return null; }
    if (toA > 70) return null; // not there yet
    // missed the entrance and still on the road side well past it: give up instead of pushing into the wall
    if (toA < -45 && !k.scOut && !inGap(S, k.idx)) { k.scGo = false; return null; }
    // pressed against a solid stretch of barrier while still on the road: the entrance was missed, carry on by road
    // (also when it has been rubbing the barrier for ~2/3 s anywhere: it missed the opening)
    if (!k.scOut && k.lat * S.side > T.WALL - 1.3) { k.scWall = (k.scWall || 0) + 1; if (k.scWall > 40 || (toA < 0 && !inGap(S, k.idx))) { k.scWall = 0; k.scGo = false; return null; } } else k.scWall = 0;
    const n = near(S, k.x, k.z), step = S.len / M, look = Math.round((8 + Math.abs(k.speed) * 0.35) / step), j = Math.min(M - 1, n.j + look);
    let jump = false;
    for (const h of S.hz) { const a = h.type === 'puddle' ? h.j - Math.round(h.len / 2 / step) - 1 : h.j; const dm = (a - n.j) * step; if (dm > 2 && dm < 4 + Math.abs(k.speed) * 0.15) jump = true; }
    return { x: S.x[j], z: S.z[j], jump };
  };
  SC.path = () => SC.act;
  return SC;
}
