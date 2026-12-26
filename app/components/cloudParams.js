export const CLOUD = {
  bottom: 2300,
  top: 5600,
  baseScale: 1 / 4200,
  detailScale: 1 / 520,
  weatherScale: 1 / 22000,
  windX: 6,
  windZ: 2,
  coverage: 0.47,
  extinction: 0.1,
  topTaper: 0.22,
};

export const cloudState = { time: 0, data: null, size: 0, texture: null };

export const cloudUniforms = {
  noiseTex: { value: null },
  cloudTime: { value: 0 },
  coverage: { value: CLOUD.coverage },
};

export function glslFloat(n) {
  return Number.isInteger(n) ? n.toFixed(1) : String(n);
}

const f = glslFloat;

export const cloudDensityGLSL = `
precision highp sampler3D;
uniform sampler3D noiseTex;
uniform float cloudTime;
uniform float coverage;

const float CLOUD_BOTTOM = ${f(CLOUD.bottom)};
const float CLOUD_TOP = ${f(CLOUD.top)};
const float BASE_SCALE = ${f(CLOUD.baseScale)};
const float DETAIL_SCALE = ${f(CLOUD.detailScale)};
const float WEATHER_SCALE = ${f(CLOUD.weatherScale)};

float cloudRemap(float v, float a, float b, float c, float d) {
  return c + (v - a) / (b - a) * (d - c);
}

float cloudDensity(vec3 p, bool detail) {
  float h = (p.y - CLOUD_BOTTOM) / (CLOUD_TOP - CLOUD_BOTTOM);
  if (h <= 0.0 || h >= 1.0) return 0.0;
  vec3 q = p + vec3(cloudTime * ${f(CLOUD.windX)}, 0.0, cloudTime * ${f(CLOUD.windZ)});
  float weather = clamp(cloudRemap(texture(noiseTex, vec3(q.x * WEATHER_SCALE, 0.37, q.z * WEATHER_SCALE)).r, 0.6, 0.78, 0.0, 1.0), 0.0, 1.0);
  float cov = clamp((coverage + (weather - 0.5) * 0.5) * (1.0 - ${f(CLOUD.topTaper)} * h), 0.0, 0.97);
  float edge = smoothstep(0.0, 0.07, h) * (1.0 - smoothstep(0.35, 1.0, h));
  vec4 n = texture(noiseTex, q * BASE_SCALE);
  float wf = n.g * 0.625 + n.b * 0.25 + n.a * 0.125;
  float shape = clamp(cloudRemap(cloudRemap(n.r, wf - 1.0, 1.0, 0.0, 1.0), 0.7, 0.9, 0.0, 1.0), 0.0, 1.0) * edge;
  float d = clamp(cloudRemap(shape, 1.0 - cov, 1.0, 0.0, 1.0), 0.0, 1.0);
  if (detail && d > 0.0) {
    vec4 dn = texture(noiseTex, q * DETAIL_SCALE);
    float df = dn.g * 0.625 + dn.b * 0.25 + dn.a * 0.125;
    d = clamp(cloudRemap(d, (1.0 - df) * 0.45, 1.0, 0.0, 1.0), 0.0, 1.0);
  }
  return smoothstep(0.12, 0.45, d);
}
`;
