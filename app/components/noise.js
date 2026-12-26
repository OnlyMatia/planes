import * as THREE from 'three';

const SIZE = 128;

const vertexShader = `
void main() {
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const fragmentShader = `
uniform float layer;
uniform float size;

vec3 hash33(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}

float worley(vec3 p, float period) {
  vec3 id = floor(p);
  vec3 f = fract(p);
  float d = 1.0;
  for (int x = -1; x <= 1; x++) {
    for (int y = -1; y <= 1; y++) {
      for (int z = -1; z <= 1; z++) {
        vec3 o = vec3(float(x), float(y), float(z));
        vec3 r = o + hash33(mod(id + o, period)) - f;
        d = min(d, dot(r, r));
      }
    }
  }
  return clamp(1.0 - sqrt(d), 0.0, 1.0);
}

float grad(vec3 i, vec3 f, vec3 o, float period) {
  return dot(hash33(mod(i + o, period)) * 2.0 - 1.0, f - o);
}

float perlin(vec3 p, float period) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float n000 = grad(i, f, vec3(0.0, 0.0, 0.0), period);
  float n100 = grad(i, f, vec3(1.0, 0.0, 0.0), period);
  float n010 = grad(i, f, vec3(0.0, 1.0, 0.0), period);
  float n110 = grad(i, f, vec3(1.0, 1.0, 0.0), period);
  float n001 = grad(i, f, vec3(0.0, 0.0, 1.0), period);
  float n101 = grad(i, f, vec3(1.0, 0.0, 1.0), period);
  float n011 = grad(i, f, vec3(0.0, 1.0, 1.0), period);
  float n111 = grad(i, f, vec3(1.0, 1.0, 1.0), period);
  return mix(
    mix(mix(n000, n100, u.x), mix(n010, n110, u.x), u.y),
    mix(mix(n001, n101, u.x), mix(n011, n111, u.x), u.y),
    u.z
  );
}

float perlinFbm(vec3 p, float freq) {
  float sum = 0.0;
  float amp = 1.0;
  float norm = 0.0;
  for (int i = 0; i < 5; i++) {
    sum += perlin(p * freq, freq) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.0;
  }
  return sum / norm;
}

float worleyFbm(vec3 p, float freq) {
  return worley(p * freq, freq) * 0.625 + worley(p * freq * 2.0, freq * 2.0) * 0.25 + worley(p * freq * 4.0, freq * 4.0) * 0.125;
}

void main() {
  vec3 p = vec3(gl_FragCoord.xy / size, layer);
  float pf = clamp(perlinFbm(p, 4.0) * 0.9 + 0.5, 0.0, 1.0);
  float w0 = worleyFbm(p, 4.0);
  float pw = clamp((pf - (w0 - 1.0)) / (2.0 - w0), 0.0, 1.0);
  gl_FragColor = vec4(pw, worleyFbm(p, 6.0), worleyFbm(p, 12.0), worleyFbm(p, 24.0));
}`;

export function createCloudNoise(renderer) {
  const target = new THREE.WebGL3DRenderTarget(SIZE, SIZE, SIZE, { depthBuffer: false });
  const texture = target.texture;
  texture.format = THREE.RGBAFormat;
  texture.type = THREE.UnsignedByteType;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.wrapR = THREE.RepeatWrapping;
  texture.generateMipmaps = false;

  const material = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    depthTest: false,
    depthWrite: false,
    uniforms: { layer: { value: 0 }, size: { value: SIZE } },
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(quad);
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const data = new Uint8Array(SIZE * SIZE * SIZE * 4);
  const layerSize = SIZE * SIZE * 4;
  const previous = renderer.getRenderTarget();
  for (let i = 0; i < SIZE; i++) {
    material.uniforms.layer.value = (i + 0.5) / SIZE;
    renderer.setRenderTarget(target, i);
    renderer.render(scene, camera);
    renderer.readRenderTargetPixels(target, 0, 0, SIZE, SIZE, data.subarray(i * layerSize, (i + 1) * layerSize));
  }
  renderer.setRenderTarget(previous);

  quad.geometry.dispose();
  material.dispose();
  return { target, data, size: SIZE };
}
