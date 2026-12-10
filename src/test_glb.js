import * as THREE from 'three';
import { createRenderer } from './render.js';
import { initMaterials } from './mats.js';
import { animateRunner } from './runner.js';
import { loadGLB, buildRunnerFromGLB } from './glbdog.js';
import { CHARS } from './dogs.js';
const q = new URLSearchParams(location.search);
const R = createRenderer(document.getElementById('c')); R.setQuality(q.get('q') || 'mid'); initMaterials();
const g = new THREE.Mesh(new THREE.CircleGeometry(60, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#6f9e4a', roughness: 1 })); g.receiveShadow = true; R.scene.add(g);
const run = gen => { let r; while (!(r = gen.next()).done); return r.value; };
loadGLB('assets/nar.glb').then(src => {
  const rig = run(buildRunnerFromGLB(CHARS[0], src)); R.scene.add(rig.root); rig.fur.setLayers(R.q.fur);
  rig.root.rotation.y = +(q.get('yaw') || 0);
  const view = q.get('v') || 'side';
  if (view === 'side') { R.camera.position.set(8, 2.4, 0); R.camera.lookAt(0, 1.5, 0); } else if (view === 'front') { R.camera.position.set(1.5, 2.6, 7); R.camera.lookAt(0, 1.8, 0); } else { R.camera.position.set(-4, 3.4, -6); R.camera.lookAt(0, 1.6, 0); }
  R.camera.fov = 40; R.camera.updateProjectionMatrix(); R.resize(); R.follow(0, 0, 0);
  const st = { speed: +(q.get('s') || 40), steer: 0, air: false, vy: 0, drift: false, dDir: 1, boost: 0, spin: 0, mode: q.get('m') || 'run', t: 0 };
  let t = 0; for (let f = 0; f < 90; f++) { t += 1 / 60; st.t = t; animateRunner(rig, st, 1 / 60); }
  rig.st.phase = +(q.get('p') || 0); animateRunner(rig, st, 0.0001);
  if (q.get('bones')) { const h = new THREE.SkeletonHelper(rig.solid); R.scene.add(h); }
  R.render(); window.done = true;
}).catch(e => { document.body.textContent = 'ERR ' + e.message; window.done = true; });
