'use client';

import { useFrame, useLoader, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { Forest } from './terrainForest.js';
import { QUALITY } from './settings.js';
import { useSetting } from './SettingsPanel.jsx';
import { loadTerrain, TERRAIN, terrainState } from './terrain.js';
import { updateCraters } from './terrainCraters.js';
import { TerrainMesh, TERRAIN_QUALITY, terrainUniforms } from './terrainMesh.js';
import { Landmarks } from './terrainObjects.js';
import { Scatter } from './terrainScatter.js';
import { TerrainShadowPass } from './terrainShadow.js';
import { buildForestTexture, buildHeightTexture, buildMaterialArray, buildRegionTexture, buildRoadTexture, buildStrataTexture, villageUniform } from './terrainTextures.js';

class HeightLoader extends THREE.Loader {
  load(url, onLoad, onProgress, onError) {
    loadTerrain(url).then(onLoad, onError);
  }
}

const TEXTURE_NAMES = Object.keys(TERRAIN.textures);
const TEXTURE_URLS = Object.values(TERRAIN.textures);
const RELEASE_DELAY = 15000;
const store = { gl: null, shared: null, users: 0, timer: 0 };

function createShared(gl, list, level) {
  const textures = Object.fromEntries(TEXTURE_NAMES.map((name, i) => [name, list[i]]));
  const anisotropy = Math.min((TERRAIN_QUALITY[level] || TERRAIN_QUALITY.high).anisotropy, gl.capabilities.getMaxAnisotropy());
  const albedo = buildMaterialArray(gl, TERRAIN.materials.map((name) => textures[`${name}A`]), THREE.SRGBColorSpace, anisotropy);
  const normal = buildMaterialArray(gl, TERRAIN.materials.map((name) => textures[`${name}N`]), THREE.NoColorSpace, anisotropy);
  const heightTex = buildHeightTexture();
  const forestTex = buildForestTexture();
  const strataTex = buildStrataTexture();
  const regionTex = buildRegionTexture();
  const roadTex = buildRoadTexture();
  const uniforms = terrainUniforms({ heightTex, forestTex, strataTex, regionTex, roadTex, villages: villageUniform(), maps: textures.maps, land: textures.land, albedo: albedo.texture, normal: normal.texture });
  return { uniforms, heightTex, owned: [albedo, normal, heightTex, forestTex, strataTex, regionTex, roadTex] };
}

function dropShared() {
  store.shared?.owned.forEach((item) => item.dispose());
  store.shared = null;
  store.gl = null;
}

function takeShared(gl, list, level) {
  if (store.gl !== gl) dropShared();
  if (!store.shared) {
    store.shared = createShared(gl, list, level);
    store.gl = gl;
  }
  return store.shared;
}

export default function Terrain() {
  const gl = useThree((s) => s.gl);
  useLoader(HeightLoader, TERRAIN.heightUrl);
  const textures = useLoader(THREE.TextureLoader, TEXTURE_URLS);
  const level = useSetting('quality');
  const firstLevel = useRef(level);

  const shared = useMemo(() => takeShared(gl, textures, firstLevel.current), [gl, textures]);

  const world = useMemo(() => {
    const quality = TERRAIN_QUALITY[level] || TERRAIN_QUALITY.high;
    const mesh = new TerrainMesh(shared.uniforms, quality, (QUALITY[level] || QUALITY.high).relief !== 0);
    const forest = new Forest(gl, shared.uniforms, level);
    const shadow = new TerrainShadowPass(shared.heightTex, quality.shadow, quality.strips);
    const landmarks = new Landmarks(shared.uniforms, level);
    const scatter = new Scatter(shared.uniforms, level);
    return { mesh, forest, shadow, landmarks, scatter };
  }, [gl, shared, level]);

  useEffect(() => {
    terrainState.active = true;
    return () => {
      terrainState.active = false;
    };
  }, []);

  useEffect(() => {
    clearTimeout(store.timer);
    store.users += 1;
    return () => {
      store.users -= 1;
      clearTimeout(store.timer);
      store.timer = setTimeout(() => {
        if (store.users === 0) dropShared();
      }, RELEASE_DELAY);
    };
  }, [shared]);

  useEffect(
    () => () => {
      world.mesh.dispose();
      world.forest.dispose();
      world.shadow.dispose();
      world.landmarks.dispose();
      world.scatter.dispose();
    },
    [world],
  );

  useFrame(({ camera, clock, size, viewport }) => {
    updateCraters(clock.elapsedTime);
    world.shadow.update(gl);
    world.mesh.update(camera, size.height * viewport.dpr);
    world.forest.update(camera);
    world.scatter.update(camera);
  }, 0.75);

  return (
    <>
      <primitive object={world.mesh.group} />
      <primitive object={world.forest.group} />
      <primitive object={world.landmarks.group} />
      <primitive object={world.scatter.group} />
    </>
  );
}
