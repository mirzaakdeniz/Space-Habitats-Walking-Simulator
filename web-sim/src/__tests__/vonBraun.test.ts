import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { PhysicsWorld } from '../core/physics';
import type { ButtonTarget } from '../core/types';
import { BaseHabitat } from '../habitats/baseHabitat';
import { LandingCallPanel } from '../habitats/vonBraun/elevatorCallPanel';
import { SpokeElevator } from '../habitats/vonBraun/spokeElevator';
import { buildVonBraunDecor } from '../habitats/vonBraun/vonBraunDecorBuilder';
import { VonBraunStation } from '../habitats/vonBraun/vonBraunStation';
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

describe('1952 Von Braun Station upgrades', () => {
  it('computes accurate spin gravity and Deck B drop gradient', () => {
    const vb = new VonBraunStation();
    const gA = vb.getStaticGravityG(36.2);
    const gB = vb.getStaticGravityG(32.2);
    expect(gA).toBeCloseTo(0.364, 2);
    expect(gB).toBeLessThan(gA);
    expect(vb.isZeroGAt(new THREE.Vector3(0, 0, 0))).toBe(true);
    expect(vb.isZeroGAt(new THREE.Vector3(36.2, 0, 0))).toBe(false);
  });

  it('builds flush SpokeElevator stops and 12-sector decor rig with interactive buttons cleanly in Node', async () => {
    const physics = await PhysicsWorld.create();
    const mats = makeHeadlessMaterials();
    const root = new THREE.Group();
    const buttons: Array<{ node: THREE.Object3D; label: string | (() => string); toast?: string | (() => string); callback: () => void }> = [];

    const elev = new SpokeElevator(root, 'Spoke East', 0, mats, physics);
    const rig = buildVonBraunDecor(root, mats, buttons, () => 'Earth 1G', () => {});

    try {
      // Flush deck alignment: 34.98 + 1.22 = 36.20 m Deck A, 30.98 + 1.22 = 32.20 m Deck B
      expect(elev.stopRadii[0]).toBeCloseTo(34.98, 2);
      expect(elev.stopRadii[1]).toBeCloseTo(30.98, 2);
      expect(elev.currentR).toBeCloseTo(34.98, 2);

      // SpokeElevator travels smoothly to Deck B
      elev.goToStop(1);
      for (let i = 0; i < 120; i++) elev.update(1 / 60);
      expect(elev.currentStopIdx).toBe(1);
      expect(elev.isMoving).toBe(false);

      // Decor registers interactive consoles across Coriolis Lab, Lounges, Algae, Bridge, Obs, EVA, Comms
      expect(buttons.length).toBeGreaterThanOrEqual(9);
      rig.update(0.5, 0.3, 3.0, 0.314, 0.364, 0.324);
    } finally {
      rig.dispose();
      elev.dispose();
      physics.dispose();
    }
  });

  it('routes cab calls, reports status, and lands flush on each deck', async () => {
    const physics = await PhysicsWorld.create();
    const mats = makeHeadlessMaterials();
    const root = new THREE.Group();
    const buttons: ButtonTarget[] = [];
    const elev = new SpokeElevator(root, 'Spoke East', 0, mats, physics, buttons);

    try {
      expect(elev.callTo(0)).toContain('already at Deck A');
      expect(elev.callTo(1)).toBe('Spoke East cab → Deck B');
      expect(elev.isMoving).toBe(true);
      expect(elev.getStatusLine()).toBe('↑ UP → Deck B');
      expect(elev.callTo(1)).toContain('already en route to Deck B');

      for (let i = 0; i < 120; i++) elev.update(1 / 60);
      expect(elev.isMoving).toBe(false);
      expect(elev.getStatusLine()).toBe('DOCKED · Deck B');
      expect(elev.getEtaSec()).toBe(0);

      const shaftPos = new THREE.Vector3(33, 0, 0);
      expect(elev.getInteractionPrompt(shaftPos)).toBe('Spoke East cab is docked at Deck B');
      expect(elev.getInteractionPrompt(new THREE.Vector3(36, 0, 0))).toContain('Call Spoke East cab to Deck A');
      expect(elev.interact(shaftPos)).toContain('already at Deck B');

      expect(buttons.length).toBe(3);
      expect(buttons.map((b) => (typeof b.label === 'function' ? b.label() : b.label))[1]).toBe(
        '[E] Cab docked at Deck B',
      );
    } finally {
      elev.dispose();
      physics.dispose();
    }
  });

  it('builds a landing call pedestal that drives the cab from outside', async () => {
    const physics = await PhysicsWorld.create();
    const mats = makeHeadlessMaterials();
    const root = new THREE.Group();
    const buttons: ButtonTarget[] = [];
    const elev = new SpokeElevator(root, 'Spoke West', Math.PI, mats, physics, buttons);
    const center = new THREE.Vector3(-(BaseHabitat.DECK_A_FLOOR_R - 0.6), 0, -3.2);
    const panel = new LandingCallPanel({
      parent: root,
      elevator: elev,
      stopIdx: 0,
      center,
      quaternion: new THREE.Quaternion(),
      physics,
      buttonTargets: buttons,
      disposables: [],
    });

    try {
      expect(buttons.length).toBe(4);
      expect(elev.interact(new THREE.Vector3(-36, 0, -3))).toContain('already at Deck A');
      elev.goToStop(1);
      panel.update();
      for (let i = 0; i < 120; i++) elev.update(1 / 60);
      expect(elev.currentStopIdx).toBe(1);
      expect(elev.interact(new THREE.Vector3(-36, 0, -3))).toContain('Spoke West cab → Deck A');
    } finally {
      elev.dispose();
      physics.dispose();
    }
  });
});
