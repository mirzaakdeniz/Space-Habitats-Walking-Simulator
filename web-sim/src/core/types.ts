import type * as THREE from 'three';

export type HabitatId =
  | 'von_braun'
  | 'lunar_lava_tube'
  | 'martian_maglev'
  | 'mars_magician';

export interface RpmPreset {
  rpm: number;
  label: string;
  desc: string;
  customText?: string;
}

export interface OrbitCameraDefaults {
  target: THREE.Vector3;
  altTarget: THREE.Vector3;
  dist: number;
  altDist: number;
  minDist: number;
  maxDist: number;
  yaw: number;
  pitch: number;
}

export interface SpawnTransform {
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
}

export interface TelemetryData {
  title: string;
  envSummary: string;
  extra: string;
  sector: string;
  deck: string;
  radius: number;
  rpm: number;
  omega: number;
  preset: string;
  gEff: number;
  gDelta: number;
  mode: string;
  zooming: boolean;
  rangeDist: number;
  rangeTarget: string;
  lastBall: string;
}

export interface ButtonTarget {
  node: THREE.Object3D;
  label: string | (() => string);
  toast?: string | (() => string);
  maxDist?: number;
  minAlign?: number;
  callback: () => void;
}

export interface CallPanel {
  pos: THREE.Vector3;
  elevIdx: number;
  stopIdx: number;
  label: string;
}

export interface BenchSpot {
  seatLabel: string;
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  sitOffset: THREE.Vector3;
  getSeatGlobalPos(): THREE.Vector3;
  getInteractionPrompt(): string;
}

export interface SpokeElevatorHandle {
  spokeName: string;
  readonly stopNames: readonly string[];
  currentStopIdx: number;
  targetStopIdx: number;
  isMoving: boolean;
  update(dt: number): void;
  getCabDelta(): THREE.Vector3;
  getCabGlobalPos(): THREE.Vector3;
  isPlayerInside(playerPos: THREE.Vector3): boolean;
  callTo(idx: number): string;
  goToStop(idx: number): void;
  interact(playerPos: THREE.Vector3): string;
  getStatusLine(): string;
  getEtaSec(): number;
  getInteractionPrompt(playerPos?: THREE.Vector3): string;
  dispose(): void;
}

export interface HabitatCardMeta {
  id: HabitatId;
  key: string;
  tag: string;
  title: string;
  accent: string;
  specs: string;
  available: boolean;
  phaseBadge?: string;
}

export interface Habitat {
  readonly id: HabitatId;
  readonly title: string;
  rpm: number;
  omega: number;
  presetLabel: string;
  readonly root: THREE.Group;
  readonly elevators: SpokeElevatorHandle[];
  readonly callPanels: CallPanel[];
  readonly buttonTargets: ButtonTarget[];
  readonly benches: BenchSpot[];

  setRpm(value: number, label?: string): void;
  getRpmPresets(): RpmPreset[];
  applyPreset(index: number): void;

  getRadialVector(pos: THREE.Vector3): THREE.Vector3;
  getRadius(pos: THREE.Vector3): number;
  getLocalUp(pos: THREE.Vector3): THREE.Vector3;
  getSpinwardDir(pos: THREE.Vector3): THREE.Vector3;
  getCentrifugalAccel(pos: THREE.Vector3): THREE.Vector3;
  getCoriolisAccel(vel: THREE.Vector3): THREE.Vector3;
  getApparentAccel(pos: THREE.Vector3, vel: THREE.Vector3): THREE.Vector3;
  getEffectiveGravityG(pos: THREE.Vector3, vel: THREE.Vector3): number;
  getStaticGravityG(r: number): number;

  getSectorInfo(pos: THREE.Vector3): string;
  getDeckLabel(pos: THREE.Vector3): string;
  getEnvSummary(): string;
  getExtraTelemetry(pos: THREE.Vector3): string;
  getResetToast(): string;
  isZeroGAt(pos: THREE.Vector3): boolean;
  getOrbitCameraDefaults(): OrbitCameraDefaults;
  getFrameDeltaMatrix(): THREE.Matrix4 | null;
  getPlatformCarryDelta(pos: THREE.Vector3): THREE.Vector3;
  getPresetHotkeyLabel(): string;
  getSpawnTransform(): SpawnTransform;
  setPlayerState?(pos: THREE.Vector3, onFloor: boolean): void;
  toggleXRay?(): boolean;
  isXRayEnabled?(): boolean;
  getGroundRotationY?(): number;

  update(dt: number): void;
  dispose(): void;
}
