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
  const A = { hurdles: [], poles: [], treats: [] };
  const plastic = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.45 });
  const put = (o, i, lat, dy = 0, face = 0) => { const [x, y, z] = T.at(i, lat, dy); o.position.set(x, y, z); o.rotation.y = T.heading(i) + face; scene.add(o); o.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }); return o; };

  // ---- hurdles (bar jumps) across the full road ----
  const barMat = new THREE.MeshStandardMaterial({ map: stripes('#e8453c', '#ffffff', 10), roughness: 0.4 });
  const wing = new THREE.Group();
  { const p = new THREE.Mesh(new THREE.BoxGeometry(0.35, 2.2, 0.35).translate(0, 1.1, 0), plastic('#2f6fe0')); wing.add(p); const pan = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.6, 1.6).translate(0, 1.1, 0), plastic('#ffd23f')); wing.add(pan); }
  for (const i of [480, 505, 1200, 1225, 2060, 2085]) {
    const g = new THREE.Group();
    const w = T.ROAD + 1.4;
    for (const s of [-1, 1]) { const wg = wing.clone(); wg.position.x = s * w; g.add(wg); }
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 2 * w, 10).rotateZ(Math.PI / 2), barMat); bar.position.y = 0.85; g.add(bar);
    const pivot = new THREE.Group(); g.add(pivot); pivot.position.set(w, 0.85, 0); g.remove(bar); bar.position.set(-w, 0, 0); pivot.add(bar);
    put(g, i, 0); A.hurdles.push({ idx: i, pivot, down: 0 });
  }

  // ---- weave poles on the main straight ----
  const poleG = new THREE.CylinderGeometry(0.14, 0.14, 2.6, 10).translate(0, 1.3, 0), poleM = new THREE.MeshStandardMaterial({ map: stripes('#ffffff', '#35d6a0', 6), roughness: 0.4 });
  poleM.map.repeat.set(1, 6); poleM.map.rotation = Math.PI / 2;
  for (let k = 0; k < 10; k++) { const i = 92 + sIdx(4.2) * k; const m = new THREE.Mesh(poleG, poleM); const base = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.45, 0.12, 14), plastic('#241b2f')); const g = new THREE.Group(); g.add(m, base); put(g, i, 0); A.poles.push({ idx: i, g, wob: 0 }); }
  { const sign = new THREE.Mesh(new THREE.PlaneGeometry(6, 1.4), new THREE.MeshStandardMaterial({ map: tex(canvas(512, 128, g => { g.fillStyle = '#35d6a0'; g.fillRect(0, 0, 512, 128); g.fillStyle = '#241b2f'; g.font = '68px Jua, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('위브 폴 ↯ 지그재그!', 256, 68); })), side: THREE.DoubleSide })); const g = new THREE.Group(); sign.position.y = 3.6; g.add(sign); put(g, 80, -(T.ROAD + 3), 0, Math.PI); }

  // ---- tyre jump: a hoop hanging in the ramp's flight path ----
  const hi = wi(T.JUMP + sIdx(19)), hoopY = CY[T.JUMP] + 6.0;
  {
    const g = new THREE.Group(), [x, , z] = T.at(hi, 0);
    const tyre = new THREE.Mesh(new THREE.TorusGeometry(2.5, 0.42, 16, 40), new THREE.MeshStandardMaterial({ color: '#1d1c21', roughness: 0.85, normalMap: M.tread })); tyre.position.y = hoopY - CY[hi]; g.add(tyre);
    const tape = new THREE.Mesh(new THREE.TorusGeometry(2.5, 0.44, 6, 40, Math.PI / 3), plastic('#ff6f91')); tape.position.copy(tyre.position); g.add(tape);
    for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, hoopY - CY[hi] + 3, 10), plastic('#f2b630')); p.position.set(s * 3.6, (hoopY - CY[hi] + 3) / 2 - 0.2, 0); g.add(p); }
    const top = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.35, 0.35), plastic('#f2b630')); top.position.y = hoopY - CY[hi] + 2.8; g.add(top);
    for (const s of [-1, 1]) { const ch = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.4, 4), M.chrome); ch.position.set(s * 1.4, hoopY - CY[hi] + 2.5, 0); g.add(ch); }
    g.position.set(x, CY[hi], z); g.rotation.y = T.heading(hi); scene.add(g); g.traverse(m => { if (m.isMesh) m.castShadow = true; });
    A.hoop = { idx: hi, y: hoopY, r: 2.5, g: tyre };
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

  // ---- crinkle tunnel in the park's left lane ----
  {
    const t0 = 352, tl = sIdx(20), lat0 = -6.5, R = 2.4;
    const pos = [], uv = [], ix = [], S = 28;
    for (let k = 0; k <= tl; k++) { const i = wi(t0 + k); for (let s = 0; s <= S; s++) { const a = (s / S) * Math.PI * 2, l = lat0 + Math.cos(a) * R, y = Math.sin(a) * R + R - 0.2 + Math.sin(k * 1.1) * 0.06; pos.push(CX[i] + RX[i] * l, CY[i] + y, CZ[i] + RZ[i] * l); uv.push(s / S * 6, k / tl * 8); } if (k < tl) for (let s = 0; s < S; s++) { const q = k * (S + 1) + s; ix.push(q, q + S + 1, q + 1, q + 1, q + S + 1, q + S + 2); } }
    const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); gg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); gg.setIndex(ix); gg.computeVertexNormals();
    const ring = tex(canvas(16, 64, g2 => { const c = ['#ff6f91', '#f2b630', '#35d6a0', '#7dd3fc']; for (let k = 0; k < 4; k++) { g2.fillStyle = c[k]; g2.fillRect(0, k * 16, 16, 16); } g2.fillStyle = 'rgba(0,0,0,.18)'; for (let y = 0; y < 64; y += 4) g2.fillRect(0, y, 16, 1); }));
    const m = new THREE.Mesh(gg, new THREE.MeshStandardMaterial({ map: ring, roughness: 0.55, side: THREE.DoubleSide, transparent: true, opacity: 1 })); m.castShadow = true; m.receiveShadow = true; scene.add(m);
    A.tunnel = { i0: t0, len: tl, lat: lat0, r: R, m };
  }

  // ---- collectible treats (little golden bones) ----
  const boneG = mergeGeometries([new THREE.CylinderGeometry(0.13, 0.13, 0.8, 8).rotateZ(Math.PI / 2), ...[[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([a, b]) => new THREE.SphereGeometry(0.19, 10, 8).translate(a * 0.42, b * 0.12, 0))]);
  const spots = [];
  for (const [i0, pat] of [[250, 0], [600, 1], [840, 2], [1040, 0], [1300, 1], [1700, 2], [1960, 0], [2250, 1]]) for (let k = 0; k < 5; k++) { const i = wi(i0 + sIdx(4) * k), lat = pat === 0 ? 0 : pat === 1 ? Math.sin(k / 4 * Math.PI) * 6 - 3 : (k - 2) * 2.5; spots.push({ i, lat }); }
  const trMesh = new THREE.InstancedMesh(boneG, new THREE.MeshStandardMaterial({ color: '#ffd27a', emissive: '#ff9f1c', emissiveIntensity: 1.6, roughness: 0.35, metalness: 0.3 }), spots.length);
  trMesh.castShadow = true; scene.add(trMesh);
  spots.forEach(s => { const [x, y, z] = T.at(s.i, s.lat); A.treats.push({ x, y: y + 1.2, z, t: 0 }); });

  // ---- lure: a plush bunny on the inside rail, pulling the pack ----
  {
    const bunny = new THREE.Group(), white = new THREE.MeshPhysicalMaterial({ color: '#f7f3ee', roughness: 1, sheen: 1, sheenColor: new THREE.Color('#ffffff') });
    bunny.add(new THREE.Mesh(new THREE.SphereGeometry(0.75, 20, 14).scale(1, 0.85, 1.25), white));
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.5, 18, 12), white); head.position.set(0, 0.55, 0.75); bunny.add(head);
    for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.75, 4, 8), white); e.position.set(s * 0.2, 1.3, 0.6); e.rotation.z = -s * 0.15; bunny.add(e); const ei = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.55, 4, 8), new THREE.MeshStandardMaterial({ color: '#ffb3c7' })); ei.position.set(s * 0.2, 1.3, 0.7); ei.rotation.z = -s * 0.15; bunny.add(ei); }
    for (const s of [-1, 1]) { const ey = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), M.pupil); ey.position.set(s * 0.22, 0.65, 1.18); bunny.add(ey); }
    const tail = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), white); tail.position.set(0, 0.15, -0.95); bunny.add(tail);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.12, 0.12), M.chrome); arm.position.set(-0.9, -0.3, 0); bunny.add(arm);
    bunny.traverse(m => { if (m.isMesh) m.castShadow = true; }); scene.add(bunny);
    const latR = -(T.WALL + 1.4);
    const P = []; for (let k = 0; k <= N; k += 6) { const i = k % N; P.push(new THREE.Vector3(CX[i] + RX[i] * latR, CY[i] + 0.9, CZ[i] + RZ[i] * latR)); }
    const rail = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(P, true), 1600, 0.1, 6, true), M.chrome); scene.add(rail);
    A.lure = { g: bunny, lat: latR, idx: 30 };
  }

  // ---------- runtime ----------
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), s1 = new THREE.Vector3(1, 1, 1), s0 = new THREE.Vector3(0, 0, 0);
  A.update = (dt, t, leadIdx, playerIdx) => {
    { const tn = A.tunnel, near = playerIdx != null && along(tn.i0, playerIdx) > -30 && along(tn.i0, playerIdx) < tn.len + 4; tn.m.material.opacity = lerp(tn.m.material.opacity, near ? 0.35 : 1, clamp(dt * 6, 0, 1)); tn.m.material.depthWrite = tn.m.material.opacity > 0.95; }
    for (const h of A.hurdles) { h.down = Math.max(0, h.down - dt); h.pivot.rotation.z = lerp(h.pivot.rotation.z, h.down > 0 ? 1.25 : 0, clamp(dt * 8, 0, 1)); }
    for (const p of A.poles) { p.wob *= Math.pow(0.02, dt); p.g.rotation.z = Math.sin(t * 20) * p.wob; }
    A.treats.forEach((tr, k) => { if (tr.t > 0) tr.t -= dt; e.set(0, t * 2 + k, Math.sin(t * 3 + k) * 0.3); q.setFromEuler(e); v.set(tr.x, tr.y + Math.sin(t * 3 + k) * 0.2, tr.z); m4.compose(v, q, tr.t > 0 ? s0 : s1); trMesh.setMatrixAt(k, m4); });
    trMesh.instanceMatrix.needsUpdate = true;
    const L = A.lure, target = leadIdx == null ? 30 : leadIdx + sIdx(32);
    L.idx = lerp(L.idx, L.idx + along(Math.round(L.idx) % N, wi(target)), clamp(dt * 3, 0, 1));
    const [x, y, z] = T.at(wi(L.idx), L.lat); L.g.position.set(x, y + 1.1 + Math.abs(Math.sin(t * 9)) * 0.25, z); L.g.rotation.set(0, T.heading(wi(Math.round(L.idx))), 0);
  };
  // extra ground height from the A-frame
  A.ground = (idx, f, lat) => { const af = A.aframe; if (!af || Math.abs(lat) > af.w) return 0; const d = Math.abs(along(af.idx, idx) + f) / af.len; return d < 1 ? af.h * (1 - d) : 0; };
  return A;
}
