import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { buildTurret, CAPITAL_BUILDERS } from './models/capitals.mjs';
import { buildBomber } from './models/fighters.mjs';
import { JET_BUILDERS, LOD_BUILDERS } from './models/jets.mjs';
import { exportMaterials, Kit, THREE } from './models/kit.mjs';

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

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, process.env.MODEL_OUT || 'public/models');
fs.mkdirSync(outDir, { recursive: true });
Kit.debug = process.argv.includes('--debug');

const SHIP_MATERIALS = {
  hull: { color: '#8b9198', roughness: 0.6, metalness: 0.3 },
  fuselage: { color: '#cfcbc2', roughness: 0.55, metalness: 0.35 },
  wing: { color: '#cfcbc2', roughness: 0.55, metalness: 0.35 },
  fin: { color: '#cfcbc2', roughness: 0.55, metalness: 0.35 },
  nacelle: { color: '#6b7079', roughness: 0.5, metalness: 0.45 },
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
  const exporter = new GLTFExporter();
  const data = await exporter.parseAsync(object, { binary: true });
  fs.writeFileSync(path.join(outDir, file), Buffer.from(data));
  return fs.statSync(path.join(outDir, file)).size;
}

const SHIP_BUILDERS = { ...JET_BUILDERS, bomber: buildBomber };
const layout = { ships: {}, capitals: {}, stages: {} };
const isBase = (group) => group === 'core' || group.endsWith('0');
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7);

for (const [id, build] of Object.entries(SHIP_BUILDERS)) {
  if (only && only !== id) continue;
  const kit = build();
  const staged = !!JET_BUILDERS[id];
  const { root: model, tris, counts } = kit.build(exportMaterials(SHIP_MATERIALS), id, staged ? isBase : null);
  const bytes = await writeGlb(model, `${id}.glb`);
  if (LOD_BUILDERS[id]) await writeGlb(LOD_BUILDERS[id]().build(exportMaterials(SHIP_MATERIALS), id, isBase).root, `${id}-lod.glb`);
  layout.ships[id] = kit.layout({}, staged ? isBase : undefined);
  if (staged) {
    const parts = kit.build(exportMaterials(SHIP_MATERIALS), `${id}-parts`, (group) => !isBase(group));
    if (parts.tris) {
      const size = await writeGlb(parts.root, `${id}-parts.glb`);
      console.log(id, 'parts tris', Math.round(parts.tris), 'kb', Math.round(size / 1024));
    }
    const all = { ...counts, ...parts.counts };
    console.log(Object.entries(all).map(([group, n]) => `${group} ${Math.round(n)}`).join(', '));
    layout.stages[id] = kit.pieces();
  }
  console.log(id, 'tris', Math.round(tris), 'kb', Math.round(bytes / 1024), 'hitBoxes', layout.ships[id].hit.length, 'muzzles', layout.ships[id].muzzles.length, 'engines', layout.ships[id].engines.length);
}

const CAPITAL_MATERIALS = {
  bastion: {
    hull: { color: '#8b929c', roughness: 0.7, metalness: 0.45 },
    secondary: { color: '#4c535d', roughness: 0.65, metalness: 0.5 },
    dark: { color: '#1d2127', roughness: 0.6, metalness: 0.6 },
    accent: { color: '#2a6fb0', roughness: 0.5, metalness: 0.3 },
    glow: { emissive: '#7cc4ff', strength: 6 },
    reactor: { emissive: '#8ad8ff', strength: 8 },
    lights: { emissive: '#dfe8ff', strength: 4 },
  },
  kolos: {
    hull: { color: '#5d5550', roughness: 0.7, metalness: 0.45 },
    secondary: { color: '#3a3430', roughness: 0.65, metalness: 0.5 },
    dark: { color: '#16120f', roughness: 0.6, metalness: 0.6 },
    accent: { color: '#a8321e', roughness: 0.5, metalness: 0.3 },
    glow: { emissive: '#ff8a40', strength: 6 },
    reactor: { emissive: '#ff9a50', strength: 8 },
    lights: { emissive: '#ffd8a8', strength: 4 },
  },
};

const TURRET_HEAD_Y = 26;

for (const [id, build] of Object.entries(CAPITAL_BUILDERS)) {
  if (only && only !== id) continue;
  const { kit, info } = build();
  const mats = exportMaterials(CAPITAL_MATERIALS[id]);
  const { root: model, tris } = kit.build(mats, id);
  const bytes = await writeGlb(model, `${id}.glb`);
  layout.capitals[id] = { ...info, turretHeadY: TURRET_HEAD_Y };
  const turret = buildTurret();
  const group = new THREE.Group();
  group.add(turret.base.build(mats, 'base').root);
  const head = turret.head.build(mats, 'head').root;
  head.position.y = TURRET_HEAD_Y;
  group.add(head);
  const tb = await writeGlb(group, `turret-${id}.glb`);
  console.log(id, 'tris', Math.round(tris), 'kb', Math.round(bytes / 1024), 'colliders', info.colliders.length, 'turret kb', Math.round(tb / 1024));
}

const layoutFile = path.join(root, 'scripts', 'models', 'layout.json');
const previous = fs.existsSync(layoutFile) ? JSON.parse(fs.readFileSync(layoutFile, 'utf8')) : { ships: {}, capitals: {}, stages: {} };
const known = Object.fromEntries(Object.entries({ ...previous.ships, ...layout.ships }).filter(([id]) => SHIP_BUILDERS[id]));
const merged = { ships: known, capitals: { ...previous.capitals, ...layout.capitals }, stages: { ...previous.stages, ...layout.stages } };
fs.writeFileSync(layoutFile, JSON.stringify(merged));
fs.writeFileSync(
  path.join(root, 'app', 'components', 'modelLayout.js'),
  `import { SHIP_LAYOUT_X, STAGE_LAYOUT_X } from './modelLayoutX.js';\n\nexport const SHIP_LAYOUT = { ...${JSON.stringify(merged.ships)}, ...SHIP_LAYOUT_X };\n\nexport const CAPITAL_LAYOUT = ${JSON.stringify(merged.capitals)};\n\nexport const STAGE_LAYOUT = { ...${JSON.stringify(merged.stages)}, ...STAGE_LAYOUT_X };\n`,
);
