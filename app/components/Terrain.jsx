'use client';

import { useTexture } from '@react-three/drei';
import { useFrame, useLoader } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { cloudDensityGLSL, cloudState, CLOUD } from './cloudParams.js';
import { AMBIENT_BOTTOM, AMBIENT_TOP, skyGLSL, skyUniforms } from './sky.js';
import { atmosphere } from './storm.js';
import { loadTerrain, TERRAIN, terrainState } from './terrain.js';

const LEVELS = 8;
const GRID = 128;
const BASE_CELL = TERRAIN.world / TERRAIN.size;

class HeightLoader extends THREE.Loader {
  load(url, onLoad, onProgress, onError) {
    loadTerrain(url).then(onLoad, onError);
  }
}

const vertexShader = `
uniform sampler2D heightTex;
uniform float cell;
uniform vec2 center;
uniform vec3 camPos;
uniform float worldSize;
uniform float texelSize;
varying vec3 vWorld;
varying vec3 vRender;
varying vec3 vAirT;
varying vec3 vAirL;

${skyGLSL}

void main() {
  vec2 grid = vec2(position.x, -position.y);
  vec2 w = center + grid * cell;
  vec2 rel = abs(w - camPos.xz) / (${(GRID / 2).toFixed(1)} * cell);
  float m = clamp((max(rel.x, rel.y) - 0.72) / 0.18, 0.0, 1.0);
  vec2 odd = mod(grid, 2.0);
  w -= odd * cell * m;
  float lod = max(log2(cell / texelSize) + m, 0.0);
  float h = textureLod(heightTex, w / worldSize, lod).r;
  vec3 world = vec3(w.x, h, w.y);
  vec2 off = w - camPos.xz;
  vec3 render = world;
  render.y -= dot(off, off) / 12720000.0;
  vWorld = world;
  vRender = render;
  vAirL = aerialPerspective(camPos, render, vAirT);
  gl_Position = projectionMatrix * viewMatrix * vec4(render, 1.0);
}`;

const fragmentShader = `
uniform sampler2D heightTex;
uniform sampler2D mapsTex;
uniform sampler2D grassA;
uniform sampler2D grassN;
uniform sampler2D rockA;
uniform sampler2D rockN;
uniform sampler2D snowA;
uniform sampler2D snowN;
uniform sampler2D dirtA;
uniform sampler2D dirtN;
uniform vec3 camPos;
uniform float worldSize;
uniform float texelSize;
uniform vec2 innerCenter;
uniform float innerHalf;
uniform vec3 ambSky;
uniform vec3 ambGround;
uniform float cloudShadowAmount;
uniform float flash;
varying vec3 vWorld;
varying vec3 vRender;
varying vec3 vAirT;
varying vec3 vAirL;

${skyGLSL}
${cloudDensityGLSL}

vec3 unpackN(vec4 t) {
  return t.xyz * 2.0 - 1.0;
}

vec2 turnA(vec2 p) {
  return vec2(p.x * 0.7986 - p.y * 0.6018, p.x * 0.6018 + p.y * 0.7986);
}

vec2 unturnA(vec2 n) {
  return vec2(n.x * 0.7986 + n.y * 0.6018, -n.x * 0.6018 + n.y * 0.7986);
}

vec2 turnB(vec2 p) {
  return vec2(p.x * 0.3420 - p.y * 0.9397, p.x * 0.9397 + p.y * 0.3420);
}

float cloudShadow(vec3 p) {
  float od = 0.0;
  for (int i = 0; i < 3; i++) {
    float y = mix(CLOUD_BOTTOM + 250.0, CLOUD_TOP - 900.0, (float(i) + 0.5) / 3.0);
    vec3 q = p + scatterSun * ((y - p.y) / scatterSun.y);
    od += cloudDensity(q, false);
  }
  return mix(1.0, exp(-od * 1.7), cloudShadowAmount * 0.85);
}

vec3 sunIrradiance(float h) {
  float sy = max(scatterSun.y, 0.02);
  vec3 tau = (BETA_R * H_R * exp(-h / H_R) + BETA_M * MIE_EXT * H_M * exp(-h / H_M)) / sy;
  return exp(-tau) * scatterE;
}

void main() {
  if (innerHalf > 0.0) {
    vec2 dd = abs(vWorld.xz - innerCenter);
    if (max(dd.x, dd.y) < innerHalf) discard;
  }
  vec2 xz = vWorld.xz;
  vec2 uv = xz / worldSize;
  float footprint = max(length(fwidth(xz)), 1e-3);
  float nl = max(log2(footprint / texelSize), 0.0);
  float e = texelSize * exp2(nl);
  float hL = textureLod(heightTex, (xz - vec2(e, 0.0)) / worldSize, nl).r;
  float hR = textureLod(heightTex, (xz + vec2(e, 0.0)) / worldSize, nl).r;
  float hD = textureLod(heightTex, (xz - vec2(0.0, e)) / worldSize, nl).r;
  float hU = textureLod(heightTex, (xz + vec2(0.0, e)) / worldSize, nl).r;
  vec3 N = normalize(vec3(hL - hR, 2.0 * e, hD - hU));

  vec4 maps = texture2D(mapsTex, uv);
  float bakedShadow = maps.r;
  float ao = maps.g;
  float flow = maps.b;
  float delta = (maps.a - 0.5) * 120.0;

  float macro = texture2D(grassA, xz / 2300.0).a;
  float macro2 = texture2D(rockA, xz / 5200.0).a;
  float slope = 1.0 - N.y;
  float alpine = smoothstep(1650.0, 2350.0, vWorld.y + (macro - 0.5) * 350.0);
  float rockW = smoothstep(0.22, 0.34, slope + (macro - 0.5) * 0.1 + clamp(-delta, 0.0, 40.0) * 0.004);
  rockW = max(rockW, alpine * 0.8 * smoothstep(0.06, 0.2, slope));
  float facing = dot(normalize(N.xz + 1e-4), normalize(scatterSun.xz));
  float snowLine = 2280.0 + (macro2 - 0.5) * 520.0 + facing * 160.0;
  float snowW = smoothstep(snowLine - 120.0, snowLine + 160.0, vWorld.y) * (1.0 - smoothstep(0.44, 0.66, slope - (vWorld.y - snowLine) * 0.0002));
  float dirtW = clamp(smoothstep(0.28, 0.8, flow) * 0.85 + smoothstep(6.0, 26.0, delta) * 0.55 + alpine * 0.3, 0.0, 1.0) * (1.0 - rockW);
  float wGrass = (1.0 - rockW) * (1.0 - dirtW) * (1.0 - snowW);
  float wDirt = dirtW * (1.0 - snowW);
  float wRock = rockW * (1.0 - snowW);
  float wSnow = snowW;

  vec2 gUv = xz / 46.0;
  vec2 gUvB = turnA(xz) / 67.0 + vec2(0.37, 0.71);
  float patchMix = smoothstep(0.32, 0.68, texture2D(dirtA, turnB(xz) / 730.0).a);
  vec4 gA = mix(mix(texture2D(grassA, gUv), texture2D(grassA, gUvB), patchMix), texture2D(grassA, turnB(xz) / 310.0), 0.4);
  vec2 dUv = xz / 34.0;
  vec4 dA = wDirt > 0.002 ? mix(texture2D(dirtA, dUv), texture2D(dirtA, turnA(xz) / 240.0), 0.45) : vec4(0.2, 0.17, 0.13, 0.4);
  vec2 sUvB = turnA(xz) / 91.0 + vec2(0.13, 0.57);
  vec4 sA = wSnow > 0.002 ? mix(texture2D(snowA, xz / 58.0), texture2D(snowA, sUvB), patchMix) : vec4(0.9, 0.92, 0.95, 0.5);
  sA.rgb = mix(sA.rgb, vec3(0.86, 0.89, 0.94), 0.55);

  vec3 tw = pow(abs(N), vec3(4.0));
  tw /= tw.x + tw.y + tw.z;
  vec4 rA = vec4(0.25, 0.24, 0.22, 0.5);
  vec3 rNw = N;
  vec2 rockPlane = tw.x > tw.y && tw.x > tw.z ? vWorld.zy : tw.y > tw.z ? vWorld.xz : vWorld.xy;
  if (wRock > 0.002) {
    vec3 p = vWorld / 72.0;
    vec4 ax = texture2D(rockA, p.zy);
    vec4 ay = texture2D(rockA, p.xz);
    vec4 az = texture2D(rockA, p.xy);
    rA = ax * tw.x + ay * tw.y + az * tw.z;
    vec4 rB = textureLod(rockA, turnA(rockPlane) / 268.0, max(log2(footprint / 268.0 * 1024.0), 0.0));
    rA = mix(rA, rB, 0.36 + 0.24 * patchMix);
    rA.rgb *= vec3(0.62, 0.58, 0.53) * mix(0.85, 1.1, macro2);
    vec3 nx = unpackN(texture2D(rockN, p.zy));
    vec3 ny = unpackN(texture2D(rockN, p.xz));
    vec3 nz = unpackN(texture2D(rockN, p.xy));
    vec2 nr = unturnA(unpackN(textureLod(rockN, turnA(rockPlane) / 131.0, max(log2(footprint / 131.0 * 1024.0), 0.0))).xy);
    float keep = 1.1 - 0.65 * patchMix;
    float swap = 0.35 + 0.65 * patchMix;
    vec3 broad = tw.x > tw.y && tw.x > tw.z ? vec3(0.0, nr.y, nr.x) : tw.y > tw.z ? vec3(nr.x, 0.0, nr.y) : vec3(nr.x, nr.y, 0.0);
    rNw = normalize(N + (vec3(0.0, nx.y, nx.x) * tw.x + vec3(ny.x, 0.0, ny.y) * tw.y + vec3(nz.x, nz.y, 0.0) * tw.z) * keep + broad * swap);
  }

  float hg = gA.a + wGrass;
  float hdi = dA.a + wDirt;
  float hr = rA.a + wRock;
  float hs = sA.a * 0.6 + wSnow * 1.15;
  float top = max(max(hg, hdi), max(hr, hs)) - 0.25;
  vec4 bw = max(vec4(hg, hdi, hr, hs) - top, 0.0) * vec4(wGrass, wDirt, wRock, wSnow) + 1e-5;
  bw /= bw.x + bw.y + bw.z + bw.w;

  float wet = smoothstep(0.35, 0.9, flow);
  vec3 grassCol = gA.rgb * mix(vec3(1.0), vec3(1.25, 1.1, 0.75), smoothstep(1300.0, 2100.0, vWorld.y)) * mix(0.85, 1.12, macro) * (1.0 - wet * 0.25);
  vec3 dirtCol = mix(dA.rgb, vec3(dot(dA.rgb, vec3(0.33))) * vec3(0.95, 0.95, 0.97), alpine * 0.6);
  vec3 albedo = grassCol * bw.x + dirtCol * bw.y + rA.rgb * bw.z + sA.rgb * bw.w;

  vec3 gN = unpackN(texture2D(grassN, gUv));
  vec3 gNB = unpackN(texture2D(grassN, gUvB));
  gN.xy = mix(gN.xy, unturnA(gNB.xy), patchMix);
  vec3 Nd = normalize(N + vec3(gN.x, 0.0, gN.y) * 0.45 * bw.x);
  if (wDirt > 0.002) {
    vec3 dN = unpackN(texture2D(dirtN, dUv));
    Nd = normalize(Nd + vec3(dN.x, 0.0, dN.y) * 0.5 * bw.y);
  }
  if (wSnow > 0.002) {
    vec3 sN = unpackN(texture2D(snowN, xz / 58.0));
    Nd = normalize(Nd + vec3(sN.x, 0.0, sN.y) * 0.2 * bw.w);
  }
  Nd = normalize(mix(Nd, rNw, bw.z));

  float viewDist = length(camPos - vRender);
  float closeUp = 1.0 - smoothstep(90.0, 420.0, viewDist);
  if (closeUp > 0.0) {
    float grain = max(log2(footprint / 7.3 * 1024.0), 0.0);
    vec3 fineG = unpackN(textureLod(grassN, turnA(xz) / 7.3, grain));
    vec3 fineR = unpackN(textureLod(rockN, turnA(rockPlane) / 9.1, grain));
    float fineA = textureLod(rockA, turnB(rockPlane) / 11.7, grain).a;
    vec2 fine = mix(fineG.xy * 0.35 * (1.0 - bw.w * 0.6), fineR.xy * 0.55, bw.z) * closeUp;
    Nd = normalize(Nd + vec3(fine.x, 0.0, fine.y) * (0.4 + 0.6 * tw.y) + vec3(0.0, fine.y, 0.0) * (1.0 - tw.y) * 0.6);
    albedo *= mix(1.0, 0.72 + 0.56 * fineA, closeUp * (0.35 + 0.4 * bw.z));
  }

  float shadow = min(bakedShadow, 1.0) * cloudShadow(vWorld);
  float ndl = max(dot(Nd, scatterSun), 0.0);
  vec3 direct = sunIrradiance(vWorld.y) * ndl * shadow;
  vec3 ambient = mix(ambGround, ambSky, Nd.y * 0.5 + 0.5) * (0.5 + 0.5 * ao);
  vec3 color = albedo * (direct / 3.14159265 + ambient * 2.5);

  vec3 V = normalize(camPos - vRender);
  vec3 H = normalize(V + scatterSun);
  float spec = pow(max(dot(Nd, H), 0.0), 60.0) * bw.w * 0.25 + pow(max(dot(Nd, H), 0.0), 16.0) * wet * bw.x * 0.06;
  color += sunIrradiance(vWorld.y) * spec * shadow * ndl;
  color += albedo * flash * vec3(0.6, 0.65, 0.8);

  color = color * vAirT + vAirL;
  float far = smoothstep(125000.0, 160000.0, length(vRender.xz - camPos.xz));
  color = mix(color, skyRadiance(normalize(vRender - camPos)), far);
  gl_FragColor = vec4(color, 1.0);
}`;

function ringGeometry(full) {
  const hole = GRID / 4 - 3;
  const pos = full.attributes.position;
  const index = [];
  const src = full.index.array;
  for (let i = 0; i < src.length; i += 3) {
    let inside = true;
    for (let k = 0; k < 3; k++) {
      const v = src[i + k];
      if (Math.max(Math.abs(pos.getX(v)), Math.abs(pos.getY(v))) > hole) inside = false;
    }
    if (!inside) index.push(src[i], src[i + 1], src[i + 2]);
  }
  const ring = full.clone();
  ring.setIndex(index);
  return ring;
}

function buildHeightTexture(heights) {
  const n = TERRAIN.size;
  const mipmaps = [{ data: heights, width: n, height: n }];
  let prev = heights;
  let size = n;
  while (size > 1) {
    const next = size >> 1;
    const data = new Float32Array(next * next);
    for (let j = 0; j < next; j++) {
      for (let i = 0; i < next; i++) {
        const a = (j * 2) * size + i * 2;
        data[j * next + i] = (prev[a] + prev[a + 1] + prev[a + size] + prev[a + size + 1]) * 0.25;
      }
    }
    mipmaps.push({ data, width: next, height: next });
    prev = data;
    size = next;
  }
  const tex = new THREE.DataTexture(heights, n, n, THREE.RedFormat, THREE.FloatType);
  tex.mipmaps = mipmaps;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

export default function Terrain() {
  const heights = useLoader(HeightLoader, TERRAIN.heightUrl);
  const textures = useTexture(TERRAIN.textures);

  const heightTex = useMemo(() => buildHeightTexture(heights), [heights]);

  const shared = useMemo(() => {
    for (const [key, tex] of Object.entries(textures)) {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.anisotropy = 8;
      tex.colorSpace = key.endsWith('A') ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      tex.needsUpdate = true;
    }
    return {
      ...skyUniforms(),
      heightTex: { value: heightTex },
      mapsTex: { value: textures.maps },
      grassA: { value: textures.grassA },
      grassN: { value: textures.grassN },
      rockA: { value: textures.rockA },
      rockN: { value: textures.rockN },
      snowA: { value: textures.snowA },
      snowN: { value: textures.snowN },
      dirtA: { value: textures.dirtA },
      dirtN: { value: textures.dirtN },
      noiseTex: { value: null },
      cloudTime: { value: 0 },
      coverage: { value: CLOUD.coverage },
      cloudShadowAmount: { value: 0 },
      camPos: { value: new THREE.Vector3() },
      worldSize: { value: TERRAIN.world },
      texelSize: { value: BASE_CELL },
      ambSky: { value: AMBIENT_TOP.clone() },
      ambGround: { value: AMBIENT_BOTTOM.clone() },
      flash: { value: 0 },
    };
  }, [textures, heightTex]);

  const levels = useMemo(() => {
    const full = new THREE.PlaneGeometry(GRID, GRID, GRID, GRID);
    const ring = ringGeometry(full);
    return Array.from({ length: LEVELS }, (_, k) => {
      const material = new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader,
        uniforms: {
          ...shared,
          cell: { value: BASE_CELL * 2 ** k },
          center: { value: new THREE.Vector2() },
          innerCenter: { value: new THREE.Vector2() },
          innerHalf: { value: 0 },
        },
        polygonOffset: k > 0,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: k * 2,
      });
      return { geometry: k === 0 ? full : ring, material, cell: BASE_CELL * 2 ** k };
    });
  }, [shared]);

  useEffect(() => {
    terrainState.active = true;
    return () => {
      terrainState.active = false;
      levels.forEach((l) => l.material.dispose());
      levels[0]?.geometry.dispose();
      levels[1]?.geometry.dispose();
      heightTex.dispose();
    };
  }, [levels, heightTex]);

  useFrame(({ camera }) => {
    const cx = camera.position.x;
    const cz = camera.position.z;
    shared.camPos.value.copy(camera.position);
    shared.cloudTime.value = cloudState.time;
    if (cloudState.texture && shared.noiseTex.value !== cloudState.texture) shared.noiseTex.value = cloudState.texture;
    shared.cloudShadowAmount.value = cloudState.texture ? 1 : 0;
    shared.flash.value = atmosphere.flash * 0.25;
    let prevCenterX = 0;
    let prevCenterZ = 0;
    let prevHalf = 0;
    levels.forEach((level, k) => {
      const snap = level.cell * 2;
      const x = Math.floor(cx / snap + 0.5) * snap;
      const z = Math.floor(cz / snap + 0.5) * snap;
      const u = level.material.uniforms;
      u.center.value.set(x, z);
      if (k > 0) {
        u.innerCenter.value.set(prevCenterX, prevCenterZ);
        u.innerHalf.value = prevHalf - level.cell * 0.25;
      }
      prevCenterX = x;
      prevCenterZ = z;
      prevHalf = (GRID / 2) * level.cell;
    });
  });

  return levels.map((level, k) => <mesh key={k} geometry={level.geometry} material={level.material} frustumCulled={false} renderOrder={k} />);
}
