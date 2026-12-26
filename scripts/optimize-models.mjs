import fs from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { weld, simplify, meshopt, prune, dedup, reorder, quantize } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';
await MeshoptEncoder.ready; await MeshoptDecoder.ready; await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const src = process.argv[2], out = process.argv[3];
const tris = (d) => d.getRoot().listMeshes().flatMap((m) => m.listPrimitives()).reduce((n, p) => n + p.getIndices().getCount() / 3, 0);
fs.mkdirSync(out, { recursive: true });
for (const f of fs.readdirSync(src).filter((x) => x.endsWith('.glb') && !x.includes('-lod'))) {
  const d = await io.read(`${src}/${f}`);
  const a = tris(d);
  await d.transform(dedup(), meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 16, quantizeNormal: 10, quantizeTexcoord: 14 }));
  await io.write(`${out}/${f}`, d);
  let l = '';
  if (/fighter|interceptor|gunship|bomber|raza|konjic|narval|jez/.test(f)) {
    const e = await io.read(`${src}/${f}`);
    for (const m of e.getRoot().listMeshes()) for (const p of m.listPrimitives()) { p.setAttribute('TEXCOORD_0', null); }
    await e.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: 0.08, error: 0.006, lockBorder: false }), prune(), weld(), reorder({ encoder: MeshoptEncoder }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
    await io.write(`${out}/${f.replace('.glb', '-lod.glb')}`, e);
    l = `lod tris ${tris(e)} kb ${Math.round(fs.statSync(`${out}/${f.replace('.glb', '-lod.glb')}`).size / 1024)}`;
  }
  console.log(f, 'tris', a, 'kb', Math.round(fs.statSync(`${src}/${f}`).size / 1024), '->', Math.round(fs.statSync(`${out}/${f}`).size / 1024), l);
}
