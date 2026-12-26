import fs from 'node:fs';
import { Logger, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { weld, simplify, meshopt, prune, dedup, reorder, quantize } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';
await MeshoptEncoder.ready; await MeshoptDecoder.ready; await MeshoptSimplifier.ready;
const io = new NodeIO().setLogger(new Logger(Logger.Verbosity.WARN)).registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const src = process.argv[2], out = process.argv[3], only = process.argv[4];
const PAINTED = ['hull', 'fuselage', 'wing', 'fin', 'nacelle'];
const DETAIL = ['seam', 'navLeft', 'navRight', 'strobe'];
const LODS = {
  f35: { ratio: 0.12, error: 0.01, drop: DETAIL },
  f22: { ratio: 0.12, error: 0.01, drop: DETAIL },
  su35: { ratio: 0.1, error: 0.01, drop: DETAIL },
  f15e: { ratio: 0.085, error: 0.01, drop: DETAIL },
  orni: { ratio: 0.12, error: 0.02, drop: DETAIL, own: true },
  bomber: { ratio: 0.08, error: 0.006 },
};
const PARTS_LOD = { ratio: 0.1, error: 0.03, drop: [...DETAIL, 'dark', 'secondary'], groups: /^part-(armor|gun|missile)/ };
const tris = (d) => d.getRoot().listMeshes().flatMap((m) => m.listPrimitives()).reduce((n, p) => n + p.getIndices().getCount() / 3, 0);
fs.mkdirSync(out, { recursive: true });
for (const f of fs.readdirSync(src).filter((x) => x.endsWith('.glb') && !x.includes('-lod') && (!only || x.startsWith(only)))) {
  const d = await io.read(`${src}/${f}`);
  const a = tris(d);
  if (LODS[f.replace('-parts', '').replace('.glb', '')]) for (const m of d.getRoot().listMeshes()) for (const p of m.listPrimitives()) if (!PAINTED.includes(p.getMaterial()?.getName())) p.setAttribute('TEXCOORD_0', null);
  await d.transform(dedup(), meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 16, quantizeNormal: 10, quantizeTexcoord: 14 }));
  await io.write(`${out}/${f}`, d);
  let l = '';
  const parts = f.endsWith('-parts.glb');
  const lod = parts ? PARTS_LOD : LODS[f.replace('.glb', '')];
  if (lod) {
    const own = `${src}/${f.replace('.glb', '-lod.glb')}`;
    const e = await io.read(lod.own && fs.existsSync(own) ? own : `${src}/${f}`);
    for (const n of e.getRoot().listNodes()) {
      if (lod.groups && lod.groups.test(n.getName())) {
        for (const c of n.listChildren()) c.dispose();
        n.dispose();
        continue;
      }
      if (n.isDisposed()) continue;
      const mats = n.getMesh()?.listPrimitives().map((p) => p.getMaterial()?.getName()) ?? [];
      if (lod.drop && mats.some((m) => lod.drop.includes(m))) n.dispose();
    }
    for (const m of e.getRoot().listMeshes()) for (const p of m.listPrimitives()) { p.setAttribute('TEXCOORD_0', null); }
    await e.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: lod.ratio, error: lod.error, lockBorder: false }), prune(), weld(), reorder({ encoder: MeshoptEncoder }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
    await io.write(`${out}/${f.replace('.glb', '-lod.glb')}`, e);
    l = `lod tris ${tris(e)} kb ${Math.round(fs.statSync(`${out}/${f.replace('.glb', '-lod.glb')}`).size / 1024)}`;
  }
  console.log(f, 'tris', a, 'kb', Math.round(fs.statSync(`${src}/${f}`).size / 1024), '->', Math.round(fs.statSync(`${out}/${f}`).size / 1024), l);
}
