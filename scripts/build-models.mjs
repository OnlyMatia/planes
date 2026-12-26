import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { buildTurret, CAPITAL_BUILDERS } from './models/capitals.mjs';
import { FIGHTER_BUILDERS } from './models/fighters.mjs';
import { SPECIAL_BUILDERS } from './models/specials.mjs';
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

const FIGHTER_MATERIALS = {
  fuselage: { color: '#cfcbc2', roughness: 0.55, metalness: 0.35 },
  wing: { color: '#cfcbc2', roughness: 0.55, metalness: 0.35 },
  fin: { color: '#cfcbc2', roughness: 0.55, metalness: 0.35 },
  nacelle: { color: '#6b7079', roughness: 0.5, metalness: 0.45 },
  secondary: { color: '#6b7079', roughness: 0.6, metalness: 0.5 },
  dark: { color: '#1c1f24', roughness: 0.5, metalness: 0.6 },
  accent: { color: '#b4532e', roughness: 0.5, metalness: 0.2 },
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

const layout = { ships: {}, capitals: {} };
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7);

for (const [id, build] of Object.entries({ ...FIGHTER_BUILDERS, ...SPECIAL_BUILDERS })) {
  if (only && only !== id) continue;
  const kit = build();
  const { root: model, tris } = kit.build(exportMaterials(FIGHTER_MATERIALS), id);
  const bytes = await writeGlb(model, `${id}.glb`);
  layout.ships[id] = kit.layout();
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
const previous = fs.existsSync(layoutFile) ? JSON.parse(fs.readFileSync(layoutFile, 'utf8')) : { ships: {}, capitals: {} };
const merged = { ships: { ...previous.ships, ...layout.ships }, capitals: { ...previous.capitals, ...layout.capitals } };
fs.writeFileSync(layoutFile, JSON.stringify(merged));
fs.writeFileSync(
  path.join(root, 'app', 'components', 'modelLayout.js'),
  `export const SHIP_LAYOUT = ${JSON.stringify(merged.ships)};\n\nexport const CAPITAL_LAYOUT = ${JSON.stringify(merged.capitals)};\n`,
);
