// Dog-agility course pieces laid along the race track, plus collectible treats and a greyhound-style lure.
import * as THREE from 'three';
import * as T from './track.js';
import { canvas, tex, clamp, lerp, TAU } from './util.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { M } from './mats.js';

const { N, CX, CY, CZ, RX, RZ, SEG, wi } = T;
const stripes = (a, b, n = 8) => tex(canvas(64, 16, g => { g.fillStyle = a; g.fillRect(0, 0, 32, 16); g.fillStyle = b; g.fillRect(32, 0, 32, 16); }), { rep: [n, 1] });
export const sIdx = d => Math.round(d / SEG);
// signed sample distance from a to b along the loop
export const along = (a, b) => wi(b - a + N / 2) - N / 2;

export function buildAgility(scene, W) {
  const A = { hurdles: [], treats: [], flags: [] };
  const plastic = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.45 });
  const put = (o, i, lat, dy = 0, face = 0) => { const [x, y, z] = T.at(i, lat, dy); o.position.set(x, y, z); o.rotation.y = T.heading(i) + face; scene.add(o); o.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }); return o; };

  // ---- hurdles: one per spot, tall and bright, with a sign and chevrons painted on the road before it ----
  const barMat = new THREE.MeshStandardMaterial({ map: stripes('#ff3b30', '#ffffff', 12), emissive: '#ff2a1a', emissiveIntensity: 0.35, roughness: 0.35 });
  const postMat = new THREE.MeshStandardMaterial({ map: stripes('#ffd23f', '#241b2f', 3), roughness: 0.45 });
  postMat.map.rotation = Math.PI / 2; postMat.map.repeat.set(1, 5);
  const flagMat = new THREE.MeshStandardMaterial({ color: '#ff6f91', side: THREE.DoubleSide, roughness: 0.6 });
  const signTex = tex(canvas(1024, 160, g => { g.fillStyle = '#ffd23f'; g.fillRect(0, 0, 1024, 160); g.fillStyle = '#241b2f'; for (let x = -40; x < 1024; x += 80) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 40, 0); g.lineTo(x + 10, 160); g.lineTo(x - 30, 160); g.fill(); } g.fillStyle = '#241b2f'; g.fillRect(150, 18, 724, 124); g.fillStyle = '#ffffff'; g.font = '96px "Black Han Sans", Jua, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('▲ 허들 점프! ▲', 512, 84); }));
  const chevTex = tex(canvas(256, 256, g => { g.clearRect(0, 0, 256, 256); g.fillStyle = 'rgba(255,210,63,.95)'; for (let k = 0; k < 2; k++) { const y = 40 + k * 110; g.beginPath(); g.moveTo(20, y + 70); g.lineTo(128, y); g.lineTo(236, y + 70); g.lineTo(236, y + 100); g.lineTo(128, y + 34); g.lineTo(20, y + 100); g.closePath(); g.fill(); } }));
  const chevMat = new THREE.MeshStandardMaterial({ map: chevTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, roughness: 0.7 });
  const HB = 1.25; // bar height: the jump clears it easily
  // 'base' hurdles are out on the original course; 'many' adds the sports-day ones (3x as many); the walk has none
  for (const [i, set] of [[150, 'base'], [1330, 'base'], [2080, 'base'], ...[500, 800, 1100, 1290, 1560, 1790].map(i => [i, 'many'])]) {
    const g = new THREE.Group(), w = T.ROAD + 1.4;
    for (const s of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.34, 10.4, 12).translate(0, 5.2, 0), postMat); post.position.x = s * w; g.add(post);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.42, 14, 10), plastic('#ff6f91')); cap.position.set(s * w, 10.5, 0); g.add(cap);
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.0).translate(0.8, 0, 0), flagMat); flag.position.set(s * w, 9.8, 0); flag.rotation.y = s > 0 ? Math.PI : 0; flag.userData.dyn = true; g.add(flag); A.flags.push(flag);
      const cup = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.25, 0.5), plastic('#241b2f')); cup.position.set(s * (w - 0.2), HB - 0.2, 0); g.add(cup);
    }
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(2 * w, 2 * w * 160 / 1024), new THREE.MeshStandardMaterial({ map: signTex, side: THREE.DoubleSide, emissive: '#ffffff', emissiveMap: signTex, emissiveIntensity: 0.25 })); sign.position.y = 8.6; sign.rotation.y = Math.PI; g.add(sign);
    const pivot = new THREE.Group(); pivot.position.set(w, HB, 0); pivot.userData.dyn = true; g.add(pivot);
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 2 * w, 16).rotateZ(Math.PI / 2), barMat); bar.position.set(-w, 0, 0); pivot.add(bar);
    for (const s of [-1, 1]) { const st = new THREE.Mesh(new THREE.BoxGeometry(0.16, HB, 0.16).translate(0, HB / 2, 0), plastic('#ffffff')); st.position.set(s * (w - 0.6), 0, 0.35); g.add(st); }
    put(g, i, 0); g.userData.dyn = true; const hr = { idx: i, pivot, down: 0, set, g, chev: [], on: set === 'base' }; A.hurdles.push(hr);
    for (const d of [14, 26, 38]) { const c = new THREE.Mesh(new THREE.PlaneGeometry(9, 9).rotateX(-Math.PI / 2), chevMat); c.userData.dyn = true; hr.chev.push(c); const j = wi(i - sIdx(d)); const [x, y, z] = T.at(j, 0, 0.09); c.position.set(x, y, z); c.rotation.y = T.heading(j); scene.add(c); }
  }

  // ---- jump ramp: a trail of golden bones hanging in the flight path, only reachable mid-air ----
  const airSpots = [[6, 1.8], [12, 3.2], [18, 3.9], [24, 3.9], [30, 3.3]].flatMap(([d, h]) => [-5, 0, 5].map(lat => ({ i: wi(T.JUMP + d), lat, h: 1.4 + h + 1.3 })));
  {
    const ringG = new THREE.TorusGeometry(1.25, 0.09, 8, 28), ringM = new THREE.MeshBasicMaterial({ color: '#ffd23f', transparent: true, opacity: 0.55 });
    for (const sp of airSpots) { const [x, , z] = T.at(sp.i, sp.lat); const r = new THREE.Mesh(ringG, ringM); r.position.set(x, CY[T.JUMP] + sp.h, z); r.rotation.y = T.heading(sp.i); scene.add(r); }
  }

  // ---- A-frame in the bedroom straight ----
  const ai = 1622, aLen = 10, aH = 2.6, aW = 5;
  {
    const g = new THREE.Group(), planks = tex(canvas(64, 256, gg => { gg.fillStyle = '#4a7bd6'; gg.fillRect(0, 0, 64, 256); gg.fillStyle = '#ffd23f'; gg.fillRect(0, 0, 64, 64); gg.fillRect(0, 192, 64, 64); gg.fillStyle = 'rgba(255,255,255,.5)'; for (let y = 8; y < 256; y += 22) gg.fillRect(0, y, 64, 4); }));
    const pm = new THREE.MeshStandardMaterial({ map: planks, roughness: 0.6 });
    for (const s of [-1, 1]) { const L = Math.hypot(aLen, aH); const p = new THREE.Mesh(new THREE.BoxGeometry(aW * 2, 0.2, L), pm); p.position.set(0, aH / 2, s * aLen / 2); p.rotation.x = s * Math.atan2(aH, aLen); g.add(p); }
    const tri = new THREE.Shape(); tri.moveTo(-aLen, 0); tri.lineTo(aLen, 0); tri.lineTo(0, aH); tri.closePath();
    for (const s of [-1, 1]) { const side = new THREE.Mesh(new THREE.ShapeGeometry(tri), new THREE.MeshStandardMaterial({ color: '#2a2433', side: THREE.DoubleSide })); side.rotation.y = Math.PI / 2; side.position.x = s * aW; g.add(side); }
    put(g, ai, 0);
    A.aframe = { idx: ai, len: sIdx(aLen), h: aH, w: aW };
  }

  // ---- collectible bones: fill the zoomies gauge ----
  const boneG = mergeGeometries([new THREE.CylinderGeometry(0.2, 0.2, 1.2, 8, 1, true).rotateZ(Math.PI / 2), ...[[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([a, b]) => new THREE.SphereGeometry(0.29, 9, 7).translate(a * 0.62, b * 0.18, 0))]);
  const spots = [...airSpots];
  // [start index, pattern]: 0 centre line, 1 sweeping arc, 2 diagonal, 3 left lane, 4 right lane
  for (const [i0, pat, setOf] of [[40, 3], [318, 0], [560, 1], [860, 2], [1060, 4], [1160, 0], [1520, 1], [1700, 2], [1938, 0], [2200, 1], ...[[120, 2], [640, 1], [1000, 0], [1250, 4], [1480, 1], [1790, 3], [2120, 0]].map(([i, p]) => [i, p, 'walk'])]) for (let k = 0; k < 5; k++) {
    const i = wi(i0 + sIdx(4.5) * k), lat = pat === 0 ? 0 : pat === 1 ? Math.sin(k / 4 * Math.PI) * 7 - 3.5 : pat === 2 ? (k - 2) * 2.8 : pat === 3 ? -7 : 7; spots.push({ i, lat, set: setOf || null }); }
  const trMesh = new THREE.InstancedMesh(boneG, new THREE.MeshStandardMaterial({ color: '#fff1c9', emissive: '#ffb02e', emissiveIntensity: 1.1, roughness: 0.35 }), spots.length);
  trMesh.castShadow = true; scene.add(trMesh);
  const halo = new THREE.InstancedMesh(new THREE.PlaneGeometry(2.6, 2.6), new THREE.MeshBasicMaterial({ map: tex(canvas(64, 64, g => { const r = g.createRadialGradient(32, 32, 2, 32, 32, 32); r.addColorStop(0, 'rgba(255,220,120,.9)'); r.addColorStop(1, 'rgba(255,180,40,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); })), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), spots.length);
  halo.frustumCulled = false; scene.add(halo);
  spots.forEach(s => { const [x, y, z] = T.at(s.i, s.lat); A.treats.push({ x, y: s.h ? CY[T.JUMP] + s.h : y + 1.3, z, t: 0, air: !!s.h, set: s.set, on: !s.set }); });

  // ---- lure: a plush bunny on the inside rail, pulling the pack ----
  {
    const bunny = new THREE.Group(), white = new THREE.MeshPhysicalMaterial({ color: '#f7f3ee', roughness: 1, sheen: 1, sheenColor: new THREE.Color('#ffffff') });
    bunny.add(new THREE.Mesh(new THREE.SphereGeometry(0.75, 20, 14).scale(1, 0.85, 1.25), white));
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.5, 18, 12), white); head.position.set(0, 0.55, 0.75); bunny.add(head);
    for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.75, 4, 8), white); e.position.set(s * 0.2, 1.3, 0.6); e.rotation.z = -s * 0.15; bunny.add(e); const ei = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.55, 4, 8), new THREE.MeshStandardMaterial({ color: '#ffb3c7' })); ei.position.set(s * 0.2, 1.3, 0.7); ei.rotation.z = -s * 0.15; bunny.add(ei); }
    for (const s of [-1, 1]) { const ey = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), M.pupil); ey.position.set(s * 0.22, 0.65, 1.18); bunny.add(ey); }
    const tail = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), white); tail.position.set(0, 0.15, -0.95); bunny.add(tail);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.12, 0.12), M.chrome); arm.position.set(-0.9, -0.3, 0); bunny.add(arm);
    bunny.traverse(m => { if (m.isMesh) m.castShadow = true; }); bunny.userData.dyn = true; scene.add(bunny);
    const latR = -(T.WALL + 1.4);
    const P = []; for (let k = 0; k <= N; k += 6) { const i = k % N; P.push(new THREE.Vector3(CX[i] + RX[i] * latR, CY[i] + 0.9, CZ[i] + RZ[i] * latR)); }
    const rail = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(P, true), 1600, 0.1, 6, true), M.chrome); scene.add(rail);
    A.lure = { g: bunny, lat: latR, idx: 30 };
  }

  // ---------- runtime ----------
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), s1 = new THREE.Vector3(1, 1, 1), s0 = new THREE.Vector3(0, 0, 0);
  let cam = null; A.setCamera = c => (cam = c);
  A.update = (dt, t, leadIdx, playerIdx) => {
    for (const h of A.hurdles) { h.down = Math.max(0, h.down - dt); h.pivot.rotation.z = lerp(h.pivot.rotation.z, h.down > 0 ? 1.25 : 0, clamp(dt * 8, 0, 1)); }
    A.flags.forEach((f, k) => { f.rotation.x = Math.sin(t * 5 + k) * 0.25; f.scale.y = 1 + Math.sin(t * 7 + k * 2) * 0.08; });
    const cq = cam ? cam.quaternion : q;
    A.treats.forEach((tr, k) => { if (tr.t > 0) tr.t -= dt; const sc = tr.t > 0 || !tr.on ? s0 : s1; e.set(0, t * 2 + k, Math.sin(t * 3 + k) * 0.3); q.setFromEuler(e); v.set(tr.x, tr.y + Math.sin(t * 3 + k) * 0.2, tr.z); m4.compose(v, q, sc); trMesh.setMatrixAt(k, m4); m4.compose(v, cq, sc); halo.setMatrixAt(k, m4); });
    trMesh.instanceMatrix.needsUpdate = true; halo.instanceMatrix.needsUpdate = true;
    const L = A.lure, target = leadIdx == null ? 30 : leadIdx + sIdx(32);
    L.idx = lerp(L.idx, L.idx + along(Math.round(L.idx) % N, wi(target)), clamp(dt * 3, 0, 1));
    const [x, y, z] = T.at(wi(L.idx), L.lat); L.g.position.set(x, y + 1.1 + Math.abs(Math.sin(t * 9)) * 0.25, z); L.g.rotation.set(0, T.heading(wi(Math.round(L.idx))), 0);
  };
  // which hurdles and treat lines are out for a course
  A.setCourse = C => {
    for (const h of A.hurdles) { h.on = C.hurdles === 'many' || (C.hurdles === 'base' && h.set === 'base'); h.g.visible = h.on; h.chev.forEach(c => (c.visible = h.on)); h.down = 0; }
    for (const tr of A.treats) tr.on = !tr.set || tr.set === C.treats;
  };
  // extra ground height from the A-frame
  A.ground = (idx, f, lat) => { const af = A.aframe; if (!af || Math.abs(lat) > af.w) return 0; const d = Math.abs(along(af.idx, idx) + f) / af.len; return d < 1 ? af.h * (1 - d) : 0; };
  return A;
}
