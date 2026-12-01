// node tools/pack.mjs <name> <targetTris> [outName]  -> assets/<outName>.json (glTF, embedded buffer) + assets/<outName>.jpg
import { Document, NodeIO } from '@gltf-transform/core';
import { weld, simplify, dedup, prune } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import fs from 'fs';
const [name, target = '18000', outName = name, texSize = '1024'] = process.argv.slice(2);
const dir = new URL('./out/', import.meta.url).pathname, asset = new URL('../assets/', import.meta.url).pathname;
const rd = (k, T) => { const b = fs.readFileSync(dir + name + '.' + k + '.bin'); return new T(b.buffer, b.byteOffset, b.byteLength / T.BYTES_PER_ELEMENT); };
const pos = rd('pos', Float32Array), uv = rd('uv', Float32Array), idx = rd('idx', Uint32Array), fur = rd('fur', Float32Array);
const doc = new Document(), buf = doc.createBuffer();
const acc = (arr, type) => doc.createAccessor().setArray(arr.slice()).setType(type).setBuffer(buf);
const jpg = await sharp(dir + name + '.jpg').resize(+texSize, +texSize).jpeg({ quality: 86, mozjpeg: true }).toBuffer();
const tex = doc.createTexture('tex').setImage(jpg).setMimeType('image/jpeg').setURI(outName + '.jpg');
const mat = doc.createMaterial('dog').setBaseColorTexture(tex).setMetallicFactor(0).setRoughnessFactor(0.85);
if (fs.existsSync(dir + name + '.nrm.jpg')) { const nj = await sharp(dir + name + '.nrm.jpg').resize(1024, 1024).jpeg({ quality: 88 }).toBuffer(); mat.setNormalTexture(doc.createTexture('nrm').setImage(nj).setMimeType('image/jpeg').setURI(outName + '_n.jpg')); }
const prim = doc.createPrimitive().setAttribute('POSITION', acc(pos, 'VEC3')).setAttribute('TEXCOORD_0', acc(uv, 'VEC2')).setAttribute('_FUR', acc(fur, 'SCALAR')).setIndices(acc(idx, 'SCALAR')).setMaterial(mat);
doc.createScene().addChild(doc.createNode('dog').setMesh(doc.createMesh('dog').addPrimitive(prim)));
await MeshoptSimplifier.ready;
const tris0 = idx.length / 3;
await doc.transform(weld({ tolerance: 0.0001 }), simplify({ simplifier: MeshoptSimplifier, ratio: Math.min(1, +target / tris0), error: 0.004, lockBorder: false }), dedup(), prune());
const p = doc.getRoot().listMeshes()[0].listPrimitives()[0];
const io = new NodeIO();
const { json, resources } = await io.writeJSON(doc, { format: 'json', basename: outName });
for (const b of json.buffers) { const data = resources[b.uri]; b.uri = 'data:application/octet-stream;base64,' + Buffer.from(data).toString('base64'); }
for (const im of json.images) { fs.writeFileSync(asset + im.uri, resources[im.uri]); }
fs.writeFileSync(asset + outName + '.json', JSON.stringify(json));
console.log(outName, 'tris', tris0, '->', p.getIndices().getCount() / 3, 'verts', p.getAttribute('POSITION').getCount(), 'json', (fs.statSync(asset + outName + '.json').size / 1024 | 0) + 'KB', 'jpg', (jpg.length / 1024 | 0) + 'KB');
