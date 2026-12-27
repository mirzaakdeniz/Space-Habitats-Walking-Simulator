import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { MeshKit } from '../../core/meshKit';
import { SeededRng } from '../../core/noise';
import type { PhysicsWorld } from '../../core/physics';
import type { BenchSpot, ButtonTarget } from '../../core/types';
import type { MaterialLibrary } from '../../world/materials';

export const WAGON_WIDTH = 8.0;
export const WAGON_LENGTH = 34.0;
export const WAGON_HALF_W = 4.0;
export const WAGON_HALF_L = 17.0;
export const WAGON_WALL_THICK = 0.32;
export const WAGON_CEIL_Y = 3.55;

export type CabinLightMode = 0 | 1 | 2; // 0: Bright Day, 1: Warm Sunset, 2: Night Observatory

export interface WagonAnimatedRig {
  updateCockpitScreens(
    speedKmh: number,
    rpm: number,
    gEff: number,
    bankDeg: number,
    trackDeg: number,
    laps: number,
  ): void;
  cabinLightMode: CabinLightMode;
  cabinLightLabel(): string;
  triggerBogiePulse(): void;
  diagPulseTimer: number;
  dispose(): void;
}

export interface WagonBuildResult {
  benches: BenchSpot[];
  wagonBody: RAPIER.RigidBody;
  rig: WagonAnimatedRig;
}

function leafClumpGeom(leaves: number, radius: number, leaf: number, seed: number): THREE.BufferGeometry {
  const rng = new SeededRng(seed);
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
    for (const k of [0, 1, 2, 0, 2, 3]) {
      verts.push(pts[k].x, pts[k].y, pts[k].z);
      norms.push(n.x, n.y, n.z);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(norms, 3));
  return g;
}

function makeSign(
  parent: THREE.Object3D,
  lines: string[],
  pos: THREE.Vector3,
  rot: THREE.Euler,
  widthM: number,
  heightM: number,
  colorHex: string,
  disposables: Array<{ dispose(): void }>,
): void {
  if (typeof document === 'undefined') return;
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = lines.length > 1 ? 160 : 100;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.90)';
    ctx.fillRect(4, 4, canvas.width - 8, canvas.height - 8);
    ctx.strokeStyle = colorHex;
    ctx.lineWidth = 4;
    ctx.strokeRect(6, 6, canvas.width - 12, canvas.height - 12);
    ctx.fillStyle = colorHex;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = lines.length > 1 ? 'bold 32px system-ui, -apple-system, sans-serif' : 'bold 24px system-ui, -apple-system, sans-serif';
    if (lines.length > 1) {
      ctx.fillText(lines[0], canvas.width / 2, 54);
      ctx.font = '600 26px system-ui, -apple-system, sans-serif';
      ctx.fillText(lines[1], canvas.width / 2, 110);
    } else {
      ctx.fillText(lines[0], canvas.width / 2, canvas.height / 2);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide });
  const geom = new THREE.PlaneGeometry(widthM, heightM);
  const mesh = new THREE.Mesh(geom, mat);
  mesh.position.copy(pos);
  mesh.rotation.copy(rot);
  parent.add(mesh);
  disposables.push(tex, mat, geom);
}

export function buildMaglevWagon(
  wagonPivot: THREE.Group,
  bogieFrame: THREE.Group,
  mats: MaterialLibrary,
  physics: PhysicsWorld,
  buttonTargets: ButtonTarget[],
  onCycleSpeed: () => string,
  onCabinLightChanged: (mode: CabinLightMode) => void,
  onGetEffG: () => number,
): WagonBuildResult {
  const disposables: Array<{ dispose(): void }> = [];
  const benches: BenchSpot[] = [];

  // Kinematic rigid body matching wagonPivot position & rotation so tilting rotates ALL cabin colliders!
  const wagonBody = physics.createKinematicBody(wagonPivot.position, wagonPivot.quaternion);
  const addSolid = (
    k: MeshKit,
    mat: THREE.Material,
    center: THREE.Vector3,
    size: THREE.Vector3,
    quat?: THREE.Quaternion,
    bevel = 0,
  ) => {
    k.box(mat, center, size, quat, bevel, false);
    if (!quat) {
      physics.addBoxCollider(wagonBody, size, center);
    }
  };

  const k = new MeshKit(null);

  // 1. Visual floor slab with glass viewport cutout — backed by ONE continuous zero-snag collider!
  k.box(mats.floorPorcelain, new THREE.Vector3(0, -0.14, -15.3), new THREE.Vector3(WAGON_WIDTH + 0.64, 0.28, 3.4));
  k.box(mats.floorPorcelain, new THREE.Vector3(0, -0.14, 3.3), new THREE.Vector3(WAGON_WIDTH + 0.64, 0.28, 27.4));
  k.box(mats.floorPorcelain, new THREE.Vector3(-2.76, -0.14, -12.0), new THREE.Vector3(3.12, 0.28, 3.2));
  k.box(mats.floorPorcelain, new THREE.Vector3(2.76, -0.14, -12.0), new THREE.Vector3(3.12, 0.28, 3.2));
  k.box(mats.floorGrateGlass, new THREE.Vector3(0, -0.05, -12.0), new THREE.Vector3(2.4, 0.08, 3.2));
  // Single seamless floor collider prevents getting caught on glass viewport edge at 67.7° bank!
  physics.addBoxCollider(wagonBody, new THREE.Vector3(WAGON_WIDTH + 0.64, 0.28, WAGON_LENGTH), new THREE.Vector3(0, -0.14, 0));
  for (const sx of [-1.24, 1.24]) k.box(mats.silverTrim, new THREE.Vector3(sx, -0.02, -12.0), new THREE.Vector3(0.12, 0.12, 3.34));
  for (const sz of [-13.64, -10.36]) k.box(mats.silverTrim, new THREE.Vector3(0, -0.02, sz), new THREE.Vector3(2.6, 0.12, 0.12));
  k.box(mats.silverTrim, new THREE.Vector3(0, -0.04, -12.0), new THREE.Vector3(2.4, 0.06, 0.08));

  for (const rx of [-0.95, 0.95]) k.box(mats.darkCharcoal, new THREE.Vector3(rx, 0.004, 3.0), new THREE.Vector3(0.07, 0.012, 26.8));
  k.box(mats.warmWood, new THREE.Vector3(-2.55, 0.005, -3.2), new THREE.Vector3(2.55, 0.014, 10.6));
  k.box(mats.warmWood, new THREE.Vector3(2.55, 0.005, 7.5), new THREE.Vector3(2.85, 0.014, 5.4));

  // 2. Side walls with 7 panoramic 4-sided recessed window bays on BOTH sides
  const bayLen = 4.4;
  const ribW = 0.56;
  const winLen = bayLen - ribW;
  const winY0 = 0.92;
  const winY1 = 2.88;
  const winH = winY1 - winY0;
  for (const side of [-1, 1]) {
    const wx = side * (WAGON_HALF_W + WAGON_WALL_THICK * 0.5);
    const inX = side * WAGON_HALF_W;
    // One continuous zero-snag side-wall slab collider per side
    physics.addBoxCollider(wagonBody, new THREE.Vector3(WAGON_WALL_THICK, WAGON_CEIL_Y + 0.2, WAGON_LENGTH), new THREE.Vector3(wx, WAGON_CEIL_Y * 0.5, 0));
    k.box(mats.wallPanelClean, new THREE.Vector3(wx, winY0 * 0.5, 0), new THREE.Vector3(WAGON_WALL_THICK, winY0, WAGON_LENGTH));
    k.box(mats.wallPanelClean, new THREE.Vector3(wx, (WAGON_CEIL_Y + winY1) * 0.5, 0), new THREE.Vector3(WAGON_WALL_THICK, WAGON_CEIL_Y - winY1, WAGON_LENGTH));
    k.box(mats.darkCharcoal, new THREE.Vector3(inX - side * 0.03, 0.07, 0), new THREE.Vector3(0.06, 0.14, WAGON_LENGTH - 0.6));
    k.box(mats.silverTrim, new THREE.Vector3(inX - side * 0.12, 1.02, 0), new THREE.Vector3(0.06, 0.06, WAGON_LENGTH - 4.0));
    for (let ri = 0; ri < 8; ri++) {
      const rz = -15.4 + ri * bayLen;
      k.box(mats.bulkheadPlate, new THREE.Vector3(wx, (winY0 + winY1) * 0.5, rz), new THREE.Vector3(WAGON_WALL_THICK + 0.08, winH + 0.06, ribW), undefined, 0.02);
    }
    k.box(mats.bulkheadPlate, new THREE.Vector3(wx, (winY0 + winY1) * 0.5, -16.32), new THREE.Vector3(WAGON_WALL_THICK, winH, 1.35));
    k.box(mats.bulkheadPlate, new THREE.Vector3(wx, (winY0 + winY1) * 0.5, 16.32), new THREE.Vector3(WAGON_WALL_THICK, winH, 1.35));
    for (let bi = 0; bi < 7; bi++) {
      const bz = -13.2 + bi * bayLen;
      const by = (winY0 + winY1) * 0.5;
      k.box(mats.darkCharcoal, new THREE.Vector3(wx, winY0 + 0.04, bz), new THREE.Vector3(WAGON_WALL_THICK + 0.04, 0.08, winLen));
      k.box(mats.darkCharcoal, new THREE.Vector3(wx, winY1 - 0.04, bz), new THREE.Vector3(WAGON_WALL_THICK + 0.04, 0.08, winLen));
      for (const js of [-1, 1]) k.box(mats.darkCharcoal, new THREE.Vector3(wx, by, bz + js * (winLen * 0.5 - 0.04)), new THREE.Vector3(WAGON_WALL_THICK + 0.04, winH, 0.08));
      k.box(mats.glassWindow, new THREE.Vector3(wx, by, bz), new THREE.Vector3(0.05, winH - 0.14, winLen - 0.14));
    }
  }

  // 3. Ceiling & continuous 2.65 m glass skylight spine
  for (const side of [-1, 1]) {
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -side * 0.12);
    k.box(mats.bulkheadPlate, new THREE.Vector3(side * 2.82, 3.68, 0), new THREE.Vector3(3.05, 0.24, WAGON_LENGTH + 0.2), q);
    for (let ci = 0; ci < 6; ci++) {
      k.box(mats.ceilingPanel, new THREE.Vector3(side * 2.38, 3.5, -12.5 + ci * 5), new THREE.Vector3(0.62, 0.05, 3.4));
    }
    addSolid(k, mats.darkCharcoal, new THREE.Vector3(side * 1.32, 3.78, 0), new THREE.Vector3(0.16, 0.2, WAGON_LENGTH - 1.2));
  }
  addSolid(k, mats.glassWindow, new THREE.Vector3(0, 3.84, 0), new THREE.Vector3(2.65, 0.07, WAGON_LENGTH - 2.0));
  physics.addBoxCollider(wagonBody, new THREE.Vector3(WAGON_WIDTH + 0.6, 0.25, WAGON_LENGTH + 0.2), new THREE.Vector3(0, 3.72, 0));
  for (let ri = 0; ri < 8; ri++) k.box(mats.bulkheadPlate, new THREE.Vector3(0, 3.77, -15.4 + ri * 4.4), new THREE.Vector3(2.85, 0.18, 0.28));

  // 4. Bow Cockpit & 3 LIVE Canvas-Texture Displays
  addSolid(k, mats.wallPanelClean, new THREE.Vector3(0, 0.46, -WAGON_HALF_L), new THREE.Vector3(WAGON_WIDTH + 0.64, 0.92, 0.34));
  addSolid(k, mats.wallPanelClean, new THREE.Vector3(0, 3.36, -WAGON_HALF_L), new THREE.Vector3(WAGON_WIDTH + 0.64, 0.98, 0.34));
  k.box(mats.glassWindow, new THREE.Vector3(0, 1.9, -WAGON_HALF_L), new THREE.Vector3(3.6, 1.94, 0.06));
  k.box(mats.glassWindow, new THREE.Vector3(-2.98, 1.9, -WAGON_HALF_L), new THREE.Vector3(2.05, 1.94, 0.06));
  k.box(mats.glassWindow, new THREE.Vector3(2.98, 1.9, -WAGON_HALF_L), new THREE.Vector3(2.05, 1.94, 0.06));
  physics.addBoxCollider(wagonBody, new THREE.Vector3(WAGON_WIDTH + 0.6, 2.05, 0.2), new THREE.Vector3(0, 1.9, -WAGON_HALF_L));
  for (const mx of [-1.88, 1.88]) addSolid(k, mats.darkCharcoal, new THREE.Vector3(mx, 1.9, -WAGON_HALF_L), new THREE.Vector3(0.22, 2.04, 0.34));

  addSolid(k, mats.bulkheadPlate, new THREE.Vector3(0, 0.43, -15.4), new THREE.Vector3(4.6, 0.86, 1.05), undefined, 0.06);
  k.box(mats.darkCharcoal, new THREE.Vector3(0, 0.89, -15.4), new THREE.Vector3(4.75, 0.08, 1.15), undefined, 0.02);
  k.box(mats.warmWood, new THREE.Vector3(0, 0.95, -14.95), new THREE.Vector3(4.6, 0.06, 0.24), undefined, 0.02);

  // Live cockpit canvas displays
  const screenCanvases: Array<{ c: HTMLCanvasElement; t: THREE.CanvasTexture }> = [];
  for (const sx of [-1.35, 0, 1.35]) {
    if (typeof document !== 'undefined') {
      const c = document.createElement('canvas');
      c.width = 384;
      c.height = 192;
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      const sm = new THREE.MeshBasicMaterial({ map: t, side: THREE.DoubleSide });
      const sg = new THREE.PlaneGeometry(1.12, 0.54);
      const mesh = new THREE.Mesh(sg, sm);
      mesh.position.set(sx, 1.20, -15.72);
      mesh.rotation.x = -0.32;
      wagonPivot.add(mesh);
      disposables.push(t, sm, sg);
      screenCanvases.push({ c, t });
    }
  }

  // UPGRADE: Cockpit interactive buttons (Speed Throttle & Cabin Lighting)
  const makeCabinBtn = (name: string, pos: THREE.Vector3, mat: THREE.Material) => {
    const bg = new THREE.BoxGeometry(0.32, 0.08, 0.18);
    const bm = new THREE.Mesh(bg, mat);
    bm.name = name;
    bm.position.copy(pos);
    wagonPivot.add(bm);
    disposables.push(bg);
    return bm;
  };
  let lastSpeedLabel = 'Earth 1.00g Cruise';
  const throttleBtn = makeCabinBtn('ThrottleButton', new THREE.Vector3(-0.55, 0.97, -15.15), mats.btnUpGlow);
  buttonTargets.push({
    node: throttleBtn,
    label: '[E] Maglev Throttle — Cycle Speed Preset (1.00g / 0.70g / Stop / 1.25g)',
    toast: () => `Maglev throttle set to ${lastSpeedLabel}`,
    callback: () => {
      lastSpeedLabel = onCycleSpeed();
    },
    maxDist: 4.0,
    minAlign: 0.15,
  });

  let cabinLightMode: CabinLightMode = 0;
  const lightNames = ['Bright Day', 'Warm Sunset', 'Night Observatory'];
  const lightBtn = makeCabinBtn('CabinLightButton', new THREE.Vector3(0.55, 0.97, -15.15), mats.accentAmber);
  buttonTargets.push({
    node: lightBtn,
    label: () => `[E] Cabin Lighting: ${lightNames[cabinLightMode]} -> Next Mode`,
    toast: () => `Cabin lighting switched to ${lightNames[cabinLightMode]}`,
    callback: () => {
      cabinLightMode = ((cabinLightMode + 1) % 3) as CabinLightMode;
      onCabinLightChanged(cabinLightMode);
    },
    maxDist: 4.0,
    minAlign: 0.15,
  });

  // Bow observation seats (interactive benches)
  for (const sx of [-1.35, 1.35]) {
    const label = sx > 0 ? 'Bow Seat Outer' : 'Bow Seat Inner';
    k.box(mats.silverTrim, new THREE.Vector3(sx, 0.22, -14.15), new THREE.Vector3(0.75, 0.44, 0.75), undefined, 0.04);
    k.box(mats.crimsonFabric, new THREE.Vector3(sx, 0.49, -14.15), new THREE.Vector3(0.84, 0.14, 0.82), undefined, 0.05);
    k.box(mats.crimsonFabric, new THREE.Vector3(sx, 0.88, -13.78), new THREE.Vector3(0.84, 0.78, 0.14), undefined, 0.04);
    const localP = new THREE.Vector3(sx, 0, -14.15);
    benches.push({
      seatLabel: label,
      position: localP.clone(),
      quaternion: new THREE.Quaternion(),
      sitOffset: new THREE.Vector3(0, 0.52, 0),
      getSeatGlobalPos: () => wagonPivot.localToWorld(localP.clone().add(new THREE.Vector3(0, 0.52, 0))),
      getInteractionPrompt: () => `[E] Sit on ${label}`,
    });
  }

  makeSign(
    wagonPivot,
    ['ARES EXPRESS · HAB-01  |  187.8 KM/H · 67.7° BANK · 1.00G'],
    new THREE.Vector3(0, 3.16, -WAGON_HALF_L + 0.22),
    new THREE.Euler(0, 0, 0),
    5.4,
    0.7,
    '#1a4a72',
    disposables,
  );

  // 5. Living Interiors (Lounge, Study, Galley, Upgraded Lush Hydroponic Wall, Sleeping Alcove)
  for (const lz of [-5.6, -0.8]) {
    const sPos = new THREE.Vector3(-2.65, 0, lz);
    addSolid(k, mats.crimsonFabric, sPos.clone().add(new THREE.Vector3(0, 0.18, 0)), new THREE.Vector3(0.95, 0.36, 2.35), undefined, 0.06);
    k.box(mats.crimsonFabric, sPos.clone().add(new THREE.Vector3(-0.38, 0.48, 0)), new THREE.Vector3(0.24, 0.82, 2.35), undefined, 0.06);
    for (const az of [-1.08, 1.08]) k.box(mats.crimsonFabric, sPos.clone().add(new THREE.Vector3(0, 0.28, az)), new THREE.Vector3(0.95, 0.56, 0.18), undefined, 0.04);
    benches.push({
      seatLabel: 'Crater View Lounge Sofa',
      position: sPos.clone(),
      quaternion: new THREE.Quaternion(),
      sitOffset: new THREE.Vector3(0, 0.52, 0),
      getSeatGlobalPos: () => wagonPivot.localToWorld(sPos.clone().add(new THREE.Vector3(0, 0.52, 0))),
      getInteractionPrompt: () => '[E] Sit on Crater View Lounge Sofa',
    });
  }
  // Woven crimson-bordered area rug under Lounge sofas & Tulip table
  k.box(mats.crimsonFabric, new THREE.Vector3(-2.35, 0.008, -3.2), new THREE.Vector3(2.35, 0.012, 7.6));
  k.box(mats.floorPorcelain, new THREE.Vector3(-2.35, 0.011, -3.2), new THREE.Vector3(2.05, 0.010, 7.3));

  // Sculpted lathe Tulip coffee table + cozy props (ceramic mugs, glowing tablet, bonsai pot)
  k.lathe(mats.bulkheadPlate, new THREE.Vector3(-2.35, 0, -3.2), [
    new THREE.Vector2(0.42, 0),
    new THREE.Vector2(0.22, 0.08),
    new THREE.Vector2(0.11, 0.46),
    new THREE.Vector2(0.68, 0.48),
    new THREE.Vector2(0.68, 0.54),
    new THREE.Vector2(0, 0.54),
  ], 20);
  // Two ceramic coffee mugs on Tulip table
  for (const [mx, mz] of [[-2.12, -3.02], [-2.52, -3.38]]) {
    k.cyl(mats.exteriorWhite, new THREE.Vector3(mx, 0.59, mz), 0.042, 0.038, 0.10, 12);
    k.cyl(mats.darkCharcoal, new THREE.Vector3(mx, 0.635, mz), 0.034, 0.034, 0.012, 10);
  }
  // Glowing mission tablet
  k.box(mats.darkCharcoal, new THREE.Vector3(-2.45, 0.555, -2.92), new THREE.Vector3(0.26, 0.018, 0.36), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.28), 0.008);
  k.box(mats.consoleScreen, new THREE.Vector3(-2.45, 0.565, -2.92), new THREE.Vector3(0.22, 0.008, 0.31), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.28));
  // Miniature tabletop bonsai planter
  k.cyl(mats.warmWood, new THREE.Vector3(-2.10, 0.575, -3.46), 0.09, 0.075, 0.07, 12);
  k.ball(mats.plantGreen, new THREE.Vector3(-2.10, 0.68, -3.46), new THREE.Vector3(0.11, 0.085, 0.11), 10, 6);

  // Study desk, dual monitors, glowing holographic Mars globe, warm desk lamp & populated bookshelf
  addSolid(k, mats.warmWood, new THREE.Vector3(-3.25, 0.78, 5.2), new THREE.Vector3(1.15, 0.08, 2.6), undefined, 0.02);
  for (const dz of [4.05, 6.35]) k.box(mats.silverTrim, new THREE.Vector3(-3.25, 0.37, dz), new THREE.Vector3(1.0, 0.74, 0.1));
  // Dual angled telemetry monitors
  for (const [mz, myaw] of [[4.78, 0.18], [5.62, -0.18]]) {
    const mq = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), myaw);
    k.box(mats.darkCharcoal, new THREE.Vector3(-3.62, 1.12, mz), new THREE.Vector3(0.06, 0.48, 0.72), mq);
    k.box(mats.consoleScreen, new THREE.Vector3(-3.58, 1.12, mz), new THREE.Vector3(0.02, 0.42, 0.66), mq);
    k.cyl(mats.silverTrim, new THREE.Vector3(-3.62, 0.88, mz), 0.05, 0.07, 0.14, 10);
  }
  // Miniature holographic Mars globe on pedestal
  k.cyl(mats.brushedSteel, new THREE.Vector3(-3.05, 0.86, 4.18), 0.10, 0.14, 0.10, 14);
  k.ball(mats.accentAmber, new THREE.Vector3(-3.05, 1.09, 4.18), new THREE.Vector3(0.15, 0.15, 0.15), 14, 10);
  // Warm desk lamp
  k.cyl(mats.brushedSteel, new THREE.Vector3(-3.12, 0.84, 6.18), 0.09, 0.10, 0.05, 12);
  k.bar(mats.brushedSteel, new THREE.Vector3(-3.12, 0.85, 6.18), new THREE.Vector3(-3.06, 1.28, 6.08), 0.018, 6);
  k.cyl(mats.lightWarm, new THREE.Vector3(-3.02, 1.26, 6.04), 0.05, 0.13, 0.12, 12);
  k.box(mats.cushionBlue, new THREE.Vector3(-2.35, 0.22, 5.2), new THREE.Vector3(0.54, 0.44, 0.54), undefined, 0.04);
  // Populated bookshelf
  addSolid(k, mats.warmWood, new THREE.Vector3(-3.55, 0.92, 8.1), new THREE.Vector3(0.55, 1.85, 1.85), undefined, 0.03);
  const bookMats = [mats.crimsonFabric, mats.cushionBlue, mats.ochrePad, mats.exteriorWhite, mats.accentCyan];
  for (let shelf = 0; shelf < 3; shelf++) {
    const sy = 0.48 + shelf * 0.48;
    for (let bi = 0; bi < 7; bi++) {
      const bz = 7.42 + bi * 0.22;
      const bh = 0.24 + ((bi + shelf) % 3) * 0.045;
      k.box(bookMats[(bi + shelf) % bookMats.length], new THREE.Vector3(-3.36, sy + bh * 0.5, bz), new THREE.Vector3(0.24, bh, 0.09));
    }
  }

  // Overhead brushed-steel luggage/stowage racks with cargo cases along both ceiling coves
  for (const side of [-1, 1]) {
    const rx = side * 3.22;
    k.box(mats.brushedSteel, new THREE.Vector3(rx, 3.04, 1.2), new THREE.Vector3(0.72, 0.05, 22.0), undefined, 0.01);
    k.bar(mats.silverTrim, new THREE.Vector3(rx - side * 0.34, 3.12, -9.8), new THREE.Vector3(rx - side * 0.34, 3.12, 12.2), 0.025, 6);
    for (let ci = 0; ci < 5; ci++) {
      const cz = -7.6 + ci * 4.4;
      k.box(ci % 2 === 0 ? mats.ochrePad : mats.cushionBlue, new THREE.Vector3(rx + side * 0.04, 3.22, cz), new THREE.Vector3(0.52, 0.30, 0.78), undefined, 0.04);
      k.box(mats.darkCharcoal, new THREE.Vector3(rx + side * 0.04, 3.22, cz), new THREE.Vector3(0.54, 0.06, 0.14));
    }
  }

  // Warm LED wall sconces on window piers
  for (const side of [-1, 1]) {
    for (let ri = 1; ri < 7; ri++) {
      const rz = -15.4 + ri * bayLen;
      k.box(mats.brushedSteel, new THREE.Vector3(side * 3.94, 2.38, rz), new THREE.Vector3(0.08, 0.28, 0.16), undefined, 0.02);
      k.box(mats.lightWarm, new THREE.Vector3(side * 3.90, 2.38, rz), new THREE.Vector3(0.04, 0.22, 0.12));
    }
  }

  // Galley: multi-part espresso machine, recessed sink & faucet, fruit bowl, overhead mug rack
  addSolid(k, mats.bulkheadPlate, new THREE.Vector3(3.25, 0.47, -4.2), new THREE.Vector3(1.25, 0.94, 5.6), undefined, 0.04);
  k.box(mats.darkCharcoal, new THREE.Vector3(3.25, 0.97, -4.2), new THREE.Vector3(1.36, 0.07, 5.75), undefined, 0.02);
  // Multi-part espresso machine housing behind interactive button
  k.box(mats.brushedSteel, new THREE.Vector3(3.52, 1.24, -5.8), new THREE.Vector3(0.46, 0.48, 0.44), undefined, 0.03);
  k.box(mats.darkCharcoal, new THREE.Vector3(3.28, 1.04, -5.8), new THREE.Vector3(0.18, 0.06, 0.38));
  k.cyl(mats.exteriorWhite, new THREE.Vector3(3.28, 1.12, -5.8), 0.045, 0.04, 0.10, 12);
  // Recessed sink basin & gooseneck faucet
  k.box(mats.brushedSteel, new THREE.Vector3(3.32, 0.99, -3.65), new THREE.Vector3(0.58, 0.04, 0.72));
  k.box(mats.darkCharcoal, new THREE.Vector3(3.32, 0.998, -3.65), new THREE.Vector3(0.46, 0.03, 0.60));
  k.bar(mats.brushedSteel, new THREE.Vector3(3.64, 1.00, -3.65), new THREE.Vector3(3.64, 1.32, -3.65), 0.024, 8);
  k.bar(mats.brushedSteel, new THREE.Vector3(3.64, 1.32, -3.65), new THREE.Vector3(3.40, 1.28, -3.65), 0.022, 8);
  // Fruit bowl with oranges/apples on galley bar
  k.cyl(mats.exteriorWhite, new THREE.Vector3(3.15, 1.05, -2.35), 0.22, 0.12, 0.10, 14);
  for (const [fx, fz, fm] of [[3.10, -2.32, mats.pipeOrange], [3.22, -2.30, mats.tomatoRed], [3.14, -2.42, mats.ochrePad]] as const) {
    k.ball(fm, new THREE.Vector3(fx, 1.11, fz), new THREE.Vector3(0.055, 0.055, 0.055), 8, 6);
  }
  // Overhead glassware/mug rack
  k.box(mats.brushedSteel, new THREE.Vector3(3.22, 2.28, -4.2), new THREE.Vector3(0.56, 0.06, 3.8), undefined, 0.01);
  for (let gi = 0; gi < 5; gi++) {
    k.cyl(mats.glassWindow, new THREE.Vector3(3.12, 2.18, -5.6 + gi * 0.7), 0.045, 0.045, 0.12, 10);
  }

  // Potted white ceramic planters flanking bow cockpit & aft airlock (outside central aisle)
  for (const [px, pz] of [[-3.15, -14.8], [3.15, -14.8], [-3.15, 14.6], [3.15, 14.6]]) {
    k.lathe(mats.exteriorWhite, new THREE.Vector3(px, 0, pz), [
      new THREE.Vector2(0.24, 0),
      new THREE.Vector2(0.32, 0.52),
      new THREE.Vector2(0.28, 0.52),
      new THREE.Vector2(0.26, 0.44),
    ], 14);
    k.ball(mats.plantGreen, new THREE.Vector3(px, 0.78, pz), new THREE.Vector3(0.34, 0.36, 0.34), 12, 8);
  }

  // Framed Mars mission art plaques on solid bulkheads
  for (const [wx, wz, rotY, col] of [
    [-2.58, 10.1, Math.PI, '#d86a3a'],
    [2.58, 10.1, Math.PI, '#38b6ff'],
  ] as const) {
    k.box(mats.darkCharcoal, new THREE.Vector3(wx, 1.72, wz - 0.11), new THREE.Vector3(1.15, 0.78, 0.05), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY));
    k.box(mats.brushedSteel, new THREE.Vector3(wx, 1.72, wz - 0.13), new THREE.Vector3(1.04, 0.67, 0.03));
    k.box(col === '#d86a3a' ? mats.pipeOrange : mats.accentCyan, new THREE.Vector3(wx, 1.72, wz - 0.145), new THREE.Vector3(0.96, 0.59, 0.02));
  }

  const espressoBtn = makeCabinBtn('EspressoUnit', new THREE.Vector3(3.45, 1.29, -5.8), mats.silverTrim);
  buttonTargets.push({
    node: espressoBtn,
    label: '[E] Brew Martian-G Espresso',
    toast: () => `Fresh espresso poured cleanly at ${onGetEffG().toFixed(2)}g!`,
    callback: () => {
      // Cozy toast readout
    },
    maxDist: 3.8,
    minAlign: 0.2,
  });
  for (const sz of [-3.4, -2.1]) {
    k.cyl(mats.silverTrim, new THREE.Vector3(2.15, 0.34, sz), 0.26, 0.22, 0.68, 12);
    k.cyl(mats.crimsonFabric, new THREE.Vector3(2.15, 0.7, sz), 0.24, 0.24, 0.08, 14);
  }

  // UPGRADE: Lush multi-tone instanced foliage inside Hydroponic Atrium Wall
  const plantMats: THREE.Matrix4[] = [];
  const pRng = new SeededRng(420);
  for (let hi = 0; hi < 3; hi++) {
    const hz = 0.35 + hi * 1.45;
    k.box(mats.darkCharcoal, new THREE.Vector3(3.84, 1.38, hz), new THREE.Vector3(0.16, 2.75, 1.32));
    k.box(mats.glassWindow, new THREE.Vector3(3.02, 1.38, hz), new THREE.Vector3(0.04, 2.55, 1.24));
    for (let tier = 0; tier < 4; tier++) {
      const ty = 0.38 + tier * 0.64;
      k.box(mats.silverTrim, new THREE.Vector3(3.42, ty, hz), new THREE.Vector3(0.76, 0.1, 1.2));
      k.box(mats.lightWarm, new THREE.Vector3(3.42, ty + 0.48, hz), new THREE.Vector3(0.12, 0.04, 1.14));
      for (let j = 0; j < 4; j++) {
        plantMats.push(new THREE.Matrix4().compose(
          new THREE.Vector3(3.42 + pRng.range(-0.1, 0.1), ty + 0.22, hz - 0.4 + j * 0.26),
          new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), pRng.next() * Math.PI * 2),
          new THREE.Vector3(1, 0.85, 1),
        ));
      }
    }
  }
  const hydroGeom = leafClumpGeom(40, 0.22, 0.08, 19);
  const hydroIm = new THREE.InstancedMesh(hydroGeom, mats.plantGreen, plantMats.length);
  plantMats.forEach((m, i) => hydroIm.setMatrixAt(i, m));
  hydroIm.instanceMatrix.needsUpdate = true;
  wagonPivot.add(hydroIm);
  disposables.push(hydroGeom);

  // Crew sleeping alcove
  addSolid(k, mats.warmWood, new THREE.Vector3(2.72, 0.61, 4.9), new THREE.Vector3(2.45, 1.22, 0.16), undefined, 0.02);
  k.box(mats.glassWindow, new THREE.Vector3(2.72, 1.88, 4.9), new THREE.Vector3(2.35, 1.28, 0.05));
  k.box(mats.darkCharcoal, new THREE.Vector3(1.48, 1.28, 4.9), new THREE.Vector3(0.14, 2.55, 0.18));
  addSolid(k, mats.warmWood, new THREE.Vector3(2.58, 1.28, 10.1), new THREE.Vector3(2.75, 2.55, 0.18));
  addSolid(k, mats.warmWood, new THREE.Vector3(2.85, 0.21, 7.6), new THREE.Vector3(2.15, 0.42, 1.65), undefined, 0.04);
  k.box(mats.suitWhite, new THREE.Vector3(2.85, 0.54, 7.6), new THREE.Vector3(2.02, 0.24, 1.56), undefined, 0.05);
  k.box(mats.cushionBlue, new THREE.Vector3(2.52, 0.56, 7.6), new THREE.Vector3(1.38, 0.27, 1.58), undefined, 0.04);
  k.box(mats.suitWhite, new THREE.Vector3(3.55, 0.72, 7.6), new THREE.Vector3(0.45, 0.16, 0.92), undefined, 0.04);
  addSolid(k, mats.bulkheadPlate, new THREE.Vector3(3.52, 1.08, 5.75), new THREE.Vector3(0.75, 2.15, 1.15), undefined, 0.04);
  // Bedside nightstand & warm reading lamp
  k.box(mats.warmWood, new THREE.Vector3(3.48, 0.24, 9.15), new THREE.Vector3(0.55, 0.48, 0.55), undefined, 0.02);
  k.cyl(mats.brushedSteel, new THREE.Vector3(3.48, 0.51, 9.15), 0.09, 0.11, 0.06, 12);
  k.cyl(mats.lightWarm, new THREE.Vector3(3.48, 0.68, 9.15), 0.12, 0.14, 0.18, 12);

  // 6. Floor Viewport Diagnostic Pedestal & Aft Coupling Airlock
  const diagPed = makeCabinBtn('DiagButton', new THREE.Vector3(1.65, 0.85, -12.0), mats.maglevGlow);
  k.box(mats.silverTrim, new THREE.Vector3(1.65, 0.42, -12.0), new THREE.Vector3(0.32, 0.84, 0.32), undefined, 0.04);
  let diagPulseTimer = 0;
  buttonTargets.push({
    node: diagPed,
    label: '[E] Run EDS/LSM Bogie Diagnostic Pulse',
    toast: () => `EDS Coil Pulse OK · Gap 62 mm · Effective G: ${onGetEffG().toFixed(3)}g`,
    callback: () => {
      diagPulseTimer = 1.6;
      rig.diagPulseTimer = diagPulseTimer;
    },
    maxDist: 3.8,
    minAlign: 0.2,
  });

  k.cyl(mats.floorTarget, new THREE.Vector3(0, 0.015, 12.6), 1.42, 1.35, 0.03, 28);
  k.cyl(mats.accentCyan, new THREE.Vector3(0, 0.018, 12.6), 0.55, 0.55, 0.036, 22);
  makeSign(
    wagonPivot,
    ['CORIOLIS TEST PAD', '[F] THROW · [G] DROP · MEASURE DRIFT'],
    new THREE.Vector3(0, 0.06, 11.2),
    new THREE.Euler(-Math.PI * 0.5, 0, 0),
    3.6,
    0.85,
    '#1a4a72',
    disposables,
  );

  addSolid(k, mats.bulkheadPlate, new THREE.Vector3(0, WAGON_CEIL_Y * 0.5, WAGON_HALF_L), new THREE.Vector3(WAGON_WIDTH + 0.64, WAGON_CEIL_Y + 0.3, 0.38));
  const airQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI * 0.5);
  k.cyl(mats.darkCharcoal, new THREE.Vector3(0, 1.55, WAGON_HALF_L - 0.08), 1.38, 1.38, 0.44, 24, airQ);
  k.cyl(mats.ochrePad, new THREE.Vector3(0, 1.55, WAGON_HALF_L - 0.08), 1.16, 1.16, 0.48, 24, airQ);
  k.cyl(mats.exteriorWhite, new THREE.Vector3(0, 1.55, WAGON_HALF_L - 0.08), 1.04, 1.04, 0.5, 24, airQ);
  k.cyl(mats.glassWindow, new THREE.Vector3(0, 1.55, WAGON_HALF_L - 0.08), 0.42, 0.42, 0.56, 20, airQ);
  const sealBtn = makeCabinBtn('AirlockSealBtn', new THREE.Vector3(1.65, 1.35, WAGON_HALF_L - 0.25), mats.accentCyan);
  buttonTargets.push({
    node: sealBtn,
    label: '[E] Inspect Aft Coupling Airlock Seals',
    toast: 'Airlock Seal OK · Cabin: 101.3 kPa N₂/O₂ vs Dome: 85 kPa vs Mars: 0.6 kPa CO₂',
    callback: () => {
      // Seal inspection toast
    },
    maxDist: 3.8,
    minAlign: 0.2,
  });

  // 7. Exterior Aerodynamic Shell
  k.box(mats.exteriorWhite, new THREE.Vector3(0, 0.22, -18.55), new THREE.Vector3(WAGON_WIDTH + 0.56, 0.72, 3.0), undefined, 0.14);
  k.box(mats.exteriorBand, new THREE.Vector3(0, 0.62, -18.65), new THREE.Vector3(WAGON_WIDTH + 0.16, 0.36, 3.1), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.24), 0.08);
  for (const hx of [-2.6, 2.6]) k.cyl(mats.lightCool, new THREE.Vector3(hx, 0.38, -20.05), 0.26, 0.26, 0.2, 14, airQ);
  for (let ri = 0; ri < 8; ri++) {
    const rz = -15.4 + ri * 4.4;
    k.box(mats.exteriorBand, new THREE.Vector3(0, 3.68, rz), new THREE.Vector3(WAGON_WIDTH + 0.82, 0.16, 0.34));
    k.box(mats.exteriorBand, new THREE.Vector3(0, -0.22, rz), new THREE.Vector3(WAGON_WIDTH + 0.82, 0.26, 0.34));
  }
  k.box(mats.exteriorBand, new THREE.Vector3(0, 1.2, 18.0), new THREE.Vector3(WAGON_WIDTH + 0.4, 2.4, 1.8), undefined, 0.18);

  for (const m of k.commit(wagonPivot, 'WagonMesh')) disposables.push(m.geometry);

  // 8. Twin Superconducting EDS/LSM Bogies locked to fixed 67.70° track frame
  const bk = new MeshKit(null);
  for (const bz of [-11.5, 11.5]) {
    bk.box(mats.domeSteel, new THREE.Vector3(0, -0.62, bz), new THREE.Vector3(6.8, 0.46, 4.6), undefined, 0.08);
    for (const dx of [-1.55, 1.55]) bk.cyl(mats.silverTrim, new THREE.Vector3(dx, -0.58, bz), 0.34, 0.34, 3.6, 14, airQ);
    for (const side of [-1, 1]) {
      const sx = side * 2.85;
      bk.box(mats.domeSteelLight, new THREE.Vector3(sx, -1.01, bz), new THREE.Vector3(0.95, 0.18, 4.2));
      bk.box(mats.domeSteel, new THREE.Vector3(sx + side * 0.42, -1.16, bz), new THREE.Vector3(0.18, 0.52, 4.2));
      bk.box(mats.maglevGlow, new THREE.Vector3(sx, -1.1, bz), new THREE.Vector3(0.72, 0.05, 4.0));
    }
    bk.box(mats.maglevCopper, new THREE.Vector3(0, -1.02, bz), new THREE.Vector3(1.5, 0.12, 4.2));
  }
  for (const m of bk.commit(bogieFrame, 'BogieMesh')) disposables.push(m.geometry);

  const updateCockpitScreens = (
    speedKmh: number,
    rpm: number,
    gEff: number,
    bankDeg: number,
    trackDeg: number,
    laps: number,
  ) => {
    if (screenCanvases.length < 3) return;
    // Left screen: Gravity vector diagram
    {
      const { c, t } = screenCanvases[0];
      const ctx = c.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#08121f';
        ctx.fillRect(0, 0, 384, 192);
        ctx.strokeStyle = '#38b6ff';
        ctx.lineWidth = 4;
        ctx.strokeRect(4, 4, 376, 184);
        ctx.fillStyle = '#8ae8ff';
        ctx.font = 'bold 20px system-ui, sans-serif';
        ctx.fillText('GRAVITY VECTOR', 22, 34);
        ctx.fillStyle = '#eaf6ff';
        ctx.font = 'bold 34px ui-monospace, Consolas, monospace';
        ctx.fillText(`${gEff.toFixed(3)} g`, 22, 82);
        ctx.fillStyle = '#ffbd5c';
        ctx.font = '600 22px ui-monospace, Consolas, monospace';
        ctx.fillText(`BANK ${bankDeg.toFixed(1)}°`, 22, 122);
        ctx.fillStyle = '#9fc0dc';
        ctx.font = '18px system-ui, sans-serif';
        ctx.fillText('Mars 0.38g + Spin', 22, 158);
        // Simple vector diagram
        ctx.strokeStyle = '#ff9e2c';
        ctx.lineWidth = 4;
        ctx.beginPath(); ctx.moveTo(270, 50); ctx.lineTo(270, 105); ctx.stroke(); // Mars down
        ctx.strokeStyle = '#48e8ff';
        ctx.beginPath(); ctx.moveTo(270, 50); ctx.lineTo(350, 50); ctx.stroke(); // Centrifugal out
        ctx.strokeStyle = '#48ffbe';
        ctx.beginPath(); ctx.moveTo(270, 50); ctx.lineTo(350, 105); ctx.stroke(); // Net 1g
        t.needsUpdate = true;
      }
    }
    // Center screen: Speedometer & 600 m Crater Radar
    {
      const { c, t } = screenCanvases[1];
      const ctx = c.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#08121f';
        ctx.fillRect(0, 0, 384, 192);
        ctx.strokeStyle = '#48ffbe';
        ctx.lineWidth = 4;
        ctx.strokeRect(4, 4, 376, 184);
        ctx.fillStyle = '#48ffbe';
        ctx.font = 'bold 20px system-ui, sans-serif';
        ctx.fillText('ARES EXPRESS TRACK', 20, 32);
        ctx.fillStyle = '#f2fbff';
        ctx.font = 'bold 36px ui-monospace, Consolas, monospace';
        ctx.fillText(`${speedKmh.toFixed(1)}`, 20, 82);
        ctx.font = '20px system-ui, sans-serif';
        ctx.fillText('km/h', 142, 82);
        ctx.fillStyle = '#9fd8f0';
        ctx.font = '20px ui-monospace, Consolas, monospace';
        ctx.fillText(`${rpm.toFixed(2)} RPM`, 20, 120);
        ctx.fillText(`LAP ${laps}`, 20, 154);
        // Track ring radar
        const cx = 304, cy = 104, r = 54;
        ctx.strokeStyle = '#2d5a78';
        ctx.lineWidth = 6;
        ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
        const rad = THREE.MathUtils.degToRad(trackDeg);
        ctx.fillStyle = '#ff9e2c';
        ctx.beginPath(); ctx.arc(cx + Math.cos(rad) * r, cy + Math.sin(rad) * r, 8, 0, Math.PI * 2); ctx.fill();
        t.needsUpdate = true;
      }
    }
    // Right screen: EDS/LSM Status
    {
      const { c, t } = screenCanvases[2];
      const ctx = c.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#08121f';
        ctx.fillRect(0, 0, 384, 192);
        ctx.strokeStyle = '#28c8ff';
        ctx.lineWidth = 4;
        ctx.strokeRect(4, 4, 376, 184);
        ctx.fillStyle = '#28c8ff';
        ctx.font = 'bold 20px system-ui, sans-serif';
        ctx.fillText('EDS / LSM MAGLEV', 22, 34);
        ctx.fillStyle = '#eaf6ff';
        ctx.font = 'bold 30px ui-monospace, Consolas, monospace';
        ctx.fillText('GAP: 62 mm', 22, 82);
        ctx.fillStyle = '#48ffbe';
        ctx.font = '22px ui-monospace, Consolas, monospace';
        ctx.fillText('COILS: 4.2 K He-II', 22, 122);
        ctx.fillStyle = diagPulseTimer > 0 ? '#ffbd5c' : '#8ae8ff';
        ctx.fillText(diagPulseTimer > 0 ? 'PULSE: ACTIVE' : 'STATUS: NOMINAL', 22, 158);
        t.needsUpdate = true;
      }
    }
  };
  updateCockpitScreens(187.8, 1.661, 1.0, 67.7, 0, 0);

  const rig: WagonAnimatedRig = {
    updateCockpitScreens,
    get cabinLightMode() {
      return cabinLightMode;
    },
    cabinLightLabel() {
      return lightNames[cabinLightMode];
    },
    triggerBogiePulse() {
      diagPulseTimer = 1.6;
      rig.diagPulseTimer = diagPulseTimer;
    },
    diagPulseTimer: 0,
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };

  return { benches, wagonBody, rig };
}
