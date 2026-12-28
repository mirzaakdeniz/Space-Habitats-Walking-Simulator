import * as THREE from 'three';
import type { PhysicsWorld, PlayerPhysicsHandle } from '../core/physics';
import type { BenchSpot, ButtonTarget, CallPanel, Habitat, SpokeElevatorHandle, TelemetryData } from '../core/types';
import { CoriolisBall } from './coriolisBall';
import type { ProceduralAudio } from './proceduralAudio';

type ActiveInteractable =
  | { kind: 'button'; data: ButtonTarget }
  | { kind: 'elevator'; data: SpokeElevatorHandle }
  | { kind: 'panel'; data: CallPanel }
  | { kind: 'bench'; data: BenchSpot }
  | null;

export interface PlayerCallbacks {
  onTelemetry(data: TelemetryData): void;
  onInteraction(prompt: string): void;
  onBallLog(text: string): void;
  onPauseToggled(paused: boolean): void;
  onToast(msg: string): void;
  onPointerLockChange(locked: boolean): void;
}

/**
 * First-person curved-gravity & seamless Zero-G 6-DOF controller.
 */
export class StationPlayer {
  public static readonly WALK_SPEED = 4.4;
  public static readonly SPRINT_SPEED = 8.2;
  public static readonly JUMP_SPEED = 4.4;
  public static readonly ZERO_G_THRUST = 6.0;
  public static readonly BASE_FOV = 76;
  public static readonly ZOOM_FOV = 18;
  public static readonly BALL_LIMIT = 24;

  public readonly camera: THREE.PerspectiveCamera;
  public readonly orbitCamera: THREE.PerspectiveCamera;
  public readonly position = new THREE.Vector3();
  public readonly quaternion = new THREE.Quaternion();
  public readonly velocity = new THREE.Vector3();

  public mouseSensitivity = 0.0022;
  public userFov = StationPlayer.BASE_FOV;
  public isPaused = false;
  public isZeroG = false;
  public isSitting = false;
  public isOrbitCam = false;
  public isZooming = false;
  public isPointerLocked = false;

  private readonly habitat: Habitat;
  private readonly physics: PhysicsWorld;
  private readonly audio: ProceduralAudio;
  private readonly domElement: HTMLElement;
  private readonly ballContainer: THREE.Group;
  private readonly callbacks: PlayerCallbacks;
  private readonly physHandle: PlayerPhysicsHandle;
  private readonly headOffset = new THREE.Vector3(0, 0.68, 0);

  private pitch = 0;
  private strideAccum = 0;
  private onFloor = false;

  private orbitYaw = 0.58;
  private orbitPitch = 0.3;
  private orbitDist = 108;
  private orbitAltDist = 108;
  private orbitMinDist = 55;
  private orbitMaxDist = 240;
  private orbitTarget = new THREE.Vector3();
  private orbitAltTarget = new THREE.Vector3();
  private orbitUseAlt = false;
  /** 0 = follow vehicle, 1 = ground-fixed trackside, 2 = ground-fixed overview */
  private orbitMode: 0 | 1 | 2 = 0;
  private orbitDragging = false;
  private lookDragging = false;
  private lastPointerX = 0;
  private lastPointerY = 0;

  private readonly keys = new Set<string>();
  private readonly balls: CoriolisBall[] = [];
  private lastBallText = 'Press [F] to throw · [G] to drop a Coriolis sphere';
  private rangeDist = -1;
  private rangeTarget = '';
  private telemetryAccum = 1.0; // Emit immediately on first tick
  private activeInteractable: ActiveInteractable = null;
  private sittingBench: BenchSpot | null = null;
  private preSitPos = new THREE.Vector3();
  private preSitQuat = new THREE.Quaternion();

  private readonly boundKeyDown: (e: KeyboardEvent) => void;
  private readonly boundKeyUp: (e: KeyboardEvent) => void;
  private readonly boundMouseDown: (e: MouseEvent) => void;
  private readonly boundMouseUp: (e: MouseEvent) => void;
  private readonly boundMouseMove: (e: MouseEvent) => void;
  private readonly boundWheel: (e: WheelEvent) => void;
  private readonly boundContextMenu: (e: MouseEvent) => void;
  private readonly boundPointerLockChange: () => void;

  constructor(
    scene: THREE.Scene,
    domElement: HTMLElement,
    habitat: Habitat,
    physics: PhysicsWorld,
    audio: ProceduralAudio,
    callbacks: PlayerCallbacks,
  ) {
    this.domElement = domElement;
    this.habitat = habitat;
    this.physics = physics;
    this.audio = audio;
    this.callbacks = callbacks;

    const odef = habitat.getOrbitCameraDefaults();
    this.orbitTarget.copy(odef.target);
    this.orbitAltTarget.copy(odef.altTarget);
    this.orbitDist = odef.dist;
    this.orbitAltDist = odef.altDist;
    this.orbitMinDist = odef.minDist;
    this.orbitMaxDist = odef.maxDist;
    this.orbitYaw = odef.yaw;
    this.orbitPitch = odef.pitch;

    const aspect = domElement.clientWidth / Math.max(1, domElement.clientHeight);
    this.camera = new THREE.PerspectiveCamera(this.userFov, aspect, 0.08, 6000);
    this.orbitCamera = new THREE.PerspectiveCamera(52, aspect, 0.5, 8000);

    this.ballContainer = new THREE.Group();
    this.ballContainer.name = 'CoriolisBalls';
    scene.add(this.ballContainer);

    const spawn = habitat.getSpawnTransform();
    this.position.copy(spawn.position);
    this.quaternion.copy(spawn.quaternion);
    this.physHandle = physics.createPlayerBody(this.position, this.quaternion, 0.34, 0.49);
    this.syncCamera();
    this.updateOrbitCamera();

    this.boundKeyDown = (e) => this.handleKeyDown(e);
    this.boundKeyUp = (e) => this.keys.delete(e.code);
    this.boundMouseDown = (e) => this.handleMouseDown(e);
    this.boundMouseUp = (e) => this.handleMouseUp(e);
    this.boundMouseMove = (e) => this.handleMouseMove(e);
    this.boundWheel = (e) => this.handleWheel(e);
    this.boundContextMenu = (e) => e.preventDefault();
    this.boundPointerLockChange = () => {
      this.isPointerLocked = document.pointerLockElement === this.domElement;
      this.callbacks.onPointerLockChange(this.isPointerLocked);
    };

    window.addEventListener('keydown', this.boundKeyDown);
    window.addEventListener('keyup', this.boundKeyUp);
    this.domElement.addEventListener('mousedown', this.boundMouseDown);
    window.addEventListener('mouseup', this.boundMouseUp);
    window.addEventListener('mousemove', this.boundMouseMove);
    this.domElement.addEventListener('wheel', this.boundWheel, { passive: true });
    this.domElement.addEventListener('contextmenu', this.boundContextMenu);
    document.addEventListener('pointerlockchange', this.boundPointerLockChange);
  }

  public getActiveCamera(): THREE.PerspectiveCamera {
    return this.isOrbitCam ? this.orbitCamera : this.camera;
  }

  public setOrbitView(useAlt: boolean, yaw?: number, pitch?: number, dist?: number): void {
    this.isOrbitCam = true;
    this.orbitUseAlt = useAlt;
    this.orbitMode = useAlt ? 2 : 0;
    if (yaw !== undefined) this.orbitYaw = yaw;
    if (pitch !== undefined) this.orbitPitch = pitch;
    if (dist !== undefined) this.orbitDist = dist;
    else this.orbitDist = useAlt ? this.orbitAltDist : this.orbitDist;
    this.updateOrbitCamera();
  }

  public setOrbitMode(mode: 0 | 1 | 2, yaw?: number, pitch?: number, dist?: number): void {
    this.isOrbitCam = true;
    this.orbitMode = mode;
    this.orbitUseAlt = mode === 2;
    if (yaw !== undefined) this.orbitYaw = yaw;
    if (pitch !== undefined) this.orbitPitch = pitch;
    if (dist !== undefined) this.orbitDist = dist;
    else if (mode === 2) this.orbitDist = this.orbitAltDist;
    else this.orbitDist = this.habitat.getOrbitCameraDefaults().dist;
    this.updateOrbitCamera();
  }

  public getOrbitModeLabel(): string {
    if (this.orbitMode === 1) return 'ORBIT · GROUND TRACKSIDE';
    if (this.orbitMode === 2) return 'ORBIT · GROUND OVERVIEW';
    return 'ORBIT · FOLLOW VEHICLE';
  }

  public resize(width: number, height: number): void {
    const aspect = width / Math.max(1, height);
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.orbitCamera.aspect = aspect;
    this.orbitCamera.updateProjectionMatrix();
  }

  public setPaused(paused: boolean): void {
    this.isPaused = paused;
    if (paused && document.pointerLockElement === this.domElement) {
      document.exitPointerLock();
    }
    this.keys.clear();
    this.isZooming = false;
    this.callbacks.onPauseToggled(paused);
  }

  public syncBodyToPosition(): void {
    this.physHandle.body.setTranslation(
      { x: this.position.x, y: this.position.y, z: this.position.z },
      true,
    );
    this.physHandle.body.setRotation(
      { x: this.quaternion.x, y: this.quaternion.y, z: this.quaternion.z, w: this.quaternion.w },
      true,
    );
    this.syncCamera();
  }

  public resetToSpawn(): void {
    this.isSitting = false;
    this.sittingBench = null;
    if (this.isOrbitCam) this.toggleOrbitCam();
    this.velocity.set(0, 0, 0);
    this.pitch = 0;
    const spawn = this.habitat.getSpawnTransform();
    this.position.copy(spawn.position);
    this.quaternion.copy(spawn.quaternion);
    this.syncBodyToPosition();
    this.audio.playChime();
    this.callbacks.onToast(this.habitat.getResetToast());
  }

  public requestPointerLock(): void {
    if (!this.isPaused && !this.isOrbitCam && document.pointerLockElement !== this.domElement) {
      try {
        void this.domElement.requestPointerLock();
      } catch {
        // Ignore pointer lock rejection in automated browsers
      }
    }
  }

  private handleKeyDown(e: KeyboardEvent): void {
    this.audio.unlock();
    if (e.repeat) {
      this.keys.add(e.code);
      return;
    }

    if (e.code === 'Escape') {
      this.setPaused(!this.isPaused);
      return;
    }
    if (e.code === 'Backspace') {
      e.preventDefault();
      this.resetToSpawn();
      if (this.isPaused) this.setPaused(false);
      return;
    }
    if (this.isPaused) return;

    this.keys.add(e.code);

    switch (e.code) {
      case 'KeyE':
        this.handleInteract();
        break;
      case 'KeyF':
        this.spawnBall(true);
        break;
      case 'KeyG':
        this.spawnBall(false);
        break;
      case 'KeyR':
        this.clearBalls();
        break;
      case 'KeyV':
        this.toggleOrbitCam();
        break;
      case 'KeyC':
        if (this.isOrbitCam) {
          const hasGround = typeof this.habitat.getGroundRotationY === 'function';
          if (hasGround) {
            this.orbitMode = ((this.orbitMode + 1) % 3) as 0 | 1 | 2;
            this.orbitUseAlt = this.orbitMode === 2;
            this.orbitDist =
              this.orbitMode === 2
                ? this.orbitAltDist
                : this.habitat.getOrbitCameraDefaults().dist;
            this.updateOrbitCamera();
            this.callbacks.onToast(`Camera: ${this.getOrbitModeLabel()}`);
          } else if (!this.orbitAltTarget.equals(this.orbitTarget)) {
            this.orbitUseAlt = !this.orbitUseAlt;
            this.orbitDist = this.orbitUseAlt
              ? this.orbitAltDist
              : this.habitat.getOrbitCameraDefaults().dist;
            this.updateOrbitCamera();
          }
        }
        break;
      case 'KeyX':
        if (this.habitat.toggleXRay) {
          const on = this.habitat.toggleXRay();
          this.audio.playChime();
          this.callbacks.onToast(`X-Ray Underground Vision: ${on ? 'ON' : 'OFF'}`);
        }
        break;
      case 'Digit1':
        this.habitat.applyPreset(0);
        break;
      case 'Digit2':
        this.habitat.applyPreset(1);
        break;
      case 'Digit3':
        this.habitat.applyPreset(2);
        break;
      case 'Digit4':
        this.habitat.applyPreset(3);
        break;
      case 'BracketLeft':
        this.habitat.setRpm(this.habitat.rpm - 0.25, 'Custom Spin');
        break;
      case 'BracketRight':
        this.habitat.setRpm(this.habitat.rpm + 0.25, 'Custom Spin');
        break;
    }
  }

  private handleMouseDown(e: MouseEvent): void {
    this.audio.unlock();
    if (this.isPaused) return;
    if (e.button === 2) {
      this.isZooming = true;
    } else if (e.button === 0) {
      if (this.isOrbitCam) {
        this.orbitDragging = true;
      } else {
        this.lookDragging = true;
        this.lastPointerX = e.clientX;
        this.lastPointerY = e.clientY;
        this.requestPointerLock();
      }
    }
  }

  private handleMouseUp(e: MouseEvent): void {
    if (e.button === 2) this.isZooming = false;
    if (e.button === 0) {
      this.orbitDragging = false;
      this.lookDragging = false;
    }
  }

  private handleMouseMove(e: MouseEvent): void {
    if (this.isPaused) return;
    let dx = 0;
    let dy = 0;
    if (this.isPointerLocked) {
      dx = e.movementX;
      dy = e.movementY;
    } else if (this.orbitDragging || this.lookDragging) {
      dx = e.clientX - this.lastPointerX;
      dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    } else {
      return;
    }

    if (this.isOrbitCam) {
      this.orbitYaw -= dx * this.mouseSensitivity * 1.6;
      this.orbitPitch = THREE.MathUtils.clamp(
        this.orbitPitch + dy * this.mouseSensitivity * 1.6,
        -1.25,
        1.25,
      );
      this.updateOrbitCamera();
    } else {
      const sensMult = this.isZooming ? 0.28 : 1.0;
      const yawQ = new THREE.Quaternion().setFromAxisAngle(
        new THREE.Vector3(0, 1, 0),
        -dx * this.mouseSensitivity * sensMult,
      );
      this.quaternion.multiply(yawQ).normalize();
      this.pitch = THREE.MathUtils.clamp(
        this.pitch - dy * this.mouseSensitivity * sensMult,
        -1.42,
        1.42,
      );
    }
  }

  private handleWheel(e: WheelEvent): void {
    if (this.isPaused || !this.isOrbitCam) return;
    const span = this.orbitMaxDist - this.orbitMinDist;
    this.orbitDist = THREE.MathUtils.clamp(
      this.orbitDist + Math.sign(e.deltaY) * span * 0.06,
      this.orbitMinDist,
      this.orbitMaxDist,
    );
    this.updateOrbitCamera();
  }

  public fixedUpdate(dt: number): void {
    // Pause stops active Coriolis ball simulation.
    if (this.isPaused) return;

    // Carry player cleanly with any Spoke Elevator cab they stand inside
    for (const elev of this.habitat.elevators) {
      const cabDelta = elev.getCabDelta();
      if (elev.isPlayerInside(this.position) && cabDelta.lengthSq() > 0) {
        this.position.add(cabDelta);
        this.physHandle.body.setTranslation(
          { x: this.position.x, y: this.position.y, z: this.position.z },
          true,
        );
      }
    }

    // Carry player on open-top planetary elevator platforms
    const pDelta = this.habitat.getPlatformCarryDelta(this.position);
    if (pDelta.lengthSq() > 0) {
      this.position.add(pDelta);
      this.physHandle.body.setTranslation(
        { x: this.position.x, y: this.position.y, z: this.position.z },
        true,
      );
    }

    // Carry player cleanly with any active gimbaled cabin frame (e.g., Ares Express maglev coach)
    const frameMat = this.habitat.getFrameDeltaMatrix();
    if (frameMat) {
      this.position.applyMatrix4(frameMat);
      const rotQ = new THREE.Quaternion().setFromRotationMatrix(frameMat);
      this.quaternion.premultiply(rotQ).normalize();
      this.physHandle.body.setTranslation(
        { x: this.position.x, y: this.position.y, z: this.position.z },
        true,
      );
      this.physHandle.body.setRotation(
        { x: this.quaternion.x, y: this.quaternion.y, z: this.quaternion.z, w: this.quaternion.w },
        true,
      );
    }

    if (this.isSitting && this.sittingBench) {
      const up = this.habitat.getLocalUp(this.position);
      this.position.copy(this.sittingBench.getSeatGlobalPos()).addScaledVector(up, 0.55);
      this.velocity.set(0, 0, 0);
      this.syncCamera();
      this.updateBalls(dt);
      this.emitTelemetry(dt);
      return;
    }

    this.isZeroG = this.habitat.isZeroGAt(this.position);

    if (this.isOrbitCam) {
      this.updateOrbitCamera();
      this.updateBalls(dt);
      this.emitTelemetry(dt);
      return;
    }

    if (this.isZeroG) {
      this.processZeroG(dt);
    } else {
      this.processCurvedGravity(dt);
    }

    this.habitat.setPlayerState?.(this.position, this.onFloor);
    this.updateBalls(dt);
    this.syncCamera();
    this.updateInteractable();
    this.emitTelemetry(dt);
  }

  private processCurvedGravity(dt: number): void {
    const targetUp = this.habitat.getLocalUp(this.position);
    this.physHandle.controller.setUp({ x: targetUp.x, y: targetUp.y, z: targetUp.z });

    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.quaternion);
    fwd.addScaledVector(targetUp, -fwd.dot(targetUp));
    if (fwd.lengthSq() < 1e-4) {
      fwd.copy(this.habitat.getSpinwardDir(this.position));
    }
    fwd.normalize();
    const right = new THREE.Vector3().crossVectors(fwd, targetUp).normalize();
    const back = fwd.clone().negate();
    const alignedQuat = new THREE.Quaternion().setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(right, targetUp, back),
    );
    this.quaternion.slerp(alignedQuat, THREE.MathUtils.clamp(dt * 14, 0, 1)).normalize();

    let ix = 0;
    let iy = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) iy += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) iy -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) ix += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) ix -= 1;
    const len = Math.hypot(ix, iy);
    if (len > 1) {
      ix /= len;
      iy /= len;
    }

    const moveDir = right.clone().multiplyScalar(ix).addScaledVector(fwd, iy);
    const speed =
      this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')
        ? StationPlayer.SPRINT_SPEED
        : StationPlayer.WALK_SPEED;

    const vRadial = targetUp.clone().multiplyScalar(this.velocity.dot(targetUp));
    const vTan = this.velocity.clone().sub(vRadial);

    if (this.onFloor) {
      const targetTan = moveDir.clone().multiplyScalar(speed);
      vTan.lerp(targetTan, THREE.MathUtils.clamp(dt * 14, 0, 1));
      if (this.keys.has('Space')) {
        vRadial.copy(targetUp).multiplyScalar(StationPlayer.JUMP_SPEED);
      } else {
        vRadial.copy(targetUp).multiplyScalar(-0.6);
      }
    } else {
      vTan.addScaledVector(moveDir, dt * 2.2);
      const aApp = this.habitat.getApparentAccel(this.position, this.velocity);
      const aRad = aApp.dot(targetUp);
      vRadial.addScaledVector(targetUp, aRad * dt);
      vTan.addScaledVector(aApp.clone().addScaledVector(targetUp, -aRad), dt);
    }

    this.velocity.copy(vTan).add(vRadial);
    const desired = this.velocity.clone().multiplyScalar(dt);
    this.physHandle.controller.computeColliderMovement(this.physHandle.collider, {
      x: desired.x,
      y: desired.y,
      z: desired.z,
    });
    const corrected = this.physHandle.controller.computedMovement();
    this.onFloor = this.physHandle.controller.computedGrounded();
    this.position.x += corrected.x;
    this.position.y += corrected.y;
    this.position.z += corrected.z;
    this.physHandle.body.setTranslation(
      { x: this.position.x, y: this.position.y, z: this.position.z },
      true,
    );
    this.physHandle.body.setRotation(
      { x: this.quaternion.x, y: this.quaternion.y, z: this.quaternion.z, w: this.quaternion.w },
      true,
    );

    const tanSpeed = vTan.length();
    if (this.onFloor && tanSpeed > 0.6) {
      this.strideAccum += tanSpeed * dt;
      if (this.strideAccum >= 1.95) {
        this.strideAccum = 0;
        this.audio.playFootstep(this.habitat.getEffectiveGravityG(this.position, this.velocity));
      }
    }
  }

  private processZeroG(dt: number): void {
    const camRight = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
    const camUp = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion);
    const camBack = new THREE.Vector3(0, 0, 1).applyQuaternion(this.camera.quaternion);

    const thrust = new THREE.Vector3();
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) thrust.sub(camBack);
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) thrust.add(camBack);
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) thrust.add(camRight);
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) thrust.sub(camRight);
    if (this.keys.has('Space')) thrust.add(camUp);
    if (this.keys.has('ControlLeft') || this.keys.has('ControlRight')) thrust.sub(camUp);

    if (this.keys.has('KeyQ')) {
      this.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -1.6 * dt)).normalize();
    }
    if (this.keys.has('KeyE')) {
      this.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), 1.6 * dt)).normalize();
    }

    if (thrust.lengthSq() > 0.001) {
      this.velocity.addScaledVector(thrust.normalize(), StationPlayer.ZERO_G_THRUST * dt);
    }
    this.velocity.multiplyScalar(Math.pow(0.38, dt));

    const desired = this.velocity.clone().multiplyScalar(dt);
    this.physHandle.controller.computeColliderMovement(this.physHandle.collider, {
      x: desired.x,
      y: desired.y,
      z: desired.z,
    });
    const corrected = this.physHandle.controller.computedMovement();
    this.position.x += corrected.x;
    this.position.y += corrected.y;
    this.position.z += corrected.z;
    this.physHandle.body.setTranslation(
      { x: this.position.x, y: this.position.y, z: this.position.z },
      true,
    );
    this.physHandle.body.setRotation(
      { x: this.quaternion.x, y: this.quaternion.y, z: this.quaternion.z, w: this.quaternion.w },
      true,
    );
    this.onFloor = false;
  }

  private updateBalls(dt: number): void {
    for (let i = this.balls.length - 1; i >= 0; i--) {
      const b = this.balls[i];
      b.update(dt);
      if (b.expired) {
        b.dispose();
        this.balls.splice(i, 1);
      }
    }
  }

  private syncCamera(): void {
    const headWorld = this.headOffset.clone().applyQuaternion(this.quaternion).add(this.position);
    this.camera.position.copy(headWorld);
    const pitchQ = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(1, 0, 0),
      this.pitch,
    );
    this.camera.quaternion.copy(this.quaternion).multiply(pitchQ);
  }

  private updateOrbitCamera(): void {
    const baseTgt = this.orbitMode === 2 ? this.orbitAltTarget : this.orbitTarget;
    const tgt = baseTgt.clone();
    const rotY = this.orbitMode > 0 && this.habitat.getGroundRotationY ? this.habitat.getGroundRotationY() : 0;
    const ox = Math.cos(this.orbitPitch) * Math.sin(this.orbitYaw) * this.orbitDist;
    const oy = Math.sin(this.orbitPitch) * this.orbitDist;
    const oz = Math.cos(this.orbitPitch) * Math.cos(this.orbitYaw) * this.orbitDist;

    if (rotY !== 0) {
      const yAxis = new THREE.Vector3(0, 1, 0);
      tgt.applyAxisAngle(yAxis, rotY);
      const off = new THREE.Vector3(ox, oy, oz).applyAxisAngle(yAxis, rotY);
      this.orbitCamera.position.copy(tgt).add(off);
    } else {
      this.orbitCamera.position.set(tgt.x + ox, tgt.y + oy, tgt.z + oz);
    }
    this.orbitCamera.lookAt(tgt);
  }

  private toggleOrbitCam(): void {
    this.isOrbitCam = !this.isOrbitCam;
    if (this.isOrbitCam) {
      if (document.pointerLockElement === this.domElement) {
        document.exitPointerLock();
      }
      this.updateOrbitCamera();
    }
  }

  private updateInteractable(): void {
    this.activeInteractable = null;
    const camPos = this.camera.position;
    const camFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);

    let bestBtnScore = -999;
    let bestBtn: ButtonTarget | null = null;
    for (const bt of this.habitat.buttonTargets) {
      const maxD = bt.maxDist ?? 3.6;
      const toBtn = bt.node.getWorldPosition(new THREE.Vector3()).sub(camPos);
      const d = toBtn.length();
      if (d > maxD || d < 0.05) continue;
      const align = camFwd.dot(toBtn.divideScalar(d));
      const minAlign = bt.minAlign ?? 0.45;
      if (align < minAlign) continue;
      const score = align * 3 - d * 0.25;
      if (score > bestBtnScore) {
        bestBtnScore = score;
        bestBtn = bt;
      }
    }

    if (bestBtn) {
      this.activeInteractable = { kind: 'button', data: bestBtn };
      const labelTxt = typeof bestBtn.label === 'function' ? bestBtn.label() : bestBtn.label;
      this.callbacks.onInteraction(labelTxt);
      return;
    }

    let bestDist = 4.8;
    let prompt = '';

    for (const elev of this.habitat.elevators) {
      const d = this.position.distanceTo(elev.getCabGlobalPos());
      if (d < bestDist) {
        bestDist = d;
        this.activeInteractable = { kind: 'elevator', data: elev };
        prompt = elev.getInteractionPrompt(this.position);
      }
    }

    for (const panel of this.habitat.callPanels) {
      const d = this.position.distanceTo(panel.pos);
      if (d < 3.8 && d < bestDist) {
        bestDist = d;
        this.activeInteractable = { kind: 'panel', data: panel };
        prompt = panel.label;
      }
    }

    for (const b of this.habitat.benches) {
      const d = this.position.distanceTo(b.position);
      if (d < 3.4 && d < bestDist) {
        bestDist = d;
        this.activeInteractable = { kind: 'bench', data: b };
        prompt = b.getInteractionPrompt();
      }
    }

    this.callbacks.onInteraction(prompt);
  }

  private handleInteract(): void {
    if (this.isSitting) {
      this.isSitting = false;
      this.position.copy(this.preSitPos);
      this.quaternion.copy(this.preSitQuat);
      this.sittingBench = null;
      return;
    }
    if (!this.activeInteractable) return;

    if (this.activeInteractable.kind === 'elevator') {
      const msg = this.activeInteractable.data.interact(this.position);
      this.audio.playChime();
      this.callbacks.onToast(msg);
    } else if (this.activeInteractable.kind === 'button') {
      this.activeInteractable.data.callback();
      this.audio.playChime();
      const rawToast = this.activeInteractable.data.toast;
      const toastTxt = typeof rawToast === 'function' ? rawToast() : rawToast;
      if (toastTxt) {
        this.callbacks.onToast(toastTxt);
      }
    } else if (this.activeInteractable.kind === 'panel') {
      const p = this.activeInteractable.data;
      const elev = this.habitat.elevators[p.elevIdx];
      if (elev) {
        const msg = elev.callTo(p.stopIdx);
        this.audio.playChime();
        this.callbacks.onToast(msg);
      }
    } else if (this.activeInteractable.kind === 'bench') {
      this.preSitPos.copy(this.position);
      this.preSitQuat.copy(this.quaternion);
      this.sittingBench = this.activeInteractable.data;
      this.isSitting = true;
    }
  }

  public spawnBall(isThrow: boolean): void {
    if (this.balls.length >= StationPlayer.BALL_LIMIT) {
      const oldest = this.balls.shift();
      oldest?.dispose();
    }
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
    const startPos = this.camera.position.clone().addScaledVector(fwd, 0.72);
    const initVel = isThrow
      ? this.velocity.clone().addScaledVector(fwd, 8.5)
      : new THREE.Vector3(0, 0, 0);
    const colorHex = isThrow ? '#ff9e2c' : '#38d4ff';
    const label = isThrow ? 'THROW' : 'DROP';

    const ball = new CoriolisBall(
      this.ballContainer,
      this.habitat,
      this.physics,
      startPos,
      initVel,
      label,
      colorHex,
      (mode, driftCm, flightT, dropH) => {
        const dirStr = driftCm >= 0 ? 'spinward' : 'anti-spinward';
        this.lastBallText = `${mode} DRIFT: ${driftCm >= 0 ? '+' : ''}${driftCm.toFixed(1)} cm ${dirStr} | DROP: ${dropH.toFixed(2)} m | FLIGHT: ${flightT.toFixed(2)} s`;
        this.callbacks.onBallLog(this.lastBallText);
      },
      (spd) => this.audio.playBounce(spd),
      this.physHandle.collider,
    );
    this.balls.push(ball);
  }

  public clearBalls(): void {
    for (const b of this.balls) b.dispose();
    this.balls.length = 0;
    this.lastBallText = 'Cleared Coriolis test spheres';
    this.callbacks.onBallLog(this.lastBallText);
  }

  private emitTelemetry(dt: number): void {
    const targetFov = this.isZooming && !this.isOrbitCam ? StationPlayer.ZOOM_FOV : this.userFov;
    const nextFov = THREE.MathUtils.lerp(
      this.camera.fov,
      targetFov,
      THREE.MathUtils.clamp(dt * 10, 0, 1),
    );
    if (Math.abs(nextFov - this.camera.fov) > 0.01) {
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
    }

    // Throttle DOM telemetry updates to 10 Hz for smooth 60 FPS WebGL performance
    this.telemetryAccum += dt;
    if (this.telemetryAccum < 0.10) return;
    this.telemetryAccum = 0;

    this.rangeDist = -1;
    this.rangeTarget = '';
    if (this.isZooming && !this.isOrbitCam) {
      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
      const hit = this.physics.castRay(this.camera.position, fwd, 500, this.physHandle.collider);
      if (hit) {
        this.rangeDist = hit.distance;
        this.rangeTarget = this.habitat.getSectorInfo(hit.point);
      }
    }

    const r = this.habitat.getRadius(this.position);
    const gEff = this.habitat.getEffectiveGravityG(this.position, this.velocity);
    const gStatic = this.habitat.getStaticGravityG(r);
    this.callbacks.onTelemetry({
      title: this.habitat.title,
      envSummary: this.habitat.getEnvSummary(),
      extra: this.habitat.getExtraTelemetry(this.position),
      sector: this.habitat.getSectorInfo(this.position),
      deck: this.habitat.getDeckLabel(this.position),
      radius: r,
      rpm: this.habitat.rpm,
      omega: this.habitat.omega,
      preset: this.habitat.presetLabel,
      gEff,
      gDelta: gEff - gStatic,
      mode: this.isOrbitCam
        ? this.getOrbitModeLabel()
        : this.isZeroG
          ? 'ZERO-G 6-DOF'
          : this.isSitting
            ? 'SEATED'
            : 'CURVED-G',
      zooming: this.isZooming && !this.isOrbitCam,
      rangeDist: this.rangeDist,
      rangeTarget: this.rangeTarget,
      lastBall: this.lastBallText,
    });
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    this.domElement.removeEventListener('mousedown', this.boundMouseDown);
    window.removeEventListener('mouseup', this.boundMouseUp);
    window.removeEventListener('mousemove', this.boundMouseMove);
    this.domElement.removeEventListener('wheel', this.boundWheel);
    this.domElement.removeEventListener('contextmenu', this.boundContextMenu);
    document.removeEventListener('pointerlockchange', this.boundPointerLockChange);
    this.clearBalls();
    this.ballContainer.parent?.remove(this.ballContainer);
    this.physics.removeBody(this.physHandle.body);
  }
}
