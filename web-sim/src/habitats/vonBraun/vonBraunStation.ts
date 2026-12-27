import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { PhysicsWorld } from '../../core/physics';
import type { BenchSpot, SpawnTransform } from '../../core/types';
import type { MaterialLibrary } from '../../world/materials';
import { BaseHabitat } from '../baseHabitat';
import { LandingCallPanel } from './elevatorCallPanel';
import { SpokeElevator } from './spokeElevator';
import {
  buildVonBraunDecor,
  type VonBraunDecorRig,
  type VonBraunLightMode,
} from './vonBraunDecorBuilder';

interface SectorDef {
  num: number;
  deg: number;
  name: string;
}

const SECTOR_DATA: SectorDef[] = [
  { num: 1, deg: 0, name: 'SPOKE EAST LOBBY' },
  { num: 2, deg: 30, name: 'ALGAE LIFE-SUPPORT' },
  { num: 3, deg: 60, name: 'EARTH OBS · RAMP EAST' },
  { num: 4, deg: 90, name: 'COMMAND BRIDGE' },
  { num: 5, deg: 120, name: 'OPTICAL OBSERVATORY' },
  { num: 6, deg: 150, name: 'CREW LOUNGE WEST' },
  { num: 7, deg: 180, name: 'SPOKE WEST LOBBY' },
  { num: 8, deg: 210, name: 'EVA & LOGISTICS' },
  { num: 9, deg: 240, name: 'RAMP WEST ACCESS' },
  { num: 10, deg: 270, name: 'CORIOLIS PHYSICS LAB' },
  { num: 11, deg: 300, name: 'COMMS & MAINFRAMES' },
  { num: 12, deg: 330, name: 'CREW LOUNGE EAST' },
];

const SPOKE_DEFS = [
  { name: 'Spoke East', deg: 0 },
  { name: 'Spoke West', deg: 180 },
];

const LIGHT_PROFILES: Record<VonBraunLightMode, { hemiTop: string; hemiIntensity: number; ringColor: string; ringIntensity: number }> = {
  0: { hemiTop: '#f0f6ff', hemiIntensity: 1.35, ringColor: '#fafcff', ringIntensity: 28 },
  1: { hemiTop: '#ffdec0', hemiIntensity: 1.05, ringColor: '#ffe0b8', ringIntensity: 24 },
  2: { hemiTop: '#5678a8', hemiIntensity: 0.45, ringColor: '#7eb4ff', ringIntensity: 14 },
};

/**
 * Finished Blender-modeled 1952 Wernher von Braun Space Station
 * (76.2 m outer diameter, 18.0 m wide white-space hull with rich 12-sector
 * decorations, live telemetry displays, animated algae photobioreactors,
 * spinning bridge holo-ring, Picturephone kiosks, flush glass spoke elevators,
 * unobstructed Deck B skybridges, and Zero-G Hub grab-rings).
 */
export class VonBraunStation extends BaseHabitat {
  private readonly signDisposables: Array<{ dispose(): void }> = [];
  private readonly ringLights: THREE.PointLight[] = [];
  private hemiLight: THREE.HemisphereLight | null = null;
  private decorRig: VonBraunDecorRig | null = null;
  private readonly landingPanels: LandingCallPanel[] = [];
  private targetLightMode: VonBraunLightMode = 0;
  private presetIdx = 0;
  private animTime = 0;

  constructor() {
    super();
    this.root.name = 'VonBraunStation';
  }

  public async build(materials: MaterialLibrary, physics: PhysicsWorld): Promise<void> {
    const loader = new GLTFLoader();
    const gltf = await loader.loadAsync('./assets/models/von_braun_station.glb');
    const model = gltf.scene;
    model.name = 'StationModel';
    // Exact 1:1 mapping from Blender Z-up wheel (XY plane) to Y-up / +Z-spin frame
    model.rotation.x = Math.PI * 0.5;
    this.root.add(model);

    materials.applyToMeshTree(model);
    this.hideSuperseded(model);
    this.openDeckBJunctions(model);
    physics.addStaticTrimeshFromObject(model);

    this.registerInteractablesAndSignage();
    this.decorRig = buildVonBraunDecor(
      this.root,
      materials,
      this.buttonTargets,
      () => {
        const presets = this.getRpmPresets();
        this.presetIdx = (this.presetIdx + 1) % presets.length;
        this.applyPreset(this.presetIdx);
        return this.presetLabel;
      },
      (mode) => {
        this.targetLightMode = mode;
      },
    );
    this.buildLighting();
    this.buildElevators(materials, physics);
  }

  /** Hides baked guide rails that the tube cabs replace; they cut through the spoke view. */
  private hideSuperseded(model: THREE.Object3D): void {
    model.traverse((obj) => {
      if (/^SpokeGuide_/.test(obj.name)) obj.visible = false;
    });
  }

  /**
   * Opens walkable doorways in Deck B glass balustrades & handrails where
   * Sector 04 (90°), Sector 10 (270°) skybridges and Spoke East (0°) / West (180°)
   * landings meet the mezzanine edge, keeping all other railings & outer windows solid.
   */
  private openDeckBJunctions(model: THREE.Object3D): void {
    model.updateWorldMatrix(true, true);
    const vA = new THREE.Vector3();
    const vB = new THREE.Vector3();
    const vC = new THREE.Vector3();
    const angDiff = (deg: number, target: number) =>
      Math.abs(((((deg - target + 180) % 360) + 360) % 360) - 180);

    const isInOpening = (p: THREE.Vector3): boolean => {
      const r = Math.hypot(p.x, p.y);
      if (r < 30.8 || r > 32.4) return false;
      if (Math.abs(p.z) < 2.8 || Math.abs(p.z) > 4.2) return false;
      const deg = ((THREE.MathUtils.radToDeg(Math.atan2(p.y, p.x)) % 360) + 360) % 360;
      return (
        angDiff(deg, 270) < 8.5 ||
        angDiff(deg, 90) < 8.5 ||
        angDiff(deg, 0) < 5.0 ||
        angDiff(deg, 180) < 5.0
      );
    };

    model.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      if (obj.name !== 'Station_WindowGlass' && obj.name !== 'Station_SilverTrim') return;
      const srcGeom = obj.geometry as THREE.BufferGeometry;
      const posAttr = srcGeom.getAttribute('position') as THREE.BufferAttribute | undefined;
      if (!posAttr) return;

      const idxAttr = srcGeom.getIndex();
      const triCount = idxAttr ? Math.floor(idxAttr.count / 3) : Math.floor(posAttr.count / 3);
      const keepIndices: number[] = [];
      let removed = 0;

      for (let t = 0; t < triCount; t++) {
        const i0 = idxAttr ? idxAttr.getX(t * 3) : t * 3;
        const i1 = idxAttr ? idxAttr.getX(t * 3 + 1) : t * 3 + 1;
        const i2 = idxAttr ? idxAttr.getX(t * 3 + 2) : t * 3 + 2;
        vA.fromBufferAttribute(posAttr, i0).applyMatrix4(obj.matrixWorld);
        vB.fromBufferAttribute(posAttr, i1).applyMatrix4(obj.matrixWorld);
        vC.fromBufferAttribute(posAttr, i2).applyMatrix4(obj.matrixWorld);

        const c = vA.clone().add(vB).add(vC).multiplyScalar(1 / 3);
        if (isInOpening(c) && (isInOpening(vA) || isInOpening(vB) || isInOpening(vC))) {
          removed++;
          continue;
        }
        keepIndices.push(i0, i1, i2);
      }

      if (removed > 0) {
        const cloned = srcGeom.clone();
        cloned.setIndex(keepIndices);
        obj.geometry = cloned;
        this.signDisposables.push(cloned);
      }
    });
  }

  private cylPt(r: number, theta: number, z: number): THREE.Vector3 {
    return new THREE.Vector3(Math.cos(theta) * r, Math.sin(theta) * r, z);
  }

  private sectorAtAngleDeg(deg: number): SectorDef {
    const d = ((deg % 360) + 360) % 360;
    for (const s of SECTOR_DATA) {
      const diff = ((((d - s.deg + 180) % 360) + 360) % 360) - 180;
      if (Math.abs(diff) <= 15) return s;
    }
    return SECTOR_DATA[0];
  }

  public override getSectorInfo(pos: THREE.Vector3): string {
    const r = this.getRadius(pos);
    if (r < BaseHabitat.ZERO_G_THRESHOLD_R) {
      return 'CENTRAL HUB · ZERO-G ATRIUM';
    }
    const twoPi = Math.PI * 2;
    const deg = THREE.MathUtils.radToDeg(((Math.atan2(pos.y, pos.x) % twoPi) + twoPi) % twoPi);
    if (r < BaseHabitat.INNER_CEILING_R) {
      for (const sp of SPOKE_DEFS) {
        const diff = ((((deg - sp.deg + 180) % 360) + 360) % 360) - 180;
        if (Math.abs(diff) < 12) {
          return `${sp.name.toUpperCase()} · RADIAL SHAFT`;
        }
      }
      return 'INNER VOID · LOW-G SPACE';
    }
    const s = this.sectorAtAngleDeg(deg);
    return `SECTOR ${String(s.num).padStart(2, '0')} · ${s.name}`;
  }

  public override getSpawnTransform(): SpawnTransform {
    // Spawn inside Coriolis Lab (257°), facing spinward (+theta) toward the 270° Drop Target!
    const theta = THREE.MathUtils.degToRad(257);
    const pos = this.cylPt(BaseHabitat.DECK_A_FLOOR_R - 1.15, theta, 0);
    const up = this.getLocalUp(pos);
    const spinward = this.getSpinwardDir(pos);
    const right = new THREE.Vector3().crossVectors(spinward, up).normalize();
    const back = spinward.clone().negate();
    const basis = new THREE.Matrix4().makeBasis(right, up, back);
    return {
      position: pos,
      quaternion: new THREE.Quaternion().setFromRotationMatrix(basis),
    };
  }

  private registerInteractablesAndSignage(): void {
    const benchSpecs = [
      { deg: 261.9, z: -4.4, name: 'Hilton Lounge Chair' },
      { deg: 278.1, z: 4.4, name: 'Coriolis Lounge Chair' },
      { deg: 328.1, z: -4.2, name: 'East Lounge Chair' },
      { deg: 148.1, z: -4.2, name: 'West Lounge Chair' },
    ];

    for (const b of benchSpecs) {
      const a = THREE.MathUtils.degToRad(b.deg);
      const position = this.cylPt(BaseHabitat.DECK_A_FLOOR_R, a, b.z);
      const up = new THREE.Vector3(-Math.cos(a), -Math.sin(a), 0);
      const spin = this.getSpinwardDir(position);
      const right = new THREE.Vector3().crossVectors(spin, up).normalize();
      const quaternion = new THREE.Quaternion().setFromRotationMatrix(
        new THREE.Matrix4().makeBasis(right, up, spin),
      );
      const sitOffset = new THREE.Vector3(0, 0.52, 0);
      const spot: BenchSpot = {
        seatLabel: b.name,
        position,
        quaternion,
        sitOffset,
        getSeatGlobalPos: () => sitOffset.clone().applyQuaternion(quaternion).add(position),
        getInteractionPrompt: () => `[E] Sit on ${b.name}`,
      };
      this.benches.push(spot);
    }

    SPOKE_DEFS.forEach((sp, idx) => {
      const a = THREE.MathUtils.degToRad(sp.deg + 4.8);
      this.callPanels.push({
        pos: this.cylPt(BaseHabitat.DECK_A_FLOOR_R - 0.6, a, -3.2),
        elevIdx: idx,
        stopIdx: 0,
        label: `[E] Call ${sp.name} cab to Deck A`,
      });
      this.callPanels.push({
        pos: this.cylPt(BaseHabitat.DECK_B_FLOOR_R - 0.6, a, -4.6),
        elevIdx: idx,
        stopIdx: 1,
        label: `[E] Call ${sp.name} cab to Deck B`,
      });
    });

    // Coriolis drop target sign at 270°
    const thLab = THREE.MathUtils.degToRad(270);
    const lp = this.cylPt(BaseHabitat.DECK_A_FLOOR_R - 0.14, thLab, 0);
    const lu = new THREE.Vector3(-Math.cos(thLab), -Math.sin(thLab), 0);
    const ls = this.getSpinwardDir(lp);
    const lr = new THREE.Vector3().crossVectors(ls, lu).normalize();
    const lMat = new THREE.Matrix4().makeBasis(lr, lu, ls.clone().negate());
    const labSign = this.makeSign(
      'CORIOLIS DROP TARGET',
      'PRESS [G] FROM SKYBRIDGE · MEASURE DRIFT',
      4.4,
      1.15,
      '#1a4a72',
    );
    if (labSign) {
      labSign.position.copy(lp).addScaledVector(lu, 0.36).addScaledVector(ls, -2.2);
      labSign.quaternion.setFromRotationMatrix(lMat);
      this.root.add(labSign);
    }

    // Overhead sector placards
    for (const s of SECTOR_DATA) {
      const a = THREE.MathUtils.degToRad(s.deg);
      const spP = this.cylPt(BaseHabitat.DECK_A_FLOOR_R - 5.4, a, 0);
      const su = new THREE.Vector3(-Math.cos(a), -Math.sin(a), 0);
      const ss = this.getSpinwardDir(spP);
      const sr = new THREE.Vector3().crossVectors(ss, su).normalize();
      const sMat = new THREE.Matrix4().makeBasis(sr, su, ss.clone().negate());
      const sign = this.makeSign(
        `SECTOR ${String(s.num).padStart(2, '0')} · ${s.name}`,
        '',
        4.6,
        0.72,
        '#20507a',
      );
      if (sign) {
        sign.position.copy(spP);
        sign.quaternion.setFromRotationMatrix(sMat);
        this.root.add(sign);
      }
    }
  }

  private makeSign(
    line1: string,
    line2: string,
    widthM: number,
    heightM: number,
    colorHex: string,
  ): THREE.Mesh | null {
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = 768;
    canvas.height = line2 ? 192 : 128;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
      ctx.fillRect(4, 4, canvas.width - 8, canvas.height - 8);
      ctx.strokeStyle = colorHex;
      ctx.lineWidth = 5;
      ctx.strokeRect(6, 6, canvas.width - 12, canvas.height - 12);

      ctx.fillStyle = colorHex;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (line2) {
        ctx.font = 'bold 40px system-ui, -apple-system, sans-serif';
        ctx.fillText(line1, canvas.width / 2, 68);
        ctx.font = '600 28px system-ui, -apple-system, sans-serif';
        ctx.fillText(line2, canvas.width / 2, 132);
      } else {
        ctx.font = 'bold 34px system-ui, -apple-system, sans-serif';
        ctx.fillText(line1, canvas.width / 2, canvas.height / 2);
      }
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const geom = new THREE.PlaneGeometry(widthM, heightM);
    this.signDisposables.push(tex, mat, geom);
    const mesh = new THREE.Mesh(geom, mat);
    mesh.name = 'StationSign_NoCol';
    return mesh;
  }

  private buildLighting(): void {
    this.hemiLight = new THREE.HemisphereLight('#f0f6ff', '#d6e0ec', 1.35);
    this.root.add(this.hemiLight);

    for (let i = 0; i < 8; i++) {
      const a = THREE.MathUtils.degToRad(i * 45 + 22.5);
      const l = new THREE.PointLight('#fafcff', 28, 42, 1.0);
      l.position.copy(this.cylPt(33.5, a, 0));
      l.castShadow = false;
      this.root.add(l);
      this.ringLights.push(l);
    }

    for (const sp of SPOKE_DEFS) {
      const a = THREE.MathUtils.degToRad(sp.deg);
      const sl = new THREE.PointLight('#f2f8ff', 22, 30, 1.0);
      sl.position.set(Math.cos(a) * 20, Math.sin(a) * 20, 0);
      sl.castShadow = false;
      this.root.add(sl);
    }

    const hl = new THREE.PointLight('#ffffff', 26, 24, 1.0);
    hl.position.set(0, 0, 0);
    hl.castShadow = false;
    this.root.add(hl);
  }

  private buildElevators(materials: MaterialLibrary, physics: PhysicsWorld): void {
    for (const sp of SPOKE_DEFS) {
      const elev = new SpokeElevator(
        this.root,
        sp.name,
        THREE.MathUtils.degToRad(sp.deg),
        materials,
        physics,
        this.buttonTargets,
      );
      this.elevators.push(elev);
    }

    for (const cp of this.callPanels) {
      this.landingPanels.push(
        new LandingCallPanel({
          parent: this.root,
          elevator: this.elevators[cp.elevIdx],
          stopIdx: cp.stopIdx,
          center: cp.pos,
          quaternion: this.landingBasis(cp.pos),
          physics,
          buttonTargets: this.buttonTargets,
          disposables: this.signDisposables,
        }),
      );
    }
  }

  private landingBasis(pos: THREE.Vector3): THREE.Quaternion {
    const up = this.getLocalUp(pos);
    const spin = this.getSpinwardDir(pos);
    const right = new THREE.Vector3().crossVectors(spin, up).normalize();
    return new THREE.Quaternion().setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(right, up, spin.clone().negate()),
    );
  }

  public override update(dt: number): void {
    this.animTime += dt;
    super.update(dt);

    const deckAG = this.getStaticGravityG(BaseHabitat.DECK_A_FLOOR_R);
    const deckBG = this.getStaticGravityG(BaseHabitat.DECK_B_FLOOR_R);
    this.decorRig?.update(this.animTime, dt, this.rpm, this.omega, deckAG, deckBG);
    for (const p of this.landingPanels) p.update();

    // Smooth mood lighting transition
    const prof = LIGHT_PROFILES[this.targetLightMode];
    const k = Math.min(1, dt * 2.5);
    if (this.hemiLight) {
      this.hemiLight.color.lerp(new THREE.Color(prof.hemiTop), k);
      this.hemiLight.intensity += (prof.hemiIntensity - this.hemiLight.intensity) * k;
    }
    const rCol = new THREE.Color(prof.ringColor);
    for (const rl of this.ringLights) {
      rl.color.lerp(rCol, k);
      rl.intensity += (prof.ringIntensity - rl.intensity) * k;
    }
  }

  public override dispose(): void {
    this.decorRig?.dispose();
    super.dispose();
    for (const d of this.signDisposables) d.dispose();
  }
}
