import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshKit } from '../../core/meshKit';
import { NoiseField, SeededRng } from '../../core/noise';
import type { PhysicsWorld } from '../../core/physics';
import type { BenchSpot, ButtonTarget } from '../../core/types';
import type { MaterialLibrary } from '../../world/materials';
import { createEarthAtmosphereMaterial } from '../../world/skies';

export const PIT_RADIUS = 22.0;
export const DOME_RADIUS = 25.0;
export const DOME_HEIGHT = 14.0;
export const FLOOR_Y = -40.0;
export const CAVERN_HALF_LEN = 90.0;
export const CAVERN_HALF_W = 26.0;
export const CAVERN_VAULT_H = 25.0;

const CRATERS: [number, number, number][] = [
  [62, 48, 17],
  [-58, 66, 24],
  [120, 20, 30],
  [-160, 70, 40],
  [20, 110, 13],
  [-30, -170, 34],
  [190, -30, 26],
  [40, 58, 7],
  [-95, 25, 9],
  [95, 90, 11],
  [-200, -160, 55],
  [230, 160, 70],
];

export type CircadianMode = 0 | 1 | 2; // 0: Solar Noon, 1: Golden Evening, 2: Starlight Night

export interface LunarAnimatedRig {
  waterUniforms: { uTime: { value: number } };
  sunbeamUniforms: { uTime: { value: number }; uIntensity: { value: number } };
  dustPoints: THREE.Points;
  dustBasePos: Float32Array;
  bubblesMesh: THREE.InstancedMesh;
  bubbleData: Array<{ x: number; z: number; baseY: number; speed: number; scale: number; phase: number }>;
  lidarTurret: THREE.Object3D;
  lidarRing: THREE.Mesh;
  commsDishes: THREE.Object3D[];
  beaconMat: THREE.MeshStandardMaterial;
  balloonsGroup: THREE.Group[];
  craneTrolley: THREE.Group;
  craneActive: boolean;
  craneTime: number;
  jumpBars: THREE.Mesh[];
  updateJumpBoard(lastJumpM: number, bestJumpM: number): void;
  circadianMode: CircadianMode;
  circadianLabel(): string;
  cycleCircadian(): CircadianMode;
  toggleCrane(): boolean;
  dispose(): void;
}

export interface LunarBuildResult {
  benches: BenchSpot[];
  rig: LunarAnimatedRig;
  trimeshRoot: THREE.Group;
}

interface DetailMats {
  [key: string]: THREE.Material;
  bark: THREE.MeshStandardMaterial;
  leafDeep: THREE.MeshStandardMaterial;
  leafMid: THREE.MeshStandardMaterial;
  leafSun: THREE.MeshStandardMaterial;
  wheat: THREE.MeshStandardMaterial;
  flower: THREE.MeshStandardMaterial;
  soil: THREE.MeshStandardMaterial;
  tubeGlass: THREE.MeshStandardMaterial;
  window: THREE.MeshStandardMaterial;
  windowLit: THREE.MeshStandardMaterial;
  stucco: THREE.MeshStandardMaterial;
  stuccoRose: THREE.MeshStandardMaterial;
  growLed: THREE.MeshStandardMaterial;
  slate: THREE.MeshStandardMaterial;
  copper: THREE.MeshStandardMaterial;
  liquid: THREE.MeshStandardMaterial;
  yellow: THREE.MeshStandardMaterial;
  orange: THREE.MeshStandardMaterial;
  red: THREE.MeshStandardMaterial;
  blue: THREE.MeshStandardMaterial;
  suit: THREE.MeshStandardMaterial;
  visor: THREE.MeshStandardMaterial;
  inflatable: THREE.MeshStandardMaterial;
  road: THREE.MeshStandardMaterial;
  rubble: THREE.MeshStandardMaterial;
  brass: THREE.MeshStandardMaterial;
}

function quatEuler(yaw: number, pitch = 0, roll = 0): THREE.Quaternion {
  return new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ'));
}

function rimR(a: number): number {
  return PIT_RADIUS + Math.sin(a * 7.0) * 0.55 + Math.cos(a * 13.0 + 1.0) * 0.3;
}

function surfaceH(px: number, pz: number): number {
  const r = Math.hypot(px, pz);
  if (r <= 34) return 0;
  const fade = Math.min(1, Math.max(0, (r - 34) / 90));
  let h =
    (Math.sin(px * 0.031 + 1.3) * Math.cos(pz * 0.027) * 2.2 +
      Math.sin(px * 0.083 + pz * 0.061) * 0.7) *
    fade;
  for (const [cx, cz, cr] of CRATERS) {
    const d = Math.hypot(px - cx, pz - cz) / cr;
    if (d < 1.7) {
      const bowl = d < 1.0 ? (d * d - 1.0) * cr * 0.16 : 0;
      const lip = Math.exp(-Math.pow((d - 1.0) * 3.4, 2)) * cr * 0.07;
      h += (bowl + lip) * fade;
    }
  }
  const rim = Math.min(1, Math.max(0, (r - 380) / 520));
  const ang = Math.atan2(pz, px);
  return h + rim * rim * (30 + Math.sin(ang * 6) * 12 + Math.sin(ang * 17) * 5);
}

function onGround(px: number, pz: number, lift = 0): THREE.Vector3 {
  return new THREE.Vector3(px, surfaceH(px, pz) + lift, pz);
}

function stdMat(
  hex: string,
  roughness: number,
  metalness = 0,
  emitIntensity = 0,
  twoSided = false,
  opacity = 1,
): THREE.MeshStandardMaterial {
  const col = new THREE.Color(hex);
  const m = new THREE.MeshStandardMaterial({
    color: col,
    roughness,
    metalness,
    transparent: opacity < 0.999,
    opacity,
    side: twoSided || opacity < 0.999 ? THREE.DoubleSide : THREE.FrontSide,
    depthWrite: opacity >= 0.999,
  });
  if (emitIntensity > 0) {
    m.emissive.copy(col);
    m.emissiveIntensity = emitIntensity;
  }
  return m;
}

function createDetailMaterials(disposables: Array<{ dispose(): void }>): DetailMats {
  const x: DetailMats = {
    bark: stdMat('#5a4230', 0.95),
    leafDeep: stdMat('#2c6330', 0.85, 0, 0, true),
    leafMid: stdMat('#468c3a', 0.8, 0, 0, true),
    leafSun: stdMat('#78b446', 0.75, 0, 0, true),
    wheat: stdMat('#a8b84a', 0.85, 0, 0, true),
    flower: stdMat('#e9679a', 0.7, 0, 0, true),
    soil: stdMat('#33261b', 0.98),
    tubeGlass: stdMat('#bfe8ff', 0.04, 0.3, 0, true, 0.24),
    window: stdMat('#1d3348', 0.08, 0.7),
    windowLit: stdMat('#ffd79a', 0.3, 0, 0.7),
    stucco: stdMat('#eadfd2', 0.85),
    stuccoRose: stdMat('#e2cabd', 0.85),
    growLed: stdMat('#ff8ce0', 0.2, 0, 2.0),
    slate: stdMat('#313842', 0.45, 0.45),
    copper: stdMat('#b07a4f', 0.34, 0.72),
    liquid: stdMat('#3fbf52', 0.25, 0, 0.55),
    yellow: stdMat('#e8b21a', 0.45, 0.2),
    orange: stdMat('#d8641c', 0.5, 0.1),
    red: stdMat('#c0392b', 0.5),
    blue: stdMat('#2f6db5', 0.5),
    suit: stdMat('#eef1f4', 0.7),
    visor: stdMat('#d9a441', 0.15, 0.9),
    inflatable: stdMat('#d9d4c7', 0.9),
    road: stdMat('#55534f', 0.95),
    rubble: stdMat('#4a4743', 0.95),
    brass: stdMat('#c89c48', 0.28, 0.82),
  };
  for (const m of Object.values(x)) disposables.push(m);
  return x;
}

function makeInstanced(
  parent: THREE.Object3D,
  name: string,
  geom: THREE.BufferGeometry,
  matrices: THREE.Matrix4[],
  mat: THREE.Material,
  castShadow = true,
  disposables?: Array<{ dispose(): void }>,
): THREE.InstancedMesh | null {
  if (matrices.length === 0) return null;
  const im = new THREE.InstancedMesh(geom, mat, matrices.length);
  im.name = `${name}_NoCol`;
  im.castShadow = castShadow;
  im.receiveShadow = castShadow;
  for (let i = 0; i < matrices.length; i++) im.setMatrixAt(i, matrices[i]);
  im.instanceMatrix.needsUpdate = true;
  parent.add(im);
  disposables?.push(geom);
  return im;
}

function makeSign(
  parent: THREE.Object3D,
  lines: string[],
  pos: THREE.Vector3,
  rotY: number,
  widthM: number,
  heightM: number,
  colorHex: string,
  disposables: Array<{ dispose(): void }>,
): THREE.Mesh | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = lines.length > 1 ? 192 : 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = 'rgba(10, 16, 26, 0.84)';
    ctx.fillRect(4, 4, canvas.width - 8, canvas.height - 8);
    ctx.strokeStyle = colorHex;
    ctx.lineWidth = 4;
    ctx.strokeRect(6, 6, canvas.width - 12, canvas.height - 12);
    ctx.fillStyle = colorHex;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (lines.length > 1) {
      ctx.font = 'bold 38px system-ui, -apple-system, sans-serif';
      ctx.fillText(lines[0], canvas.width / 2, 68);
      ctx.font = '600 28px system-ui, -apple-system, sans-serif';
      ctx.fillText(lines[1], canvas.width / 2, 132);
    } else {
      ctx.font = 'bold 42px system-ui, -apple-system, sans-serif';
      ctx.fillText(lines[0], canvas.width / 2, canvas.height / 2);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide });
  const geom = new THREE.PlaneGeometry(widthM, heightM);
  const mesh = new THREE.Mesh(geom, mat);
  mesh.name = 'LunarSign_NoCol';
  mesh.position.copy(pos);
  mesh.rotation.y = rotY;
  parent.add(mesh);
  disposables.push(tex, mat, geom);
  return mesh;
}

function leafClumpGeom(leaves: number, radius: number, leaf: number, seedVal: number): THREE.BufferGeometry {
  const rng = new SeededRng(seedVal);
  const verts: number[] = [];
  const norms: number[] = [];
  for (let i = 0; i < leaves; i++) {
    const d = new THREE.Vector3(rng.gaussian(), rng.gaussian(), rng.gaussian()).normalize();
    const c = d.clone().multiplyScalar(radius * Math.pow(rng.next(), 0.35));
    const q = MeshKit.quatFromY(new THREE.Vector3(rng.gaussian(), rng.gaussian(), rng.gaussian()));
    const tx = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
    const ty = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
    const s = leaf * rng.range(0.7, 1.3);
    const n = d.clone().add(new THREE.Vector3(0, 0.7, 0)).normalize();
    const pts = [
      c.clone().addScaledVector(ty, s),
      c.clone().addScaledVector(tx, s * 0.5),
      c.clone().addScaledVector(ty, -s),
      c.clone().addScaledVector(tx, -s * 0.5),
    ];
    for (const idx of [0, 1, 2, 0, 2, 3]) {
      verts.push(pts[idx].x, pts[idx].y, pts[idx].z);
      norms.push(n.x, n.y, n.z);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(norms, 3));
  g.computeBoundingSphere();
  return g;
}

function tuftGeom(blades: number, spread: number, height: number, seedVal: number): THREE.BufferGeometry {
  const rng = new SeededRng(seedVal);
  const verts: number[] = [];
  const norms: number[] = [];
  for (let i = 0; i < blades; i++) {
    const bx = rng.range(-spread, spread);
    const bz = rng.range(-spread, spread);
    const ang = rng.next() * Math.PI * 2;
    const sx = Math.cos(ang) * height * 0.06;
    const sz = Math.sin(ang) * height * 0.06;
    const h = height * rng.range(0.7, 1.2);
    const tx = bx + rng.range(-0.3, 0.3) * h;
    const tz = bz + rng.range(-0.3, 0.3) * h;
    verts.push(bx - sx, 0, bz - sz, tx, h, tz, bx + sx, 0, bz + sz);
    norms.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(norms, 3));
  g.computeBoundingSphere();
  return g;
}

function sphPt(a: number, f: number): THREE.Vector3 {
  return new THREE.Vector3(Math.cos(f) * Math.cos(a), Math.sin(f), Math.cos(f) * Math.sin(a));
}

function rockGeom(seedVal: number, segs = 9, rings = 6): THREE.BufferGeometry {
  const noise = new NoiseField(seedVal, 1.1, 3);
  const verts: number[] = [];
  const uvs: number[] = [];
  const pt = (s: number, r: number): THREE.Vector3 => {
    const d = sphPt((Math.PI * 2 * (s % segs)) / segs, -Math.PI * 0.5 + (Math.PI * r) / rings);
    const v = d.clone().multiplyScalar(1 + noise.noise3D(d.x, d.y, d.z) * 0.75);
    v.y = Math.max(v.y * 0.75, -0.4);
    return v;
  };
  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < segs; s++) {
      const q = [pt(s, r), pt(s + 1, r), pt(s + 1, r + 1), pt(s, r + 1)];
      for (const k of [0, 1, 2, 0, 2, 3]) {
        const v = q[k];
        verts.push(v.x, v.y, v.z);
        uvs.push((v.x + v.z) * 0.5, v.y * 0.5);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

function addPerson(
  k: MeshKit,
  x: DetailMats,
  pos: THREE.Vector3,
  yaw: number,
  suited = false,
  shirtKey = 'suit',
): void {
  const q = quatEuler(yaw);
  const bodyMat = suited ? x.suit : (x[shirtKey] ?? x.suit);
  const w = suited ? 1.25 : 1.0;
  const tf = (v: THREE.Vector3) => v.clone().applyQuaternion(q).add(pos);

  for (const s of [-1, 1]) {
    k.bar(suited ? x.suit : x.slate, tf(new THREE.Vector3(s * 0.13 * w, 0, 0)), tf(new THREE.Vector3(s * 0.1 * w, 0.82, 0)), 0.09 * w, 6);
    k.bar(bodyMat, tf(new THREE.Vector3(s * 0.22 * w, 1.38, 0)), tf(new THREE.Vector3(s * 0.34 * w, 0.9, 0.05)), 0.065 * w, 6);
  }
  k.ball(bodyMat, pos.clone().add(new THREE.Vector3(0, 1.13, 0)), new THREE.Vector3(0.23 * w, 0.37, 0.17 * w), 10, 6, q);
  const head = pos.clone().add(new THREE.Vector3(0, 1.66, 0));
  k.ball(suited ? x.suit : x.stuccoRose, head, new THREE.Vector3(1, 1, 1).multiplyScalar(suited ? 0.21 : 0.15), 10, 6);
  if (suited) {
    k.ball(x.visor, head.clone().add(new THREE.Vector3(0, 0, 0.09).applyQuaternion(q)), new THREE.Vector3(0.15, 0.12, 0.13), 10, 5, q);
    k.box(x.slate, tf(new THREE.Vector3(0, 1.2, -0.27)), new THREE.Vector3(0.42, 0.6, 0.22), q, 0.06);
  }
}

function addBench(
  k: MeshKit,
  bp: THREE.Vector3,
  rotY: number,
  seatLabel: string,
  mats: MaterialLibrary,
  x: DetailMats,
  benches: BenchSpot[],
): void {
  const q = quatEuler(rotY);
  const at = (v: THREE.Vector3) => v.clone().applyQuaternion(q).add(bp);
  for (const sx of [-0.95, 0.95]) {
    k.pipe(x.slate, [at(new THREE.Vector3(sx, 0, -0.26)), at(new THREE.Vector3(sx, 0.42, -0.24)), at(new THREE.Vector3(sx, 0.42, 0.24)), at(new THREE.Vector3(sx, 0.95, 0.34))], 0.04);
    k.bar(x.slate, at(new THREE.Vector3(sx, 0, 0.28)), at(new THREE.Vector3(sx, 0.42, 0.22)), 0.04);
    k.box(mats.silverTrim, at(new THREE.Vector3(sx, 0.63, 0)), new THREE.Vector3(0.1, 0.05, 0.52), q, 0.02);
  }
  for (let si = 0; si < 4; si++) {
    k.box(mats.warmWood, at(new THREE.Vector3(0, 0.46, -0.22 + si * 0.145)), new THREE.Vector3(2.26, 0.045, 0.115), q, 0.015);
  }
  const backTilt = q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.18));
  for (let bi = 0; bi < 3; bi++) {
    k.box(mats.warmWood, at(new THREE.Vector3(0, 0.59 + bi * 0.125, 0.25 + bi * 0.025)), new THREE.Vector3(2.26, 0.095, 0.04), backTilt, 0.012);
  }
  const sitOffset = new THREE.Vector3(0, 0.52, 0);
  benches.push({
    seatLabel,
    position: bp.clone(),
    quaternion: q,
    sitOffset,
    getSeatGlobalPos: () => sitOffset.clone().applyQuaternion(q).add(bp),
    getInteractionPrompt: () => `[E] Sit on ${seatLabel}`,
  });
}

function geodesicFaces(f: number): Array<[THREE.Vector3, THREE.Vector3, THREE.Vector3]> {
  const y = 1 / Math.sqrt(5);
  const rr = 2 / Math.sqrt(5);
  const top = new THREE.Vector3(0, 1, 0);
  const up: THREE.Vector3[] = [];
  const dn: THREE.Vector3[] = [];
  for (let i = 0; i < 5; i++) {
    const a1 = (Math.PI * 2 * i) / 5;
    const a2 = (Math.PI * 2 * (i + 0.5)) / 5;
    up.push(new THREE.Vector3(Math.cos(a1) * rr, y, Math.sin(a1) * rr));
    dn.push(new THREE.Vector3(Math.cos(a2) * rr, -y, Math.sin(a2) * rr));
  }
  const base: Array<[THREE.Vector3, THREE.Vector3, THREE.Vector3]> = [];
  for (let i = 0; i < 5; i++) {
    const j = (i + 1) % 5;
    base.push([top, up[i], up[j]]);
    base.push([up[i], dn[i], up[j]]);
    base.push([up[j], dn[i], dn[j]]);
  }
  const out: Array<[THREE.Vector3, THREE.Vector3, THREE.Vector3]> = [];
  for (const [t0, t1, t2] of base) {
    const v = (i: number, j: number) =>
      t0
        .clone()
        .multiplyScalar(f - i - j)
        .addScaledVector(t1, i)
        .addScaledVector(t2, j)
        .normalize();
    for (let i = 0; i < f; i++) {
      for (let j = 0; j < f - i; j++) {
        const faces: Array<[THREE.Vector3, THREE.Vector3, THREE.Vector3]> = [
          [v(i, j), v(i + 1, j), v(i, j + 1)],
        ];
        if (i + j < f - 1) {
          faces.push([v(i + 1, j), v(i + 1, j + 1), v(i, j + 1)]);
        }
        for (const face of faces) {
          if (face[0].y > -0.01 && face[1].y > -0.01 && face[2].y > -0.01) {
            out.push(face);
          }
        }
      }
    }
  }
  return out;
}

function rockNoise(): NoiseField {
  return new NoiseField(77, 0.085, 4);
}

function cavernPt(noise: NoiseField, px: number, theta: number): THREE.Vector3 {
  const lumps = noise.noise2D(px, theta * 24) * 2.6;
  const ledge = Math.pow(Math.abs(Math.sin(theta * 17 + Math.sin(px * 0.045) * 1.6)), 6) * 0.8 * Math.abs(Math.cos(theta));
  let near = 0;
  if (Math.sin(theta) > 0.3) {
    const dist = Math.hypot(px, Math.cos(theta) * CAVERN_HALF_W);
    const t = THREE.MathUtils.clamp((dist - 24) / (36 - 24), 0, 1);
    near = 1 - t * t * (3 - 2 * t);
  }
  const n = (lumps - ledge) * (1 - near * 0.9);
  return new THREE.Vector3(px, FLOOR_Y + Math.sin(theta) * (CAVERN_VAULT_H + n * 0.7), Math.cos(theta) * (CAVERN_HALF_W + n));
}

function ceilingAt(noise: NoiseField, px: number, pz: number): THREE.Vector3 {
  let lo = 0;
  let hi = Math.PI;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) * 0.5;
    if (cavernPt(noise, px, mid).z > pz) lo = mid;
    else hi = mid;
  }
  return new THREE.Vector3(px, cavernPt(noise, px, lo).y, pz);
}

function pushRockQuad(
  verts: number[],
  uvs: number[],
  q: [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3],
  uv: [[number, number], [number, number], [number, number], [number, number]],
  toward: THREE.Vector3,
): void {
  const tris: [number, number, number][] = [
    [0, 1, 2],
    [0, 2, 3],
  ];
  for (const [a, b, c] of tris) {
    const pA = q[a];
    const pB = q[b];
    const pC = q[c];
    const ab = pB.clone().sub(pA);
    const ac = pC.clone().sub(pA);
    const toTarget = toward.clone().sub(pA);
    const order = ab.cross(ac).dot(toTarget) > 0 ? [a, b, c] : [a, c, b];
    for (const idx of order) {
      verts.push(q[idx].x, q[idx].y, q[idx].z);
      uvs.push(uv[idx][0], uv[idx][1]);
    }
  }
}

function makeButtonBox(
  parent: THREE.Object3D,
  name: string,
  size: THREE.Vector3,
  pos: THREE.Vector3,
  mat: THREE.Material,
  disposables: Array<{ dispose(): void }>,
): THREE.Mesh {
  const geom = new THREE.BoxGeometry(size.x, size.y, size.z);
  const mesh = new THREE.Mesh(geom, mat);
  mesh.name = name;
  mesh.position.copy(pos);
  parent.add(mesh);
  disposables.push(geom);
  return mesh;
}

export function buildLunarHabitatWorld(
  root: THREE.Group,
  mats: MaterialLibrary,
  physics: PhysicsWorld,
  buttonTargets: ButtonTarget[],
  sunDir: THREE.Vector3,
  onCycleGravity: () => string,
  onCircadianChanged: (mode: CircadianMode) => void,
): LunarBuildResult {
  const disposables: Array<{ dispose(): void }> = [];
  const benches: BenchSpot[] = [];

  const visual = new THREE.Group();
  visual.name = 'LavaTubeGeometry';
  root.add(visual);

  // Only the 3 watertight containment shells go into this trimesh root:
  // DomeGlassShell, BasaltPitShaft, LavaTubeVault.
  const trimeshRoot = new THREE.Group();
  trimeshRoot.name = 'LunarWatertightTrimeshes';
  root.add(trimeshRoot);

  const x = createDetailMaterials(disposables);
  const rng = new SeededRng(2024);

  const zones = ['Surface', 'Dome', 'Plaza', 'West', 'East'] as const;
  const kits: Record<(typeof zones)[number], MeshKit> = {
    Surface: new MeshKit(physics),
    Dome: new MeshKit(physics),
    Plaza: new MeshKit(physics),
    West: new MeshKit(physics),
    East: new MeshKit(physics),
  };

  // --- 1. Lunar Surface Terrain (starts strictly outside dome foundation at r = 25.6 m) ---
  const radii: number[] = [25.6, 28, 34];
  let rad = 34;
  while (rad < 920) {
    rad = Math.min(rad + Math.max(3, rad * 0.045), 920);
    radii.push(rad);
  }
  const tSegs = 144;
  const tVerts: number[] = [];
  const tUvs: number[] = [];
  for (let ri = 0; ri < radii.length - 1; ri++) {
    for (let si = 0; si < tSegs; si++) {
      const corners: [number, number][] = [
        [si, ri],
        [si, ri + 1],
        [si + 1, ri + 1],
        [si + 1, ri],
      ];
      const q = corners.map(([cx, cy]) => {
        const a = (Math.PI * 2 * (cx % tSegs)) / tSegs;
        const rr = radii[cy];
        return onGround(Math.cos(a) * rr, Math.sin(a) * rr);
      });
      for (const k of [0, 1, 2, 0, 2, 3]) {
        tVerts.push(q[k].x, q[k].y, q[k].z);
        tUvs.push(q[k].x * 0.06, q[k].z * 0.06);
      }
    }
  }
  const tGeom = new THREE.BufferGeometry();
  tGeom.setAttribute('position', new THREE.Float32BufferAttribute(tVerts, 3));
  tGeom.setAttribute('uv', new THREE.Float32BufferAttribute(tUvs, 2));
  tGeom.computeVertexNormals();
  const terrainMesh = new THREE.Mesh(tGeom, mats.lunarRegolith);
  terrainMesh.name = 'LunarSurfaceTerrain_NoCol';
  terrainMesh.receiveShadow = true;
  visual.add(terrainMesh);
  disposables.push(tGeom);

  for (let variant = 0; variant < 3; variant++) {
    const matsList: THREE.Matrix4[] = [];
    while (matsList.length < 360) {
      const a = rng.next() * Math.PI * 2;
      const rr = 36 + Math.pow(rng.next(), 1.6) * 420;
      const px = Math.cos(a) * rr;
      const pz = Math.sin(a) * rr;
      if (pz < 30 && Math.abs(px) < 130 && pz > -135 && rng.next() < 0.93) continue;
      const s = 0.15 + Math.pow(rng.next(), 4.0) * 2.4;
      const m = new THREE.Matrix4().compose(
        new THREE.Vector3(px, surfaceH(px, pz) + s * 0.15, pz),
        quatEuler(rng.next() * Math.PI * 2),
        new THREE.Vector3(s, s, s),
      );
      matsList.push(m);
    }
    makeInstanced(visual, `SurfaceRocks${variant}`, rockGeom(40 + variant), matsList, mats.lunarRegolith, false, disposables);
  }

  // --- 2. Surface Geodesic Glass Dome (watertight trimesh!) ---
  const domeScale = new THREE.Vector3(DOME_RADIUS, DOME_HEIGHT, DOME_RADIUS);
  const dVerts: number[] = [];
  const dNorms: number[] = [];
  const dUvs: number[] = [];
  const edgeMap = new Map<string, [THREE.Vector3, THREE.Vector3]>();
  const nodeMap = new Map<string, THREE.Vector3>();
  const keyPt = (p: THREE.Vector3) => `${Math.round(p.x * 20)},${Math.round(p.y * 20)},${Math.round(p.z * 20)}`;

  for (const face of geodesicFaces(6)) {
    const p = face.map((u) =>
      new THREE.Vector3(u.x * domeScale.x, Math.max(u.y, 0) * domeScale.y + 0.4, u.z * domeScale.z),
    ) as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
    const ab = p[1].clone().sub(p[0]);
    const ac = p[2].clone().sub(p[0]);
    const centroid = p[0].clone().add(p[1]).add(p[2]).multiplyScalar(1 / 3);
    if (ab.cross(ac).dot(centroid) < 0) {
      const tmp = p[1];
      p[1] = p[2];
      p[2] = tmp;
    }
    for (let i = 0; i < 3; i++) {
      const pt = p[i];
      const n = new THREE.Vector3(
        pt.x / (domeScale.x * domeScale.x),
        pt.y / (domeScale.y * domeScale.y),
        pt.z / (domeScale.z * domeScale.z),
      ).normalize();
      dVerts.push(pt.x, pt.y, pt.z);
      dNorms.push(n.x, n.y, n.z);
      dUvs.push(pt.x * 0.1, pt.z * 0.1);
      const ka = keyPt(pt);
      const ptNext = p[(i + 1) % 3];
      const kb = keyPt(ptNext);
      nodeMap.set(ka, pt);
      edgeMap.set(ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`, [pt, ptNext]);
    }
  }
  const dGeom = new THREE.BufferGeometry();
  dGeom.setAttribute('position', new THREE.Float32BufferAttribute(dVerts, 3));
  dGeom.setAttribute('normal', new THREE.Float32BufferAttribute(dNorms, 3));
  dGeom.setAttribute('uv', new THREE.Float32BufferAttribute(dUvs, 2));
  const domeGlassMesh = new THREE.Mesh(dGeom, mats.lunarDomeGlass);
  domeGlassMesh.name = 'DomeGlassShell'; // NO _NoCol so Rapier creates watertight collider!
  trimeshRoot.add(domeGlassMesh);
  disposables.push(dGeom);

  for (const [e0, e1] of edgeMap.values()) {
    kits.Dome.bar(mats.domeSteelLight, e0, e1, 0.11, 5);
  }
  for (const n of nodeMap.values()) {
    kits.Dome.ball(mats.silverTrim, n, new THREE.Vector3(0.24, 0.24, 0.24), 8, 4);
  }

  // Hollow foundation ring wall
  kits.Dome.lathe(
    mats.domeSteel,
    new THREE.Vector3(0, 0, 0),
    [
      new THREE.Vector2(26.8, -1.4),
      new THREE.Vector2(26.8, 0.35),
      new THREE.Vector2(26.3, 0.7),
      new THREE.Vector2(24.6, 0.7),
      new THREE.Vector2(24.6, -1.4),
      new THREE.Vector2(26.8, -1.4),
    ],
    96,
  );
  kits.Dome.torus(mats.accentCyan, new THREE.Vector3(0, 0.72, 0), 25.9, 0.07, 96, 5);
  for (let i = 0; i < 30; i++) {
    const a = (Math.PI * 2 * i) / 30;
    kits.Dome.box(mats.domeSteelLight, new THREE.Vector3(Math.cos(a) * 26.9, 0.25, Math.sin(a) * 26.9), new THREE.Vector3(1.0, 0.9, 0.7), quatEuler(-a), 0.15);
  }
  for (let si = 0; si < 72; si++) {
    const a = (Math.PI * 2 * (si + 0.5)) / 72;
    kits.Dome.collideBox(new THREE.Vector3(Math.cos(a) * 25.0, -0.35, Math.sin(a) * 25.0), new THREE.Vector3(0.8, 2.1, 2.3), quatEuler(-a));
  }

  // Ring concourse (walkable)
  const rIn = 12.2;
  const cSegs = 64;
  kits.Dome.ring(mats.sinteredPlaza, new THREE.Vector3(0, 0, 0), rIn, 24.8, cSegs);
  kits.Dome.ring(mats.floorPorcelain, new THREE.Vector3(0, 0.006, 0), 17.6, 19.4, cSegs);
  kits.Dome.ring(mats.accentCyan, new THREE.Vector3(0, 0.008, 0), rIn + 0.45, rIn + 0.6, cSegs);
  for (let si = 0; si < cSegs; si++) {
    const a = (Math.PI * 2 * (si + 0.5)) / cSegs;
    kits.Dome.collideBox(new THREE.Vector3(Math.cos(a) * 18.5, -0.15, Math.sin(a) * 18.5), new THREE.Vector3(12.6, 0.3, (24.8 * Math.PI * 2) / cSegs + 0.05), quatEuler(-a));
  }
  kits.Dome.torus(mats.domeSteel, new THREE.Vector3(0, -0.2, 0), rIn, 0.25, cSegs, 6);
  for (let i = 0; i < 24; i++) {
    const a = (Math.PI * 2 * i) / 24;
    const d = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    kits.Dome.bar(mats.domeSteel, d.clone().multiplyScalar(rIn).add(new THREE.Vector3(0, -0.3, 0)), d.clone().multiplyScalar(23.0).add(new THREE.Vector3(0, -0.3, 0)), 0.16);
    kits.Dome.bar(mats.domeSteel, d.clone().multiplyScalar(15.0).add(new THREE.Vector3(0, -0.3, 0)), d.clone().multiplyScalar(21.8).add(new THREE.Vector3(0, -4.0, 0)), 0.14);
  }

  // Glass safety balustrade around shaft opening
  const chord = (Math.PI * 2 * (rIn + 0.1)) / 64;
  for (let si = 0; si < 64; si++) {
    const a = (Math.PI * 2 * (si + 0.5)) / 64;
    const p = new THREE.Vector3(Math.cos(a) * (rIn + 0.1), 0, Math.sin(a) * (rIn + 0.1));
    if (p.z < -4 && Math.abs(p.x) < 3.2) continue;
    const q = quatEuler(-a);
    kits.Dome.box(mats.lunarDomeGlass, p.clone().add(new THREE.Vector3(0, 0.6, 0)), new THREE.Vector3(0.05, 0.9, chord - 0.12), q);
    kits.Dome.box(mats.silverTrim, p.clone().add(new THREE.Vector3(0, 1.14, 0)), new THREE.Vector3(0.12, 0.08, chord + 0.04), q, 0.03);
    kits.Dome.cyl(x.slate, p.clone().add(new THREE.Vector3(0, 0.57, chord * 0.5).applyQuaternion(q)), 0.045, 0.045, 1.14, 6);
    kits.Dome.collideBox(p.clone().add(new THREE.Vector3(0, 0.58, 0)), new THREE.Vector3(0.1, 1.15, chord + 0.08), q);
  }

  // North elevator access bridge (extended to z = -2.68 to eliminate boarding crack at z = -2.80)
  kits.Dome.box(mats.sinteredPlaza, new THREE.Vector3(0, -0.18, -7.68), new THREE.Vector3(6.2, 0.36, 10.0), undefined, 0, true);
  for (const side of [-1, 1]) {
    kits.Dome.box(mats.lunarDomeGlass, new THREE.Vector3(side * 3.05, 0.6, -7.68), new THREE.Vector3(0.05, 0.9, 10.0));
    kits.Dome.box(mats.silverTrim, new THREE.Vector3(side * 3.05, 1.14, -7.68), new THREE.Vector3(0.12, 0.08, 10.0), undefined, 0.03);
    kits.Dome.collideBox(new THREE.Vector3(side * 3.05, 0.58, -7.68), new THREE.Vector3(0.1, 1.15, 10.0));
    kits.Dome.truss(mats.domeSteel, new THREE.Vector3(side * 2.4, -0.9, -12.4), new THREE.Vector3(side * 2.4, -0.9, -3.0), 0.7, 8);
  }

  // Twin architectural Lunar Surface Airlock Modules (no zebra barrels!)
  for (const side of [-1, 1]) {
    const label = side > 0 ? 'AIRLOCK 01 · EVA' : 'AIRLOCK 02 · ROVER';
    const ax0 = side * 25.0;
    const ax1 = side * 33.6;
    const amid = (ax0 + ax1) * 0.5;
    const aLen = Math.abs(ax1 - ax0);
    const lie = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -side * Math.PI * 0.5);

    // Flat pressurized floor base + foundation sill
    kits.Dome.box(mats.domeSteel, new THREE.Vector3(amid, 0.08, 0), new THREE.Vector3(aLen + 0.4, 0.36, 4.8), undefined, 0.06, true);
    // Main white composite chamfered vestibule cabin
    kits.Dome.box(mats.exteriorWhite, new THREE.Vector3(amid, 2.05, 0), new THREE.Vector3(aLen, 3.6, 4.4), undefined, 0.32, true);
    // Clean brushed-steel structural portal frames (spaced cleanly, not stripes)
    for (const fx of [ax0 + side * 0.35, amid, ax1 - side * 0.35]) {
      kits.Dome.box(mats.brushedSteel, new THREE.Vector3(fx, 2.05, 0), new THREE.Vector3(0.28, 3.74, 4.58), undefined, 0.06);
    }
    // Side panoramic observation viewports
    for (const sz of [-2.22, 2.22]) {
      kits.Dome.box(x.slate, new THREE.Vector3(amid, 2.15, sz), new THREE.Vector3(2.4, 1.35, 0.14), undefined, 0.04);
      kits.Dome.box(mats.lunarDomeGlass, new THREE.Vector3(amid, 2.15, sz + Math.sign(sz) * 0.04), new THREE.Vector3(2.05, 1.0, 0.06));
    }

    // Inner dome-facing & outer EVA blast hatches with recessed jambs, porthole, wheel & LEDs
    for (const isOuter of [false, true]) {
      const hx = isOuter ? ax1 + side * 0.12 : ax0 - side * 0.06;
      const outDir = isOuter ? side : -side;
      kits.Dome.box(x.slate, new THREE.Vector3(hx, 1.78, 0), new THREE.Vector3(0.26, 2.75, 2.25), undefined, 0.05);
      kits.Dome.box(mats.exteriorWhite, new THREE.Vector3(hx + outDir * 0.06, 1.75, 0), new THREE.Vector3(0.18, 2.42, 1.88), undefined, 0.04);
      kits.Dome.box(x.yellow, new THREE.Vector3(hx + outDir * 0.10, 0.52, 0), new THREE.Vector3(0.16, 0.18, 2.05));
      kits.Dome.box(x.yellow, new THREE.Vector3(hx + outDir * 0.10, 2.98, 0), new THREE.Vector3(0.16, 0.18, 2.05));
      // Illuminated porthole window
      kits.Dome.cyl(x.slate, new THREE.Vector3(hx + outDir * 0.16, 2.10, 0), 0.42, 0.42, 0.08, 16, lie);
      kits.Dome.cyl(mats.lunarDomeGlass, new THREE.Vector3(hx + outDir * 0.18, 2.10, 0), 0.32, 0.32, 0.08, 16, lie);
      // Latch wheel + keypad + twin pressure-status LEDs
      kits.Dome.torus(x.orange, new THREE.Vector3(hx + outDir * 0.24, 1.32, 0.42), 0.24, 0.04, 14, 5, lie);
      kits.Dome.box(x.slate, new THREE.Vector3(hx + outDir * 0.20, 1.45, -1.32), new THREE.Vector3(0.12, 0.42, 0.28), undefined, 0.02);
      kits.Dome.box(mats.btnUpGlow, new THREE.Vector3(hx + outDir * 0.22, 2.45, -1.32), new THREE.Vector3(0.08, 0.14, 0.14));
      kits.Dome.box(mats.accentAmber, new THREE.Vector3(hx + outDir * 0.22, 2.25, -1.32), new THREE.Vector3(0.08, 0.14, 0.14));
    }

    // Side-mounted O2 / N2 pressurization tanks + manifold pipes + yellow handrails
    for (const tz of [-2.75, 2.75]) {
      kits.Dome.cyl(mats.brushedSteel, new THREE.Vector3(amid - side * 1.4, 1.05, tz), 0.42, 0.42, 1.5, 14);
      kits.Dome.ball(mats.brushedSteel, new THREE.Vector3(amid - side * 1.4, 1.80, tz), new THREE.Vector3(0.42, 0.32, 0.42), 12, 6);
      kits.Dome.cyl(x.blue, new THREE.Vector3(amid + side * 0.4, 1.05, tz), 0.42, 0.42, 1.5, 14);
      kits.Dome.ball(x.blue, new THREE.Vector3(amid + side * 0.4, 1.80, tz), new THREE.Vector3(0.42, 0.32, 0.42), 12, 6);
      kits.Dome.bar(x.copper, new THREE.Vector3(amid - side * 1.4, 1.85, tz), new THREE.Vector3(amid + side * 0.4, 1.85, tz), 0.06, 6);
    }

    // Exterior boarding apron / ramp descending smoothly to regolith
    kits.Dome.box(mats.sinteredPlaza, new THREE.Vector3(ax1 + side * 1.85, 0.08, 0), new THREE.Vector3(3.4, 0.22, 3.6), undefined, 0.04, true);
    for (const rz of [-1.68, 1.68]) {
      kits.Dome.bar(x.yellow, new THREE.Vector3(ax1 + side * 0.3, 1.05, rz), new THREE.Vector3(ax1 + side * 3.4, 0.95, rz), 0.045, 6);
      kits.Dome.bar(x.yellow, new THREE.Vector3(ax1 + side * 3.4, 0.08, rz), new THREE.Vector3(ax1 + side * 3.4, 0.95, rz), 0.045, 6);
    }

    makeSign(visual, [label, 'PRESSURIZED · 101 kPa'], new THREE.Vector3(ax0 - side * 0.16, 3.45, 0), side > 0 ? -Math.PI * 0.5 : Math.PI * 0.5, 2.8, 0.56, '#48ffbe', disposables);
    makeSign(visual, [label, 'CYCLE BEFORE EVA'], new THREE.Vector3(ax1 + side * 0.26, 3.45, 0), side > 0 ? Math.PI * 0.5 : -Math.PI * 0.5, 2.8, 0.56, '#ffbe68', disposables);
  }

  addBench(kits.Dome, new THREE.Vector3(-16, 0, -8.5), 0.6, 'Surface Dome Earth-View Bench', mats, x, benches);
  addBench(kits.Dome, new THREE.Vector3(16, 0, 8.5), -2.4, 'Skylight Pit Overlook Bench', mats, x, benches);

  // UPGRADE: Interactive Surface Dome Earth-Observatory Telescope
  const telePos = new THREE.Vector3(-14.2, 0, -14.5);
  const teleGroup = new THREE.Group();
  teleGroup.name = 'EarthObservatoryTelescope';
  teleGroup.position.copy(telePos);
  visual.add(teleGroup);
  for (let i = 0; i < 3; i++) {
    const a = (Math.PI * 2 * i) / 3;
    kits.Dome.bar(x.brass, telePos.clone().add(new THREE.Vector3(Math.cos(a) * 0.72, 0, Math.sin(a) * 0.72)), telePos.clone().add(new THREE.Vector3(0, 1.45, 0)), 0.04, 6);
  }
  const earthAimQ = MeshKit.quatFromY(new THREE.Vector3(-240, 230, -520));
  kits.Dome.lathe(x.brass, telePos.clone().add(new THREE.Vector3(0, 1.52, 0)), [
    new THREE.Vector2(0.06, -0.55),
    new THREE.Vector2(0.11, -0.15),
    new THREE.Vector2(0.14, 0.72),
    new THREE.Vector2(0.16, 0.92),
  ], 16, earthAimQ);
  const teleTarget = new THREE.Object3D();
  teleTarget.position.set(0, 1.5, 0);
  teleGroup.add(teleTarget);
  buttonTargets.push({
    node: teleTarget,
    label: '[E] Inspect Earth-Observatory Telescope (Marius Hills)',
    toast: 'Marius Hills 14.1°N 56.8°W · Earth: 384,400 km · Surface -173°/+127°C vs Tube +17°C',
    callback: () => {
      // Informational readout toast
    },
    maxDist: 4.5,
    minAlign: 0.25,
  });

  const domePlanters: THREE.Matrix4[] = [];
  for (const a of [0.45, 1.25, 1.9, 2.7, 3.6, 5.7]) {
    const p = new THREE.Vector3(Math.cos(a) * 22.3, 0, Math.sin(a) * 22.3);
    kits.Dome.lathe(mats.exteriorWhite, p, [new THREE.Vector2(0, 0), new THREE.Vector2(0.7, 0), new THREE.Vector2(0.95, 0.65), new THREE.Vector2(0.8, 0.65)], 14);
    kits.Dome.cyl(x.soil, p.clone().add(new THREE.Vector3(0, 0.55, 0)), 0.8, 0.8, 0.1, 14);
    domePlanters.push(new THREE.Matrix4().compose(p.clone().add(new THREE.Vector3(0, 1.15, 0)), quatEuler(a), new THREE.Vector3(1, 1, 1)));
  }
  makeInstanced(visual, 'DomePlants', leafClumpGeom(140, 0.75, 0.2, 5), domePlanters, x.leafMid, true, disposables);
  makeSign(visual, ['SURFACE GLASS DOME · +0.0 m', 'ELEVATOR BRIDGE · 0.165g LUNAR GRAVITY'], new THREE.Vector3(0, 2.6, -11.2), 0, 5.6, 1.25, '#d8f0ff', disposables);

  // --- 3. Surface Lunar Base (roads, solar farm, rovers, live-tracking comms, hangars, lander, beacons) ---
  const beaconMat = stdMat('#ff2a1a', 0.2, 0, 2.4);
  disposables.push(beaconMat);

  const roads: [number, number][][] = [
    [[-28, -6], [-60, -28], [-72, -92]],
    [[0, -28], [2, -76], [40, -92], [64, -96]],
    [[2, -76], [-40, -112], [-72, -92]],
    [[28, -8], [52, -40], [2, -76]],
  ];
  for (const road of roads) {
    for (let i = 0; i < road.length - 1; i++) {
      const a = new THREE.Vector2(road[i][0], road[i][1]);
      const b = new THREE.Vector2(road[i + 1][0], road[i + 1][1]);
      const n = Math.floor(a.distanceTo(b) / 3) + 1;
      const dir = b.clone().sub(a).normalize();
      const side = new THREE.Vector2(-dir.y, dir.x).multiplyScalar(2.2);
      for (let s = 0; s < n; s++) {
        const p = a.clone().lerp(b, s / n);
        const q = a.clone().lerp(b, (s + 1) / n);
        const c = [
          onGround(p.x - side.x, p.y - side.y, 0.09),
          onGround(p.x + side.x, p.y + side.y, 0.09),
          onGround(q.x + side.x, q.y + side.y, 0.09),
          onGround(q.x - side.x, q.y - side.y, 0.09),
        ];
        kits.Surface.quad(x.road, c[0], c[1], c[2], c[3], c[0].clone().add(c[2]).multiplyScalar(0.5).add(new THREE.Vector3(0, -1, 0)));
        if (s % 3 === 0) {
          for (const e of [p.clone().addScaledVector(side, -1.1), p.clone().addScaledVector(side, 1.1)]) {
            kits.Surface.cyl(mats.accentAmber, onGround(e.x, e.y, 0.25), 0.12, 0.08, 0.5, 6);
          }
        }
      }
    }
  }

  // NW solar farm
  for (let rx = 0; rx < 6; rx++) {
    for (let rz = 0; rz < 8; rz++) {
      const p = onGround(-145 + rx * 11.5, -80 + rz * 9.5);
      const q = quatEuler(THREE.MathUtils.degToRad(-24), THREE.MathUtils.degToRad(32));
      const c = p.clone().add(new THREE.Vector3(0, 2.3, 0));
      kits.Surface.bar(mats.domeSteel, p, c, 0.16);
      kits.Surface.box(mats.silverTrim, c, new THREE.Vector3(6.0, 0.1, 3.4), q);
      for (let i = 0; i < 4; i++) {
        for (let j = 0; j < 2; j++) {
          kits.Surface.box(mats.solarPanel, c.clone().add(new THREE.Vector3(-2.2 + i * 1.47, 0.08, -0.8 + j * 1.6).applyQuaternion(q)), new THREE.Vector3(1.38, 0.05, 1.5), q);
        }
      }
    }
  }

  // Twin LRV rovers
  const buildRover = (pos: THREE.Vector3, yaw: number) => {
    const q = quatEuler(yaw);
    const at = (v: THREE.Vector3) => v.clone().applyQuaternion(q).add(pos);
    kits.Surface.box(x.slate, at(new THREE.Vector3(0, 1.05, -0.1)), new THREE.Vector3(2.3, 0.4, 5.4), q, 0.12);
    kits.Surface.box(mats.exteriorWhite, at(new THREE.Vector3(0, 2.15, 1.35)), new THREE.Vector3(2.8, 1.8, 2.3), q, 0.45);
    kits.Surface.box(x.window, at(new THREE.Vector3(0, 2.45, 2.45)), new THREE.Vector3(2.2, 0.8, 0.2), q.clone().multiply(quatEuler(0, -0.12)), 0.08);
    for (const s of [-1, 1]) {
      kits.Surface.box(x.window, at(new THREE.Vector3(s * 1.4, 2.45, 1.45)), new THREE.Vector3(0.08, 0.7, 1.3), q, 0.03);
      kits.Surface.ball(mats.lightWarm, at(new THREE.Vector3(s * 0.9, 1.6, 2.55)), new THREE.Vector3(0.18, 0.18, 0.1), 8, 4, q);
    }
    kits.Surface.box(mats.exteriorWhite, at(new THREE.Vector3(0, 2.0, -1.3)), new THREE.Vector3(2.6, 1.45, 2.6), q, 0.3);
    kits.Surface.box(x.orange, at(new THREE.Vector3(0, 1.75, -1.3)), new THREE.Vector3(2.66, 0.3, 2.66), q, 0.05);
    const lie = q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI * 0.5));
    for (const wz of [-2.05, -0.1, 1.85]) {
      for (const s of [-1, 1]) {
        const w = at(new THREE.Vector3(s * 1.7, 0.72, wz));
        kits.Surface.torus(mats.darkCharcoal, w, 0.52, 0.2, 16, 7, lie);
        kits.Surface.cyl(mats.silverTrim, w, 0.34, 0.34, 0.3, 12, lie);
        kits.Surface.bar(x.slate, at(new THREE.Vector3(s * 1.0, 1.05, wz)), w, 0.09);
      }
    }
    kits.Surface.collideBox(at(new THREE.Vector3(0, 1.7, 0)), new THREE.Vector3(3.6, 3.0, 5.6), q);
  };
  buildRover(new THREE.Vector3(-36, 0, 9), 0.45);
  buildRover(new THREE.Vector3(-41, 0, 17), 0.3);

  // Twin animated parabolic comms dishes
  const commsDishes: THREE.Object3D[] = [];
  for (let di = 0; di < 2; di++) {
    const dp = onGround(36 + di * 11, -8 - di * 6);
    kits.Surface.cyl(mats.sinteredPlaza, dp.clone().add(new THREE.Vector3(0, 0.3, 0)), 2.0, 1.6, 0.6, 14, undefined, true);
    kits.Surface.truss(mats.domeSteel, dp.clone().add(new THREE.Vector3(0, 0.5, 0)), dp.clone().add(new THREE.Vector3(0, 4.4, 0)), 1.1, 4, 0.08);
    const dishPivot = new THREE.Group();
    dishPivot.position.copy(dp).add(new THREE.Vector3(0, 4.8, 0));
    visual.add(dishPivot);
    const dk = new MeshKit(null);
    const tilt = quatEuler(0.5 - di * 0.3, 0.75);
    const prof: THREE.Vector2[] = [];
    for (let i = 0; i <= 6; i++) prof.push(new THREE.Vector2(0.65 * i, Math.pow(i / 6, 2) * 1.3));
    for (let i = 6; i >= 0; i--) prof.push(new THREE.Vector2(0.65 * i, Math.pow(i / 6, 2) * 1.3 + 0.08));
    dk.lathe(mats.exteriorWhite, new THREE.Vector3(0, 0, 0), prof, 24, tilt);
    for (let i = 0; i < 3; i++) {
      const a = (Math.PI * 2 * i) / 3;
      dk.bar(mats.silverTrim, new THREE.Vector3(Math.cos(a) * 3.3, 1.0, Math.sin(a) * 3.3).applyQuaternion(tilt), new THREE.Vector3(0, 3.1, 0).applyQuaternion(tilt), 0.05);
    }
    dk.ball(mats.accentAmber, new THREE.Vector3(0, 3.1, 0).applyQuaternion(tilt), new THREE.Vector3(0.28, 0.28, 0.28), 8, 6);
    dk.ball(x.slate, new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.6, 0.6, 0.6), 10, 6);
    const dMeshes = dk.commit(dishPivot, `CommsDish${di}`);
    for (const m of dMeshes) disposables.push(m.geometry);
    commsDishes.push(dishPivot);
  }

  // Hangars & spherical control dome
  const addHangar = (pos: THREE.Vector3, yaw: number, len: number, r: number) => {
    const q = quatEuler(yaw);
    const lie = q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -Math.PI * 0.5));
    kits.Surface.cyl(mats.exteriorWhite, pos, r, r, len, 24, lie);
    for (const s of [-1, 1]) {
      const end = pos.clone().add(new THREE.Vector3(s * len * 0.5, 0, 0).applyQuaternion(q));
      kits.Surface.ball(mats.exteriorWhite, end, new THREE.Vector3(r * 0.45, r, r), 20, 8, q);
      kits.Surface.torus(mats.domeSteel, pos.clone().add(new THREE.Vector3(s * len * 0.25, 0, 0).applyQuaternion(q)), r + 0.05, 0.2, 24, 5, lie);
    }
  };
  addHangar(onGround(-40, -116, 2.6), 0.15, 17, 5.0);
  addHangar(onGround(22, -108, 2.6), -0.1, 19, 5.2);
  for (let i = 0; i < 6; i++) {
    const p = onGround(-20 + (i % 3) * 11 + Math.floor(i / 3) * 4, -128 - Math.floor(i / 3) * 12);
    kits.Surface.lathe(mats.exteriorWhite, p, [new THREE.Vector2(4.2, -0.5), new THREE.Vector2(4.2, 0.8), new THREE.Vector2(3.7, 2.3), new THREE.Vector2(2.4, 3.4), new THREE.Vector2(0, 3.9)], 18);
    kits.Surface.torus(mats.domeSteel, p.clone().add(new THREE.Vector3(0, 0.8, 0)), 4.2, 0.2, 22, 6);
    kits.Surface.box(mats.lightCool, p.clone().add(new THREE.Vector3(0, 1.3, 4.0)), new THREE.Vector3(1.4, 0.6, 0.3), undefined, 0.12);
  }
  const sp = onGround(-72, -92);
  kits.Surface.cyl(mats.domeSteel, sp.clone().add(new THREE.Vector3(0, 1.5, 0)), 7.5, 7.0, 3.0, 24);
  kits.Surface.ball(mats.exteriorWhite, sp.clone().add(new THREE.Vector3(0, 8.0, 0)), new THREE.Vector3(7.6, 7.6, 7.6), 28, 14);
  kits.Surface.torus(x.red, sp.clone().add(new THREE.Vector3(0, 7.2, 0)), 7.56, 0.45, 42, 6);

  // Comms masts with pulsing red beacons
  for (const [mx, my, mz] of [
    [-105, 34, -105],
    [-116, 26, -96],
    [106, 48, -70],
  ]) {
    const p = onGround(mx, mz);
    const top = p.clone().add(new THREE.Vector3(0, my, 0));
    kits.Surface.truss(mats.silverTrim, p, top, 0.8, Math.floor(my / 2), 0.07);
    kits.Surface.ball(beaconMat, top, new THREE.Vector3(0.42, 0.42, 0.42), 8, 6);
  }

  // Launch pad & Lunar Lander
  const pad = onGround(70, -96, 0.5);
  kits.Surface.cyl(mats.sinteredPlaza, pad.clone().add(new THREE.Vector3(0, -0.6, 0)), 24, 23, 1.4, 36);
  kits.Surface.ring(x.orange, pad.clone().add(new THREE.Vector3(0, 0.12, 0)), 17.5, 18.6, 40);
  kits.Surface.ring(mats.floorPorcelain, pad.clone().add(new THREE.Vector3(0, 0.12, 0)), 9.0, 9.6, 36);
  kits.Surface.cyl(mats.landerGold, pad.clone().add(new THREE.Vector3(0, 5.0, 0)), 4.3, 4.3, 3.8, 8);
  kits.Surface.lathe(mats.exteriorWhite, pad.clone().add(new THREE.Vector3(0, 6.9, 0)), [new THREE.Vector2(3.6, 0), new THREE.Vector2(3.6, 8.5), new THREE.Vector2(2.9, 11.5), new THREE.Vector2(1.5, 13.6), new THREE.Vector2(0, 14.4)], 24);
  kits.Surface.torus(x.red, pad.clone().add(new THREE.Vector3(0, 13.0, 0)), 3.62, 0.2, 28, 6);
  for (let i = 0; i < 4; i++) {
    const a = Math.PI * 0.25 + Math.PI * 0.5 * i;
    const d = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    const foot = pad.clone().addScaledVector(d, 7.4).add(new THREE.Vector3(0, 0.35, 0));
    kits.Surface.bar(mats.silverTrim, pad.clone().addScaledVector(d, 4.0).add(new THREE.Vector3(0, 6.2, 0)), foot, 0.24);
    kits.Surface.cyl(mats.domeSteel, foot, 1.3, 1.0, 0.35, 12);
  }
  kits.Surface.lathe(x.slate, pad.clone().add(new THREE.Vector3(0, 0.9, 0)), [new THREE.Vector2(1.9, 0), new THREE.Vector2(0.9, 2.2)], 18);

  for (const [px, pz] of [[-32, 14], [-33.5, 15.5], [31, -6], [33, -2], [40, -3], [52, -82], [-24, -30]]) {
    addPerson(kits.Surface, x, onGround(px, pz), rng.next() * Math.PI * 2, true);
  }

  // Blue Marble Earth in Lunar Sky + atmospheric limb glow
  const earthGeom = new THREE.SphereGeometry(46, 48, 24);
  const earthTex = typeof document !== 'undefined' ? new THREE.TextureLoader().load('./assets/textures/earth/nasa_blue_marble_2048.jpg') : null;
  if (earthTex) earthTex.colorSpace = THREE.SRGBColorSpace;
  const earthMat = new THREE.MeshStandardMaterial({
    color: earthTex ? '#ffffff' : '#2a6ec4',
    emissive: '#ffffff',
    emissiveIntensity: 0.72,
    roughness: 0.85,
  });
  if (earthTex) {
    earthMat.map = earthTex;
    earthMat.emissiveMap = earthTex;
  }
  const earthMesh = new THREE.Mesh(earthGeom, earthMat);
  earthMesh.name = 'EarthInLunarSky_NoCol';
  earthMesh.position.set(-240, 230, -520);
  earthMesh.rotation.set(0.25, 2.2, -0.35);
  visual.add(earthMesh);
  const eAtmoGeom = new THREE.SphereGeometry(48.2, 32, 16);
  const eAtmoMat = createEarthAtmosphereMaterial(sunDir, 1.2);
  const eAtmo = new THREE.Mesh(eAtmoGeom, eAtmoMat);
  eAtmo.position.copy(earthMesh.position);
  visual.add(eAtmo);
  disposables.push(earthGeom, earthMat, eAtmoGeom, eAtmoMat);
  if (earthTex) disposables.push(earthTex);

  // --- 4. Stratified Basalt Pit Shaft & Lava Tube Cavern (watertight trimeshes!) ---
  const noise = rockNoise();
  const pSegs = 128;
  const pRings = 24;
  const pitBottom: THREE.Vector3[] = [];
  for (let s = 0; s < pSegs; s++) {
    const a = (Math.PI * 2 * s) / pSegs;
    const rr = rimR(a);
    pitBottom.push(ceilingAt(noise, Math.cos(a) * rr, Math.sin(a) * rr));
  }
  const pitPt = (s: number, i: number) => {
    const idx = s % pSegs;
    const a = (Math.PI * 2 * idx) / pSegs;
    const t = i / pRings;
    const low = pitBottom[idx];
    const y = low.y * t;
    const env = Math.sin(Math.PI * t);
    const layer = Math.pow(Math.abs(Math.sin(y * 1.15 + Math.sin(a * 3) * 0.6)), 8) * -0.8;
    const rr = rimR(a) + (layer + noise.noise3D(Math.cos(a) * 30, y * 2, Math.sin(a) * 30) * 2.2) * env;
    return new THREE.Vector3(Math.cos(a) * rr, y, Math.sin(a) * rr);
  };
  const pVerts: number[] = [];
  const pUvs: number[] = [];
  for (let i = 0; i < pRings; i++) {
    for (let s = 0; s < pSegs; s++) {
      const q: [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3] = [
        pitPt(s, i),
        pitPt(s + 1, i),
        pitPt(s + 1, i + 1),
        pitPt(s, i + 1),
      ];
      const u0 = (s / pSegs) * 24;
      const u1 = ((s + 1) / pSegs) * 24;
      const v0 = (i / pRings) * 4.5;
      const v1 = ((i + 1) / pRings) * 4.5;
      const midY = (q[0].y + q[2].y) * 0.5;
      pushRockQuad(pVerts, pUvs, q, [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], new THREE.Vector3(0, midY, 0));
    }
  }
  const pitGeom = new THREE.BufferGeometry();
  pitGeom.setAttribute('position', new THREE.Float32BufferAttribute(pVerts, 3));
  pitGeom.setAttribute('uv', new THREE.Float32BufferAttribute(pUvs, 2));
  pitGeom.computeVertexNormals();
  const pitMesh = new THREE.Mesh(pitGeom, mats.lunarBasalt);
  pitMesh.name = 'BasaltPitShaft_NoCol';
  pitMesh.receiveShadow = true;
  visual.add(pitMesh);
  disposables.push(pitGeom);

  // Low-poly watertight collision proxy for the pit shaft (~8x fewer Rapier tris!)
  const pColSegs = 48;
  const pColRings = 8;
  const pColVerts: number[] = [];
  const pColUvs: number[] = [];
  const pitColBottom: THREE.Vector3[] = [];
  for (let s = 0; s < pColSegs; s++) {
    const a = (Math.PI * 2 * s) / pColSegs;
    const rr = rimR(a);
    pitColBottom.push(ceilingAt(noise, Math.cos(a) * rr, Math.sin(a) * rr));
  }
  const pitColPt = (s: number, i: number) => {
    const idx = s % pColSegs;
    const a = (Math.PI * 2 * idx) / pColSegs;
    const t = i / pColRings;
    const low = pitColBottom[idx];
    const rr = rimR(a);
    return new THREE.Vector3(Math.cos(a) * rr, low.y * t, Math.sin(a) * rr);
  };
  for (let i = 0; i < pColRings; i++) {
    for (let s = 0; s < pColSegs; s++) {
      const q: [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3] = [
        pitColPt(s, i), pitColPt(s + 1, i), pitColPt(s + 1, i + 1), pitColPt(s, i + 1),
      ];
      pushRockQuad(pColVerts, pColUvs, q, [[0, 0], [1, 0], [1, 1], [0, 1]], new THREE.Vector3(0, (q[0].y + q[2].y) * 0.5, 0));
    }
  }
  const pitColGeom = new THREE.BufferGeometry();
  pitColGeom.setAttribute('position', new THREE.Float32BufferAttribute(pColVerts, 3));
  const pitColMesh = new THREE.Mesh(pitColGeom, mats.lunarBasalt);
  pitColMesh.name = 'BasaltPitShaftCol';
  pitColMesh.visible = false;
  trimeshRoot.add(pitColMesh);
  disposables.push(pitColGeom);

  // Steel reinforcement collar around roof opening
  for (let s = 0; s < pSegs; s++) {
    const p0 = pitBottom[s];
    const p1 = pitBottom[(s + 1) % pSegs];
    kits.Plaza.bar(mats.domeSteel, p0, p1, 0.55, 6);
    kits.Plaza.bar(
      mats.accentCyan,
      new THREE.Vector3(p0.x * 0.975, p0.y - 0.4, p0.z * 0.975),
      new THREE.Vector3(p1.x * 0.975, p1.y - 0.4, p1.z * 0.975),
      0.08,
      4,
    );
  }

  // Arched 180 m lava tube vault
  const xSegs = 144;
  const arcSegs = 56;
  const grid: THREE.Vector3[][] = [];
  const insideMask: boolean[][] = [];
  for (let i = 0; i <= xSegs; i++) {
    const px = -CAVERN_HALF_LEN + (CAVERN_HALF_LEN * 2 * i) / xSegs;
    const col: THREE.Vector3[] = [];
    const cin: boolean[] = [];
    for (let j = 0; j <= arcSegs; j++) {
      let p = cavernPt(noise, px, (Math.PI * j) / arcSegs);
      const a = Math.atan2(p.z, p.x);
      const rr = rimR(a);
      const isIn = p.y > -34 && Math.hypot(p.x, p.z) < rr;
      if (isIn) p = ceilingAt(noise, Math.cos(a) * rr, Math.sin(a) * rr);
      col.push(p);
      cin.push(isIn);
    }
    grid.push(col);
    insideMask.push(cin);
  }
  const cVerts: number[] = [];
  const cUvs: number[] = [];
  for (let i = 0; i < xSegs; i++) {
    for (let j = 0; j < arcSegs; j++) {
      if (insideMask[i][j] && insideMask[i + 1][j] && insideMask[i][j + 1] && insideMask[i + 1][j + 1]) continue;
      const q: [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3] = [
        grid[i][j],
        grid[i + 1][j],
        grid[i + 1][j + 1],
        grid[i][j + 1],
      ];
      const u0 = (i / xSegs) * 24;
      const u1 = ((i + 1) / xSegs) * 24;
      const v0 = (j / arcSegs) * 10;
      const v1 = ((j + 1) / arcSegs) * 10;
      const midX = (q[0].x + q[2].x) * 0.5;
      pushRockQuad(cVerts, cUvs, q, [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], new THREE.Vector3(midX, FLOOR_Y + 2, 0));
    }
  }
  const vaultGeom = new THREE.BufferGeometry();
  vaultGeom.setAttribute('position', new THREE.Float32BufferAttribute(cVerts, 3));
  vaultGeom.setAttribute('uv', new THREE.Float32BufferAttribute(cUvs, 2));
  vaultGeom.computeVertexNormals();
  const vaultMesh = new THREE.Mesh(vaultGeom, mats.lunarBasalt);
  vaultMesh.name = 'LavaTubeVault_NoCol';
  vaultMesh.receiveShadow = true;
  visual.add(vaultMesh);
  disposables.push(vaultGeom);

  // Low-poly watertight collision proxy for the 180 m cavern vault (~8x fewer Rapier tris!)
  const vxSegs = 48;
  const vaSegs = 18;
  const vGrid: THREE.Vector3[][] = [];
  const vMask: boolean[][] = [];
  for (let i = 0; i <= vxSegs; i++) {
    const px = -CAVERN_HALF_LEN + (CAVERN_HALF_LEN * 2 * i) / vxSegs;
    const col: THREE.Vector3[] = [];
    const cin: boolean[] = [];
    for (let j = 0; j <= vaSegs; j++) {
      let p = cavernPt(noise, px, (Math.PI * j) / vaSegs);
      const a = Math.atan2(p.z, p.x);
      const rr = rimR(a);
      const isIn = p.y > -34 && Math.hypot(p.x, p.z) < rr;
      if (isIn) p = ceilingAt(noise, Math.cos(a) * rr, Math.sin(a) * rr);
      col.push(p);
      cin.push(isIn);
    }
    vGrid.push(col);
    vMask.push(cin);
  }
  const vColVerts: number[] = [];
  const vColUvs: number[] = [];
  for (let i = 0; i < vxSegs; i++) {
    for (let j = 0; j < vaSegs; j++) {
      if (vMask[i][j] && vMask[i + 1][j] && vMask[i][j + 1] && vMask[i + 1][j + 1]) continue;
      const q: [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3] = [
        vGrid[i][j], vGrid[i + 1][j], vGrid[i + 1][j + 1], vGrid[i][j + 1],
      ];
      pushRockQuad(vColVerts, vColUvs, q, [[0, 0], [1, 0], [1, 1], [0, 1]], new THREE.Vector3((q[0].x + q[2].x) * 0.5, FLOOR_Y + 2, 0));
    }
  }
  const vaultColGeom = new THREE.BufferGeometry();
  vaultColGeom.setAttribute('position', new THREE.Float32BufferAttribute(vColVerts, 3));
  const vaultColMesh = new THREE.Mesh(vaultColGeom, mats.lunarBasalt);
  vaultColMesh.name = 'LavaTubeVaultCol';
  vaultColMesh.visible = false;
  trimeshRoot.add(vaultColMesh);
  disposables.push(vaultColGeom);

  // Main walkable floor slab
  kits.Plaza.box(mats.sinteredPlaza, new THREE.Vector3(0, FLOOR_Y - 0.5, 0), new THREE.Vector3(CAVERN_HALF_LEN * 2, 1.0, CAVERN_HALF_W * 2 + 4), undefined, 0, true);

  // Wall rubble & talus piles
  for (let variant = 0; variant < 3; variant++) {
    const rm: THREE.Matrix4[] = [];
    for (let i = 0; i < 200; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const talus = i % 3 === 0;
      const px = talus ? rng.gaussian(0, 9) : rng.range(-88, 88);
      const s = 0.25 + Math.pow(rng.next(), 3) * (talus ? 2.2 : 1.2);
      const pz = side * (CAVERN_HALF_W - rng.range(0.3, talus ? 3.8 : 2.2));
      rm.push(new THREE.Matrix4().compose(new THREE.Vector3(px, FLOOR_Y + s * 0.3, pz), quatEuler(rng.next() * Math.PI * 2), new THREE.Vector3(s, s, s)));
    }
    makeInstanced(visual, `WallRubble${variant}`, rockGeom(90 + variant), rm, x.rubble, false, disposables);
  }

  // Sealed pressure bulkheads
  for (const side of [-1, 1]) {
    const bx = side * 88;
    kits.Plaza.box(mats.bulkheadPlate, new THREE.Vector3(bx, FLOOR_Y + 13, 0), new THREE.Vector3(1.6, 26, 56), undefined, 0, true);
    for (let i = -3; i <= 3; i++) {
      kits.Plaza.box(mats.domeSteel, new THREE.Vector3(bx - side * 0.95, FLOOR_Y + 13, i * 7.5), new THREE.Vector3(0.5, 26, 0.6), undefined, 0.12);
    }
    const lie = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), side * Math.PI * 0.5);
    const hp = new THREE.Vector3(bx - side * 1.2, FLOOR_Y + 3.8, 0);
    kits.Plaza.cyl(mats.darkCharcoal, hp, 3.2, 3.2, 1.0, 28, lie);
    kits.Plaza.torus(x.yellow, hp.clone().add(new THREE.Vector3(-side * 0.55, 0, 0)), 2.9, 0.25, 28, 6, lie);
    kits.Plaza.cyl(mats.accentCyan, hp.clone().add(new THREE.Vector3(-side * 0.55, 0, 0)), 1.0, 1.0, 0.1, 20, lie);
  }

  // Overhead daylight trusses
  for (const lx of [-66, -44, -26, 26, 44, 66]) {
    const y = FLOOR_Y + 18.8;
    kits.Plaza.truss(mats.domeSteel, new THREE.Vector3(lx, y, -11), new THREE.Vector3(lx, y, 11), 0.9, 14, 0.07);
    kits.Plaza.box(mats.ceilingPanel, new THREE.Vector3(lx, y - 0.55, 0), new THREE.Vector3(1.4, 0.16, 19.5), undefined, 0.06);
    for (const z of [-9, 9]) {
      kits.Plaza.bar(mats.silverTrim, new THREE.Vector3(lx, y, z), ceilingAt(noise, lx, z), 0.05, 4);
    }
  }

  // Utility pipe runs
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const m = [x.copper, x.blue, mats.silverTrim][i];
      const z = side * (CAVERN_HALF_W - 4.3);
      kits.Plaza.bar(m, new THREE.Vector3(-86, FLOOR_Y + 0.3 + i * 0.36, z), new THREE.Vector3(-18, FLOOR_Y + 0.3 + i * 0.36, z), 0.13, 6);
      kits.Plaza.bar(m, new THREE.Vector3(18, FLOOR_Y + 0.3 + i * 0.36, z), new THREE.Vector3(86, FLOOR_Y + 0.3 + i * 0.36, z), 0.13, 6);
    }
  }

  // UPGRADE: Volumetric Skylight Sunbeam Cone + drifting glowing dust motes
  const sunbeamUniforms = { uTime: { value: 0 }, uIntensity: { value: 0.16 } };
  const beamGeom = new THREE.CylinderGeometry(11.5, 19.5, 52, 32, 1, true);
  const beamMat = new THREE.ShaderMaterial({
    uniforms: sunbeamUniforms,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNorm;
      varying vec3 vView;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vNorm = normalize(mat3(modelMatrix) * normal);
        vView = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uIntensity;
      varying vec2 vUv;
      varying vec3 vNorm;
      varying vec3 vView;
      void main() {
        float edge = pow(abs(dot(normalize(vNorm), normalize(vView))), 1.4);
        float vertical = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.65, vUv.y);
        float streak = 0.85 + 0.15 * sin(vUv.x * 38.0 + uTime * 0.35);
        float alpha = edge * vertical * streak * uIntensity;
        gl_FragColor = vec4(vec3(0.86, 0.94, 1.0) * alpha, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const beamMesh = new THREE.Mesh(beamGeom, beamMat);
  beamMesh.name = 'SkylightSunbeam_NoCol';
  beamMesh.position.set(0, -14, 0);
  visual.add(beamMesh);
  disposables.push(beamGeom, beamMat);

  const dustCount = 180;
  const dustBasePos = new Float32Array(dustCount * 3);
  const dustCurrPos = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++) {
    const a = rng.next() * Math.PI * 2;
    const rr = Math.sqrt(rng.next()) * 16;
    const dy = rng.range(FLOOR_Y + 1.5, 6.0);
    dustBasePos[i * 3] = Math.cos(a) * rr;
    dustBasePos[i * 3 + 1] = dy;
    dustBasePos[i * 3 + 2] = Math.sin(a) * rr;
    dustCurrPos[i * 3] = dustBasePos[i * 3];
    dustCurrPos[i * 3 + 1] = dy;
    dustCurrPos[i * 3 + 2] = dustBasePos[i * 3 + 2];
  }
  const dustGeom = new THREE.BufferGeometry();
  dustGeom.setAttribute('position', new THREE.BufferAttribute(dustCurrPos, 3));
  const dustMat = new THREE.PointsMaterial({ color: '#d8f0ff', size: 0.16, transparent: true, opacity: 0.65, depthWrite: false });
  const dustPoints = new THREE.Points(dustGeom, dustMat);
  dustPoints.name = 'SkylightDust_NoCol';
  visual.add(dustPoints);
  disposables.push(dustGeom, dustMat);

  // --- 5. Central Skylight Arrival Plaza ---
  kits.Plaza.ring(mats.floorPorcelain, new THREE.Vector3(0, FLOOR_Y + 0.01, 0), 12.6, 19.0, 64);
  kits.Plaza.ring(mats.accentCyan, new THREE.Vector3(0, FLOOR_Y + 0.012, 0), 12.2, 12.6, 64);
  kits.Plaza.ring(mats.sinteredPlaza, new THREE.Vector3(0, FLOOR_Y + 0.014, 0), 0, 12.2, 64);
  for (let i = 0; i < 16; i++) {
    const a = (Math.PI * 2 * i) / 16;
    kits.Plaza.box(mats.darkCharcoal, new THREE.Vector3(Math.cos(a) * 8.4, FLOOR_Y + 0.016, Math.sin(a) * 8.4), new THREE.Vector3(7.2, 0.004, 0.1), quatEuler(-a));
  }
  addBench(kits.Plaza, new THREE.Vector3(-8.5, FLOOR_Y, -7.2), 0.7, 'Skylight Plaza Bench West', mats, x, benches);
  addBench(kits.Plaza, new THREE.Vector3(8.5, FLOOR_Y, -7.2), -0.7, 'Skylight Plaza Bench East', mats, x, benches);

  // Anniversary café tables & bobbing balloons
  for (const [tx, tz] of [[-12, 8], [-15.5, 4.8], [-9, 11.5], [-14, -7]]) {
    const p = new THREE.Vector3(tx, FLOOR_Y, tz);
    kits.Plaza.cyl(mats.silverTrim, p.clone().add(new THREE.Vector3(0, 0.4, 0)), 0.08, 0.08, 0.8, 8);
    kits.Plaza.cyl(mats.exteriorWhite, p.clone().add(new THREE.Vector3(0, 0.82, 0)), 0.8, 0.8, 0.07, 18, undefined, true);
    for (let i = 0; i < 3; i++) {
      const a = (Math.PI * 2 * i) / 3 + rng.next();
      const sp2 = p.clone().add(new THREE.Vector3(Math.cos(a) * 1.3, 0, Math.sin(a) * 1.3));
      kits.Plaza.cyl(x.slate, sp2.clone().add(new THREE.Vector3(0, 0.25, 0)), 0.06, 0.06, 0.5, 6);
      kits.Plaza.cyl(x.orange, sp2.clone().add(new THREE.Vector3(0, 0.52, 0)), 0.3, 0.3, 0.1, 10);
    }
  }
  const balloonsGroup: THREE.Group[] = [];
  const bMats = [x.red, x.yellow, x.blue, x.flower, x.leafSun];
  for (const [bx, bz] of [[-17, 9], [-17, -9], [-7, 14]]) {
    const tie = new THREE.Vector3(bx, FLOOR_Y + 0.9, bz);
    kits.Plaza.cyl(x.slate, tie.clone().add(new THREE.Vector3(0, -0.45, 0)), 0.25, 0.1, 0.9, 8);
    const bg = new THREE.Group();
    bg.position.copy(tie);
    visual.add(bg);
    const bk = new MeshKit(null);
    for (let i = 0; i < 8; i++) {
      const bp = new THREE.Vector3(rng.gaussian(0, 0.45), rng.range(1.4, 2.8), rng.gaussian(0, 0.45));
      bk.bar(mats.silverTrim, new THREE.Vector3(0, 0, 0), bp, 0.008, 3);
      bk.ball(bMats[i % bMats.length], bp, new THREE.Vector3(0.24, 0.3, 0.24), 10, 6);
    }
    const bms = bk.commit(bg, 'Balloons');
    for (const m of bms) disposables.push(m.geometry);
    balloonsGroup.push(bg);
  }
  for (const z of [7, 12]) {
    kits.Plaza.cyl(mats.silverTrim, new THREE.Vector3(-18.6, FLOOR_Y + 1.9, z), 0.07, 0.07, 3.8, 8);
  }
  kits.Plaza.box(x.red, new THREE.Vector3(-18.6, FLOOR_Y + 3.3, 9.5), new THREE.Vector3(0.08, 1.0, 5.0), undefined, 0.02);
  makeSign(visual, ['10 YEARS!'], new THREE.Vector3(-18.52, FLOOR_Y + 3.3, 9.5), Math.PI * 0.5, 4.6, 0.9, '#ffffff', disposables);

  // Inflatable habitat module
  const lieX = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -Math.PI * 0.5);
  const infC = new THREE.Vector3(5, FLOOR_Y + 2.3, 20.3);
  kits.Plaza.cyl(x.inflatable, infC, 2.2, 2.2, 9.0, 24, lieX);
  for (const s of [-1, 1]) {
    kits.Plaza.ball(x.inflatable, infC.clone().add(new THREE.Vector3(s * 4.5, 0, 0)), new THREE.Vector3(1.4, 2.2, 2.2), 20, 8);
    kits.Plaza.box(mats.domeSteel, infC.clone().add(new THREE.Vector3(s * 3.0, -1.9, 0)), new THREE.Vector3(0.8, 0.8, 3.6), undefined, 0.15);
  }
  for (let i = 0; i < 6; i++) {
    kits.Plaza.torus(x.slate, infC.clone().add(new THREE.Vector3(-3.75 + i * 1.5, 0, 0)), 2.22, 0.08, 24, 5, lieX);
  }
  for (let i = 0; i < 3; i++) {
    const px = infC.x - 2.4 + i * 2.4;
    kits.Plaza.cyl(x.windowLit, new THREE.Vector3(px, infC.y + 0.3, infC.z - 2.18), 0.4, 0.4, 0.08, 16, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI * 0.5));
  }
  kits.Plaza.collideBox(infC, new THREE.Vector3(11.0, 4.4, 4.4));

  // UPGRADE: Tube-mapping LiDAR rover with spinning turret & pulsing scan ring
  const rp = new THREE.Vector3(12.5, FLOOR_Y, -18.0);
  kits.Plaza.box(x.slate, rp.clone().add(new THREE.Vector3(0, 0.65, 0)), new THREE.Vector3(2.0, 0.4, 1.3), undefined, 0.12);
  kits.Plaza.box(mats.landerGold, rp.clone().add(new THREE.Vector3(-0.2, 1.05, 0)), new THREE.Vector3(1.2, 0.45, 1.0), undefined, 0.1);
  for (const wx of [-0.75, 0, 0.75]) {
    for (const wz of [-0.8, 0.8]) {
      kits.Plaza.torus(mats.darkCharcoal, rp.clone().add(new THREE.Vector3(wx, 0.34, wz)), 0.22, 0.12, 12, 6, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI * 0.5));
    }
  }
  kits.Plaza.cyl(mats.silverTrim, rp.clone().add(new THREE.Vector3(0.6, 1.6, 0)), 0.06, 0.06, 1.2, 8);
  const lidarTurret = new THREE.Group();
  lidarTurret.position.copy(rp).add(new THREE.Vector3(0.6, 2.35, 0));
  visual.add(lidarTurret);
  const lk = new MeshKit(null);
  lk.cyl(mats.exteriorWhite, new THREE.Vector3(0, 0, 0), 0.24, 0.24, 0.3, 14);
  lk.torus(mats.accentCyan, new THREE.Vector3(0, 0, 0), 0.25, 0.04, 16, 4);
  lk.box(mats.accentCyan, new THREE.Vector3(0.24, 0, 0), new THREE.Vector3(0.08, 0.12, 0.2));
  const lMeshes = lk.commit(lidarTurret, 'LidarHead');
  for (const m of lMeshes) disposables.push(m.geometry);
  const scanRingGeom = new THREE.RingGeometry(0.4, 0.55, 48);
  scanRingGeom.rotateX(-Math.PI * 0.5);
  const scanRingMat = new THREE.MeshBasicMaterial({ color: '#38d4ff', transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false });
  const lidarRing = new THREE.Mesh(scanRingGeom, scanRingMat);
  lidarRing.position.set(rp.x + 0.6, FLOOR_Y + 0.08, rp.z);
  visual.add(lidarRing);
  disposables.push(scanRingGeom, scanRingMat);

  makeSign(
    visual,
    ['MARIUS HILLS LAVA TUBE · -40.0 m', '0.165g LUNAR GRAVITY · 17°C CONSTANT · RADIATION SHIELDED'],
    new THREE.Vector3(0, FLOOR_Y + 3.2, 13.5),
    Math.PI,
    7.6,
    1.55,
    '#d8f4ff',
    disposables,
  );

  // --- 6. West Wing: Terraced Village, Park, Animated Water Pool, Circadian Kiosk, & Jump Lab ---
  kits.West.box(mats.floorPorcelain, new THREE.Vector3(-52, FLOOR_Y + 0.01, 0), new THREE.Vector3(66, 0.02, 6.2));
  for (const side of [-1, 1]) {
    kits.West.box(mats.sinteredPlaza, new THREE.Vector3(-52, FLOOR_Y + 0.07, side * 3.22), new THREE.Vector3(62, 0.14, 0.28), undefined, 0.05);
    kits.West.box(mats.parkGrass, new THREE.Vector3(-52, FLOOR_Y + 0.02, side * 12.2), new THREE.Vector3(62, 0.04, 17.5));
  }

  // Animated GLSL reflection pool ripples
  const pxPool = -54;
  kits.West.box(mats.sinteredPlaza, new THREE.Vector3(pxPool, FLOOR_Y + 0.1, 0), new THREE.Vector3(13.6, 0.2, 3.0), undefined, 0.08, true);
  const waterUniforms = { uTime: { value: 0 } };
  const waterGeom = new THREE.PlaneGeometry(12.8, 2.3, 32, 8);
  waterGeom.rotateX(-Math.PI * 0.5);
  const waterMat = new THREE.ShaderMaterial({
    uniforms: waterUniforms,
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      varying float vWave;
      void main() {
        vUv = uv;
        vec3 p = position;
        float w = sin(p.x * 2.4 + uTime * 2.1) * 0.018 + cos(p.z * 3.2 - uTime * 1.7) * 0.014;
        p.y += w;
        vWave = w;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying float vWave;
      void main() {
        float shimmer = smoothstep(-0.02, 0.025, vWave);
        vec3 base = mix(vec3(0.08, 0.36, 0.54), vec3(0.28, 0.68, 0.88), shimmer);
        gl_FragColor = vec4(base, 0.82);
      }
    `,
    transparent: true,
    side: THREE.DoubleSide,
  });
  const waterMesh = new THREE.Mesh(waterGeom, waterMat);
  waterMesh.name = 'ReflectionPoolWater_NoCol';
  waterMesh.position.set(pxPool, FLOOR_Y + 0.26, 0);
  visual.add(waterMesh);
  disposables.push(waterGeom, waterMat);
  for (const sx of [-3.4, 0, 3.4]) {
    kits.West.box(mats.floorPorcelain, new THREE.Vector3(pxPool + sx, FLOOR_Y + 0.245, 0), new THREE.Vector3(1.1, 0.09, 2.5), undefined, 0.03);
  }

  for (let bi = 0; bi < 10; bi++) {
    const bx = -25 - bi * 6;
    for (const bz of [-3.45, 3.45]) {
      kits.West.cyl(x.slate, new THREE.Vector3(bx, FLOOR_Y + 0.36, bz), 0.1, 0.075, 0.72, 8);
      kits.West.cyl(mats.lightWarm, new THREE.Vector3(bx, FLOOR_Y + 0.8, bz), 0.085, 0.085, 0.16, 8);
      kits.West.ball(x.slate, new THREE.Vector3(bx, FLOOR_Y + 0.9, bz), new THREE.Vector3(0.12, 0.06, 0.12), 8, 4);
    }
  }
  addBench(kits.West, new THREE.Vector3(-54, FLOOR_Y, -4.6), 0, 'West Park Reflection Bench N', mats, x, benches);
  addBench(kits.West, new THREE.Vector3(-54, FLOOR_Y, 4.6), Math.PI, 'West Park Reflection Bench S', mats, x, benches);

  // Terraced modular residences
  const mods: [number, number][] = [
    [-34, -15.5], [-47, -16.0], [-61, -15.2], [-74, -15.8],
    [-36, 15.8], [-50, 15.2], [-64, 16.0], [-76, 15.4],
  ];
  const shrubsMid: THREE.Matrix4[] = [];
  const shrubsSun: THREE.Matrix4[] = [];
  const grassList: THREE.Matrix4[] = [];
  for (let i = 0; i < 1600; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    grassList.push(new THREE.Matrix4().compose(new THREE.Vector3(rng.range(-83, -21.5), FLOOR_Y + 0.03, side * rng.range(3.6, 20.8)), quatEuler(rng.next() * Math.PI * 2), new THREE.Vector3(1, 1, 1).multiplyScalar(rng.range(0.7, 1.3))));
  }
  const H = 3.3;
  mods.forEach(([mx, mz], i) => {
    const face = mz < 0 ? 1 : -1;
    const pods: [number, number, number, number, number][] = [
      [-2.6, 0, 0, 5.0, 7.0],
      [2.6, 0, -0.5, 5.0, 6.4],
      [i % 2 === 0 ? -1.2 : 1.2, 1, -0.9, 5.6, 5.6],
    ];
    if (i % 3 !== 0) pods.push([i % 2 === 0 ? 1.0 : -1.0, 2, -1.6, 4.6, 4.6]);
    kits.West.box(mats.sinteredPlaza, new THREE.Vector3(mx, FLOOR_Y + 0.17, mz), new THREE.Vector3(11.0, 0.34, 8.4), undefined, 0.1, true);
    pods.forEach(([ox, lvl, od, w, dep], n) => {
      const c = new THREE.Vector3(mx + ox, FLOOR_Y + 0.34 + lvl * H + H * 0.5, mz + face * od);
      const wall = (n + i) % 3 === 0 ? x.stuccoRose : x.stucco;
      kits.West.box(wall, c, new THREE.Vector3(w, H, dep), undefined, 0.24, true);
      const fz = c.z + face * (dep * 0.5 + 0.02);
      const winMat = rng.next() < 0.65 ? x.windowLit : x.window;
      kits.West.box(winMat, new THREE.Vector3(c.x + (lvl === 0 ? w * 0.2 : 0), c.y + 0.1, fz), new THREE.Vector3(lvl === 0 ? w * 0.38 : w * 0.55, 1.5, 0.06));
      if (lvl === 0) {
        kits.West.box(mats.warmWood, new THREE.Vector3(c.x - w * 0.27, c.y - 0.45, fz), new THREE.Vector3(1.25, 2.3, 0.14), undefined, 0.04);
      } else {
        const bz = fz + face * 0.6;
        kits.West.box(mats.lunarDomeGlass, new THREE.Vector3(c.x, c.y - 1.02, bz), new THREE.Vector3(w * 0.7, 0.9, 0.04));
        kits.West.box(mats.silverTrim, new THREE.Vector3(c.x, c.y - 0.55, bz), new THREE.Vector3(w * 0.72, 0.06, 0.07), undefined, 0.02);
      }
      const roof = c.y + H * 0.5;
      const ez = c.z + face * (dep * 0.5 - 0.45);
      for (let j = 0; j < 6; j++) {
        const sp2 = new THREE.Vector3(c.x - w * 0.5 + 0.55 + (j * (w - 1.1)) / 5, roof + 0.45, ez);
        const m = new THREE.Matrix4().compose(sp2, quatEuler(rng.next() * Math.PI * 2), new THREE.Vector3(1, 1, 1).multiplyScalar(rng.range(0.45, 0.75)));
        (j % 2 === 0 ? shrubsMid : shrubsSun).push(m);
      }
    });
  });

  // 12 multi-tone organic park trees
  const treeLeaves: THREE.Matrix4[][] = [[], [], []];
  for (let ti = 0; ti < 12; ti++) {
    const base = new THREE.Vector3(-28 - Math.floor(ti / 2) * 9.5, FLOOR_Y, ti % 2 === 0 ? -7.6 : 7.6);
    const h = 0.9 + rng.next() * 0.35;
    kits.West.lathe(mats.sinteredPlaza, base, [new THREE.Vector2(1.45, 0), new THREE.Vector2(1.35, 0.34), new THREE.Vector2(1.1, 0.2)], 16);
    kits.West.cyl(x.soil, base.clone().add(new THREE.Vector3(0, 0.12, 0)), 1.12, 1.12, 0.2, 16);
    const mid = base.clone().add(new THREE.Vector3(rng.range(-0.15, 0.15), 1.7 * h, rng.range(-0.15, 0.15)));
    const top = base.clone().add(new THREE.Vector3(rng.range(-0.3, 0.3), 3.2 * h, rng.range(-0.3, 0.3)));
    kits.West.bar(x.bark, base.clone().add(new THREE.Vector3(0, 0.3, 0)), mid, 0.22, 8);
    kits.West.bar(x.bark, mid, top, 0.16, 7);
    for (let bi = 0; bi < 6; bi++) {
      const a = ti * 1.15 + (bi * Math.PI * 2) / 6;
      const start = mid.clone().lerp(top, rng.range(0.2, 1.0));
      const tip = start.clone().add(new THREE.Vector3(Math.cos(a) * 1.5 * h, rng.range(0.6, 1.5) * h, Math.sin(a) * 1.5 * h));
      kits.West.bar(x.bark, start, tip, 0.07, 5);
      for (let c = 0; c < 3; c++) {
        const p = tip.clone().add(new THREE.Vector3(rng.gaussian(0, 0.45), rng.gaussian(0.1, 0.3), rng.gaussian(0, 0.45)));
        treeLeaves[(bi + c) % 3].push(new THREE.Matrix4().compose(p, quatEuler(rng.next() * Math.PI * 2), new THREE.Vector3(1, 1, 1).multiplyScalar(h * rng.range(0.8, 1.15))));
      }
    }
    treeLeaves[2].push(new THREE.Matrix4().compose(top.clone().add(new THREE.Vector3(0, 1.2 * h, 0)), quatEuler(0), new THREE.Vector3(1, 1, 1).multiplyScalar(h * 1.3)));
    kits.West.collideCyl(base.clone().add(new THREE.Vector3(0, 1.7, 0)), 0.35, 3.4);
  }
  const shrubG = leafClumpGeom(90, 0.75, 0.2, 7);
  makeInstanced(visual, 'GardenShrubsMid', shrubG, shrubsMid, x.leafMid, true, disposables);
  makeInstanced(visual, 'GardenShrubsSun', shrubG, shrubsSun, x.leafSun, false, disposables);
  makeInstanced(visual, 'LawnTufts', tuftGeom(9, 0.22, 0.18, 3), grassList, x.leafSun, false, disposables);
  const treeClump = leafClumpGeom(130, 0.85, 0.17, 3);
  makeInstanced(visual, 'TreeCanopyDeep', treeClump, treeLeaves[0], x.leafDeep, true, disposables);
  makeInstanced(visual, 'TreeCanopyMid', treeClump, treeLeaves[1], x.leafMid, true, disposables);
  makeInstanced(visual, 'TreeCanopySun', treeClump, treeLeaves[2], x.leafSun, false, disposables);

  // UPGRADE: Interactive Cavern Circadian Lighting Kiosk
  let circadianMode: CircadianMode = 0;
  const circadianNames = ['Solar Noon', 'Golden Evening', 'Starlight Night'];
  const circPed = new THREE.Group();
  circPed.position.set(-20.5, FLOOR_Y, -3.8);
  visual.add(circPed);
  kits.West.box(mats.silverTrim, new THREE.Vector3(-20.5, FLOOR_Y + 0.62, -3.8), new THREE.Vector3(0.55, 1.24, 0.22), undefined, 0.06);
  const circBtn = makeButtonBox(circPed, 'CircadianButton', new THREE.Vector3(0.38, 0.22, 0.12), new THREE.Vector3(0, 1.05, 0.14), mats.accentAmber, disposables);
  makeSign(visual, ['CAVERN SKY LIGHTING', 'PRESS [E] TO CYCLE MOOD'], new THREE.Vector3(-20.5, FLOOR_Y + 1.65, -3.8), 0, 1.35, 0.42, '#ffd28a', disposables);
  buttonTargets.push({
    node: circBtn,
    label: () => `[E] Cavern Lighting: ${circadianNames[circadianMode]} -> Next Mood`,
    toast: () => `Cavern lighting switched to ${circadianNames[circadianMode]}`,
    callback: () => {
      circadianMode = ((circadianMode + 1) % 3) as CircadianMode;
      onCircadianChanged(circadianMode);
    },
    maxDist: 4.5,
    minAlign: 0.2,
  });

  // UPGRADE: Interactive 0.165g Jump Lab + LED Scoreboard + Gravity Console
  kits.West.cyl(mats.accentCyan, new THREE.Vector3(-25, FLOOR_Y + 0.02, 0), 2.1, 2.0, 0.04, 28);
  kits.West.cyl(mats.darkCharcoal, new THREE.Vector3(-25, FLOOR_Y + 0.045, 0), 1.7, 1.7, 0.01, 28);
  kits.West.cyl(mats.silverTrim, new THREE.Vector3(-27.2, FLOOR_Y + 3.5, 0), 0.14, 0.12, 7.0, 10, undefined, true);
  const jumpBars: THREE.Mesh[] = [];
  for (const hM of [2, 4, 6]) {
    const barMat = stdMat('#ffaa2e', 0.3, 0.1, 0.8);
    disposables.push(barMat);
    const barGeom = new THREE.BoxGeometry(0.65, 0.12, 0.12);
    const barMesh = new THREE.Mesh(barGeom, barMat);
    barMesh.position.set(-26.9, FLOOR_Y + hM, 0);
    visual.add(barMesh);
    disposables.push(barGeom);
    jumpBars.push(barMesh);
    makeSign(visual, [`${hM} m`], new THREE.Vector3(-26.15, FLOOR_Y + hM, 0), 0, 0.72, 0.36, '#ffd27d', disposables);
  }
  const jumpCanvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
  let jumpTex: THREE.CanvasTexture | null = null;
  if (jumpCanvas) {
    jumpCanvas.width = 512;
    jumpCanvas.height = 160;
    jumpTex = new THREE.CanvasTexture(jumpCanvas);
    jumpTex.colorSpace = THREE.SRGBColorSpace;
    const jMat = new THREE.MeshBasicMaterial({ map: jumpTex, side: THREE.DoubleSide });
    const jGeom = new THREE.PlaneGeometry(2.2, 0.68);
    const jBoard = new THREE.Mesh(jGeom, jMat);
    jBoard.position.set(-25, FLOOR_Y + 2.1, -2.8);
    visual.add(jBoard);
    disposables.push(jumpTex, jMat, jGeom);
  }
  let lastBoardKey = '';
  const updateJumpBoard = (lastJumpM: number, bestJumpM: number) => {
    if (!jumpCanvas || !jumpTex) return;
    const key = `${lastJumpM.toFixed(2)}_${bestJumpM.toFixed(2)}`;
    if (key === lastBoardKey) return;
    lastBoardKey = key;
    const ctx = jumpCanvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#0c1522';
    ctx.fillRect(0, 0, 512, 160);
    ctx.strokeStyle = '#48e8ff';
    ctx.lineWidth = 6;
    ctx.strokeRect(4, 4, 504, 152);
    ctx.fillStyle = '#7ee8ff';
    ctx.font = 'bold 30px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('0.165g JUMP LAB', 256, 44);
    ctx.fillStyle = '#eef8ff';
    ctx.font = 'bold 36px ui-monospace, Consolas, monospace';
    ctx.fillText(`LAST: ${lastJumpM.toFixed(2)} m`, 256, 92);
    ctx.fillStyle = '#48ffbe';
    ctx.font = '600 28px ui-monospace, Consolas, monospace';
    ctx.fillText(`BEST: ${bestJumpM.toFixed(2)} m`, 256, 132);
    jumpTex.needsUpdate = true;
  };
  updateJumpBoard(0, 0);

  const gravPed = new THREE.Group();
  gravPed.position.set(-25, FLOOR_Y, -3.4);
  visual.add(gravPed);
  kits.West.box(mats.silverTrim, new THREE.Vector3(-25, FLOOR_Y + 0.56, -3.4), new THREE.Vector3(0.55, 1.12, 0.2), undefined, 0.05);
  const gravBtn = makeButtonBox(gravPed, 'GravityDemoButton', new THREE.Vector3(0.38, 0.2, 0.12), new THREE.Vector3(0, 0.96, 0.13), mats.btnUpGlow, disposables);
  let lastGravLabel = 'Moon 0.165g';
  buttonTargets.push({
    node: gravBtn,
    label: '[E] Cycle Gravity Mode (Moon / Mars / Earth / Micro)',
    toast: () => `Jump Lab gravity switched to ${lastGravLabel}`,
    callback: () => {
      lastGravLabel = onCycleGravity();
    },
    maxDist: 4.5,
    minAlign: 0.2,
  });

  // --- 7. East Wing: Hydroponics, Animated Algae Bioreactors, Tomatoes, & Animated ISRU Crane ---
  kits.East.box(mats.floorPorcelain, new THREE.Vector3(52, FLOOR_Y + 0.01, 0), new THREE.Vector3(66, 0.02, 6.2));
  for (const side of [-1, 1]) {
    kits.East.box(mats.sinteredPlaza, new THREE.Vector3(52, FLOOR_Y + 0.05, side * 3.2), new THREE.Vector3(62, 0.1, 0.22), undefined, 0.04);
  }
  const cropMid: THREE.Matrix4[] = [];
  const cropSun: THREE.Matrix4[] = [];
  const wheatList: THREE.Matrix4[] = [];
  const vineDeep: THREE.Matrix4[] = [];
  const vineMid: THREE.Matrix4[] = [];
  const tomatoes: THREE.Matrix4[] = [];

  for (let bi = 0; bi < 4; bi++) {
    const o = new THREE.Vector3(22 + (bi % 2) * 6.2, FLOOR_Y, bi < 2 ? -9.5 : 9.5);
    for (const lx of [-2.25, 2.25]) {
      for (const lz of [-2.95, 2.95]) {
        kits.East.box(mats.domeSteel, o.clone().add(new THREE.Vector3(lx, 0.425, lz)), new THREE.Vector3(0.14, 0.85, 0.14), undefined, 0.03);
        kits.East.bar(mats.silverTrim, o.clone().add(new THREE.Vector3(lx, 0.85, lz)), o.clone().add(new THREE.Vector3(lx, 3.0, lz)), 0.05);
      }
    }
    kits.East.box(mats.bulkheadPlate, o.clone().add(new THREE.Vector3(0, 0.88, 0)), new THREE.Vector3(4.8, 0.36, 6.2), undefined, 0.12, true);
    for (let ch = 0; ch < 3; ch++) {
      const cx = -1.45 + ch * 1.45;
      kits.East.box(mats.exteriorWhite, o.clone().add(new THREE.Vector3(cx, 1.12, 0)), new THREE.Vector3(1.05, 0.16, 5.8), undefined, 0.06);
      kits.East.box(x.soil, o.clone().add(new THREE.Vector3(cx, 1.205, 0)), new THREE.Vector3(0.8, 0.02, 5.6));
      for (let row = 0; row < 9; row++) {
        const m = new THREE.Matrix4().compose(o.clone().add(new THREE.Vector3(cx, 1.38, -2.5 + row * 0.62)), quatEuler(rng.next() * Math.PI * 2), new THREE.Vector3(1, 1, 1).multiplyScalar(rng.range(0.8, 1.15)));
        ((ch + bi) % 2 === 0 ? cropMid : cropSun).push(m);
      }
    }
    for (const gx of [-1.45, 0, 1.45]) {
      kits.East.box(mats.domeSteel, o.clone().add(new THREE.Vector3(gx, 2.97, 0)), new THREE.Vector3(0.32, 0.1, 5.9), undefined, 0.03);
      kits.East.box(x.growLed, o.clone().add(new THREE.Vector3(gx, 2.9, 0)), new THREE.Vector3(0.18, 0.05, 5.5));
    }
  }

  for (const [bx, bz] of [[37, -6.4], [49, -6.4], [55, 6.4]]) {
    const o = new THREE.Vector3(bx, FLOOR_Y, bz);
    kits.East.box(mats.domeSteel, o.clone().add(new THREE.Vector3(0, 0.18, 0)), new THREE.Vector3(10, 0.36, 4.2), undefined, 0.08, true);
    kits.East.box(x.soil, o.clone().add(new THREE.Vector3(0, 0.37, 0)), new THREE.Vector3(9.7, 0.04, 3.9));
    for (let i = 0; i < 20; i++) {
      for (let j = 0; j < 7; j++) {
        wheatList.push(new THREE.Matrix4().compose(o.clone().add(new THREE.Vector3(-4.6 + i * 0.48, 0.39, -1.6 + j * 0.52)), quatEuler(rng.next() * Math.PI * 2), new THREE.Vector3(1, 1, 1).multiplyScalar(rng.range(0.8, 1.2))));
      }
    }
  }

  // Algae Photobioreactors with 120 animated rising bubbles
  kits.East.box(mats.sinteredPlaza, new THREE.Vector3(38.8, FLOOR_Y + 0.21, 13.5), new THREE.Vector3(9.4, 0.42, 3.6), undefined, 0.12, true);
  const bubbleData: LunarAnimatedRig['bubbleData'] = [];
  const bubbleMatrices: THREE.Matrix4[] = [];
  for (let si = 0; si < 3; si++) {
    const o = new THREE.Vector3(36 + si * 2.8, FLOOR_Y, 13.5);
    kits.East.lathe(x.tubeGlass, o, [new THREE.Vector2(1.14, 0.9), new THREE.Vector2(1.14, 9.0)], 22);
    kits.East.cyl(x.liquid, o.clone().add(new THREE.Vector3(0, 4.7, 0)), 0.92, 0.92, 7.6, 20);
    kits.East.lathe(mats.domeSteel, o, [new THREE.Vector2(1.32, 0.4), new THREE.Vector2(1.28, 1.05), new THREE.Vector2(0.9, 1.2)], 20);
    kits.East.lathe(mats.silverTrim, o, [new THREE.Vector2(1.24, 8.9), new THREE.Vector2(1.24, 9.35), new THREE.Vector2(0.8, 9.9), new THREE.Vector2(0, 10.05)], 20);
    for (const ry of [2.4, 4.4, 6.4, 8.2]) kits.East.torus(mats.silverTrim, o.clone().add(new THREE.Vector3(0, ry, 0)), 1.16, 0.07, 22, 5);
    for (let i = 0; i < 40; i++) {
      const a = rng.next() * Math.PI * 2;
      const sc = rng.range(0.55, 1.45);
      const bx = o.x + Math.cos(a) * 0.98;
      const bz = o.z + Math.sin(a) * 0.98;
      const by = FLOOR_Y + rng.range(1.4, 8.4);
      bubbleData.push({ x: bx, z: bz, baseY: FLOOR_Y + 1.3, speed: rng.range(0.7, 1.6), scale: sc, phase: rng.next() * 7 });
      bubbleMatrices.push(new THREE.Matrix4().compose(new THREE.Vector3(bx, by, bz), new THREE.Quaternion(), new THREE.Vector3(sc, sc, sc)));
    }
    kits.East.collideCyl(o.clone().add(new THREE.Vector3(0, 4.9, 0)), 1.2, 9.0);
  }
  const bubbleGeom = new THREE.SphereGeometry(0.055, 6, 4);
  const bubblesMesh = makeInstanced(visual, 'AlgaeBubbles', bubbleGeom, bubbleMatrices, x.leafSun, false, disposables)!;

  // Hanging tomato curtains & vine towers
  for (let i = 0; i < 11; i++) {
    kits.East.bar(mats.silverTrim, new THREE.Vector3(42 + i * 2.2, FLOOR_Y, -19.6), new THREE.Vector3(42 + i * 2.2, FLOOR_Y + 10.5, -19.6), 0.07);
  }
  kits.East.box(mats.domeSteel, new THREE.Vector3(53, FLOOR_Y + 0.35, -19), new THREE.Vector3(22.6, 0.7, 1.5), undefined, 0.15, true);
  kits.East.box(x.growLed, new THREE.Vector3(53, FLOOR_Y + 10.55, -18.6), new THREE.Vector3(22, 0.08, 0.2));
  for (let strand = 0; strand < 36; strand++) {
    const sx = 42.2 + strand * 0.6 + rng.range(-0.15, 0.15);
    const len = rng.range(4.5, 9.8);
    let y = 10.6;
    while (y > 10.6 - len) {
      const p = new THREE.Vector3(sx + Math.sin(y * 1.7 + strand) * 0.14, FLOOR_Y + y, -19.3 + rng.range(-0.1, 0.7));
      (rng.next() < 0.5 ? vineDeep : vineMid).push(new THREE.Matrix4().compose(p, quatEuler(rng.next() * Math.PI * 2), new THREE.Vector3(1, 1, 1).multiplyScalar(rng.range(0.7, 1.1))));
      if (rng.next() < (y < 6 ? 0.5 : 0.12)) {
        for (let f = 0; f < 3; f++) {
          tomatoes.push(new THREE.Matrix4().compose(p.clone().add(new THREE.Vector3(rng.gaussian(0, 0.14), rng.gaussian(-0.2, 0.12), 0.38)), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1)));
        }
      }
      y -= 0.48;
    }
  }

  const boomLift = (pos: THREE.Vector3, yaw: number, reach: number) => {
    const q = quatEuler(yaw);
    const at = (v: THREE.Vector3) => v.clone().applyQuaternion(q).add(pos);
    kits.East.box(mats.craneYellow, at(new THREE.Vector3(0, 0.6, 0)), new THREE.Vector3(1.4, 0.5, 2.2), q, 0.15);
    const elbow = at(new THREE.Vector3(0, reach * 0.55, -1.2));
    const head = at(new THREE.Vector3(0, reach, 1.1));
    kits.East.bar(mats.craneYellow, at(new THREE.Vector3(0, 1.1, -0.4)), elbow, 0.19, 7);
    kits.East.bar(mats.craneYellow, elbow, head, 0.14, 7);
    kits.East.box(x.slate, head, new THREE.Vector3(1.0, 0.1, 0.8), q);
    kits.East.collideBox(at(new THREE.Vector3(0, 0.6, 0)), new THREE.Vector3(1.8, 1.2, 2.2), q);
  };
  boomLift(new THREE.Vector3(45, FLOOR_Y, -14), Math.PI, 6.6);
  boomLift(new THREE.Vector3(54, FLOOR_Y, -13.5), Math.PI, 4.8);
  boomLift(new THREE.Vector3(62, FLOOR_Y, -14.5), Math.PI, 8.0);

  makeInstanced(visual, 'HydroCropsMid', leafClumpGeom(60, 0.34, 0.13, 11), cropMid, x.leafMid, false, disposables);
  makeInstanced(visual, 'HydroCropsSun', leafClumpGeom(60, 0.34, 0.13, 12), cropSun, x.leafSun, false, disposables);
  makeInstanced(visual, 'CerealCrops', tuftGeom(14, 0.18, 0.75, 9), wheatList, x.wheat, false, disposables);
  const vineG = leafClumpGeom(50, 0.45, 0.15, 17);
  makeInstanced(visual, 'VineFoliageDeep', vineG, vineDeep, x.leafDeep, true, disposables);
  makeInstanced(visual, 'VineFoliageMid', vineG, vineMid, x.leafMid, true, disposables);
  makeInstanced(visual, 'TomatoClusters', new THREE.SphereGeometry(0.12, 8, 4), tomatoes, mats.tomatoRed, false, disposables);

  // UPGRADE: Animated ISRU Bridge Crane + Toggle Console
  const cx = 72;
  for (const side of [-1, 1]) {
    const z = side * 14;
    for (const dx of [-5, 5]) {
      const foot = new THREE.Vector3(cx + dx, FLOOR_Y, z);
      kits.East.truss(mats.craneYellow, foot, foot.clone().add(new THREE.Vector3(0, 10.4, 0)), 0.8, 8, 0.09);
      kits.East.box(x.slate, foot.clone().add(new THREE.Vector3(0, 0.16, 0)), new THREE.Vector3(1.5, 0.32, 1.5), undefined, 0.08);
      kits.East.collideBox(foot.clone().add(new THREE.Vector3(0, 5.25, 0)), new THREE.Vector3(0.9, 10.5, 0.9));
    }
    kits.East.truss(mats.craneYellow, new THREE.Vector3(cx - 9, FLOOR_Y + 10.7, z), new THREE.Vector3(cx + 9, FLOOR_Y + 10.7, z), 0.8, 16, 0.09);
  }
  for (const bx of [-1.9, -0.5]) {
    kits.East.truss(x.orange, new THREE.Vector3(cx + bx, FLOOR_Y + 11.6, -14.8), new THREE.Vector3(cx + bx, FLOOR_Y + 11.6, 14.8), 0.75, 24, 0.08);
  }
  const craneTrolley = new THREE.Group();
  craneTrolley.position.set(cx - 1.2, FLOOR_Y, -3.5);
  visual.add(craneTrolley);
  const ck = new MeshKit(null);
  ck.box(x.slate, new THREE.Vector3(0, 12.1, 0), new THREE.Vector3(2.4, 0.5, 2.4), undefined, 0.14);
  ck.cyl(mats.silverTrim, new THREE.Vector3(0, 11.0, 0), 0.42, 0.42, 1.4, 14, lieX);
  for (const dz of [-0.55, 0.55]) ck.bar(mats.darkCharcoal, new THREE.Vector3(0, 10.8, dz), new THREE.Vector3(0, 6.0, dz), 0.04);
  ck.box(mats.craneYellow, new THREE.Vector3(0, 5.85, 0), new THREE.Vector3(1.8, 0.3, 2.2), undefined, 0.08);
  ck.box(mats.domeSteelLight, new THREE.Vector3(0, 4.75, 0), new THREE.Vector3(2.4, 1.85, 3.2), undefined, 0.3);
  ck.box(x.orange, new THREE.Vector3(0, 4.75, 0), new THREE.Vector3(2.46, 0.22, 3.26), undefined, 0.04);
  const cMeshes = ck.commit(craneTrolley, 'CraneTrolley');
  for (const m of cMeshes) disposables.push(m.geometry);

  let craneActive = true;
  const cranePed = new THREE.Group();
  cranePed.position.set(64.5, FLOOR_Y, -3.6);
  visual.add(cranePed);
  kits.East.box(mats.silverTrim, new THREE.Vector3(64.5, FLOOR_Y + 0.58, -3.6), new THREE.Vector3(0.55, 1.16, 0.22), undefined, 0.05);
  const craneBtn = makeButtonBox(cranePed, 'CraneToggleButton', new THREE.Vector3(0.38, 0.2, 0.12), new THREE.Vector3(0, 0.98, 0.14), mats.btnDownGlow, disposables);
  makeSign(visual, ['ISRU BRIDGE CRANE', 'PRESS [E] PAUSE / RESUME'], new THREE.Vector3(64.5, FLOOR_Y + 1.6, -3.6), 0, 1.4, 0.44, '#ffbe68', disposables);
  buttonTargets.push({
    node: craneBtn,
    label: () => `[E] ISRU Bridge Crane: ${craneActive ? 'PAUSE' : 'RESUME'} Trolley`,
    toast: () => `ISRU Bridge Crane ${craneActive ? 'RESUMED' : 'PAUSED'}`,
    callback: () => {
      craneActive = !craneActive;
      rig.craneActive = craneActive;
    },
    maxDist: 4.5,
    minAlign: 0.2,
  });

  // Rotary regolith-reduction reactors & cryo storage tanks
  for (const side of [-1, 1]) {
    const o = new THREE.Vector3(68.5, FLOOR_Y, side * 8);
    kits.East.box(x.slate, o.clone().add(new THREE.Vector3(0, 0.3, 0)), new THREE.Vector3(7.0, 0.6, 3.8), undefined, 0.14);
    for (const dz of [-0.95, 0.95]) {
      const c = o.clone().add(new THREE.Vector3(0, 1.65, dz));
      kits.East.cyl(mats.silverTrim, c, 0.9, 0.9, 5.4, 20, lieX);
      for (let i = 0; i < 6; i++) kits.East.torus(mats.darkCharcoal, c.clone().add(new THREE.Vector3(-2.5 + i, 0, 0)), 0.92, 0.1, 20, 5, lieX);
    }
    kits.East.collideBox(o.clone().add(new THREE.Vector3(0, 1.6, 0)), new THREE.Vector3(7.0, 3.2, 3.8));
  }
  for (let ci = 0; ci < 3; ci++) {
    const c = new THREE.Vector3(79.5, FLOOR_Y + 3.05, -10.5 + ci * 10.5);
    kits.East.cyl(mats.exteriorWhite, c, 2.3, 2.3, 7.0, 26, lieX);
    for (const s of [-1, 1]) {
      kits.East.ball(mats.exteriorWhite, c.clone().add(new THREE.Vector3(s * 3.5, 0, 0)), new THREE.Vector3(1.6, 2.3, 2.3), 24, 10);
      kits.East.box(x.slate, new THREE.Vector3(c.x + s * 2.4, FLOOR_Y + 0.7, c.z), new THREE.Vector3(0.65, 1.4, 3.8), undefined, 0.14);
      kits.East.torus(ci !== 1 ? mats.accentCyan : mats.accentAmber, c.clone().add(new THREE.Vector3(s * 2.4, 0, 0)), 2.32, 0.11, 28, 5, lieX);
    }
    kits.East.collideBox(c, new THREE.Vector3(9.8, 4.6, 4.6));
  }

  for (const [px, pz] of [[33, 2.0], [43, -2.2], [62, 2.4], [63.5, 1.4]]) {
    addPerson(kits.East, x, new THREE.Vector3(px, FLOOR_Y, pz), rng.next() * Math.PI * 2, false, 'suit');
  }

  // Commit all batched zone meshes (tracked so Blender GLB cleanly replaces them in browser)
  const swappableVisuals: THREE.Object3D[] = [];
  for (const z of zones) {
    const ms = kits[z].commit(visual, z);
    for (const m of ms) {
      disposables.push(m.geometry);
      swappableVisuals.push(m);
    }
  }
  const STATIC_INSTANCED_NAMES = new Set([
    'DomePlants_NoCol',
    'GardenShrubsMid_NoCol',
    'GardenShrubsSun_NoCol',
    'LawnTufts_NoCol',
    'TreeCanopyDeep_NoCol',
    'TreeCanopyMid_NoCol',
    'TreeCanopySun_NoCol',
    'HydroCropsMid_NoCol',
    'HydroCropsSun_NoCol',
    'CerealCrops_NoCol',
    'VineFoliageDeep_NoCol',
    'VineFoliageMid_NoCol',
    'TomatoClusters_NoCol',
  ]);
  for (const child of visual.children) {
    if (STATIC_INSTANCED_NAMES.has(child.name)) swappableVisuals.push(child);
  }

  let disposed = false;
  if (typeof window !== 'undefined') {
    const loader = new GLTFLoader();
    loader.load(
      './assets/models/lunar_lava_tube.glb',
      (gltf) => {
        if (disposed) return;
        mats.applyToMeshTree(gltf.scene);
        gltf.scene.name = 'LunarLavaTubeBlenderGLB_NoCol';
        visual.add(gltf.scene);
        for (const obj of swappableVisuals) obj.visible = false;
      },
      undefined,
      () => {
        // Keep procedural architecture visible if GLB is unavailable
      },
    );
  }

  const rig: LunarAnimatedRig = {
    waterUniforms,
    sunbeamUniforms,
    dustPoints,
    dustBasePos,
    bubblesMesh,
    bubbleData,
    lidarTurret,
    lidarRing,
    commsDishes,
    beaconMat,
    balloonsGroup,
    craneTrolley,
    craneActive,
    craneTime: 0,
    jumpBars,
    updateJumpBoard,
    get circadianMode() {
      return circadianMode;
    },
    circadianLabel() {
      return circadianNames[circadianMode];
    },
    cycleCircadian() {
      circadianMode = ((circadianMode + 1) % 3) as CircadianMode;
      onCircadianChanged(circadianMode);
      return circadianMode;
    },
    toggleCrane() {
      craneActive = !craneActive;
      rig.craneActive = craneActive;
      return craneActive;
    },
    dispose() {
      disposed = true;
      for (const d of disposables) d.dispose();
    },
  };

  return { benches, rig, trimeshRoot };
}
