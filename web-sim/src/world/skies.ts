import * as THREE from 'three';

const SPACE_SKY_VERT = /* glsl */ `
varying vec3 vLocalDir;
void main() {
  vLocalDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SPACE_SKY_FRAG = /* glsl */ `
uniform float uSpinAngle;
uniform vec3 uSunDir;

varying vec3 vLocalDir;

float hash31(vec3 p) {
  p = fract(p * vec3(443.8975, 397.2973, 491.1871));
  p += dot(p, p.yxz + 19.19);
  return fract((p.x + p.y) * p.z);
}

vec3 starLayer(vec3 dir, float scale, float density, float brightness) {
  vec3 p = dir * scale;
  vec3 id = floor(p);
  vec3 f = fract(p) - 0.5;
  float h = hash31(id);
  if (h < density) return vec3(0.0);
  vec3 offset = vec3(
    hash31(id + 1.13),
    hash31(id + 2.71),
    hash31(id + 4.19)
  ) - 0.5;
  float d = length(f - offset * 0.6);
  float star = smoothstep(0.11, 0.015, d);
  float temp = hash31(id + 9.31);
  vec3 tint = mix(vec3(0.76, 0.86, 1.0), vec3(1.0, 0.94, 0.82), temp);
  float mag = pow(clamp((h - density) / (1.0 - density), 0.0, 1.0), 2.2);
  return tint * star * brightness * (0.35 + 1.35 * mag);
}

void main() {
  float c = cos(uSpinAngle);
  float s = sin(uSpinAngle);
  vec3 d = normalize(vLocalDir);
  vec3 idir = vec3(d.x * c - d.y * s, d.x * s + d.y * c, d.z);

  vec3 col = vec3(0.004, 0.006, 0.013);

  // Subtle Milky Way galactic band tilted relative to ecliptic
  vec3 galN = normalize(vec3(0.42, 0.82, -0.39));
  float band = exp(-pow(abs(dot(idir, galN)) * 5.2, 1.7));
  float dust = hash31(floor(idir * 14.0)) * 0.4 + 0.6;
  col += vec3(0.032, 0.044, 0.072) * band * dust;

  // Multi-layer crisp starfield
  col += starLayer(idir, 85.0, 0.980, 1.95);
  col += starLayer(idir, 175.0, 0.976, 1.25);
  col += starLayer(idir, 290.0, 0.972, 0.75);

  // Sun disk & soft orbital corona
  vec3 sdir = normalize(uSunDir);
  float cosS = max(dot(idir, sdir), 0.0);
  float sunDisk = smoothstep(0.99965, 0.99988, cosS);
  float sunCorona = pow(cosS, 180.0) * 0.85 + pow(cosS, 22.0) * 0.09;
  col += vec3(1.0, 0.96, 0.88) * (sunDisk * 8.0 + sunCorona);

  gl_FragColor = vec4(col, 1.0);
}
`;

const EARTH_ATMO_VERT = /* glsl */ `
varying vec3 vWorldNormal;
varying vec3 vWorldPos;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const EARTH_ATMO_FRAG = /* glsl */ `
uniform vec3 uSunDir;
uniform vec3 uColor;
uniform float uIntensity;

varying vec3 vWorldNormal;
varying vec3 vWorldPos;

void main() {
  vec3 n = normalize(vWorldNormal);
  vec3 v = normalize(cameraPosition - vWorldPos);
  float fresnel = pow(clamp(1.0 - abs(dot(n, v)), 0.0, 1.0), 3.2);
  float sunLit = smoothstep(-0.22, 0.45, dot(-n, normalize(uSunDir)));
  vec3 col = uColor * fresnel * sunLit * uIntensity;
  gl_FragColor = vec4(col, fresnel * sunLit);
}
`;

export interface SkyHandle {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  setSpinAngle(angle: number): void;
  setSunDir(dir: THREE.Vector3): void;
  dispose(): void;
}

export type SpaceSkyHandle = SkyHandle;

const LUNAR_SKY_FRAG = /* glsl */ `
uniform vec3 uSunDir;
varying vec3 vLocalDir;

float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

void main() {
  vec3 dir = normalize(vLocalDir);
  vec3 sdir = normalize(uSunDir);

  // Pitch-black airless lunar vacuum sky (zero atmospheric scattering)
  vec3 col = vec3(0.004, 0.005, 0.008);

  vec3 cell1 = floor(dir * 320.0);
  float n1 = hash31(cell1);
  if (n1 > 0.9965) {
    float b = (n1 - 0.9965) / 0.0035;
    float tint = hash31(cell1 + 19.7);
    vec3 starCol = mix(vec3(0.76, 0.85, 1.0), vec3(1.0, 0.94, 0.84), tint);
    col += starCol * (0.45 + b * 1.45);
  }

  vec3 cell2 = floor(dir * 520.0);
  float n2 = hash31(cell2 + 41.3);
  if (n2 > 0.9978) {
    col += vec3(0.72, 0.78, 0.88) * 0.42;
  }

  // Harsh crisp white unfiltered lunar Sun disk (~0.53 deg apparent diameter)
  float sdot = dot(dir, sdir);
  float sunDisk = smoothstep(0.99985, 0.99993, sdot);
  float corona = pow(max(sdot, 0.0), 420.0) * 0.55;
  col += vec3(3.2, 3.15, 3.0) * sunDisk + vec3(0.95, 0.94, 0.90) * corona;

  gl_FragColor = vec4(col, 1.0);
}
`;

export function createLunarSky(sunDir: THREE.Vector3): SkyHandle {
  const geom = new THREE.SphereGeometry(4200, 48, 24);
  const material = new THREE.ShaderMaterial({
    vertexShader: SPACE_SKY_VERT,
    fragmentShader: LUNAR_SKY_FRAG,
    uniforms: {
      uSunDir: { value: sunDir.clone().normalize() },
    },
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const mesh = new THREE.Mesh(geom, material);
  mesh.name = 'LunarSky';
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;

  return {
    mesh,
    material,
    setSpinAngle() {
      // Airless non-rotating lunar sky
    },
    setSunDir(dir: THREE.Vector3) {
      material.uniforms.uSunDir.value.copy(dir).normalize();
    },
    dispose() {
      geom.dispose();
      material.dispose();
    },
  };
}

export function createSpaceSky(sunDir: THREE.Vector3): SpaceSkyHandle {
  const geom = new THREE.SphereGeometry(4200, 48, 24);
  const material = new THREE.ShaderMaterial({
    vertexShader: SPACE_SKY_VERT,
    fragmentShader: SPACE_SKY_FRAG,
    uniforms: {
      uSpinAngle: { value: 0 },
      uSunDir: { value: sunDir.clone().normalize() },
    },
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const mesh = new THREE.Mesh(geom, material);
  mesh.name = 'SpaceSky';
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;

  return {
    mesh,
    material,
    setSpinAngle(angle: number) {
      material.uniforms.uSpinAngle.value = angle;
    },
    setSunDir(dir: THREE.Vector3) {
      material.uniforms.uSunDir.value.copy(dir).normalize();
    },
    dispose() {
      geom.dispose();
      material.dispose();
    },
  };
}

const MARS_SKY_FRAG = /* glsl */ `
uniform vec3 uSunDir;
uniform float uSpinAngle;
varying vec3 vLocalDir;

float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

void main() {
  // Rotate ray around +Y so Martian Sun, blue Mie halo, and Phobos sweep past the speeding train!
  float c = cos(uSpinAngle);
  float s = sin(uSpinAngle);
  vec3 raw = normalize(vLocalDir);
  vec3 dir = vec3(raw.x * c + raw.z * s, raw.y, -raw.x * s + raw.z * c);
  vec3 sdir = normalize(uSunDir);

  float h = clamp(dir.y, 0.0, 1.0);
  vec3 horizonCol = vec3(0.84, 0.56, 0.39);
  vec3 midCol = vec3(0.62, 0.41, 0.33);
  vec3 zenithCol = vec3(0.22, 0.21, 0.28);

  vec3 col = mix(horizonCol, midCol, smoothstep(0.0, 0.28, h));
  col = mix(col, zenithCol, smoothstep(0.18, 0.88, h));

  if (dir.y < 0.0) {
    vec3 groundCol = vec3(0.32, 0.18, 0.12);
    col = mix(horizonCol * 0.82, groundCol, smoothstep(0.0, -0.25, dir.y));
  }

  // Characteristic Martian cool-blue Mie forward-scattering halo around the Sun
  float sunDot = max(dot(dir, sdir), 0.0);
  float blueHalo = pow(sunDot, 14.0) * 0.32 + pow(sunDot, 64.0) * 0.38;
  col += vec3(0.55, 0.72, 0.94) * blueHalo * smoothstep(-0.05, 0.08, dir.y);

  // Crisp Martian Sun disk (~0.35 deg apparent radius)
  float sunDisk = smoothstep(0.99972, 0.99988, dot(dir, sdir));
  col = mix(col, vec3(2.8, 2.55, 2.25), sunDisk);

  // Subtle Phobos moon high in the opposite sky
  vec3 pdir = normalize(vec3(0.45, 0.58, 0.68));
  float phobos = smoothstep(0.99935, 0.99958, dot(dir, pdir));
  col = mix(col, vec3(0.76, 0.72, 0.68), phobos * 0.92);

  // Faint zenith stars peeking through thin CO2 atmosphere
  if (dir.y > 0.25) {
    float n = hash31(floor(dir * 380.0));
    float star = smoothstep(0.9975, 0.9999, n);
    float starFade = smoothstep(0.25, 0.75, dir.y);
    col += vec3(0.9, 0.94, 1.0) * star * starFade * 0.65;
  }

  gl_FragColor = vec4(col, 1.0);
}
`;

export function createMarsSky(sunDir: THREE.Vector3): SkyHandle {
  const geom = new THREE.SphereGeometry(4200, 48, 24);
  const material = new THREE.ShaderMaterial({
    vertexShader: SPACE_SKY_VERT,
    fragmentShader: MARS_SKY_FRAG,
    uniforms: {
      uSunDir: { value: sunDir.clone().normalize() },
      uSpinAngle: { value: 0 },
    },
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const mesh = new THREE.Mesh(geom, material);
  mesh.name = 'MarsSky';
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;

  return {
    mesh,
    material,
    setSpinAngle(angle: number) {
      material.uniforms.uSpinAngle.value = angle;
    },
    setSunDir(dir: THREE.Vector3) {
      material.uniforms.uSunDir.value.copy(dir).normalize();
    },
    dispose() {
      geom.dispose();
      material.dispose();
    },
  };
}

export function createEarthAtmosphereMaterial(
  sunDir: THREE.Vector3,
  intensity = 1.35,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: EARTH_ATMO_VERT,
    fragmentShader: EARTH_ATMO_FRAG,
    uniforms: {
      uSunDir: { value: sunDir.clone().normalize() },
      uColor: { value: new THREE.Color('#4794ff') },
      uIntensity: { value: intensity },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.BackSide,
  });
}
