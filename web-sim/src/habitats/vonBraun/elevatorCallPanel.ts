import * as THREE from 'three';
import type { PhysicsWorld } from '../../core/physics';
import type { ButtonTarget, SpokeElevatorHandle } from '../../core/types';

const PEDESTAL_SIZE = new THREE.Vector3(0.52, 1.2, 0.22);
const SCREEN_CANVAS_W = 512;
const SCREEN_CANVAS_H = 288;

export interface LandingCallPanelOptions {
  parent: THREE.Object3D;
  elevator: SpokeElevatorHandle;
  stopIdx: number;
  /** Pedestal centre, 0.6 m above the deck floor. */
  center: THREE.Vector3;
  quaternion: THREE.Quaternion;
  physics: PhysicsWorld;
  buttonTargets: ButtonTarget[];
  disposables: Array<{ dispose(): void }>;
}

/**
 * Solid waist-height call pedestal beside a spoke landing. Its double-sided
 * screen mirrors the cab's live state (docked / inbound / en route) and its
 * call button lights while the cab is on its way or waiting.
 */
export class LandingCallPanel {
  private readonly elevator: SpokeElevatorHandle;
  private readonly stopIdx: number;
  private canvas: HTMLCanvasElement | null = null;
  private texture: THREE.CanvasTexture | null = null;
  private readonly buttonMesh: THREE.Mesh;
  private readonly buttonLitMat: THREE.MeshStandardMaterial;
  private readonly buttonDimMat: THREE.MeshStandardMaterial;
  private displayKey = '';
  private lastToast = '';

  constructor(opts: LandingCallPanelOptions) {
    const { parent, elevator, stopIdx, center, quaternion, physics, buttonTargets, disposables } = opts;
    this.elevator = elevator;
    this.stopIdx = stopIdx;

    const group = new THREE.Group();
    group.name = `LandingCallPanel_${elevator.spokeName.replace(/\s+/g, '')}_${stopIdx}`;
    group.position.copy(center);
    group.quaternion.copy(quaternion);
    parent.add(group);

    const bodyMat = new THREE.MeshStandardMaterial({ color: '#e6ecf3', roughness: 0.35, metalness: 0.15 });
    const bodyGeom = new THREE.BoxGeometry(PEDESTAL_SIZE.x, PEDESTAL_SIZE.y, PEDESTAL_SIZE.z);
    const body = new THREE.Mesh(bodyGeom, bodyMat);
    body.name = 'LandingPedestal';
    group.add(body);
    disposables.push(bodyMat, bodyGeom);
    physics.addStaticBox(center, PEDESTAL_SIZE, quaternion);

    if (typeof document !== 'undefined') {
      this.canvas = document.createElement('canvas');
      this.canvas.width = SCREEN_CANVAS_W;
      this.canvas.height = SCREEN_CANVAS_H;
      this.texture = new THREE.CanvasTexture(this.canvas);
      this.texture.colorSpace = THREE.SRGBColorSpace;
      const screenMat = new THREE.MeshBasicMaterial({ map: this.texture, side: THREE.DoubleSide });
      const screenGeom = new THREE.PlaneGeometry(0.44, 0.25);
      const front = new THREE.Mesh(screenGeom, screenMat);
      front.position.set(0, 0.32, 0.115);
      group.add(front);
      const back = new THREE.Mesh(screenGeom, screenMat);
      back.position.set(0, 0.32, -0.115);
      back.rotation.y = Math.PI;
      group.add(back);
      disposables.push(this.texture, screenMat, screenGeom);
    }

    const btnGeom = new THREE.CylinderGeometry(0.06, 0.06, 0.035, 16);
    btnGeom.rotateX(Math.PI * 0.5);
    this.buttonDimMat = new THREE.MeshStandardMaterial({ color: '#3a4656', roughness: 0.45, metalness: 0.2 });
    this.buttonLitMat = new THREE.MeshStandardMaterial({
      color: '#22e89c',
      emissive: '#22e89c',
      emissiveIntensity: 1.6,
      roughness: 0.3,
    });
    this.buttonMesh = new THREE.Mesh(btnGeom, this.buttonDimMat);
    this.buttonMesh.name = `LandingCallButton_${stopIdx}`;
    this.buttonMesh.position.set(0, -0.2, 0.118);
    group.add(this.buttonMesh);
    disposables.push(btnGeom, this.buttonDimMat, this.buttonLitMat);

    buttonTargets.push({
      node: this.buttonMesh,
      label: () => this.buttonLabel(),
      toast: () => this.lastToast,
      callback: () => {
        this.lastToast = this.elevator.callTo(this.stopIdx);
      },
      maxDist: 3.2,
      minAlign: 0.18,
    });

    this.refresh();
  }

  public update(): void {
    this.refresh();
  }

  private isDocked(): boolean {
    return !this.elevator.isMoving && this.elevator.currentStopIdx === this.stopIdx;
  }

  private isInbound(): boolean {
    return this.elevator.isMoving && this.elevator.targetStopIdx === this.stopIdx;
  }

  private buttonLabel(): string {
    const name = this.elevator.stopNames[this.stopIdx];
    if (this.isDocked()) return `[E] Cab docked at ${name}`;
    if (this.isInbound()) return `[E] Cab en route to ${name}`;
    return `[E] Call ${this.elevator.spokeName} cab to ${name}`;
  }

  private refresh(): void {
    const docked = this.isDocked();
    const inbound = this.isInbound();
    const eta = Math.ceil(this.elevator.getEtaSec());
    const status = this.elevator.getStatusLine();
    const key = `${docked}|${inbound}|${status}|${eta}`;
    if (key === this.displayKey) return;
    this.displayKey = key;

    this.buttonMesh.material = docked || inbound ? this.buttonLitMat : this.buttonDimMat;
    this.draw(docked, inbound, eta, status);
  }

  private draw(docked: boolean, inbound: boolean, eta: number, status: string): void {
    if (!this.canvas || !this.texture) return;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;
    const w = SCREEN_CANVAS_W;
    const h = SCREEN_CANVAS_H;

    ctx.fillStyle = '#0a1420';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#2088c8';
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, w - 16, h - 16);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    ctx.fillStyle = '#7de6ff';
    ctx.font = 'bold 30px system-ui, -apple-system, sans-serif';
    ctx.fillText(
      `${this.elevator.spokeName.toUpperCase()} · ${this.elevator.stopNames[this.stopIdx].toUpperCase()}`,
      w / 2,
      52,
    );

    let line: string;
    let color: string;
    if (docked) {
      line = 'CAB DOCKED HERE · DOORS OPEN';
      color = '#22e89c';
    } else if (inbound) {
      line = `CAB INBOUND · ETA ${eta} s`;
      color = '#ffb347';
    } else {
      line = `CAB ${status}`;
      color = '#8fa3b8';
    }
    ctx.fillStyle = color;
    ctx.font = 'bold 28px system-ui, -apple-system, sans-serif';
    ctx.fillText(line, w / 2, 130);

    const active = docked || inbound;
    ctx.fillStyle = active ? '#22e89c' : '#2088c8';
    ctx.fillRect(96, 186, 320, 60);
    ctx.fillStyle = '#0a1420';
    ctx.font = 'bold 26px system-ui, -apple-system, sans-serif';
    ctx.fillText(docked ? 'CAB WAITING' : inbound ? 'ON ITS WAY' : 'PRESS [E] TO CALL', w / 2, 216);

    this.texture.needsUpdate = true;
  }
}
