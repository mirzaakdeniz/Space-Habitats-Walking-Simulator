import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { PhysicsWorld } from '../core/physics';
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

      // Floor collider blocks ray along -localUp inside the banked coach
      const spawn = hab.getSpawnTransform();
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(spawn.quaternion);
      const down = up.clone().negate();
      const hit = physics.castRay(spawn.position, down, 3.0);
      expect(hit).not.toBeNull();
      expect(hit!.distance).toBeCloseTo(1.0, 1);

      // Continuous zero-snag floor collider across the glass bogie inspection viewport (z = -12.0)
      const vpLocal = new THREE.Vector3(0, 1.0, -12.0).applyQuaternion(spawn.quaternion).add(new THREE.Vector3(300, 0, 0));
      const vpHit = physics.castRay(vpLocal, down, 2.5);
      expect(vpHit).not.toBeNull();
      expect(vpHit!.distance).toBeCloseTo(1.0, 1);

      // Central walking aisle (x = 0, y = 1.2) remains unobstructed after decoration
      const aisleFwd = new THREE.Vector3(0, 0, 1).applyQuaternion(spawn.quaternion);
      const aisleStart = new THREE.Vector3(0, 1.2, -12.0).applyQuaternion(spawn.quaternion).add(new THREE.Vector3(300, 0, 0));
      expect(physics.castRay(aisleStart, aisleFwd, 24.0)).toBeNull();

      // Registering benches & 5 interactive console buttons
      expect(hab.benches.length).toBe(4);
      expect(hab.buttonTargets.length).toBe(5);

      // Crater actively rotates at -omega
      const rotBefore = hab.martianWorld!.rotation.y;
      hab.update(0.5);
      expect(hab.martianWorld!.rotation.y).not.toBe(rotBefore);

      // Switching to Station Stop tilts coach & produces frameDeltaMatrix
      hab.applyPreset(2);
      hab.update(0.2);
      expect(hab.getFrameDeltaMatrix()).not.toBeNull();
      expect(hab.currentBankRad).toBeLessThan(MartianMaglevHabitat.BANK_ANGLE_RAD);
    } finally {
      hab.dispose();
      physics.dispose();
    }
  });
});
