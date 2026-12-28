import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshKit } from '../../core/meshKit';
import type { PhysicsWorld } from '../../core/physics';
import type { BenchSpot, ButtonTarget } from '../../core/types';
import type { MaterialLibrary } from '../../world/materials';
import { TRACK_CENTER_Y, TRACK_RADIUS } from './marsCraterBuilder';

export const CAR_LEN = 30.0;
export const CAR_HALF_L = 15.0;
export const CAR_W_IN = 6.8;
export const CAR_W_OUT = 7.6;
export const CAR_H_IN = 3.55;
export const CAR_H_OUT = 4.35;
export const WALL_T = (CAR_W_OUT - CAR_W_IN) * 0.5; // 0.40 m
export const FLOOR_T = 0.45;
export const CEIL_T = 0.45;
export const VESTIBULE_GAP = 2.6;
export const CAR_ARC_STEP = CAR_LEN + VESTIBULE_GAP; // 32.6 m
export const CAR_PITCH_RAD = CAR_ARC_STEP / TRACK_RADIUS; // 0.1086667 rad (6.226 deg)

export function carAngle(idx: number): number {
  return (idx - 1) * CAR_PITCH_RAD;
}

export function vestibuleAngle(jointIdx: number): number {
  return (jointIdx === 0 ? -0.5 : 0.5) * CAR_PITCH_RAD;
}

export function trackOrigin(angle: number): THREE.Vector3 {
  return new THREE.Vector3(
    Math.cos(angle) * TRACK_RADIUS,
    TRACK_CENTER_Y,
    Math.sin(angle) * TRACK_RADIUS,
  );
}

export function carFrameBasis(angle: number, bankRad: number): THREE.Quaternion {
  const uR = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle));
  const uY = new THREE.Vector3(0, 1, 0);
  const fwd = new THREE.Vector3(Math.sin(angle), 0, -Math.cos(angle));
  const right = uR.clone().multiplyScalar(Math.cos(bankRad)).addScaledVector(uY, Math.sin(bankRad)).normalize();
  const up = uR.clone().multiplyScalar(-Math.sin(bankRad)).addScaledVector(uY, Math.cos(bankRad)).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(
    new THREE.Matrix4().makeBasis(right, up, fwd.negate()),
  );
}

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

export interface ArticulatedTrainBuildResult {
  carPivots: THREE.Group[];
  vestibulePivots: THREE.Group[];
  carBodies: RAPIER.RigidBody[];
  vestibuleBodies: RAPIER.RigidBody[];
  benches: BenchSpot[];
  rig: WagonAnimatedRig;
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
    ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
    ctx.fillRect(4, 4, canvas.width - 8, canvas.height - 8);
    ctx.strokeStyle = colorHex;
    ctx.lineWidth = 5;
    ctx.strokeRect(6, 6, canvas.width - 12, canvas.height - 12);
    ctx.fillStyle = colorHex;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = lines.length > 1 ? 'bold 30px system-ui, -apple-system, sans-serif' : 'bold 26px system-ui, -apple-system, sans-serif';
    if (lines.length > 1) {
      ctx.fillText(lines[0], canvas.width / 2, 54);
      ctx.font = '600 24px system-ui, -apple-system, sans-serif';
      ctx.fillText(lines[1], canvas.width / 2, 110);
    } else {
      ctx.fillText(lines[0], canvas.width / 2, canvas.height / 2);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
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
  mesh.rotation.copy(rot);
  parent.add(mesh);
  disposables.push(tex, mat, geom);
}

function makeButton(
  parent: THREE.Object3D,
  label: string,
  pos: THREE.Vector3,
  colorHex: string,
  buttonTargets: ButtonTarget[],
  onPress: () => string,
  disposables: Array<{ dispose(): void }>,
): void {
  const mat = new THREE.MeshStandardMaterial({
    color: colorHex,
    emissive: colorHex,
    emissiveIntensity: 0.95,
    roughness: 0.25,
    metalness: 0.2,
  });
  const geom = new THREE.BoxGeometry(0.32, 0.22, 0.14);
  const mesh = new THREE.Mesh(geom, mat);
  mesh.position.copy(pos);
  parent.add(mesh);
  disposables.push(mat, geom);

  let lastMsg = '';
  buttonTargets.push({
    node: mesh,
    label: `[E] ${label}`,
    toast: () => lastMsg,
    maxDist: 3.4,
    minAlign: 0.65,
    callback: () => {
      lastMsg = onPress();
    },
  });
}

function makeLiveScreen(
  parent: THREE.Object3D,
  pos: THREE.Vector3,
  rot: THREE.Euler,
  widthM: number,
  heightM: number,
  disposables: Array<{ dispose(): void }>,
): { draw: (title: string, lines: string[], accent: string) => void } {
  const w = 512;
  const h = 256;
  const canvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
  const ctx = canvas ? canvas.getContext('2d') : null;
  if (canvas) {
    canvas.width = w;
    canvas.height = h;
  }
  const tex = canvas ? new THREE.CanvasTexture(canvas) : null;
  if (tex) tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({
    map: tex ?? undefined,
    color: tex ? '#ffffff' : '#1b78b8',
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  const geom = new THREE.PlaneGeometry(widthM, heightM);
  const mesh = new THREE.Mesh(geom, mat);
  mesh.position.copy(pos);
  mesh.rotation.copy(rot);
  parent.add(mesh);
  disposables.push(mat, geom);
  if (tex) disposables.push(tex);

  return {
    draw(title, lines, accent) {
      if (!ctx || !tex) return;
      ctx.fillStyle = '#0b1826';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = accent;
      ctx.lineWidth = 6;
      ctx.strokeRect(4, 4, w - 8, h - 8);
      ctx.fillStyle = accent;
      ctx.font = 'bold 28px monospace';
      ctx.textAlign = 'left';
      ctx.fillText(title, 22, 46);
      ctx.fillStyle = '#e8f4ff';
      ctx.font = '24px monospace';
      lines.forEach((ln, idx) => ctx.fillText(ln, 22, 98 + idx * 38));
      tex.needsUpdate = true;
    },
  };
}

/**
 * Builds the 3-Car Articulated Curved "Ares Express" train (~95 m arc on R = 300 m, y = -12.0 m):
 * - Car 01 (-6.226°): Forward Command, Lounge & Galley
 * - Car 02 ( 0.000°): Hydroponic Biosphere, Study & Crew Quarters (Spawn)
 * - Car 03 (+6.226°): Astrobiology, MABR Algae, Radiation Lab & Airlock
 * Connected by 2 curved rubber-bellows vestibules (±3.113°), each with its own kinematic
 * Rapier body and continuous zero-snag floor bridges. Visual meshes are loaded from the
 * Blender 5.3.1 asset `./assets/models/ares_express_train.glb` with lightweight fallbacks
 * for headless Vitest runs.
 */
export function buildArticulatedMaglevTrain(
  root: THREE.Group,
  mats: MaterialLibrary,
  physics: PhysicsWorld,
  bankRad: number,
  buttonTargets: ButtonTarget[],
  onCycleSpeed: () => string,
  onCabinLightChanged: (mode: CabinLightMode) => void,
  onGetEffG: () => number,
): ArticulatedTrainBuildResult {
  const disposables: Array<{ dispose(): void }> = [];
  const benches: BenchSpot[] = [];
  const carPivots: THREE.Group[] = [];
  const vestibulePivots: THREE.Group[] = [];
  const carBodies: RAPIER.RigidBody[] = [];
  const vestibuleBodies: RAPIER.RigidBody[] = [];
  const proceduralFallbacks: THREE.Group[] = [];

  const mkFallbackGroup = (parent: THREE.Group, name: string) => {
    const fg = new THREE.Group();
    fg.name = `${name}_Fallback`;
    parent.add(fg);
    proceduralFallbacks.push(fg);
    return fg;
  };

  // --- 1. Build 3 Curved Car Pivots & Watertight Kinematic Colliders ---
  for (let i = 0; i < 3; i++) {
    const ang = carAngle(i);
    const pivot = new THREE.Group();
    pivot.name = `CarPivot_0${i + 1}`;
    pivot.position.copy(trackOrigin(ang));
    pivot.quaternion.copy(carFrameBasis(ang, bankRad));
    root.add(pivot);
    carPivots.push(pivot);

    const body = physics.createFixedBody(pivot.position, pivot.quaternion);
    carBodies.push(body);

    // Continuous floor (top surface EXACTLY at local y = 0.0), ceiling, and side walls
    physics.addBoxCollider(body, new THREE.Vector3(CAR_W_OUT, FLOOR_T, CAR_LEN), new THREE.Vector3(0, -FLOOR_T * 0.5, 0));
    physics.addBoxCollider(body, new THREE.Vector3(CAR_W_OUT, CEIL_T, CAR_LEN), new THREE.Vector3(0, CAR_H_IN + CEIL_T * 0.5, 0));
    for (const side of [-1, 1]) {
      physics.addBoxCollider(
        body,
        new THREE.Vector3(WALL_T, CAR_H_OUT, CAR_LEN),
        new THREE.Vector3(side * (CAR_W_IN * 0.5 + WALL_T * 0.5), CAR_H_IN * 0.5, 0),
      );
    }

    // End bulkheads with open 2.6 m × 2.6 m portal doorways between cars
    const addEndBulkhead = (zEnd: number, openDoor: boolean) => {
      if (openDoor) {
        physics.addBoxCollider(body, new THREE.Vector3(2.1, CAR_H_IN, 0.40), new THREE.Vector3(-2.35, CAR_H_IN * 0.5, zEnd));
        physics.addBoxCollider(body, new THREE.Vector3(2.1, CAR_H_IN, 0.40), new THREE.Vector3(2.35, CAR_H_IN * 0.5, zEnd));
        physics.addBoxCollider(body, new THREE.Vector3(2.6, 0.95, 0.40), new THREE.Vector3(0, 3.075, zEnd));
      } else {
        physics.addBoxCollider(body, new THREE.Vector3(CAR_W_IN + 0.4, CAR_H_IN, 0.42), new THREE.Vector3(0, CAR_H_IN * 0.5, zEnd));
      }
    };
    addEndBulkhead(-CAR_HALF_L + 0.2, i > 0);
    addEndBulkhead(CAR_HALF_L - 0.2, i < 2);

    // Lightweight procedural fallback shell (hidden automatically when Blender GLB loads)
    const fg = mkFallbackGroup(pivot, `Car0${i + 1}`);
    const fk = new MeshKit(null);
    fk.box(mats.floorPorcelain, new THREE.Vector3(0, -0.22, 0), new THREE.Vector3(CAR_W_OUT, 0.44, CAR_LEN));
    fk.box(mats.exteriorWhite, new THREE.Vector3(0, CAR_H_IN + 0.22, 0), new THREE.Vector3(CAR_W_OUT, 0.44, CAR_LEN));
    for (const side of [-1, 1]) {
      fk.box(mats.exteriorWhite, new THREE.Vector3(side * 3.6, 1.75, 0), new THREE.Vector3(0.4, 3.55, CAR_LEN));
    }
    for (const m of fk.commit(fg, `Car0${i + 1}Shell`)) disposables.push(m.geometry);
  }

  // --- 2. Build 2 Curved Articulated Bellows Vestibules & Zero-Snag Floor Bridges ---
  for (let j = 0; j < 2; j++) {
    const ang = vestibuleAngle(j);
    const pivot = new THREE.Group();
    pivot.name = `VestibulePivot_0${j + 1}`;
    pivot.position.copy(trackOrigin(ang));
    pivot.quaternion.copy(carFrameBasis(ang, bankRad));
    root.add(pivot);
    vestibulePivots.push(pivot);

    const body = physics.createFixedBody(pivot.position, pivot.quaternion);
    vestibuleBodies.push(body);

    // Overlapping zero-snag floor bridge (3.2 m × 5.4 m × 0.44 m, top slightly below 0 at -0.004 to prevent z-fighting)
    physics.addBoxCollider(body, new THREE.Vector3(3.2, 0.44, 5.4), new THREE.Vector3(0, -0.224, 0));
    physics.addBoxCollider(body, new THREE.Vector3(3.8, 0.36, 4.4), new THREE.Vector3(0, 3.04, 0));
    for (const side of [-1, 1]) {
      physics.addBoxCollider(body, new THREE.Vector3(0.32, 3.1, 4.4), new THREE.Vector3(side * 1.65, 1.45, 0));
    }

    const fg = mkFallbackGroup(pivot, `Vestibule0${j + 1}`);
    const fk = new MeshKit(null);
    fk.box(mats.bellowsRubber, new THREE.Vector3(0, 1.5, 0), new THREE.Vector3(4.2, 3.2, 3.2));
    for (const m of fk.commit(fg, `Vestibule0${j + 1}Shell`)) disposables.push(m.geometry);
  }

  // --- 3. Load Blender 5.3.1 Curved 3-Car GLB Asset (`ares_express_train.glb`) ---
  let disposed = false;
  if (typeof window !== 'undefined') {
    const loader = new GLTFLoader();
    loader.load(
      './assets/models/ares_express_train.glb',
      (gltf) => {
        if (disposed) return;
        const mapNode = (nodeName: string, target: THREE.Group) => {
          const found = gltf.scene.getObjectByName(nodeName);
          if (!found) return false;
          found.position.set(0, 0, 0);
          found.quaternion.identity();
          found.scale.set(1, 1, 1);
          mats.applyToMeshTree(found);
          target.add(found);
          return true;
        };
        let loadedCount = 0;
        for (let i = 0; i < 3; i++) {
          if (mapNode(`Car_0${i + 1}`, carPivots[i])) loadedCount++;
        }
        for (let j = 0; j < 2; j++) {
          if (mapNode(`Vestibule_0${j + 1}`, vestibulePivots[j])) loadedCount++;
        }
        if (loadedCount === 5) {
          for (const fg of proceduralFallbacks) fg.visible = false;
        }
      },
      undefined,
      () => {
        // Keep lightweight procedural fallback visible if GLB is unavailable
      },
    );
  }

  // --- 4. Live Signage, Telemetry Screens, Benches & Interactive Scientific Buttons ---
  const c1 = carPivots[0];
  const c2 = carPivots[1];
  const c3 = carPivots[2];

  // Overhead car signage
  makeSign(c1, ['CAR 01 · COMMAND, LOUNGE & GALLEY', 'UNDERGROUND TUNNEL · 0.08 mSv/day'], new THREE.Vector3(0, 3.08, 14.35), new THREE.Euler(0, Math.PI, 0), 3.6, 0.72, '#1e6aa8', disposables);
  makeSign(c2, ['CAR 02 · BIOSPHERE, STUDY & QUARTERS', '1.000g BANKED FLOOR · 67.7° CANT'], new THREE.Vector3(0, 3.08, -14.35), new THREE.Euler(0, 0, 0), 3.6, 0.72, '#1d8a5a', disposables);
  makeSign(c2, ['← CAR 01 COMMAND', 'CAR 03 LAB & AIRLOCK →'], new THREE.Vector3(0, 3.08, 14.35), new THREE.Euler(0, Math.PI, 0), 3.6, 0.72, '#d87a24', disposables);
  makeSign(c3, ['CAR 03 · ASTROBIOLOGY, MABR & RAD LAB', '4.5 m REGOLITH SHIELD · 0.08 mSv/day'], new THREE.Vector3(0, 3.08, -14.35), new THREE.Euler(0, 0, 0), 3.8, 0.72, '#1d8a5a', disposables);

  // 3 Live Telemetry Canvas Screens (Car 01 cockpit pair + Car 03 Radiation Lab)
  const scrNav = makeLiveScreen(c1, new THREE.Vector3(-2.0, 1.32, -13.04), new THREE.Euler(0, 0, 0), 1.44, 0.70, disposables);
  const scrMag = makeLiveScreen(c1, new THREE.Vector3(2.0, 1.32, -13.04), new THREE.Euler(0, 0, 0), 1.44, 0.70, disposables);
  const scrRad = makeLiveScreen(c3, new THREE.Vector3(1.94, 1.62, 4.0), new THREE.Euler(0, -Math.PI * 0.5, 0), 2.1, 1.05, disposables);

  // 4 Benches across the 3 cars
  const mkBench = (parent: THREE.Group, seatLabel: string, localPos: THREE.Vector3) => {
    benches.push({
      seatLabel,
      position: localPos.clone(),
      quaternion: new THREE.Quaternion(),
      sitOffset: new THREE.Vector3(0, 0, 0),
      getSeatGlobalPos: () => parent.localToWorld(localPos.clone()),
      getInteractionPrompt: () => `[E] Sit on ${seatLabel}`,
    });
  };
  mkBench(c1, 'Lounge Sofa', new THREE.Vector3(-2.05, 0.45, -6.2));
  mkBench(c1, 'Lounge Chair', new THREE.Vector3(-1.9, 0.45, -3.25));
  mkBench(c2, 'Crew Berth West', new THREE.Vector3(-2.45, 0.95, 8.4));
  mkBench(c2, 'Crew Berth East', new THREE.Vector3(2.45, 0.95, 8.4));

  // Cabin light & diagnostic state
  let cabinLightMode: CabinLightMode = 0;
  let diagPulseTimer = 0;
  const lightLabels = ['Bright Day', 'Warm Sunset', 'Night Observatory'];

  // 8 Interactive Scientific & Cabin Buttons across all 3 cars
  makeButton(c1, 'Cycle Maglev Speed Preset', new THREE.Vector3(-0.7, 1.15, -12.6), '#38b6ff', buttonTargets, () => {
    const lbl = onCycleSpeed();
    return `Maglev speed preset: ${lbl}`;
  }, disposables);

  makeButton(c1, 'Toggle Cabin Lighting Mode', new THREE.Vector3(0.7, 1.15, -12.6), '#ffbe55', buttonTargets, () => {
    cabinLightMode = ((cabinLightMode + 1) % 3) as CabinLightMode;
    onCabinLightChanged(cabinLightMode);
    return `Cabin lighting: ${lightLabels[cabinLightMode]}`;
  }, disposables);

  makeButton(c1, 'Run EDS Bogie Diagnostic', new THREE.Vector3(-1.2, 1.15, -12.6), '#22e89c', buttonTargets, () => {
    diagPulseTimer = 2.6;
    return 'EDS levitation check: 62 mm gap NOMINAL · 6/6 bogies healthy';
  }, disposables);

  makeButton(c1, 'Dispense Galley Espresso', new THREE.Vector3(1.85, 1.25, 0.0), '#ff8a3d', buttonTargets, () => {
    return 'Espresso ready (1.00g meniscus — zero spill!)';
  }, disposables);

  makeButton(c2, 'Toggle Hydroponic Grow Spectrum', new THREE.Vector3(-1.9, 1.45, -2.5), '#26d97c', buttonTargets, () => {
    return 'Hydroponic LEDs cycled: Full-spectrum PAR 650 µmol/m²/s';
  }, disposables);

  makeButton(c2, 'Read Effective Floor Gravity', new THREE.Vector3(1.9, 1.45, -2.5), '#38b6ff', buttonTargets, () => {
    return `Measured floor gravity: ${onGetEffG().toFixed(3)} g`;
  }, disposables);

  makeButton(c3, 'Purge MABR Algae Bioreactors', new THREE.Vector3(-1.85, 1.40, -6.5), '#26d97c', buttonTargets, () => {
    return 'MABR photobioreactors purged · O₂ output 4.8 kg/day';
  }, disposables);

  makeButton(c3, 'Read Tunnel Radiation Dosimeter', new THREE.Vector3(1.85, 1.40, 4.0), '#38b6ff', buttonTargets, () => {
    return 'Buried 4.5 m regolith shield: 0.08 mSv/day (94% reduction!)';
  }, disposables);

  const updateCockpitScreens = (
    speedKmh: number,
    rpm: number,
    gEff: number,
    bankDeg: number,
    trackDeg: number,
    laps: number,
  ) => {
    scrNav.draw('ARES EXPRESS · NAV', [
      `SPEED : ${speedKmh.toFixed(1)} km/h`,
      `SPIN  : ${rpm.toFixed(3)} RPM`,
      `TRACK : ${Math.round(trackDeg).toString().padStart(3, '0')}°  LAP ${laps}`,
      `FLOOR : ${gEff.toFixed(3)} g`,
    ], '#38b6ff');
    scrMag.draw('EDS / LSM STATUS', [
      `BANK  : ${bankDeg.toFixed(2)}°`,
      `GAP   : 62.0 mm NOM`,
      `DEPTH : -12.0 m SUB`,
      `BOGIES: 6/6 ONLINE`,
    ], '#22e89c');
    scrRad.draw('RADIATION DOSIMETRY', [
      `SHIELD: 4.5 m REGOLITH`,
      `DOSE  : 0.08 mSv/day`,
      `ATTEN : 94.2% BLOCKED`,
      `TUNNEL: -12 m BELOW 0`,
    ], '#ffbe55');
  };

  updateCockpitScreens(187.8, 1.661, 1.0, 67.7, 0, 0);

  return {
    carPivots,
    vestibulePivots,
    carBodies,
    vestibuleBodies,
    benches,
    rig: {
      updateCockpitScreens,
      get cabinLightMode() {
        return cabinLightMode;
      },
      cabinLightLabel() {
        return lightLabels[cabinLightMode];
      },
      triggerBogiePulse() {
        diagPulseTimer = 2.6;
      },
      get diagPulseTimer() {
        return diagPulseTimer;
      },
      set diagPulseTimer(v: number) {
        diagPulseTimer = v;
      },
      dispose() {
        disposed = true;
        for (const d of disposables) d.dispose();
      },
    },
  };
}
