import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { MeshKit } from '../../core/meshKit';
import type { PhysicsWorld } from '../../core/physics';
import type { ButtonTarget } from '../../core/types';
import type { MaterialLibrary } from '../../world/materials';

interface PressableBtn {
  mesh: THREE.Mesh;
  name: string;
  restZ: number;
  timer: number;
}

/**
 * Upgraded Open-Top Panoramic Platform Elevator linking the -40.0 m Lunar Lava
 * Tube Plaza with the 0.0 m Surface Geodesic Glass Dome.
 *
 * Key features:
 * - Dynamic status perimeter LED strips (emerald ▲ ascending, amber ▼ descending, cyan docked)
 * - Live canvas-texture digital elevation & speed display
 * - Spring-animated physical UP / DOWN buttons + twin landing recall kiosks
 */
export class OpenPlatformElevator {
  public static readonly BOTTOM_Y = -40.0;
  public static readonly TOP_Y = 0.0;
  public static readonly PLATFORM_W = 5.6;
  public static readonly PLATFORM_D = 5.6;
  public static readonly PLATFORM_THICK = 0.34;
  public static readonly MAX_SPEED = 5.8;
  public static readonly ACCEL = 4.2;
  public static readonly TUBE_X = 4.15;
  public static readonly TUBE_R = 1.05;

  public currentY = OpenPlatformElevator.BOTTOM_Y;
  public targetY = OpenPlatformElevator.BOTTOM_Y;
  public isMoving = false;
  public readonly group = new THREE.Group();

  private lastY = OpenPlatformElevator.BOTTOM_Y;
  private velocityY = 0;
  private readonly platformGroup = new THREE.Group();
  private readonly physics: PhysicsWorld;
  private readonly platformBody: RAPIER.RigidBody;
  private readonly pressables: PressableBtn[] = [];
  private readonly statusStripMat: THREE.MeshStandardMaterial;
  private readonly disposables: Array<{ dispose(): void }> = [];

  private altCanvas: HTMLCanvasElement | null = null;
  private altTex: THREE.CanvasTexture | null = null;
  private lastDisplayKey = '';

  constructor(
    parent: THREE.Object3D,
    materials: MaterialLibrary,
    physics: PhysicsWorld,
    buttonTargets: ButtonTarget[],
  ) {
    this.group.name = 'OpenPlatformElevator';
    parent.add(this.group);

    this.statusStripMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#38b6ff'),
      emissive: new THREE.Color('#38b6ff'),
      emissiveIntensity: 1.65,
      roughness: 0.2,
    });
    this.disposables.push(this.statusStripMat);

    this.platformGroup.name = 'ElevatorPlatform';
    this.platformGroup.position.set(0, this.currentY, 0);
    this.group.add(this.platformGroup);

    this.physics = physics;
    this.platformBody = physics.createFixedBody(
      this.platformGroup.position,
      this.platformGroup.quaternion,
    );

    this.buildLiftTubes(materials, physics);
    this.buildPlatform(materials, buttonTargets, physics);
    this.buildLandingCallPedestal(
      OpenPlatformElevator.BOTTOM_Y,
      'Lava Tube Plaza',
      materials,
      buttonTargets,
    );
    this.buildLandingCallPedestal(
      OpenPlatformElevator.TOP_Y,
      'Surface Glass Dome',
      materials,
      buttonTargets,
    );
    this.updateAltDisplay();
  }

  public goUp(): void {
    this.targetY = OpenPlatformElevator.TOP_Y;
    this.isMoving = Math.abs(this.currentY - this.targetY) > 0.02;
    this.triggerPress('Button_UP');
    this.triggerPress('CallButton_UP');
    this.updateStatusColor();
  }

  public goDown(): void {
    this.targetY = OpenPlatformElevator.BOTTOM_Y;
    this.isMoving = Math.abs(this.currentY - this.targetY) > 0.02;
    this.triggerPress('Button_DOWN');
    this.triggerPress('CallButton_DOWN');
    this.updateStatusColor();
  }

  public getStatusText(): string {
    if (this.isMoving) {
      const arrow = this.targetY > this.currentY ? '▲' : '▼';
      const dest = this.targetY > this.currentY ? 'Surface Dome' : 'Lava Tube';
      return `${arrow} ${dest} (${this.currentY >= 0 ? '+' : ''}${this.currentY.toFixed(1)} m)`;
    }
    if (Math.abs(this.currentY - OpenPlatformElevator.TOP_Y) < 0.25) {
      return 'At Surface Glass Dome (0 m)';
    }
    return 'At Lava Tube Plaza (-40 m)';
  }

  public isPlayerOnPlatform(worldPos: THREE.Vector3): boolean {
    return (
      Math.abs(worldPos.x) <= OpenPlatformElevator.PLATFORM_W * 0.5 + 0.15 &&
      Math.abs(worldPos.z) <= OpenPlatformElevator.PLATFORM_D * 0.5 + 0.15 &&
      worldPos.y >= this.currentY - 0.55 &&
      worldPos.y <= this.currentY + 3.2
    );
  }

  public getPlatformDelta(): THREE.Vector3 {
    return new THREE.Vector3(0, this.currentY - this.lastY, 0);
  }

  public update(dt: number): void {
    this.lastY = this.currentY;
    this.updateButtonAnimations(dt);

    const diff = this.targetY - this.currentY;
    const dist = Math.abs(diff);

    if (dist <= 0.005 && Math.abs(this.velocityY) <= 0.15) {
      this.currentY = this.targetY;
      this.velocityY = 0;
      if (this.isMoving) {
        this.isMoving = false;
        this.updateStatusColor();
        this.updateAltDisplay();
      }
    } else {
      this.isMoving = true;
      const dir = Math.sign(diff);
      const brakeSpeed = Math.sqrt(2 * OpenPlatformElevator.ACCEL * dist);
      const desiredVel = dir * Math.min(OpenPlatformElevator.MAX_SPEED, brakeSpeed);
      const maxDv = OpenPlatformElevator.ACCEL * dt;
      if (Math.abs(desiredVel - this.velocityY) <= maxDv) {
        this.velocityY = desiredVel;
      } else {
        this.velocityY += Math.sign(desiredVel - this.velocityY) * maxDv;
      }
      const step = this.velocityY * dt;
      if (Math.abs(step) >= dist && Math.sign(step) === dir) {
        this.currentY = this.targetY;
        this.velocityY = 0;
        this.isMoving = false;
        this.updateStatusColor();
      } else {
        this.currentY += step;
      }
      this.updateAltDisplay();
    }

    this.platformGroup.position.y = this.currentY;
    if (Math.abs(this.currentY - this.lastY) > 1e-6) {
      this.platformBody.setTranslation({ x: 0, y: this.currentY, z: 0 }, true);
    }
  }

  private updateStatusColor(): void {
    let hex = '#38b6ff';
    if (this.isMoving) {
      hex = this.targetY > this.currentY ? '#22e89c' : '#ff9d2e';
    }
    const c = new THREE.Color(hex);
    this.statusStripMat.color.copy(c);
    this.statusStripMat.emissive.copy(c);
  }

  private updateAltDisplay(): void {
    if (!this.altCanvas || !this.altTex) return;
    const arrow = this.isMoving ? (this.targetY > this.currentY ? '▲' : '▼') : '●';
    const spd = Math.abs(this.velocityY);
    const key = `${arrow}_${this.currentY.toFixed(1)}_${spd.toFixed(1)}`;
    if (key === this.lastDisplayKey) return;
    this.lastDisplayKey = key;

    const ctx = this.altCanvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#0d1520';
    ctx.fillRect(0, 0, this.altCanvas.width, this.altCanvas.height);
    ctx.strokeStyle = this.isMoving
      ? this.targetY > this.currentY
        ? '#22e89c'
        : '#ff9d2e'
      : '#38b6ff';
    ctx.lineWidth = 6;
    ctx.strokeRect(4, 4, this.altCanvas.width - 8, this.altCanvas.height - 8);

    ctx.fillStyle = '#e6f6ff';
    ctx.font = 'bold 42px ui-monospace, SFMono-Regular, Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const sign = this.currentY >= 0 ? '+' : '';
    ctx.fillText(`${arrow} ${sign}${this.currentY.toFixed(1)} m`, 256, 52);

    ctx.fillStyle = this.isMoving ? '#ffd28a' : '#8ae8ff';
    ctx.font = '600 26px system-ui, -apple-system, sans-serif';
    ctx.fillText(this.isMoving ? `${spd.toFixed(1)} m/s TRANSIT` : 'DOCKED · READY', 256, 102);
    this.altTex.needsUpdate = true;
  }

  private triggerPress(name: string): void {
    for (const p of this.pressables) {
      if (p.name === name) p.timer = 0.22;
    }
  }

  private updateButtonAnimations(dt: number): void {
    for (const p of this.pressables) {
      if (p.timer > 0) {
        p.timer = Math.max(0, p.timer - dt);
        const depth = Math.sin((p.timer / 0.22) * Math.PI) * 0.045;
        p.mesh.position.z = p.restZ + depth;
      }
    }
  }

  private makeButton(
    parent: THREE.Object3D,
    name: string,
    size: THREE.Vector3,
    pos: THREE.Vector3,
    mat: THREE.Material,
    rotX = 0,
  ): THREE.Mesh {
    const geom = new THREE.BoxGeometry(size.x, size.y, size.z);
    const mesh = new THREE.Mesh(geom, mat);
    mesh.name = name;
    mesh.position.copy(pos);
    mesh.rotation.x = rotX;
    parent.add(mesh);
    this.disposables.push(geom);
    this.pressables.push({ mesh, name, restZ: pos.z, timer: 0 });
    return mesh;
  }

  private makeLabel(
    parent: THREE.Object3D,
    lines: string[],
    pos: THREE.Vector3,
    rotY: number,
    widthM: number,
    heightM: number,
    colorHex: string,
  ): void {
    if (typeof document === 'undefined') return;
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = lines.length > 1 ? 160 : 100;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = 'rgba(10, 16, 26, 0.88)';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.strokeStyle = colorHex;
      ctx.lineWidth = 4;
      ctx.strokeRect(4, 4, canvas.width - 8, canvas.height - 8);
      ctx.fillStyle = colorHex;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 38px system-ui, -apple-system, sans-serif';
      if (lines.length > 1) {
        ctx.fillText(lines[0], 256, 56);
        ctx.font = '600 30px system-ui, -apple-system, sans-serif';
        ctx.fillText(lines[1], 256, 110);
      } else {
        ctx.fillText(lines[0], 256, 50);
      }
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide });
    const geom = new THREE.PlaneGeometry(widthM, heightM);
    const mesh = new THREE.Mesh(geom, mat);
    mesh.position.copy(pos);
    mesh.rotation.y = rotY;
    parent.add(mesh);
    this.disposables.push(tex, mat, geom);
  }

  private buildLiftTubes(materials: MaterialLibrary, physics: PhysicsWorld): void {
    const k = new MeshKit(physics);
    const glassMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#bfe8ff'),
      opacity: 0.22,
      transparent: true,
      roughness: 0.05,
      metalness: 0.3,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.disposables.push(glassMat);

    const top = OpenPlatformElevator.TOP_Y + 5.0;
    const h = top - OpenPlatformElevator.BOTTOM_Y;
    const r = OpenPlatformElevator.TUBE_R;

    for (const side of [-1, 1]) {
      const c = new THREE.Vector3(side * OpenPlatformElevator.TUBE_X, OpenPlatformElevator.BOTTOM_Y, 0);
      k.lathe(glassMat, c, [new THREE.Vector2(r, 0), new THREE.Vector2(r, h)], 24);

      let y = 0.9;
      let i = 0;
      while (y < h) {
        const heavy = i % 6 === 0;
        k.torus(
          heavy ? materials.domeSteel : materials.silverTrim,
          new THREE.Vector3(c.x, c.y + y, c.z),
          r + 0.02,
          heavy ? 0.11 : 0.04,
          24,
          heavy ? 6 : 4,
        );
        y += 0.85;
        i++;
      }

      for (const rz of [-0.45, 0.45]) {
        k.bar(
          materials.domeSteel,
          new THREE.Vector3(c.x, c.y, rz),
          new THREE.Vector3(c.x, c.y + h, rz),
          0.09,
          6,
        );
      }

      k.lathe(
        materials.domeSteel,
        c,
        [
          new THREE.Vector2(r + 0.3, 0),
          new THREE.Vector2(r + 0.3, 0.3),
          new THREE.Vector2(r + 0.08, 0.55),
        ],
        24,
      );
      k.ball(
        materials.exteriorWhite,
        new THREE.Vector3(c.x, c.y + h, c.z),
        new THREE.Vector3(r + 0.15, 0.7, r + 0.15),
        22,
        8,
      );
      k.torus(
        materials.accentCyan,
        new THREE.Vector3(c.x, c.y + h - 0.1, c.z),
        r + 0.17,
        0.05,
        24,
        4,
      );

      for (const rz of [-0.75, 0.75]) {
        const rx = side * (OpenPlatformElevator.PLATFORM_W * 0.5 + 0.22);
        k.bar(
          materials.silverTrim,
          new THREE.Vector3(rx, OpenPlatformElevator.BOTTOM_Y, rz),
          new THREE.Vector3(rx, OpenPlatformElevator.TOP_Y + 1.6, rz),
          0.09,
          8,
        );
      }
      k.collideCyl(new THREE.Vector3(c.x, c.y + h * 0.5, c.z), r + 0.1, h);
    }

    const meshes = k.commit(this.group, 'LiftTubes');
    for (const m of meshes) this.disposables.push(m.geometry);
  }

  private buildPlatform(
    materials: MaterialLibrary,
    buttonTargets: ButtonTarget[],
    physics: PhysicsWorld,
  ): void {
    const k = new MeshKit(null);
    const W = OpenPlatformElevator.PLATFORM_W;
    const D = OpenPlatformElevator.PLATFORM_D;
    const T = OpenPlatformElevator.PLATFORM_THICK;

    // Visual deck slab sits +0.04 m proud of landings to eliminate ground clipping / Z-fighting;
    // Rapier collider top stays flush at local y = 0.0 for seamless walk-on at both stops.
    k.box(materials.sinteredPlaza, new THREE.Vector3(0, -T * 0.5 + 0.04, 0), new THREE.Vector3(W, T, D), undefined, 0.05);
    physics.addBoxCollider(this.platformBody, new THREE.Vector3(W, T, D), new THREE.Vector3(0, -T * 0.5, 0));
    k.box(
      materials.domeSteel,
      new THREE.Vector3(0, -T - 0.04, 0),
      new THREE.Vector3(W + 0.24, 0.16, D + 0.24),
      undefined,
      0.06,
    );

    // Dynamic status LED perimeter strips (+0.046 m proud of visual deck top)
    k.box(this.statusStripMat, new THREE.Vector3(0, 0.046, -D * 0.5 + 0.14), new THREE.Vector3(W - 0.3, 0.006, 0.12));
    k.box(this.statusStripMat, new THREE.Vector3(0, 0.046, D * 0.5 - 0.2), new THREE.Vector3(W - 0.3, 0.006, 0.08));

    // Glass balustrades on West (-X), East (+X), and South (+Z)
    const railH = 1.12;
    const hw = W * 0.5 - 0.06;
    const hd = D * 0.5 - 0.06;
    const runs: [THREE.Vector3, THREE.Vector3][] = [
      [new THREE.Vector3(-hw, 0, -hd), new THREE.Vector3(-hw, 0, hd)],
      [new THREE.Vector3(-hw, 0, hd), new THREE.Vector3(hw, 0, hd)],
      [new THREE.Vector3(hw, 0, hd), new THREE.Vector3(hw, 0, -hd)],
    ];
    for (const [a, b] of runs) {
      const mid = a.clone().add(b).multiplyScalar(0.5);
      const along = b.clone().sub(a);
      const len = along.length();
      const quat = new THREE.Quaternion().setFromAxisAngle(
        new THREE.Vector3(0, 1, 0),
        Math.atan2(along.x, along.z),
      );
      k.box(materials.lunarDomeGlass, mid.clone().add(new THREE.Vector3(0, 0.6, 0)), new THREE.Vector3(0.04, 0.82, len - 0.2), quat);
      k.bar(materials.silverTrim, a.clone().add(new THREE.Vector3(0, railH, 0)), b.clone().add(new THREE.Vector3(0, railH, 0)), 0.055, 8);
      k.box(materials.darkCharcoal, mid.clone().add(new THREE.Vector3(0, 0.08, 0)), new THREE.Vector3(0.1, 0.16, len), quat, 0.03);
      for (let i = 0; i < 5; i++) {
        const p = a.clone().lerp(b, i / 4);
        k.cyl(materials.silverTrim, p.add(new THREE.Vector3(0, railH * 0.5, 0)), 0.05, 0.05, railH, 8);
      }
      // Solid rail collider on kinematic body
      const colDesc = new THREE.Vector3(0.14, railH, len);
      const rotatedSize =
        Math.abs(along.x) > Math.abs(along.z)
          ? new THREE.Vector3(len, railH, 0.14)
          : colDesc;
      physics.addBoxCollider(this.platformBody, rotatedSize, mid.clone().add(new THREE.Vector3(0, railH * 0.5, 0)));
    }

    // Bogie wheel clamps & under-deck truss
    const wheelQuat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI * 0.5);
    for (const side of [-1, 1]) {
      k.box(materials.domeSteel, new THREE.Vector3(side * 2.93, -0.3, 0), new THREE.Vector3(0.34, 0.6, 1.9), undefined, 0.1);
      for (const rz of [-0.75, 0.75]) {
        for (const y of [-0.55, -0.1]) {
          k.cyl(materials.darkCharcoal, new THREE.Vector3(side * 2.92, y, rz), 0.15, 0.15, 0.16, 10, wheelQuat);
        }
      }
    }
    for (const z of [-1.8, 1.8]) {
      k.truss(materials.domeSteel, new THREE.Vector3(-2.7, -0.75, z), new THREE.Vector3(2.7, -0.75, z), 0.4, 8, 0.04);
    }

    const meshes = k.commit(this.platformGroup, 'PlatformDetail');
    for (const m of meshes) this.disposables.push(m.geometry);

    // --- Control Pedestal with TWO physical buttons (▲ UP and ▼ DOWN) ---
    const ped = new THREE.Group();
    ped.name = 'PlatformControlPedestal';
    ped.position.set(-1.45, 0, 1.92);
    this.platformGroup.add(ped);

    const pk = new MeshKit(null);
    const tiltQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.32);
    pk.box(materials.domeSteelLight, new THREE.Vector3(0, 0.52, 0.02), new THREE.Vector3(0.42, 1.04, 0.22), undefined, 0.07);
    pk.box(materials.silverTrim, new THREE.Vector3(0, 1.18, -0.08), new THREE.Vector3(1.22, 0.46, 0.14), tiltQ, 0.05);
    pk.box(materials.darkCharcoal, new THREE.Vector3(0, 1.82, -0.09), new THREE.Vector3(0.76, 0.24, 0.05), undefined, 0.02);
    pk.bar(materials.silverTrim, new THREE.Vector3(0, 1.3, 0.02), new THREE.Vector3(0, 1.82, -0.06), 0.025);
    const pMeshes = pk.commit(ped, 'Pedestal');
    for (const m of pMeshes) this.disposables.push(m.geometry);

    // Digital elevation & transit speed readout
    if (typeof document !== 'undefined') {
      this.altCanvas = document.createElement('canvas');
      this.altCanvas.width = 512;
      this.altCanvas.height = 128;
      this.altTex = new THREE.CanvasTexture(this.altCanvas);
      this.altTex.colorSpace = THREE.SRGBColorSpace;
      const altMat = new THREE.MeshBasicMaterial({ map: this.altTex, side: THREE.DoubleSide });
      const altGeom = new THREE.PlaneGeometry(0.70, 0.18);
      const altMesh = new THREE.Mesh(altGeom, altMat);
      altMesh.position.set(0, 1.82, -0.125);
      altMesh.rotation.y = Math.PI;
      ped.add(altMesh);
      this.disposables.push(this.altTex, altMat, altGeom);
    }

    const upBtn = this.makeButton(
      ped,
      'Button_UP',
      new THREE.Vector3(0.32, 0.2, 0.11),
      new THREE.Vector3(-0.3, 1.18, -0.19),
      materials.btnUpGlow,
      -0.32,
    );
    this.makeLabel(ped, ['▲ UP', 'SURFACE DOME'], new THREE.Vector3(-0.3, 1.52, -0.14), Math.PI, 0.56, 0.18, '#48ffbe');
    buttonTargets.push({
      node: upBtn,
      label: '[E] Press ▲ UP — Ascend to Surface Glass Dome (0 m)',
      callback: () => this.goUp(),
      toast: 'Elevator ascending to Surface Glass Dome (0 m)',
      maxDist: 4.4,
    });

    const dnBtn = this.makeButton(
      ped,
      'Button_DOWN',
      new THREE.Vector3(0.32, 0.2, 0.11),
      new THREE.Vector3(0.3, 1.18, -0.19),
      materials.btnDownGlow,
      -0.32,
    );
    this.makeLabel(ped, ['▼ DOWN', 'LAVA TUBE'], new THREE.Vector3(0.3, 1.52, -0.14), Math.PI, 0.56, 0.18, '#ffbe68');
    buttonTargets.push({
      node: dnBtn,
      label: '[E] Press ▼ DOWN — Descend to Lava Tube Plaza (-40 m)',
      callback: () => this.goDown(),
      toast: 'Elevator descending to Lava Tube Plaza (-40 m)',
      maxDist: 4.4,
    });
  }

  private buildLandingCallPedestal(
    floorY: number,
    floorName: string,
    materials: MaterialLibrary,
    buttonTargets: ButtonTarget[],
  ): void {
    const isBottom = floorY < -20;
    const ped = new THREE.Group();
    ped.name = `CallPedestal_${floorName.replace(/\s+/g, '')}`;
    ped.position.set(2.45, floorY, -3.8);
    this.group.add(ped);

    const k = new MeshKit(null);
    k.cyl(materials.domeSteel, new THREE.Vector3(0, 0.04, 0), 0.36, 0.32, 0.08, 16);
    k.box(materials.silverTrim, new THREE.Vector3(0, 0.64, 0), new THREE.Vector3(0.64, 1.24, 0.2), undefined, 0.08);
    k.box(materials.darkCharcoal, new THREE.Vector3(0, 1.12, -0.09), new THREE.Vector3(0.56, 0.34, 0.05), undefined, 0.02);
    const meshes = k.commit(ped, 'Kiosk');
    for (const m of meshes) this.disposables.push(m.geometry);

    const btn = this.makeButton(
      ped,
      isBottom ? 'CallButton_DOWN' : 'CallButton_UP',
      new THREE.Vector3(0.46, 0.24, 0.12),
      new THREE.Vector3(0, 1.12, -0.15),
      isBottom ? materials.btnDownGlow : materials.btnUpGlow,
    );
    this.makeLabel(
      ped,
      isBottom ? ['▼ CALL ELEVATOR', 'TO PLAZA (-40 m)'] : ['▲ CALL ELEVATOR', 'TO DOME (0 m)'],
      new THREE.Vector3(0, 1.54, -0.14),
      Math.PI,
      0.86,
      0.27,
      isBottom ? '#ffbe68' : '#48ffbe',
    );

    buttonTargets.push({
      node: btn,
      label: isBottom
        ? '[E] ▼ CALL ELEVATOR TO PLAZA (-40 m)'
        : '[E] ▲ CALL ELEVATOR TO DOME (0 m)',
      callback: () => (isBottom ? this.goDown() : this.goUp()),
      toast: isBottom
        ? 'Calling Elevator DOWN to Lava Tube Plaza (-40 m)'
        : 'Calling Elevator UP to Surface Glass Dome (0 m)',
      maxDist: 5.8,
      minAlign: 0.15,
    });
  }

  public dispose(): void {
    this.physics.removeBody(this.platformBody);
    for (const d of this.disposables) d.dispose();
  }
}
