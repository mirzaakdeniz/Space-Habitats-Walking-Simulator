import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { PhysicsWorld } from '../core/physics';
import {
  frameBasis,
  MODULE_COUNT,
  moduleAngle,
  moduleTransform,
  TRACK_CENTER_Y,
  TRACK_RADIUS,
} from '../habitats/marsMagician/magicianBuilder';
import { MagicianHabitat } from '../habitats/marsMagician/magicianHabitat';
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

describe('MAGICIAN Mars Centrifuge (2024 IEEE) physics', () => {
  it('computes exact 1.000g floor gravity, 67.7 deg cant, and 17.33 m/s speed at 5.00 RPM', () => {
    const hab = new MagicianHabitat();
    const R = MagicianHabitat.TRACK_RADIUS;
    const vT = hab.omega * R;
    expect(vT).toBeCloseTo(17.33, 1);
    expect(hab.getStaticGravityG(R)).toBeCloseTo(1.0, 2);
    const bankDeg = THREE.MathUtils.radToDeg(Math.atan2(hab.omega * hab.omega * R, MagicianHabitat.G_MARS));
    expect(bankDeg).toBeCloseTo(67.7, 0.2);
    expect(hab.isZeroGAt(new THREE.Vector3(R, 4.4, 0))).toBe(false);

    // Coriolis around +Y
    const a1 = hab.getCoriolisAccel(new THREE.Vector3(1, 0, 0));
    expect(a1.z).toBeCloseTo(2 * hab.omega, 5);
    const a2 = hab.getCoriolisAccel(new THREE.Vector3(0, 0, 1));
    expect(a2.x).toBeCloseTo(-2 * hab.omega, 5);

    hab.applyPreset(2); // Track Stop
    expect(hab.rpm).toBe(0);
    expect(hab.isZeroGAt(new THREE.Vector3(R, 4.4, 0))).toBe(false);
    expect(hab.getStaticGravityG(R)).toBeCloseTo(0.379, 2);
  });
});

describe('MAGICIAN 7-module train colliders & interactivity', () => {
  it('provides continuous zero-snag floor colliders in all 7 modules and 6 vestibules', async () => {
    const physics = await PhysicsWorld.create();
    const mats = makeHeadlessMaterials();
    const hab = new MagicianHabitat();

    try {
      hab.build(mats, physics);
      physics.step();

      // Floor collider + sealed end-bulkhead side walls in every module (m = 0..6)
      for (let m = 0; m < MODULE_COUNT; m++) {
        const xf = moduleTransform(m);
        const start = new THREE.Vector3(0, 1.0, 0).applyQuaternion(xf.quaternion).add(xf.position);
        const down = new THREE.Vector3(0, -1, 0).applyQuaternion(xf.quaternion);
        const hit = physics.castRay(start, down, 2.0);
        expect(hit).not.toBeNull();
        expect(hit!.distance).toBeCloseTo(1.0, 1);

        if (m < MODULE_COUNT - 1) {
          // Solid bulkhead walls flanking the inter-module doorway at z = +4.0
          for (const side of [-1, 1]) {
            const bStart = new THREE.Vector3(side * 1.6, 1.2, 3.2).applyQuaternion(xf.quaternion).add(xf.position);
            const bFwd = new THREE.Vector3(0, 0, 1).applyQuaternion(xf.quaternion);
            const bHit = physics.castRay(bStart, bFwd, 1.2);
            expect(bHit).not.toBeNull();
          }
          // Unobstructed center doorway
          const dStart = new THREE.Vector3(0, 1.2, 3.2).applyQuaternion(xf.quaternion).add(xf.position);
          const dFwd = new THREE.Vector3(0, 0, 1).applyQuaternion(xf.quaternion);
          const dHit = physics.castRay(dStart, dFwd, 1.5);
          expect(dHit).toBeNull();
        }
      }

      // Module 07 airlock doorway at z = 0.6 is unobstructed at center
      {
        const xf6 = moduleTransform(6);
        const aStart = new THREE.Vector3(0, 1.2, -0.2).applyQuaternion(xf6.quaternion).add(xf6.position);
        const aFwd = new THREE.Vector3(0, 0, 1).applyQuaternion(xf6.quaternion);
        expect(physics.castRay(aStart, aFwd, 1.6)).toBeNull();
      }

      // Floor + side-wall colliders in every inter-module vestibule (m = 0..5)
      for (let m = 0; m < MODULE_COUNT - 1; m++) {
        const aMid = (moduleAngle(m) + moduleAngle(m + 1)) * 0.5;
        const qm = frameBasis(aMid);
        const om = new THREE.Vector3(Math.cos(aMid) * TRACK_RADIUS, TRACK_CENTER_Y, Math.sin(aMid) * TRACK_RADIUS);
        const start = new THREE.Vector3(0, 1.0, 0).applyQuaternion(qm).add(om);
        const down = new THREE.Vector3(0, -1, 0).applyQuaternion(qm);
        const hit = physics.castRay(start, down, 2.0);
        expect(hit).not.toBeNull();
        expect(hit!.distance).toBeCloseTo(1.0, 1);

        for (const side of [-1, 1]) {
          const wStart = new THREE.Vector3(0, 1.2, 0).applyQuaternion(qm).add(om);
          const wDir = new THREE.Vector3(side, 0, 0).applyQuaternion(qm);
          const wHit = physics.castRay(wStart, wDir, 1.6);
          expect(wHit).not.toBeNull();
        }
      }

      // Benches & interactive buttons registered
      expect(hab.benches.length).toBe(2);
      expect(hab.buttonTargets.length).toBeGreaterThanOrEqual(6);

      // Elysium world rotates continuously at -omega
      const r0 = hab.elysiumWorld!.rotation.y;
      hab.update(0.4);
      expect(hab.elysiumWorld!.rotation.y).not.toBe(r0);
    } finally {
      hab.dispose();
      physics.dispose();
    }
  });
});
