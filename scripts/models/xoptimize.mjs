import fs from 'node:fs';
import { Logger, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { weld, simplify, meshopt, prune, dedup, reorder } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';
await MeshoptEncoder.ready; await MeshoptDecoder.ready; await MeshoptSimplifier.ready;
const io = new NodeIO().setLogger(new Logger(Logger.Verbosity.ERROR)).registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const [src, out, ...only] = process.argv.slice(2);
const PAINTED = ['hull', 'fuselage', 'wing', 'fin', 'nacelle'];
const DETAIL = ['seam', 'navLeft', 'navRight', 'strobe'];
const TARGET = 3600;
const ROTORS = ['wasp', 'mantis'];
const PARTS_LOD = { ratio: 0.1, drop: [...DETAIL, 'dark', 'secondary'], groups: /^part-(armor|gun|missile)/ };
const tris = (d) => d.getRoot().listMeshes().flatMap((m) => m.listPrimitives()).reduce((n, p) => n + p.getIndices().getCount() / 3, 0);
fs.mkdirSync(out, { recursive: true });
for (const f of fs.readdirSync(src).filter((x) => x.endsWith('.glb') && !x.includes('-lod') && (!only.length || only.includes(x.replace('-parts', '').replace('.glb', ''))))) {
  const d = await io.read(`${src}/${f}`);
  const a = tris(d);
  for (const m of d.getRoot().listMeshes()) for (const p of m.listPrimitives()) if (!PAINTED.includes(p.getMaterial()?.getName())) p.setAttribute('TEXCOORD_0', null);
  await d.transform(dedup(), meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 16, quantizeNormal: 10, quantizeTexcoord: 14 }));
  await io.write(`${out}/${f}`, d);
  let l = '';
  const parts = f.endsWith('-parts.glb');
  const load = async (extra = []) => {
    const e = await io.read(`${src}/${f}`);
    for (const n of e.getRoot().listNodes()) {
      if (n.isDisposed()) continue;
      if (parts && PARTS_LOD.groups.test(n.getName())) {
        for (const c of n.listChildren()) c.dispose();
        n.dispose();
        continue;
      }
      const mats = n.getMesh()?.listPrimitives().map((p) => p.getMaterial()?.getName()) ?? [];
      const drop = parts ? (ROTORS.some((id) => f.startsWith(id)) ? [...DETAIL, 'dark', 'metal'] : PARTS_LOD.drop) : [...DETAIL, ...extra];
      if (mats.some((m) => drop.includes(m))) n.dispose();
    }
    for (const m of e.getRoot().listMeshes()) for (const p of m.listPrimitives()) p.setAttribute('TEXCOORD_0', null);
    await e.transform(prune(), weld());
    return e;
  };
  const first = await load();
  const full = tris(first);
  if (full) {
    const goal = parts ? full * PARTS_LOD.ratio : TARGET;
    const limit = parts ? full * 0.16 : TARGET * 1.1;
    let e = first;
    const extras = parts ? [[]] : ROTORS.includes(f.replace('.glb', '')) ? [[], ['metal', 'accent'], ['metal', 'accent', 'dark']] : [[], ['secondary'], ['secondary', 'dark'], ['secondary', 'dark', 'metal', 'accent']];
    find: for (const extra of extras) {
      for (const error of parts ? [0.03] : [0.008, 0.016, 0.03, 0.06, 0.1]) {
        e = await load(extra);
        await e.transform(simplify({ simplifier: MeshoptSimplifier, ratio: Math.min(1, goal / tris(e)), error, lockBorder: false }), prune(), weld());
        if (tris(e) <= limit) break find;
      }
    }
    await e.transform(reorder({ encoder: MeshoptEncoder }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
    await io.write(`${out}/${f.replace('.glb', '-lod.glb')}`, e);
    l = `lod tris ${tris(e)} kb ${Math.round(fs.statSync(`${out}/${f.replace('.glb', '-lod.glb')}`).size / 1024)}`;
  }
  console.log(f, 'tris', a, 'kb', Math.round(fs.statSync(`${src}/${f}`).size / 1024), '->', Math.round(fs.statSync(`${out}/${f}`).size / 1024), l);
}
