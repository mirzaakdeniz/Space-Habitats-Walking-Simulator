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
  BANK_RAD,
  buildMagicianWorld,
  MODULE_COUNT,
  MODULE_NAMES,
  MODULE_PITCH_DEG,
  moduleTransform,
  TRACK_CENTER_Y,
  TRACK_RADIUS,
  type MagicianAnimatedRig,
  type MagicianLightMode,
} from './magicianBuilder';

const MAGICIAN_LIGHT_PROFILES: Record<MagicianLightMode, { color: string; intensity: number }> = {
  0: { color: '#fff6ea', intensity: 16 },
  1: { color: '#ffd09c', intensity: 10 },
  2: { color: '#7aa8f0', intensity: 4.5 },
};

/**
 * Mars Artificial Gravity Habitat with Centrifugation (MAGICIAN)
 * Arias, Hester, Long, Diaz-Artiles et al., Texas A&M / UC Davis, 2024 IEEE Aerospace Conference.
 * - Elysium Planitia, Mars (3.721 m/s² along -Y)
 * - R = 33.1 m Aluminum 6061-T6 rail track (16 pylons + twin 65 m untwisting ramps)
 * - 5.00 RPM (17.33 m/s = 62.4 km/h) -> 1.000g at 67.70° cant
 * - 7 interconnected walkable cylindrical modules (5 m OD × 8 m)
 */
export class MagicianHabitat extends BaseHabitat {
  public static readonly G_MARS = 3.721;
  public static readonly TRACK_RADIUS = TRACK_RADIUS;
  public static readonly DEFAULT_MAGICIAN_RPM = 5.0;
  public static readonly BANK_ANGLE_RAD = BANK_RAD;

  public override readonly id: HabitatId = 'mars_magician';
  public override readonly title = 'MAGICIAN · MARS CENTRIFUGE (2024)';

  public trainRoot: THREE.Group | null = null;
  public elysiumWorld: THREE.Group | null = null;
  public rig: MagicianAnimatedRig | null = null;

  private sky: SkyHandle | null = null;
  private readonly cabinLights: THREE.PointLight[] = [];
  private targetLightMode: MagicianLightMode = 0;
  private presetIdx = 0;
  private animTime = 0;
  private screenTimer = 0;
  private readonly tmpMat = new THREE.Matrix4();
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpScale = new THREE.Vector3();

  constructor() {
    super();
    this.root.name = 'MagicianHabitat';
    this.setRpm(MagicianHabitat.DEFAULT_MAGICIAN_RPM, 'MAGICIAN Nominal 1.00g');
  }

  public build(mats: MaterialLibrary, physics: PhysicsWorld, sky?: SkyHandle): void {
    this.sky = sky ?? null;
    this.buttonTargets.length = 0;
    this.benches.length = 0;

    const sunDir = new THREE.Vector3(-0.62, 0.44, -0.65).normalize();
    if (this.sky) this.sky.setSunDir(sunDir);

    this.trainRoot = new THREE.Group();
    this.trainRoot.name = 'MagicianTrain';
    this.root.add(this.trainRoot);

    this.elysiumWorld = new THREE.Group();
    this.elysiumWorld.name = 'ElysiumWorld';
    this.root.add(this.elysiumWorld);

    const res = buildMagicianWorld(
      this.trainRoot,
      this.elysiumWorld,
      mats,
      physics,
      this.buttonTargets,
      () => {
        this.presetIdx = (this.presetIdx + 1) % 4;
        this.applyPreset(this.presetIdx);
        return this.presetLabel;
      },
      (mode) => {
        this.targetLightMode = mode;
      },
    );
    this.benches.push(...res.benches);
    this.rig = res.rig;

    this.buildLighting(sunDir);
  }

  private buildLighting(sunDir: THREE.Vector3): void {
    const sun = new THREE.DirectionalLight('#ffe3c4', 2.2);
    sun.name = 'MarsSun';
    sun.position.copy(sunDir).multiplyScalar(120);
    sun.target.position.set(TRACK_RADIUS, TRACK_CENTER_Y, 0);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.near = 20;
    sun.shadow.camera.far = 280;
    sun.shadow.camera.left = -75;
    sun.shadow.camera.right = 75;
    sun.shadow.camera.top = 75;
    sun.shadow.camera.bottom = -75;
    sun.shadow.bias = -0.0005;
    this.root.add(sun);
    this.root.add(sun.target);

    const hemi = new THREE.HemisphereLight('#f2ccb0', '#6e4533', 0.9);
    this.root.add(hemi);

    // 4 balanced warm-white lights covering all 7 modules smoothly
    for (const m of [0, 2, 4, 6]) {
      const xf = moduleTransform(m);
      const l = new THREE.PointLight('#fff6ea', 16, 18, 1.0);
      l.position.copy(new THREE.Vector3(0, 2.55, 0).applyQuaternion(xf.quaternion).add(xf.position));
      l.castShadow = false;
      this.root.add(l);
      this.cabinLights.push(l);
    }
  }

  public override setRpm(value: number, label = 'Custom Spin'): void {
    super.setRpm(THREE.MathUtils.clamp(value, 0, 6), label);
  }

  public override getRpmPresets(): RpmPreset[] {
    return [
      { rpm: 5.0, label: 'MAGICIAN Nominal 1.00g', desc: '17.3 m/s · 67.7°' },
      { rpm: 4.0, label: 'Comfort 0.70g', desc: '13.9 m/s · 57.4°' },
      { rpm: 0.0, label: 'Track Stop (Mars)', desc: '0.0 m/s · 0.38g' },
      { rpm: 5.65, label: 'High-G 1.25g', desc: '19.6 m/s · 72.3°' },
    ];
  }

  public override getEnvSummary(): string {
    return 'Elysium Planitia · 9.4 psia · 28.5% O₂';
  }

  public override getExtraTelemetry(_pos: THREE.Vector3): string {
    const vT = this.omega * TRACK_RADIUS;
    const bankDeg = THREE.MathUtils.radToDeg(Math.atan2(this.omega * this.omega * TRACK_RADIUS, MagicianHabitat.G_MARS));
    return `Speed: ${vT.toFixed(1)} m/s (${(vT * 3.6).toFixed(1)} km/h)  |  Cant: ${bankDeg.toFixed(1)}°  |  7 KRUSTY (70 kW)`;
  }

  public override getResetToast(): string {
    return 'Position reset to Module 02 · Galley (5.00 RPM · 1.00g)';
  }

  public override getPresetHotkeyLabel(): string {
    return 'RPM';
  }

  public override isZeroGAt(_pos: THREE.Vector3): boolean {
    return false;
  }

  public override getGroundRotationY(): number {
    return this.elysiumWorld ? this.elysiumWorld.rotation.y : 0;
  }

  public override getRadius(pos: THREE.Vector3): number {
    return Math.hypot(pos.x, pos.z);
  }

  public override getCentrifugalAccel(pos: THREE.Vector3): THREE.Vector3 {
    const w2 = this.omega * this.omega;
    return new THREE.Vector3(pos.x * w2, 0, pos.z * w2);
  }

  public override getCoriolisAccel(vel: THREE.Vector3): THREE.Vector3 {
    return new THREE.Vector3(-2 * this.omega * vel.z, 0, 2 * this.omega * vel.x);
  }

  public override getApparentAccel(pos: THREE.Vector3, vel: THREE.Vector3): THREE.Vector3 {
    return new THREE.Vector3(0, -MagicianHabitat.G_MARS, 0)
      .add(this.getCentrifugalAccel(pos))
      .add(this.getCoriolisAccel(vel));
  }

  public override getLocalUp(pos: THREE.Vector3): THREE.Vector3 {
    const netDown = new THREE.Vector3(0, -MagicianHabitat.G_MARS, 0).add(this.getCentrifugalAccel(pos));
    if (netDown.lengthSq() < 1e-4) return new THREE.Vector3(0, 1, 0);
    return netDown.negate().normalize();
  }

  public override getSpinwardDir(pos: THREE.Vector3): THREE.Vector3 {
    const h = new THREE.Vector3(pos.x, 0, pos.z);
    if (h.length() < 0.01) return new THREE.Vector3(0, 0, -1);
    return new THREE.Vector3(0, 1, 0).cross(h.normalize()).normalize();
  }

  public override getStaticGravityG(r: number): number {
    const aC = this.omega * this.omega * r;
    return Math.hypot(MagicianHabitat.G_MARS, aC) / BaseHabitat.G_STANDARD;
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

  public override getSectorInfo(pos: THREE.Vector3): string {
    const deg = THREE.MathUtils.radToDeg(Math.atan2(pos.z, pos.x));
    let best = 0;
    let bestD = 999;
    for (let m = 0; m < MODULE_COUNT; m++) {
      const md = (m - 3) * MODULE_PITCH_DEG;
      const d = Math.abs(deg - md);
      if (d < bestD) {
        bestD = d;
        best = m;
      }
    }
    return MODULE_NAMES[best];
  }

  public override getDeckLabel(pos: THREE.Vector3): string {
    const twoPi = Math.PI * 2;
    const raw = this.elysiumWorld ? -this.elysiumWorld.rotation.y : 0;
    const lapDeg = THREE.MathUtils.radToDeg(((raw % twoPi) + twoPi) % twoPi);
    return `R = ${this.getRadius(pos).toFixed(1)} m  |  Track Azimuth: ${String(Math.round(lapDeg)).padStart(3, '0')}°  |  66.2 m Ring`;
  }

  public override getOrbitCameraDefaults(): OrbitCameraDefaults {
    return {
      target: new THREE.Vector3(TRACK_RADIUS, TRACK_CENTER_Y, 0),
      altTarget: new THREE.Vector3(0, 2.5, 0),
      dist: 38,
      altDist: 102,
      minDist: 14,
      maxDist: 240,
      yaw: -0.68,
      pitch: 0.28,
    };
  }

  public override getSpawnTransform(): SpawnTransform {
    // Spawn inside Module 02 (Galley) facing forward (-Z) into Module 01 (Command)
    const xf = moduleTransform(1);
    return {
      position: new THREE.Vector3(0.35, 1.0, 2.2).applyQuaternion(xf.quaternion).add(xf.position),
      quaternion: xf.quaternion.clone(),
    };
  }

  public override update(dt: number): void {
    this.animTime += dt;
    const twoPi = Math.PI * 2;

    if (this.elysiumWorld && this.omega > 0.0001) {
      const nextRot = ((this.elysiumWorld.rotation.y - this.omega * dt) % twoPi + twoPi) % twoPi;
      this.elysiumWorld.rotation.y = nextRot;
      this.sky?.setSpinAngle(-nextRot);
    }

    const rig = this.rig;
    if (!rig) return;

    // Animated ergometer flywheel
    rig.ergoFlywheel.rotateX(dt * 3.2);

    // Animated rising bubbles in Module 05 MABR columns
    const m4q = moduleTransform(4).quaternion;
    const upDir = new THREE.Vector3(0, 1, 0).applyQuaternion(m4q);
    for (let i = 0; i < rig.bubbleData.length; i++) {
      const b = rig.bubbleData[i];
      const travel = (this.animTime * b.speed + b.phase) % 1.85;
      this.tmpPos.copy(b.base).addScaledVector(upDir, travel);
      this.tmpScale.setScalar(b.scale);
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      rig.mabrBubbles.setMatrixAt(i, this.tmpMat);
    }
    rig.mabrBubbles.instanceMatrix.needsUpdate = true;

    // Plasma Broom & EDS pulses
    rig.plasmaMat.emissiveIntensity = rig.plasmaEnabled
      ? 2.0 + Math.sin(this.animTime * 9.0) * 0.45
      : 0.15;
    if (rig.edsPulseTimer > 0) {
      rig.edsPulseTimer = Math.max(0, rig.edsPulseTimer - dt);
      rig.edsMat.emissiveIntensity = 2.0 + Math.sin(this.animTime * 18.0) * 1.4;
    } else {
      rig.edsMat.emissiveIntensity = 1.6 + Math.sin(this.animTime * 2.4) * 0.2;
    }

    // Surface comms dish & dust motes
    rig.commsDish.rotation.y = Math.sin(this.animTime * 0.18) * 0.45;
    const dAttr = rig.dustPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
    const arr = dAttr.array as Float32Array;
    for (let i = 0; i < arr.length; i += 3) {
      arr[i] = rig.dustBasePos[i] + Math.sin(this.animTime * 0.25 + i) * 5;
      arr[i + 2] = rig.dustBasePos[i + 2] + Math.cos(this.animTime * 0.2 + i) * 5;
    }
    dAttr.needsUpdate = true;

    // Smooth cabin lighting mood transition
    const prof = MAGICIAN_LIGHT_PROFILES[this.targetLightMode];
    const k = Math.min(1, dt * 3.0);
    const tgtCol = new THREE.Color(prof.color);
    for (const l of this.cabinLights) {
      l.color.lerp(tgtCol, k);
      l.intensity += (prof.intensity - l.intensity) * k;
    }

    // Throttled live canvas displays (~4 Hz)
    this.screenTimer += dt;
    if (this.screenTimer >= 0.24) {
      this.screenTimer = 0;
      const raw = this.elysiumWorld ? -this.elysiumWorld.rotation.y : 0;
      const azDeg = THREE.MathUtils.radToDeg(((raw % twoPi) + twoPi) % twoPi);
      const bankDeg = THREE.MathUtils.radToDeg(Math.atan2(this.omega * this.omega * TRACK_RADIUS, MagicianHabitat.G_MARS));
      rig.updateDisplays(this.animTime, this.rpm, this.getStaticGravityG(TRACK_RADIUS), bankDeg, azDeg);
    }
  }

  public override dispose(): void {
    this.rig?.dispose();
    super.dispose();
  }
}
