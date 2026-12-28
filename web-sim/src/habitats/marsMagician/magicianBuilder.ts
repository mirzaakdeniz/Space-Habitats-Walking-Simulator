import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshKit } from '../../core/meshKit';
import { NoiseField, SeededRng } from '../../core/noise';
import type { PhysicsWorld } from '../../core/physics';
import type { BenchSpot, ButtonTarget } from '../../core/types';
import type { MaterialLibrary } from '../../world/materials';

export const TRACK_RADIUS = 33.1;
export const TRACK_CENTER_Y = 4.4;
export const BANK_RAD = 1.181571; // 67.70 deg from vertical
export const MODULE_COUNT = 7;
export const MODULE_LEN = 8.0;
export const MODULE_OD = 5.0;
export const HAB_W = 4.0;
export const HAB_H = 3.0;
export const MODULE_PITCH_DEG = 15.6;

export const MODULE_NAMES = [
  'MODULE 01 · COMMAND',
  'MODULE 02 · GALLEY',
  'MODULE 03 · LIVING QUARTERS',
  'MODULE 04 · RECREATION / HYGIENE',
  'MODULE 05 · LABORATORY & MEDICAL',
  'MODULE 06 · STORAGE & ECLSS',
  'MODULE 07 · TRANSPORT & AIRLOCK',
];

const CRATERS: [number, number, number][] = [
  [78, 52, 16],
  [-72, 68, 22],
  [135, -18, 28],
  [-148, -42, 34],
  [24, 128, 18],
  [-45, -155, 30],
  [185, 88, 38],
  [-195, 110, 42],
  [105, -110, 20],
  [-110, 120, 14],
];

export type MagicianLightMode = 0 | 1 | 2; // 0: Nominal Day, 1: Warm Evening, 2: Sleep Mode

export interface MagicianAnimatedRig {
  ergoFlywheel: THREE.Object3D;
  mabrBubbles: THREE.InstancedMesh;
  bubbleData: Array<{ base: THREE.Vector3; speed: number; phase: number; scale: number }>;
  plasmaMat: THREE.MeshStandardMaterial;
  edsMat: THREE.MeshStandardMaterial;
  commsDish: THREE.Object3D;
  dustPoints: THREE.Points;
  dustBasePos: Float32Array;
  plasmaEnabled: boolean;
  edsPulseTimer: number;
  lightMode: MagicianLightMode;
  updateDisplays(timeSec: number, rpm: number, gEff: number, bankDeg: number, azimuthDeg: number): void;
  dispose(): void;
}

export interface MagicianBuildResult {
  benches: BenchSpot[];
  rig: MagicianAnimatedRig;
}

export function frameBasis(angle: number, bank = BANK_RAD): THREE.Quaternion {
  const uR = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle));
  const fwd = new THREE.Vector3(Math.sin(angle), 0, -Math.cos(angle));
  const right = uR.clone().multiplyScalar(Math.cos(bank)).add(new THREE.Vector3(0, Math.sin(bank), 0)).normalize();
  const up = uR.clone().multiplyScalar(-Math.sin(bank)).add(new THREE.Vector3(0, Math.cos(bank), 0)).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(
    new THREE.Matrix4().makeBasis(right, up, fwd.negate()),
  );
}

export function moduleAngle(idx: number): number {
  return THREE.MathUtils.degToRad((idx - 3) * MODULE_PITCH_DEG);
}

export function moduleOrigin(idx: number): THREE.Vector3 {
  const a = moduleAngle(idx);
  return new THREE.Vector3(Math.cos(a) * TRACK_RADIUS, TRACK_CENTER_Y, Math.sin(a) * TRACK_RADIUS);
}

export function moduleTransform(idx: number): { position: THREE.Vector3; quaternion: THREE.Quaternion } {
  return {
    position: moduleOrigin(idx),
    quaternion: frameBasis(moduleAngle(idx), BANK_RAD),
  };
}

function surfaceH(px: number, pz: number): number {
  const r = Math.hypot(px, pz);
  if (r <= 44) return 0;
  const fade = THREE.MathUtils.clamp((r - 44) / 80, 0, 1);
  let h = (Math.sin(px * 0.025 + 0.9) * Math.cos(pz * 0.022) * 2.4 + Math.sin(px * 0.07 + pz * 0.05) * 0.8) * fade;
  for (const [cx, cz, cr] of CRATERS) {
    const d = Math.hypot(px - cx, pz - cz) / cr;
    if (d < 1.7) {
      const bowl = d < 1 ? (d * d - 1) * cr * 0.15 : 0;
      const lip = Math.exp(-Math.pow((d - 1) * 3.4, 2)) * cr * 0.07;
      h += (bowl + lip) * fade;
    }
  }
  const rim = THREE.MathUtils.clamp((r - 220) / 480, 0, 1);
  const ang = Math.atan2(pz, px);
  return h + rim * rim * (34 + Math.sin(ang * 5) * 14 + Math.cos(ang * 13) * 6);
}

function onGround(px: number, pz: number, lift = 0): THREE.Vector3 {
  return new THREE.Vector3(px, surfaceH(px, pz) + lift, pz);
}

function stdMat(
  hex: string,
  roughness: number,
  metalness = 0,
  emitIntensity = 0,
  opacity = 1,
): THREE.MeshStandardMaterial {
  const col = new THREE.Color(hex);
  const m = new THREE.MeshStandardMaterial({
    color: col,
    roughness,
    metalness,
    transparent: opacity < 0.999,
    opacity,
    side: THREE.DoubleSide,
    depthWrite: opacity >= 0.999,
  });
  if (emitIntensity > 0) {
    m.emissive.copy(col);
    m.emissiveIntensity = emitIntensity;
  }
  return m;
}

function makeSign(
  parent: THREE.Object3D,
  text: string,
  pos: THREE.Vector3,
  quat: THREE.Quaternion,
  widthM: number,
  heightM: number,
  colorHex: string,
  disposables: Array<{ dispose(): void }>,
): void {
  if (typeof document === 'undefined') return;
  const c = document.createElement('canvas');
  c.width = 768;
  c.height = 112;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = 'rgba(245, 250, 255, 0.92)';
    ctx.fillRect(4, 4, c.width - 8, c.height - 8);
    ctx.strokeStyle = colorHex;
    ctx.lineWidth = 4;
    ctx.strokeRect(6, 6, c.width - 12, c.height - 12);
    ctx.fillStyle = colorHex;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 30px system-ui, -apple-system, sans-serif';
    ctx.fillText(text, c.width / 2, c.height / 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const geom = new THREE.PlaneGeometry(widthM, heightM);
  const mesh = new THREE.Mesh(geom, mat);
  mesh.position.copy(pos);
  mesh.quaternion.copy(quat);
  parent.add(mesh);
  disposables.push(tex, mat, geom);
}

function rockGeom(seed: number): THREE.BufferGeometry {
  const noise = new NoiseField(seed, 1.15, 3);
  const segs = 8;
  const rings = 5;
  const verts: number[] = [];
  const pt = (s: number, r: number) => {
    const a = ((s % segs) * Math.PI * 2) / segs;
    const f = -Math.PI * 0.5 + (r * Math.PI) / rings;
    const d = new THREE.Vector3(Math.cos(f) * Math.cos(a), Math.sin(f), Math.cos(f) * Math.sin(a));
    const v = d.clone().multiplyScalar(1 + noise.noise3D(d.x, d.y, d.z) * 0.65);
    v.y = Math.max(v.y * 0.7, -0.38);
    return v;
  };
  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < segs; s++) {
      const q = [pt(s, r), pt(s + 1, r), pt(s + 1, r + 1), pt(s, r + 1)];
      for (const k of [0, 1, 2, 0, 2, 3]) verts.push(q[k].x, q[k].y, q[k].z);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  g.computeVertexNormals();
  return g;
}

export function buildMagicianWorld(
  trainRoot: THREE.Group,
  elysiumWorld: THREE.Group,
  mats: MaterialLibrary,
  physics: PhysicsWorld,
  buttonTargets: ButtonTarget[],
  onCycleSpeed: () => string,
  onLightModeChanged: (mode: MagicianLightMode) => void,
): MagicianBuildResult {
  const disposables: Array<{ dispose(): void }> = [];
  const benches: BenchSpot[] = [];
  const rng = new SeededRng(20240517);

  const x = {
    slate: stdMat('#2f3640', 0.44, 0.42),
    alu: mats.brushedSteel,
    poly: stdMat('#e8ecf2', 0.36, 0.06),
    copper: stdMat('#b86f3e', 0.32, 0.74),
    plasma: stdMat('#6c8cff', 0.2, 0, 2.2),
    edsCyan: stdMat('#24dcff', 0.2, 0, 1.9),
    orange: stdMat('#dc6a26', 0.48, 0.08),
    yellow: stdMat('#e8b622', 0.42, 0.18),
    red: stdMat('#c4382c', 0.48, 0.05),
    blue: stdMat('#2c6ab8', 0.48, 0.08),
    medGreen: stdMat('#34ba76', 0.3, 0, 0.65),
    algae: stdMat('#2cd974', 0.25, 0, 0.95),
    window: stdMat('#6eaed8', 0.06, 0.25, 0, 0.32),
    wood: mats.warmWood,
    skin: stdMat('#dfb8a2', 0.75),
    suit: stdMat('#f0f3f7', 0.55, 0.04),
    visor: stdMat('#d8a43c', 0.15, 0.9),
    ctbTan: stdMat('#bfa582', 0.72),
    ctbBlue: stdMat('#3a6ea5', 0.72),
    mattress: stdMat('#edf2f7', 0.78),
    marsRock: stdMat('#924e30', 0.94),
    solar: mats.solarPanel,
    lamp: stdMat('#fff6e6', 0.25, 0, 1.55),
    screen: stdMat('#2898dc', 0.22, 0, 1.25),
    floorTile: stdMat('#dde2e8', 0.4, 0.04),
    bubble: stdMat('#b8ffd8', 0.2, 0, 1.1),
    bellows: mats.bellowsRubber,
  };
  for (const [kName, m] of Object.entries(x)) {
    if (kName !== 'alu' && kName !== 'wood' && kName !== 'solar' && kName !== 'bellows') {
      disposables.push(m);
    }
  }

  const ks = new MeshKit(physics);
  const ki = new MeshKit(physics);

  const addPerson = (k: MeshKit, origin: THREE.Vector3, q: THREE.Quaternion, suited = false, shirt: THREE.Material = x.blue) => {
    const bodyMat = suited ? x.suit : shirt;
    const w = suited ? 1.2 : 1.0;
    const tf = (v: THREE.Vector3) => v.clone().applyQuaternion(q).add(origin);
    for (const s of [-1, 1]) {
      k.bar(suited ? x.suit : x.slate, tf(new THREE.Vector3(s * 0.13 * w, 0, 0)), tf(new THREE.Vector3(s * 0.1 * w, 0.82, 0)), 0.085 * w, 6);
      k.bar(bodyMat, tf(new THREE.Vector3(s * 0.22 * w, 1.38, 0)), tf(new THREE.Vector3(s * 0.31 * w, 0.92, 0.04)), 0.06 * w, 6);
    }
    k.ball(bodyMat, tf(new THREE.Vector3(0, 1.13, 0)), new THREE.Vector3(0.22 * w, 0.36, 0.16 * w), 10, 6, q);
    const head = tf(new THREE.Vector3(0, 1.65, 0));
    k.ball(suited ? x.suit : x.skin, head, new THREE.Vector3(1, 1, 1).multiplyScalar(suited ? 0.2 : 0.145), 10, 6, q);
    if (suited) {
      k.ball(x.visor, head.clone().add(new THREE.Vector3(0, 0, 0.08).applyQuaternion(q)), new THREE.Vector3(0.14, 0.11, 0.12), 10, 5, q);
      k.box(x.slate, tf(new THREE.Vector3(0, 1.18, -0.25)), new THREE.Vector3(0.4, 0.56, 0.2), q, 0.05);
    }
  };

  const makeBtn = (parent: THREE.Object3D, name: string, pos: THREE.Vector3, q: THREE.Quaternion, mat: THREE.Material) => {
    const g = new THREE.BoxGeometry(0.28, 0.1, 0.18);
    const m = new THREE.Mesh(g, mat);
    m.name = name;
    m.position.copy(pos);
    m.quaternion.copy(q);
    parent.add(m);
    disposables.push(g);
    return m;
  };

  let plasmaEnabled = true;
  let edsPulseTimer = 0;
  let lightMode: MagicianLightMode = 0;
  const lightNames = ['Nominal Day', 'Warm Evening', 'Sleep Mode'];
  let lastSpeedLabel = 'MAGICIAN Nominal 1.00g';

  const cmdScreens: Array<{ c: HTMLCanvasElement; t: THREE.CanvasTexture }> = [];
  let ecgScreen: { c: HTMLCanvasElement; t: THREE.CanvasTexture } | null = null;
  const ergoFlywheel = new THREE.Group();
  const bubbleData: MagicianAnimatedRig['bubbleData'] = [];
  const bubbleMatrices: THREE.Matrix4[] = [];

  // 1. Build all 7 interconnected walkable modules with clean continuous zero-snag colliders
  for (let m = 0; m < MODULE_COUNT; m++) {
    const { position: o, quaternion: q } = moduleTransform(m);
    const at = (v: THREE.Vector3) => v.clone().applyQuaternion(q).add(o);
    const lie = q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI * 0.5));
    const backQ = q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI));

    // Outer 5.0 m OD white polyethylene radiation shell
    ks.lathe(x.poly, at(new THREE.Vector3(0, 1.5, 0)), [new THREE.Vector2(2.5, -4), new THREE.Vector2(2.5, 4)], 24, lie);
    for (const rz of [-3.85, -1.9, 0, 1.9, 3.85]) {
      ks.torus(x.alu, at(new THREE.Vector3(0, 1.5, rz)), 2.52, 0.09, 24, 5, lie);
    }
    const stripeMat = m === 6 ? x.orange : m === 0 ? x.blue : x.alu;
    ks.torus(stripeMat, at(new THREE.Vector3(0, 1.5, 0)), 2.54, 0.07, 24, 5, lie);

    // ONE continuous zero-snag floor slab + ceiling slab per module
    ks.box(x.floorTile, at(new THREE.Vector3(0, -0.14, 0)), new THREE.Vector3(HAB_W + 0.2, 0.28, MODULE_LEN + 0.1), q, 0, true);
    for (const sx of [-0.75, 0.75]) ks.box(x.slate, at(new THREE.Vector3(sx, 0.003, 0)), new THREE.Vector3(0.05, 0.006, MODULE_LEN - 0.1), q);
    ks.box(x.poly, at(new THREE.Vector3(0, HAB_H + 0.12, 0)), new THREE.Vector3(HAB_W + 0.2, 0.24, MODULE_LEN + 0.1), q, 0, true);
    for (const lz of [-2.2, 2.2]) ks.box(x.lamp, at(new THREE.Vector3(0, HAB_H - 0.03, lz)), new THREE.Vector3(1.1, 0.05, 2.4), q, 0.02);

    // Side walls with panoramic Elysium viewports (backed by 2 continuous zero-snag wall colliders)
    for (const side of [-1, 1]) {
      const wx = side * (HAB_W * 0.5 + 0.12);
      ks.collideBox(at(new THREE.Vector3(wx, HAB_H * 0.5, 0)), new THREE.Vector3(0.24, HAB_H + 0.1, MODULE_LEN), q);
      ks.box(x.poly, at(new THREE.Vector3(wx, 0.5, 0)), new THREE.Vector3(0.24, 1.0, MODULE_LEN), q);
      ks.box(x.poly, at(new THREE.Vector3(wx, 2.65, 0)), new THREE.Vector3(0.24, 0.7, MODULE_LEN), q);
      for (const pz of [-3.4, 0, 3.4]) ks.box(x.poly, at(new THREE.Vector3(wx, 1.65, pz)), new THREE.Vector3(0.24, 1.32, 1.2), q);
      for (const vz of [-1.7, 1.7]) {
        ks.box(x.slate, at(new THREE.Vector3(wx, 1.02, vz)), new THREE.Vector3(0.3, 0.08, 2.2), q);
        ks.box(x.slate, at(new THREE.Vector3(wx, 2.28, vz)), new THREE.Vector3(0.3, 0.08, 2.2), q);
        ks.box(x.window, at(new THREE.Vector3(wx, 1.65, vz)), new THREE.Vector3(0.06, 1.2, 2.15), q);
      }
    }

    // Overhead module placards (set proud at z = ±3.74 to prevent end-bulkhead z-fighting)
    makeSign(trainRoot, MODULE_NAMES[m], at(new THREE.Vector3(0, 2.62, -3.74)), q, 2.6, 0.36, '#1e4e78', disposables);
    makeSign(trainRoot, MODULE_NAMES[m], at(new THREE.Vector3(0, 2.62, 3.74)), backQ, 2.6, 0.36, '#1e4e78', disposables);

    // Solid outer cylindrical end-cap collars at both ends of every 5.0 m OD module
    for (const endZ of [-4.0, 4.0]) {
      ks.lathe(
        x.poly,
        at(new THREE.Vector3(0, 1.5, endZ)),
        [
          new THREE.Vector2(1.62, -0.09),
          new THREE.Vector2(2.52, -0.09),
          new THREE.Vector2(2.52, 0.09),
          new THREE.Vector2(1.62, 0.09),
          new THREE.Vector2(1.62, -0.09),
        ],
        24,
        lie,
      );
      // Pressurized interior end-bulkhead doorway frame on every inter-module end
      if ((endZ > 0 && m < MODULE_COUNT - 1) || (endZ < 0 && m > 0)) {
        for (const side of [-1, 1]) {
          ks.box(x.poly, at(new THREE.Vector3(side * 1.62, 1.58, endZ)), new THREE.Vector3(1.16, 3.24, 0.34), q, 0, true);
          ks.box(x.slate, at(new THREE.Vector3(side * 1.04, 1.16, endZ)), new THREE.Vector3(0.09, 2.36, 0.38), q);
        }
        ks.box(x.poly, at(new THREE.Vector3(0, 2.76, endZ)), new THREE.Vector3(HAB_W + 0.36, 0.88, 0.34), q, 0, true);
        ks.box(x.slate, at(new THREE.Vector3(0, 2.33, endZ)), new THREE.Vector3(2.18, 0.09, 0.38), q);
      }
    }

    // Underneath bogies + glowing Plasma Broom dust-clearing jets
    const wQ = q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI * 0.5));
    for (const bz of [-2.6, 2.6]) {
      ks.box(x.slate, at(new THREE.Vector3(0, -1.25, bz)), new THREE.Vector3(3.6, 0.36, 1.5), q, 0.06);
      for (const side of [-1, 1]) ks.cyl(x.alu, at(new THREE.Vector3(side * 1.45, -1.52, bz)), 0.34, 0.34, 0.22, 12, wQ);
      ks.box(x.copper, at(new THREE.Vector3(0, -1.55, bz)), new THREE.Vector3(0.45, 0.16, 0.9), q);
      ks.box(x.plasma, at(new THREE.Vector3(0, -1.62, bz - 0.52)), new THREE.Vector3(0.55, 0.06, 0.18), q);
    }

    // Unique interiors for all 7 modules + interactive consoles!
    if (m === 0) {
      // Module 01: COMMAND
      ki.box(x.poly, at(new THREE.Vector3(0, 0.48, -4)), new THREE.Vector3(HAB_W + 0.2, 0.96, 0.24), q, 0, true);
      ki.box(x.poly, at(new THREE.Vector3(0, 2.65, -4)), new THREE.Vector3(HAB_W + 0.2, 0.72, 0.24), q, 0, true);
      ki.box(x.window, at(new THREE.Vector3(0, 1.65, -4)), new THREE.Vector3(3.6, 1.35, 0.08), q, 0, true);
      for (const mx of [-1.1, 1.1]) ki.box(x.slate, at(new THREE.Vector3(mx, 1.65, -4)), new THREE.Vector3(0.14, 1.4, 0.22), q);
      ki.box(x.slate, at(new THREE.Vector3(0, 0.44, -2.55)), new THREE.Vector3(3.1, 0.88, 0.85), q, 0.05, true);

      // 3 live canvas-texture command screens
      for (const sx of [-1.02, 0, 1.02]) {
        if (typeof document !== 'undefined') {
          const c = document.createElement('canvas');
          c.width = 320;
          c.height = 160;
          const t = new THREE.CanvasTexture(c);
          t.colorSpace = THREE.SRGBColorSpace;
          const sm = new THREE.MeshBasicMaterial({ map: t, side: THREE.DoubleSide });
          const sg = new THREE.PlaneGeometry(0.88, 0.44);
          const smesh = new THREE.Mesh(sg, sm);
          smesh.position.copy(at(new THREE.Vector3(sx, 1.16, -2.85)));
          smesh.quaternion.copy(q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.25)));
          trainRoot.add(smesh);
          disposables.push(t, sm, sg);
          cmdScreens.push({ c, t });
        }
      }
      // Commander chair
      ki.cyl(x.alu, at(new THREE.Vector3(0, 0.22, -1.55)), 0.34, 0.12, 0.44, 12, q);
      ki.box(x.red, at(new THREE.Vector3(0, 0.5, -1.55)), new THREE.Vector3(0.62, 0.12, 0.62), q, 0.03);
      ki.box(x.red, at(new THREE.Vector3(0, 0.86, -1.26)), new THREE.Vector3(0.62, 0.68, 0.12), q, 0.03);
      const seatP = at(new THREE.Vector3(0, 0, -1.55));
      benches.push({
        seatLabel: 'Commander Station Chair',
        position: seatP,
        quaternion: q,
        sitOffset: new THREE.Vector3(0, 0.52, 0),
        getSeatGlobalPos: () => new THREE.Vector3(0, 0.52, 0).applyQuaternion(q).add(seatP),
        getInteractionPrompt: () => '[E] Sit on Commander Station Chair',
      });
      addPerson(ki, at(new THREE.Vector3(1.15, 0, 0.6)), q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 2.2)), false, x.blue);

      const thrBtn = makeBtn(trainRoot, 'MagicianThrottleBtn', at(new THREE.Vector3(-0.45, 0.93, -2.28)), q, mats.btnUpGlow);
      buttonTargets.push({
        node: thrBtn,
        label: '[E] MAGICIAN Throttle — Cycle Speed Preset (5.00 / 4.00 / 0.00 / 5.65 RPM)',
        toast: () => `Centrifuge speed set to ${lastSpeedLabel}`,
        callback: () => {
          lastSpeedLabel = onCycleSpeed();
        },
        maxDist: 4.0,
        minAlign: 0.15,
      });
      const broomBtn = makeBtn(trainRoot, 'PlasmaBroomBtn', at(new THREE.Vector3(0.45, 0.93, -2.28)), q, x.plasma);
      buttonTargets.push({
        node: broomBtn,
        label: () => `[E] Plasma Broom Dust-Clearing Jets: ${plasmaEnabled ? 'ON' : 'STANDBY'}`,
        toast: () => `Plasma Broom jets ${plasmaEnabled ? 'ENGAGED' : 'STANDBY'}`,
        callback: () => {
          plasmaEnabled = !plasmaEnabled;
          rig.plasmaEnabled = plasmaEnabled;
        },
        maxDist: 4.0,
        minAlign: 0.15,
      });
    } else if (m === 1) {
      // Module 02: GALLEY (Spawn)
      ki.box(x.wood, at(new THREE.Vector3(-1.05, 0.76, 0.2)), new THREE.Vector3(1.05, 0.08, 3.6), q, 0.02, true);
      for (const lz of [-1.2, 1.6]) ki.box(x.alu, at(new THREE.Vector3(-1.05, 0.37, lz)), new THREE.Vector3(0.75, 0.74, 0.12), q);
      for (const sz of [-1.0, 0.2, 1.4]) {
        ki.box(x.slate, at(new THREE.Vector3(-0.32, 0.44, sz)), new THREE.Vector3(0.42, 0.08, 0.48), q, 0.02);
        ki.cyl(x.alu, at(new THREE.Vector3(-0.32, 0.22, sz)), 0.18, 0.08, 0.44, 8, q);
      }
      const benchP = at(new THREE.Vector3(-0.32, 0, 0.2));
      benches.push({
        seatLabel: 'Galley Dining Bench',
        position: benchP,
        quaternion: q,
        sitOffset: new THREE.Vector3(0, 0.52, 0),
        getSeatGlobalPos: () => new THREE.Vector3(0, 0.52, 0).applyQuaternion(q).add(benchP),
        getInteractionPrompt: () => '[E] Sit on Galley Dining Bench',
      });
      ki.box(x.poly, at(new THREE.Vector3(1.45, 0.46, 0)), new THREE.Vector3(0.85, 0.92, 5.2), q, 0.03, true);
      ki.box(x.slate, at(new THREE.Vector3(1.45, 0.94, 0)), new THREE.Vector3(0.92, 0.06, 5.3), q, 0.02);
      const awpBtn = makeBtn(trainRoot, 'AWPWaterBtn', at(new THREE.Vector3(1.42, 1.28, -1.3)), q, x.medGreen);
      buttonTargets.push({
        node: awpBtn,
        label: '[E] Dispense Recycled AWP Water (98% Closed-Loop)',
        toast: 'AWP Dispenser: 250 mL potable water · 98% biological recovery loop',
        callback: () => {},
        maxDist: 3.8,
        minAlign: 0.2,
      });
    } else if (m === 2) {
      // Module 03: LIVING QUARTERS
      for (const side of [-1, 1]) {
        for (let i = 0; i < 3; i++) {
          const bz = -2.3 + i * 2.3;
          const bx = side * 1.32;
          ki.box(x.wood, at(new THREE.Vector3(bx, 0.28, bz)), new THREE.Vector3(1.18, 0.56, 1.98), q, 0.02, true);
          ki.box(x.mattress, at(new THREE.Vector3(bx, 0.62, bz)), new THREE.Vector3(1.1, 0.16, 1.9), q, 0.03);
          ki.box(x.blue, at(new THREE.Vector3(bx, 0.66, bz + 0.25)), new THREE.Vector3(1.12, 0.12, 1.3), q, 0.03);
          ki.box(x.wood, at(new THREE.Vector3(bx, 1.25, bz - 1.04)), new THREE.Vector3(1.2, 2.5, 0.08), q, 0.01);
          ki.box(x.lamp, at(new THREE.Vector3(bx, 1.45, bz - 0.85)), new THREE.Vector3(0.28, 0.06, 0.08), q);
        }
      }
      const lightBtn = makeBtn(trainRoot, 'MagicianLightBtn', at(new THREE.Vector3(0.55, 1.35, -3.5)), q, mats.accentAmber);
      buttonTargets.push({
        node: lightBtn,
        label: () => `[E] Cabin Lighting: ${lightNames[lightMode]} -> Next Mood`,
        toast: () => `Cabin lighting switched to ${lightNames[lightMode]}`,
        callback: () => {
          lightMode = ((lightMode + 1) % 3) as MagicianLightMode;
          rig.lightMode = lightMode;
          onLightModeChanged(lightMode);
        },
        maxDist: 3.8,
        minAlign: 0.2,
      });
    } else if (m === 3) {
      // Module 04: RECREATION / HYGIENE + animated spinning ergometer flywheel
      ki.box(x.slate, at(new THREE.Vector3(-1.15, 0.08, -1.4)), new THREE.Vector3(1.2, 0.16, 2.6), q, 0.02, true);
      ergoFlywheel.position.copy(at(new THREE.Vector3(-1.15, 0.65, -2.0)));
      ergoFlywheel.quaternion.copy(q);
      trainRoot.add(ergoFlywheel);
      const fk = new MeshKit(null);
      fk.cyl(x.red, new THREE.Vector3(0, 0, 0), 0.32, 0.32, 0.24, 16, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI * 0.5));
      fk.bar(x.alu, new THREE.Vector3(0, -0.32, 0), new THREE.Vector3(0, 0.32, 0), 0.04, 5);
      for (const fm of fk.commit(ergoFlywheel, 'ErgoWheel')) disposables.push(fm.geometry);

      ki.bar(x.alu, at(new THREE.Vector3(-1.15, 0.65, -2.0)), at(new THREE.Vector3(-1.15, 1.15, -1.2)), 0.06, 6);
      ki.box(x.slate, at(new THREE.Vector3(-1.15, 0.86, -0.75)), new THREE.Vector3(0.32, 0.1, 0.36), q, 0.03);
      ki.box(x.poly, at(new THREE.Vector3(1.25, 1.25, -1.6)), new THREE.Vector3(1.3, 2.5, 0.12), q, 0.02, true);
      ki.box(x.poly, at(new THREE.Vector3(1.25, 1.25, 0.4)), new THREE.Vector3(1.3, 2.5, 0.12), q, 0.02, true);
      ki.box(x.window, at(new THREE.Vector3(0.62, 1.25, -0.6)), new THREE.Vector3(0.06, 2.1, 1.85), q);
      ki.box(x.poly, at(new THREE.Vector3(1.38, 0.45, 2.0)), new THREE.Vector3(0.9, 0.9, 1.6), q, 0.03, true);
      ki.cyl(x.alu, at(new THREE.Vector3(1.38, 0.92, 1.8)), 0.22, 0.28, 0.12, 12, q);
    } else if (m === 4) {
      // Module 05: LABORATORY & MEDICAL + 4-column MABR rising bubbles + live ECG monitor
      ki.box(x.slate, at(new THREE.Vector3(-1.25, 0.45, -1.6)), new THREE.Vector3(1.0, 0.9, 2.2), q, 0.03, true);
      ki.box(x.window, at(new THREE.Vector3(-1.25, 1.32, -1.6)), new THREE.Vector3(0.9, 0.85, 2.0), q);
      ki.cyl(x.marsRock, at(new THREE.Vector3(-1.25, 1.05, -1.6)), 0.14, 0.14, 0.45, 10, lie);

      const specBtn = makeBtn(trainRoot, 'SpectrometerBtn', at(new THREE.Vector3(-0.75, 0.98, -1.6)), q, mats.accentCyan);
      buttonTargets.push({
        node: specBtn,
        label: '[E] Run Elysium Basalt Core Analysis',
        toast: 'Spectrometer: 49.2% SiO₂ · 18.4% FeO · 9.6% MgO · Trace Perchlorate 0.04%',
        callback: () => {},
        maxDist: 3.8,
        minAlign: 0.2,
      });

      for (let ci = 0; ci < 4; ci++) {
        const cz = -2.0 + ci * 0.78;
        const colBase = at(new THREE.Vector3(1.42, 0.3, cz));
        ki.cyl(x.algae, at(new THREE.Vector3(1.42, 1.25, cz)), 0.26, 0.26, 2.1, 14, q);
        ki.cyl(x.alu, at(new THREE.Vector3(1.42, 2.34, cz)), 0.29, 0.29, 0.14, 14, q);
        for (let b = 0; b < 16; b++) {
          const ang = rng.next() * Math.PI * 2;
          const bPos = colBase.clone().add(new THREE.Vector3(Math.cos(ang) * 0.21, 0.1, Math.sin(ang) * 0.21).applyQuaternion(q));
          const sc = rng.range(0.55, 1.25);
          bubbleData.push({ base: bPos, speed: rng.range(0.4, 0.9), phase: rng.next() * 2, scale: sc });
          bubbleMatrices.push(new THREE.Matrix4().compose(bPos, new THREE.Quaternion(), new THREE.Vector3(sc, sc, sc)));
        }
      }
      ki.box(x.slate, at(new THREE.Vector3(1.42, 0.16, -0.82)), new THREE.Vector3(0.9, 0.32, 3.2), q, 0.02, true);
      ki.box(x.poly, at(new THREE.Vector3(1.25, 0.38, 2.0)), new THREE.Vector3(1.0, 0.76, 2.2), q, 0.03, true);
      ki.box(x.mattress, at(new THREE.Vector3(1.25, 0.82, 2.0)), new THREE.Vector3(0.94, 0.14, 2.1), q, 0.03);

      if (typeof document !== 'undefined') {
        const c = document.createElement('canvas');
        c.width = 256;
        c.height = 128;
        const t = new THREE.CanvasTexture(c);
        t.colorSpace = THREE.SRGBColorSpace;
        const em = new THREE.MeshBasicMaterial({ map: t, side: THREE.DoubleSide });
        const eg = new THREE.PlaneGeometry(0.76, 0.42);
        const ecgMesh = new THREE.Mesh(eg, em);
        ecgMesh.position.copy(at(new THREE.Vector3(1.78, 1.48, 2.0)));
        ecgMesh.quaternion.copy(q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.PI * 0.5)));
        trainRoot.add(ecgMesh);
        disposables.push(t, em, eg);
        ecgScreen = { c, t };
      }
      addPerson(ki, at(new THREE.Vector3(-0.35, 0, -0.8)), q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -1.2)), false, x.suit);
    } else if (m === 5) {
      // Module 06: STORAGE & ECLSS (CTB bags pushed cleanly proud of rack face to eliminate z-fighting)
      ki.box(x.alu, at(new THREE.Vector3(-1.52, 1.3, 0)), new THREE.Vector3(0.72, 2.55, 5.4), q, 0.02, true);
      for (let tier = 0; tier < 3; tier++) {
        for (let col = 0; col < 4; col++) {
          ki.box((tier + col) % 2 === 0 ? x.ctbTan : x.ctbBlue, at(new THREE.Vector3(-1.26, 0.42 + tier * 0.8, -1.8 + col * 1.2)), new THREE.Vector3(0.68, 0.58, 0.96), q, 0.06);
        }
      }
      for (let ti = 0; ti < 4; ti++) {
        const tz = -2.1 + ti * 0.82;
        const tmat = ti < 2 ? x.blue : x.orange;
        ki.cyl(tmat, at(new THREE.Vector3(1.48, 1.05, tz)), 0.28, 0.28, 1.65, 12, q);
        ki.ball(tmat, at(new THREE.Vector3(1.48, 1.88, tz)), new THREE.Vector3(0.28, 0.28, 0.28), 10, 5, q);
      }
      const eclssBtn = makeBtn(trainRoot, 'ECLSSDiagBtn', at(new THREE.Vector3(1.05, 1.35, 1.8)), q, mats.accentAmber);
      buttonTargets.push({
        node: eclssBtn,
        label: '[E] Inspect ECLSS 9.4 psia · 28.5% O₂ Telemetry',
        toast: 'ECLSS Nominal: 64.8 kPa (9.4 psia) · 28.5% O₂ · CO₂ 0.21% · Temp 21.5°C',
        callback: () => {},
        maxDist: 3.8,
        minAlign: 0.2,
      });
    } else if (m === 6) {
      // Module 07: TRANSPORT & STAGED AIRLOCK (walkable center hatchway into aft EDS chamber!)
      for (const side of [-1, 1]) {
        ki.box(x.slate, at(new THREE.Vector3(side * 1.42, 1.5, 0.6)), new THREE.Vector3(1.28, HAB_H, 0.22), q, 0, true);
        ki.box(x.orange, at(new THREE.Vector3(side * 0.78, 1.10, 0.6)), new THREE.Vector3(0.10, 2.22, 0.28), q);
      }
      ki.box(x.slate, at(new THREE.Vector3(0, 2.60, 0.6)), new THREE.Vector3(HAB_W + 0.1, 0.80, 0.22), q, 0, true);
      ki.box(x.orange, at(new THREE.Vector3(0, 2.21, 0.6)), new THREE.Vector3(1.66, 0.10, 0.28), q);
      for (const side of [-1, 1]) {
        for (let si = 0; si < 2; si++) {
          addPerson(ki, at(new THREE.Vector3(side * 1.42, 0.05, -2.2 + si * 1.65)), q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -side * Math.PI * 0.5)), true);
        }
      }
      ki.box(x.bellows, at(new THREE.Vector3(0, 0.015, 2.25)), new THREE.Vector3(3.15, 0.03, 2.9), q);
      ki.box(x.edsCyan, at(new THREE.Vector3(0, 0.03, 2.25)), new THREE.Vector3(2.8, 0.04, 2.6), q);
      ki.box(x.poly, at(new THREE.Vector3(0, 1.5, 4.0)), new THREE.Vector3(HAB_W + 0.2, HAB_H + 0.2, 0.28), q, 0, true);
      ki.cyl(x.slate, at(new THREE.Vector3(0, 1.4, 3.84)), 1.05, 1.05, 0.26, 20, lie);
      ki.torus(x.yellow, at(new THREE.Vector3(0, 1.4, 3.74)), 0.88, 0.1, 20, 5, lie);
      ki.cyl(x.window, at(new THREE.Vector3(0, 1.4, 3.72)), 0.34, 0.34, 0.3, 18, lie);
      const edsBtn = makeBtn(trainRoot, 'AirlockEDSBtn', at(new THREE.Vector3(-0.95, 1.32, 0.42)), q, x.edsCyan);
      buttonTargets.push({
        node: edsBtn,
        label: '[E] Trigger Airlock EDS Dust-Clearing Cycle',
        toast: 'EDS Floor Grid Active: 94.2% Martian dust repelled!',
        callback: () => {
          edsPulseTimer = 1.8;
          rig.edsPulseTimer = edsPulseTimer;
        },
        maxDist: 4.0,
        minAlign: 0.2,
      });
    }

    // Watertight overlapping accordion bellows vestibule bridging m -> m+1
    if (m < MODULE_COUNT - 1) {
      const aMid = (moduleAngle(m) + moduleAngle(m + 1)) * 0.5;
      const qm = frameBasis(aMid, BANK_RAD);
      const om = new THREE.Vector3(Math.cos(aMid) * TRACK_RADIUS, TRACK_CENTER_Y, Math.sin(aMid) * TRACK_RADIUS);
      const atm = (v: THREE.Vector3) => v.clone().applyQuaternion(qm).add(om);
      const lieM = qm.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI * 0.5));
      const vLen = 2.80;
      ks.box(x.floorTile, atm(new THREE.Vector3(0, -0.14, 0)), new THREE.Vector3(2.38, 0.28, vLen), qm, 0, true);
      ks.box(x.bellows, atm(new THREE.Vector3(0, 0.004, 0)), new THREE.Vector3(2.28, 0.012, 1.45), qm);
      ks.box(x.slate, atm(new THREE.Vector3(0, 2.46, 0)), new THREE.Vector3(2.38, 0.26, vLen), qm, 0, true);
      for (const side of [-1, 1]) {
        ks.box(x.bellows, atm(new THREE.Vector3(side * 1.15, 1.24, 0)), new THREE.Vector3(0.24, 2.52, vLen), qm, 0, true);
      }
      // Full hull-diameter (r = 2.54..2.66 m, y = 1.50 m) corrugated outer accordion bellows sleeve.
      // Interior flat-wall corners sit at sqrt(2.0² + 1.5²) = 2.50 m, so 2.54 m mathematically guarantees zero wall clipping!
      ks.lathe(
        x.bellows,
        atm(new THREE.Vector3(0, 1.50, 0)),
        [
          new THREE.Vector2(2.54, -1.18),
          new THREE.Vector2(2.66, -0.92),
          new THREE.Vector2(2.54, -0.66),
          new THREE.Vector2(2.66, -0.40),
          new THREE.Vector2(2.54, -0.14),
          new THREE.Vector2(2.66, 0.14),
          new THREE.Vector2(2.54, 0.40),
          new THREE.Vector2(2.66, 0.66),
          new THREE.Vector2(2.54, 0.92),
          new THREE.Vector2(2.66, 1.18),
        ],
        24,
        lieM,
      );
      for (const rz of [-0.42, 0.42]) {
        ks.torus(x.orange, atm(new THREE.Vector3(0, 1.50, rz)), 2.66, 0.075, 24, 5, lieM);
      }
    }
  }

  const legacyShellMeshes = ks.commit(trainRoot, 'TrainShell');
  const legacyIntMeshes = ki.commit(trainRoot, 'TrainInterior');
  for (const m of legacyShellMeshes) disposables.push(m.geometry);
  for (const m of legacyIntMeshes) disposables.push(m.geometry);

  // Swap in the rational thick-walled Blender V2 MAGICIAN train GLB in browser runtime
  // (keeps 100% of Rapier zero-snag colliders, interactive consoles, screens & Vitest unchanged).
  if (typeof document !== 'undefined') {
    const loader = new GLTFLoader();
    void loader
      .loadAsync('./assets/models/magician_train.glb')
      .then((gltf) => {
        const model = gltf.scene;
        model.name = 'MagicianTrainBlenderV2';
        mats.applyToMeshTree(model);
        trainRoot.add(model);
        for (const m of legacyShellMeshes) m.visible = false;
        for (const m of legacyIntMeshes) m.visible = false;
      })
      .catch((err) => {
        console.warn('Could not load magician_train.glb, using procedural fallback:', err);
      });
  }

  const bGeom = new THREE.SphereGeometry(0.032, 6, 4);
  const mabrBubbles = new THREE.InstancedMesh(bGeom, x.bubble, bubbleMatrices.length);
  bubbleMatrices.forEach((m, i) => mabrBubbles.setMatrixAt(i, m));
  mabrBubbles.instanceMatrix.needsUpdate = true;
  trainRoot.add(mabrBubbles);
  disposables.push(bGeom);

  // 2. Elysium Planitia Terrain + Rocks
  const radii: number[] = [0, 18, 33.1, 44];
  let rad = 44;
  while (rad < 720) {
    rad = Math.min(rad + Math.max(5, rad * 0.065), 720);
    radii.push(rad);
  }
  const tSegs = 96;
  const tVerts: number[] = [];
  const tCols: number[] = [];
  const tUvs: number[] = [];
  for (let ri = 0; ri < radii.length - 1; ri++) {
    for (let si = 0; si < tSegs; si++) {
      const cs: [number, number][] = [[si, ri], [si, ri + 1], [si + 1, ri + 1], [si + 1, ri]];
      const q = cs.map(([cx, cy]) => {
        const a = ((cx % tSegs) * Math.PI * 2) / tSegs;
        const rr = radii[cy];
        return onGround(Math.cos(a) * rr, Math.sin(a) * rr);
      });
      const col = radii[ri] < 120 ? [0.72, 0.39, 0.24] : [0.64, 0.34, 0.21];
      for (const k of [0, 1, 2, 0, 2, 3]) {
        tVerts.push(q[k].x, q[k].y, q[k].z);
        tCols.push(col[0], col[1], col[2]);
        tUvs.push(q[k].x * 0.04, q[k].z * 0.04);
      }
    }
  }
  const tGeom = new THREE.BufferGeometry();
  tGeom.setAttribute('position', new THREE.Float32BufferAttribute(tVerts, 3));
  tGeom.setAttribute('color', new THREE.Float32BufferAttribute(tCols, 3));
  tGeom.setAttribute('uv', new THREE.Float32BufferAttribute(tUvs, 2));
  tGeom.computeVertexNormals();
  const tMesh = new THREE.Mesh(tGeom, mats.marsRegolith);
  tMesh.receiveShadow = true;
  elysiumWorld.add(tMesh);
  disposables.push(tGeom);

  for (let v = 0; v < 3; v++) {
    const rg = rockGeom(200 + v);
    const count = 160;
    const im = new THREE.InstancedMesh(rg, x.marsRock, count);
    let placed = 0;
    while (placed < count) {
      const a = rng.next() * Math.PI * 2;
      const rr = 42 + Math.pow(rng.next(), 1.5) * 310;
      const px = Math.cos(a) * rr;
      const pz = Math.sin(a) * rr;
      if (px > 30 && px < 115 && Math.abs(pz) < 60 && rng.next() < 0.85) continue;
      const s = 0.2 + Math.pow(rng.next(), 3.6) * 2.1;
      im.setMatrixAt(placed, new THREE.Matrix4().compose(onGround(px, pz, s * 0.14), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rng.next() * Math.PI * 2), new THREE.Vector3(s, s, s)));
      placed++;
    }
    im.instanceMatrix.needsUpdate = true;
    elysiumWorld.add(im);
    disposables.push(rg);
  }

  // 3. Circular 16-Pylon Banked Track + Twin 65 m Untwisting Ramps
  const kt = new MeshKit(null);
  const segs = 96;
  for (let si = 0; si < segs; si++) {
    const a0 = (si * Math.PI * 2) / segs;
    const a1 = ((si + 1) * Math.PI * 2) / segs;
    const q0 = frameBasis(a0, BANK_RAD);
    const q1 = frameBasis(a1, BANK_RAD);
    const c0 = new THREE.Vector3(Math.cos(a0) * TRACK_RADIUS, TRACK_CENTER_Y, Math.sin(a0) * TRACK_RADIUS);
    const c1 = new THREE.Vector3(Math.cos(a1) * TRACK_RADIUS, TRACK_CENTER_Y, Math.sin(a1) * TRACK_RADIUS);
    for (const side of [-1, 1]) {
      kt.bar(x.alu, c0.clone().add(new THREE.Vector3(side * 1.45, -1.82, 0).applyQuaternion(q0)), c1.clone().add(new THREE.Vector3(side * 1.45, -1.82, 0).applyQuaternion(q1)), 0.16, 6);
    }
    kt.bar(x.copper, c0.clone().add(new THREE.Vector3(0, -1.72, 0).applyQuaternion(q0)), c1.clone().add(new THREE.Vector3(0, -1.72, 0).applyQuaternion(q1)), 0.1, 6);
    kt.bar(x.slate, c0.clone().add(new THREE.Vector3(0, -2.25, 0).applyQuaternion(q0)), c1.clone().add(new THREE.Vector3(0, -2.25, 0).applyQuaternion(q1)), 0.34, 6);
    if (si % 2 === 0) kt.bar(x.alu, c0.clone().add(new THREE.Vector3(-1.45, -1.82, 0).applyQuaternion(q0)), c0.clone().add(new THREE.Vector3(1.45, -1.82, 0).applyQuaternion(q0)), 0.11, 5);
  }
  for (let pi = 0; pi < 16; pi++) {
    const a = (pi * Math.PI * 2) / 16;
    const qp = frameBasis(a, BANK_RAD);
    const topPt = new THREE.Vector3(Math.cos(a) * TRACK_RADIUS, TRACK_CENTER_Y, Math.sin(a) * TRACK_RADIUS).add(new THREE.Vector3(0, -2.25, 0).applyQuaternion(qp));
    const foot = new THREE.Vector3(topPt.x, 0, topPt.z);
    const out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    kt.bar(x.alu, foot, topPt, 0.24, 8);
    kt.bar(x.alu, foot.clone().addScaledVector(out, 3.8), topPt, 0.18, 6);
    kt.cyl(x.slate, foot.clone().add(new THREE.Vector3(0, 0.25, 0)), 0.95, 0.8, 0.5, 10);
  }
  // Twin 65 m untwisting ramps to Stationary Platform
  for (const sideZ of [-1, 1]) {
    const steps = 20;
    let prevC = new THREE.Vector3();
    let prevQ = new THREE.Quaternion();
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const bank = BANK_RAD * (1 - t * t * (3 - 2 * t));
      const startA = Math.PI + sideZ * 0.42;
      const pS = new THREE.Vector3(Math.cos(startA) * TRACK_RADIUS, TRACK_CENTER_Y - 1.85, Math.sin(startA) * TRACK_RADIUS);
      const pE = new THREE.Vector3(-76, 1.4, sideZ * 6.5);
      const pC = new THREE.Vector3(-56, 2.2, sideZ * 22);
      const omt = 1 - t;
      const c = pS.clone().multiplyScalar(omt * omt).addScaledVector(pC, 2 * omt * t).addScaledVector(pE, t * t);
      const tang = pC.clone().sub(pS).multiplyScalar(2 * omt).addScaledVector(pE.clone().sub(pC), 2 * t).normalize();
      const rFlat = new THREE.Vector3(-tang.z, 0, tang.x).normalize().multiplyScalar(sideZ);
      const right = rFlat.clone().multiplyScalar(Math.cos(bank)).add(new THREE.Vector3(0, Math.sin(bank), 0)).normalize();
      const up = rFlat.clone().multiplyScalar(-Math.sin(bank)).add(new THREE.Vector3(0, Math.cos(bank), 0)).normalize();
      const qr = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, tang.clone().negate()));
      if (i > 0) {
        for (const rs of [-1, 1]) kt.bar(x.alu, prevC.clone().add(new THREE.Vector3(rs * 1.45, 0, 0).applyQuaternion(prevQ)), c.clone().add(new THREE.Vector3(rs * 1.45, 0, 0).applyQuaternion(qr)), 0.14, 5);
        kt.bar(x.slate, prevC.clone().add(new THREE.Vector3(0, -0.35, 0).applyQuaternion(prevQ)), c.clone().add(new THREE.Vector3(0, -0.35, 0).applyQuaternion(qr)), 0.24, 5);
        if (i % 3 === 0) kt.bar(x.alu, new THREE.Vector3(c.x, 0, c.z), c.clone().add(new THREE.Vector3(0, -0.35, 0).applyQuaternion(qr)), 0.16, 6);
      }
      prevC = c;
      prevQ = qr;
    }
  }
  for (const m of kt.commit(elysiumWorld, 'TrackAndRamps')) disposables.push(m.geometry);

  // 4. Surface Operations (Stationary Platform, 7 KRUSTY Reactors, Solar Array, Cargo Rocket, Comms Dish, EVA crew)
  const ko = new MeshKit(null);
  const plat = new THREE.Vector3(-86, 0, 0);
  ko.box(x.slate, plat.clone().add(new THREE.Vector3(0, 0.7, 0)), new THREE.Vector3(24, 1.4, 22), undefined, 0.12);
  ko.box(x.poly, plat.clone().add(new THREE.Vector3(-5, 3.8, -5)), new THREE.Vector3(11, 4.8, 8.5), undefined, 0.25);
  ko.box(x.orange, plat.clone().add(new THREE.Vector3(-5, 3.8, -0.7)), new THREE.Vector3(3.2, 2.8, 0.3), undefined, 0.06);
  ko.box(x.poly, plat.clone().add(new THREE.Vector3(-5, 3.2, 5.2)), new THREE.Vector3(10, 3.8, 7.6), undefined, 0.2);

  for (let i = 0; i < 7; i++) {
    const p = onGround(58 + (i % 4) * 11.5, -46 + Math.floor(i / 4) * 14);
    ko.cyl(x.slate, p.clone().add(new THREE.Vector3(0, 1.2, 0)), 1.35, 1.15, 2.4, 12);
    ko.cyl(x.alu, p.clone().add(new THREE.Vector3(0, 3.9, 0)), 0.35, 0.45, 3.4, 8);
    ko.lathe(x.poly, p.clone().add(new THREE.Vector3(0, 5.4, 0)), [new THREE.Vector2(0, 0), new THREE.Vector2(3.8, 0.45), new THREE.Vector2(3.8, 0.62), new THREE.Vector2(0, 0.25)], 18);
  }
  const sTilt = new THREE.Quaternion().setFromEuler(new THREE.Euler(THREE.MathUtils.degToRad(28), THREE.MathUtils.degToRad(-16), 0));
  for (let sx = 0; sx < 4; sx++) {
    for (let sz = 0; sz < 3; sz++) {
      const sp = onGround(56 + sx * 7.8, 22 + sz * 5.6);
      ko.bar(x.slate, sp, sp.clone().add(new THREE.Vector3(0, 1.8, 0)), 0.12, 5);
      ko.box(x.solar, sp.clone().add(new THREE.Vector3(0, 1.9, 0)), new THREE.Vector3(5.6, 0.1, 2.8), sTilt, 0.02);
    }
  }
  const rp = onGround(-18, -82);
  ko.cyl(x.slate, rp.clone().add(new THREE.Vector3(0, 0.25, 0)), 12, 11, 0.5, 16);
  ko.lathe(x.poly, rp.clone().add(new THREE.Vector3(0, 3.2, 0)), [new THREE.Vector2(3.2, 0), new THREE.Vector2(3.2, 11), new THREE.Vector2(2.4, 14.5), new THREE.Vector2(0, 16.5)], 18);
  ko.torus(x.orange, rp.clone().add(new THREE.Vector3(0, 11, 0)), 3.22, 0.22, 22, 5);
  for (let li = 0; li < 4; li++) {
    const a = Math.PI * 0.25 + li * Math.PI * 0.5;
    ko.bar(x.alu, rp.clone().add(new THREE.Vector3(Math.cos(a) * 3.1, 4.8, Math.sin(a) * 3.1)), rp.clone().add(new THREE.Vector3(Math.cos(a) * 6.0, 0.4, Math.sin(a) * 6.0)), 0.2, 6);
  }
  for (const [ax, az] of [[-74, -4], [-72, 2], [20, -49], [-12, -72]]) {
    addPerson(ko, onGround(ax, az), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rng.next() * Math.PI * 2), true);
  }
  const dp = onGround(18, -56);
  ko.truss(x.alu, dp, dp.clone().add(new THREE.Vector3(0, 5.2, 0)), 1.1, 4, 0.07);
  for (const m of ko.commit(elysiumWorld, 'SurfaceOps')) disposables.push(m.geometry);

  const commsDish = new THREE.Group();
  commsDish.position.copy(dp).add(new THREE.Vector3(0, 5.5, 0));
  elysiumWorld.add(commsDish);
  const dk = new MeshKit(null);
  dk.lathe(x.poly, new THREE.Vector3(0, 0, 0), [new THREE.Vector2(0, 0), new THREE.Vector2(3.6, 1.2), new THREE.Vector2(3.6, 1.32), new THREE.Vector2(0, 0.14)], 20, new THREE.Quaternion().setFromEuler(new THREE.Euler(0.6, 0.4, 0.2)));
  for (const m of dk.commit(commsDish, 'ElysiumDish')) disposables.push(m.geometry);

  // Drifting warm Elysium dust motes
  const dustCount = 160;
  const dustBasePos = new Float32Array(dustCount * 3);
  const dustPos = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++) {
    const a = rng.next() * Math.PI * 2;
    const rr = Math.sqrt(rng.next()) * 90;
    const y = rng.range(1, 22);
    dustBasePos[i * 3] = Math.cos(a) * rr;
    dustBasePos[i * 3 + 1] = y;
    dustBasePos[i * 3 + 2] = Math.sin(a) * rr;
    dustPos[i * 3] = dustBasePos[i * 3];
    dustPos[i * 3 + 1] = y;
    dustPos[i * 3 + 2] = dustBasePos[i * 3 + 2];
  }
  const dustGeom = new THREE.BufferGeometry();
  dustGeom.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dustMat = new THREE.PointsMaterial({ color: '#e6a37a', size: 0.7, transparent: true, opacity: 0.36, depthWrite: false });
  const dustPoints = new THREE.Points(dustGeom, dustMat);
  elysiumWorld.add(dustPoints);
  disposables.push(dustGeom, dustMat);

  const updateDisplays = (timeSec: number, rpm: number, gEff: number, bankDeg: number, azimuthDeg: number) => {
    if (cmdScreens.length >= 3) {
      // Screen 0: Centrifuge Dynamics
      const ctx0 = cmdScreens[0].c.getContext('2d');
      if (ctx0) {
        ctx0.fillStyle = '#08121e';
        ctx0.fillRect(0, 0, 320, 160);
        ctx0.strokeStyle = '#38b6ff';
        ctx0.lineWidth = 4;
        ctx0.strokeRect(4, 4, 312, 152);
        ctx0.fillStyle = '#8ae8ff';
        ctx0.font = 'bold 18px system-ui, sans-serif';
        ctx0.fillText('CENTRIFUGE STATUS', 18, 30);
        ctx0.fillStyle = '#eaf6ff';
        ctx0.font = 'bold 34px ui-monospace, Consolas, monospace';
        ctx0.fillText(`${gEff.toFixed(3)} g`, 18, 76);
        ctx0.fillStyle = '#ffbd5c';
        ctx0.font = '600 20px ui-monospace, Consolas, monospace';
        ctx0.fillText(`${rpm.toFixed(2)} RPM · ${bankDeg.toFixed(1)}°`, 18, 114);
        ctx0.fillStyle = '#48ffbe';
        ctx0.fillText(`AZ ${String(Math.round(azimuthDeg)).padStart(3, '0')}°`, 18, 142);
        cmdScreens[0].t.needsUpdate = true;
      }
      // Screen 1: Power & 7-Module Train
      const ctx1 = cmdScreens[1].c.getContext('2d');
      if (ctx1) {
        ctx1.fillStyle = '#08121e';
        ctx1.fillRect(0, 0, 320, 160);
        ctx1.strokeStyle = '#48ffbe';
        ctx1.lineWidth = 4;
        ctx1.strokeRect(4, 4, 312, 152);
        ctx1.fillStyle = '#48ffbe';
        ctx1.font = 'bold 18px system-ui, sans-serif';
        ctx1.fillText('KRUSTY POWER GRID', 18, 30);
        ctx1.fillStyle = '#eef8ff';
        ctx1.font = 'bold 28px ui-monospace, Consolas, monospace';
        ctx1.fillText('70 kW + 20 kW PV', 18, 74);
        ctx1.fillStyle = '#8ae8ff';
        ctx1.font = '18px ui-monospace, Consolas, monospace';
        ctx1.fillText('7 MODULES NOMINAL', 18, 108);
        ctx1.fillText(plasmaEnabled ? 'PLASMA BROOM: ON' : 'PLASMA BROOM: STBY', 18, 138);
        cmdScreens[1].t.needsUpdate = true;
      }
      // Screen 2: Earth-Mars Comms
      const ctx2 = cmdScreens[2].c.getContext('2d');
      if (ctx2) {
        ctx2.fillStyle = '#08121e';
        ctx2.fillRect(0, 0, 320, 160);
        ctx2.strokeStyle = '#ff9e2c';
        ctx2.lineWidth = 4;
        ctx2.strokeRect(4, 4, 312, 152);
        ctx2.fillStyle = '#ffbd5c';
        ctx2.font = 'bold 18px system-ui, sans-serif';
        ctx2.fillText('EARTH-MARS LINK', 18, 30);
        ctx2.fillStyle = '#eef8ff';
        ctx2.font = 'bold 28px ui-monospace, Consolas, monospace';
        ctx2.fillText('300 Mbps DSN', 18, 76);
        ctx2.fillStyle = '#9fc0dc';
        ctx2.font = '18px ui-monospace, Consolas, monospace';
        ctx2.fillText('10 Tb/day UPLINK', 18, 110);
        ctx2.fillText('9.4 psia · 28.5% O₂', 18, 140);
        cmdScreens[2].t.needsUpdate = true;
      }
    }
    if (ecgScreen) {
      const ctx = ecgScreen.c.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#071412';
        ctx.fillRect(0, 0, 256, 128);
        ctx.strokeStyle = '#34d68c';
        ctx.lineWidth = 3;
        ctx.strokeRect(3, 3, 250, 122);
        ctx.fillStyle = '#34d68c';
        ctx.font = 'bold 16px ui-monospace, Consolas, monospace';
        ctx.fillText('ECG · 68 BPM · 99%', 14, 24);
        ctx.beginPath();
        for (let px = 12; px < 244; px += 3) {
          const ph = ((px * 0.065) - timeSec * 2.2) % 1;
          const p = ph < 0 ? ph + 1 : ph;
          let y = 76;
          if (p > 0.42 && p < 0.48) y = 42;
          else if (p >= 0.48 && p < 0.54) y = 104;
          else if (p >= 0.54 && p < 0.62) y = 62;
          if (px === 12) ctx.moveTo(px, y);
          else ctx.lineTo(px, y);
        }
        ctx.stroke();
        ecgScreen.t.needsUpdate = true;
      }
    }
  };
  updateDisplays(0, 5.0, 1.0, 67.7, 0);

  const rig: MagicianAnimatedRig = {
    ergoFlywheel,
    mabrBubbles,
    bubbleData,
    plasmaMat: x.plasma,
    edsMat: x.edsCyan,
    commsDish,
    dustPoints,
    dustBasePos,
    plasmaEnabled,
    edsPulseTimer: 0,
    get lightMode() {
      return lightMode;
    },
    updateDisplays,
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };

  return { benches, rig };
}
