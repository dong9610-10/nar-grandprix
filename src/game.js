import * as THREE from 'three';
import * as T from './track.js';
import { clamp, lerp, wrapA, TAU, canvas, tex } from './util.js';
import { sfx, bark, yip, whine, howl, pant, paw, whistle, cheer, ambience, music } from './audio.js';
import { buildAgility, along, sIdx } from './agility.js';
import { initLap, advance as advanceLap } from './laps.js';
import { buildFun } from './fun.js';
import { batchStatic } from './batch.js';
import { buildShortcuts } from './shortcuts.js';
import { courseOf } from './courses.js';
import { CHARS } from './dogs.js';
import { animateRunner } from './runner.js';
import { M } from './mats.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const { N, CX, CY, CZ, TX, TZ, RX, RZ, SEG, LEN, wi } = T;
export const LAPS = 3;
export const DIFF = { easy: { ai: 0.86, n: '쉬움' }, normal: { ai: 0.95, n: '보통' }, hard: { ai: 1.03, n: '어려움' } };

export const ITEMS = {
  bone: { t: 'speed', n: '뼈다귀 부스트', d: '쓰면 잠깐 엄청 빨라져요', svg: '<svg viewBox="0 0 64 64"><path d="M18 26a7 7 0 1 1 8-8l14 14a7 7 0 1 1 8 8 7 7 0 1 1-8 8L26 34a7 7 0 1 1-8-8z" fill="#fff8e7" stroke="#241b2f" stroke-width="3"/></svg>' },
  ball: { t: 'atk', n: '테니스공', d: '바로 앞 강아지에게 날아가 맞혀요', svg: '<svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="22" fill="#d7f23b" stroke="#241b2f" stroke-width="3"/><path d="M14 20c10 6 10 18 0 24M50 20c-10 6-10 18 0 24" fill="none" stroke="#fff" stroke-width="4"/></svg>' },
  mud: { t: 'trap', n: '진흙 웅덩이', d: '뒤에 떨어뜨려 따라오는 강아지를 미끄러뜨려요', svg: '<svg viewBox="0 0 64 64"><path d="M10 40c0-8 8-10 12-14 6-6 16-4 20 0 6 0 14 4 12 12 0 8-10 10-22 10S10 46 10 40z" fill="#7a4a24" stroke="#241b2f" stroke-width="3"/><circle cx="26" cy="36" r="4" fill="#a8703f"/><circle cx="40" cy="40" r="3" fill="#a8703f"/></svg>' },
  jerky: { t: 'speed', n: '육포 3개', d: '한 번 누를 때마다 짧게 빨라져요 (3번)', svg: '<svg viewBox="0 0 64 64"><g stroke="#241b2f" stroke-width="3" stroke-linejoin="round"><path d="M10 22l18-8 6 10-18 8z" fill="#a4512b"/><path d="M28 34l20-6 4 11-20 6z" fill="#b8612f"/><path d="M14 44l16-4 3 10-16 4z" fill="#933f22"/></g></svg>' },
  squeak: { t: 'atk', n: '삑삑이', d: '주변 강아지들을 깜짝 놀라게 해요', svg: '<svg viewBox="0 0 64 64"><ellipse cx="30" cy="36" rx="20" ry="16" fill="#ff6f91" stroke="#241b2f" stroke-width="3"/><circle cx="44" cy="22" r="10" fill="#ff6f91" stroke="#241b2f" stroke-width="3"/><path d="M53 22l8-3-7 7z" fill="#f2b630" stroke="#241b2f" stroke-width="2"/><circle cx="46" cy="20" r="2" fill="#241b2f"/></svg>' },
  zoom: { t: 'speed', n: '우다다!', d: '무적 질주! 부딪힌 강아지는 튕겨나가요', svg: '<svg viewBox="0 0 64 64"><path d="M36 4L14 36h14l-6 24 28-34H36z" fill="#f2b630" stroke="#241b2f" stroke-width="3" stroke-linejoin="round"/></svg>' },
  squirrel: { t: 'atk', n: '다람쥐', d: '1등 강아지에게 달려가서 정신 팔리게 해요', svg: '<svg viewBox="0 0 64 64"><path d="M40 52c14-2 20-16 14-28-4-8-14-8-16-2 6-2 10 4 8 10-2 8-10 10-14 8" fill="#c27a3a" stroke="#241b2f" stroke-width="3"/><ellipse cx="26" cy="40" rx="13" ry="12" fill="#a8622c" stroke="#241b2f" stroke-width="3"/><circle cx="20" cy="24" r="9" fill="#a8622c" stroke="#241b2f" stroke-width="3"/><path d="M14 17l-2-8 7 5zM24 15l2-8 3 8z" fill="#a8622c" stroke="#241b2f" stroke-width="2"/><circle cx="17" cy="23" r="2" fill="#241b2f"/><ellipse cx="26" cy="44" rx="6" ry="5" fill="#f1dcc0"/></svg>' },
  bell: { t: 'dis', n: '초인종 딩동', d: '앞에 있는 강아지들이 전부 멈춰서 짖어요', svg: '<svg viewBox="0 0 64 64"><path d="M32 8c-11 0-17 9-17 20v10l-6 8h46l-6-8V28c0-11-6-20-17-20z" fill="#f2b630" stroke="#241b2f" stroke-width="3" stroke-linejoin="round"/><circle cx="32" cy="52" r="6" fill="#f2b630" stroke="#241b2f" stroke-width="3"/><path d="M8 18c-3 5-3 11 0 16M56 18c3 5 3 11 0 16" fill="none" stroke="#241b2f" stroke-width="3" stroke-linecap="round"/></svg>' },
  frisbee: { t: 'atk', n: '프리스비', d: '앞으로 쭉 날아가 길 위의 강아지를 모두 맞혀요', svg: '<svg viewBox="0 0 64 64"><ellipse cx="32" cy="36" rx="27" ry="13" fill="#ff5a3c" stroke="#241b2f" stroke-width="3"/><ellipse cx="32" cy="33" rx="16" ry="6" fill="#ff9a7b" stroke="#241b2f" stroke-width="2.5"/><path d="M6 20c5-3 10-5 16-6M44 12c6 1 10 3 14 6" stroke="#241b2f" stroke-width="3" fill="none" stroke-linecap="round"/></svg>' },
  bubble: { t: 'def', n: '비눗방울 방패', d: '10초 동안 공격을 한 번 막아줘요', svg: '<svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="25" fill="#bfe9ff" fill-opacity=".75" stroke="#241b2f" stroke-width="3"/><path d="M17 25a16 16 0 0 1 12-11" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round"/><circle cx="44" cy="44" r="4" fill="#fff"/><path d="M26 38c0-4 12-4 12 0" stroke="#ff6f91" stroke-width="3" fill="none" stroke-linecap="round"/></svg>' },
  sniff: { t: 'def', n: '킁킁 코', d: '바로 앞 강아지의 아이템(없으면 뼈다귀)을 훔쳐와요', svg: '<svg viewBox="0 0 64 64"><path d="M32 18c14 0 24 6 24 16 0 9-10 14-24 14S8 43 8 34c0-10 10-16 24-16z" fill="#3a2e3f" stroke="#241b2f" stroke-width="3"/><ellipse cx="22" cy="35" rx="5" ry="7" fill="#0f0b12"/><ellipse cx="42" cy="35" rx="5" ry="7" fill="#0f0b12"/><path d="M20 25c4-2 8-2 10 0" stroke="#8a7a90" stroke-width="3" fill="none" stroke-linecap="round"/><path d="M5 12l6 5M59 12l-6 5M32 3v8" stroke="#f2b630" stroke-width="3.5" stroke-linecap="round"/></svg>' },
  cloud: { t: 'dis', n: '목욕 비구름', d: '앞의 강아지 3마리 머리 위에 비가 내려 4초 동안 느려져요', svg: '<svg viewBox="0 0 64 64"><path d="M16 38a10 10 0 0 1 2-20 14 14 0 0 1 26-2 11 11 0 0 1 4 22z" fill="#cfd6e4" stroke="#241b2f" stroke-width="3" stroke-linejoin="round"/><path d="M20 46l-3 9M32 46l-3 9M44 46l-3 9" stroke="#3aa0ff" stroke-width="4" stroke-linecap="round"/></svg>' },
  whistle: { t: 'speed', n: '주인 휘파람', d: '주인이 불러요! 바로 앞 강아지 뒤까지 순간이동 (최대 35m, 추월은 못 해요)', svg: '<svg viewBox="0 0 64 64"><path d="M8 30h28a14 14 0 1 1-4 18H16a8 8 0 0 1-8-8z" fill="#c9d2dc" stroke="#241b2f" stroke-width="3" stroke-linejoin="round"/><rect x="8" y="23" width="13" height="9" rx="2" fill="#c9d2dc" stroke="#241b2f" stroke-width="3"/><circle cx="44" cy="40" r="5" fill="#241b2f"/><path d="M40 15l4-8M50 20l8-6M54 30h8" stroke="#f2b630" stroke-width="3.5" stroke-linecap="round"/></svg>' },
  sausage: { t: 'trap', n: '소시지 미끼', d: '뒤에 놓으면 밟은 강아지가 멈춰서 먹느라 정신없어요', svg: '<svg viewBox="0 0 64 64"><ellipse cx="32" cy="46" rx="26" ry="8" fill="#fff8e7" stroke="#241b2f" stroke-width="3"/><path d="M12 36c4-14 36-14 40 0 2 6-4 8-8 4-6-6-18-6-24 0-4 4-10 2-8-4z" fill="#d9553a" stroke="#241b2f" stroke-width="3" stroke-linejoin="round"/><path d="M22 30l4 3M32 28l3 3M41 30l3 3" stroke="#f2b630" stroke-width="2.5" stroke-linecap="round"/></svg>' },
};
export const ITAGS = { speed: ['속도', '#35d6a0'], atk: ['공격', '#ff6f91'], trap: ['함정', '#c27a3a'], dis: ['방해', '#7c4ddb'], def: ['방어·특수', '#3aa0ff'] };
const IKEYS = Object.keys(ITEMS);
function rollItem(r) { // r: 0 = leader .. 1 = last. Catch-up items only go to the back of the pack.
  const w = { mud: 18 * (1 - r) + 3, ball: 16 + 5 * (1 - r), squeak: 11 - 5 * r, bone: 12 + 8 * r, jerky: 2 + 16 * r, zoom: r > 0.45 ? 22 * (r - 0.4) : 0, squirrel: r > 0.25 ? 20 * (r - 0.2) : 0, bell: r > 0.55 ? 16 * (r - 0.5) : 0,
    frisbee: 10 + 5 * (1 - r), bubble: 6 + 10 * (1 - r), sausage: 12 * (1 - r) + 2, sniff: r > 0.15 ? 10 : 3, cloud: r > 0.35 ? 16 * (r - 0.3) : 0, whistle: r > 0.7 ? 16 * (r - 0.65) : 0 };
  let s = 0; for (const k in w) s += w[k]; let x = Math.random() * s; for (const k in w) { x -= w[k]; if (x <= 0) return k; } return 'bone';
}

export { rollItem };
export function createGame(R, W, KV, ui) {
  const scene = R.scene, camera = R.camera;
  const AG = buildAgility(scene, W); AG.setCamera(camera);
  const FUN = buildFun(scene, W);
  const SC = buildShortcuts(scene, W);
  AG.setCourse(courseOf('gp'));
  const BATCH = batchStatic(scene); console.log('static batch', BATCH.before, '->', BATCH.after, 'lod', BATCH.lod);
  const PITCH = { nar: 0.95, bori: 1.1, kong: 1.15, daun: 1.08, choco: 1.0, gureum: 1.35, jeom: 0.9, kkami: 0.78, happy: 1.0 };
  const surfaceOf = k => !k.onRoad ? 'grass' : ({ 3: 'brick', 4: 'planks', 5: 'mat' })[T.ZONE[k.idx]] || 'asphalt';
  // ---------- particles ----------
  function pointsSys(max, size, additive, texDraw) {
    const g = new THREE.BufferGeometry(), pos = new Float32Array(max * 3), col = new Float32Array(max * 4);
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 4));
    const m = new THREE.PointsMaterial({ size, map: tex(canvas(64, 64, texDraw)), vertexColors: true, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, sizeAttenuation: true });
    const p = new THREE.Points(g, m); p.frustumCulled = false; scene.add(p);
    const parts = Array.from({ length: max }, () => ({ life: 0 })); let head = 0, alive = 0, idle = false; const c = new THREE.Color();
    return {
      emit(x, y, z, vx, vy, vz, life, colr, a = 1, grav = 6) { const q = parts[head]; head = (head + 1) % max; c.set(colr); Object.assign(q, { x, y, z, vx, vy, vz, life, max: life, r: c.r, g: c.g, b: c.b, a, grav }); alive = Math.max(alive, life); },
      update(dt) {
        if (alive <= 0) { if (!idle) { idle = true; for (let i = 0; i < max; i++) { pos[i * 3 + 1] = -999; col[i * 4 + 3] = 0; } g.attributes.position.needsUpdate = true; g.attributes.color.needsUpdate = true; } return; }
        alive -= dt; idle = false;
        for (let i = 0; i < max; i++) {
          const q = parts[i], j = i * 3, k = i * 4;
          if (q.life > 0) { q.life -= dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; q.vy -= q.grav * dt; const f = Math.max(q.life / q.max, 0); pos[j] = q.x; pos[j + 1] = q.y; pos[j + 2] = q.z; col[k] = q.r; col[k + 1] = q.g; col[k + 2] = q.b; col[k + 3] = f * q.a; }
          else { pos[j + 1] = -999; col[k + 3] = 0; }
        }
        g.attributes.position.needsUpdate = true; g.attributes.color.needsUpdate = true;
      },
    };
  }
  const soft = (g) => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.4, 'rgba(255,255,255,.6)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); };
  const sparks = pointsSys(700, 0.7, true, soft);
  const smoke = pointsSys(500, 2.6, false, soft);
  const dust = pointsSys(500, 1.1, false, soft);
  // ---------- paw prints (replace tyre skid marks) ----------
  const pawTex = tex(canvas(64, 64, (g) => { g.fillStyle = '#ffffff'; g.beginPath(); g.ellipse(32, 40, 13, 11, 0, 0, 7); g.fill(); for (const [x, y] of [[17, 24], [26, 14], [38, 14], [47, 24]]) { g.beginPath(); g.ellipse(x, y, 5, 6.5, 0, 0, 7); g.fill(); } }));
  const SK = 700, skid = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.7, 0.7).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#2a2018', map: pawTex, transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }), SK);
  skid.frustumCulled = false; skid.count = 0; scene.add(skid); let skHead = 0; const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), e4 = new THREE.Euler(), v4 = new THREE.Vector3(), s4 = new THREE.Vector3(1, 1, 1);
  function skidAt(x, y, z, h) { e4.set(0, h + Math.PI, 0); q4.setFromEuler(e4); v4.set(x, y + 0.08, z); m4.compose(v4, q4, s4); skid.setMatrixAt(skHead, m4); skHead = (skHead + 1) % SK; skid.count = Math.min(skid.count + 1, SK); skid.instanceMatrix.needsUpdate = true; }

  // ---------- item visuals ----------
  const ballTex = tex(canvas(256, 128, (g, w, h) => { g.fillStyle = '#d4ec3a'; g.fillRect(0, 0, w, h); g.strokeStyle = '#fbfbf0'; g.lineWidth = 9; g.beginPath(); for (let x = 0; x <= w; x += 4) g.lineTo(x, h / 2 + Math.sin(x / w * TAU * 2) * h * 0.28); g.stroke(); }));
  const ballMat = new THREE.MeshPhysicalMaterial({ map: ballTex, roughness: 1, sheen: 1, sheenColor: new THREE.Color('#f4ffb0') }), ballGeo = new THREE.SphereGeometry(0.8, 24, 16);
  const mudMat = new THREE.MeshPhysicalMaterial({ color: '#4a2d16', roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.15, normalMap: R.scene.userData.waterN || null });
  const mudGeo = new THREE.CircleGeometry(2.7, 28).rotateX(-Math.PI / 2);
  { const p = mudGeo.attributes.position; for (let i = 1; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), r = 1 + 0.18 * Math.sin(a * 5) + 0.1 * Math.sin(a * 9); p.setX(i, p.getX(i) * r); p.setZ(i, p.getZ(i) * r); } }
  const ringMat = new THREE.MeshBasicMaterial({ color: '#ff6f91', transparent: true, opacity: 0.8, depthWrite: false });
  const balls = [], muds = [], rings = [], squirrels = [], bells = [], fris = [], saus = [];
  // frisbee, sausage bait, bubble shield, bath cloud
  const frisMat = new THREE.MeshStandardMaterial({ color: '#ff5a3c', roughness: 0.4 }), frisRim = new THREE.MeshStandardMaterial({ color: '#ffd23f', roughness: 0.4 });
  const frisGeo = new THREE.CylinderGeometry(1.25, 1.1, 0.22, 28), frisRingGeo = new THREE.TorusGeometry(0.7, 0.09, 6, 28).rotateX(Math.PI / 2);
  function frisMesh() { const g = new THREE.Group(); g.add(new THREE.Mesh(frisGeo, frisMat)); const r = new THREE.Mesh(frisRingGeo, frisRim); r.position.y = 0.12; g.add(r); g.traverse(m => { if (m.isMesh) m.castShadow = true; }); return g; }
  const sausMat = new THREE.MeshStandardMaterial({ color: '#c9472f', roughness: 0.35 }), plateMat = new THREE.MeshStandardMaterial({ color: '#fff8e7', roughness: 0.5 });
  const sausGeo = new THREE.CapsuleGeometry(0.34, 1.5, 6, 12).rotateZ(Math.PI / 2), plateGeo = new THREE.CylinderGeometry(1.3, 1.1, 0.14, 24);
  function sausMesh() { const g = new THREE.Group(); const p = new THREE.Mesh(plateGeo, plateMat); p.position.y = 0.07; g.add(p); for (const [dx, dz, ry] of [[0, -0.3, 0.2], [0.1, 0.35, -0.3]]) { const m = new THREE.Mesh(sausGeo, sausMat); m.position.set(dx, 0.45, dz); m.rotation.y = ry; g.add(m); } g.scale.setScalar(1.25); return g; }
  const bubMat = new THREE.MeshStandardMaterial({ color: '#bfe9ff', emissive: '#4cc9ff', emissiveIntensity: 0.35, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.3, depthWrite: false });
  const bubGeo = new THREE.SphereGeometry(1, 24, 16);
  const cloudMat = new THREE.MeshStandardMaterial({ color: '#8d97aa', roughness: 1 });
  const cloudGeo = (() => { const parts = [[0, 0, 0, 1], [0.9, -0.1, 0.2, 0.75], [-0.9, -0.1, -0.1, 0.8], [0.3, 0.35, -0.5, 0.7], [-0.4, 0.2, 0.55, 0.65]].map(([x, y, z, r]) => new THREE.SphereGeometry(r, 12, 9).translate(x, y, z)); return mergeGeometries(parts); })();
  // squirrel: chases down the leader
  const sqBody = new THREE.MeshStandardMaterial({ color: '#a8622c', roughness: 0.9 }), sqBelly = new THREE.MeshStandardMaterial({ color: '#f1dcc0', roughness: 0.9 }), sqTail = new THREE.MeshPhysicalMaterial({ color: '#c27a3a', roughness: 1, sheen: 1, sheenColor: new THREE.Color('#ffd9a8') });
  function squirrelMesh() {
    const g = new THREE.Group(), body = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 12).scale(0.8, 0.75, 1.15), sqBody); body.position.y = 0.6; g.add(body);
    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.38, 12, 10).scale(0.8, 0.8, 1), sqBelly); belly.position.set(0, 0.5, 0.18); g.add(belly);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.34, 14, 12), sqBody); head.position.set(0, 0.95, 0.55); g.add(head);
    for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.24, 8), sqBody); e.position.set(s * 0.17, 1.27, 0.5); g.add(e); const ey = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), M.pupil); ey.position.set(s * 0.17, 1.02, 0.83); g.add(ey); }
    const tail = new THREE.Group(); tail.position.set(0, 0.75, -0.5); g.add(tail);
    for (let i = 0; i < 6; i++) { const a = i / 5 * 2.6, b = new THREE.Mesh(new THREE.SphereGeometry(0.3 + 0.06 * Math.sin(a), 10, 8), sqTail); b.position.set(0, Math.sin(a) * 0.9, -Math.cos(a) * 0.55 + 0.1); tail.add(b); }
    g.userData.tail = tail; g.scale.setScalar(1.35); g.traverse(m => { if (m.isMesh) m.castShadow = true; }); return g;
  }
  // "딩동!" bubble over a distracted dog
  const bellTex = tex(canvas(256, 128, (g, w, h) => { g.fillStyle = '#fff8e7'; g.strokeStyle = '#241b2f'; g.lineWidth = 8; g.beginPath(); g.roundRect(8, 8, w - 16, h - 36, 30); g.fill(); g.stroke(); g.beginPath(); g.moveTo(110, h - 30); g.lineTo(128, h - 6); g.lineTo(146, h - 30); g.fill(); g.stroke(); g.fillStyle = '#241b2f'; g.font = '56px "Black Han Sans", Jua, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('딩동? 멍!', w / 2, 52); }));
  function bellFx(k) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: bellTex, depthWrite: false, transparent: true, fog: false })); s.scale.set(4, 2, 1); scene.add(s); bells.push({ s, k, t: 0 }); }
  // crown that floats over whoever is leading
  const crown = new THREE.Group();
  { const gold = new THREE.MeshStandardMaterial({ color: '#ffcc33', metalness: 1, roughness: 0.25, emissive: '#7a4a00', emissiveIntensity: 0.4 }), band = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.6, 0.35, 20, 1, true), gold); band.material.side = THREE.DoubleSide; crown.add(band);
    for (let i = 0; i < 6; i++) { const a = i / 6 * TAU, sp = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.45, 8), gold); sp.position.set(Math.cos(a) * 0.55, 0.38, Math.sin(a) * 0.55); crown.add(sp); const j = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), new THREE.MeshStandardMaterial({ color: ['#ff3b6b', '#3bb8ff', '#35d6a0'][i % 3], roughness: 0.2 })); j.position.set(Math.cos(a) * 0.6, 0.02, Math.sin(a) * 0.6); crown.add(j); } }
  crown.visible = false; scene.add(crown);


  // ---------- labels ----------
  function labelTex(text, col) { return tex(canvas(256, 64, (g, w, h) => { g.font = '40px Jua, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 8; g.strokeStyle = '#241b2f'; g.strokeText(text, w / 2, h / 2 + 2); g.fillStyle = col; g.fillText(text, w / 2, h / 2 + 2); })); }
  function label(text, col) {
    const t = tex(canvas(256, 64, (g, w, h) => { g.font = '40px Jua, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 8; g.strokeStyle = '#241b2f'; g.strokeText(text, w / 2, h / 2 + 2); g.fillStyle = col; g.fillText(text, w / 2, h / 2 + 2); }));
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthWrite: false, transparent: true, fog: false })); s.scale.set(4.0, 1.0, 1); scene.add(s); return s;
  }

  // ---------- state ----------
  const G = { course: 'gp', laps: LAPS, assist: true, state: 'menu', karts: [], player: null, raceT: 0, cdT: 0, finishOrder: [], sel: 0, diff: 'normal', paused: false, startPress: -1, resultT: 0, wrongT: 0, camYaw: 0, leader: -1, lastLapMsg: 0, shake: 0, camRoll: 0, orbit: 0 };
  const inp = { left: 0, right: 0, gas: 0, brake: 0, drift: 0, item: 0, touch: false };
  G.inp = inp;
  const prepped = new Set();
  function prep(ci) { const v = KV[ci]; if (!v || prepped.has(ci)) return v; prepped.add(ci); v.baseScale = v.root.scale.x; v.root.visible = false; scene.add(v.root); v.label = label(CHARS[ci].name, CHARS[ci].kart); v.label.visible = false; return v; }
  G.prep = prep;

  function newKart(ci, isP) {
    const c = CHARS[ci], v = prep(ci);
    return { c, ci, isP, v, x: 0, y: 0, z: 0, vy: 0, air: false, gPrev: 0, idx: 0, lat: 0, h: 0, speed: 0, vx: 0, vz: 0, lap: -1, cp: 8, prog: 0, boost: 0, zoom: 0, spin: 0, spinA: 0, drift: 0, dDir: 0, charge: 0, hop: 0, item: null, cnt: 0, roll: 0, steer: 0,
      maxS: 35 + c.spd * 1.6, acc: 15 + c.acc * 3, turn: 1.5 + c.hdl * 0.16, rb: 1, aiLat: 0, aiLatT: 0, aiItemT: 2, fin: false, finT: 0, lapT: [], lapStart: 0, rank: 0, padCd: 0, skill: 1, skidD: 0, pitch: 0, treats: 0, stun: 0, draft: 0, jumpQ: false, hopCd: 0, pantN: 0, afDone: false, shield: 0, wet: 0 };
  }
  function groundY(k) {
    const f = ((k.x - CX[k.idx]) * TX[k.idx] + (k.z - CZ[k.idx]) * TZ[k.idx]) / SEG;
    let g = T.heightAtIdx(k.idx + f);
    g += AG.ground(k.idx, f, k.lat);
    if (W.ramp && Math.abs(k.lat) < 7) { const d = wi(W.ramp.idx - k.idx + N / 2) - N / 2 - f; if (d >= 0 && d < W.ramp.len) g += 1.4 * (1 - d / W.ramp.len); }
    return g;
  }
  // laps: ordered checkpoints (laps.js), so reversing, rocking over the line or index jumps never add a lap
  function lapStep(k, prev) {
    const ev = advanceLap(k, prev, k.idx, N);
    if (ev === 'lap') {
      if (k.lap >= 1) k.lapT.push(G.raceT - k.lapStart); k.lapStart = G.raceT;
      if (k.lap >= G.laps && !k.fin) { k.fin = true; k.finT = G.raceT; G.finishOrder.push(k); if (k.isP) playerFinish(); }
      else if (k.isP && k.lap >= 0) { if (k.lap === G.laps - 1) { ui.flash('마지막 랩!', 1.5, 1); sfx('lap'); music('final'); } else if (k.lap > 0) { ui.flash('LAP ' + (k.lap + 1), 1, 1); sfx('lap'); } }
    } else if (ev === 'skip' && k.isP && G.state === 'race') ui.flash('코스를 한 바퀴 다 돌아야 랩이 인정돼요', 1.4, 1);
    k.prog = k.lap + k.idx / N;
  }
  // cfg (multiplayer): { grid: [{ ci, kind: 'player'|'ai'|'remote', key }] }
  function setupRace(cfg) {
    clearItems();
    G.karts.forEach(k => { k.v.root.visible = false; k.v.label.visible = false; });
    G.karts = []; G.mp = cfg || null;
    { const C = courseOf(G.course); G.laps = C.laps; AG.setCourse(C); SC.setCourse(C.sc); }
    let grid = cfg && cfg.grid;
    if (!grid) { const others = []; for (let i = 0; i < CHARS.length; i++) if (i !== G.sel) others.push(i); for (let i = others.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [others[i], others[j]] = [others[j], others[i]]; } const order = others.slice(0, 7); order.splice(5, 0, G.sel); grid = order.map(ci => ({ ci, kind: ci === G.sel ? 'player' : 'ai' })); }
    grid.forEach((gEnt, gi) => {
      const ci = gEnt.ci, k = newKart(ci, gEnt.kind === 'player'); const back = 10 + gi * 7.5, lat = gi % 2 ? 4.5 : -4.5, fi = N - back / SEG;
      k.remote = gEnt.kind === 'remote'; k.key = gEnt.key || 'b:' + ci; k.name = gEnt.name || '';
      { const want = k.name && k.key.startsWith('p:') ? k.name : CHARS[ci].name; if (k.v.labelText !== want) { k.v.label.material.map = labelTex(want, CHARS[ci].kart); k.v.label.material.needsUpdate = true; k.v.labelText = want; } }
      const [x, y, z] = T.at(fi, lat); Object.assign(k, { x, y, z, idx: wi(Math.round(fi)), aiLat: lat, skill: 0.95 + Math.random() * 0.07 });
      k.h = T.heading(k.idx); T.project(k, true); k.gPrev = k.y = groundY(k); initLap(k); SC.reset(k);
      k.v.root.visible = true; k.v.label.visible = !k.isP;
      G.karts.push(k); if (k.isP) G.player = k;
    });
    G.look = null; G.camBack = 8;
    G.raceT = 0; G.cdT = 0; G.finishOrder = []; G.state = 'countdown'; G.startPress = -1; G.camYaw = G.player.h; G.wrongT = 0; G.leader = -1; G.paused = false;
    W.setLights(0); W.boxes.forEach(b => { b.t = 0; b.g.visible = true; });
    skid.count = 0; skHead = 0; AG.hurdles.forEach(h => h.down = 0); AG.treats.forEach(tr => tr.t = 0); AG.lure.idx = 30;
    ranks();
    if (W.setScreen) W.setScreen('곧 출발!', `${courseOf(G.course).n} · ${DIFF[G.diff].n}`);
  }
  function clearItems() { for (const b of fris) scene.remove(b.m); fris.length = 0; for (const b of saus) scene.remove(b.m); saus.length = 0; G.karts.forEach(k => { k.shield = 0; k.wet = 0; if (k.bubM) k.bubM.visible = false; if (k.cloudM) k.cloudM.visible = false; }); for (const b of squirrels) scene.remove(b.m); squirrels.length = 0; for (const b of bells) scene.remove(b.s); bells.length = 0; for (const b of balls) scene.remove(b.m); balls.length = 0; for (const m of muds) scene.remove(m.m); muds.length = 0; for (const r of rings) scene.remove(r.m); rings.length = 0; }
  function showcase() {
    G.state = 'menu'; clearItems();
    KV.forEach((v, ci) => { if (v && v.label) { v.root.visible = false; v.label.visible = false; } });
    const v = prep(G.sel); if (!v) return; v.root.visible = true; v.root.rotation.set(0, 0, 0); v.root.position.set(W.podium.x, W.podium.y, W.podium.z); v.root.scale.setScalar(v.baseScale);
  }

  function hit(k, msg) {
    if (k.remote) { if (G.onRemoteHit) G.onRemoteHit(k, msg); return; }
    if (k.zoom > 0 || k.spin > 0 || (k.fin && !k.isP)) return;
    if (k.shield > 0) { popShield(k); return; }
    k.spin = 1.1; k.drift = 0; k.charge = 0; k.boost = 0;
    for (let i = 0; i < 16; i++) sparks.emit(k.x, k.y + 3.4, k.z, (Math.random() - 0.5) * 8, 4 + Math.random() * 4, (Math.random() - 0.5) * 8, 0.9, '#ffe066');
    if (k.treats > 0) { const lost = Math.min(3, k.treats); k.treats -= lost; for (let i = 0; i < lost * 4; i++) sparks.emit(k.x, k.y + 2, k.z, (Math.random() - 0.5) * 9, 4 + Math.random() * 4, (Math.random() - 0.5) * 9, 0.9, '#ffd27a'); if (k.isP) ui.bones(k, -lost); }
    if (k.isP) { whine(PITCH[k.c.id]); ui.flash(msg || '깨갱!'); G.shake = 0.8; buzz([60, 40, 60]); } else if (dist(k, G.player) < 40) bark(PITCH[k.c.id], 1);
  }
  function popShield(k) {
    k.shield = 0; if (k.bubM) k.bubM.visible = false;
    for (let i = 0; i < 22; i++) sparks.emit(k.x, k.y + 1.6, k.z, (Math.random() - 0.5) * 10, 2 + Math.random() * 4, (Math.random() - 0.5) * 10, 0.6, '#bfe9ff');
    if (k.isP) { sfx('squeak'); ui.flash('비눗방울 방패가 막아줬어!', 1, 1); buzz(20); } else if (dist(k, G.player) < 40) sfx('squeak');
  }
  function soak(k, msg) {
    if (k.remote) { if (G.onRemoteHit) G.onRemoteHit(k, '~' + msg); return; }
    if (k.zoom > 0 || k.fin) return;
    if (k.shield > 0) { popShield(k); return; }
    k.wet = 4; k.boost = 0; k.drift = 0;
    if (k.isP) { ui.flash(msg, 1.2, 1); whine(PITCH[k.c.id]); buzz([20, 40, 20]); }
  }
  function addBones(k, n) {
    k.treats += n;
    if (k.treats >= 10) { k.treats = 0; k.zoom = 3.2; k.boost = 0; if (k.isP) { sfx('boost'); bark(PITCH[k.c.id] * 1.2, 3); ui.flash('뼈다귀 10개! 우다다 질주!', 1.6); G.shake = 0.4; buzz([40, 30, 80]); } }
    else if (k.isP) sfx('crunch');
    if (k.isP) ui.bones(k, n);
  }
  G.addBones = addBones;
  function distract(k, msg) {
    if (k.remote) { if (G.onRemoteHit) G.onRemoteHit(k, '!' + msg); return; }
    if (k.zoom > 0 || k.fin) return;
    if (k.shield > 0) { popShield(k); return; }
    k.stun = 1.1; k.drift = 0; k.charge = 0; k.boost = 0; k.speed *= 0.45;
    bellFx(k);
    if (k.isP) { ui.flash(msg, 1.2, 1); bark(PITCH[k.c.id], 2); G.shake = 0.3; buzz([30, 30, 30]); } else if (dist(k, G.player) < 50) bark(PITCH[k.c.id], 1);
  }
  const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  const buzz = ms => { if (inp.touch && navigator.vibrate) try { navigator.vibrate(ms); } catch (e) { } };
  G.buzz = buzz;
  G.applyHit = (k, msg) => { const r = k.remote; k.remote = false; const ms = String(msg); if (ms.startsWith('!')) distract(k, ms.slice(1)); else if (ms.startsWith('~')) soak(k, ms.slice(1)); else hit(k, ms); k.remote = r; };

  function useItem(k) {
    const it = k.item; if (!it || k.roll > 0) return;
    if (k.isP && !['ball', 'squirrel', 'bell', 'zoom', 'jerky'].includes(it)) ui.flash(ITEMS[it].n + '!', 0.7, 1);
    if (it === 'sniff') { if (sniff(k)) return; }
    else if (it === 'frisbee') {
      const sp = Math.max(k.speed + 42, 88); fris.push({ m: frisMesh(), idx: k.idx + 3, lat: k.lat, sp, own: k, life: 3.2, age: 0, hitS: new Set() }); scene.add(fris[fris.length - 1].m);
      if (k.isP || dist(k, G.player) < 50) sfx('throw');
      if (G.onEvent && !k.remote) G.onEvent(['fris', k.idx + 3, +k.lat.toFixed(1), Math.round(sp)]);
    } else if (it === 'bubble') { k.shield = 10; if (k.isP) { sfx('item'); } }
    else if (it === 'cloud') {
      let tg = G.karts.filter(o => o !== k && !o.fin && o.rank < k.rank).sort((a, b) => b.rank - a.rank).slice(0, 3);
      if (!tg.length) tg = G.karts.filter(o => o !== k && !o.fin && o.rank > k.rank).sort((a, b) => a.rank - b.rank).slice(0, 2);
      for (const o of tg) soak(o, `${k.c.name}의 비구름! 목욕은 싫어~`);
      if (k.isP) { sfx('splash'); ui.flash(tg.length ? `비구름 → ${tg.map(o => o.c.name).join(', ')}` : '비구름!', 1, 1); }
    } else if (it === 'whistle') {
      const [ox, oy, oz] = [k.x, k.y, k.z];
      const ah = G.karts.find(o => o !== k && o.rank === k.rank - 1 && !o.fin), jm = ah ? clamp((ah.prog - k.prog) * LEN - 7, 0, 35) : 35;
      let ni = k.idx + Math.round(jm / SEG); if (ni >= N - 2) ni = Math.max(k.idx, N - 3);
      const lat = clamp(k.lat, -T.ROAD + 2, T.ROAD - 2), [x, , z] = T.at(ni, lat);
      const wPrev = k.idx; k.x = x; k.z = z; k.h = T.heading(ni); k.vx = Math.sin(k.h) * k.speed; k.vz = Math.cos(k.h) * k.speed; k.idx = wi(ni); T.project(k); SC.reset(k); lapStep(k, wPrev); k.y = k.gPrev = groundY(k); k.vy = 0; k.air = false; k.boost = Math.max(k.boost, 0.8); k.drift = 0;
      for (const [px, py, pz] of [[ox, oy, oz], [k.x, k.y, k.z]]) if (Math.hypot(px - G.player.x, pz - G.player.z) < 80) for (let n = 0; n < 24; n++) sparks.emit(px, py + 1.5, pz, (Math.random() - 0.5) * 8, Math.random() * 6, (Math.random() - 0.5) * 8, 0.8, ['#ffffff', '#f2b630', '#7dd3fc'][n % 3]);
      if (k.isP) { sfx('lap'); bark(PITCH[k.c.id], 2); G.camSnap = true; }
    } else if (it === 'sausage') {
      const bx = k.x - Math.sin(k.h) * 3.6, bz = k.z - Math.cos(k.h) * 3.6; dropSausage(bx, bz, k, 0); if (k.isP) sfx('item');
      if (G.onEvent && !k.remote) G.onEvent(['saus', bx, bz]);
    }
    else if (it === 'bone') { k.boost = Math.max(k.boost, 1.5); if (k.isP) { sfx('boost'); yip(PITCH[k.c.id]); } }
    else if (it === 'jerky') { k.boost = Math.max(k.boost, 0.9); if (k.isP) sfx('boost'); k.cnt--; if (k.cnt > 0) { if (k.isP) ui.item(k); return; } }
    else if (it === 'squirrel') {
      const tgt = G.karts.filter(o => o !== k && !o.fin).sort((a, b) => a.rank - b.rank)[0] || null;
      const m = squirrelMesh(); scene.add(m);
      const sq = { m, idx: k.idx + 3, lat: k.lat, sp: Math.max(k.speed + 45, 92), own: k, tgt, life: 14, age: 0 };
      squirrels.push(sq); if (k.isP) { sfx('throw'); ui.flash(tgt ? `다람쥐가 ${tgt.c.name}에게!` : '다람쥐 출동!', 1, 1); }
      if (tgt && tgt.isP && !k.isP) ui.flash('다람쥐가 쫓아와요!', 1.4, 1);
      if (G.onEvent && !k.remote) G.onEvent(['sqr', k.idx + 3, +k.lat.toFixed(1), Math.round(sq.sp), tgt ? tgt.key : '']);
    } else if (it === 'bell') {
      sfx('ding'); if (k.isP) ui.flash('딩동~!', 0.8, 1);
      for (const o of G.karts) if (o !== k && o.rank < k.rank) distract(o, `${k.c.name}의 초인종! 누구지?`);
      if (G.onEvent && !k.remote) G.onEvent(['bell', k.rank]);
    }
    else if (it === 'zoom') { k.zoom = 3.4; k.boost = 0; if (k.isP) { sfx('boost'); bark(PITCH[k.c.id] * 1.2, 3); ui.flash('우다다다!'); } }
    else if (it === 'ball') {
      const ahead = G.karts.find(o => o !== k && o.rank === k.rank - 1) || null;
      const m = new THREE.Mesh(ballGeo, ballMat); m.castShadow = true; scene.add(m);
      balls.push({ m, idx: k.idx + 3, lat: k.lat, sp: Math.max(k.speed + 32, 74), own: k, tgt: ahead, life: 6, age: 0 });
      if (G.onEvent && !k.remote) G.onEvent(['ball', k.idx + 3, +k.lat.toFixed(1), Math.round(Math.max(k.speed + 32, 74)), ahead ? ahead.key : '']);
      if (k.isP) ui.flash(ahead ? `→ ${ahead.c.name}` : '던졌다!', 0.6, 1);
      if (k.isP || dist(k, G.player) < 50) sfx('throw');
    } else if (it === 'mud') {
      const bx = k.x - Math.sin(k.h) * 3.6, bz = k.z - Math.cos(k.h) * 3.6;
      const m = new THREE.Mesh(mudGeo, mudMat); const o = { x: bx, z: bz, idx: k.idx, lat: 0 }; T.project(o); m.position.set(bx, T.heightAtIdx(o.idx) + 0.12, bz); m.receiveShadow = true; scene.add(m);
      muds.push({ m, x: bx, z: bz, life: 25, own: k, age: 0 }); if (k.isP) sfx('splat');
      if (G.onEvent && !k.remote) G.onEvent(['mud', bx, bz]);
    } else if (it === 'squeak') {
      sfx('squeak'); const r = new THREE.Mesh(new THREE.TorusGeometry(1, 0.25, 8, 40), ringMat.clone()); r.rotation.x = Math.PI / 2; scene.add(r); rings.push({ m: r, t: 0, k });
      for (const o of G.karts) if (o !== k && dist(o, k) < 17 && !o.remote) hit(o, `${k.c.name}의 삑삑이에 깜짝!`);
      if (G.onEvent && !k.remote) G.onEvent(['sq', k.x, k.z]);
    }
    k.item = null; k.cnt = 0; if (k.isP) ui.item(k);
  }
  function sniff(k) {
    const ahead = G.karts.find(o => o !== k && o.rank === k.rank - 1) || G.karts.find(o => o !== k && o.rank === k.rank + 1);
    k.item = null; k.cnt = 0;
    if (ahead && !ahead.remote && ahead.item && ahead.roll <= 0 && ahead.item !== 'sniff') {
      k.item = ahead.item; k.cnt = ahead.cnt; ahead.item = null; ahead.cnt = 0;
      if (ahead.isP) { ui.item(ahead); ui.flash(`${k.c.name}가 아이템을 훔쳐갔어!`, 1.2, 1); }
      if (k.isP) { sfx('item'); ui.flash(`킁킁! ${ahead.c.name}의 ${ITEMS[k.item].n} 득템!`, 1.4, 1); ui.item(k); ui.got && ui.got(k); }
      k.aiItemT = 0.8; return true;
    }
    if (ahead && !ahead.remote && ahead.treats > 0) {
      const n = Math.min(2, ahead.treats); ahead.treats -= n; if (ahead.isP) { ui.bones(ahead, -n); ui.flash(`${k.c.name}가 뼈다귀를 훔쳐갔어!`, 1.2, 1); }
      if (k.isP) ui.flash(`킁킁! 뼈다귀 ${n}개 슬쩍!`, 1.2, 1); addBones(k, n); if (k.isP) ui.item(k); return true;
    }
    // nothing to steal: sniff out a fresh item instead
    k.item = rollItem(0.5); if (k.item === 'sniff') k.item = 'bone'; k.cnt = k.item === 'jerky' ? 3 : 1; k.roll = k.isP ? 0.6 : 0.3;
    if (k.isP) { ui.flash('킁킁… 새 아이템을 찾았다!', 1, 1); ui.item(k); }
    return true;
  }
  function dropSausage(x, z, own, age) { const m = sausMesh(); const o = { x, z, idx: own ? own.idx : 0, lat: 0 }; T.project(o, !own); m.position.set(x, T.heightAtIdx(o.idx) + 0.05, z); m.rotation.y = Math.random() * TAU; m.traverse(c => { if (c.isMesh) c.castShadow = true; }); scene.add(m); saus.push({ m, x, z, life: 25, own, age }); }
  G.remoteSausage = (x, z, owner) => dropSausage(x, z, owner, 1);
  G.remoteFrisbee = (idx, lat, sp, owner) => { const m = frisMesh(); scene.add(m); fris.push({ m, idx, lat, sp, own: owner, life: 3.2, age: 0, hitS: new Set(), visualOnly: true }); };
  G.remoteMud = (x, z, owner) => { const m = new THREE.Mesh(mudGeo, mudMat); const o = { x, z, idx: owner ? owner.idx : 0, lat: 0 }; T.project(o, !owner); m.position.set(x, T.heightAtIdx(o.idx) + 0.12, z); scene.add(m); muds.push({ m, x, z, life: 25, own: owner, age: 1 }); };
  G.remoteSqueak = (x, z, owner) => { sfx('squeak'); const r = new THREE.Mesh(new THREE.TorusGeometry(1, 0.25, 8, 40), ringMat.clone()); r.rotation.x = Math.PI / 2; scene.add(r); rings.push({ m: r, t: 0, k: owner || { x, y: 0, z } }); for (const o of G.karts) if (!o.remote && o !== owner && Math.hypot(o.x - x, o.z - z) < 17) hit(o, '삑삑이에 깜짝!'); };
  G.remoteSquirrel = (idx, lat, sp, tgtKey, owner) => { const m = squirrelMesh(); scene.add(m); squirrels.push({ m, idx, lat, sp, own: owner, tgt: G.karts.find(k => k.key === tgtKey) || null, life: 14, age: 0, visualOnly: true }); };
  G.remoteBell = (rank, owner) => { sfx('ding'); for (const o of G.karts) if (!o.remote && o !== owner && o.rank < rank) distract(o, `${owner ? owner.c.name : '누군가'}의 초인종! 누구지?`); };
  G.remoteBall = (idx, lat, sp, tgtKey, owner) => { const m = new THREE.Mesh(ballGeo, ballMat); scene.add(m); balls.push({ m, idx, lat, sp, own: owner, tgt: G.karts.find(k => k.key === tgtKey) || null, life: 6, age: 0, visualOnly: true }); };
  G.useItem = () => { if (G.state === 'race' && !G.paused) useItem(G.player); };
  G.press = (a) => { if (a === 'gas' && G.state === 'countdown' && G.startPress < 0) G.startPress = G.cdT; if (a === 'jump' && G.state === 'race' && G.player && !G.paused) G.player.jumpQ = true; };

  function driveInput(k, dt) {
    if (k.isP && !k.fin) { let s = (inp.right ? 1 : 0) - (inp.left ? 1 : 0); if (!s && inp.axisOn) s = inp.axis || 0; return { steer: s, gas: inp.touch ? !inp.brake : inp.gas, brake: inp.brake, drift: inp.drift }; }
    if (k.isP && k.fin) { const ti = wi(k.idx + 20); return { steer: clamp(-wrapA(Math.atan2(CX[ti] - k.x, CZ[ti] - k.z) - k.h) * 2, -1, 1), gas: false, brake: k.speed > 0.5, drift: 0 }; }
    k.aiLatT -= dt; if (k.aiLatT <= 0) { k.aiLatT = 2 + Math.random() * 3; k.aiLat = (Math.random() - 0.5) * 13; }
    let tl = k.aiLat;
    for (const m of muds.concat(saus)) { if (Math.hypot(m.x - k.x, m.z - k.z) < 32) { const ml = (m.x - CX[k.idx]) * RX[k.idx] + (m.z - CZ[k.idx]) * RZ[k.idx]; if (Math.abs(ml - tl) < 4) tl = ml + (ml > 0 ? -5 : 5); } }
    if (!k.item && !k.roll) for (const b of W.boxes) { if (b.t > 0) continue; const dx = b.x - k.x, dz = b.z - k.z, d = Math.hypot(dx, dz); if (d < 36 && d > 4 && dx * Math.sin(k.h) + dz * Math.cos(k.h) > 0) { tl = (b.x - CX[k.idx]) * RX[k.idx] + (b.z - CZ[k.idx]) * RZ[k.idx]; break; } }
    for (const h of AG.hurdles) { if (!h.on) continue; const d = along(k.idx, h.idx) * SEG; if (d > 3 && d < 3 + k.speed * 0.16 && !k.air && h.down <= 0 && Math.random() < 0.5 * k.skill) k.jumpQ = true; }
    { const d = along(k.idx, T.JUMP) * SEG; if (d > -2 && d < 45) tl = lerp(tl, 0, 0.85); }
    if (k.skill > 0.97 || Math.random() < 0.7) for (const ol of FUN.avoid(k.idx)) if (Math.abs(tl - ol) < 4.5) tl = clamp(ol + (ol > 0 ? -6.5 : 6.5), -T.ROAD + 1.5, T.ROAD - 1.5);
    const la = Math.round((9 + k.speed * 0.42) / SEG), ti = wi(k.idx + la); let tx = CX[ti] + RX[ti] * tl, tz = CZ[ti] + RZ[ti] * tl;
    // shortcuts: some AI dogs try the trail (more of them on harder settings) and sometimes miss the jump
    const sct = !k.fin && k.spin <= 0 ? SC.aiTarget(k, { easy: 0.25, normal: 0.45, hard: 0.7 }[G.diff] || 0.45) : null;
    if (sct) { tx = sct.x; tz = sct.z; if (sct.jump && !k.scJumped) { k.scJumped = true; if (Math.random() < 0.82 * k.skill) k.jumpQ = true; } else if (!sct.jump) k.scJumped = false; }
    const d = wrapA(Math.atan2(tx - k.x, tz - k.z) - k.h);
    const far = wi(k.idx + Math.round(40 / SEG)), curv = Math.abs(wrapA(T.heading(far) - T.heading(k.idx)));
    if (k.item && !k.roll && !k.fin) {
      k.aiItemT -= dt;
      if (k.aiItemT <= 0) {
        let use = true;
        if (k.item === 'squeak') use = G.karts.some(o => o !== k && dist(o, k) < 15);
        if (k.item === 'mud') use = G.karts.some(o => o !== k && o.prog < k.prog && k.prog - o.prog < 40 / LEN);
        if (k.item === 'ball') use = k.rank > 0;
        if (k.item === 'squirrel' || k.item === 'bell' || k.item === 'cloud' || k.item === 'sniff') use = k.rank > 0 || k.item === 'sniff';
        if (k.item === 'sausage') use = G.karts.some(o => o !== k && o.prog < k.prog && k.prog - o.prog < 40 / LEN);
        if (k.item === 'frisbee') use = G.karts.some(o => o !== k && o.prog > k.prog && o.prog - k.prog < 70 / LEN && Math.abs(o.lat - k.lat) < 5);
        if (k.item === 'bubble') use = Math.random() < 0.5;
        if (use) { useItem(k); k.aiItemT = 0.6 + Math.random() * 2.5; } else k.aiItemT = 0.4;
      }
    }
    return { steer: clamp(-d * 2.6, -1, 1), gas: true, brake: curv > 1.1 && k.speed > k.maxS * 0.8, drift: 0 };
  }

  function stepKart(k, dt) {
    const I = driveInput(k, dt);
    if (k.isP) { // ramp steering in gently, let it return a bit faster: no twitchy snaps
      const into = Math.abs(I.steer) > Math.abs(k.steer) && (Math.sign(I.steer) === Math.sign(k.steer) || k.steer === 0);
      const rate = into ? 3.4 : 6.5; k.steer += clamp(I.steer - k.steer, -rate * dt, rate * dt);
    } else k.steer = lerp(k.steer, I.steer, clamp(dt * 5, 0, 1));
    if (k.roll > 0) { k.roll -= dt; if (k.roll <= 0) { k.roll = 0; if (k.isP) { sfx('item'); ui.item(k); if (ui.got) ui.got(k); buzz(12); } } }
    k.boost = Math.max(0, k.boost - dt); k.zoom = Math.max(0, k.zoom - dt); k.hop = Math.max(0, k.hop - dt); k.padCd = Math.max(0, k.padCd - dt);
    const onRoad = Math.abs(k.lat) < T.ROAD + 1.2 || k.onSC;
    k.stun = Math.max(0, k.stun - dt); k.shield = Math.max(0, k.shield - dt); k.wet = Math.max(0, k.wet - dt);
    let max = k.maxS * k.rb * (onRoad || k.zoom > 0 ? 1 : 0.58) * (k.stun > 0 ? 0.4 : 1) * (k.wet > 0 && k.zoom <= 0 ? 0.72 : 1);
    k.hopCd = Math.max(0, k.hopCd - dt);
    if (k.jumpQ) { k.jumpQ = false; if (!k.air && k.spin <= 0 && k.hopCd <= 0) { k.toIdx = k.idx; k.vy = 13; k.air = true; k.y += 0.05; k.hopCd = 0.4; if (k.isP) sfx('jump'); } }
    if (k.boost > 0) max *= 1.32; if (k.zoom > 0) max *= 1.42;
    if (k.spin > 0) { k.spin -= dt; k.spinA += dt * 13; k.speed *= Math.pow(0.15, dt); if (k.spin <= 0) { k.spinA = 0; k.spin = 0; } }
    else {
      if (k.boost > 0 || k.zoom > 0) k.speed = Math.min(max, k.speed + 70 * dt);
      if (!k.air) {
        if (I.gas && !I.brake) { if (k.speed < max) k.speed += k.acc * (1 - k.speed / (max * 1.08)) * dt * 2.2; else k.speed = lerp(k.speed, max, clamp(dt * 2.5, 0, 1)); }
        else if (I.brake) { k.speed -= (k.speed > 0 ? 42 : 14) * dt; if (k.speed < -14) k.speed = -14; }
        else { k.speed *= Math.pow(0.55, dt); if (Math.abs(k.speed) < 0.3) k.speed = 0; }
        if (!onRoad && k.zoom <= 0 && k.speed > max) k.speed = lerp(k.speed, max, clamp(dt * 3, 0, 1));
      }
      if (I.drift && !k.drift && Math.abs(I.steer) > 0.2 && k.speed > 20 && k.hop <= 0 && !k.air) { k.drift = 1; k.dDir = Math.sign(I.steer); k.charge = 0; k.hop = 0.25; }
      if (k.drift && (!I.drift || k.speed < 14)) {
        if (k.charge > 2.1) { k.boost = Math.max(k.boost, 1.35); if (k.isP) { sfx('boost'); yip(PITCH[k.c.id]); ui.flash('슈퍼 슬라이드 대시!', 0.8, 1); } }
        else if (k.charge > 1) { k.boost = Math.max(k.boost, 0.75); if (k.isP) sfx('boost'); }
        k.drift = 0; k.charge = 0;
      }
      let st = k.steer;
      if (k.drift) { st = k.dDir * lerp(0.55, 1.25, (clamp(I.steer * k.dDir, -1, 1) + 1) / 2); k.charge += dt * (0.75 + 0.5 * Math.abs(I.steer)); }
      const v = Math.abs(k.speed), Rt = (9 + 0.42 * v) * (1.2 - k.c.hdl * 0.05);
      let yawRate = (v / Rt) * Math.min(1, v / 6) * (k.drift ? 1.15 : 1) * (k.air ? 0.3 : 1) * (k.speed >= 0 ? 1 : -1);
      k.yawVel = lerp(k.yawVel || 0, -st * yawRate, clamp(dt * 9, 0, 1));
      k.h += k.yawVel * dt;
      // steering assist for thumbs: with no input, ease the heading along the track
      if (k.isP && inp.touch && G.assist && !k.drift && !k.air && k.speed > 6) {
        // look ahead along the track, keep the current line but pull back from the edges
        const la = Math.round((10 + k.speed * 0.45) / SEG), ti = wi(k.idx + la), keep = clamp(k.lat, -6, 6) * 0.7;
        const want = Math.atan2(CX[ti] + RX[ti] * keep - k.x, CZ[ti] + RZ[ti] * keep - k.z), err = wrapA(want - k.h);
        const w = Math.abs(I.steer) < 0.08 ? 2.2 : Math.abs(k.lat) > T.ROAD - 1 ? 0.8 : 0;
        k.h += err * Math.min(1, dt * w);
      }
    }
    const fx = Math.sin(k.h) * k.speed, fz = Math.cos(k.h) * k.speed, grip = k.air ? 0.6 : k.drift ? 3.2 : 9, gt = clamp(grip * dt, 0, 1);
    k.vx = lerp(k.vx, fx, gt); k.vz = lerp(k.vz, fz, gt);
    k.x += k.vx * dt; k.z += k.vz * dt;
    const prev = k.idx; T.project(k);
    if (!SC.constrain(k, dt) && Math.abs(k.lat) > T.WALL - 1) {
      const s = Math.sign(k.lat), i = k.idx, nx = RX[i] * s, nz = RZ[i] * s;
      k.x = CX[i] + RX[i] * s * (T.WALL - 1); k.z = CZ[i] + RZ[i] * s * (T.WALL - 1); k.lat = s * (T.WALL - 1);
      const vn = k.vx * nx + k.vz * nz, sp = Math.hypot(k.vx, k.vz) + 1e-3;
      if (vn > 0) {
        const hard = clamp(vn / sp, 0, 1);
        k.vx -= nx * vn * 1.15; k.vz -= nz * vn * 1.15; k.speed *= 1 - 0.45 * hard;
        k.h += wrapA(T.heading(i) - k.h) * Math.min(1, dt * (2 + 9 * hard)); k.yawVel = 0;
        if (hard > 0.2) { if (k.isP && k.speed > 12) { sfx('bump'); G.shake = Math.max(G.shake, 0.4 * hard); } k.drift = 0; }
        for (let n = 0; n < 3; n++) sparks.emit(k.x, k.y + 0.6, k.z, (Math.random() - 0.5) * 6, 2 + Math.random() * 3, (Math.random() - 0.5) * 6, 0.4, '#ffd27a');
      }
    }
    // vertical
    const g = groundY(k);
    k.vy -= 40 * dt; k.y += k.vy * dt;
    if (k.y <= g) {
      if (k.air && k.vy < -8) { for (let n = 0; n < 10; n++) smoke.emit(k.x + (Math.random() - 0.5) * 3, g + 0.3, k.z + (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 4, 1 + Math.random(), (Math.random() - 0.5) * 4, 0.9, '#d8cfc0', 0.5, -0.5); if (k.isP) { sfx('land'); G.shake = Math.max(G.shake, 0.5); buzz(25); } }
      k.y = g; k.air = false; k.vy = clamp((g - k.gPrev) / Math.max(dt, 1e-3), -30, 30);
    } else if (k.y - g > 0.3) k.air = true;
    k.gPrev = g;
    // shortcut hazards: logs must be jumped, puddles are best jumped
    if (SC.act) {
      const hz = SC.crossed(k);
      if (hz && hz.type === 'log') {
        if (k.y - g > 0.5) { k.boost = Math.max(k.boost, 0.7); if (k.isP) { sfx('ding'); ui.flash('통나무 점프!', 0.7, 1); } }
        else if (k.zoom <= 0) { k.speed *= 0.3; k.stun = Math.max(k.stun, 0.7); k.drift = 0; k.boost = 0; if (k.isP) { sfx('clatter'); whine(PITCH[k.c.id]); ui.flash('통나무에 쿵! 점프로 넘어야 해요', 1.1, 1); G.shake = 0.5; buzz(50); } }
      }
      if (!k.air && SC.inPuddle(k)) { k.speed *= Math.pow(0.22, dt); k.wet = Math.max(k.wet, 1.6); if (k.isP && !(k.splashT > 0)) { k.splashT = 1.5; sfx('splash'); ui.flash('첨벙! 웅덩이는 점프로 건너요', 1, 1); } }
      if (k.splashT > 0) k.splashT -= dt;
    }
    if (W.ramp && k.vy < 8 && k.y - groundY(k) < 2 && Math.abs(k.lat) < 7 && prev !== k.idx && wi(W.ramp.idx - prev + N / 2) - N / 2 >= 0 && wi(W.ramp.idx - k.idx + N / 2) - N / 2 < 0) { k.vy = Math.max(k.vy, 15 + k.speed * 0.08); k.air = true; k.boost = Math.max(k.boost, 0.6); if (k.isP) { sfx('boost'); bark(PITCH[k.c.id], 1); ui.flash('점프!', 0.6, 1); } }
    // laps
    lapStep(k, prev);
    // ---- agility ----
    const crossed = i => along(prev, i) > 0 && along(k.idx, i) <= 0;
    const hgt = k.y - groundY(k);
    for (const h of AG.hurdles) if (h.on && crossed(h.idx) && Math.abs(k.lat) < T.ROAD + 1.2) {
      if (hgt > 0.6) {
        // sports day: taking off right in front of the bar (1-7 m) is a perfect jump
        const td = k.toIdx != null ? along(k.toIdx, h.idx) * SEG : 99, perfect = courseOf(G.course).perfect && td >= 1 && td <= 7;
        k.boost = Math.max(k.boost, perfect ? 1.25 : 0.6); if (k.isP) { sfx('ding'); if (perfect) { yip(PITCH[k.c.id]); G.shake = Math.max(G.shake, 0.25); } ui.flash(perfect ? '퍼펙트 점프!' : '허들 클리어!', perfect ? 0.9 : 0.7, 1); }
      }
      else if (h.down <= 0) { h.down = 2.6; k.speed *= 0.5; k.spin = Math.max(k.spin, 0.35); if (k.isP) { sfx('clatter'); whine(PITCH[k.c.id]); ui.flash('허들에 걸렸어!', 0.8, 1); G.shake = 0.5; buzz(50); } else if (dist(k, G.player) < 40) sfx('clatter'); }
    }
    if (crossed(AG.aframe.idx) && Math.abs(k.lat) < AG.aframe.w) { k.boost = Math.max(k.boost, 0.6); if (k.isP) ui.flash('A-프레임!', 0.6, 1); }
    for (const tr of AG.treats) if (tr.on && tr.t <= 0 && Math.hypot(tr.x - k.x, tr.z - k.z) < (tr.air ? 3 : 2.4) && Math.abs(tr.y - k.y - 1.3) < 2.6) {
      tr.t = tr.air ? 1.2 : 8; k.boost = Math.max(k.boost, tr.air ? 0.6 : 0.3); if (tr.air && k.isP) { sfx('ding'); k.airN = (k.airN || 0) + 1; ui.flash('공중 뼈다귀 +1', 0.6, 1); }
      if (dist(k, G.player) < 60) for (let n = 0; n < 8; n++) sparks.emit(tr.x, tr.y, tr.z, (Math.random() - 0.5) * 5, 2 + Math.random() * 3, (Math.random() - 0.5) * 5, 0.5, '#ffd27a');
      addBones(k, 1);
    }
    if (k.padCd <= 0 && !k.air) for (const [i, l] of W.pads) if (Math.abs(wi(k.idx - i + N / 2) - N / 2) < 4 / SEG && Math.abs(k.lat - l) < 3) { k.boost = Math.max(k.boost, 1); k.padCd = 1; if (k.isP) sfx('boost'); }
    if (!k.item && k.roll <= 0) for (const b of W.boxes) {
      if (b.t > 0) continue;
      if (Math.hypot(b.x - k.x, b.z - k.z) < 2.9 && Math.abs(b.y + 1.7 - k.y - 1) < 3) {
        b.t = 2.5; b.g.visible = false;
        for (let i = 0; i < 14; i++) sparks.emit(b.x, b.y + 1.7, b.z, (Math.random() - 0.5) * 10, 3 + Math.random() * 3, (Math.random() - 0.5) * 10, 0.7, ['#ff6f91', '#f2b630', '#35d6a0', '#7dd3fc'][i % 4]);
        k.item = rollItem(clamp(k.rank / Math.max(1, G.karts.length - 1) + (k.c.luck || 0), 0, 1)); k.cnt = k.item === 'jerky' ? 3 : 1; k.roll = k.isP ? 1.1 : 0.5; k.aiItemT = 1 + Math.random() * 3;
        if (k.isP) ui.item(k); break;
      }
    }
    for (const m of muds) { if (m.age < 0.4 && m.own === k) continue; if (Math.hypot(m.x - k.x, m.z - k.z) < 2.7 && k.spin <= 0 && k.zoom <= 0 && !k.air) { hit(k, m.own && m.own !== k ? `${m.own.c.name}의 진흙 철퍽!` : '진흙 철퍽!'); m.life = Math.min(m.life, 0.4); if (k.isP) sfx('splat'); for (let n = 0; n < 10; n++) smoke.emit(m.x, k.y + 0.4, m.z, (Math.random() - 0.5) * 6, 3 + Math.random() * 3, (Math.random() - 0.5) * 6, 0.7, '#5a3a1e', 0.9, 9); } }
    for (const m of saus) { if (m.age < 0.4 && m.own === k) continue; if (Math.hypot(m.x - k.x, m.z - k.z) < 2.4 && k.zoom <= 0 && !k.air && m.life > 0.5) {
      m.life = 0.4;
      if (k.shield > 0) { popShield(k); continue; }
      k.stun = Math.max(k.stun, 1.4); k.speed *= 0.35; k.drift = 0; k.boost = 0; addBones(k, 1);
      if (k.isP) { ui.flash(m.own && m.own !== k ? `${m.own.c.name}의 소시지… 냠냠 (뼈다귀 +1)` : '소시지다! 냠냠', 1.2, 1); bark(PITCH[k.c.id], 1); buzz(30); } else if (dist(k, G.player) < 40) bark(PITCH[k.c.id], 1);
    } }
    // slipstream: tuck in right behind another dog for a moment to get pulled along
    if (!k.air && k.speed > 18 && k.spin <= 0) {
      let tuck = false; const sn = Math.sin(k.h), cs = Math.cos(k.h);
      for (const o of G.karts) { if (o === k || o.fin) continue; const dx = o.x - k.x, dz = o.z - k.z, fwd = dx * sn + dz * cs, side = Math.abs(dx * cs - dz * sn); if (fwd > 3.5 && fwd < 17 && side < 2.6) { tuck = true; break; } }
      if (tuck && k.draft >= 0) { k.draft += dt; if (k.draft > 1.0) { k.draft = -2; k.boost = Math.max(k.boost, 0.85); if (k.isP) { ui.flash('슬립스트림!', 0.7, 1); sfx('boost'); } } }
      else if (k.draft > 0) k.draft = Math.max(0, k.draft - dt * 1.5); else if (k.draft < 0) k.draft = Math.min(0, k.draft + dt);
      if (k.isP && k.draft > 0.15 && Math.random() < 0.8) { const a = Math.random() * TAU, r = 1.2 + Math.random() * 1.6; sparks.emit(k.x + Math.cos(a) * r + sn * 3, k.y + 1.6 + Math.sin(a) * r, k.z - Math.sin(a) * r * 0 + cs * 3, -sn * 30, 0, -cs * 30, 0.25, '#ffffff', 0.5, 0); }
    }
    if (k.isP) { let jh = 0; for (const h of AG.hurdles) { if (!h.on) continue; const d = along(k.idx, h.idx) * SEG; if (d > 2 && d < 34 && Math.abs(k.lat) < T.ROAD + 1.2) jh = Math.max(jh, d < 14 ? 2 : 1); } G.jumpHint = k.air ? 0 : jh; }
    // fx
    const ch = Math.cos(k.h), sh = Math.sin(k.h), bx = k.x - sh * 1.6, bz = k.z - ch * 1.6;
    k.onRoad = onRoad;
    if (k.drift && k.speed > 10 && !k.air) {
      const colr = k.charge > 2.1 ? '#ff8a00' : k.charge > 1 ? '#4cc9ff' : '#fff6e0';
      for (const s of [-1, 1]) sparks.emit(bx + ch * s * 0.5, k.y + 0.25, bz - sh * s * 0.5, (Math.random() - 0.5) * 3 - sh * 4, 1.5 + Math.random() * 2.5, (Math.random() - 0.5) * 3 - ch * 4, 0.4, colr);
      if (Math.random() < 0.7) smoke.emit(bx, k.y + 0.4, bz, (Math.random() - 0.5) * 3, 1.4, (Math.random() - 0.5) * 3, 1.1, onRoad ? '#e8e2d6' : '#b9a684', 0.45, -0.5);
    }
    if ((k.boost > 0 || k.zoom > 0) && Math.random() < 0.95) {
      const zc = ['#ff6f91', '#f2b630', '#35d6a0', '#4cc9ff'];
      for (let n = 0; n < 1; n++) sparks.emit(k.x - sh * 1.9 + (Math.random() - 0.5) * 0.8, k.y + 1.2 + Math.random() * 1.4, k.z - ch * 1.9 + (Math.random() - 0.5) * 0.8, -k.vx * 0.25, 0.2, -k.vz * 0.25, 0.35, k.zoom > 0 ? zc[Math.random() * 4 | 0] : '#ffb347', 1, 0);
    }
  }
  // footfall from the animator: dust puffs and paw prints
  function footfall(k, p, leg) {
    if (k.isP) paw(surfaceOf(k), clamp(k.speed / 35, 0.35, 1));
    if (dist(k, G.player) > 70) return;
    const hard = k.drift || !k.onRoad || k.spin > 0;
    if (hard) for (let i = 0; i < 3; i++) dust.emit(p.x + (Math.random() - 0.5) * 0.5, k.y + 0.15, p.z + (Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 2.5 - Math.sin(k.h) * 2, 0.8 + Math.random(), (Math.random() - 0.5) * 2.5 - Math.cos(k.h) * 2, 0.8, k.onRoad ? '#e0d8c8' : '#a89470', 0.5, -0.2);
    else if (Math.random() < 0.35) dust.emit(p.x, k.y + 0.1, p.z, (Math.random() - 0.5), 0.5, (Math.random() - 0.5), 0.5, '#d9d2c4', 0.18, -0.2);
    if (hard && k.speed > 6) skidAt(p.x, k.y, p.z, k.h);
  }

  function stepRemote(k, dt) {
    const n = k.net; if (!n) return;
    const age = Math.min((performance.now() - n.at) / 1000, 0.2), px = n.x + Math.sin(n.h) * n.speed * age, pz = n.z + Math.cos(n.h) * n.speed * age;
    const a = clamp(dt * 8, 0, 1); k.x = lerp(k.x, px, a); k.z = lerp(k.z, pz, a); k.y = lerp(k.y, n.y, a);
    k.h += wrapA(n.h - k.h) * a; k.speed = n.speed; k.vx = Math.sin(k.h) * k.speed; k.vz = Math.cos(k.h) * k.speed; k.vy = 0;
    k.drift = n.f & 1 ? 1 : 0; k.dDir = n.f & 2 ? 1 : -1; k.air = !!(n.f & 4); k.boost = n.f & 8 ? 0.2 : 0; k.zoom = n.f & 16 ? 0.2 : 0; k.spin = n.f & 32 ? 0.2 : 0; k.shield = n.f & 64 ? 0.2 : 0; k.wet = n.f & 128 ? 0.2 : 0; k.spinA = k.spin ? k.spinA + dt * 13 : 0;
    k.steer = lerp(k.steer, clamp(wrapA(n.h - (k.ph ?? n.h)) * -20, -1, 1), a); k.ph = n.h;
    T.project(k); k.lap = n.lap; k.prog = n.prog; k.treats = n.tr || 0;
    if (n.fin && !k.fin) { k.fin = true; k.finT = n.fin; G.finishOrder.push(k); }
    k.onRoad = Math.abs(k.lat) < T.ROAD + 1.2;
  }
  // compact network state of a locally simulated kart
  G.packKart = k => [Math.round(k.x * 10) / 10, Math.round(k.z * 10) / 10, Math.round(k.y * 10) / 10, Math.round(k.h * 1000) / 1000, Math.round(k.speed * 10) / 10,
    (k.drift ? 1 : 0) | (k.dDir > 0 ? 2 : 0) | (k.air ? 4 : 0) | (k.boost > 0 ? 8 : 0) | (k.zoom > 0 ? 16 : 0) | (k.spin > 0 ? 32 : 0) | (k.shield > 0 ? 64 : 0) | (k.wet > 0 ? 128 : 0), k.lap, Math.round(k.prog * 10000) / 10000, k.fin ? Math.round(k.finT * 100) / 100 : 0, k.treats];
  G.unpackKart = (k, a) => { if (!Array.isArray(a) || a.length < 10) return; const [x, z, y, h, speed, f, lap, prog, fin, tr] = a.map(Number); if (![x, z, y, h, speed].every(Number.isFinite)) return; const first = !k.net; k.net = { x, z, y, h, speed, f, lap, prog, fin, tr, at: performance.now() }; if (first) { k.x = x; k.z = z; k.y = y; k.h = h; } };
  function collide() {
    const K = G.karts;
    for (let i = 0; i < K.length; i++) for (let j = i + 1; j < K.length; j++) {
      const a = K[i], b = K[j], dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
      if (d < 2.8 && d > 0.001 && Math.abs(a.y - b.y) < 2) {
        const nx = dx / d, nz = dz / d, p = (2.8 - d) * (a.remote || b.remote ? 0.6 : 0.3); if (!a.remote) { a.x -= nx * p; a.z -= nz * p; } if (!b.remote) { b.x += nx * p; b.z += nz * p; }
        if (a.zoom > 0 && b.zoom <= 0) hit(b, '우다다에 쾅!'); else if (b.zoom > 0 && a.zoom <= 0) hit(a, '우다다에 쾅!');
        else { const t = (a.speed - b.speed) * 0.08; if (!a.remote) a.speed -= t; if (!b.remote) b.speed += t; if ((a.isP || b.isP) && Math.abs(t) > 0.5) sfx('bump'); }
      }
    }
  }
  function stepItems(dt, t) {
    for (let i = balls.length - 1; i >= 0; i--) {
      const b = balls[i]; b.life -= dt; b.age += dt; b.idx += (b.sp * dt) / SEG;
      let tl = 0; if (b.tgt && !b.tgt.fin) { const gap = wi(b.tgt.idx - wi(Math.floor(b.idx)) + N / 2) - N / 2; if (gap < 60 / SEG && gap > -4) tl = b.tgt.lat; }
      b.lat = lerp(b.lat, tl, clamp(dt * 2.5, 0, 1));
      const [x, y, z] = T.at(b.idx, b.lat); b.m.position.set(x, y + 0.9 + Math.abs(Math.sin(b.age * 9)) * 1.3, z); b.m.rotation.x += dt * 15;
      let done = b.life <= 0;
      for (const k of G.karts) { if (k === b.own && b.age < 0.6) continue; if (Math.hypot(k.x - x, k.z - z) < 2.5 && Math.abs(k.y - y) < 3) { if (!b.visualOnly) hit(k, b.own ? `${b.own.c.name}의 테니스공!` : '테니스공에 맞았다!'); done = true; break; } }
      if (done) { scene.remove(b.m); balls.splice(i, 1); }
    }
    for (let i = fris.length - 1; i >= 0; i--) {
      const b = fris[i]; b.life -= dt; b.age += dt; b.idx += (b.sp * dt) / SEG;
      const [x, y, z] = T.at(b.idx, b.lat); b.m.position.set(x, y + 2.0 + Math.sin(b.age * 3) * 0.3, z); b.m.rotation.set(0.12 * Math.sin(b.age * 2), b.age * 22, 0.1);
      if (!b.visualOnly) for (const k of G.karts) { if (k === b.own && b.age < 0.5) continue; if (b.hitS.has(k)) continue; if (Math.hypot(k.x - x, k.z - z) < 2.7 && Math.abs(k.y - y) < 4) { b.hitS.add(k); hit(k, b.own ? `${b.own.c.name}의 프리스비!` : '프리스비에 맞았다!'); } }
      if (dist({ x, z }, G.player) < 70 && Math.random() < 0.6) sparks.emit(x, y + 2, z, 0, 0.3, 0, 0.3, '#ffd23f', 0.7, 0);
      if (b.life <= 0) { scene.remove(b.m); fris.splice(i, 1); }
    }
    for (let i = saus.length - 1; i >= 0; i--) { const m = saus[i]; m.life -= dt; m.age += dt; m.m.scale.setScalar(1.25 * Math.max(Math.min(m.age * 4, 1) * (m.life < 0.5 ? Math.max(m.life * 2, 0) : 1), 0.01)); if (m.life <= 0) { scene.remove(m.m); saus.splice(i, 1); } }
    for (let i = squirrels.length - 1; i >= 0; i--) {
      const b = squirrels[i]; b.life -= dt; b.age += dt;
      let tl = b.lat, gap = 1e9;
      if (b.tgt && !b.tgt.fin) { gap = wi(b.tgt.idx - wi(Math.floor(b.idx)) + N / 2) - N / 2; if (gap < 90 / SEG && gap > -6) tl = b.tgt.lat; if (gap < 30 / SEG && gap > 0) b.sp = Math.max(b.sp, b.tgt.speed + 30); }
      b.idx += (b.sp * dt) / SEG; b.lat = lerp(b.lat, tl, clamp(dt * 3, 0, 1));
      const [x, y, z] = T.at(b.idx, b.lat), hop = Math.abs(Math.sin(b.age * 14));
      b.m.position.set(x, y + hop * 0.6, z); b.m.rotation.set(-0.2 + hop * 0.3, T.heading(wi(Math.floor(b.idx))) + (b.tgt ? clamp((b.tgt.lat - b.lat) * 0.1, -0.5, 0.5) : 0), 0); b.m.userData.tail.rotation.x = Math.sin(b.age * 14) * 0.35;
      if (dist({ x, z }, G.player) < 80 && Math.random() < 0.5) dust.emit(x, y + 0.2, z, (Math.random() - 0.5) * 2, 1, (Math.random() - 0.5) * 2, 0.4, '#d9c4a0', 0.4, -0.2);
      let done = b.life <= 0 || !b.tgt || b.tgt.fin;
      const k = b.tgt;
      if (k && Math.hypot(k.x - x, k.z - z) < 3 && Math.abs(k.y - y) < 4) {
        if (k.zoom > 0) { if (k.isP) ui.flash('우다다로 다람쥐 따돌림!', 0.9, 1); }
        else if (!b.visualOnly) hit(k, `${b.own ? b.own.c.name + '의 ' : ''}다람쥐다! 쫓아가야 해!`);
        done = true;
      }
      if (done) { scene.remove(b.m); squirrels.splice(i, 1); }
    }
    for (let i = bells.length - 1; i >= 0; i--) { const b = bells[i]; b.t += dt; const v = b.k.v; b.s.position.set(b.k.x, b.k.y + (b.k.c.glbH || 2.4) * 1.5 + 2.4 + Math.sin(b.t * 10) * 0.15, b.k.z); b.s.material.opacity = b.t > 1.2 ? Math.max(0, 1 - (b.t - 1.2) * 4) : 1; if (b.t > 1.5) { scene.remove(b.s); bells.splice(i, 1); } }
    for (let i = muds.length - 1; i >= 0; i--) { const m = muds[i]; m.life -= dt; m.age += dt; m.m.scale.setScalar(Math.max(Math.min(m.age * 4, 1) * (m.life < 1 ? Math.max(m.life, 0) : 1), 0.01)); if (m.life <= 0) { scene.remove(m.m); muds.splice(i, 1); } }
    for (let i = rings.length - 1; i >= 0; i--) { const r = rings[i]; r.t += dt; r.m.position.set(r.k.x, r.k.y + 1, r.k.z); r.m.scale.setScalar(1 + r.t * 36); r.m.material.opacity = Math.max(0, 0.8 - r.t * 1.6); if (r.t > 0.5) { scene.remove(r.m); rings.splice(i, 1); } }
    for (const b of W.boxes) { if (b.t > 0) { b.t -= dt; if (b.t <= 0) b.g.visible = true; } b.g.rotation.y += dt * 1.4; b.g.rotation.x = Math.sin(t * 2 + b.x) * 0.3; b.g.position.y = b.y + 1.7 + Math.sin(t * 3 + b.z) * 0.25; b.p.rotation.y -= dt * 3; }
  }
  function ranks() {
    const live = G.karts.filter(k => !k.fin).sort((a, b) => b.prog - a.prog);
    G.finishOrder.concat(live).forEach((k, i) => (k.rank = i));
    const lead = G.finishOrder[0] || live[0];
    if (lead && lead.ci !== G.leader && G.state === 'race' && W.setScreen) { G.leader = lead.ci; W.setScreen(`선두: ${lead.c.name}`, lead.c.breed + ` · LAP ${clamp(lead.lap + 1, 1, G.laps)}/${G.laps}`); }
  }
  function rubber() {
    const dm = DIFF[G.diff].ai * courseOf(G.course).ai, P = G.player;
    for (const k of G.karts) {
      if (k.isP) { k.rb = 1; continue; }
      const gap = (k.prog - P.prog) * LEN; let r = dm * k.skill;
      if (gap > 30) r *= lerp(1, 0.9, clamp((gap - 30) / 120, 0, 1)); else if (gap < -30) r *= lerp(1, 1.1, clamp((-gap - 30) / 150, 0, 1));
      if (P.fin) r = dm; if (G.mp) r = dm * k.skill; k.rb = r;
    }
  }
  function playerFinish() { const p = G.player; for (let i = 0; i < 160; i++) sparks.emit(p.x + (Math.random() - 0.5) * 8, p.y + 6 + Math.random() * 4, p.z + (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 6, Math.random() * 4, (Math.random() - 0.5) * 6, 2.5 + Math.random(), ['#ff6f91', '#f2b630', '#35d6a0', '#4cc9ff', '#ffffff'][i % 5], 1, 3); G.orbit = 0; sfx('finish'); cheer(1.4); if (G.player.rank === 0) setTimeout(() => howl(PITCH[G.player.c.id]), 600); else setTimeout(() => bark(PITCH[G.player.c.id], 3), 500); ui.flash(G.player.rank === 0 ? '우승이다 멍!' : '골인!', 3); G.resultT = 3.5; G.state = 'finished'; }

  function placeKart(k, dt, t) {
    const v = k.v, r = v.root;
    r.position.set(k.x, k.y, k.z);
    k.visYaw = lerp(k.visYaw || 0, k.drift ? -k.dDir * 0.42 : 0, clamp(dt * 7, 0, 1));
    r.rotation.y = k.h + k.visYaw + k.spinA;
    const slope = T.SLOPE[k.idx] * Math.cos(wrapA(k.h - T.heading(k.idx)));
    const pt = k.air ? clamp(-k.vy * 0.02, -0.3, 0.3) : -Math.atan(slope);
    k.pitch = lerp(k.pitch, pt, clamp(dt * 8, 0, 1));
    r.rotation.x = k.pitch;
    r.scale.setScalar(v.baseScale * lerp(r.scale.x / v.baseScale, k.zoom > 0 ? 1.18 : 1, 0.15));
    const mode = G.state === 'countdown' ? 'ready' : k.fin && k.speed < 8 ? 'celebrate' : 'run';
    animateRunner(v, { speed: k.speed, steer: k.steer, air: k.air, vy: k.vy, drift: !!k.drift, dDir: k.dDir, boost: k.boost > 0 || k.zoom > 0, spin: k.spin, mode, t }, dt, (p, leg) => footfall(k, p, leg));
    if (k.isP) { const n = Math.floor(v.st.phase); if (n !== k.pantN) { k.pantN = n; if (k.speed > 8 && !k.air) pant(clamp(k.speed / 45, 0, 1) * (0.6 + Math.min(G.raceT / 60, 0.6)), PITCH[k.c.id]); } }
    { const hh = (k.c.glbH || 2.4) * (r.scale.x / v.baseScale);
      if (k.shield > 0) { if (!k.bubM) { k.bubM = new THREE.Mesh(bubGeo, bubMat); scene.add(k.bubM); } k.bubM.visible = true; const s = hh * 0.62 + 0.4 + Math.sin(t * 5) * 0.04; k.bubM.scale.set(s, s * 0.95, s * 1.25); k.bubM.position.set(k.x, k.y + s * 0.85, k.z); k.bubM.material.opacity = k.shield < 2 && k.shield % 0.3 < 0.15 ? 0.08 : 0.22; } else if (k.bubM) k.bubM.visible = false;
      if (k.wet > 0) { if (!k.cloudM) { k.cloudM = new THREE.Mesh(cloudGeo, cloudMat); k.cloudM.castShadow = true; scene.add(k.cloudM); } k.cloudM.visible = true; k.cloudM.position.set(k.x, k.y + hh * 1.5 + 3.2 + Math.sin(t * 4) * 0.1, k.z); k.cloudM.scale.setScalar(Math.min(1.3, (4 - k.wet) * 6, k.wet * 3)); if (dist(k, G.player) < 60) for (let n = 0; n < 2; n++) sparks.emit(k.x + (Math.random() - 0.5) * 3, k.y + hh * 1.5 + 2.4, k.z + (Math.random() - 0.5) * 3, k.vx, -14, k.vz, 0.25, '#7cc4ff', 0.9, 0); } else if (k.cloudM) k.cloudM.visible = false; }
    v.label.position.set(k.x, k.y + 5.0, k.z); { const dc = camera.position.distanceTo(v.label.position); v.label.visible = !k.isP && dc > 14 && dc < 110; }
  }

  // ---------- camera ----------
  const tmpV = new THREE.Vector3();
  function updateCamera(dt, t) {
    if (G.state === 'menu') {
      const P = W.podium, a = t * 0.18 + 0.6, v = KV[G.sel];
      if (v && v.label) { v.root.visible = true; { const d0 = ui.menuDist(), an = P.ry - Math.PI / 2 + Math.sin(a) * 0.45; v.root.rotation.set(0, Math.atan2(-Math.sin(an), -Math.cos(an)) + 0.55 + Math.sin(t * 0.35) * 0.45, 0); } animateRunner(v, { speed: 0, steer: 0, air: false, vy: 0, drift: false, dDir: 0, boost: false, spin: 0, mode: 'idle', t }, dt); v.fur.setLayers(R.q.fur); }
      const d = ui.menuDist(), ang = P.ry - Math.PI / 2 + Math.sin(a) * 0.45, ox = Math.sin(ang), oz = Math.cos(ang);
      camera.position.set(P.x - ox * d, P.y + d * 0.22 + 1.4, P.z - oz * d);
      camera.lookAt(P.x, P.y + 1.9, P.z);
      ui.menuOffset(camera);
      R.follow(P.x, P.y, P.z);
      return;
    }
    camera.clearViewOffset();
    const p = G.player;
    G.camYaw += wrapA(p.h + (p.visYaw || 0) * 0.4 - G.camYaw) * clamp(dt * 3.2, 0, 1);
    const fast = p.boost > 0 || p.zoom > 0 ? 1 : 0, spf = clamp(Math.abs(p.speed) / 45, 0, 1);
    G.camBack = lerp(G.camBack || 8, 7.8 + spf * 1.0 + fast * 1.0, clamp(dt * 2, 0, 1));
    const back = G.camBack, up = 3.3 + spf * 0.25;
    if (G.state === 'finished' || G.state === 'results') {
      G.orbit += dt * 0.35; const a = p.h + Math.PI * 0.85 + G.orbit, r = 9;
      tmpV.set(p.x + Math.sin(a) * r, p.y + 3.2, p.z + Math.cos(a) * r);
      camera.position.lerp(tmpV, clamp(dt * 3, 0, 1)); camera.lookAt(p.x, p.y + 2, p.z);
      camera.fov = lerp(camera.fov, 55, 0.05); camera.updateProjectionMatrix(); R.follow(p.x, p.y, p.z); return;
    }
    tmpV.set(p.x - Math.sin(G.camYaw) * back, p.y + up, p.z - Math.cos(G.camYaw) * back);
    const gy = W.heightAt(tmpV.x, tmpV.z) + 1.2; if (tmpV.y < gy) tmpV.y = gy;
    if (G.state === 'countdown') {
      const e = 1 - Math.pow(1 - clamp(G.cdT / 2.7, 0, 1), 3), a = G.camYaw + Math.PI * (1 - e) * 0.95, r = lerp(14, back, e);
      camera.position.set(p.x - Math.sin(a) * r, p.y + lerp(4, up, e), p.z - Math.cos(a) * r);
    } else if (G.camSnap) { G.camSnap = false; camera.position.copy(tmpV); G.look = null; G.camYaw = p.h; } else camera.position.lerp(tmpV, clamp(dt * 6, 0, 1));
    G.shake = Math.max(0, G.shake - dt * 2.5);
    const sk = G.shake * G.shake * 0.2;
    if (sk > 0.001) { camera.position.x += (Math.random() - 0.5) * sk; camera.position.y += (Math.random() - 0.5) * sk; }
    if (!G.look) G.look = new THREE.Vector3(p.x, p.y + 2, p.z);
    G.look.lerp(tmpV.set(p.x + Math.sin(G.camYaw) * 6, p.y + 2.1, p.z + Math.cos(G.camYaw) * 6), clamp(dt * 10, 0, 1));
    camera.lookAt(G.look);
    G.camRoll = lerp(G.camRoll, -p.steer * 0.018 * spf, clamp(dt * 3, 0, 1));
    camera.rotateZ(G.camRoll);
    const portrait = innerWidth < innerHeight, tf = (portrait ? 76 : 62) + fast * 7 + spf * 6;
    camera.fov = lerp(camera.fov, tf, clamp(dt * 2.5, 0, 1)); camera.updateProjectionMatrix();
    R.follow(p.x, p.y, p.z);
  }

  // big furry props: only draw their shells when the camera is near enough to see fur
  const wp = new THREE.Vector3();
  let cullN = 0;
  function cullProps() {
    if (W.cullChunks) W.cullChunks(camera.position);
    if ((cullN = (cullN + 1) % 3) === 0) BATCH.cullFar(camera.position);
    for (const f of W.fur) { f.getWorldPosition(wp); const s = f.parent ? f.parent.scale.x : 1; f.visible = R.q.fur > 0 && camera.position.distanceTo(wp) < f.userData.U.uFade.value + s * 2; }
  }
  // ---------- living-track hooks ----------
  const funHooks = {
    cam: camera.position,
    near: (i, r) => G.state !== 'menu' && G.player ? Math.abs(along(G.player.idx, i)) * SEG < r : false,
    splash(k, kind) {
      k.boost = Math.max(k.boost, 1.1); k.wet = 0;
      if (dist(k, G.player) < 60) for (let n = 0; n < 14; n++) sparks.emit(k.x + (Math.random() - 0.5) * 2, k.y + 1.5 + Math.random(), k.z + (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 7, 2 + Math.random() * 4, (Math.random() - 0.5) * 7, 0.6, '#bfe6ff', 0.8, 9);
      if (k.isP) { sfx('splash'); yip(PITCH[k.c.id]); ui.flash(kind === 'hydrant' ? '물벼락! 시원하다!' : '스프링클러! 시원해!', 0.8, 1); buzz(20); }
    },
    leaves(k) { if (k.isP) { sfx('rustle'); ui.flash('바스락~ 뼈다귀 발견!', 0.7, 1); } addBones(k, 1); },
    dig(k, d) {
      if (dist(k, G.player) < 70) for (let n = 0; n < 30; n++) dust.emit(d.x + (Math.random() - 0.5) * 2, d.y + 0.8, d.z + (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 9, 3 + Math.random() * 6, (Math.random() - 0.5) * 9, 1.0, '#8a5a33', 0.9, 9);
      if (!k.item && k.roll <= 0) {
        k.item = rollItem(clamp(k.rank / Math.max(1, G.karts.length - 1) + 0.15, 0, 1)); k.cnt = k.item === 'jerky' ? 3 : 1; k.roll = k.isP ? 0.8 : 0.4; k.aiItemT = 1 + Math.random() * 2;
        if (k.isP) { sfx('rustle'); bark(PITCH[k.c.id], 1); ui.flash('땅파기! 아이템 발견!', 0.9, 1); ui.item(k); buzz(20); }
      } else { addBones(k, 2); if (k.isP) { sfx('rustle'); ui.flash('땅파기! 뼈다귀 2개!', 0.9, 1); } }
    },
    smell(k) { if (k.isP) { ui.flash('킁킁… 소시지 냄새! 끌려간다~', 1.1, 1); bark(PITCH[k.c.id], 1); } },
    bounce(k) {
      k.vy = 17 + k.speed * 0.06; k.air = true; k.y += 0.1; k.boost = Math.max(k.boost, 1.0);
      if (k.isP) { sfx('boing'); yip(PITCH[k.c.id]); ui.flash('통통 침대! 슈웅~', 0.8, 1); G.shake = 0.3; buzz(25); } else if (dist(k, G.player) < 50) sfx('boing');
    },
    pop(k) {
      k.boost = Math.max(k.boost, 0.45);
      if (dist(k, G.player) < 60) for (let n = 0; n < 6; n++) sparks.emit(k.x, k.y + 2, k.z, (Math.random() - 0.5) * 6, 1 + Math.random() * 3, (Math.random() - 0.5) * 6, 0.35, '#dff4ff', 0.8, 2);
      if (k.isP) { sfx('tick'); k.pops = (k.pops || 0) + 1; if (k.pops % 5 === 0) { addBones(k, 1); ui.flash('방울 5개 팡팡! 뼈다귀 +1', 0.8, 1); } }
    },
    duck(k) {
      if (k.zoom > 0) return; k.stun = Math.max(k.stun, 0.75); k.speed *= 0.62; k.drift = 0;
      if (k.isP) { sfx('quack'); bark(PITCH[k.c.id], 2); ui.flash('오리다! 꽥꽥!', 0.9, 1); G.shake = 0.2; buzz(30); } else if (dist(k, G.player) < 50) sfx('quack');
    },
    ball(k, b) {
      if ((k.ballCd || 0) > G.raceT) return; k.ballCd = G.raceT + 1.6;
      const s = Math.sign(k.lat - b.lat) || 1; k.lat = b.lat + s * (b.r + 1.4); const i = k.idx; k.x = CX[i] + RX[i] * k.lat; k.z = CZ[i] + RZ[i] * k.lat;
      if (k.isP || dist(k, G.player) < 50) sfx('boing');
      hit(k, b.kind === 'yarn' ? '대왕 털실공에 쾅!' : '대왕 테니스공에 쾅!');
    },
  };
  // ---------- main step ----------
  G.step = (dt, t) => {
    W.update(dt, t);
    sparks.update(dt); smoke.update(dt); dust.update(dt);
    { const live = G.state === 'race' || G.state === 'finished' || G.state === 'results', P = G.player;
      FUN.update(dt, t, live && !G.paused ? G.karts.filter(k => !k.remote) : [], funHooks); }
    { const lead = G.karts.length && G.state !== 'menu' ? G.karts.find(k => k.rank === 0) : null; AG.update(dt, t, lead ? lead.idx : null, G.player && G.state !== 'menu' ? G.player.idx : null); }
    if (G.state === 'menu') { updateCamera(dt, t); cullProps(); return null; }
    if (G.paused) return null;
    if (G.state === 'countdown') {
      G.cdT += dt; const n = Math.floor(G.cdT);
      if (n !== G.cdShown && n < 3) { G.cdShown = n; ui.flash(String(3 - n), 0.9); whistle(false); W.setLights(n + 1); }
      if (G.cdT >= 3) {
        G.state = 'race'; G.cdShown = -1; ui.flash('출발!', 0.9); whistle(true); cheer(1.2); W.setLights(4);
        if (G.startPress >= 2 && G.startPress < 2.85) { G.player.boost = 1.1; sfx('boost'); } else if (G.startPress >= 0 && G.startPress < 1) G.player.spin = 0.6;
      }
      ambience(0, 1);
    }
    if (G.state === 'race' || G.state === 'finished' || G.state === 'results') {
      G.raceT += dt; rubber(); for (const k of G.karts) { if (k.remote) stepRemote(k, dt); else stepKart(k, dt); } collide(); stepItems(dt, t); ranks();
      const p = G.player, along = p.vx * TX[p.idx] + p.vz * TZ[p.idx];
      G.wrongT = along < -4 ? G.wrongT + dt : 0; if (G.wrongT > 1) ui.flash('역주행!', 0.6, 1);
      if (G.state === 'finished') { G.resultT -= dt; const humansDone = !G.mp || G.karts.every(k => !k.remote || k.fin || !k.net) || G.resultT < -25; if (G.resultT <= 0 && humansDone) { G.state = 'results'; ui.results(); } }
      ambience(p.speed, T.ZONE[p.idx] === 0 ? 1 - clamp(Math.abs(p.lat + 10) / 60, 0, 1) : 0);
      if (W.crowd) W.crowd.uCheer.value = lerp(W.crowd.uCheer.value, 1, dt);
    } else stepItems(dt, t);
    for (const k of G.karts) placeKart(k, dt, t);
    { const lead = G.state === 'race' || G.state === 'finished' ? G.karts.find(k => k.rank === 0) : null; crown.visible = !!lead; if (lead) { crown.position.set(lead.x, lead.y + (lead.c.glbH || 2.4) * 1.5 * (lead.v.root.scale.x / lead.v.baseScale) + 1.1 + Math.sin(t * 3) * 0.12, lead.z); crown.rotation.y = t * 1.5; } }
    // fur only close to the camera
    const fq = R.q.fur;
    // fur shells only on the few dogs closest to the camera; the nearest gets the full count
    { const nmax = R.q.furDogs || 0, ds = G.karts.map(k => [camera.position.distanceTo(k.v.root.position), k]).sort((a, b) => a[0] - b[0]); ds.forEach(([d, k], i) => k.v.fur.setLayers(i < nmax && d < 20 ? (i === 0 ? fq : Math.ceil(fq / 2)) : 0)); }
    updateCamera(dt, t);
    cullProps();
    const p = G.player; return { speed: G.state === 'race' ? clamp(Math.abs(p.speed) / 55, 0, 1) : 0, boost: G.state === 'race' && (p.boost > 0 || p.zoom > 0) ? 1 : 0 };
  };
  G.AG = AG; G.PITCH = PITCH; G.FUN = FUN; G.SC = SC;
  G.showcase = showcase; G.setupRace = setupRace; G.ITEMS = ITEMS; G.IKEYS = IKEYS;
  return G;
}
