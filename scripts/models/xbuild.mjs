import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { exportMaterials, Kit } from './kit.mjs';
import { X_BUILDERS } from './xindex.mjs';

globalThis.FileReader = class {
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then((buffer) => {
      this.result = buffer;
      this.onloadend?.();
    });
  }
  readAsDataURL(blob) {
    blob.arrayBuffer().then((buffer) => {
      this.result = `data:${blob.type || 'application/octet-stream'};base64,${Buffer.from(buffer).toString('base64')}`;
      this.onloadend?.();
    });
  }
};

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const outDir = path.resolve(root, process.env.MODEL_OUT || 'public/models');
fs.mkdirSync(outDir, { recursive: true });
Kit.debug = process.argv.includes('--debug');
const wanted = process.argv.slice(2).filter((a) => !a.startsWith('--'));

const MATERIALS = {
  hull: { color: '#8b9198', roughness: 0.6, metalness: 0.3 },
  secondary: { color: '#6b7079', roughness: 0.6, metalness: 0.5 },
  dark: { color: '#1c1f24', roughness: 0.5, metalness: 0.6 },
  seam: { color: '#15181c', roughness: 0.8, metalness: 0.2 },
  accent: { color: '#b4532e', roughness: 0.5, metalness: 0.2 },
  plate: { color: '#7b828a', roughness: 0.45, metalness: 0.6 },
  glow: { emissive: '#7cc4ff', strength: 6 },
  metal: { color: '#5c5f66', roughness: 0.28, metalness: 0.95 },
  glass: { color: '#0e1c26', roughness: 0.05, metalness: 0.3 },
  engine: { emissive: '#8fd8ff', strength: 6 },
  navLeft: { emissive: '#ff3010', strength: 5 },
  navRight: { emissive: '#30ff70', strength: 5 },
  strobe: { emissive: '#ffffff', strength: 5 },
};

async function writeGlb(object, file) {
  const data = await new GLTFExporter().parseAsync(object, { binary: true });
  fs.writeFileSync(path.join(outDir, file), Buffer.from(data));
}

const isBase = (group) => group === 'core' || group.endsWith('0');
const layoutFile = path.join(root, 'scripts', 'models', 'xlayout.json');
const layout = fs.existsSync(layoutFile) ? JSON.parse(fs.readFileSync(layoutFile, 'utf8')) : { ships: {}, stages: {} };

for (const [id, build] of Object.entries(X_BUILDERS)) {
  if (wanted.length && !wanted.includes(id)) continue;
  const kit = build();
  const base = kit.build(exportMaterials(MATERIALS), id, isBase);
  await writeGlb(base.root, `${id}.glb`);
  const parts = kit.build(exportMaterials(MATERIALS), `${id}-parts`, (group) => !isBase(group));
  if (parts.tris) await writeGlb(parts.root, `${id}-parts.glb`);
  const ship = kit.layout({}, isBase);
  layout.ships[id] = ship;
  layout.stages[id] = kit.pieces();
  const all = { ...base.counts, ...parts.counts };
  const top = ['engine', 'wings', 'armor', 'gun', 'missile'].reduce((n, p) => n + (all[`${p}3`] || 0), 0) + (all.core || 0);
  let low = [Infinity, Infinity, Infinity];
  let high = [-Infinity, -Infinity, -Infinity];
  for (const b of ship.hit) {
    low = low.map((v, i) => Math.min(v, b[i]));
    high = high.map((v, i) => Math.max(v, b[i + 3]));
  }
  console.log(`${id} base ${Math.round(base.tris)} full3 ${Math.round(top)} size ${high.map((v, i) => (v - low[i] - 0.7).toFixed(1)).join('x')} hit ${ship.hit.length} muz ${ship.muzzles.length} eng ${ship.engines.length} tip ${ship.wingtips.length} pyl ${ship.pylons.length} | ${Object.entries(all).map(([g, n]) => `${g}:${Math.round(n)}`).join(' ')}`);
}

const known = (table) => Object.fromEntries(Object.keys(X_BUILDERS).filter((id) => table[id]).map((id) => [id, table[id]]));
const merged = { ships: known(layout.ships), stages: known(layout.stages) };
fs.writeFileSync(layoutFile, JSON.stringify(merged));
fs.writeFileSync(path.join(root, 'app', 'components', 'modelLayoutX.js'), `export const SHIP_LAYOUT_X = ${JSON.stringify(merged.ships)};\n\nexport const STAGE_LAYOUT_X = ${JSON.stringify(merged.stages)};\n`);
