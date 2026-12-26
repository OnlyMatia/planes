import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const scenes = new Map();
const pending = new Map();
let loader = null;

export function loadedModel(url) {
  return scenes.get(url) || null;
}

export function loadModel(url) {
  if (scenes.has(url)) return Promise.resolve(scenes.get(url));
  if (!pending.has(url)) {
    if (!loader) {
      loader = new GLTFLoader();
      loader.setMeshoptDecoder(MeshoptDecoder);
    }
    const job = loader
      .loadAsync(url)
      .then((gltf) => {
        scenes.set(url, gltf.scene);
        return gltf.scene;
      })
      .finally(() => pending.delete(url));
    pending.set(url, job);
  }
  return pending.get(url);
}
