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
  buildLunarHabitatWorld,
  FLOOR_Y,
  type CircadianMode,
  type LunarAnimatedRig,
} from './lavaTubeBuilder';
import { OpenPlatformElevator } from './openPlatformElevator';

const CIRCADIAN_PROFILES: Record<
  CircadianMode,
  { cavernColor: string; cavernIntensity: number; hemiTop: string; hemiIntensity: number; skylightIntensity: number; beamIntensity: number }
> = {
  0: {
    cavernColor: '#fff6e8',
    cavernIntensity: 38,
    hemiTop: '#e4eef8',
    hemiIntensity: 0.95,
    skylightIntensity: 34,
    beamIntensity: 0.16,
  },
  1: {
    cavernColor: '#ffc280',
    cavernIntensity: 32,
    hemiTop: '#f0b88a',
    hemiIntensity: 0.68,
    skylightIntensity: 24,
    beamIntensity: 0.22,
  },
  2: {
    cavernColor: '#6ea8f0',
    cavernIntensity: 20,
    hemiTop: '#4c6ea0',
    hemiIntensity: 0.42,
    skylightIntensity: 14,
    beamIntensity: 0.09,
  },
};

/**
 * Marius Hills Lunar Lava Tube Habitat (Feng et al., 2024).
 * Authentic Moon gravity (1.622 m/s² = 0.1654g), 40 m vertical skylight pit,
 * watertight 50 m Surface Geodesic Glass Dome, upgraded open-top 2-button elevator,
 * animated biosphere/ISRU systems, circadian lighting kiosk, Jump Lab scoreboard,
 * and interactive Earth-Observatory telescope.
 */
export class LunarLavaTubeHabitat extends BaseHabitat {
  public static readonly G_MOON = 1.622;
  public static readonly G_MARS = 3.721;
  public static readonly G_MICRO = 0.785;

  public override readonly id: HabitatId = 'lunar_lava_tube';
  public override readonly title = 'MARIUS HILLS · LUNAR LAVA TUBE';

  public currentGravityMps2 = LunarLavaTubeHabitat.G_MOON;
  public presetIdx = 0;
  public elevator: OpenPlatformElevator | null = null;
  public rig: LunarAnimatedRig | null = null;

  private readonly cavernLights: THREE.PointLight[] = [];
  private skylightFill: THREE.PointLight | null = null;
  private hemiLight: THREE.HemisphereLight | null = null;
  private targetCircadian: CircadianMode = 0;
  private animTime = 0;
  private readonly tmpMat4 = new THREE.Matrix4();
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpScale = new THREE.Vector3();

  // Jump Lab tracking state
  private jumpingInLab = false;
  private labPeakH = 0;
  public lastLabJumpM = 0;
  public bestLabJumpM = 0;

  constructor() {
    super();
    this.root.name = 'LunarLavaTubeHabitat';
    this.rpm = 0;
    this.omega = 0;
    this.presetLabel = 'Lunar 0.165g';
  }

  public build(mats: MaterialLibrary, physics: PhysicsWorld, sky?: SkyHandle): void {
    this.buttonTargets.length = 0;
    this.benches.length = 0;

    const sunDir = new THREE.Vector3(-0.62, 0.56, -0.55).normalize();
    if (sky) sky.setSunDir(sunDir);

    const res = buildLunarHabitatWorld(
      this.root,
      mats,
      physics,
      this.buttonTargets,
      sunDir,
      () => {
        this.applyPreset((this.presetIdx + 1) % 4);
        return this.presetLabel;
      },
      (mode) => {
        this.targetCircadian = mode;
      },
    );
    this.benches.push(...res.benches);
    this.rig = res.rig;

    // Generate double-sided watertight Rapier trimesh colliders ONLY for the
    // 3 containment shells (DomeGlassShell, BasaltPitShaft, LavaTubeVault).
    physics.addStaticTrimeshFromObject(res.trimeshRoot);

    this.elevator = new OpenPlatformElevator(this.root, mats, physics, this.buttonTargets);
    this.buildLighting(sunDir);
  }

  private buildLighting(sunDir: THREE.Vector3): void {
    const sun = new THREE.DirectionalLight('#fffcf5', 2.6);
    sun.name = 'LunarSun';
    sun.position.copy(sunDir).multiplyScalar(140);
    sun.target.position.set(0, -10, 0);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.near = 20;
    sun.shadow.camera.far = 360;
    sun.shadow.camera.left = -110;
    sun.shadow.camera.right = 110;
    sun.shadow.camera.top = 110;
    sun.shadow.camera.bottom = -110;
    sun.shadow.bias = -0.0005;
    this.root.add(sun);
    this.root.add(sun.target);

    this.hemiLight = new THREE.HemisphereLight('#e4eef8', '#687280', 0.95);
    this.root.add(this.hemiLight);

    for (const lx of [-66, -34, 0, 34, 66]) {
      const l = new THREE.PointLight('#fff6e8', 38, 60, 1.0);
      l.position.set(lx, FLOOR_Y + 16.5, 0);
      l.castShadow = false;
      this.root.add(l);
      this.cavernLights.push(l);
    }

    this.skylightFill = new THREE.PointLight('#f2f7ff', 34, 52, 1.0);
    this.skylightFill.position.set(0, -6, 0);
    this.skylightFill.castShadow = false;
    this.root.add(this.skylightFill);
  }

  public override setRpm(_value: number, _label?: string): void {
    this.rpm = 0;
    this.omega = 0;
  }

  public override getRpmPresets(): RpmPreset[] {
    return [
      { rpm: 0, label: 'Lunar 0.165g', desc: '1.622 m/s²', customText: 'Authentic Moon (0.165g · ~6m Jumps)' },
      { rpm: 0, label: 'Mars 0.379g', desc: '3.721 m/s²', customText: 'Mars Comparison (0.379g)' },
      { rpm: 0, label: 'Earth 1.000g', desc: '9.807 m/s²', customText: 'Earth Comparison (1.000g)' },
      { rpm: 0, label: 'Micro 0.080g', desc: '0.785 m/s²', customText: 'Low-Bounce Demo (0.080g)' },
    ];
  }

  public override applyPreset(index: number): void {
    this.presetIdx = Math.max(0, Math.min(3, index));
    switch (this.presetIdx) {
      case 0:
        this.currentGravityMps2 = LunarLavaTubeHabitat.G_MOON;
        this.presetLabel = 'Lunar 0.165g';
        break;
      case 1:
        this.currentGravityMps2 = LunarLavaTubeHabitat.G_MARS;
        this.presetLabel = 'Mars 0.379g';
        break;
      case 2:
        this.currentGravityMps2 = BaseHabitat.G_STANDARD;
        this.presetLabel = 'Earth 1.000g';
        break;
      case 3:
        this.currentGravityMps2 = LunarLavaTubeHabitat.G_MICRO;
        this.presetLabel = 'Micro 0.080g';
        break;
    }
  }

  public override getEnvSummary(): string {
    return `Moon ${(this.currentGravityMps2 / BaseHabitat.G_STANDARD).toFixed(3)}g · -40 m Depth · 17°C Stable`;
  }

  public override getExtraTelemetry(pos: THREE.Vector3): string {
    const zone =
      pos.y > -8
        ? `Surface Dome (${pos.y >= 0 ? '+' : ''}${pos.y.toFixed(1)} m)`
        : `Lava Tube (${pos.y.toFixed(1)} m)`;
    const elevTxt = this.elevator ? this.elevator.getStatusText() : 'Offline';
    const moodTxt = this.rig ? ` · ${this.rig.circadianLabel()}` : '';
    return `${zone}  |  Elevator: ${elevTxt}${moodTxt}`;
  }

  public override getResetToast(): string {
    return 'Position reset to Skylight Arrival Plaza (-40 m)';
  }

  public override getPresetHotkeyLabel(): string {
    return 'Gravity';
  }

  public override isZeroGAt(_pos: THREE.Vector3): boolean {
    return false;
  }

  public override getLocalUp(_pos: THREE.Vector3): THREE.Vector3 {
    return new THREE.Vector3(0, 1, 0);
  }

  public override getSpinwardDir(_pos: THREE.Vector3): THREE.Vector3 {
    return new THREE.Vector3(1, 0, 0);
  }

  public override getCentrifugalAccel(_pos: THREE.Vector3): THREE.Vector3 {
    return new THREE.Vector3(0, 0, 0);
  }

  public override getCoriolisAccel(_vel: THREE.Vector3): THREE.Vector3 {
    return new THREE.Vector3(0, 0, 0);
  }

  public override getApparentAccel(_pos: THREE.Vector3, _vel: THREE.Vector3): THREE.Vector3 {
    return new THREE.Vector3(0, -this.currentGravityMps2, 0);
  }

  public override getStaticGravityG(_r: number): number {
    return this.currentGravityMps2 / BaseHabitat.G_STANDARD;
  }

  public override getEffectiveGravityG(_pos: THREE.Vector3, _vel: THREE.Vector3): number {
    return this.currentGravityMps2 / BaseHabitat.G_STANDARD;
  }

  public override getPlatformCarryDelta(pos: THREE.Vector3): THREE.Vector3 {
    if (this.elevator && this.elevator.isPlayerOnPlatform(pos)) {
      const d = this.elevator.getPlatformDelta();
      // Safety lift only while ascending so resting capsule never penetrates and locks horizontal walking
      if (this.elevator.isMoving && this.elevator.targetY > this.elevator.currentY) {
        const minY = this.elevator.currentY + 0.855;
        if (pos.y + d.y < minY) {
          d.y = minY - pos.y;
        }
      }
      return d;
    }
    return new THREE.Vector3(0, 0, 0);
  }

  public override getSectorInfo(pos: THREE.Vector3): string {
    if (pos.y > -6) return 'SURFACE GEODESIC GLASS DOME';
    if (pos.y > -34) return 'SKYLIGHT PIT SHAFT (ELEVATOR)';
    if (pos.x < -18) return 'WEST WING · RESIDENTIAL VILLAGE & PARK';
    if (pos.x > 18) return 'EAST WING · HYDROPONICS & ISRU BAY';
    return 'CENTRAL SKYLIGHT ARRIVAL PLAZA';
  }

  public override getDeckLabel(pos: THREE.Vector3): string {
    return `ELEVATION: ${pos.y >= 0 ? '+' : ''}${pos.y.toFixed(1)} m (0.0 m = Lunar Surface)`;
  }

  public override getOrbitCameraDefaults(): OrbitCameraDefaults {
    return {
      target: new THREE.Vector3(0, -24, 0),
      altTarget: new THREE.Vector3(0, 4, 0),
      dist: 82,
      altDist: 72,
      minDist: 18,
      maxDist: 260,
      yaw: 0.65,
      pitch: 0.25,
    };
  }

  public override getSpawnTransform(): SpawnTransform {
    return {
      position: new THREE.Vector3(0, FLOOR_Y + 1.0, -9.8),
      quaternion: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI),
    };
  }

  public override setPlayerState(pos: THREE.Vector3, onFloor: boolean): void {
    const distFromPad = Math.hypot(pos.x - -25, pos.z);
    const feetH = pos.y - (FLOOR_Y + 0.85);
    if (distFromPad <= 3.5 && pos.y < -25) {
      if (!onFloor && feetH > 0.2) {
        this.jumpingInLab = true;
        if (feetH > this.labPeakH) this.labPeakH = feetH;
      } else if (this.jumpingInLab && onFloor) {
        this.jumpingInLab = false;
        this.lastLabJumpM = this.labPeakH;
        if (this.labPeakH > this.bestLabJumpM) this.bestLabJumpM = this.labPeakH;
        this.labPeakH = 0;
        this.rig?.updateJumpBoard(this.lastLabJumpM, this.bestLabJumpM);
      }
      if (this.rig) {
        const heights = [2, 4, 6];
        this.rig.jumpBars.forEach((bar, idx) => {
          const mat = bar.material as THREE.MeshStandardMaterial;
          const active = feetH >= heights[idx] - 0.15;
          mat.emissive.set(active ? '#48ffbe' : '#ffaa2e');
          mat.emissiveIntensity = active ? 2.2 : 0.8;
        });
      }
    }
  }

  public override update(dt: number): void {
    this.animTime += dt;
    this.elevator?.update(dt);

    const rig = this.rig;
    if (!rig) return;

    // Water ripples & volumetric sunbeam
    rig.waterUniforms.uTime.value = this.animTime;
    rig.sunbeamUniforms.uTime.value = this.animTime;

    // Drifting dust motes in skylight shaft
    const dustAttr = rig.dustPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
    const dustArr = dustAttr.array as Float32Array;
    for (let i = 0; i < dustArr.length; i += 3) {
      const baseY = rig.dustBasePos[i + 1];
      dustArr[i] = rig.dustBasePos[i] + Math.sin(this.animTime * 0.35 + i) * 0.45;
      dustArr[i + 1] = FLOOR_Y + 1 + (((baseY - FLOOR_Y - 1 + this.animTime * 0.25) % 45) + 45) % 45;
      dustArr[i + 2] = rig.dustBasePos[i + 2] + Math.cos(this.animTime * 0.28 + i) * 0.45;
    }
    dustAttr.needsUpdate = true;

    // Animated rising bubbles in algae photobioreactors
    for (let i = 0; i < rig.bubbleData.length; i++) {
      const b = rig.bubbleData[i];
      const yOff = ((this.animTime * b.speed + b.phase) % 7.0);
      this.tmpPos.set(
        b.x + Math.sin(this.animTime * 2.5 + b.phase) * 0.04,
        b.baseY + yOff,
        b.z + Math.cos(this.animTime * 2.1 + b.phase) * 0.04,
      );
      this.tmpScale.setScalar(b.scale);
      this.tmpMat4.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      rig.bubblesMesh.setMatrixAt(i, this.tmpMat4);
    }
    rig.bubblesMesh.instanceMatrix.needsUpdate = true;

    // Spinning LiDAR rover turret & expanding cyan scan ring
    rig.lidarTurret.rotation.y += dt * 2.4;
    const scanPhase = (this.animTime * 0.55) % 1;
    const sc = 0.8 + scanPhase * 9.5;
    rig.lidarRing.scale.set(sc, sc, 1);
    (rig.lidarRing.material as THREE.MeshBasicMaterial).opacity = (1 - scanPhase) * 0.5;

    // Slow tracking motion on surface parabolic comms dishes
    rig.commsDishes.forEach((d, idx) => {
      d.rotation.y = Math.sin(this.animTime * 0.14 + idx * 1.4) * 0.35;
    });

    // Pulsing red mast aviation beacons
    rig.beaconMat.emissiveIntensity = 1.2 + Math.pow(0.5 + 0.5 * Math.sin(this.animTime * 3.1), 3) * 2.4;

    // Gentle 0.165g balloon bobbing
    rig.balloonsGroup.forEach((bg, idx) => {
      bg.rotation.z = Math.sin(this.animTime * 0.85 + idx * 1.7) * 0.05;
      bg.rotation.x = Math.cos(this.animTime * 0.65 + idx * 2.1) * 0.04;
    });

    // Animated ISRU bridge crane trolley
    if (rig.craneActive) {
      rig.craneTime += dt;
      rig.craneTrolley.position.z = Math.sin(rig.craneTime * 0.24) * 9.5;
    }

    // Smooth circadian lighting mood transition
    const prof = CIRCADIAN_PROFILES[this.targetCircadian];
    const k = Math.min(1, dt * 2.2);
    const targetCol = new THREE.Color(prof.cavernColor);
    for (const l of this.cavernLights) {
      l.color.lerp(targetCol, k);
      l.intensity += (prof.cavernIntensity - l.intensity) * k;
    }
    if (this.hemiLight) {
      this.hemiLight.color.lerp(new THREE.Color(prof.hemiTop), k);
      this.hemiLight.intensity += (prof.hemiIntensity - this.hemiLight.intensity) * k;
    }
    if (this.skylightFill) {
      this.skylightFill.intensity += (prof.skylightIntensity - this.skylightFill.intensity) * k;
    }
    rig.sunbeamUniforms.uIntensity.value +=
      (prof.beamIntensity - rig.sunbeamUniforms.uIntensity.value) * k;
  }

  public override dispose(): void {
    this.elevator?.dispose();
    this.rig?.dispose();
    super.dispose();
  }
}
