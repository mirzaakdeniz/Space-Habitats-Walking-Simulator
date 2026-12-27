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
  buildMaglevWagon,
  type CabinLightMode,
  type WagonAnimatedRig,
} from './maglevWagonBuilder';
import {
  buildMarsCraterWorld,
  FLOOR_Y,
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
 * - 600 m crater ring (R = 300 m, 1,885 m circumference), 1.661 RPM, 187.8 km/h.
 */
export class MartianMaglevHabitat extends BaseHabitat {
  public static readonly G_MARS = 3.721;
  public static readonly TRACK_RADIUS = TRACK_RADIUS;
  public static readonly A_CENT_1G = 9.073291;
  public static readonly BANK_ANGLE_RAD = 1.181571; // atan2(9.073291, 3.721) = 67.70 deg
  public static readonly DEFAULT_MARS_RPM = 1.660754;

  public override readonly id: HabitatId = 'martian_maglev';
  public override readonly title = 'ARES EXPRESS · MARS MAGLEV (600m)';

  public martianWorld: THREE.Group | null = null;
  public wagonPivot: THREE.Group | null = null;
  public bogieFrame: THREE.Group | null = null;
  public currentBankRad = MartianMaglevHabitat.BANK_ANGLE_RAD;
  public targetBankRad = MartianMaglevHabitat.BANK_ANGLE_RAD;
  public laps = 0;

  private materials: MaterialLibrary | null = null;
  private sky: SkyHandle | null = null;
  private physics: PhysicsWorld | null = null;
  private wagonBody: RAPIER.RigidBody | null = null;
  private craterRig: MarsCraterRig | null = null;
  private wagonRig: WagonAnimatedRig | null = null;
  private frameDeltaMat: THREE.Matrix4 | null = null;
  private readonly cabinLights: THREE.PointLight[] = [];
  private targetCabinMode: CabinLightMode = 0;
  private presetIdx = 0;
  private animTime = 0;
  private screenTimer = 0;
  private prevRotY = 0;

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

    // 1. Rotating Martian World (crater, rim shelf, banked C-rails, 180-arch dome, central base)
    this.martianWorld = new THREE.Group();
    this.martianWorld.name = 'MartianWorld';
    this.root.add(this.martianWorld);
    this.craterRig = buildMarsCraterWorld(this.martianWorld, mats, MartianMaglevHabitat.BANK_ANGLE_RAD);

    // 2. Fixed-banked bogie frame locked to 67.70° captive C-rails
    this.bogieFrame = new THREE.Group();
    this.bogieFrame.name = 'BogieTrackFrame';
    this.bogieFrame.position.set(TRACK_RADIUS, 0, 0);
    this.bogieFrame.rotation.z = MartianMaglevHabitat.BANK_ANGLE_RAD;
    this.root.add(this.bogieFrame);

    // 3. Active gimbaled residential wagon pivot
    this.wagonPivot = new THREE.Group();
    this.wagonPivot.name = 'WagonPivot';
    this.wagonPivot.position.set(TRACK_RADIUS, 0, 0);
    this.wagonPivot.rotation.z = this.currentBankRad;
    this.root.add(this.wagonPivot);

    const wRes = buildMaglevWagon(
      this.wagonPivot,
      this.bogieFrame,
      mats,
      physics,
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
    this.benches.push(...wRes.benches);
    this.wagonBody = wRes.wagonBody;
    this.wagonRig = wRes.rig;

    this.buildLighting(sunDir);
  }

  private buildLighting(sunDir: THREE.Vector3): void {
    const sun = new THREE.DirectionalLight('#ffe3c4', 2.2);
    sun.name = 'MartianSun';
    sun.position.copy(sunDir).multiplyScalar(140);
    sun.target.position.set(TRACK_RADIUS, 0, 0);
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

    for (const lz of [-12, -4, 4, 12]) {
      const l = new THREE.PointLight('#fff6ea', 16, 16, 1.0);
      l.position.set(0, 3.1, lz);
      l.castShadow = false;
      this.wagonPivot?.add(l);
      this.cabinLights.push(l);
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
    return 'Mars 0.38g + Spin = 1.00g · 600 m Crater';
  }

  public override getExtraTelemetry(_pos: THREE.Vector3): string {
    const spdKmh = this.omega * TRACK_RADIUS * 3.6;
    const bankDeg = THREE.MathUtils.radToDeg(this.currentBankRad);
    return `Maglev Speed: ${spdKmh.toFixed(1)} km/h  |  Bank: ${bankDeg.toFixed(1)}°  |  Gap: 62 mm EDS  |  Lap ${this.laps}`;
  }

  public override getResetToast(): string {
    return 'Position reset to Ares Express · Hab-01 Bow Promenade';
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
    const localP = this.wagonPivot ? this.wagonPivot.worldToLocal(pos.clone()) : new THREE.Vector3();
    if (localP.z < -10.5) return 'BOW OBSERVATORY & MAGLEV VIEWPORT';
    if (localP.z < 3.5) return 'LOUNGE · GALLEY · HYDROPONIC ATRIUM';
    if (localP.z < 10.5) return 'CREW SLEEPING ALCOVE & STUDY';
    return 'AFT CORIOLIS LAB & AIRLOCK';
  }

  public override getOrbitCameraDefaults(): OrbitCameraDefaults {
    return {
      target: new THREE.Vector3(TRACK_RADIUS, 0, 0),
      altTarget: new THREE.Vector3(0, -18, 0),
      dist: 46,
      altDist: 470,
      minDist: 18,
      maxDist: 650,
      yaw: -0.78,
      pitch: 0.28,
    };
  }

  public override getFrameDeltaMatrix(): THREE.Matrix4 | null {
    return this.frameDeltaMat;
  }

  public override getSpawnTransform(): SpawnTransform {
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), this.currentBankRad);
    const localOffset = new THREE.Vector3(0, 1.0, -7.5).applyQuaternion(q);
    return {
      position: new THREE.Vector3(TRACK_RADIUS, 0, 0).add(localOffset),
      quaternion: q,
    };
  }

  public override update(dt: number): void {
    this.animTime += dt;
    const twoPi = Math.PI * 2;

    // Spin the Martian crater & dome past the running Maglev coach
    if (this.martianWorld && this.omega > 0.0001) {
      const nextRot = ((this.martianWorld.rotation.y - this.omega * dt) % twoPi + twoPi) % twoPi;
      if (nextRot > this.prevRotY + Math.PI) {
        this.laps += 1;
      }
      this.prevRotY = nextRot;
      this.martianWorld.rotation.y = nextRot;
      this.sky?.setSpinAngle(-nextRot);
    }

    // Smooth active trunnion gimbal tilt when switching speed presets
    this.frameDeltaMat = null;
    if (this.wagonPivot && Math.abs(this.currentBankRad - this.targetBankRad) > 0.0005) {
      this.wagonPivot.updateMatrixWorld(true);
      const oldMat = this.wagonPivot.matrixWorld.clone();
      this.currentBankRad += (this.targetBankRad - this.currentBankRad) * Math.min(1, dt * 2.2);
      this.wagonPivot.rotation.z = this.currentBankRad;
      this.wagonPivot.updateMatrixWorld(true);
      this.frameDeltaMat = this.wagonPivot.matrixWorld.clone().multiply(oldMat.invert());

      if (this.wagonBody) {
        const q = this.wagonPivot.quaternion;
        this.wagonBody.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true);
        this.wagonBody.setNextKinematicRotation({ x: q.x, y: q.y, z: q.z, w: q.w });
      }
    }

    // Living Martian Base animations
    if (this.craterRig) {
      this.craterRig.beaconMat.emissiveIntensity =
        1.0 + Math.pow(0.5 + 0.5 * Math.sin(this.animTime * 3.8), 3) * 2.4;
      this.craterRig.commsDish.rotation.y = Math.sin(this.animTime * 0.16) * 0.45;

      // Patrolling 6-wheeled Mars Rover circling the central base
      const rAng = this.animTime * 0.11;
      const rr = 48;
      this.craterRig.patrolRover.position.set(Math.cos(rAng) * rr, FLOOR_Y, Math.sin(rAng) * rr);
      this.craterRig.patrolRover.rotation.y = -rAng;

      // Drifting warm Martian dust motes
      const dAttr = this.craterRig.dustPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = dAttr.array as Float32Array;
      for (let i = 0; i < arr.length; i += 3) {
        arr[i] = this.craterRig.dustBasePos[i] + Math.sin(this.animTime * 0.22 + i) * 8;
        arr[i + 2] = this.craterRig.dustBasePos[i + 2] + Math.cos(this.animTime * 0.18 + i) * 8;
      }
      dAttr.needsUpdate = true;
    }

    // Superconducting EDS coil glow pulse (+ diagnostic flash!)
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
    if (this.wagonBody && this.physics) {
      this.physics.removeBody(this.wagonBody);
    }
    super.dispose();
  }
}
