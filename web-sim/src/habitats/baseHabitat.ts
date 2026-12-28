import * as THREE from 'three';
import type {
  BenchSpot,
  ButtonTarget,
  CallPanel,
  Habitat,
  HabitatId,
  OrbitCameraDefaults,
  RpmPreset,
  SpawnTransform,
  SpokeElevatorHandle,
} from '../core/types';

/**
 * Shared physics and geometry base class for rotating space habitats.
 * Coordinate convention (1 unit = 1 meter, right-handed Y-up):
 * - Spin axis is +Z: omegaVec = (0, 0, omega).
 * - Station structure is stationary in world space (rotating reference frame).
 * - Inertial universe rotates at -omega around +Z.
 */
export class BaseHabitat implements Habitat {
  public static readonly G_STANDARD = 9.80665;
  public static readonly OUTER_RADIUS = 38.1;
  public static readonly DECK_A_FLOOR_R = 36.2;
  public static readonly DECK_B_FLOOR_R = 32.2;
  public static readonly INNER_CEILING_R = 28.6;
  public static readonly UTILITY_DECK_C_R = 37.9;
  public static readonly HUB_RADIUS = 6.8;
  public static readonly ZERO_G_THRESHOLD_R = 7.2;
  public static readonly DEFAULT_RPM = 3.0;
  public static readonly ORBIT_ALTITUDE_KM = 1730.0;
  public static readonly ORBIT_PERIOD_SEC = 7200.0;
  public static readonly ATMOSPHERE_DESC = '0.50 atm He/O₂';

  public readonly id: HabitatId = 'von_braun';
  public readonly title: string = 'VON BRAUN WHEEL (1952)';
  public rpm: number = BaseHabitat.DEFAULT_RPM;
  public omega: number = 0;
  public presetLabel: string = '1952 Von Braun Authentic';
  public readonly root = new THREE.Group();

  public readonly elevators: SpokeElevatorHandle[] = [];
  public readonly callPanels: CallPanel[] = [];
  public readonly buttonTargets: ButtonTarget[] = [];
  public readonly benches: BenchSpot[] = [];

  constructor() {
    this.setRpm(BaseHabitat.DEFAULT_RPM, '1952 Von Braun Authentic');
  }

  public setRpm(value: number, label = 'Custom Spin'): void {
    this.rpm = THREE.MathUtils.clamp(value, 0, 6);
    this.omega = (this.rpm * Math.PI * 2) / 60;
    this.presetLabel = label;
  }

  public getRpmPresets(): RpmPreset[] {
    return [
      { rpm: 3.0, label: '1952 Von Braun Authentic', desc: '0.36g Deck A' },
      { rpm: 4.97, label: 'Earth 1G', desc: '1.00g Deck A' },
      { rpm: 2.02, label: 'Lunar Gravity', desc: '0.165g Deck A' },
      { rpm: 0.0, label: 'Zero-G Spin-Down', desc: '0.00g' },
    ];
  }

  public applyPreset(index: number): void {
    const presets = this.getRpmPresets();
    if (index >= 0 && index < presets.length) {
      this.setRpm(presets[index].rpm, presets[index].label);
    }
  }

  public getRadialVector(pos: THREE.Vector3): THREE.Vector3 {
    return new THREE.Vector3(pos.x, pos.y, 0);
  }

  public getRadius(pos: THREE.Vector3): number {
    return Math.hypot(pos.x, pos.y);
  }

  public getLocalUp(pos: THREE.Vector3): THREE.Vector3 {
    const r = this.getRadius(pos);
    if (r < 0.01) return new THREE.Vector3(0, 1, 0);
    return new THREE.Vector3(-pos.x / r, -pos.y / r, 0);
  }

  public getSpinwardDir(pos: THREE.Vector3): THREE.Vector3 {
    const r = this.getRadius(pos);
    if (r < 0.01) return new THREE.Vector3(1, 0, 0);
    const rx = pos.x / r;
    const ry = pos.y / r;
    // (0, 0, 1) x (rx, ry, 0) = (-ry, rx, 0)
    return new THREE.Vector3(-ry, rx, 0).normalize();
  }

  public getCentrifugalAccel(pos: THREE.Vector3): THREE.Vector3 {
    const w2 = this.omega * this.omega;
    return new THREE.Vector3(w2 * pos.x, w2 * pos.y, 0);
  }

  public getCoriolisAccel(vel: THREE.Vector3): THREE.Vector3 {
    // -2 * (0, 0, omega) x (vx, vy, vz) = (2 * omega * vy, -2 * omega * vx, 0)
    return new THREE.Vector3(2 * this.omega * vel.y, -2 * this.omega * vel.x, 0);
  }

  public getApparentAccel(pos: THREE.Vector3, vel: THREE.Vector3): THREE.Vector3 {
    return this.getCentrifugalAccel(pos).add(this.getCoriolisAccel(vel));
  }

  public getEffectiveGravityG(pos: THREE.Vector3, vel: THREE.Vector3): number {
    const r = this.getRadius(pos);
    if (r < 0.01 || this.omega < 0.0001) return 0;
    const localDown = this.getLocalUp(pos).negate();
    const aApp = this.getApparentAccel(pos, vel);
    const vT = vel.dot(this.getSpinwardDir(pos));
    const downAccel = aApp.dot(localDown) + (vT * vT) / r;
    return Math.max(0, downAccel / BaseHabitat.G_STANDARD);
  }

  public getStaticGravityG(r: number): number {
    return (this.omega * this.omega * r) / BaseHabitat.G_STANDARD;
  }

  public getSectorIndex(pos: THREE.Vector3): number {
    const twoPi = Math.PI * 2;
    const theta = ((Math.atan2(pos.y, pos.x) % twoPi) + twoPi) % twoPi;
    return Math.floor(theta / (twoPi / 12)) % 12;
  }

  public getSectorInfo(pos: THREE.Vector3): string {
    const r = this.getRadius(pos);
    if (r < BaseHabitat.ZERO_G_THRESHOLD_R) {
      return 'CENTRAL HUB · ZERO-G ATRIUM';
    }
    return `SECTOR ${String(this.getSectorIndex(pos) + 1).padStart(2, '0')}`;
  }

  public getDeckLabel(pos: THREE.Vector3): string {
    const r = this.getRadius(pos);
    if (r < BaseHabitat.ZERO_G_THRESHOLD_R) return `ZERO-G HUB (R=${r.toFixed(1)}m)`;
    if (r < BaseHabitat.INNER_CEILING_R) return `SPOKE SHAFT (R=${r.toFixed(1)}m)`;
    if (r < BaseHabitat.DECK_B_FLOOR_R + 0.8) return `DECK B · MEZZANINE (R=${r.toFixed(1)}m)`;
    if (r < BaseHabitat.DECK_A_FLOOR_R + 0.8) return `DECK A · PROMENADE (R=${r.toFixed(1)}m)`;
    return `DECK C · UTILITIES (R=${r.toFixed(1)}m)`;
  }

  public getEnvSummary(): string {
    return `1,730 km · 2h · ${BaseHabitat.ATMOSPHERE_DESC}`;
  }

  public getExtraTelemetry(_pos: THREE.Vector3): string {
    return '';
  }

  public getResetToast(): string {
    return 'Position reset to Deck A · Sector 05 (Coriolis Lab)';
  }

  public isZeroGAt(pos: THREE.Vector3): boolean {
    return this.getRadius(pos) < BaseHabitat.ZERO_G_THRESHOLD_R || this.rpm < 0.05;
  }

  public getOrbitCameraDefaults(): OrbitCameraDefaults {
    return {
      target: new THREE.Vector3(0, 0, 0),
      altTarget: new THREE.Vector3(0, 0, 0),
      dist: 108,
      altDist: 108,
      minDist: 55,
      maxDist: 240,
      yaw: 0.58,
      pitch: 0.30,
    };
  }

  public getFrameDeltaMatrix(): THREE.Matrix4 | null {
    return null;
  }

  public getPlatformCarryDelta(_pos: THREE.Vector3): THREE.Vector3 {
    return new THREE.Vector3(0, 0, 0);
  }

  public getPresetHotkeyLabel(): string {
    return 'RPM';
  }

  public getSpawnTransform(): SpawnTransform {
    return {
      position: new THREE.Vector3(0, -BaseHabitat.DECK_A_FLOOR_R + 1.0, 0),
      quaternion: new THREE.Quaternion(),
    };
  }

  public setPlayerState(_pos: THREE.Vector3, _onFloor: boolean): void {
    // Optional per-habitat hook (e.g., Lunar Jump Lab height tracker).
  }

  public getGroundRotationY(): number {
    return 0;
  }

  public update(dt: number): void {
    for (const elev of this.elevators) elev.update(dt);
  }

  public dispose(): void {
    for (const elev of this.elevators) elev.dispose();
  }
}
