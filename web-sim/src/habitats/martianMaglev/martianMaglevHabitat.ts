import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { PhysicsWorld } from '../../core/physics';
import type {
  HabitatId,
  OrbitCameraDefaults,
  RpmPreset,
  SpawnTransform,
} from '../../core/types';
import type { MaterialLibrary } from '../../world/materials';
import type { SkyHandle } from '../../world/skies';
import { BaseHabitat } from '../baseHabitat';
import {
  buildArticulatedMaglevTrain,
  CAR_PITCH_RAD,
  carAngle,
  carFrameBasis,
  trackOrigin,
  vestibuleAngle,
  type CabinLightMode,
  type WagonAnimatedRig,
} from './maglevWagonBuilder';
import {
  buildMarsCraterWorld,
  FLOOR_Y,
  TRACK_CENTER_Y,
  TRACK_RADIUS,
  type MarsCraterRig,
} from './marsCraterBuilder';

const CABIN_LIGHT_PROFILES: Record<CabinLightMode, { color: string; intensity: number; coveIntensity: number }> = {
  0: { color: '#fff6ea', intensity: 16, coveIntensity: 1.15 },
  1: { color: '#ffd09c', intensity: 11, coveIntensity: 0.72 },
  2: { color: '#7aa8f0', intensity: 5.5, coveIntensity: 0.25 },
};

/**
 * Martian Crater Maglev Centrifuge Habitat ("Ares Express").
 * - Mars gravity: 3.721 m/s² (0.379g) along -Y.
 * - Target 1.000g floor gravity: centrifugal a_c = 9.073291 m/s², bank = 67.70°.
 * - 600 m underground ring (R = 300 m, TRACK_CENTER_Y = -12.0 m), 1.661 RPM, 187.8 km/h.
 * - 3 articulated curved cars + 2 rubber bellows vestibules authored in Blender 5.3.1.
 */
export class MartianMaglevHabitat extends BaseHabitat {
  public static readonly G_MARS = 3.721;
  public static readonly TRACK_RADIUS = TRACK_RADIUS;
  public static readonly TRACK_CENTER_Y = TRACK_CENTER_Y;
  public static readonly A_CENT_1G = 9.073291;
  public static readonly BANK_ANGLE_RAD = 1.181571; // atan2(9.073291, 3.721) = 67.70 deg
  public static readonly DEFAULT_MARS_RPM = 1.660754;

  public override readonly id: HabitatId = 'martian_maglev';
  public override readonly title = 'ARES EXPRESS · MARS MAGLEV (600m)';

  public martianWorld: THREE.Group | null = null;
  public wagonPivot: THREE.Group | null = null; // Alias for Car 02 (center)
  public carPivots: THREE.Group[] = [];
  public vestibulePivots: THREE.Group[] = [];
  public currentBankRad = MartianMaglevHabitat.BANK_ANGLE_RAD;
  public targetBankRad = MartianMaglevHabitat.BANK_ANGLE_RAD;
  public laps = 0;

  private materials: MaterialLibrary | null = null;
  private sky: SkyHandle | null = null;
  private physics: PhysicsWorld | null = null;
  private carBodies: RAPIER.RigidBody[] = [];
  private vestibuleBodies: RAPIER.RigidBody[] = [];
  private craterRig: MarsCraterRig | null = null;
  private wagonRig: WagonAnimatedRig | null = null;
  private frameDeltaMat: THREE.Matrix4 | null = null;
  private readonly cabinLights: THREE.PointLight[] = [];
  private targetCabinMode: CabinLightMode = 0;
  private presetIdx = 0;
  private animTime = 0;
  private screenTimer = 0;
  private prevRotY = 0;
  private lastPlayerPos = new THREE.Vector3(TRACK_RADIUS, TRACK_CENTER_Y, 0);

  constructor() {
    super();
    this.root.name = 'MartianMaglevHabitat';
    this.setRpm(MartianMaglevHabitat.DEFAULT_MARS_RPM, 'Earth 1.00g Cruise');
  }

  public build(mats: MaterialLibrary, physics: PhysicsWorld, sky?: SkyHandle): void {
    this.materials = mats;
    this.physics = physics;
    this.sky = sky ?? null;
    this.buttonTargets.length = 0;
    this.benches.length = 0;
    this.currentBankRad = this.targetBankRad;

    const sunDir = new THREE.Vector3(-0.62, 0.44, -0.65).normalize();
    if (this.sky) this.sky.setSunDir(sunDir);

    // 1. Rotating Martian World (crater, flat terrace at y ≈ +0.5 m, buried -12 m tunnel, central base)
    this.martianWorld = new THREE.Group();
    this.martianWorld.name = 'MartianWorld';
    this.root.add(this.martianWorld);
    this.craterRig = buildMarsCraterWorld(this.martianWorld, mats, MartianMaglevHabitat.BANK_ANGLE_RAD);

    // 2. Articulated Curved 3-Car Train (Blender 5.3.1 GLB + 5 kinematic Rapier bodies)
    const tRes = buildArticulatedMaglevTrain(
      this.root,
      mats,
      physics,
      this.currentBankRad,
      this.buttonTargets,
      () => {
        this.presetIdx = (this.presetIdx + 1) % 4;
        this.applyPreset(this.presetIdx);
        return this.presetLabel;
      },
      (mode) => {
        this.targetCabinMode = mode;
      },
      () => this.getStaticGravityG(TRACK_RADIUS),
    );
    this.carPivots = tRes.carPivots;
    this.vestibulePivots = tRes.vestibulePivots;
    this.carBodies = tRes.carBodies;
    this.vestibuleBodies = tRes.vestibuleBodies;
    this.wagonPivot = this.carPivots[1] ?? null;
    this.benches.push(...tRes.benches);
    this.wagonRig = tRes.rig;

    this.buildLighting(sunDir);
  }

  private buildLighting(sunDir: THREE.Vector3): void {
    const sun = new THREE.DirectionalLight('#ffe3c4', 2.2);
    sun.name = 'MartianSun';
    sun.position.copy(sunDir).multiplyScalar(140);
    sun.target.position.set(TRACK_RADIUS, TRACK_CENTER_Y, 0);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.near = 20;
    sun.shadow.camera.far = 360;
    sun.shadow.camera.left = -90;
    sun.shadow.camera.right = 90;
    sun.shadow.camera.top = 90;
    sun.shadow.camera.bottom = -90;
    sun.shadow.bias = -0.0005;
    this.root.add(sun);
    this.root.add(sun.target);

    const hemi = new THREE.HemisphereLight('#f2ccb0', '#6e4533', 0.85);
    this.root.add(hemi);

    // 2 cabin lights inside each of the 3 curved cars (6 total)
    for (const cp of this.carPivots) {
      for (const lz of [-7.5, 7.5]) {
        const l = new THREE.PointLight('#fff6ea', 16, 20, 1.0);
        l.position.set(0, 3.0, lz);
        l.castShadow = false;
        cp.add(l);
        this.cabinLights.push(l);
      }
    }
  }

  public override setRpm(value: number, label = 'Custom Speed'): void {
    super.setRpm(THREE.MathUtils.clamp(value, 0, 2.5), label);
    const aC = this.omega * this.omega * TRACK_RADIUS;
    this.targetBankRad = Math.atan2(aC, MartianMaglevHabitat.G_MARS);
  }

  public override getRpmPresets(): RpmPreset[] {
    return [
      { rpm: MartianMaglevHabitat.DEFAULT_MARS_RPM, label: 'Earth 1.00g Cruise', desc: '188 km/h · 67.7° Bank' },
      { rpm: 1.27, label: 'Reduced 0.70g', desc: '144 km/h · 57.2° Bank' },
      { rpm: 0.0, label: 'Station Stop (Mars)', desc: '0 km/h · 0.38g' },
      { rpm: 1.9, label: 'High-G 1.25g', desc: '215 km/h · 72.3° Bank' },
    ];
  }

  public override getEnvSummary(): string {
    return 'Underground -12 m · 4.5 m Regolith · 0.08 mSv/day';
  }

  public override getExtraTelemetry(_pos: THREE.Vector3): string {
    const spdKmh = this.omega * TRACK_RADIUS * 3.6;
    const bankDeg = THREE.MathUtils.radToDeg(this.currentBankRad);
    const xrayTxt = this.isXRayEnabled() ? '  |  X-RAY ON' : '';
    return `Maglev: ${spdKmh.toFixed(1)} km/h  |  Bank: ${bankDeg.toFixed(1)}°  |  62 mm EDS  |  Lap ${this.laps}${xrayTxt}`;
  }

  public override getResetToast(): string {
    return 'Position reset to Ares Express · Car 02 Biosphere & Quarters';
  }

  public toggleXRay(): boolean {
    if (!this.craterRig) return false;
    const next = !this.craterRig.isXRay();
    this.craterRig.setXRay(next);
    return next;
  }

  public isXRayEnabled(): boolean {
    return this.craterRig?.isXRay() ?? false;
  }

  public override getGroundRotationY(): number {
    return this.martianWorld ? this.martianWorld.rotation.y : 0;
  }

  public override setPlayerState(pos: THREE.Vector3, _onFloor: boolean): void {
    this.lastPlayerPos.copy(pos);
  }

  public override getPresetHotkeyLabel(): string {
    return 'Speed';
  }

  public override isZeroGAt(_pos: THREE.Vector3): boolean {
    return false;
  }

  public override getRadius(pos: THREE.Vector3): number {
    return Math.hypot(pos.x, pos.z);
  }

  public override getCentrifugalAccel(pos: THREE.Vector3): THREE.Vector3 {
    const w2 = this.omega * this.omega;
    return new THREE.Vector3(pos.x * w2, 0, pos.z * w2);
  }

  public override getCoriolisAccel(vel: THREE.Vector3): THREE.Vector3 {
    // Spin axis is +Y: -2 * (0, omega, 0) x (vx, vy, vz) = (-2*omega*vz, 0, 2*omega*vx)
    return new THREE.Vector3(-2 * this.omega * vel.z, 0, 2 * this.omega * vel.x);
  }

  public override getApparentAccel(pos: THREE.Vector3, vel: THREE.Vector3): THREE.Vector3 {
    return new THREE.Vector3(0, -MartianMaglevHabitat.G_MARS, 0)
      .add(this.getCentrifugalAccel(pos))
      .add(this.getCoriolisAccel(vel));
  }

  public override getLocalUp(pos: THREE.Vector3): THREE.Vector3 {
    const netDown = new THREE.Vector3(0, -MartianMaglevHabitat.G_MARS, 0).add(
      this.getCentrifugalAccel(pos),
    );
    if (netDown.lengthSq() < 1e-4) return new THREE.Vector3(0, 1, 0);
    return netDown.negate().normalize();
  }

  public override getSpinwardDir(pos: THREE.Vector3): THREE.Vector3 {
    const h = new THREE.Vector3(pos.x, 0, pos.z);
    if (h.length() < 0.01) return new THREE.Vector3(0, 0, -1);
    const rHat = h.normalize();
    return new THREE.Vector3(0, 1, 0).cross(rHat).normalize();
  }

  public override getStaticGravityG(r: number): number {
    const aC = this.omega * this.omega * r;
    return Math.hypot(MartianMaglevHabitat.G_MARS, aC) / BaseHabitat.G_STANDARD;
  }

  public override getEffectiveGravityG(pos: THREE.Vector3, vel: THREE.Vector3): number {
    const r = this.getRadius(pos);
    const localDown = this.getLocalUp(pos).negate();
    const aApp = this.getApparentAccel(pos, vel);
    let downAccel = aApp.dot(localDown);
    if (r > 0.01) {
      const vT = vel.dot(this.getSpinwardDir(pos));
      const rHat = new THREE.Vector3(pos.x / r, 0, pos.z / r);
      downAccel += ((vT * vT) / r) * rHat.dot(localDown);
    }
    return Math.max(0, downAccel / BaseHabitat.G_STANDARD);
  }

  public override getSectorInfo(_pos: THREE.Vector3): string {
    const twoPi = Math.PI * 2;
    const raw = this.martianWorld ? -this.martianWorld.rotation.y : 0;
    const deg = THREE.MathUtils.radToDeg(((raw % twoPi) + twoPi) % twoPi);
    const mMarker = (deg / 360) * (twoPi * TRACK_RADIUS);
    return `HAB-01 · TRACK ${Math.round(mMarker)} / 1,885 m (${String(Math.round(deg)).padStart(3, '0')}°)`;
  }

  public override getDeckLabel(pos: THREE.Vector3): string {
    const ang = Math.atan2(pos.z, pos.x);
    if (ang < -CAR_PITCH_RAD * 0.5) return 'CAR 01 · COMMAND, LOUNGE & GALLEY';
    if (ang <= CAR_PITCH_RAD * 0.5) return 'CAR 02 · BIOSPHERE, STUDY & QUARTERS';
    return 'CAR 03 · ASTROBIOLOGY, RADIATION LAB & AIRLOCK';
  }

  public override getOrbitCameraDefaults(): OrbitCameraDefaults {
    return {
      target: new THREE.Vector3(TRACK_RADIUS, TRACK_CENTER_Y, 0),
      altTarget: new THREE.Vector3(0, -10, 0),
      dist: 65,
      altDist: 520,
      minDist: 16,
      maxDist: 720,
      yaw: -0.78,
      pitch: 0.25,
    };
  }

  public override getFrameDeltaMatrix(): THREE.Matrix4 | null {
    return this.frameDeltaMat;
  }

  public override getSpawnTransform(): SpawnTransform {
    const q = carFrameBasis(carAngle(1), this.currentBankRad);
    // Spawn in Car 02 (Biosphere) looking forward (-Z) into Car 01 (Command & Lounge)
    const localOffset = new THREE.Vector3(0, 1.0, 2.5).applyQuaternion(q);
    return {
      position: trackOrigin(carAngle(1)).add(localOffset),
      quaternion: q,
    };
  }

  public override update(dt: number): void {
    this.animTime += dt;
    const twoPi = Math.PI * 2;

    // Spin the Martian crater & underground tunnel past the articulated Maglev train
    if (this.martianWorld && this.omega > 0.0001) {
      const nextRot = ((this.martianWorld.rotation.y - this.omega * dt) % twoPi + twoPi) % twoPi;
      if (nextRot > this.prevRotY + Math.PI) {
        this.laps += 1;
      }
      this.prevRotY = nextRot;
      this.martianWorld.rotation.y = nextRot;
      this.sky?.setSpinAngle(-nextRot);
    }

    // Smooth active trunnion gimbal tilt across all 3 cars + 2 vestibules
    this.frameDeltaMat = null;
    if (this.carPivots.length === 3 && Math.abs(this.currentBankRad - this.targetBankRad) > 0.0005) {
      // Pick the car pivot nearest the player for smooth frameDeltaMatrix carry
      let refIdx = 1;
      const pAng = Math.atan2(this.lastPlayerPos.z, this.lastPlayerPos.x);
      if (pAng < -CAR_PITCH_RAD * 0.5) refIdx = 0;
      else if (pAng > CAR_PITCH_RAD * 0.5) refIdx = 2;

      const refPivot = this.carPivots[refIdx];
      refPivot.updateMatrixWorld(true);
      const oldMat = refPivot.matrixWorld.clone();

      this.currentBankRad += (this.targetBankRad - this.currentBankRad) * Math.min(1, dt * 2.2);

      for (let i = 0; i < 3; i++) {
        const q = carFrameBasis(carAngle(i), this.currentBankRad);
        this.carPivots[i].quaternion.copy(q);
        const body = this.carBodies[i];
        if (body) {
          body.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true);
        }
      }
      for (let j = 0; j < 2; j++) {
        const q = carFrameBasis(vestibuleAngle(j), this.currentBankRad);
        this.vestibulePivots[j].quaternion.copy(q);
        const body = this.vestibuleBodies[j];
        if (body) {
          body.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true);
        }
      }

      refPivot.updateMatrixWorld(true);
      this.frameDeltaMat = refPivot.matrixWorld.clone().multiply(oldMat.invert());
    }

    // Living Martian Base animations
    if (this.craterRig) {
      this.craterRig.beaconMat.emissiveIntensity =
        1.0 + Math.pow(0.5 + 0.5 * Math.sin(this.animTime * 3.8), 3) * 2.4;
      this.craterRig.commsDish.rotation.y = Math.sin(this.animTime * 0.16) * 0.45;

      const rAng = this.animTime * 0.11;
      const rr = 48;
      this.craterRig.patrolRover.position.set(Math.cos(rAng) * rr, FLOOR_Y, Math.sin(rAng) * rr);
      this.craterRig.patrolRover.rotation.y = -rAng;

      const dAttr = this.craterRig.dustPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = dAttr.array as Float32Array;
      for (let i = 0; i < arr.length; i += 3) {
        arr[i] = this.craterRig.dustBasePos[i] + Math.sin(this.animTime * 0.22 + i) * 8;
        arr[i + 2] = this.craterRig.dustBasePos[i + 2] + Math.cos(this.animTime * 0.18 + i) * 8;
      }
      dAttr.needsUpdate = true;
    }

    // Superconducting EDS coil glow pulse (+ diagnostic flash)
    if (this.wagonRig && this.wagonRig.diagPulseTimer > 0) {
      this.wagonRig.diagPulseTimer = Math.max(0, this.wagonRig.diagPulseTimer - dt);
    }
    if (this.materials) {
      const pulseBoost = this.wagonRig && this.wagonRig.diagPulseTimer > 0 ? 1.8 : 0;
      this.materials.maglevGlow.emissiveIntensity = 1.65 + Math.sin(this.animTime * 4.5) * 0.35 + pulseBoost;

      const prof = CABIN_LIGHT_PROFILES[this.targetCabinMode];
      const k = Math.min(1, dt * 3.0);
      const tgtCol = new THREE.Color(prof.color);
      for (const l of this.cabinLights) {
        l.color.lerp(tgtCol, k);
        l.intensity += (prof.intensity - l.intensity) * k;
      }
      this.materials.ceilingPanel.emissiveIntensity +=
        (prof.coveIntensity - this.materials.ceilingPanel.emissiveIntensity) * k;
    }

    // Throttle live cockpit canvas screen updates (~6 Hz)
    this.screenTimer += dt;
    if (this.wagonRig && this.screenTimer >= 0.16) {
      this.screenTimer = 0;
      const raw = this.martianWorld ? -this.martianWorld.rotation.y : 0;
      const trackDeg = THREE.MathUtils.radToDeg(((raw % twoPi) + twoPi) % twoPi);
      this.wagonRig.updateCockpitScreens(
        this.omega * TRACK_RADIUS * 3.6,
        this.rpm,
        this.getStaticGravityG(TRACK_RADIUS),
        THREE.MathUtils.radToDeg(this.currentBankRad),
        trackDeg,
        this.laps,
      );
    }
  }

  public override dispose(): void {
    this.craterRig?.dispose();
    this.wagonRig?.dispose();
    if (this.physics) {
      for (const b of this.carBodies) this.physics.removeBody(b);
      for (const b of this.vestibuleBodies) this.physics.removeBody(b);
    }
    super.dispose();
  }
}
