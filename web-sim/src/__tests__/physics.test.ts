import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { MeshKit } from '../core/meshKit';
import { PhysicsWorld } from '../core/physics';
import { BaseHabitat } from '../habitats/baseHabitat';
import { InertialUniverse } from '../world/inertialUniverse';

describe('Von Braun rotating-frame physics', () => {
  it('computes exact static gravity at Deck A (R = 36.2 m) for all presets', () => {
    const hab = new BaseHabitat();

    // 3.00 RPM authentic 1952 Collier's spec (~0.364g)
    hab.setRpm(3.0);
    expect(hab.getStaticGravityG(BaseHabitat.DECK_A_FLOOR_R)).toBeCloseTo(0.364, 3);

    // 4.97 RPM Earth 1G
    hab.setRpm(4.97);
    expect(hab.getStaticGravityG(BaseHabitat.DECK_A_FLOOR_R)).toBeCloseTo(1.0, 2);

    // 2.02 RPM Lunar gravity
    hab.setRpm(2.02);
    expect(hab.getStaticGravityG(BaseHabitat.DECK_A_FLOOR_R)).toBeCloseTo(0.165, 2);

    // 0.00 RPM Spin-down
    hab.setRpm(0.0);
    expect(hab.getStaticGravityG(BaseHabitat.DECK_A_FLOOR_R)).toBe(0);
    expect(hab.isZeroGAt(new THREE.Vector3(0, -36.2, 0))).toBe(true);
  });

  it('transitions to Zero-G inside the central Hub (R < 7.2 m)', () => {
    const hab = new BaseHabitat();
    hab.setRpm(3.0);
    expect(hab.isZeroGAt(new THREE.Vector3(3, 0, 0))).toBe(true);
    expect(hab.isZeroGAt(new THREE.Vector3(0, -36.2, 0))).toBe(false);
  });

  it('computes exact Coriolis acceleration -2 omega x v', () => {
    const hab = new BaseHabitat();
    hab.setRpm(3.0);
    const omega = hab.omega;

    // Velocity along +Y (inward radial at bottom -> Wait: omega along +Z, v along +Y -> omega x v = (-omega*vy, 0, 0) -> -2* = (+2*omega*vy, 0, 0))
    const a1 = hab.getCoriolisAccel(new THREE.Vector3(0, 2, 0));
    expect(a1.x).toBeCloseTo(2 * omega * 2, 5);
    expect(a1.y).toBeCloseTo(0, 5);
    expect(a1.z).toBeCloseTo(0, 5);

    // Velocity along +X -> -2*(0,0,omega) x (1,0,0) = (0, -2*omega, 0)
    const a2 = hab.getCoriolisAccel(new THREE.Vector3(1, 0, 0));
    expect(a2.x).toBeCloseTo(0, 5);
    expect(a2.y).toBeCloseTo(-2 * omega, 5);
    expect(a2.z).toBeCloseTo(0, 5);
  });

  it('preserves exact 103.7 deg angular diameter of Earth at 1,730 km orbit', () => {
    expect(InertialUniverse.getEarthAngularDiameterDeg()).toBeCloseTo(103.7, 0.2);
  });
});

describe('Rapier3D watertight trimesh & sphere cast', () => {
  it('blocks a character capsule from falling through a double-sided trimesh floor', async () => {
    const physics = await PhysicsWorld.create();
    try {
      const floorGroup = new THREE.Group();
      const geom = new THREE.PlaneGeometry(10, 10);
      geom.rotateX(-Math.PI * 0.5);
      const mesh = new THREE.Mesh(geom, new THREE.MeshBasicMaterial());
      floorGroup.add(mesh);

      const added = physics.addStaticTrimeshFromObject(floorGroup);
      expect(added).toBe(1);

      const player = physics.createPlayerBody(
        new THREE.Vector3(0, 1.0, 0),
        new THREE.Quaternion(),
        0.34,
        0.49,
      );
      player.controller.setUp({ x: 0, y: 1, z: 0 });
      player.controller.computeColliderMovement(player.collider, { x: 0, y: -3.0, z: 0 });
      const mv = player.controller.computedMovement();
      expect(mv.y).toBeGreaterThan(-0.3);
      expect(player.controller.computedGrounded()).toBe(true);

      // Sphere cast downward hits the floor at ~y=0 with upward normal
      const hit = physics.castSphere(
        new THREE.Vector3(0, 1.0, 0),
        0.14,
        new THREE.Vector3(0, -2.0, 0),
        player.collider,
      );
      expect(hit).not.toBeNull();
      expect(hit!.normal.y).toBeGreaterThan(0.95);
    } finally {
      physics.dispose();
    }
  });
});

describe('MeshKit batched geometry builder', () => {
  it('builds valid BufferGeometry with finite positions, normals, and UVs', () => {
    const kit = new MeshKit(null);
    const mat = new THREE.MeshStandardMaterial();
    kit.box(mat, new THREE.Vector3(0, 0, 0), new THREE.Vector3(2, 1, 3), undefined, 0.08, false);
    kit.cyl(mat, new THREE.Vector3(3, 0, 0), 0.5, 0.4, 2.0, 12);
    kit.torus(mat, new THREE.Vector3(-3, 0, 0), 1.0, 0.15, 16, 6);

    const parent = new THREE.Group();
    const meshes = kit.commit(parent, 'TestBatch');
    expect(meshes.length).toBe(1);

    const pos = meshes[0].geometry.getAttribute('position');
    const nrm = meshes[0].geometry.getAttribute('normal');
    const uv = meshes[0].geometry.getAttribute('uv');
    expect(pos.count).toBeGreaterThan(0);
    expect(nrm.count).toBe(pos.count);
    expect(uv.count).toBe(pos.count);
    for (let i = 0; i < pos.count; i++) {
      expect(Number.isFinite(pos.getX(i))).toBe(true);
      expect(Number.isFinite(pos.getY(i))).toBe(true);
      expect(Number.isFinite(pos.getZ(i))).toBe(true);
    }
  });
});
