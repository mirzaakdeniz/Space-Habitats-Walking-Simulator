import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { PhysicsWorld } from '../core/physics';
import {
  carAngle,
  carFrameBasis,
  trackOrigin,
  vestibuleAngle,
} from '../habitats/martianMaglev/maglevWagonBuilder';
import { MartianMaglevHabitat } from '../habitats/martianMaglev/martianMaglevHabitat';
import { MaterialLibrary } from '../world/materials';

function makeHeadlessMaterials(): MaterialLibrary {
  const mk = (hex = '#cccccc') => new THREE.MeshStandardMaterial({ color: hex, side: THREE.DoubleSide });
  return {
    wallPanelClean: mk('#f2f4f7'),
    floorPorcelain: mk('#eceff3'),
    bulkheadPlate: mk('#edf0f4'),
    silverTrim: mk('#cfd7e0'),
    exteriorWhite: mk('#eaedf2'),
    exteriorBand: mk('#232a34'),
    darkCharcoal: mk('#1e232a'),
    crimsonFabric: mk('#c81e32'),
    ochrePad: mk('#d9a536'),
    solarMirror: mk('#ecf2f8'),
    glassWindow: mk('#add9f5'),
    floorGrateGlass: mk('#b8e0fa'),
    floorTarget: mk('#dce4ed'),
    ceilingPanel: mk('#fffaf0'),
    lightWarm: mk('#fff6e6'),
    lightCool: mk('#eef6ff'),
    accentAmber: mk('#ff8a3d'),
    accentCyan: mk('#38b6ff'),
    algaeGreen: mk('#26d97c'),
    mercuryGlow: mk('#ff7630'),
    pipeBlue: mk('#3a8ad6'),
    pipeOrange: mk('#e67e35'),
    consoleScreen: mk('#2088c8'),
    suitWhite: mk('#f6f9fc'),
    cushionBlue: mk('#2d6ca8'),
    domeSteel: mk('#2b323b'),
    domeSteelLight: mk('#54606e'),
    domeGlass: mk('#c2dbf0'),
    lunarDomeGlass: mk('#b3dbfa'),
    marsRegolith: mk('#a85e40'),
    maglevConcrete: mk('#68554b'),
    maglevCopper: mk('#b86738'),
    maglevGlow: mk('#28c8ff'),
    lunarBasalt: mk('#7c828c'),
    lunarRegolith: mk('#dcdfe4'),
    parkGrass: mk('#a8dc8e'),
    sinteredPlaza: mk('#cfd4db'),
    tomatoRed: mk('#d92b24'),
    craneYellow: mk('#e8ae24'),
    btnUpGlow: mk('#22e89c'),
    btnDownGlow: mk('#ff9d2e'),
    warmWood: mk('#b8875a'),
    plantGreen: mk('#2d8c46'),
    solarPanel: mk('#142c58'),
    landerGold: mk('#d8a428'),
    beaconRed: mk('#ff3222'),
    brushedSteel: mk('#cfd7e2'),
    bellowsRubber: mk('#3c424c'),
    applyToMeshTree() {},
    dispose() {},
  } as unknown as MaterialLibrary;
}

describe('Martian Crater Maglev ("Ares Express") physics', () => {
  it('computes exact 1.000g floor gravity and 67.70 deg bank at R = 300 m', () => {
    const hab = new MartianMaglevHabitat();
    const R = MartianMaglevHabitat.TRACK_RADIUS;
    const aC = hab.omega * hab.omega * R;
    expect(aC).toBeCloseTo(9.073, 2);
    expect(hab.getStaticGravityG(R)).toBeCloseTo(1.0, 2);
    expect(THREE.MathUtils.radToDeg(hab.targetBankRad)).toBeCloseTo(67.7, 0.1);

    const spdKmh = hab.omega * R * 3.6;
    expect(spdKmh).toBeCloseTo(187.8, 0.2);
    expect(hab.isZeroGAt(new THREE.Vector3(R, 0, 0))).toBe(false);
  });

  it('computes exact Coriolis acceleration around +Y spin axis', () => {
    const hab = new MartianMaglevHabitat();
    const w = hab.omega;
    const a1 = hab.getCoriolisAccel(new THREE.Vector3(1, 0, 0));
    expect(a1.x).toBeCloseTo(0, 5);
    expect(a1.y).toBeCloseTo(0, 5);
    expect(a1.z).toBeCloseTo(2 * w, 5);

    const a2 = hab.getCoriolisAccel(new THREE.Vector3(0, 0, 1));
    expect(a2.x).toBeCloseTo(-2 * w, 5);
    expect(a2.y).toBeCloseTo(0, 5);
    expect(a2.z).toBeCloseTo(0, 5);
  });

  it('handles Station Stop (0 RPM) with Mars 0.379g gravity', () => {
    const hab = new MartianMaglevHabitat();
    hab.applyPreset(2); // Station Stop
    expect(hab.rpm).toBe(0);
    expect(hab.targetBankRad).toBeCloseTo(0, 4);
    expect(hab.getStaticGravityG(MartianMaglevHabitat.TRACK_RADIUS)).toBeCloseTo(0.379, 2);
    expect(hab.isZeroGAt(new THREE.Vector3(300, 0, 0))).toBe(false);
  });
});

describe('Martian Maglev world build, rotating crater, gimbal tilt, & interactables', () => {
  it('builds kinematic coach colliders at 67.70 deg, spins crater, and tilts smoothly', async () => {
    const physics = await PhysicsWorld.create();
    const mats = makeHeadlessMaterials();
    const hab = new MartianMaglevHabitat();

    try {
      hab.build(mats, physics);
      physics.step();

      // Strictly below-zero underground tunnel center
      expect(MartianMaglevHabitat.TRACK_CENTER_Y).toBe(-12.0);

      // Floor collider blocks ray along -localUp inside the banked Car 02 spawn
      const spawn = hab.getSpawnTransform();
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(spawn.quaternion);
      const down = up.clone().negate();
      const hit = physics.castRay(spawn.position, down, 3.0);
      expect(hit).not.toBeNull();
      expect(hit!.distance).toBeCloseTo(1.0, 1);

      // Floor collider checks across all 3 curved cars (carAngle 0..2) and both curved vestibules (vestibuleAngle 0..1)
      const checkPoints = [
        carAngle(0),
        vestibuleAngle(0),
        carAngle(1),
        vestibuleAngle(1),
        carAngle(2),
      ];
      for (const ang of checkPoints) {
        const q = carFrameBasis(ang, MartianMaglevHabitat.BANK_ANGLE_RAD);
        const cUp = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
        const pt = trackOrigin(ang).addScaledVector(cUp, 1.0);
        const cHit = physics.castRay(pt, cUp.clone().negate(), 2.5);
        expect(cHit).not.toBeNull();
        expect(cHit!.distance).toBeCloseTo(1.0, 1);
      }

      // Unobstructed walking aisle inside each car (26 m clear)
      for (let i = 0; i < 3; i++) {
        const ang = carAngle(i);
        const q = carFrameBasis(ang, MartianMaglevHabitat.BANK_ANGLE_RAD);
        const origin = trackOrigin(ang);
        const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
        const start = new THREE.Vector3(0, 1.2, -13.0).applyQuaternion(q).add(origin);
        expect(physics.castRay(start, fwd, 26.0)).toBeNull();
      }

      // Unobstructed crossing through both curved vestibule doorways (6 m clear)
      for (let j = 0; j < 2; j++) {
        const ang = vestibuleAngle(j);
        const q = carFrameBasis(ang, MartianMaglevHabitat.BANK_ANGLE_RAD);
        const origin = trackOrigin(ang);
        const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
        const start = new THREE.Vector3(0, 1.2, -3.0).applyQuaternion(q).add(origin);
        expect(physics.castRay(start, fwd, 6.0)).toBeNull();
      }

      // Registering 4 benches & >= 7 interactive scientific/cabin buttons across 3 cars
      expect(hab.benches.length).toBe(4);
      expect(hab.buttonTargets.length).toBeGreaterThanOrEqual(7);

      // X-Ray Underground Vision toggle
      expect(hab.isXRayEnabled()).toBe(false);
      expect(hab.toggleXRay()).toBe(true);
      expect(hab.isXRayEnabled()).toBe(true);

      // Crater actively rotates at -omega & getGroundRotationY() tracks it
      const rotBefore = hab.getGroundRotationY();
      hab.update(0.5);
      expect(hab.getGroundRotationY()).not.toBe(rotBefore);

      // Switching to Station Stop tilts all 5 articulated bodies & produces frameDeltaMatrix
      hab.applyPreset(2);
      hab.update(0.2);
      expect(hab.getFrameDeltaMatrix()).not.toBeNull();
      expect(hab.currentBankRad).toBeLessThan(MartianMaglevHabitat.BANK_ANGLE_RAD);
    } finally {
      hab.dispose();
      physics.dispose();
    }
  });

  it('walks smoothly with zero stutter frames across Car 02 -> Vestibule 01 -> Car 01', async () => {
    const physics = await PhysicsWorld.create();
    const mats = makeHeadlessMaterials();
    const hab = new MartianMaglevHabitat();

    try {
      hab.build(mats, physics);
      physics.step();

      const spawn = hab.getSpawnTransform();
      const ph = physics.createPlayerBody(spawn.position, spawn.quaternion, 0.34, 0.49);
      const pos = spawn.position.clone();
      const quat = spawn.quaternion.clone();
      const vel = new THREE.Vector3();
      let onFloor = false;
      let zeroStepFrames = 0;
      let totalDist = 0;

      for (let f = 0; f < 180; f++) {
        hab.update(1 / 60);
        physics.step();
        const targetUp = hab.getLocalUp(pos);
        ph.controller.setUp({ x: targetUp.x, y: targetUp.y, z: targetUp.z });
        const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(quat);
        fwd.addScaledVector(targetUp, -fwd.dot(targetUp)).normalize();
        const right = new THREE.Vector3().crossVectors(fwd, targetUp).normalize();
        const alignedQ = new THREE.Quaternion().setFromRotationMatrix(
          new THREE.Matrix4().makeBasis(right, targetUp, fwd.clone().negate()),
        );
        quat.slerp(alignedQ, Math.min(1, 14 / 60)).normalize();

        const vRad = targetUp.clone().multiplyScalar(vel.dot(targetUp));
        const vTan = vel.clone().sub(vRad);
        if (onFloor) {
          vTan.lerp(fwd.clone().multiplyScalar(4.4), Math.min(1, 14 / 60));
          vRad.copy(targetUp).multiplyScalar(-0.6);
        } else {
          const aApp = hab.getApparentAccel(pos, vel);
          const aRad = aApp.dot(targetUp);
          vRad.addScaledVector(targetUp, aRad / 60);
          vTan.addScaledVector(aApp.clone().addScaledVector(targetUp, -aRad), 1 / 60);
        }
        vel.copy(vTan).add(vRad);
        const des = vel.clone().multiplyScalar(1 / 60);
        ph.controller.computeColliderMovement(ph.collider, { x: des.x, y: des.y, z: des.z });
        const corr = ph.controller.computedMovement();
        onFloor = ph.controller.computedGrounded();
        const stepLen = Math.hypot(corr.x, corr.y, corr.z);
        if (f >= 20) {
          totalDist += stepLen;
          if (stepLen < 0.01) zeroStepFrames++;
        }
        pos.x += corr.x;
        pos.y += corr.y;
        pos.z += corr.z;
        ph.body.setTranslation({ x: pos.x, y: pos.y, z: pos.z }, true);
        ph.body.setRotation({ x: quat.x, y: quat.y, z: quat.z, w: quat.w }, true);
      }

      expect(zeroStepFrames).toBe(0);
      expect(totalDist).toBeGreaterThan(11.0);
    } finally {
      hab.dispose();
      physics.dispose();
    }
  });
});
