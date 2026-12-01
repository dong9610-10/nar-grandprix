import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { weld, simplify, dedup, prune, textureCompress, flatten, join } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
const [src, dst, ratio = '0.05'] = process.argv.slice(2);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(src);
await MeshoptSimplifier.ready;
await doc.transform(
  weld({ tolerance: 0.0005 }),
  simplify({ simplifier: MeshoptSimplifier, ratio: +ratio, error: 0.002, lockBorder: false }),
  dedup(), prune(),
  textureCompress({ encoder: sharp, targetFormat: 'jpeg', resize: [1024, 1024], quality: 88 }),
);
for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) console.log('verts', p.getAttribute('POSITION').getCount(), 'tris', p.getIndices().getCount() / 3);
await io.write(dst, doc);
