import * as THREE from 'three';
import { polygonizeGen } from './sdf.js';
import { box, ell, cone } from './sdf.js';
import { dogParts } from './dogs.js';
import { M, furMesh, dogSolid } from './mats.js';
import { canvas, tex } from './util.js';
import { bakeMerge } from './merge.js';

function* run(gen) { let r; while (!(r = gen.next()).done) yield; return r.value; }

// Builds a dog group (time-sliced). pose: 'kart' | 'sit'
export function* buildDog(c, pose = 'kart', { cell = 0.028, furScale = 1 } = {}) {
  const parts = dogParts(c, pose);
  const g = new THREE.Group();
  const geo = yield* run(polygonizeGen(parts.body, cell));
  const solid = new THREE.Mesh(geo, dogSolid(c)); solid.castShadow = solid.receiveShadow = true; g.add(solid);
  const fur = furMesh(geo, { len: c.furLen * furScale, den: c.furDen / furScale, layers: 12, fade: 24 * furScale });
  g.add(fur);
  const nose = new THREE.Mesh(yield* run(polygonizeGen(parts.nose, 0.009)), M.nose); nose.castShadow = true; g.add(nose);
  const EG = new THREE.SphereGeometry(1, 24, 16);
  for (const e of parts.eyes) {
    const m = new THREE.Mesh(EG, M.eye); m.position.fromArray(e.p); m.scale.setScalar(e.r); g.add(m);
    const p = new THREE.Mesh(EG, M.pupil); p.scale.setScalar(e.r * 0.62); p.position.fromArray(e.p); p.position.z += e.r * 0.45; g.add(p);
  }
  bakeMerge(g, g.children.filter(m => m.material === M.eye || m.material === M.pupil));
  for (const x of parts.extras) {
    const m = new THREE.Mesh(yield* run(polygonizeGen(x.prims, x.cell)), M[x.kind]); m.castShadow = true; g.add(m);
  }
  g.userData = { fur, head: parts.head, solid };
  return g;
}

function lathe(pts, seg = 32) { return new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), seg); }
let shared = null;
function sharedParts() {
  if (shared) return shared;
  // tyre: rounded profile around the axle
  const tp = []; const R = 0.48, r0 = 0.3, w = 0.21, cr = 0.07;
  tp.push([r0, -w]);
  for (let i = 0; i <= 6; i++) { const a = -Math.PI / 2 + (i / 6) * Math.PI / 2; tp.push([R - cr + Math.cos(a) * cr, -w + cr + Math.sin(a) * cr]); }
  for (let i = 0; i <= 6; i++) { const a = (i / 6) * Math.PI / 2; tp.push([R - cr + Math.cos(a) * cr, w - cr + Math.sin(a) * cr]); }
  tp.push([r0, w]);
  const tyre = lathe(tp, 40); tyre.rotateZ(Math.PI / 2);
  const rim = lathe([[0.02, -0.12], [0.3, -0.14], [0.31, -0.08], [0.27, -0.06], [0.08, -0.02], [0.02, 0.0]], 28); rim.rotateZ(Math.PI / 2);
  const spoke = new THREE.BoxGeometry(0.04, 0.42, 0.06);
  const pipe = lathe([[0, -0.3], [0.07, -0.3], [0.075, 0.28], [0.09, 0.3], [0.09, 0.34], [0.06, 0.34], [0.06, 0.0]], 18); pipe.rotateX(Math.PI / 2);
  const wheelRing = new THREE.TorusGeometry(0.25, 0.035, 10, 32);
  shared = { tyre, rim, spoke, pipe, wheelRing };
  return shared;
}

function kartBodyPrims(c) {
  const K = c.kart, K2 = c.kart2, seat = '#2a2433', P = [];
  P.push(box([0, 0.52, -0.05], [0.95, 0.17, 1.6], 0.14, { col: K, k: 0.1 }));
  for (const s of [-1, 1]) P.push(box([s * 1.02, 0.6, -0.1], [0.27, 0.22, 0.9], 0.2, { k: 0.18 }));
  P.push(ell([0, 0.6, 1.45], [0.7, 0.26, 0.8], { k: 0.25 }));
  P.push(ell([0, 0.5, 2.02], [0.45, 0.15, 0.35], { k: 0.15 }));
  P.push(box([0, 0.37, 2.25], [1.2, 0.055, 0.22], 0.05, { k: 0.05, col: K2 }));
  for (const s of [-1, 1]) P.push(box([s * 1.2, 0.45, 2.22], [0.03, 0.13, 0.25], 0.02, { k: 0.02 }));
  P.push(box([0, 0.86, 0.85], [0.55, 0.2, 0.36], 0.17, { k: 0.16, col: K }));
  P.push(box([0, 0.78, -0.3], [0.5, 0.1, 0.36], 0.08, { k: 0.05, col: seat }));
  P.push(box([0, 1.1, -0.66], [0.52, 0.45, 0.1], 0.1, { k: 0.06, col: seat, rot: [-0.12, 0, 0] }));
  P.push(box([0, 0.82, -1.3], [0.72, 0.26, 0.38], 0.2, { k: 0.12, col: K }));
  P.push(ell([0, 1.08, -1.15], [0.24, 0.17, 0.32], { k: 0.1, col: K2 }));
  P.push(box([0, 1.43, -1.72], [1.05, 0.045, 0.26], 0.04, { k: 0.01, col: K2, rot: [0.12, 0, 0] }));
  for (const s of [-1, 1]) {
    P.push(box([s * 1.06, 1.33, -1.72], [0.03, 0.17, 0.3], 0.02, { k: 0.01 }));
    P.push(cone([s * 0.45, 0.95, -1.45], [s * 0.45, 1.4, -1.68], 0.045, 0.04, { k: 0.04, col: '#2b2730' }));
  }
  P.push(box([0, 1.2, 0.3], [0.17, 1, 2.6], 0.01, { op: 'paint', col: K2, soft: 0.012 }));
  P.push(box([0, 0.15, 0], [2, 0.2, 3], 0.01, { op: 'paint', col: '#2b2730', soft: 0.03 }));
  for (const s of [-1, 1]) P.push(box([s * 1.28, 0.62, -0.1], [0.05, 0.05, 0.7], 0.02, { op: 'paint', col: K2, soft: 0.01 }));
  return P;
}

function decalTex(c, idx) {
  return tex(canvas(256, 256, (g) => {
    g.clearRect(0, 0, 256, 256);
    g.fillStyle = '#ffffff'; g.beginPath(); g.arc(128, 128, 118, 0, Math.PI * 2); g.fill();
    g.lineWidth = 12; g.strokeStyle = c.kart2 === '#ffffff' ? '#222' : c.kart2; g.stroke();
    g.fillStyle = '#1d1a24'; g.font = 'bold 150px Jua, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(idx + 1), 128, 140);
  }), { rep: [1, 1] });
}
function sideTex(c) {
  return tex(canvas(512, 128, (g) => {
    g.clearRect(0, 0, 512, 128);
    g.fillStyle = 'rgba(255,255,255,.95)';
    const paw = (x, y, s) => { g.beginPath(); g.ellipse(x, y + 10 * s, 18 * s, 15 * s, 0, 0, 7); g.fill(); for (const [dx, dy] of [[-18, -10], [-7, -22], [7, -22], [18, -10]]) { g.beginPath(); g.ellipse(x + dx * s, y + dy * s, 6 * s, 8 * s, 0, 0, 7); g.fill(); } };
    paw(64, 70, 1.6);
    g.font = '74px Jua, sans-serif'; g.textBaseline = 'middle'; g.lineWidth = 10; g.strokeStyle = '#1d1a24'; g.strokeText(c.name, 130, 70); g.fillText(c.name, 130, 70);
  }), { rep: [1, 1] });
}

export function* buildKart(c, idx) {
  const S = sharedParts();
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const shell = new THREE.Mesh(yield* run(polygonizeGen(kartBodyPrims(c), 0.04)), M.paint);
  shell.castShadow = shell.receiveShadow = true; body.add(shell);
  // bumpers / nerf bars
  const statics = [];
  const tube = (pts, r) => { const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), 24, r, 8), M.chrome); body.add(m); statics.push(m); };
  for (const s of [-1, 1]) tube([[s * 0.85, 0.42, 1.0], [s * 1.32, 0.38, 0.75], [s * 1.34, 0.38, -0.8], [s * 0.85, 0.42, -1.05]], 0.045);
  tube([[-0.9, 0.42, -1.55], [-0.75, 0.36, -1.95], [0.75, 0.36, -1.95], [0.9, 0.42, -1.55]], 0.05);
  // exhausts
  for (const s of [-1, 1]) { const p = new THREE.Mesh(S.pipe, M.chrome); p.position.set(s * 0.42, 0.86, -1.72); p.rotation.x = -0.25; body.add(p); statics.push(p); }
  // steering
  const sw = new THREE.Group(); sw.position.set(0, 1.6, 0.8); sw.rotation.x = -1.05;
  const ring = new THREE.Mesh(S.wheelRing, M.plastic); sw.add(ring);
  for (let i = 0; i < 3; i++) { const sp = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.25, 0.025), M.darkMetal); sp.rotation.z = (i / 3) * Math.PI * 2; sp.position.set(Math.sin(sp.rotation.z) * -0.12, Math.cos(sp.rotation.z) * 0.12, 0); sw.add(sp); }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.04, 16), new THREE.MeshStandardMaterial({ color: c.kart, roughness: 0.4 })); hub.rotation.x = Math.PI / 2; sw.add(hub);
  body.add(sw); statics.push(...sw.children);
  const col = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.55, 8), M.darkMetal); col.position.set(0, 1.4, 0.98); col.rotation.x = -1.05 + Math.PI / 2; body.add(col); statics.push(col);
  // lights
  for (const s of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 8), M.headlight); hl.position.set(s * 0.42, 0.62, 1.98); hl.scale.z = 0.5; body.add(hl); statics.push(hl);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.07, 0.03), M.taillight); tl.position.set(s * 0.45, 0.82, -1.69); body.add(tl); statics.push(tl);
  }
  // decals
  const num = new THREE.Mesh(new THREE.CircleGeometry(0.26, 32), new THREE.MeshStandardMaterial({ map: decalTex(c, idx), transparent: true, roughness: 0.35, polygonOffset: true, polygonOffsetFactor: -2 }));
  num.position.set(0, 0.865, 1.52); num.rotation.x = -Math.PI / 2 + 0.28; body.add(num);
  const sm = new THREE.MeshStandardMaterial({ map: sideTex(c), transparent: true, roughness: 0.35, polygonOffset: true, polygonOffsetFactor: -2 });
  for (const s of [-1, 1]) { const d = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.3), sm); d.position.set(s * 1.295, 0.66, -0.12); d.rotation.y = s * Math.PI / 2; body.add(d); statics.push(d); }
  bakeMerge(body, statics);
  yield;
  // wheels
  const rimMat = new THREE.MeshStandardMaterial({ color: c.kart2 === '#ffffff' ? '#d9dde3' : c.kart2, metalness: 0.6, roughness: 0.3 });
  const wheels = [], pivots = [];
  for (const [x, z] of [[-1.22, 1.32], [1.22, 1.32], [-1.22, -1.28], [1.22, -1.28]]) {
    const pv = new THREE.Group(); pv.position.set(x, 0.48, z);
    const w = new THREE.Group();
    const t = new THREE.Mesh(S.tyre, M.rubber); t.castShadow = true; w.add(t);
    const r = new THREE.Mesh(S.rim, rimMat); r.scale.x = x > 0 ? 1 : -1; w.add(r);
    const rs = [r];
    for (let i = 0; i < 5; i++) { const sp = new THREE.Mesh(S.spoke, rimMat); sp.position.x = (x > 0 ? 1 : -1) * 0.1; sp.rotation.x = (i / 5) * Math.PI * 2; w.add(sp); rs.push(sp); }
    bakeMerge(w, rs);
    pv.add(w); root.add(pv); wheels.push(w); if (z > 0) pivots.push(pv);
  }
  const dog = yield* buildDog(c, 'kart');
  dog.position.set(0, 0.02, -0.12); body.add(dog);
  root.traverse(o => { if (o.isMesh && o !== dog.userData.fur) o.castShadow = true; });
  return { root, body, wheels, pivots, dog, fur: dog.userData.fur };
}
