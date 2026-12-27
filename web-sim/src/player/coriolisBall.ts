import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { PhysicsWorld } from '../core/physics';
import type { Habitat } from '../core/types';

export interface BallImpactCallback {
  (modeLabel: string, driftCm: number, flightTime: number, dropH: number): void;
}

/**
 * Physics sphere moving under exact centrifugal + Coriolis acceleration in the
 * rotating station frame, leaving a glowing 3D trajectory ribbon behind it.
 */
export class CoriolisBall {
  public static readonly RADIUS = 0.14;
  public static readonly RESTITUTION = 0.55;
  public static readonly MAX_TRAIL_POINTS = 220;

  public readonly mesh: THREE.Mesh;
  public readonly trailLine: THREE.Line;
  public position = new THREE.Vector3();
  public velocity = new THREE.Vector3();
  public expired = false;

  private readonly habitat: Habitat;
  private readonly physics: PhysicsWorld;
  private readonly excludeCollider?: RAPIER.Collider;
  private readonly modeLabel: string;
  private readonly launchPos: THREE.Vector3;
  private readonly launchUp: THREE.Vector3;
  private readonly launchSpinward: THREE.Vector3;
  private readonly onImpact: BallImpactCallback;
  private readonly onBounce?: (speed: number) => void;

  private flightTime = 0;
  private impactRecorded = false;
  private age = 0;
  private trailAccum = 0;
  private readonly trailPoints: THREE.Vector3[] = [];
  private readonly trailGeom: THREE.BufferGeometry;
  private readonly trailPositions: Float32Array;
  private readonly sphereGeom: THREE.SphereGeometry;
  private readonly sphereMat: THREE.MeshStandardMaterial;
  private readonly trailMat: THREE.LineBasicMaterial;

  constructor(
    container: THREE.Object3D,
    habitat: Habitat,
    physics: PhysicsWorld,
    startPos: THREE.Vector3,
    initialVel: THREE.Vector3,
    modeLabel: string,
    colorHex: string,
    onImpact: BallImpactCallback,
    onBounce?: (speed: number) => void,
    excludeCollider?: RAPIER.Collider,
  ) {
    this.habitat = habitat;
    this.physics = physics;
    this.excludeCollider = excludeCollider;
    this.modeLabel = modeLabel;
    this.onImpact = onImpact;
    this.onBounce = onBounce;

    this.position.copy(startPos);
    this.velocity.copy(initialVel);
    this.launchPos = startPos.clone();
    this.launchUp = habitat.getLocalUp(startPos);
    this.launchSpinward = habitat.getSpinwardDir(startPos);

    const col = new THREE.Color(colorHex);
    this.sphereGeom = new THREE.SphereGeometry(CoriolisBall.RADIUS, 16, 12);
    this.sphereMat = new THREE.MeshStandardMaterial({
      color: col,
      emissive: col,
      emissiveIntensity: 1.5,
      roughness: 0.25,
    });
    this.mesh = new THREE.Mesh(this.sphereGeom, this.sphereMat);
    this.mesh.position.copy(startPos);
    container.add(this.mesh);

    this.trailPositions = new Float32Array(CoriolisBall.MAX_TRAIL_POINTS * 3);
    this.trailGeom = new THREE.BufferGeometry();
    this.trailGeom.setAttribute('position', new THREE.BufferAttribute(this.trailPositions, 3));
    this.trailGeom.setDrawRange(0, 0);
    this.trailMat = new THREE.LineBasicMaterial({ color: col });
    this.trailLine = new THREE.Line(this.trailGeom, this.trailMat);
    this.trailLine.frustumCulled = false;
    container.add(this.trailLine);

    this.pushTrailPoint(startPos);
  }

  public update(dt: number): void {
    if (this.expired) return;
    this.age += dt;
    if (!this.impactRecorded) {
      this.flightTime += dt;
    }

    const accel = this.habitat.getApparentAccel(this.position, this.velocity);
    this.velocity.addScaledVector(accel, dt);

    const stepVec = this.velocity.clone().multiplyScalar(dt);
    const hit = this.physics.castSphere(
      this.position,
      CoriolisBall.RADIUS,
      stepVec,
      this.excludeCollider,
    );

    if (hit) {
      this.position.copy(hit.point).addScaledVector(hit.normal, 0.004);
      const vn = this.velocity.dot(hit.normal);
      if (Math.abs(vn) > 0.6) {
        this.onBounce?.(Math.abs(vn));
      }
      if (!this.impactRecorded) {
        this.impactRecorded = true;
        const disp = new THREE.Vector3().subVectors(this.position, this.launchPos);
        const driftM = disp.dot(this.launchSpinward);
        const dropH = -disp.dot(this.launchUp);
        this.onImpact(this.modeLabel, driftM * 100, this.flightTime, dropH);
      }
      if (vn < 0) {
        this.velocity.addScaledVector(hit.normal, -(1 + CoriolisBall.RESTITUTION) * vn);
        this.velocity.multiplyScalar(0.9);
      }
      if (
        this.velocity.length() < 0.15 &&
        this.habitat.getApparentAccel(this.position, new THREE.Vector3()).length() > 0.1
      ) {
        this.velocity.set(0, 0, 0);
      }
    } else {
      this.position.add(stepVec);
    }

    this.mesh.position.copy(this.position);

    this.trailAccum += dt;
    if (this.trailAccum >= 0.025 && this.trailPoints.length < CoriolisBall.MAX_TRAIL_POINTS) {
      this.trailAccum = 0;
      const last = this.trailPoints[this.trailPoints.length - 1];
      if (last.distanceTo(this.position) > 0.04) {
        this.pushTrailPoint(this.position);
      }
    }

    if (this.age > 45) {
      this.expired = true;
    }
  }

  private pushTrailPoint(p: THREE.Vector3): void {
    const idx = this.trailPoints.length;
    if (idx >= CoriolisBall.MAX_TRAIL_POINTS) return;
    this.trailPoints.push(p.clone());
    this.trailPositions[idx * 3] = p.x;
    this.trailPositions[idx * 3 + 1] = p.y;
    this.trailPositions[idx * 3 + 2] = p.z;
    const attr = this.trailGeom.getAttribute('position') as THREE.BufferAttribute;
    attr.needsUpdate = true;
    this.trailGeom.setDrawRange(0, this.trailPoints.length);
  }

  public dispose(): void {
    this.mesh.parent?.remove(this.mesh);
    this.trailLine.parent?.remove(this.trailLine);
    this.sphereGeom.dispose();
    this.sphereMat.dispose();
    this.trailGeom.dispose();
    this.trailMat.dispose();
  }
}
