import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { PhysicsWorld } from '../../core/physics';
import type { ButtonTarget, SpokeElevatorHandle } from '../../core/types';
import type { MaterialLibrary } from '../../world/materials';
import { BaseHabitat } from '../baseHabitat';

/** Cab-local distance from the cab origin to the top surface of its floor slab (m). */
const CAB_FLOOR_OFFSET = 1.22;
const CAB_RADIUS = 1.45;
const CAB_WALL_SEGMENTS = 10;
const DOOR_HALF_ANGLE = 0.5;
/** Door faces the cab's spinward (+X) side, toward the landing pedestals. */
const DOOR_CENTER_ANGLE = Math.PI * 0.5;
const STOP_NAMES = ['Deck A', 'Deck B', 'Zero-G Hub'];
const MOVE_EPSILON = 0.03;

/**
 * Radial spoke elevator: a cylindrical tube cab (r 1.45 m, 2.44 m tall) with an
 * open spinward doorway, travelling between Deck A (36.2 m), Deck B (32.2 m) and
 * the Zero-G Hub (6.8 m).
 *
 * - Stop radii are derived from the deck floor radii so the cab floor is flush.
 * - Floor-select panel inside the cab (3 physical buttons + label plate).
 * - Exterior status plaque with direction, arrival progress bar and LED strip.
 * - Immediate kinematic Rapier sync only while moving (never fights docked player).
 * - Headless Node/Vitest guard for canvas rendering.
 */
export class SpokeElevator implements SpokeElevatorHandle {
  public readonly spokeName: string;
  public readonly spokeAngle: number;
  public readonly stopRadii = [
    BaseHabitat.DECK_A_FLOOR_R - CAB_FLOOR_OFFSET,
    BaseHabitat.DECK_B_FLOOR_R - CAB_FLOOR_OFFSET,
    BaseHabitat.HUB_RADIUS - CAB_FLOOR_OFFSET,
  ];
  public readonly stopNames: readonly string[] = STOP_NAMES;

  public currentStopIdx = 0;
  public targetStopIdx = 0;
  public currentR = this.stopRadii[0];
  public isMoving = false;
  public travelSpeed = 5.5;
  private moveStartR = this.stopRadii[0];

  public readonly cabNode = new THREE.Group();
  private readonly physics: PhysicsWorld;
  private readonly cabBody: RAPIER.RigidBody;
  private readonly lastCabPos = new THREE.Vector3();
  private readonly statusLedMat: THREE.MeshStandardMaterial;
  private readonly statusLedGeom: THREE.BoxGeometry;
  private readonly buttonLitMat: THREE.MeshStandardMaterial;
  private readonly buttonDimMat: THREE.MeshStandardMaterial;
  private readonly buttonMeshes: THREE.Mesh[] = [];
  private readonly disposables: Array<{ dispose(): void }> = [];
  private lastToast = '';
  private displayKey = '';

  private plaqueCanvas: HTMLCanvasElement | null = null;
  private plaqueTexture: THREE.CanvasTexture | null = null;
  private cabPlateCanvas: HTMLCanvasElement | null = null;
  private cabPlateTexture: THREE.CanvasTexture | null = null;

  constructor(
    parent: THREE.Object3D,
    spokeName: string,
    angleRad: number,
    materials: MaterialLibrary,
    physics: PhysicsWorld,
    buttonTargets: ButtonTarget[] = [],
  ) {
    this.spokeName = spokeName;
    this.spokeAngle = angleRad;
    this.physics = physics;
    this.cabNode.name = `Elevator_${spokeName.replace(/\s+/g, '')}`;
    parent.add(this.cabNode);

    this.statusLedMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#38b6ff'),
      emissive: new THREE.Color('#38b6ff'),
      emissiveIntensity: 1.65,
      roughness: 0.2,
    });
    this.statusLedGeom = new THREE.BoxGeometry(1.2, 0.06, 0.06);
    const ledStrip = new THREE.Mesh(this.statusLedGeom, this.statusLedMat);
    ledStrip.position.set(0, 1.17, -1.3);
    this.cabNode.add(ledStrip);
    this.disposables.push(this.statusLedMat, this.statusLedGeom);

    this.updateCabTransform(false);

    this.cabBody = physics.createKinematicBody(this.cabNode.position, this.cabNode.quaternion);
    this.buildTubeColliders(physics);
    this.buildTubeMesh(materials);

    this.buttonLitMat = new THREE.MeshStandardMaterial({
      color: '#22e89c',
      emissive: '#22e89c',
      emissiveIntensity: 1.6,
      roughness: 0.3,
    });
    this.buttonDimMat = new THREE.MeshStandardMaterial({
      color: '#3a4656',
      roughness: 0.45,
      metalness: 0.2,
    });
    this.disposables.push(this.buttonLitMat, this.buttonDimMat);
    this.buildCabFloorPanel(buttonTargets);

    if (typeof document !== 'undefined') {
      this.plaqueCanvas = document.createElement('canvas');
      this.plaqueCanvas.width = 512;
      this.plaqueCanvas.height = 160;
      this.plaqueTexture = new THREE.CanvasTexture(this.plaqueCanvas);
      this.plaqueTexture.colorSpace = THREE.SRGBColorSpace;
      const plaqueMaterial = new THREE.MeshBasicMaterial({
        map: this.plaqueTexture,
        transparent: true,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
      const plaqueGeom = new THREE.PlaneGeometry(1.0, 0.31);
      const plaqueMesh = new THREE.Mesh(plaqueGeom, plaqueMaterial);
      plaqueMesh.position.set(0, 0.88, -1.32);
      this.cabNode.add(plaqueMesh);
      this.disposables.push(this.plaqueTexture, plaqueMaterial, plaqueGeom);
    }

    this.lastCabPos.copy(this.cabNode.position);
    this.refreshDisplay();
  }

  /** Watertight-enough tube: floor, ceiling and segmented wall boxes around the doorway gap. */
  private buildTubeColliders(physics: PhysicsWorld): void {
    const floorHalf = CAB_RADIUS;
    physics.addBoxCollider(
      this.cabBody,
      new THREE.Vector3(floorHalf * 2, 0.18, floorHalf * 2),
      new THREE.Vector3(0, -CAB_FLOOR_OFFSET - 0.09, 0),
    );
    physics.addBoxCollider(
      this.cabBody,
      new THREE.Vector3(floorHalf * 2, 0.18, floorHalf * 2),
      new THREE.Vector3(0, CAB_FLOOR_OFFSET + 0.09, 0),
    );

    const arcStart = DOOR_CENTER_ANGLE + DOOR_HALF_ANGLE;
    const arcLength = Math.PI * 2 - DOOR_HALF_ANGLE * 2;
    const step = arcLength / CAB_WALL_SEGMENTS;
    const chord = 2 * CAB_RADIUS * Math.sin(step / 2);
    for (let i = 0; i < CAB_WALL_SEGMENTS; i++) {
      const theta = arcStart + (i + 0.5) * step;
      const center = new THREE.Vector3(Math.sin(theta) * CAB_RADIUS, 0, Math.cos(theta) * CAB_RADIUS);
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), theta);
      physics.addBoxCollider(
        this.cabBody,
        new THREE.Vector3(chord * 1.04, CAB_FLOOR_OFFSET * 2, 0.08),
        center,
        q,
      );
    }
  }

  private buildTubeMesh(materials: MaterialLibrary): void {
    const tubeHeight = CAB_FLOOR_OFFSET * 2;
    const arcStart = DOOR_CENTER_ANGLE + DOOR_HALF_ANGLE;
    const arcLength = Math.PI * 2 - DOOR_HALF_ANGLE * 2;

    const wallGeom = new THREE.CylinderGeometry(CAB_RADIUS, CAB_RADIUS, tubeHeight, 40, 1, true, arcStart, arcLength);
    const wall = new THREE.Mesh(wallGeom, materials.exteriorWhite);
    wall.name = 'CabTubeWall';
    this.cabNode.add(wall);

    const capGeom = new THREE.CircleGeometry(CAB_RADIUS, 40);
    capGeom.rotateX(-Math.PI * 0.5);
    const floor = new THREE.Mesh(capGeom, materials.floorPorcelain);
    floor.name = 'CabTubeFloor';
    floor.position.y = -CAB_FLOOR_OFFSET;
    this.cabNode.add(floor);
    const ceiling = new THREE.Mesh(capGeom, materials.exteriorWhite);
    ceiling.name = 'CabTubeCeiling';
    ceiling.position.y = CAB_FLOOR_OFFSET;
    ceiling.rotation.x = Math.PI;
    this.cabNode.add(ceiling);

    const trimGeom = new THREE.TorusGeometry(CAB_RADIUS, 0.03, 8, 48);
    trimGeom.rotateX(Math.PI * 0.5);
    for (const y of [-CAB_FLOOR_OFFSET, CAB_FLOOR_OFFSET]) {
      const trim = new THREE.Mesh(trimGeom, materials.accentCyan);
      trim.name = 'CabTubeTrim';
      trim.position.y = y;
      this.cabNode.add(trim);
    }

    const doorTrimGeom = new THREE.BoxGeometry(0.06, tubeHeight, 0.06);
    for (const side of [DOOR_HALF_ANGLE, -DOOR_HALF_ANGLE]) {
      const theta = DOOR_CENTER_ANGLE + side;
      const post = new THREE.Mesh(doorTrimGeom, materials.accentCyan);
      post.name = 'CabDoorPost';
      post.position.set(Math.sin(theta) * CAB_RADIUS, 0, Math.cos(theta) * CAB_RADIUS);
      this.cabNode.add(post);
    }

    this.disposables.push(wallGeom, capGeom, trimGeom, doorTrimGeom);
  }

  private buildCabFloorPanel(buttonTargets: ButtonTarget[]): void {
    const panelMat = new THREE.MeshStandardMaterial({ color: '#1b2430', roughness: 0.55, metalness: 0.3 });
    const panelGeom = new THREE.BoxGeometry(1.0, 1.0, 0.05);
    const panel = new THREE.Mesh(panelGeom, panelMat);
    panel.name = 'CabFloorPanel';
    panel.position.set(0, 0.2, 1.36);
    this.cabNode.add(panel);
    this.disposables.push(panelMat, panelGeom);

    if (typeof document !== 'undefined') {
      this.cabPlateCanvas = document.createElement('canvas');
      this.cabPlateCanvas.width = 512;
      this.cabPlateCanvas.height = 128;
      this.cabPlateTexture = new THREE.CanvasTexture(this.cabPlateCanvas);
      this.cabPlateTexture.colorSpace = THREE.SRGBColorSpace;
      const plateMat = new THREE.MeshBasicMaterial({ map: this.cabPlateTexture, side: THREE.DoubleSide });
      const plateGeom = new THREE.PlaneGeometry(0.9, 0.225);
      const plate = new THREE.Mesh(plateGeom, plateMat);
      plate.name = 'CabFloorPlate';
      plate.position.set(0, 0.45, 1.31);
      plate.rotation.y = Math.PI;
      this.cabNode.add(plate);
      this.disposables.push(this.cabPlateTexture, plateMat, plateGeom);
    }

    const btnGeom = new THREE.CylinderGeometry(0.075, 0.075, 0.04, 16);
    btnGeom.rotateX(Math.PI * 0.5);
    this.disposables.push(btnGeom);
    STOP_NAMES.forEach((_, idx) => {
      const btn = new THREE.Mesh(btnGeom, this.buttonDimMat);
      btn.name = `CabFloorButton_${idx}`;
      btn.position.set(-0.3 + idx * 0.3, -0.12, 1.3);
      this.cabNode.add(btn);
      this.buttonMeshes.push(btn);
      buttonTargets.push({
        node: btn,
        label: () => this.cabButtonLabel(idx),
        toast: () => this.lastToast,
        callback: () => {
          this.lastToast = this.callTo(idx);
        },
        maxDist: 2.4,
        minAlign: 0.18,
      });
    });
  }

  private getProgress(): number {
    if (!this.isMoving) return 1;
    const targetR = this.stopRadii[this.targetStopIdx];
    const span = Math.abs(targetR - this.moveStartR);
    if (span < 1e-3) return 1;
    return THREE.MathUtils.clamp(1 - Math.abs(targetR - this.currentR) / span, 0, 1);
  }

  private refreshDisplay(): void {
    const progress = this.getProgress();
    const key = `${this.isMoving}|${this.currentStopIdx}|${this.targetStopIdx}|${Math.round(progress * 20)}`;
    if (key === this.displayKey) return;
    this.displayKey = key;

    this.updateStatusLed();
    this.drawPlaque(progress);
    this.drawCabPlate();
    this.buttonMeshes.forEach((btn, idx) => {
      btn.material = idx === this.targetStopIdx ? this.buttonLitMat : this.buttonDimMat;
    });
  }

  private drawPlaque(progress: number): void {
    if (!this.plaqueCanvas || !this.plaqueTexture) return;
    const ctx = this.plaqueCanvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, 512, 160);
    ctx.fillStyle = 'rgba(245, 250, 255, 0.94)';
    ctx.strokeStyle = '#2088c8';
    ctx.lineWidth = 6;
    ctx.fillRect(8, 8, 496, 144);
    ctx.strokeRect(8, 8, 496, 144);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#134066';
    ctx.font = 'bold 34px system-ui, -apple-system, sans-serif';
    ctx.fillText(this.spokeName.toUpperCase(), 256, 46);

    ctx.fillStyle = this.isMoving ? '#b35d0e' : '#1a7f56';
    ctx.font = '600 26px system-ui, -apple-system, sans-serif';
    ctx.fillText(this.getStatusLine(), 256, 92);

    ctx.fillStyle = '#d5e4f0';
    ctx.fillRect(56, 124, 400, 14);
    ctx.fillStyle = this.isMoving ? '#ff9d2e' : '#22e89c';
    ctx.fillRect(56, 124, 400 * progress, 14);
    this.plaqueTexture.needsUpdate = true;
  }

  private drawCabPlate(): void {
    if (!this.cabPlateCanvas || !this.cabPlateTexture) return;
    const ctx = this.cabPlateCanvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#0c1620';
    ctx.fillRect(0, 0, 512, 128);
    ctx.strokeStyle = '#2088c8';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, 504, 120);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    STOP_NAMES.forEach((name, idx) => {
      const x = 85 + idx * 171;
      const active = idx === this.targetStopIdx;
      ctx.fillStyle = active ? (this.isMoving ? '#ffb347' : '#22e89c') : '#8fa3b8';
      ctx.font = 'bold 24px system-ui, -apple-system, sans-serif';
      ctx.fillText(name.toUpperCase(), x, 44);
      ctx.font = '600 20px system-ui, -apple-system, sans-serif';
      ctx.fillText(active ? (this.isMoving ? 'INBOUND' : 'DOCKED') : '', x, 94);
    });
    this.cabPlateTexture.needsUpdate = true;
  }

  private updateStatusLed(): void {
    let hex = '#38b6ff';
    if (this.isMoving) {
      const targetR = this.stopRadii[this.targetStopIdx];
      hex = targetR < this.currentR ? '#22e89c' : '#ff9d2e';
    }
    const c = new THREE.Color(hex);
    this.statusLedMat.color.copy(c);
    this.statusLedMat.emissive.copy(c);
  }

  private updateCabTransform(syncPhysics: boolean): void {
    const dir = new THREE.Vector3(Math.cos(this.spokeAngle), Math.sin(this.spokeAngle), 0);
    this.cabNode.position.copy(dir).multiplyScalar(this.currentR);
    const up = dir.clone().negate();
    const fwd = new THREE.Vector3(0, 0, 1);
    const right = new THREE.Vector3().crossVectors(up, fwd).normalize();
    const basis = new THREE.Matrix4().makeBasis(right, up, fwd);
    this.cabNode.quaternion.setFromRotationMatrix(basis);

    if (syncPhysics && this.cabBody) {
      const pos = {
        x: this.cabNode.position.x,
        y: this.cabNode.position.y,
        z: this.cabNode.position.z,
      };
      const rot = {
        x: this.cabNode.quaternion.x,
        y: this.cabNode.quaternion.y,
        z: this.cabNode.quaternion.z,
        w: this.cabNode.quaternion.w,
      };
      this.cabBody.setTranslation(pos, true);
      this.cabBody.setRotation(rot, true);
      this.cabBody.setNextKinematicTranslation(pos);
      this.cabBody.setNextKinematicRotation(rot);
    }
  }

  public update(dt: number): void {
    if (this.isMoving) {
      const targetR = this.stopRadii[this.targetStopIdx];
      const diff = targetR - this.currentR;
      const dist = Math.abs(diff);
      const spd = THREE.MathUtils.clamp(dist * 1.4, 1.1, this.travelSpeed);
      const step = Math.min(dist, spd * dt);
      this.currentR += Math.sign(diff) * step;
      this.updateCabTransform(true);

      if (dist <= MOVE_EPSILON) {
        this.currentR = targetR;
        this.currentStopIdx = this.targetStopIdx;
        this.isMoving = false;
        this.updateCabTransform(true);
      }
    } else {
      this.lastCabPos.copy(this.cabNode.position);
    }
    this.refreshDisplay();
  }

  public getCabDelta(): THREE.Vector3 {
    const delta = new THREE.Vector3().subVectors(this.cabNode.position, this.lastCabPos);
    this.lastCabPos.copy(this.cabNode.position);
    return delta;
  }

  /** Sends the cab to a stop. Returns a player-facing message. */
  public callTo(idx: number): string {
    if (idx < 0 || idx >= this.stopRadii.length) return '';
    const name = STOP_NAMES[idx];
    if (this.isMoving ? idx === this.targetStopIdx : idx === this.currentStopIdx) {
      return `${this.spokeName} cab already ${this.isMoving ? 'en route to' : 'at'} ${name}`;
    }
    this.moveStartR = this.currentR;
    this.targetStopIdx = idx;
    this.isMoving = true;
    return `${this.spokeName} cab → ${name}`;
  }

  public goToStop(idx: number): void {
    this.callTo(idx);
  }

  /** Cab shell interaction: inside the cab cycles the next stop, outside calls the nearest deck. */
  public interact(playerPos: THREE.Vector3): string {
    if (this.isPlayerInside(playerPos)) {
      return this.callTo((this.targetStopIdx + 1) % this.stopRadii.length);
    }
    return this.callTo(this.nearestStopIdx(playerPos));
  }

  public getStatusLine(): string {
    if (!this.isMoving) return `DOCKED · ${STOP_NAMES[this.currentStopIdx]}`;
    const outward = this.stopRadii[this.targetStopIdx] > this.currentR;
    return `${outward ? '↓ DOWN' : '↑ UP'} → ${STOP_NAMES[this.targetStopIdx]}`;
  }

  public getEtaSec(): number {
    if (!this.isMoving) return 0;
    return Math.abs(this.stopRadii[this.targetStopIdx] - this.currentR) / this.travelSpeed + 0.5;
  }

  private nearestStopIdx(playerPos: THREE.Vector3): number {
    const r = Math.hypot(playerPos.x, playerPos.y);
    let best = 0;
    let bestDist = Infinity;
    this.stopRadii.forEach((stopR, i) => {
      const d = Math.abs(stopR + CAB_FLOOR_OFFSET - r);
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    });
    return best;
  }

  private cabButtonLabel(idx: number): string {
    const name = STOP_NAMES[idx];
    if (!this.isMoving && idx === this.currentStopIdx) return `[E] Cab docked at ${name}`;
    if (this.isMoving && idx === this.targetStopIdx) return `[E] Cab en route to ${name}`;
    return `[E] Send cab to ${name}`;
  }

  public getCabGlobalPos(): THREE.Vector3 {
    return this.cabNode.position.clone();
  }

  public isPlayerInside(playerPos: THREE.Vector3): boolean {
    const local = this.cabNode.worldToLocal(playerPos.clone());
    return Math.abs(local.x) < 1.65 && Math.abs(local.z) < 1.65 && local.y >= -1.5 && local.y <= 1.5;
  }

  public getInteractionPrompt(playerPos?: THREE.Vector3): string {
    if (this.isMoving) {
      return `${this.spokeName} cab moving to ${STOP_NAMES[this.targetStopIdx]}...`;
    }
    if (playerPos && this.isPlayerInside(playerPos)) {
      return `[E] Send cab to ${STOP_NAMES[(this.currentStopIdx + 1) % this.stopRadii.length]}`;
    }
    const dest = playerPos ? this.nearestStopIdx(playerPos) : (this.currentStopIdx + 1) % this.stopRadii.length;
    if (dest === this.currentStopIdx) return `${this.spokeName} cab is docked at ${STOP_NAMES[dest]}`;
    return `[E] Call ${this.spokeName} cab to ${STOP_NAMES[dest]}`;
  }

  public dispose(): void {
    this.physics.removeBody(this.cabBody);
    for (const d of this.disposables) d.dispose();
  }
}
