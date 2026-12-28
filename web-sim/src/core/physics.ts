import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';

let rapierInitPromise: Promise<void> | null = null;

export async function ensureRapierInit(): Promise<void> {
  if (!rapierInitPromise) {
    rapierInitPromise = RAPIER.init();
  }
  await rapierInitPromise;
}

export interface RayHit {
  distance: number;
  point: THREE.Vector3;
  normal: THREE.Vector3;
}

export interface SphereCastHit {
  toi: number;
  point: THREE.Vector3;
  normal: THREE.Vector3;
}

export interface PlayerPhysicsHandle {
  body: RAPIER.RigidBody;
  collider: RAPIER.Collider;
  controller: RAPIER.KinematicCharacterController;
  radius: number;
  halfHeight: number;
}

/**
 * Watertight Rapier3D physics wrapper.
 * Global gravity is intentionally (0, 0, 0) because every Habitat computes exact
 * centrifugal + Coriolis + planetary acceleration in its own reference frame.
 */
export class PhysicsWorld {
  public readonly world: RAPIER.World;
  public readonly staticBody: RAPIER.RigidBody;
  private readonly sphereShapeCache = new Map<number, RAPIER.Ball>();
  private disposed = false;

  private constructor() {
    this.world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    const staticDesc = RAPIER.RigidBodyDesc.fixed();
    this.staticBody = this.world.createRigidBody(staticDesc);
  }

  public static async create(): Promise<PhysicsWorld> {
    await ensureRapierInit();
    return new PhysicsWorld();
  }

  /**
   * Builds double-sided trimesh colliders for every mesh under `root`,
   * providing watertight double-sided collision. Meshes (or parents)
   * whose name ends with `_NoCol` are skipped.
   */
  public addStaticTrimeshFromObject(root: THREE.Object3D): number {
    root.updateWorldMatrix(true, true);
    let addedCount = 0;
    const tempVec = new THREE.Vector3();

    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      if (obj.name.endsWith('_NoCol') || obj.parent?.name.endsWith('_NoCol')) {
        return;
      }
      const geom = obj.geometry as THREE.BufferGeometry | undefined;
      if (!geom) return;
      const posAttr = geom.getAttribute('position');
      if (!posAttr || posAttr.count < 3) return;

      const worldMat = obj.matrixWorld;
      const vertCount = posAttr.count;
      const vertices = new Float32Array(vertCount * 3);
      for (let i = 0; i < vertCount; i++) {
        tempVec.fromBufferAttribute(posAttr, i).applyMatrix4(worldMat);
        vertices[i * 3] = tempVec.x;
        vertices[i * 3 + 1] = tempVec.y;
        vertices[i * 3 + 2] = tempVec.z;
      }

      const indexAttr = geom.getIndex();
      const triCount = indexAttr
        ? Math.floor(indexAttr.count / 3)
        : Math.floor(vertCount / 3);
      if (triCount <= 0) return;

      // Double-sided indices so faces block from both sides (watertight hull).
      const indices = new Uint32Array(triCount * 6);
      for (let t = 0; t < triCount; t++) {
        const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
        const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
        const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;
        const o = t * 6;
        indices[o] = i0;
        indices[o + 1] = i1;
        indices[o + 2] = i2;
        indices[o + 3] = i0;
        indices[o + 4] = i2;
        indices[o + 5] = i1;
      }

      const desc = RAPIER.ColliderDesc.trimesh(vertices, indices);
      desc.setFriction(0.6);
      desc.setRestitution(0.0);
      this.world.createCollider(desc, this.staticBody);
      addedCount++;
    });

    this.world.step();
    return addedCount;
  }

  public addStaticBox(
    center: THREE.Vector3,
    size: THREE.Vector3,
    quaternion?: THREE.Quaternion,
  ): RAPIER.Collider {
    const desc = RAPIER.ColliderDesc.cuboid(size.x * 0.5, size.y * 0.5, size.z * 0.5);
    desc.setTranslation(center.x, center.y, center.z);
    if (quaternion) {
      desc.setRotation({
        x: quaternion.x,
        y: quaternion.y,
        z: quaternion.z,
        w: quaternion.w,
      });
    }
    desc.setFriction(0.6);
    return this.world.createCollider(desc, this.staticBody);
  }

  public addStaticCylinder(
    center: THREE.Vector3,
    radius: number,
    height: number,
    quaternion?: THREE.Quaternion,
  ): RAPIER.Collider {
    const desc = RAPIER.ColliderDesc.cylinder(height * 0.5, radius);
    desc.setTranslation(center.x, center.y, center.z);
    if (quaternion) {
      desc.setRotation({
        x: quaternion.x,
        y: quaternion.y,
        z: quaternion.z,
        w: quaternion.w,
      });
    }
    desc.setFriction(0.6);
    return this.world.createCollider(desc, this.staticBody);
  }

  public createKinematicBody(
    position: THREE.Vector3,
    quaternion: THREE.Quaternion,
  ): RAPIER.RigidBody {
    const desc = RAPIER.RigidBodyDesc.kinematicPositionBased()
      .setTranslation(position.x, position.y, position.z)
      .setRotation({
        x: quaternion.x,
        y: quaternion.y,
        z: quaternion.z,
        w: quaternion.w,
      });
    return this.world.createRigidBody(desc);
  }

  public createFixedBody(
    position: THREE.Vector3,
    quaternion: THREE.Quaternion,
  ): RAPIER.RigidBody {
    const desc = RAPIER.RigidBodyDesc.fixed()
      .setTranslation(position.x, position.y, position.z)
      .setRotation({
        x: quaternion.x,
        y: quaternion.y,
        z: quaternion.z,
        w: quaternion.w,
      });
    return this.world.createRigidBody(desc);
  }

  public addBoxCollider(
    body: RAPIER.RigidBody,
    size: THREE.Vector3,
    localOffset: THREE.Vector3,
    localRotation?: THREE.Quaternion,
  ): RAPIER.Collider {
    const desc = RAPIER.ColliderDesc.cuboid(size.x * 0.5, size.y * 0.5, size.z * 0.5)
      .setTranslation(localOffset.x, localOffset.y, localOffset.z)
      .setFriction(0.6);
    if (localRotation) {
      desc.setRotation({ x: localRotation.x, y: localRotation.y, z: localRotation.z, w: localRotation.w });
    }
    return this.world.createCollider(desc, body);
  }

  public createPlayerBody(
    position: THREE.Vector3,
    quaternion: THREE.Quaternion,
    radius = 0.34,
    halfHeight = 0.49,
  ): PlayerPhysicsHandle {
    const bodyDesc = RAPIER.RigidBodyDesc.kinematicPositionBased()
      .setTranslation(position.x, position.y, position.z)
      .setRotation({
        x: quaternion.x,
        y: quaternion.y,
        z: quaternion.z,
        w: quaternion.w,
      });
    const body = this.world.createRigidBody(bodyDesc);
    const colDesc = RAPIER.ColliderDesc.capsule(halfHeight, radius)
      .setFriction(0.0)
      .setRestitution(0.0);
    const collider = this.world.createCollider(colDesc, body);

    const controller = this.world.createCharacterController(0.015);
    controller.setMaxSlopeClimbAngle(THREE.MathUtils.degToRad(55));
    controller.setMinSlopeSlideAngle(THREE.MathUtils.degToRad(55));
    controller.enableSnapToGround(0.35);
    controller.enableAutostep(0.30, 0.20, true);
    controller.setSlideEnabled(true);

    return { body, collider, controller, radius, halfHeight };
  }

  public castRay(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    maxDist: number,
    excludeCollider?: RAPIER.Collider,
  ): RayHit | null {
    const ray = new RAPIER.Ray(
      { x: origin.x, y: origin.y, z: origin.z },
      { x: dir.x, y: dir.y, z: dir.z },
    );
    const hit = this.world.castRayAndGetNormal(
      ray,
      maxDist,
      true,
      undefined,
      undefined,
      excludeCollider,
    );
    if (!hit) return null;
    const distance = hit.timeOfImpact;
    return {
      distance,
      point: origin.clone().addScaledVector(dir, distance),
      normal: new THREE.Vector3(hit.normal.x, hit.normal.y, hit.normal.z),
    };
  }

  public castSphere(
    origin: THREE.Vector3,
    radius: number,
    velocityStep: THREE.Vector3,
    excludeCollider?: RAPIER.Collider,
  ): SphereCastHit | null {
    const stepLen = velocityStep.length();
    if (stepLen < 1e-6) return null;

    let shape = this.sphereShapeCache.get(radius);
    if (!shape) {
      shape = new RAPIER.Ball(radius);
      this.sphereShapeCache.set(radius, shape);
    }

    const dir = velocityStep.clone().divideScalar(stepLen);
    const hit = this.world.castShape(
      { x: origin.x, y: origin.y, z: origin.z },
      { x: 0, y: 0, z: 0, w: 1 },
      { x: dir.x, y: dir.y, z: dir.z },
      shape,
      0.0,
      stepLen,
      true,
      undefined,
      undefined,
      excludeCollider,
    );
    if (!hit) return null;
    return {
      toi: hit.time_of_impact,
      point: origin.clone().addScaledVector(dir, hit.time_of_impact),
      normal: new THREE.Vector3(hit.normal1.x, hit.normal1.y, hit.normal1.z).normalize(),
    };
  }

  public removeBody(body: RAPIER.RigidBody): void {
    if (this.disposed) return;
    this.world.removeRigidBody(body);
  }

  public step(): void {
    if (this.disposed) return;
    this.world.step();
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.sphereShapeCache.clear();
    this.world.free();
  }
}
