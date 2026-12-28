import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { PhysicsWorld } from '../core/physics';
import { BaseHabitat } from '../habitats/baseHabitat';
import { LunarLavaTubeHabitat } from '../habitats/lunarLavaTube/lunarLavaTubeHabitat';
import { OpenPlatformElevator } from '../habitats/lunarLavaTube/openPlatformElevator';
import { MaterialLibrary } from '../world/materials';

// Minimal headless mock for MaterialLibrary in Node (no DOM/Image loader needed for geometry tests)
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

describe('Lunar Lava Tube physics & presets', () => {
  it('uses authentic Moon 0.1654g gravity with 0 RPM and isZeroGAt == false', () => {
    const hab = new LunarLavaTubeHabitat();
    expect(hab.rpm).toBe(0);
    expect(hab.isZeroGAt(new THREE.Vector3(0, -39, 0))).toBe(false);
    expect(hab.getStaticGravityG(0)).toBeCloseTo(1.622 / BaseHabitat.G_STANDARD, 4);

    // Jump physics check: h = v² / (2g) = 4.4² / (2 * 1.622) ≈ 5.97 m
    const jumpH = (4.4 * 4.4) / (2 * LunarLavaTubeHabitat.G_MOON);
    expect(jumpH).toBeCloseTo(5.97, 1);

    hab.applyPreset(1); // Mars
    expect(hab.currentGravityMps2).toBeCloseTo(3.721, 3);
    hab.applyPreset(2); // Earth
    expect(hab.currentGravityMps2).toBeCloseTo(9.80665, 3);
    hab.applyPreset(3); // Micro
    expect(hab.currentGravityMps2).toBeCloseTo(0.785, 3);
    hab.applyPreset(0); // Back to Moon
    expect(hab.currentGravityMps2).toBeCloseTo(1.622, 3);
  });
});

describe('Lunar Lava Tube watertight geometry, elevator, & upgrades', () => {
  it('builds watertight dome/shaft/floor colliders, working 2-button elevator, and interactive rigs', async () => {
    const physics = await PhysicsWorld.create();
    const mats = makeHeadlessMaterials();
    const hab = new LunarLavaTubeHabitat();

    try {
      hab.build(mats, physics);
      physics.step();

      // 1. Floor collider at spawn (-40 m) blocks downward raycast
      const floorHit = physics.castRay(
        new THREE.Vector3(0, -38.5, -9.8),
        new THREE.Vector3(0, -1, 0),
        5.0,
      );
      expect(floorHit).not.toBeNull();
      expect(floorHit!.point.y).toBeCloseTo(-40.0, 1);

      // 1b. Zero gap at Surface Dome elevator boarding threshold (z = -2.80)
      const bridgeHit = physics.castRay(
        new THREE.Vector3(0, 1.0, -2.8),
        new THREE.Vector3(0, -1, 0),
        2.5,
      );
      expect(bridgeHit).not.toBeNull();
      expect(bridgeHit!.point.y).toBeCloseTo(0.0, 1);

      // 2. Skylight pit is unobstructed looking straight up from the open quadrant and hits the Glass Dome (~10-15 m)!
      const upHit = physics.castRay(
        new THREE.Vector3(6.5, -38.5, 6.5),
        new THREE.Vector3(0, 1, 0),
        70.0,
      );
      expect(upHit).not.toBeNull();
      expect(upHit!.point.y).toBeGreaterThan(10.0);
      expect(upHit!.point.y).toBeLessThan(16.0);

      // 3. Watertight dome containment from concourse edge
      const domeWallHit = physics.castRay(
        new THREE.Vector3(15, 1.5, 0),
        new THREE.Vector3(0, 1, 0),
        20.0,
      );
      expect(domeWallHit).not.toBeNull();
      expect(domeWallHit!.point.y).toBeGreaterThan(8.0);

      // 4. Open-top 2-button elevator + both landing call kiosks registered
      expect(hab.elevator).not.toBeNull();
      const elev = hab.elevator!;
      expect(elev.currentY).toBeCloseTo(OpenPlatformElevator.BOTTOM_Y, 2);
      expect(hab.buttonTargets.length).toBeGreaterThanOrEqual(7); // UP, DOWN, 2 call kiosks, circadian, gravity, crane, telescope

      // 4a. Walking horizontally onto and across the docked elevator platform moves smoothly (zero stutter frames!)
      const pHandle = physics.createPlayerBody(new THREE.Vector3(0, OpenPlatformElevator.BOTTOM_Y + 0.86, -4.5), new THREE.Quaternion());
      pHandle.controller.setUp({ x: 0, y: 1, z: 0 });
      let zeroStepFrames = 0;
      let totalHoriz = 0;
      for (let f = 0; f < 60; f++) {
        physics.step();
        pHandle.controller.computeColliderMovement(pHandle.collider, { x: 0, y: -0.02, z: 4.4 / 60 });
        const mv = pHandle.controller.computedMovement();
        const stepH = Math.hypot(mv.x, mv.z);
        totalHoriz += stepH;
        if (stepH < 0.01) zeroStepFrames++;
        const p = pHandle.body.translation();
        pHandle.body.setTranslation({ x: p.x + mv.x, y: p.y + mv.y, z: p.z + mv.z }, true);
      }
      expect(zeroStepFrames).toBe(0);
      expect(totalHoriz).toBeGreaterThan(2.5);

      elev.goUp();
      for (let i = 0; i < 60 * 14; i++) {
        hab.update(1 / 60);
        physics.step();
      }
      expect(elev.currentY).toBeCloseTo(OpenPlatformElevator.TOP_Y, 2);
      expect(elev.isMoving).toBe(false);

      elev.goDown();
      for (let i = 0; i < 60 * 14; i++) {
        hab.update(1 / 60);
        physics.step();
      }
      expect(elev.currentY).toBeCloseTo(OpenPlatformElevator.BOTTOM_Y, 2);

      // 5. Interactive upgrades: circadian lighting, ISRU crane, Jump Lab tracker
      expect(hab.rig).not.toBeNull();
      expect(hab.rig!.circadianMode).toBe(0);
      hab.rig!.cycleCircadian();
      expect(hab.rig!.circadianMode).toBe(1);
      expect(hab.rig!.circadianLabel()).toBe('Golden Evening');

      expect(hab.rig!.craneActive).toBe(true);
      hab.rig!.toggleCrane();
      expect(hab.rig!.craneActive).toBe(false);

      // Simulate a 5.95 m lunar jump inside the Jump Lab pad
      hab.setPlayerState(new THREE.Vector3(-25, -39.0, 0), false);
      hab.setPlayerState(new THREE.Vector3(-25, -33.2, 0), false);
      hab.setPlayerState(new THREE.Vector3(-25, -39.15, 0), true);
      expect(hab.lastLabJumpM).toBeCloseTo(5.95, 1);
      expect(hab.bestLabJumpM).toBeCloseTo(5.95, 1);
    } finally {
      hab.dispose();
      physics.dispose();
    }
  });
});
