// Static batching: after the world is built, every mesh that never moves is merged with others that share its
// material and shadow flags, per map cell, so the track draws in a few hundred calls instead of over a thousand.
// Anything under an object flagged userData.dyn (it moves or is swapped at runtime) is left alone.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export function batchStatic(scene, { cell = 220 } = {}) {
  scene.updateMatrixWorld(true);
  const groups = new Map(), victims = [];
  const isDyn = o => { for (let p = o; p; p = p.parent) if (p.userData && p.userData.dyn) return true; return false; };
  scene.traverse(o => {
    if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || !o.visible || Array.isArray(o.material)) return;
    const m = o.material; if (m.transparent || o.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender) return;
    if (isDyn(o) || o.geometry.morphAttributes.position || o.geometry.drawRange.count !== Infinity) return;
    const g = o.geometry, attrs = Object.keys(g.attributes).sort();
    if (!attrs.includes('position') || !attrs.includes('normal')) return;
    if (g.attributes.position.count > 60000) return; // big unique meshes (terrain, roads) gain nothing
    const p = new THREE.Vector3().setFromMatrixPosition(o.matrixWorld);
    const key = [m.uuid, o.castShadow, o.receiveShadow, attrs.join(','), o.frustumCulled, Math.floor(p.x / cell), Math.floor(p.z / cell)].join('|');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(o);
  });
  let before = 0, after = 0;
  for (const list of groups.values()) {
    before += list.length; if (list.length < 2) { after += list.length; continue; }
    const geos = list.map(o => {
      const g = (o.geometry.index ? o.geometry : o.geometry).clone(); g.applyMatrix4(o.matrixWorld);
      if (o.matrixWorld.determinant() < 0) { const ix = g.index; if (ix) for (let i = 0; i < ix.count; i += 3) { const a = ix.getX(i + 1); ix.setX(i + 1, ix.getX(i + 2)); ix.setX(i + 2, a); } }
      for (const k of Object.keys(g.morphAttributes)) delete g.morphAttributes[k];
      return g;
    });
    // indexed and non-indexed geometries cannot be merged together
    const anyIdx = geos.some(g => g.index), merged = mergeGeometries(anyIdx ? geos.map(g => (g.index ? g : withIndex(g))) : geos, false);
    if (!merged) { after += list.length; continue; }
    const src = list[0], mesh = new THREE.Mesh(merged, src.material);
    mesh.castShadow = src.castShadow; mesh.receiveShadow = src.receiveShadow; mesh.frustumCulled = src.frustumCulled; mesh.renderOrder = src.renderOrder;
    mesh.matrixAutoUpdate = false; mesh.updateMatrix();
    scene.add(mesh); after++;
    for (const o of list) victims.push(o);
  }
  for (const o of victims) { o.parent && o.parent.remove(o); }
  // distance culling for what is left: small things vanish first, big landmarks stay
  const lod = [], bs = new THREE.Sphere();
  scene.updateMatrixWorld(true);
  scene.traverse(o => {
    if (!o.isMesh || o.isSkinnedMesh || isDyn(o) || !o.frustumCulled) return;
    if (o.isInstancedMesh) return; // instanced props have their own chunk culling
    if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
    bs.copy(o.geometry.boundingSphere).applyMatrix4(o.matrixWorld);
    if (!isFinite(bs.radius) || bs.radius > 60) return;
    const d = bs.radius < 2 ? 160 : bs.radius < 6 ? 300 : bs.radius < 15 ? 520 : 900;
    lod.push({ o, x: bs.center.x, z: bs.center.z, d: d + bs.radius });
  });
  const cullFar = cam => { for (const L of lod) { const dx = L.x - cam.x, dz = L.z - cam.z; L.o.visible = dx * dx + dz * dz < L.d * L.d; } };
  return { before, after, lod: lod.length, cullFar };
}

function withIndex(g) { const n = g.attributes.position.count, ix = new Uint32Array(n); for (let i = 0; i < n; i++) ix[i] = i; g.setIndex(new THREE.BufferAttribute(ix, 1)); return g; }
