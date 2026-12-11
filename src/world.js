import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import * as T from './track.js';
import { clamp, lerp, smooth, rng, fbm2, noise3, TAU, canvas, tex } from './util.js';
import { polygonizeGen, sph, ell, cone, box, tor } from './sdf.js';
import { worldTextures, signTex, facadeTex, roofTex, awningTex } from './textures.js';
import { buildDog } from './kart.js';
import { furMesh, M } from './mats.js';
import { CHARS } from './dogs.js';
import { bakeMerge } from './merge.js';

function* run(gen) { let r; while (!(r = gen.next()).done) yield; return r.value; }
const { N, CX, CY, CZ, RX, RZ, TX, TZ, wi } = T;

export function* buildWorld(R, onStage = () => {}) {
  const scene = R.scene, X = worldTextures(), rand = rng(42);
  const W = { boxes: [], pads: [], anim: [], fur: [] };
  const add = (o, cast = true, recv = true) => { o.traverse(m => { if (m.isMesh) { m.castShadow = cast; m.receiveShadow = recv; } }); scene.add(o); return o; };

  // ---------------- spatial hash of the centre line ----------------
  const HS = 24, hash = new Map(), key = (a, b) => a * 4096 + b;
  for (let i = 0; i < N; i += 2) { const k = key(Math.floor(CX[i] / HS), Math.floor(CZ[i] / HS)); if (!hash.has(k)) hash.set(k, []); hash.get(k).push(i); }
  function nearest(x, z, maxR = 96) {
    const cx = Math.floor(x / HS), cz = Math.floor(z / HS), r = Math.ceil(maxR / HS); let bd = 1e18, bi = -1;
    for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) { const l = hash.get(key(cx + a, cz + b)); if (l) for (const i of l) { const d = (x - CX[i]) ** 2 + (z - CZ[i]) ** 2; if (d < bd) { bd = d; bi = i; } } }
    if (bi < 0) return { d: 1e9, i: 0 };
    for (let k = -2; k <= 2; k++) { const i = wi(bi + k), d = (x - CX[i]) ** 2 + (z - CZ[i]) ** 2; if (d < bd) { bd = d; bi = i; } }
    return { d: Math.sqrt(bd), i: bi };
  }
  W.nearest = nearest;

  // ---------------- water ----------------
  const river = new THREE.CatmullRomCurve3([[205, 620], [232, 380], [266, 146], [300, 74], [340, 34]].map(p => new THREE.Vector3(p[0], 0, p[1]))).getSpacedPoints(160);
  const lakes = [{ x: -335, z: 128, r: 64 }, { x: 352, z: 26, r: 34 }];
  const WATER_Y = -1.7;
  function waterDist(x, z) {
    let d = 1e9;
    if (x > 120 && x < 400 && z > -40 && z < 680) for (const p of river) d = Math.min(d, Math.hypot(x - p.x, z - p.z) - 15);
    for (const l of lakes) d = Math.min(d, Math.hypot(x - l.x, z - l.z) - l.r);
    return d;
  }
  const bedMask = (x, z) => { const dx = Math.max(Math.abs(x - 15) - 150, 0), dz = Math.max(Math.abs(z - 285) - 95, 0); return 1 - smooth(0, 30, Math.hypot(dx, dz)); };

  // ---------------- terrain ----------------
  onStage('지형 만드는 중');
  const TS = 2400, TRES = 240, TC = [130, 0];
  const natural = (x, z) => {
    const r = Math.hypot(x - 140, z + 10);
    let h = fbm2(x * 0.004, z * 0.004, 4) * 9 + 3;
    h += 18 * Math.exp(-((x - 420) ** 2 + (z + 290) ** 2) / (2 * 120 * 120));
    h += smooth(560, 1050, r) * (150 + fbm2(x * 0.003 + 9, z * 0.003, 4) * 120);
    return h;
  };
  const tg = new THREE.PlaneGeometry(TS, TS, TRES, TRES); tg.rotateX(-Math.PI / 2); tg.translate(TC[0], 0, TC[1]);
  const tp = tg.attributes.position, tcol = new Float32Array(tp.count * 3), heights = new Float32Array(tp.count);
  const c1 = new THREE.Color(), cGrassA = new THREE.Color('#4f8a33'), cGrassB = new THREE.Color('#79a53e'), cDry = new THREE.Color('#a59c5a'), cDirt = new THREE.Color('#8d7d63'), cSand = new THREE.Color('#d2c194'), cRock = new THREE.Color('#7d7a72'), cSnow = new THREE.Color('#f1f4f8'), cPave = new THREE.Color('#aaa39a'), cBed = new THREE.Color('#bccc9f');
  for (let v = 0; v < tp.count; v++) {
    if ((v & 4095) === 0) yield;
    const x = tp.getX(v), z = tp.getZ(v), nt = nearest(x, z, 120);
    let h = natural(x, z);
    const t = smooth(17, 80, nt.d);
    if (nt.d < 1e8) h = lerp(CY[nt.i] - 0.45, h, t);
    const wd = waterDist(x, z);
    h = Math.min(h, lerp(-4.2, h, smooth(-4, 22, wd)));
    const bm = bedMask(x, z); h = lerp(h, -0.45, bm);
    heights[v] = h; tp.setY(v, h);
    const n = fbm2(x * 0.02, z * 0.02, 3);
    c1.copy(cGrassA).lerp(cGrassB, clamp(0.5 + n, 0, 1)).lerp(cDry, clamp(fbm2(x * 0.006 + 3, z * 0.006, 2) * 1.5, 0, 0.45));
    if (nt.d < 26) c1.lerp(cDirt, 1 - smooth(16, 26, nt.d));
    if (wd < 8) c1.lerp(cSand, 1 - smooth(-2, 8, wd));
    const zn = T.ZONE[nt.i];
    if (zn === 3 && nt.d < 70) c1.lerp(cPave, (1 - smooth(40, 70, nt.d)) * 0.85);
    if (h > 45) c1.lerp(cRock, smooth(45, 80, h + n * 10));
    if (h > 120) c1.lerp(cSnow, smooth(120, 150, h + n * 20));
    c1.lerp(cBed, bm * 0.9);
    tcol[v * 3] = c1.r; tcol[v * 3 + 1] = c1.g; tcol[v * 3 + 2] = c1.b;
  }
  tg.setAttribute('color', new THREE.BufferAttribute(tcol, 3)); tg.computeVertexNormals();
  const uv = tg.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 300, uv.getY(i) * 300);
  const terrain = new THREE.Mesh(tg, new THREE.MeshStandardMaterial({ vertexColors: true, map: X.ground, normalMap: X.groundN, normalScale: new THREE.Vector2(0.7, 0.7), roughness: 1 }));
  terrain.receiveShadow = true; scene.add(terrain);
  const step = TS / TRES;
  function heightAt(x, z) {
    const fx = (x - TC[0] + TS / 2) / step, fz = (z - TC[1] + TS / 2) / step, ix = clamp(Math.floor(fx), 0, TRES - 1), iz = clamp(Math.floor(fz), 0, TRES - 1), ax = fx - ix, az = fz - iz;
    const h = (a, b) => heights[b * (TRES + 1) + a];
    return lerp(lerp(h(ix, iz), h(ix + 1, iz), ax), lerp(h(ix, iz + 1), h(ix + 1, iz + 1), ax), az);
  }
  W.heightAt = heightAt; W.waterDist = waterDist; W.terrain = terrain; W.terrainH = heights;
  yield;

  // ---------------- sweeps along the track ----------------
  function sweep(i0, len, sec, mat, { vrep = 10, uvAlong = false, uMax = 1, cast = false, recv = true } = {}) {
    const P = [], U = [], I = [], S = sec.length;
    let su = [0]; for (let k = 1; k < S; k++) su.push(su[k - 1] + Math.hypot(sec[k][0] - sec[k - 1][0], sec[k][1] - sec[k - 1][1]));
    const tot = su[S - 1] || 1;
    for (let k = 0; k <= len; k++) {
      const i = wi(i0 + k);
      for (let s = 0; s < S; s++) {
        const [l, dy] = sec[s];
        P.push(CX[i] + RX[i] * l, CY[i] + dy, CZ[i] + RZ[i] * l);
        const a = (su[s] / tot) * uMax, b = (k * T.SEG) / vrep;
        if (uvAlong) U.push(b, a); else U.push(a, b);
      }
      if (k < len) for (let s = 0; s < S - 1; s++) { const q = k * S + s; I.push(q, q + 1, q + S, q + 1, q + S + 1, q + S); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals();
    mat.side = THREE.DoubleSide;
    const m = new THREE.Mesh(g, mat); m.castShadow = cast; m.receiveShadow = recv; scene.add(m); return m;
  }
  const zoneRuns = z => T.runs(i => T.ZONE[i] === z);
  const R13 = T.ROAD + 1;

  // ---------------- road surfaces ----------------
  onStage('도로 포장 중');
  const nm = (n, s = 0.8) => ({ normalMap: n, normalScale: new THREE.Vector2(s, s) });
  const roadMats = {
    asphalt: new THREE.MeshStandardMaterial({ map: X.asphalt, ...nm(X.asphaltN, 0.6), roughness: 0.86 }),
    brick: new THREE.MeshStandardMaterial({ map: X.brick, ...nm(X.brickN, 1), roughness: 0.8 }),
    planks: new THREE.MeshStandardMaterial({ map: X.planks, ...nm(X.planksN, 1), roughness: 0.75 }),
    mat: new THREE.MeshStandardMaterial({ map: X.mat, roughness: 0.6 }),
  };
  const surf = z => (z === 3 ? 'brick' : z === 4 ? 'planks' : z === 5 ? 'mat' : 'asphalt');
  X.brick.repeat.set(3, 1); X.brickN.repeat.set(3, 1);
  for (let z = 0; z < 7; z++) for (const [s, l] of zoneRuns(z)) sweep(s, l, [[R13, 0.06], [-R13, 0.06]], roadMats[surf(z)], { vrep: surf(z) === 'planks' ? 14 : surf(z) === 'brick' ? 8.7 : 26 });
  const gravel = new THREE.MeshStandardMaterial({ map: X.gravel, ...nm(X.gravelN, 1), roughness: 1 });
  X.gravel.repeat.set(2, 1);
  for (const sd of [-1, 1]) sweep(0, N, [[sd > 0 ? R13 : -18, sd > 0 ? 0.05 : -0.42], [sd > 0 ? 18 : -R13, sd > 0 ? -0.42 : 0.05]], gravel, { vrep: 6 });
  // kerbs on the corners
  const kerbMat = new THREE.MeshStandardMaterial({ map: X.kerb, roughness: 0.55 });
  for (const [s, l] of T.runs(i => Math.abs(T.CURV[i]) > 0.2 && T.ZONE[i] !== 4)) {
    if (l < 12) continue;
    for (const sd of [-1, 1]) sweep(s, l, sd > 0 ? [[R13 - 2.2, 0.075], [R13 - 0.6, 0.16], [R13 + 0.4, 0.07]] : [[-R13 - 0.4, 0.07], [-R13 + 0.6, 0.16], [-R13 + 2.2, 0.075]], kerbMat, { vrep: 5 });
  }
  yield;

  // Instanced props are split into spatial chunks so the camera and the shadow camera can cull them;
  // chunks of small things (maxD) are also hidden beyond a distance from the camera.
  W.cull = []; const mI = new THREE.Matrix4();
  const inst = (geo, mat, pts, { cast = true, recv = true, colors, cell = 1e5, maxD = 0 } = {}) => {
    const q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(), cc = new THREE.Color();
    const cells = new Map(); pts.forEach((o, k) => { const key = Math.floor(o.x / cell) + ',' + Math.floor(o.z / cell); if (!cells.has(key)) cells.set(key, []); cells.get(key).push(k); });
    const grp = new THREE.Group(); grp.userData.chunks = [];
    for (const ks of cells.values()) {
      const im = new THREE.InstancedMesh(geo, mat, ks.length); let cx = 0, cz = 0;
      ks.forEach((k, j) => { const o = pts[k]; p.set(o.x, o.y, o.z); e.set(o.rx || 0, o.ry || 0, o.rz || 0); q.setFromEuler(e); s.set(o.s, o.sy || o.s, o.s); mI.compose(p, q, s); im.setMatrixAt(j, mI); if (colors) im.setColorAt(j, cc.set(colors(k, o))); cx += o.x; cz += o.z; });
      im.computeBoundingSphere(); im.castShadow = cast; im.receiveShadow = recv; im.userData.max = ks.length; grp.add(im); grp.userData.chunks.push(im);
      if (maxD && cell < 1e4) W.cull.push({ m: im, x: cx / ks.length, z: cz / ks.length, d: maxD });
    }
    grp.castShadowDefault = cast; scene.add(grp); return grp;
  };

  // ---------------- barriers ----------------
  onStage('가드레일 세우는 중');
  const concrete = new THREE.MeshStandardMaterial({ map: X.concrete, ...nm(X.concreteN, 0.8), roughness: 0.92 });
  const adMat = new THREE.MeshStandardMaterial({ map: X.ads, roughness: 0.5, emissive: '#ffffff', emissiveMap: X.ads, emissiveIntensity: 0.08 });
  X.ads.repeat.set(1, 1);
  const wood = new THREE.MeshStandardMaterial({ color: '#9a6b43', map: X.planks, roughness: 0.8 });
  const redSteel = new THREE.MeshStandardMaterial({ color: '#c8362e', metalness: 0.6, roughness: 0.38 });
  const stoneMat = new THREE.MeshStandardMaterial({ map: X.stone, roughness: 0.9 });
  const BW = T.WALL + 0.8;
  const adsR = X.ads.clone(); adsR.repeat.set(-1, 1); adsR.needsUpdate = true;
  const adMatR = new THREE.MeshStandardMaterial({ map: adsR, roughness: 0.5, emissive: '#ffffff', emissiveMap: adsR, emissiveIntensity: 0.08 });
  for (const [s, l] of zoneRuns(0)) for (const sd of [-1, 1]) {
    sweep(s, l, [[sd * BW, -0.5], [sd * BW, 1.5]], sd > 0 ? adMatR : adMat, { uvAlong: true, vrep: 64, recv: false });
    sweep(s, l, [[sd * BW, 1.5], [sd * (BW + 0.6), 1.5], [sd * (BW + 0.6), -0.6]], concrete, { vrep: 8, cast: true });
  }
  // fences (park, lake)
  const postG = new THREE.BoxGeometry(0.28, 1.7, 0.28); postG.translate(0, 0.85, 0);
  const posts = [];
  for (const z of [1, 6]) for (const [s, l] of zoneRuns(z)) for (const sd of [-1, 1]) {
    for (let k = 0; k <= l; k += Math.round(3.4 / T.SEG)) { const i = wi(s + k); posts.push([CX[i] + RX[i] * sd * BW, CY[i], CZ[i] + RZ[i] * sd * BW]); }
    for (const y of [0.6, 1.25]) sweep(s, l, [[sd * BW, y], [sd * BW, y + 0.28]], new THREE.MeshStandardMaterial({ color: '#b58556', map: X.planks, roughness: 0.8, side: THREE.DoubleSide }), { vrep: 6, cast: true });
  }
  const postIM = new THREE.InstancedMesh(postG, wood, posts.length); const m4 = new THREE.Matrix4();
  posts.forEach((p, k) => { m4.makeTranslation(p[0], p[1], p[2]); postIM.setMatrixAt(k, m4); }); add(postIM);
  // tyre walls (hill)
  {
    // a stack of three tyres as one lathe (bulges and seams), far fewer triangles than three tori
    const prof = [[0.4, 0]]; for (let t = 0; t < 3; t++) { const y = t * 0.55; prof.push([0.8, y + 0.04], [0.89, y + 0.27], [0.8, y + 0.5], [0.72, y + 0.55]); } prof.push([0.4, 1.65]);
    const tyre = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 11);
    const list = [];
    for (const [s, l] of zoneRuns(2)) for (const sd of [-1, 1]) for (let k = 0; k <= l; k += Math.round(1.7 / T.SEG)) { const i = wi(s + k); list.push([CX[i] + RX[i] * sd * (BW + 0.3), CY[i] - 0.1, CZ[i] + RZ[i] * sd * (BW + 0.3)]); }
    W.veg = W.veg || []; W.veg.push(inst(tyre, new THREE.MeshStandardMaterial({ roughness: 0.75 }), list.map(p => ({ x: p[0], y: p[1], z: p[2], s: 1 })), { cell: 220, maxD: 320, colors: k => (k % 4 < 2 ? '#e8e6e1' : '#d23a2e') }));
  }
  // stone walls + lamps (town)
  const lampPts = [];
  for (const [s, l] of zoneRuns(3)) for (const sd of [-1, 1]) {
    sweep(s, l, [[sd * BW, -0.4], [sd * BW, 1.0], [sd * (BW + 0.9), 1.0], [sd * (BW + 0.9), -0.4]], stoneMat, { vrep: 6, cast: true, uMax: 0.5 });
    for (let k = 10; k < l; k += Math.round(26 / T.SEG)) { const i = wi(s + k); lampPts.push([CX[i] + RX[i] * sd * (BW + 2), CY[i], CZ[i] + RZ[i] * sd * (BW + 2), sd]); }
  }
  // bridge railings + deck
  for (const [s, l] of zoneRuns(4)) {
    sweep(s, l, [[-BW - 0.4, 0.06], [-BW - 0.4, -1.6], [BW + 0.4, -1.6], [BW + 0.4, 0.06]], concrete, { vrep: 8, cast: true });
    for (const sd of [-1, 1]) {
      for (const y of [0.55, 1.05, 1.5]) sweep(s, l, [[sd * BW, y], [sd * BW, y + 0.12], [sd * (BW + 0.12), y + 0.12]], redSteel, { vrep: 10, cast: true });
      const pp = []; for (let k = 0; k <= l; k += Math.round(2.6 / T.SEG)) { const i = wi(s + k); pp.push([CX[i] + RX[i] * sd * BW, CY[i], CZ[i] + RZ[i] * sd * BW]); }
      const im = new THREE.InstancedMesh(new THREE.BoxGeometry(0.16, 1.62, 0.16).translate(0, 0.81, 0), redSteel, pp.length); pp.forEach((p, k) => { m4.makeTranslation(...p); im.setMatrixAt(k, m4); }); add(im);
    }
    // piers + arches
    for (let k = 10; k < l; k += Math.round(24 / T.SEG)) for (const sd of [-1, 1]) {
      const i = wi(s + k), x = CX[i] + RX[i] * sd * 12, z = CZ[i] + RZ[i] * sd * 12, top = CY[i] - 1.6, bot = heightAt(x, z) - 1;
      if (top - bot > 0.8) { const p = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.7, top - bot, 16), concrete); p.position.set(x, (top + bot) / 2, z); add(p); }
    }
    const b0 = T.BRIDGE - 55, b1 = T.BRIDGE + 55;
    for (const sd of [-1, 1]) {
      const pts = []; for (let k = 0; k <= 24; k++) { const f = k / 24, i = b0 + (b1 - b0) * f, [x, y, z] = T.at(i, sd * (BW + 0.8)); pts.push(new THREE.Vector3(x, y + Math.sin(f * Math.PI) * 15 + 0.5, z)); }
      add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 0.55, 10), redSteel));
      for (let k = 3; k < 22; k += 2) { const p = pts[k], [x, y, z] = T.at(b0 + (b1 - b0) * k / 24, sd * (BW + 0.8)); const hgt = p.y - y; const c = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, hgt, 6), M.darkMetal); c.position.set(x, y + hgt / 2, z); add(c); }
    }
    for (let k = 6; k < 19; k += 3) { const f = k / 24, i = b0 + (b1 - b0) * f, [x, y, z] = T.at(i, 0); const beam = new THREE.Mesh(new THREE.BoxGeometry((BW + 0.8) * 2, 0.4, 0.5), redSteel); beam.position.set(x, y + Math.sin(f * Math.PI) * 15 + 0.5, z); { const ii = wi(Math.round(i)); beam.rotation.y = Math.atan2(-RZ[ii], RX[ii]); } add(beam); }
  }
  yield;

  // ---------------- water surfaces ----------------
  const waterMat = new THREE.MeshStandardMaterial({ color: '#1d5f73', roughness: 0.12, metalness: 0.1, normalMap: X.water, normalScale: new THREE.Vector2(0.5, 0.5), transparent: true, opacity: 0.93, envMapIntensity: 0.55 });
  X.water.repeat.set(8, 8);
  {
    const P = [], I = [], U = [];
    for (let k = 0; k < river.length; k++) {
      const a = river[Math.max(k - 1, 0)], b = river[Math.min(k + 1, river.length - 1)], dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz), nx = -dz / l, nz = dx / l, p = river[k];
      P.push(p.x + nx * 22, WATER_Y, p.z + nz * 22, p.x - nx * 22, WATER_Y, p.z - nz * 22); U.push(0, k * 0.15, 1, k * 0.15);
      if (k < river.length - 1) { const q = k * 2; I.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals();
    if (g.attributes.normal.getY(0) < 0) { const ix = g.index.array; for (let t = 0; t < ix.length; t += 3) { const s = ix[t + 1]; ix[t + 1] = ix[t + 2]; ix[t + 2] = s; } g.computeVertexNormals(); }
    const m = new THREE.Mesh(g, waterMat); m.receiveShadow = true; scene.add(m);
    for (const l of lakes) { const c = new THREE.Mesh(new THREE.CircleGeometry(l.r + 14, 64).rotateX(-Math.PI / 2), waterMat); c.position.set(l.x, WATER_Y, l.z); c.receiveShadow = true; scene.add(c); }
  }
  W.anim.push((dt, t) => { X.water.offset.set(t * 0.012, t * 0.02); });
  yield;

  // ---------------- vegetation & props helpers ----------------
  const POD = T.at(185, BW + 22);
  const nearPod = (x, z) => Math.hypot(x - POD[0], z - POD[2]) < 30;
  const free = (x, z, minD = 26, waterMin = 6) => { if (nearPod(x, z)) return false; const nt = nearest(x, z, 60); return nt.d > minD && waterDist(x, z) > waterMin && bedMask(x, z) < 0.05; };
  const scatterIn = (n, fx, fz, ok) => { const out = []; let tries = 0; while (out.length < n && tries++ < n * 60) { const x = fx(), z = fz(); if (ok(x, z)) out.push([x, z]); } return out; };

  // ---------------- trees ----------------
  onStage('나무 심는 중');
  const leafMat = new THREE.MeshStandardMaterial({ map: X.leaves, alphaTest: 0.45, side: THREE.DoubleSide, vertexColors: true, roughness: 0.85 });
  const barkMat = new THREE.MeshStandardMaterial({ map: X.bark, roughness: 0.95 });
  function treeGeos(kind, seed) {
    const r = rng(seed), trunks = [], cards = [];
    const H = kind === 'willow' ? 7 : 6.5;
    trunks.push(new THREE.CylinderGeometry(0.32, 0.62, H, 9).translate(0, H / 2, 0));
    const clusters = [[0, H + 2.4, 0, 3.4]];
    for (let b = 0; b < 4; b++) {
      const a = (b / 4) * TAU + r(), y0 = H * (0.55 + r() * 0.3), len = 2.6 + r() * 1.2, ex = Math.cos(a) * len, ez = Math.sin(a) * len, ey = y0 + len * 0.7;
      const c = new THREE.CylinderGeometry(0.12, 0.24, len * 1.25, 6); c.translate(0, len * 0.62, 0); c.rotateZ(-0.9); c.rotateY(-a); c.translate(0, y0, 0); trunks.push(c);
      clusters.push([ex, ey, ez, 2.2 + r()]);
    }
    for (const [cx, cy, cz, cr] of clusters) {
      const n = Math.round(cr * 9);
      for (let k = 0; k < n; k++) {
        const pl = new THREE.PlaneGeometry(2.6, 2.6);
        const d = new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize();
        pl.lookAt(d); const off = d.clone().multiplyScalar(cr * (0.35 + r() * 0.6));
        pl.translate(cx + off.x, cy + off.y * (kind === 'willow' ? 1.4 : 0.9) - (kind === 'willow' ? 1 : 0), cz + off.z);
        const pa = pl.attributes.position, na = pl.attributes.normal, colA = new Float32Array(pa.count * 3);
        for (let v = 0; v < pa.count; v++) {
          const nx = pa.getX(v), ny = pa.getY(v) - H - 1, nz = pa.getZ(v), l = Math.hypot(nx, ny, nz) || 1; na.setXYZ(v, nx / l, ny / l, nz / l);
          const sh = clamp(0.55 + (pa.getY(v) - H) * 0.08 + ny / l * 0.15, 0.45, 1.1); colA[v * 3] = sh; colA[v * 3 + 1] = sh; colA[v * 3 + 2] = sh * 0.95;
        }
        pl.setAttribute('color', new THREE.BufferAttribute(colA, 3)); cards.push(pl);
      }
    }
    return [mergeGeometries(trunks), mergeGeometries(cards)];
  }
  function pineGeos(seed) {
    const r = rng(seed), parts = [];
    const tr = new THREE.CylinderGeometry(0.25, 0.5, 4, 8).translate(0, 2, 0);
    for (let k = 0; k < 6; k++) {
      const rad = 3.6 - k * 0.52, h = 3.4, y = 2.6 + k * 1.75;
      const c = new THREE.ConeGeometry(rad, h, 12, 2, true); const pa = c.attributes.position;
      for (let v = 0; v < pa.count; v++) { if (pa.getY(v) < -h / 2 + 0.01) { const j = 0.75 + r() * 0.5; pa.setX(v, pa.getX(v) * j); pa.setZ(v, pa.getZ(v) * j); pa.setY(v, pa.getY(v) - r() * 0.5); } }
      c.translate(0, y + h / 2, 0); c.computeVertexNormals();
      const colA = new Float32Array(pa.count * 3); for (let v = 0; v < pa.count; v++) { const s = 0.55 + (pa.getY(v) - y) / h * 0.4; colA[v * 3] = 0.16 * s; colA[v * 3 + 1] = 0.36 * s; colA[v * 3 + 2] = 0.2 * s; }
      c.setAttribute('color', new THREE.BufferAttribute(colA, 3)); c.deleteAttribute('uv'); parts.push(c);
    }
    tr.deleteAttribute('uv');
    return [tr, mergeGeometries(parts)];
  }
  const treeKinds = [treeGeos('round', 1), treeGeos('round', 7), treeGeos('willow', 3)];
  const pine = pineGeos(5);
  const pineMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true });
  const zoneNear = (x, z, zs, maxD = 140) => { const nt = nearest(x, z, maxD); return nt.d < maxD && zs.includes(T.ZONE[nt.i]); };
  const treeSpots = [[], [], []], pineSpots = [];
  const RR = () => (rand() - 0.5) * 1500 + 130, RZ2 = () => (rand() - 0.5) * 1300 + 10;
  for (const [x, z] of scatterIn(520, RR, RZ2, (x, z) => free(x, z, 28) && heightAt(x, z) < 40)) {
    const y = heightAt(x, z) - 0.2, s = 0.8 + rand() * 0.7, ry = rand() * TAU;
    if (zoneNear(x, z, [2], 160) || (heightAt(x, z) > 16 && rand() < 0.7)) pineSpots.push({ x, y, z, s, ry });
    else if (zoneNear(x, z, [6], 130) && rand() < 0.6) treeSpots[2].push({ x, y, z, s, ry });
    else if (!zoneNear(x, z, [3, 5], 120)) treeSpots[rand() < 0.5 ? 0 : 1].push({ x, y, z, s, ry });
  }
  W.veg = W.veg || [];
  treeKinds.forEach(([tr, lf], k) => { if (!treeSpots[k].length) return; W.veg.push(inst(tr, barkMat, treeSpots[k], { cell: 450 })); W.veg.push(inst(lf, leafMat, treeSpots[k], { cell: 450, colors: () => ['#ffffff', '#e8ffd8', '#fff3cf'][k] })); });
  W.veg.push(inst(pine[0], barkMat, pineSpots, { cell: 450 }), inst(pine[1], pineMat, pineSpots, { cell: 450 }));
  yield;

  // ---------------- rocks ----------------
  const rockGeo = (() => { const g = new THREE.IcosahedronGeometry(1, 3), p = g.attributes.position, colA = new Float32Array(p.count * 3); for (let v = 0; v < p.count; v++) { const x = p.getX(v), y = p.getY(v), z = p.getZ(v), n = 1 + 0.28 * noise3(x * 1.6, y * 1.6, z * 1.6) + 0.1 * noise3(x * 5, y * 5, z * 5); p.setXYZ(v, x * n, y * n * 0.7, z * n); const m = y > 0.5 ? 0.6 : 0; colA[v * 3] = lerp(0.5, 0.36, m); colA[v * 3 + 1] = lerp(0.49, 0.5, m); colA[v * 3 + 2] = lerp(0.46, 0.28, m); } g.setAttribute('color', new THREE.BufferAttribute(colA, 3)); g.computeVertexNormals(); return g; })();
  const rocks = scatterIn(150, RR, RZ2, (x, z) => free(x, z, 24, -3)).map(([x, z]) => ({ x, y: heightAt(x, z) - 0.3, z, s: 1 + rand() * 3.5, ry: rand() * TAU }));
  W.veg.push(inst(rockGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, map: X.concrete }), rocks, { cell: 450 }));

  // ---------------- flowers ----------------
  {
    const head = new THREE.IcosahedronGeometry(0.22, 0); head.scale(1, 0.45, 1); head.translate(0, 0.62, 0);
    const stem = new THREE.CylinderGeometry(0.025, 0.03, 0.6, 4); stem.translate(0, 0.3, 0);
    const spots = scatterIn(1800, RR, RZ2, (x, z) => { const nt = nearest(x, z, 60); return nt.d > 19 && nt.d < 55 && [0, 1, 6].includes(T.ZONE[nt.i]) && waterDist(x, z) > 3 && Math.hypot(x - POD[0], z - POD[2]) > 6; }).map(([x, z]) => ({ x, y: heightAt(x, z), z, s: 0.8 + rand() * 0.8 }));
    const pal = ['#ffffff', '#ffd23f', '#ff6f91', '#c084fc', '#ff8a3d', '#7dd3fc'];
    inst(stem, new THREE.MeshStandardMaterial({ color: '#4f8a33' }), spots, { cast: false, recv: false, cell: 110, maxD: 170 });
    inst(head, new THREE.MeshStandardMaterial({ roughness: 0.7 }), spots, { cast: false, recv: false, cell: 110, maxD: 170, colors: k => pal[k % pal.length] });
  }
  yield;

  // ---------------- roadside life: bushes, hay bales, picnics, party balloons ----------------
  {
    const r = rng(99), cards = [];
    for (let k = 0; k < 16; k++) { const pl = new THREE.PlaneGeometry(1.9, 1.9), d = new THREE.Vector3(r() - 0.5, r() * 0.8, r() - 0.5).normalize(); pl.lookAt(d); const o = d.clone().multiplyScalar(0.7 + r() * 0.5); pl.translate(o.x * 1.2, 0.9 + o.y * 0.8, o.z * 1.2);
      const pa = pl.attributes.position, na = pl.attributes.normal, col = new Float32Array(pa.count * 3); for (let v = 0; v < pa.count; v++) { const nx = pa.getX(v), ny = pa.getY(v) - 0.3, nz = pa.getZ(v), l = Math.hypot(nx, ny, nz) || 1; na.setXYZ(v, nx / l, ny / l, nz / l); const sh = clamp(0.55 + pa.getY(v) * 0.22, 0.45, 1.05); col[v * 3] = sh; col[v * 3 + 1] = sh; col[v * 3 + 2] = sh * 0.9; } pl.setAttribute('color', new THREE.BufferAttribute(col, 3)); cards.push(pl); }
    const bushG = mergeGeometries(cards);
    const bushes = scatterIn(700, RR, RZ2, (x, z) => { const nt = nearest(x, z, 50); return nt.d > 20.5 && nt.d < 34 && [0, 1, 2, 6].includes(T.ZONE[nt.i]) && waterDist(x, z) > 2 && !nearPod(x, z); }).map(([x, z]) => ({ x, y: heightAt(x, z) - 0.2, z, s: 0.8 + rand() * 0.9, ry: rand() * TAU }));
    W.veg.push(inst(bushG, leafMat, bushes, { cell: 180, maxD: 260, colors: k => ['#e9ffd9', '#ffffff', '#fff1c4', '#ffd9e6'][k % 4] }));
    // hay bales on the hill
    const hayTex = tex(canvas(128, 64, g => { g.fillStyle = '#d8b25a'; g.fillRect(0, 0, 128, 64); for (let k = 0; k < 300; k++) { g.strokeStyle = `rgba(${120 + r() * 80 | 0},${90 + r() * 60 | 0},30,.5)`; g.beginPath(); const x = r() * 128, y = r() * 64; g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 20, y + (r() - 0.5) * 6); g.stroke(); } }));
    const hays = scatterIn(36, RR, RZ2, (x, z) => { const nt = nearest(x, z, 60); return nt.d > 22 && nt.d < 50 && T.ZONE[nt.i] === 2; }).map(([x, z]) => ({ x, y: heightAt(x, z) + 1.1, z, s: 1, rz: Math.PI / 2, ry: rand() * TAU }));
    W.veg.push(inst(new THREE.CylinderGeometry(1.3, 1.3, 2, 14), new THREE.MeshStandardMaterial({ map: hayTex, roughness: 1 }), hays));
    // picnic blankets with a parasol
    const check = tex(canvas(64, 64, g => { for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { g.fillStyle = (x + y) % 2 ? '#e8453c' : '#fff6e8'; g.fillRect(x * 8, y * 8, 8, 8); } }));
    for (const [i, sd] of [[350, 1], [480, -1], [2010, 1], [2170, -1], [2260, 1]]) {
      const [x, , z] = T.at(i, sd * 27), y = heightAt(x, z), g = new THREE.Group();
      const bl = new THREE.Mesh(new THREE.PlaneGeometry(4, 3).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: check, roughness: 0.95 })); bl.position.y = 0.06; g.add(bl);
      const bk = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.6, 0.6), new THREE.MeshStandardMaterial({ map: hayTex, roughness: 1 })); bk.position.set(0.9, 0.3, 0.4); g.add(bk);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 3, 6), M.chrome); pole.position.set(-1.3, 1.5, -0.6); g.add(pole);
      const um = new THREE.Mesh(new THREE.ConeGeometry(2.2, 0.9, 12, 1, true), new THREE.MeshStandardMaterial({ map: tex(canvas(64, 8, gg => { for (let k = 0; k < 8; k++) { gg.fillStyle = k % 2 ? '#ffffff' : ['#35d6a0', '#4cc9ff', '#ff6f91'][i % 3]; gg.fillRect(k * 8, 0, 8, 8); } })), side: THREE.DoubleSide, roughness: 0.7 })); um.position.set(-1.3, 3, -0.6); g.add(um);
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 10), new THREE.MeshStandardMaterial({ color: '#d4ec3a', roughness: 0.9 })); ball.position.set(-0.6, 0.3, 0.9); g.add(ball);
      g.position.set(x, y, z); g.rotation.y = rand() * TAU; add(g);
    }
    // party balloons tied to the fences
    const bal = []; for (let i = 20; i < N; i += 36) { const zn = T.ZONE[i]; if (zn === 4 || zn === 5 || zn === 3) continue; for (const sd of [-1, 1]) { if ((i / 36 | 0) % 2 === (sd > 0 ? 0 : 1)) continue; const [x, y, z] = T.at(i, sd * (BW + 0.6)); for (let k = 0; k < 3; k++) bal.push({ x: x + (k - 1) * 0.35, y: y + 3.1 + (k % 2) * 0.45, z: z + (k - 1) * 0.2, s: 0.42, sy: 0.5, c: k + i }); } }
    const balIM = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 8), new THREE.MeshStandardMaterial({ roughness: 0.3 }), bal.length); { const cc = new THREE.Color(); bal.forEach((o, k) => balIM.setColorAt(k, cc.set(['#ff6f91', '#ffd23f', '#4cc9ff', '#35d6a0', '#c084fc'][o.c % 5]))); } balIM.frustumCulled = false; scene.add(balIM);
    const strings = bal.map(o => ({ x: o.x, y: o.y - 1.6, z: o.z, s: 1 }));
    inst(new THREE.CylinderGeometry(0.015, 0.015, 2.2, 3).translate(0, 0.4, 0), new THREE.MeshBasicMaterial({ color: '#ffffff' }), strings, { cast: false, recv: false, cell: 220, maxD: 260 });
    // only the balloons near the camera bob; the rest keep their last pose
    { const q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), sc = new THREE.Vector3(); let first = true; W.anim.push((dt, t) => { if (!first && (t * 30 | 0) % 2) return; const cam = R.camera.position; bal.forEach((o, k) => { if (!first && Math.abs(o.x - cam.x) + Math.abs(o.z - cam.z) > 160) return; p.set(o.x + Math.sin(t * 1.3 + k) * 0.12, o.y + Math.sin(t * 1.7 + k * 0.7) * 0.1, o.z); e.set(0, 0, Math.sin(t + k) * 0.1); q.setFromEuler(e); sc.set(o.s, o.sy, o.s); m4.compose(p, q, sc); balIM.setMatrixAt(k, m4); }); first = false; balIM.instanceMatrix.needsUpdate = true; }); }
  }

  // ---------------- grass ----------------
  onStage('잔디 깎는 중');
  {
    const bl = new THREE.PlaneGeometry(0.14, 1, 1, 3); bl.translate(0, 0.5, 0);
    const pa = bl.attributes.position, colA = new Float32Array(pa.count * 3);
    for (let v = 0; v < pa.count; v++) { const y = pa.getY(v); pa.setX(v, pa.getX(v) * (1 - y * 0.85)); const s = 0.45 + y * 0.65; colA[v * 3] = 0.32 * s; colA[v * 3 + 1] = 0.55 * s; colA[v * 3 + 2] = 0.2 * s; }
    bl.setAttribute('color', new THREE.BufferAttribute(colA, 3));
    const U = { uTime: { value: 0 } };
    const gm = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.9 });
    gm.onBeforeCompile = s => { s.uniforms.uTime = U.uTime; s.vertexShader = 'uniform float uTime;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec4 wp0 = instanceMatrix * vec4(0.0,0.0,0.0,1.0); float hh = position.y;
      float wv = sin(uTime*1.6 + wp0.x*0.12 + wp0.z*0.09)*0.22 + sin(uTime*3.3 + wp0.x*0.5)*0.06;
      transformed.x += wv*hh*hh; transformed.z += wv*0.6*hh*hh;`); };
    const MAXG = 70000, list = [];
    let tries = 0;
    while (list.length < MAXG && tries++ < MAXG * 4) {
      const i = (rand() * N) | 0, sd = rand() < 0.5 ? -1 : 1, lat = sd * (19.5 + Math.pow(rand(), 1.6) * 60), [x, , z] = T.at(i, lat + (rand() - 0.5) * 2);
      const zn = T.ZONE[i]; if (zn === 3 || zn === 5 || zn === 4) continue;
      if (waterDist(x, z) < 2 || bedMask(x, z) > 0.05 || nearest(x, z, 30).d < 19 || Math.hypot(x - POD[0], z - POD[2]) < 7) continue;
      list.push({ x, y: heightAt(x, z) - 0.05, z, s: 0.7 + rand() * 0.6, sy: 0.6 + rand() * 0.9, ry: rand() * TAU });
    }
    const grass = inst(bl, gm, list, { cast: false, recv: false, cell: 95, maxD: 150, colors: () => { const v = rand(); return new THREE.Color().setRGB(0.85 + v * 0.3, 0.9 + v * 0.2, 0.7 + v * 0.3); } });
    W.grass = grass; W.grassMax = list.length;
    W.anim.push((dt, t) => { U.uTime.value = t; });
  }
  yield;

  // ---------------- start gantry, grid, stadium ----------------
  onStage('관중석 짓는 중');
  const glass = new THREE.MeshPhysicalMaterial({ color: '#9cc7e0', roughness: 0.05, metalness: 0.2, transmission: 0, transparent: true, opacity: 0.55 });
  {
    const g = new THREE.Group(), h0 = T.heading(0);
    const pillar = new THREE.BoxGeometry(1.6, 11, 1.6).translate(0, 5.5, 0);
    for (const sd of [-1, 1]) { const p = new THREE.Mesh(pillar, new THREE.MeshStandardMaterial({ color: '#241b2f', roughness: 0.4, metalness: 0.4 })); p.position.x = sd * (BW + 1); g.add(p); }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(2 * BW + 3.6, 3.2, 1.4), new THREE.MeshStandardMaterial({ color: '#241b2f', roughness: 0.4, metalness: 0.5 })); beam.position.y = 10.4; g.add(beam);
    const sign = signTex('나르 그랑프리', '#f2b630', '#241b2f', 1024, 128, 92);
    for (const z of [0.72, -0.72]) { const b = new THREE.Mesh(new THREE.PlaneGeometry(22, 2.6), new THREE.MeshStandardMaterial({ map: sign, emissive: '#ffffff', emissiveMap: sign, emissiveIntensity: 0.6, roughness: 0.4 })); b.position.set(-4, 10.4, z); if (z < 0) b.rotation.y = Math.PI; g.add(b); }
    W.lights = [];
    for (let k = 0; k < 3; k++) { const l = new THREE.Mesh(new THREE.SphereGeometry(0.75, 20, 14), new THREE.MeshStandardMaterial({ color: '#330a0a', emissive: '#ff2020', emissiveIntensity: 0 })); l.position.set(10 + k * 2.1, 10.4, 0.9); l.scale.z = 0.5; g.add(l); W.lights.push(l); }
    g.position.set(CX[0], CY[0], CZ[0]); g.rotation.y = h0 + Math.PI; add(g);
    const line = new THREE.Mesh(new THREE.PlaneGeometry(2 * R13, 2.4), new THREE.MeshStandardMaterial({ map: tex(canvas(260, 24, (c) => { for (let x = 0; x < 26; x++) for (let y = 0; y < 2; y++) { c.fillStyle = (x + y) % 2 ? '#111' : '#f4f4f4'; c.fillRect(x * 10, y * 12, 10, 12); } })), roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -1 }));
    line.rotation.x = -Math.PI / 2; const lg = new THREE.Group(); lg.add(line); line.position.y = 0.08; lg.position.set(CX[0], CY[0], CZ[0]); lg.rotation.y = h0; scene.add(lg);
    // grid boxes
    const slot = new THREE.MeshBasicMaterial({ color: '#f4f4f4', transparent: true, opacity: 0.85 });
    for (let gi = 0; gi < 8; gi++) { const back = 10 + gi * 7.5, lat = gi % 2 ? 4.5 : -4.5, fi = N - back / T.SEG, [x, y, z] = T.at(fi + 2.2 / T.SEG, lat); const s = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 0.3), slot); s.rotation.x = -Math.PI / 2; const sg = new THREE.Group(); sg.add(s); s.position.y = 0.08; sg.position.set(x, y, z); sg.rotation.y = T.heading(wi(Math.round(fi))); scene.add(sg); }
  }
  // grandstand on the outside of the main straight
  {
    const i0 = wi(N - 40), len = 230;
    const stand = new THREE.Group();
    const seatCols = ['#f2b630', '#35d6a0', '#ff6f91', '#2f6fe0'];
    for (let r = 0; r < 9; r++) sweep(i0, len, [[-(BW + 6 + r * 1.6), 0.6 + r * 1.05], [-(BW + 7.6 + r * 1.6), 0.6 + r * 1.05], [-(BW + 7.6 + r * 1.6), 1.65 + r * 1.05]], new THREE.MeshStandardMaterial({ color: seatCols[r % 4], roughness: 0.6 }), { vrep: 20, cast: true });
    sweep(i0, len, [[-(BW + 6), 0.6], [-(BW + 6), -1], [-(BW + 22), -1], [-(BW + 22), 10.5]], concrete, { vrep: 10, cast: true });
    sweep(i0, len, [[-(BW + 4), 15.5], [-(BW + 24), 17.5]], new THREE.MeshStandardMaterial({ color: '#f4f2ee', roughness: 0.5, side: THREE.DoubleSide }), { vrep: 30, cast: true });
    for (let k = 0; k <= len; k += 26) { const [x, y, z] = T.at(i0 + k, -(BW + 22)); const p = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 17.5, 8), M.chrome); p.position.set(x, y + 8.4, z); add(p); }
    // crowd
    const fan = mergeGeometries([new THREE.CapsuleGeometry(0.34, 0.5, 1, 6).translate(0, 0.55, 0), new THREE.IcosahedronGeometry(0.33, 0).translate(0, 1.25, 0.05), new THREE.IcosahedronGeometry(0.13, 0).translate(-0.22, 1.5, 0), new THREE.IcosahedronGeometry(0.13, 0).translate(0.22, 1.5, 0)].map(g => { g.deleteAttribute('uv'); return g.index ? g.toNonIndexed() : g; }));
    const pts = [], fc = ['#c8a885', '#d9813b', '#f2f0ea', '#231f1f', '#e39a4c', '#7a4423', '#fbf9f3', '#c98a4b', '#a39687'];
    for (let r = 0; r < 9; r++) for (let k = 0; k <= len; k += 2) { if (rand() < 0.18) continue; const [x, y, z] = T.at(i0 + k + rand(), -(BW + 6.9 + r * 1.6)); pts.push({ x, y: y + 1.65 + r * 1.05, z, s: 0.9 + rand() * 0.25, ry: T.heading(wi(i0 + k)) - Math.PI / 2 }); }
    const U = { uTime: { value: 0 }, uCheer: { value: 0.3 } };
    const fm = new THREE.MeshStandardMaterial({ roughness: 0.8 });
    fm.onBeforeCompile = s => { Object.assign(s.uniforms, U); s.vertexShader = 'uniform float uTime;uniform float uCheer;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n float ph=float(gl_InstanceID)*1.37; transformed.y += abs(sin(uTime*(5.0+mod(ph,3.0))+ph))*0.45*uCheer;'); };
    inst(fan, fm, pts, { cast: false, colors: k => fc[(k * 7) % fc.length] });
    W.anim.push((dt, t) => { U.uTime.value = t; }); W.crowd = U;
    // big screen
    const [sx, sy, sz] = T.at(wi(N - 40 + 120), -(BW + 26));
    const scr = new THREE.Group(); scr.position.set(sx, sy, sz); scr.rotation.y = T.heading(wi(N + 80)) - Math.PI / 2;
    const sc = canvas(512, 256), sct = tex(sc);
    const drawScreen = (txt, sub) => { const g = sc.getContext('2d'); const gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, '#16213a'); gr.addColorStop(1, '#241b2f'); g.fillStyle = gr; g.fillRect(0, 0, 512, 256); g.fillStyle = '#f2b630'; g.font = '44px Jua, sans-serif'; g.textAlign = 'center'; g.fillText('나르 그랑프리 LIVE', 256, 70); g.fillStyle = '#ffffff'; g.font = '78px Jua, sans-serif'; g.fillText(txt, 256, 160); g.fillStyle = '#35d6a0'; g.font = '34px Jua, sans-serif'; g.fillText(sub, 256, 220); sct.needsUpdate = true; };
    drawScreen('곧 출발!', '8마리 출전'); W.setScreen = drawScreen;
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(24, 12), new THREE.MeshStandardMaterial({ map: sct, emissive: '#ffffff', emissiveMap: sct, emissiveIntensity: 1.2, roughness: 0.3 })); screen.position.y = 26; screen.position.z = 0.5; scr.add(screen);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(25.5, 13.5, 1), new THREE.MeshStandardMaterial({ color: '#241b2f', roughness: 0.4 })); frame.position.y = 26; scr.add(frame);
    for (const sd of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(1.2, 20, 1.2), M.darkMetal); p.position.set(sd * 9, 10, -0.5); scr.add(p); }
    add(scr);
    // floodlight towers
    for (const k of [0, 115, 230]) {
      const [x, y, z] = T.at(i0 + k, -(BW + 30)); const tw = new THREE.Group(); tw.position.set(x, y, z);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.8, 34, 10), M.darkMetal); pole.position.y = 17; tw.add(pole);
      const head = new THREE.Mesh(new THREE.BoxGeometry(6, 3.5, 1), M.darkMetal); head.position.y = 34; tw.add(head);
      for (let a = 0; a < 3; a++) for (let b = 0; b < 2; b++) { const l = new THREE.Mesh(new THREE.CircleGeometry(0.7, 16), M.headlight); l.position.set(-2 + a * 2, 33.2 + b * 1.6, 0.52); tw.add(l); }
      tw.rotation.y = T.heading(wi(i0 + k)) - Math.PI / 2; add(tw);
    }
    // pit building on the infield
    const pitTex = tex(canvas(1024, 128, (g, w, h) => { g.fillStyle = '#f4f2ee'; g.fillRect(0, 0, w, h); CHARS.forEach((c, k) => { g.fillStyle = c.kart; g.fillRect(k * 128 + 10, 22, 108, 106); for (let y = 30; y < 128; y += 10) { g.fillStyle = 'rgba(0,0,0,.12)'; g.fillRect(k * 128 + 10, y, 108, 2); } g.fillStyle = '#241b2f'; g.font = '22px Jua, sans-serif'; g.textAlign = 'center'; g.fillText(c.name, k * 128 + 64, 18); }); }));
    sweep(wi(N - 10), 140, [[BW + 14, -0.5], [BW + 14, 7]], new THREE.MeshStandardMaterial({ map: pitTex, roughness: 0.6 }), { uvAlong: true, vrep: 140 * T.SEG, cast: true });
    sweep(wi(N - 10), 140, [[BW + 13, 7], [BW + 30, 7.6]], new THREE.MeshStandardMaterial({ color: '#241b2f', roughness: 0.5 }), { vrep: 20, cast: true });
    sweep(wi(N - 10), 140, [[BW + 30, 7.6], [BW + 30, -0.5]], concrete, { vrep: 10 });
    sweep(wi(N - 10), 140, [[BW + 1, 0.0], [BW + 14, 0.0]], new THREE.MeshStandardMaterial({ map: X.asphalt, roughness: 0.9 }), { vrep: 20 });
  }
  yield;

  // ---------------- buntings & flags ----------------
  const pennant = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-0.45, 0, 0), new THREE.Vector3(0.45, 0, 0), new THREE.Vector3(0, -1.0, 0)]); pennant.computeVertexNormals();
  const penPts = [], penCols = ['#ff6f91', '#f2b630', '#35d6a0', '#2f6fe0', '#ffffff', '#e8553a'];
  const lineMat = new THREE.MeshStandardMaterial({ color: '#333' });
  function bunting(idx, y0 = 9.5) {
    const i = wi(idx), a = [CX[i] - RX[i] * (BW + 1.5), CY[i] + y0, CZ[i] - RZ[i] * (BW + 1.5)], b = [CX[i] + RX[i] * (BW + 1.5), CY[i] + y0, CZ[i] + RZ[i] * (BW + 1.5)];
    const pts = []; for (let k = 0; k <= 20; k++) { const f = k / 20; pts.push(new THREE.Vector3(lerp(a[0], b[0], f), lerp(a[1], b[1], f) - Math.sin(f * Math.PI) * 2.2, lerp(a[2], b[2], f))); }
    scene.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 20, 0.04, 4), lineMat));
    for (let k = 1; k < 20; k++) penPts.push({ x: pts[k].x, y: pts[k].y, z: pts[k].z, s: 1, ry: T.heading(i) });
    for (const p of [a, b]) { const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, y0 + 0.5, 6), M.chrome); pole.position.set(p[0], p[1] - y0 / 2, p[2]); add(pole); }
  }
  for (const [s, l] of zoneRuns(3)) for (let k = 30; k < l; k += 55) bunting(s + k, 8.5);
  for (let k = 0; k < 5; k++) bunting(wi(N - 200 + k * 45), 10.5);
  if (penPts.length) { const pm = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.7 }); inst(pennant, pm, penPts, { cast: false, colors: k => penCols[k % penCols.length] }); }

  // ---------------- town houses ----------------
  onStage('마을 짓는 중');
  {
    const shops = [['카페 멍', '#e8553a', '#fff4e2'], ['뼈다귀 베이커리', '#f2b630', '#5b3a22'], ['꼬리 미용실', '#ec4899', '#fff'], ['산책 용품점', '#1faa59', '#fff'], ['멍멍 서점', '#2f6fe0', '#fff'], ['간식 가게', '#7c4ddb', '#fff']];
    const roofCols = ['#b5452f', '#3e5f8a', '#6b4a3a', '#2f6b52', '#8a3b5a', '#a0522d'];
    let hk = 0;
    // shared materials so the static batcher can merge the same parts of different houses
    const stoneM = stoneMat, whiteM = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.4 }), bushM = new THREE.MeshStandardMaterial({ color: '#3f7f3a', roughness: 0.9, flatShading: true });
    const roofM = {}, umM = {}, shopM = {};
    for (const [s, l] of zoneRuns(3)) for (let k = 18; k < l - 10; k += Math.round(22 / T.SEG)) for (const sd of [-1, 1]) {
      const i = wi(s + k), dist = BW + 9 + rand() * 4, x = CX[i] + RX[i] * sd * dist, z = CZ[i] + RZ[i] * sd * dist, y = heightAt(x, z) - 0.2;
      const w = 12 + rand() * 4, d = 10 + rand() * 3, h = 8 + rand() * 5, st = hk % 6;
      const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = Math.atan2(-RX[i] * sd, -RZ[i] * sd);
      const fac = facadeTex(st, rand), side = facadeTex(st + 1, rand);
      const sideM = new THREE.MeshStandardMaterial({ map: side, roughness: 0.85 }), facM = new THREE.MeshStandardMaterial({ map: fac, roughness: 0.85 }), wallM = [sideM, sideM, M.plastic, M.plastic, facM, facM];
      const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallM); body.position.y = h / 2; g.add(body);
      const shape = new THREE.Shape(); shape.moveTo(-w / 2 - 0.6, 0); shape.lineTo(w / 2 + 0.6, 0); shape.lineTo(0, h * 0.45); shape.closePath();
      const roofG = new THREE.ExtrudeGeometry(shape, { depth: d + 1.2, bevelEnabled: false }); roofG.translate(0, h, -(d + 1.2) / 2);
      if (!roofM[st]) { const rt = roofTex(roofCols[st]); rt.repeat.set(0.25, 0.25); roofM[st] = new THREE.MeshStandardMaterial({ map: rt, roughness: 0.75 }); }
      g.add(new THREE.Mesh(roofG, roofM[st]));
      const ch = new THREE.Mesh(new THREE.BoxGeometry(1.2, 3, 1.2), stoneM); ch.position.set(w * 0.25, h + h * 0.3, -d * 0.2); g.add(ch);
      if (hk % 2 === 0) {
        const [nm2, bg, fg] = shops[(hk / 2 | 0) % shops.length];
        const aw = new THREE.Mesh(new THREE.BoxGeometry(w * 0.9, 0.15, 2.6), ((shopM['a' + nm2]) = shopM['a' + nm2] || new THREE.MeshStandardMaterial({ map: awningTex(bg, '#ffffff'), roughness: 0.8 }))); aw.position.set(0, h * 0.42, d / 2 + 1.2); aw.rotation.x = 0.3; g.add(aw);
        const sgn = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.7, 1.6), new THREE.MeshStandardMaterial({ map: signTex(nm2, bg, fg), roughness: 0.5 })); sgn.position.set(0, h * 0.55, d / 2 + 0.05); g.add(sgn);
        for (const tx of [-w * 0.3, w * 0.3]) { const tb = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.08, 16), whiteM); tb.position.set(tx, 1.1, d / 2 + 2.5); g.add(tb); const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.1, 6), M.darkMetal); leg.position.set(tx, 0.55, d / 2 + 2.5); g.add(leg); const um = new THREE.Mesh(new THREE.ConeGeometry(1.6, 0.8, 12), (umM[bg] = umM[bg] || (umM[bg] = umM[bg] || new THREE.MeshStandardMaterial({ color: bg, roughness: 0.7 })))); um.position.set(tx, 3.2, d / 2 + 2.5); g.add(um); const up = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.4, 4), M.chrome); up.position.set(tx, 2.1, d / 2 + 2.5); g.add(up); }
      }
      const planter = new THREE.Mesh(new THREE.BoxGeometry(w * 0.8, 0.6, 0.8), stoneM); planter.position.set(0, 0.3, d / 2 + 0.6); g.add(planter);
      const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(0.6, 1), bushM); for (let b = -2; b <= 2; b++) { const bb = bush.clone(); bb.position.set(b * w * 0.16, 0.85, d / 2 + 0.6); bb.scale.set(1, 0.8, 0.8); g.add(bb); }
      add(g); { const ms = []; g.traverse(o => { if (o.isMesh) ms.push(o); }); bakeMerge(g, ms); } hk++;
    }
    // lamp posts
    const lampG = mergeGeometries([new THREE.CylinderGeometry(0.12, 0.18, 6, 8).translate(0, 3, 0), new THREE.CylinderGeometry(0.3, 0.12, 0.3, 8).translate(0, 6.15, 0)]);
    inst(lampG, M.darkMetal, lampPts.map(p => ({ x: p[0], y: p[1], z: p[2], s: 1 })));
    const bulbs = inst(new THREE.SphereGeometry(0.42, 12, 8), new THREE.MeshStandardMaterial({ color: '#fff6d0', emissive: '#ffd27a', emissiveIntensity: 6 }), lampPts.map(p => ({ x: p[0], y: p[1] + 6.6, z: p[2], s: 1 })), { cast: false });
    bulbs.castShadow = false;
  }
  yield;

  // ---------------- doghouses, benches, hydrants (park) ----------------
  {
    const names = ['나르', '보리', '콩이', '초코', '구름', '점박이', '까미', '해피'];
    let k = 0;
    for (const [s, l] of zoneRuns(1)) for (let j = 25; j < l; j += Math.round(45 / T.SEG)) {
      const sd = k % 2 ? 1 : -1, i = wi(s + j), dist = BW + 12 + rand() * 10, x = CX[i] + RX[i] * sd * dist, z = CZ[i] + RZ[i] * sd * dist, y = heightAt(x, z);
      if (waterDist(x, z) < 5) continue;
      const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = Math.atan2(-RX[i] * sd, -RZ[i] * sd);
      const c = CHARS[k % 8];
      const wallM = new THREE.MeshStandardMaterial({ color: ['#f6e7c8', '#cfe3f3', '#f3d1dc', '#d9f0d9'][k % 4], map: X.planks, roughness: 0.8 });
      const bx = new THREE.Mesh(new THREE.BoxGeometry(4, 3.2, 4.4), wallM); bx.position.y = 1.6; g.add(bx);
      const sh = new THREE.Shape(); sh.moveTo(-2.5, 0); sh.lineTo(2.5, 0); sh.lineTo(0, 2.2); sh.closePath();
      const rf = new THREE.ExtrudeGeometry(sh, { depth: 5, bevelEnabled: false }); rf.translate(0, 3.2, -2.5);
      const rt = roofTex(c.kart); rt.repeat.set(0.4, 0.4); g.add(new THREE.Mesh(rf, new THREE.MeshStandardMaterial({ map: rt, roughness: 0.7 })));
      const door = new THREE.Mesh(new THREE.CircleGeometry(1.1, 24, 0, Math.PI), new THREE.MeshStandardMaterial({ color: '#1a1410' })); door.position.set(0, 1.0, 2.21); g.add(door);
      const doorB = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.0), door.material); doorB.position.set(0, 0.5, 2.21); g.add(doorB);
      const sg = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.6), new THREE.MeshStandardMaterial({ map: signTex(names[k % 8] + '네 집', '#fff8e7', '#5b3a22', 512, 128, 64), roughness: 0.6 })); sg.position.set(0, 2.7, 2.22); g.add(sg);
      const bowl = new THREE.Mesh(new THREE.LatheGeometry([[0.3, 0], [0.5, 0], [0.62, 0.3], [0.55, 0.32], [0.4, 0.1]].map(p => new THREE.Vector2(p[0], p[1])), 20), M.chrome); bowl.position.set(1.5, 0, 3); g.add(bowl);
      add(g); { const ms = []; g.traverse(o => { if (o.isMesh) ms.push(o); }); bakeMerge(g, ms); } k++;
    }
    const benchG = mergeGeometries([new THREE.BoxGeometry(3.2, 0.12, 0.9).translate(0, 0.9, 0), new THREE.BoxGeometry(3.2, 0.8, 0.12).translate(0, 1.4, -0.42), new THREE.BoxGeometry(0.12, 0.9, 0.8).translate(-1.4, 0.45, 0), new THREE.BoxGeometry(0.12, 0.9, 0.8).translate(1.4, 0.45, 0)]);
    const bp = [];
    for (const z of [1, 6]) for (const [s, l] of zoneRuns(z)) for (let j = 40; j < l; j += 70) { const sd = j % 140 < 70 ? 1 : -1, i = wi(s + j), x = CX[i] + RX[i] * sd * (BW + 4.5), z2 = CZ[i] + RZ[i] * sd * (BW + 4.5); bp.push({ x, y: heightAt(x, z2), z: z2, s: 1, ry: Math.atan2(-RX[i] * sd, -RZ[i] * sd) }); }
    inst(benchG, new THREE.MeshStandardMaterial({ color: '#9a6b43', map: X.planks, roughness: 0.8 }), bp);
    const hyd = mergeGeometries([new THREE.CylinderGeometry(0.45, 0.5, 1.6, 12).translate(0, 0.8, 0), new THREE.SphereGeometry(0.5, 12, 8, 0, TAU, 0, Math.PI / 2).translate(0, 1.6, 0), new THREE.CylinderGeometry(0.18, 0.18, 1.3, 8).rotateZ(Math.PI / 2).translate(0, 1.15, 0)]);
    const hp = []; for (let i = 60; i < N; i += 170) { const sd = i % 340 < 170 ? 1 : -1, x = CX[i] + RX[i] * sd * (BW + 3), z = CZ[i] + RZ[i] * sd * (BW + 3); if (waterDist(x, z) > 2 && T.ZONE[i] !== 4) hp.push({ x, y: heightAt(x, z), z, s: 1 }); }
    inst(hyd, new THREE.MeshStandardMaterial({ color: '#d63a2f', roughness: 0.4, metalness: 0.3 }), hp);
  }
  yield;

  // ---------------- hill: jump ramp + signs ----------------
  {
    const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.lineTo(7, 0); sh.lineTo(7, 1.4); sh.closePath();
    const rg = new THREE.ExtrudeGeometry(sh, { depth: 14, bevelEnabled: false }); rg.translate(-7, 0, -7); rg.rotateY(-Math.PI / 2);
    X.chevron.repeat.set(2, 0.5);
    const ramp = new THREE.Mesh(rg, new THREE.MeshStandardMaterial({ map: X.chevron, roughness: 0.5 }));
    const i = T.JUMP, g = new THREE.Group(); g.add(ramp); g.position.set(CX[i], CY[i] + 0.02, CZ[i]); g.rotation.y = T.heading(i); add(g);
    W.ramp = { idx: i, len: Math.round(7 / T.SEG) };
    const st = signTex('점프! 공중 뼈다귀', '#ffd23f', '#241b2f', 512, 128, 52);
    for (const sd of [-1, 1]) { const j = wi(i - 70), [x, y, z] = T.at(j, sd * (BW + 2)); const sg = new THREE.Group(); const p = new THREE.Mesh(new THREE.PlaneGeometry(5, 1.25), new THREE.MeshStandardMaterial({ map: st, side: THREE.DoubleSide })); p.position.y = 4; sg.add(p); const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 4, 6), M.darkMetal); pole.position.y = 2; sg.add(pole); sg.position.set(x, y, z); sg.rotation.y = T.heading(j) + Math.PI; add(sg); }
  }

  // ---------------- lake details ----------------
  {
    const l = lakes[0];
    const pads = []; for (let k = 0; k < 90; k++) { const a = rand() * TAU, r = l.r * (0.4 + rand() * 0.55); pads.push({ x: l.x + Math.cos(a) * r, y: WATER_Y + 0.05, z: l.z + Math.sin(a) * r, s: 0.8 + rand() * 1.4, ry: rand() * TAU }); }
    const padG = new THREE.CircleGeometry(1, 16, 0.3, TAU - 0.3).rotateX(-Math.PI / 2);
    inst(padG, new THREE.MeshStandardMaterial({ color: '#4c8f3a', roughness: 0.5, side: THREE.DoubleSide }), pads, { cast: false });
    const reeds = []; for (const lk of lakes) for (let k = 0; k < 220; k++) { const a = rand() * TAU, r = lk.r + 8 + rand() * 9; const x = lk.x + Math.cos(a) * r, z = lk.z + Math.sin(a) * r; if (nearest(x, z, 30).d < 20) continue; reeds.push({ x, y: heightAt(x, z) - 0.2, z, s: 0.6 + rand() * 0.5, sy: 1 + rand(), rz: (rand() - 0.5) * 0.3 }); }
    for (let k = 0; k < river.length; k += 1) for (const sd of [-1, 1]) { const p = river[k]; const x = p.x + sd * (17 + rand() * 6), z = p.z + (rand() - 0.5) * 6; if (nearest(x, z, 30).d < 22) continue; reeds.push({ x, y: heightAt(x, z) - 0.2, z, s: 0.6 + rand() * 0.5, sy: 1 + rand(), rz: (rand() - 0.5) * 0.3 }); }
    inst(new THREE.ConeGeometry(0.12, 3, 4).translate(0, 1.5, 0), new THREE.MeshStandardMaterial({ color: '#6e8f3a', roughness: 0.9 }), reeds, { cast: false });
    const pier = new THREE.Group(); const a = Math.atan2(l.z - 120, l.x + 230);
    const pl = new THREE.Mesh(new THREE.BoxGeometry(4, 0.3, 26), new THREE.MeshStandardMaterial({ map: X.planks, roughness: 0.8 })); pl.position.y = 0.6; pier.add(pl);
    for (let k = -3; k <= 3; k++) for (const sd of [-1, 1]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 4, 6), wood); p.position.set(sd * 1.8, -1.3, k * 4); pier.add(p); }
    pier.position.set(l.x + Math.cos(a) * (l.r - 4), WATER_Y + 1, l.z + Math.sin(a) * (l.r - 4)); pier.rotation.y = -a + Math.PI / 2; add(pier);
    const boat = new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [1.2, 0.2], [1.5, 0.9], [1.4, 1.0]].map(p => new THREE.Vector2(p[0], p[1])), 16), new THREE.MeshStandardMaterial({ color: '#e8553a', roughness: 0.6, side: THREE.DoubleSide }));
    boat.scale.set(1, 1, 2.6); boat.position.set(l.x - 10, WATER_Y - 0.2, l.z + 18); boat.userData.dyn = true; add(boat);
    W.anim.push((dt, t) => { boat.position.y = WATER_Y - 0.25 + Math.sin(t * 1.3) * 0.12; boat.rotation.z = Math.sin(t * 0.9) * 0.05; });
  }
  yield;

  // ---------------- Nar's bedroom (giant props) ----------------
  onStage('나르의 방 꾸미는 중');
  const fabric = (map, extra = {}) => new THREE.MeshPhysicalMaterial({ map, roughness: 0.95, sheen: 1, sheenRoughness: 0.6, sheenColor: new THREE.Color('#ffffff').multiplyScalar(0.5), normalMap: X.quiltN, normalScale: new THREE.Vector2(0.6, 0.6), ...extra });
  {
    // quilted sheet
    X.sage.repeat.set(16, 12); X.quiltN.repeat.set(16, 12);
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(330, 220, 1, 1).rotateX(-Math.PI / 2), fabric(X.sage, { sheen: 0.4, color: '#c9dcae' })); sheet.position.set(15, -0.1, 285); sheet.receiveShadow = true; scene.add(sheet);
    // crumpled mustard duvet hills
    const duvet = (cx, cz, sx, sz, hgt, ry, seed) => {
      const g = new THREE.PlaneGeometry(sx, sz, 90, 70); g.rotateX(-Math.PI / 2); const p = g.attributes.position;
      for (let v = 0; v < p.count; v++) { const x = p.getX(v), z = p.getZ(v), e = Math.pow(Math.max(0, 1 - Math.hypot(x / (sx / 2), z / (sz / 2))), 0.6); const f = Math.sin(x * 0.11 + seed) * 0.5 + Math.sin(z * 0.15 + x * 0.05 + seed * 2) * 0.35 + noise3(x * 0.04, seed, z * 0.04) * 0.6; p.setY(v, e * hgt * (0.65 + f * 0.45)); }
      g.computeVertexNormals(); const t = X.mustard.clone(); t.repeat.set(10, 8); t.needsUpdate = true;
      const m = new THREE.Mesh(g, fabric(t)); m.position.set(cx, -0.5, cz); m.rotation.y = ry; add(m); return m;
    };
    duvet(40, 395, 210, 120, 34, 0.1, 1); duvet(150, 300, 70, 80, 16, 0.6, 4);
    // blanket tunnel
    const ti = T.TUNNEL, tl = Math.round(70 / T.SEG), sec = [];
    for (let k = 0; k <= 24; k++) { const a = (k / 24) * Math.PI; sec.push([Math.cos(a) * (BW + 3), Math.sin(a) * 15 - 0.5]); }
    const tt = X.mustard.clone(); tt.repeat.set(6, 1); tt.needsUpdate = true;
    const qn = X.quiltN.clone(); qn.repeat.set(6, 4); qn.needsUpdate = true;
    sweep(wi(ti - tl / 2), tl, sec, fabric(tt, { side: THREE.DoubleSide, normalMap: qn }), { vrep: 12, uMax: 6, cast: true });
    const fl = []; for (let k = 2; k < tl; k += 3) for (const a of [0.55, 1.05, 1.57, 2.09, 2.6]) { const i = wi(ti - tl / 2 + k); const l2 = Math.cos(a) * (BW + 2.6), y = Math.sin(a) * 14.4 - 0.5 + Math.sin(k * 0.6) * 0.3; fl.push({ x: CX[i] + RX[i] * l2, y: CY[i] + y, z: CZ[i] + RZ[i] * l2, s: 1 }); }
    const fcols = ['#ffe9a8', '#ffb3c7', '#a8f0d8', '#ffd27a'];
    inst(new THREE.SphereGeometry(0.22, 8, 6), new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#ffc070', emissiveIntensity: 6 }), fl, { cast: false, colors: k => fcols[k % 4] });
    // giant mint smiley plush (fuzzy)
    const plushP = [cone([-1.6, 0, 0], [1.6, 0.1, 0], 1, 0.95, { col: '#45d8ac', k: 0.4 })];
    for (const sd of [-1, 1]) plushP.push(sph([2.42, 0.48, sd * 0.3], 0.1, { op: 'paint', col: '#111111', soft: 0.012, fur: 0.1 }));
    for (let k = 0; k <= 8; k++) { const a = Math.PI * (0.15 + 0.7 * k / 8); plushP.push(sph([2.5, 0.12 - Math.sin(a) * 0.26, Math.cos(a) * 0.34], 0.055, { op: 'paint', col: '#111111', soft: 0.012, fur: 0.1 })); }
    const pg = yield* run(polygonizeGen(plushP, 0.05));
    const mkPlush = (x, z, ry, s) => {
      const g = new THREE.Group(); const sol = new THREE.Mesh(pg, new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 1, sheen: 1, sheenColor: new THREE.Color('#b8ffe8'), sheenRoughness: 0.4 })); sol.castShadow = true; g.add(sol);
      const fu = furMesh(pg, { len: 0.05, den: 30, layers: 8, fade: 60 }); g.add(fu); W.fur.push(fu);
      g.position.set(x, heightAt(x, z) + s * 0.95, z); g.rotation.y = ry; g.scale.setScalar(s); add(g);
    };
    mkPlush(-70, 325, -0.9, 9); mkPlush(110, 260, 2.2, 7);
    // pillows
    const pil = yield* run(polygonizeGen([box([0, 0, 0], [2, 0.55, 1.4], 0.5, { col: '#ffffff', k: 0.1, nz: [0.06, 1.5] })], 0.06));
    for (const [x, z, s, c] of [[-120, 330, 9, '#d5d7da'], [-95, 352, 8, '#cfe0c6'], [175, 230, 7, '#f3c9cf']]) { const m = new THREE.Mesh(pil, new THREE.MeshPhysicalMaterial({ color: c, roughness: 1, sheen: 1, sheenColor: new THREE.Color('#ffffff') })); m.position.set(x, s * 0.5, z); m.scale.setScalar(s); m.rotation.y = rand() * 3; add(m); }
    // plaid blanket mound + giant Nar statue
    const plaid = X.plaid.clone(); plaid.repeat.set(5, 5); plaid.needsUpdate = true;
    const mound = new THREE.Mesh((() => { const g = new THREE.CircleGeometry(34, 48, 0, TAU); g.rotateX(-Math.PI / 2); const p = g.attributes.position; for (let v = 0; v < p.count; v++) { const x = p.getX(v), z = p.getZ(v), r = Math.hypot(x, z) / 34; p.setY(v, Math.max(0, 1 - r * r) * 5 + noise3(x * 0.15, 0, z * 0.15) * 1.2 * (1 - r)); } g.computeVertexNormals(); return g; })(), fabric(plaid));
    mound.position.set(-10, -0.3, 352); add(mound);
    const nar = yield* buildDog(CHARS[0], 'sit', { cell: 0.03 });
    nar.scale.setScalar(13); nar.position.set(-10, 4.2, 352); nar.rotation.y = Math.PI + 0.25; nar.userData.fur.userData.U.uFade.value = 150; nar.userData.fur.userData.U.uFurLen.value = 0.03;
    add(nar); W.fur.push(nar.userData.fur); W.statue = nar;
    // giant tennis balls & bone
    const ballTex = tex(canvas(512, 256, (g, w, h) => { g.fillStyle = '#cfe63a'; g.fillRect(0, 0, w, h); g.strokeStyle = '#f8f8ee'; g.lineWidth = 14; g.beginPath(); for (let x = 0; x <= w; x += 4) g.lineTo(x, h / 2 + Math.sin(x / w * TAU * 2) * h * 0.28); g.stroke(); }));
    const ballG = new THREE.SphereGeometry(1, 48, 32), bc = ballG.attributes.position, bcol = new Float32Array(bc.count * 3).fill(1), bfur = new Float32Array(bc.count).fill(1);
    ballG.setAttribute('color', new THREE.BufferAttribute(bcol, 3)); ballG.setAttribute('fur', new THREE.BufferAttribute(bfur, 1));
    for (const [x, z, s] of [[170, 360, 7], [-150, 300, 5]]) {
      const g = new THREE.Group(); const m = new THREE.Mesh(ballG, new THREE.MeshPhysicalMaterial({ map: ballTex, roughness: 1, sheen: 1, sheenColor: new THREE.Color('#eaff8a') })); m.castShadow = true; g.add(m);
      const fm = furMesh(ballG, { len: 0.05, den: 40, layers: 6, fade: 50 }); fm.material.map = ballTex; fm.material.vertexColors = false; g.add(fm); W.fur.push(fm);
      g.position.set(x, s, z); g.scale.setScalar(s); g.rotation.set(rand(), rand(), rand()); add(g);
    }
    const boneG = yield* run(polygonizeGen([cone([-1.4, 0, 0], [1.4, 0, 0], 0.38, 0.38, { col: '#f4ead2', k: 0.2 }), sph([-1.6, 0, 0.35], 0.5, { k: 0.2 }), sph([-1.6, 0, -0.35], 0.5, { k: 0.2 }), sph([1.6, 0, 0.35], 0.5, { k: 0.2 }), sph([1.6, 0, -0.35], 0.5, { k: 0.2 })], 0.05));
    const bone = new THREE.Mesh(boneG, new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.6, clearcoat: 0.3 })); bone.position.set(90, 4, 200); bone.scale.setScalar(6); bone.rotation.set(0, 0.7, 0.15); add(bone);
    const bowl = new THREE.Mesh(new THREE.LatheGeometry([[0, 0.02], [1, 0.02], [1.4, 0.7], [1.3, 0.75], [0.95, 0.15], [0, 0.15]].map(p => new THREE.Vector2(p[0], p[1])), 48), M.chrome); bowl.position.set(-125, 0, 228); bowl.scale.setScalar(9); add(bowl);
    const kib = []; for (let k = 0; k < 140; k++) { const a = rand() * TAU, r = rand() * 9; kib.push({ x: -125 + Math.cos(a) * r, y: 2.2 + rand() * 1.6, z: 228 + Math.sin(a) * r, s: 0.9 + rand() * 0.5, ry: rand() * 3, rx: rand() * 3 }); }
    inst(new THREE.DodecahedronGeometry(0.8, 1), new THREE.MeshStandardMaterial({ color: '#8a5a2b', roughness: 0.8 }), kib);
  }
  yield;

  // ---------------- racing furniture: inflatable arches, cones, chevron boards ----------------
  onStage('레이스 장식 다는 중');
  {
    const arches = [[300, '#ff6f91', '#ffffff', '멍멍 체크포인트'], [760, '#2f6fe0', '#ffd23f', '산책 구간'], [1110, '#35d6a0', '#ffffff', '꼬리 흔들기 구간'], [1580, '#f2b630', '#241b2f', '간식 보급소'], [2150, '#7c4ddb', '#ffffff', '마지막 스퍼트']];
    for (const [i, a, b, text] of arches) {
      const stripe = tex(canvas(64, 16, (g) => { g.fillStyle = a; g.fillRect(0, 0, 32, 16); g.fillStyle = b; g.fillRect(32, 0, 32, 16); })); stripe.repeat.set(14, 1);
      const pts = []; for (let k = 0; k <= 32; k++) { const th = (k / 32) * Math.PI, l = Math.cos(th) * (BW + 0.6), [x, y, z] = T.at(i, l); pts.push(new THREE.Vector3(x, y + Math.sin(th) * 12.5, z)); }
      const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 80, 1.35, 16), new THREE.MeshPhysicalMaterial({ map: stripe, roughness: 0.35, clearcoat: 0.8, clearcoatRoughness: 0.2 }));
      add(tube);
      const st = signTex(text, b === '#241b2f' ? '#241b2f' : '#ffffff', b === '#241b2f' ? '#f2b630' : a, 1024, 160, 96);
      for (const fl of [1, -1]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(18, 2.8), new THREE.MeshStandardMaterial({ map: st, roughness: 0.5, emissive: '#ffffff', emissiveMap: st, emissiveIntensity: 0.25 })); const [x, y, z] = T.at(i - fl * 1.6, 0); p.position.set(x, y + 11.2, z); p.rotation.y = T.heading(i) + (fl > 0 ? Math.PI : 0); scene.add(p); }
      for (const sd of [-1, 1]) { const [x, y, z] = T.at(i, sd * (BW + 0.6)); const base = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.9, 0.8, 20), new THREE.MeshStandardMaterial({ color: '#2a2433', roughness: 0.6 })); base.position.set(x, y + 0.4, z); add(base); }
    }
    // cones on the inside of corners
    const coneTex = tex(canvas(32, 64, (g) => { g.fillStyle = '#ff6a1a'; g.fillRect(0, 0, 32, 64); g.fillStyle = '#ffffff'; g.fillRect(0, 22, 32, 10); g.fillRect(0, 40, 32, 6); }));
    const coneG = mergeGeometries([new THREE.ConeGeometry(0.42, 1.25, 14).translate(0, 0.72, 0), new THREE.BoxGeometry(1.0, 0.1, 1.0).translate(0, 0.05, 0)]);
    const cones = [], chev = [];
    for (let i = 0; i < N; i += Math.round(7 / T.SEG)) {
      const cv = T.CURV[i], zn = T.ZONE[i]; if (Math.abs(cv) < 0.28 || zn === 4 || zn === 5) continue;
      const inside = -Math.sign(cv) * (R13 + 1.6), [x, y, z] = T.at(i, inside); cones.push({ x, y, z, s: 1, ry: rand() * 3 });
      if (Math.abs(cv) > 0.4 && i % Math.round(14 / T.SEG) < Math.round(7 / T.SEG)) { const out = Math.sign(cv) * (BW - 0.1), [a, b, c] = T.at(i, out); chev.push({ x: a, y: b, z: c, ry: T.heading(i) + Math.PI, left: cv > 0 }); }
    }
    inst(coneG, new THREE.MeshStandardMaterial({ map: coneTex, roughness: 0.5 }), cones);
    const chevTex = tex(canvas(256, 128, (g, w, h) => { g.fillStyle = '#1d1a24'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffd23f'; for (let k = 0; k < 3; k++) { const x = 40 + k * 70; g.beginPath(); g.moveTo(x + 40, 14); g.lineTo(x, h / 2); g.lineTo(x + 40, h - 14); g.lineTo(x + 62, h - 14); g.lineTo(x + 22, h / 2); g.lineTo(x + 62, 14); g.fill(); } }));
    const chevR = chevTex.clone(); chevR.repeat.set(-1, 1); chevR.needsUpdate = true;
    const boardG = new THREE.BoxGeometry(3.2, 1.6, 0.15).translate(0, 1.9, 0);
    const mL = [M.darkMetal, M.darkMetal, M.darkMetal, M.darkMetal, new THREE.MeshStandardMaterial({ map: chevTex, roughness: 0.5, emissive: '#ffffff', emissiveMap: chevTex, emissiveIntensity: 0.15 }), M.darkMetal];
    const mR = mL.slice(); mR[4] = new THREE.MeshStandardMaterial({ map: chevR, roughness: 0.5, emissive: '#ffffff', emissiveMap: chevR, emissiveIntensity: 0.15 });
    for (const c of chev) { const m = new THREE.Mesh(boardG, c.left ? mL : mR); m.position.set(c.x, c.y, c.z); m.rotation.y = c.ry; m.castShadow = true; scene.add(m); }
  }
  yield;

  // ---------------- clouds ----------------
  for (let k = 0; k < 34; k++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: X.cloud, transparent: true, depthWrite: false, opacity: 0.85, fog: false })); s.material.color.setScalar(2.4);
    const a = rand() * TAU, r = 250 + rand() * 900; s.position.set(130 + Math.cos(a) * r, 170 + rand() * 140, Math.sin(a) * r); const sc = 160 + rand() * 220; s.scale.set(sc, sc * 0.5, 1); scene.add(s);
    W.anim.push((dt) => { s.position.x += dt * 3; if (s.position.x > 1300) s.position.x = -1000; });
  }

  // ---------------- item boxes & boost pads ----------------
  const pawShape = (() => { const s = new THREE.Shape(); s.absellipse(0, -0.12, 0.32, 0.27, 0, TAU); const hs = []; for (const [x, y] of [[-0.3, 0.2], [-0.11, 0.38], [0.11, 0.38], [0.3, 0.2]]) { const h = new THREE.Shape(); h.absellipse(x, y, 0.1, 0.13, 0, TAU); hs.push(h); } return [s, ...hs]; })();
  const pawG = new THREE.ExtrudeGeometry(pawShape, { depth: 0.18, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 2 }); pawG.center();
  const boxMat = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.08, metalness: 0, iridescence: 1, iridescenceIOR: 1.35, iridescenceThicknessRange: [200, 800], clearcoat: 1, transparent: true, opacity: 0.5, envMapIntensity: 1.6, depthWrite: false });
  const pawMat = new THREE.MeshStandardMaterial({ color: '#ffd23f', emissive: '#ff9f1c', emissiveIntensity: 2.5, metalness: 0.6, roughness: 0.3 });
  const BOXG = new THREE.BoxGeometry(2.3, 2.3, 2.3, 1, 1, 1);
  for (const i of [190, 720, 1130, 1660, 2010]) for (const l of [-7.5, -2.5, 2.5, 7.5]) {
    const [x, y, z] = T.at(i, l); const g = new THREE.Group(); const b = new THREE.Mesh(BOXG, boxMat); g.add(b); const p = new THREE.Mesh(pawG, pawMat); p.scale.setScalar(1.6); g.add(p);
    g.position.set(x, y + 1.7, z); g.userData.dyn = true; scene.add(g); W.boxes.push({ g, p, x, y, z, t: 0 });
  }
  X.pad.repeat.set(1, 1);
  const padMat = new THREE.MeshStandardMaterial({ map: X.pad, emissive: '#ffffff', emissiveMap: X.pad, emissiveIntensity: 1.4, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -2 });
  for (const [i, l] of [[420, -5], [980, 4], [1350, 0], [1880, -4], [2200, 5]]) {
    const g = new THREE.Group(), m = new THREE.Mesh(new THREE.PlaneGeometry(5, 7), padMat); m.rotation.x = -Math.PI / 2; m.position.y = 0.1; g.add(m);
    const [x, y, z] = T.at(i, l); g.position.set(x, y, z); g.rotation.y = T.heading(i) + Math.PI; scene.add(g); W.pads.push([i, l]);
  }
  W.anim.push((dt, t) => { X.pad.offset.y = -t * 1.5; });

  // podium for the menu showcase (infield, beside the pit lane)
  {
    const i = 185, [x, y1, z] = T.at(i, BW + 22); const y = Math.max(y1, heightAt(x, z));
    const pod = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 4.7, 0.6, 48), new THREE.MeshPhysicalMaterial({ color: '#f2b630', roughness: 0.3, clearcoat: 1 }));
    pod.position.set(x, y + 0.3, z); add(pod);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(4.55, 0.12, 8, 64), M.chrome); rim.rotation.x = Math.PI / 2; rim.position.set(x, y + 0.6, z); add(rim);
    W.podium = { x, y: y + 0.6, z, ry: T.heading(i) };
    pod.position.y = y + 0.3; rim.position.y = y + 0.6;
  }

  W.fur.forEach(f => { f.castShadow = false; f.receiveShadow = false; });
  // per frame: hide far chunks of small props
  W.cullChunks = cam => { for (const c of W.cull) { const dx = c.x - cam.x, dz = c.z - cam.z; c.m.visible = dx * dx + dz * dz < c.d * c.d; } };
  W.update = (dt, t) => { for (const f of W.anim) f(dt, t); };
  W.setLights = n => { W.lights.forEach((l, k) => { l.material.emissive.set(n === 4 ? '#30ff60' : '#ff2020'); l.material.emissiveIntensity = n === 4 ? 9 : (k < n ? 9 : 0); }); };
  onStage('완료');
  return W;
}
