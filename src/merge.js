import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Bake static child meshes into one mesh per material (fewer draw calls).
export function bakeMerge(parent, meshes) {
  parent.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(parent.matrixWorld).invert(), byMat = new Map();
  for (const m of meshes) {
    if (m.isInstancedMesh) continue;
    let g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
    const uv = g.attributes.uv || new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2);
    // multi-material meshes are split per group so each part joins its material's batch
    const parts = Array.isArray(m.material) ? g.groups.map(gr => [m.material[gr.materialIndex], gr.start, gr.count]) : [[m.material, 0, g.attributes.position.count]];
    for (const [mat, st, n] of parts) {
      if (!mat || !n) continue;
      const sl = (a) => new THREE.BufferAttribute(a.array.slice(st * a.itemSize, (st + n) * a.itemSize), a.itemSize);
      const out = new THREE.BufferGeometry();
      out.setAttribute('position', sl(g.attributes.position)); out.setAttribute('normal', sl(g.attributes.normal)); out.setAttribute('uv', sl(uv));
      if (!byMat.has(mat)) byMat.set(mat, []);
      byMat.get(mat).push(out);
    }
    m.parent.remove(m);
  }
  for (const [mat, gs] of byMat) { const mm = new THREE.Mesh(mergeGeometries(gs), mat); mm.castShadow = true; mm.receiveShadow = true; parent.add(mm); }
}
