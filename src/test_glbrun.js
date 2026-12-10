import * as THREE from 'three';
import { createRenderer } from './render.js';
import { initMaterials } from './mats.js';
import { animateRunner } from './runner.js';
import { loadGLB, buildRunnerFromGLB } from './glbdog.js';
import { CHARS } from './dogs.js';
const q = new URLSearchParams(location.search);
const R = createRenderer(document.getElementById('c'));
R.setQuality(q.get('q') || 'mid'); initMaterials();
const g = new THREE.Mesh(new THREE.CircleGeometry(80, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#6f9e4a', roughness: 1 })); g.receiveShadow = true; R.scene.add(g);
const run = gen => { let r; while (!(r = gen.next()).done); return r.value; };
const SRC = { nar: ['assets/nar.json'], daun: ['assets/kong.json', 'assets/daun.jpg'] };
const ids = (q.get('ids') || 'nar,bori,kong').split(',');
const mode = q.get('m') || 'run', speed = +(q.get('s') || 40), phase = +(q.get('p') || 0);
(async () => {
  const rigs = [];
  for (let k = 0; k < ids.length; k++) {
    const c = CHARS.find(c => c.id === ids[k]); const src = await loadGLB(...(SRC[c.id] || ['assets/' + c.id + '.json']));
    const r = run(buildRunnerFromGLB(c, src, { furLayers: 10 })); r.root.position.set(0, 0, (k - (ids.length - 1) / 2) * 7.5); R.scene.add(r.root); r.fur.setLayers(R.q.fur); rigs.push(r);
  }
  const W = ids.length * 7.5;
  R.camera.fov = 30; R.camera.position.set(-Math.max(16, W * 1.25), 3.2, 0); R.camera.lookAt(0, 1.8, 0);
  if (q.get('cam')) { const c = q.get('cam').split(',').map(Number); R.camera.fov = c[6] || 30; R.camera.position.set(c[0], c[1], c[2]); R.camera.lookAt(c[3], c[4], c[5]); }
  R.camera.updateProjectionMatrix(); R.resize(); R.follow(0, 0, 0);
  let t = 0; const st = { speed, steer: 0, air: q.get('air') === '1', vy: 0, drift: false, dDir: 1, boost: 0, spin: 0, mode, t: 0 };
  for (let f = 0; f < 90; f++) { t += 1 / 60; st.t = t; rigs.forEach(r => animateRunner(r, st, 1 / 60)); }
  rigs.forEach(r => { r.st.phase = phase; st.t = t; animateRunner(r, st, 0.0001); });
  R.render(); window.done = true;
})();
