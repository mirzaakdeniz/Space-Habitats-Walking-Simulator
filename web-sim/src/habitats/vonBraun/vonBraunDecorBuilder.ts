import * as THREE from 'three';
import { MeshKit } from '../../core/meshKit';
import { SeededRng } from '../../core/noise';
import type { ButtonTarget } from '../../core/types';
import type { MaterialLibrary } from '../../world/materials';

export type VonBraunLightMode = 0 | 1 | 2; // 0: Crisp White, 1: Warm Hilton, 2: Earth-View Night

export interface VonBraunDecorRig {
  lightMode: VonBraunLightMode;
  lightLabel(): string;
  update(timeSec: number, dt: number, rpm: number, omega: number, deckAG: number, deckBG: number): void;
  dispose(): void;
}

function cylPt(r: number, theta: number, z: number): THREE.Vector3 {
  return new THREE.Vector3(Math.cos(theta) * r, Math.sin(theta) * r, z);
}

function localBasis(theta: number): THREE.Quaternion {
  const up = new THREE.Vector3(-Math.cos(theta), -Math.sin(theta), 0);
  const spin = new THREE.Vector3(-Math.sin(theta), Math.cos(theta), 0);
  const right = new THREE.Vector3().crossVectors(spin, up).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(
    new THREE.Matrix4().makeBasis(right, up, spin.clone().negate()),
  );
}

function makeCanvasSign(
  parent: THREE.Object3D,
  lines: string[],
  pos: THREE.Vector3,
  quat: THREE.Quaternion,
  widthM: number,
  heightM: number,
  borderHex: string,
  bgHex: string,
  textHex: string,
  disposables: Array<{ dispose(): void }>,
): void {
  if (typeof document === 'undefined') return;
  const c = document.createElement('canvas');
  c.width = 768;
  c.height = lines.length > 1 ? 192 : 112;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = bgHex;
    ctx.fillRect(4, 4, c.width - 8, c.height - 8);
    ctx.strokeStyle = borderHex;
    ctx.lineWidth = 6;
    ctx.strokeRect(7, 7, c.width - 14, c.height - 14);
    ctx.fillStyle = textHex;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (lines.length > 1) {
      ctx.font = 'bold 38px system-ui, -apple-system, sans-serif';
      ctx.fillText(lines[0], c.width / 2, 66);
      ctx.font = '600 28px system-ui, -apple-system, sans-serif';
      ctx.fillText(lines[1], c.width / 2, 132);
    } else {
      ctx.font = 'bold 34px system-ui, -apple-system, sans-serif';
      ctx.fillText(lines[0], c.width / 2, c.height / 2);
    }
  }
  const tex = new THREE.CanvasTexture(c);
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
  const mesh = new THREE.Mesh(geom, mat);
  mesh.name = 'VonBraunDecorSign_NoCol';
  mesh.position.copy(pos);
  mesh.quaternion.copy(quat);
  parent.add(mesh);
  disposables.push(tex, mat, geom);
}

/**
 * Rich 12-sector decoration, live CanvasTexture telemetry screens, animated
 * algae photobioreactors, spinning Bridge holo-ring, Hilton lounge details,
 * EVA airlock hatch, Picturephone kiosks, and Zero-G Hub grab-rings for the
 * 1952 Wernher von Braun Space Station.
 *
 * Strictly keeps central Deck A promenade (z in [-2.4, +2.4]) and Deck B
 * walkways clear and snag-free.
 */
export function buildVonBraunDecor(
  root: THREE.Object3D,
  mats: MaterialLibrary,
  buttonTargets: ButtonTarget[],
  onCycleRpm: () => string,
  onLightModeChanged: (mode: VonBraunLightMode) => void,
): VonBraunDecorRig {
  const disposables: Array<{ dispose(): void }> = [];
  const k = new MeshKit(null); // Decorative visual-only meshes (never snag walking!)
  const rng = new SeededRng(19520322);

  const at = (r: number, deg: number, z: number) => cylPt(r, THREE.MathUtils.degToRad(deg), z);
  const qAt = (deg: number) => localBasis(THREE.MathUtils.degToRad(deg));
  const localPt = (r: number, deg: number, z: number, offset: THREE.Vector3) =>
    offset.clone().applyQuaternion(qAt(deg)).add(at(r, deg, z));

  let lightMode: VonBraunLightMode = 0;
  const lightNames = ['Crisp White', 'Warm Hilton', 'Earth-View Night'];
  let lastRpmLabel = '1952 Von Braun Authentic';

  const makeBtn = (name: string, pos: THREE.Vector3, quat: THREE.Quaternion, mat: THREE.Material) => {
    const g = new THREE.BoxGeometry(0.28, 0.1, 0.18);
    const m = new THREE.Mesh(g, mat);
    m.name = name;
    m.position.copy(pos);
    m.quaternion.copy(quat);
    root.add(m);
    disposables.push(g);
    return m;
  };

  // --- Shared 24 Ceramic Planters with Lush Instanced Foliage around the Ring ---
  const leafMats: THREE.Matrix4[] = [];
  const planterCoords: Array<[number, number]> = [];
  for (const deg of [14, 46, 76, 104, 134, 166, 194, 226, 254, 286, 314, 346]) {
    planterCoords.push([deg, -6.2], [deg, 6.2]);
  }
  for (const [deg, z] of planterCoords) {
    const p = at(36.18, deg, z);
    const q = qAt(deg);
    k.lathe(
      mats.exteriorWhite,
      p,
      [
        new THREE.Vector2(0.28, 0),
        new THREE.Vector2(0.38, 0.56),
        new THREE.Vector2(0.32, 0.56),
        new THREE.Vector2(0.28, 0.44),
      ],
      14,
      q,
    );
    const leafPos = localPt(36.18, deg, z, new THREE.Vector3(0, 0.88, 0));
    leafMats.push(
      new THREE.Matrix4().compose(
        leafPos,
        q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rng.next() * Math.PI * 2)),
        new THREE.Vector3(1.0, rng.range(0.85, 1.15), 1.0),
      ),
    );
  }
  const plantGeom = new THREE.DodecahedronGeometry(0.38, 1);
  const plantIm = new THREE.InstancedMesh(plantGeom, mats.plantGreen, leafMats.length);
  plantIm.name = 'VonBraunPlanters_NoCol';
  leafMats.forEach((m, i) => plantIm.setMatrixAt(i, m));
  plantIm.instanceMatrix.needsUpdate = true;
  root.add(plantIm);
  disposables.push(plantGeom);

  // --- SECTOR 10 (270°): Coriolis Physics Lab ---
  let coriolisScreen: { c: HTMLCanvasElement; t: THREE.CanvasTexture } | null = null;
  const plumbMat = new THREE.MeshBasicMaterial({
    color: '#38d4ff',
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });
  disposables.push(plumbMat);
  const plumbGeom = new THREE.CylinderGeometry(0.025, 0.025, 4.0, 8);
  const plumbLaser = new THREE.Mesh(plumbGeom, plumbMat);
  plumbLaser.name = 'CoriolisPlumbLaser_NoCol';
  plumbLaser.position.copy(at(34.2, 270, 0));
  plumbLaser.quaternion.copy(qAt(270));
  root.add(plumbLaser);
  disposables.push(plumbGeom);

  // Metric floor drift markers (0.0 m .. -1.5 m) along anti-spinward target lane
  for (let i = 0; i <= 3; i++) {
    const markerDeg = 270 - i * 0.78;
    const mp = at(36.16, markerDeg, 1.9);
    const mq = qAt(markerDeg);
    k.box(i === 0 ? mats.accentCyan : mats.accentAmber, mp, new THREE.Vector3(0.55, 0.02, 0.08), mq);
    makeCanvasSign(
      root,
      [i === 0 ? '0.0 m' : `-${(i * 0.5).toFixed(1)} m`],
      localPt(36.14, markerDeg, 2.35, new THREE.Vector3(0, 0.02, 0)),
      mq.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI * 0.5)),
      0.85,
      0.28,
      i === 0 ? '#38b6ff' : '#ff9d2e',
      'rgba(10, 18, 30, 0.85)',
      '#eaf6ff',
      disposables,
    );
  }

  // Live Coriolis Lab Console + Interactive Spin & Lighting buttons (positioned cleanly clear of lounge chair)
  const labDeg = 274.5;
  const labZ = -5.8;
  const labQ = qAt(labDeg);
  k.box(mats.darkCharcoal, at(35.72, labDeg, labZ), new THREE.Vector3(1.6, 0.96, 0.7), labQ, 0.04);
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 256;
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    const sm = new THREE.MeshBasicMaterial({ map: t, side: THREE.DoubleSide });
    const sg = new THREE.PlaneGeometry(1.45, 0.72);
    const mesh = new THREE.Mesh(sg, sm);
    mesh.position.copy(localPt(35.72, labDeg, labZ, new THREE.Vector3(0, 0.92, 0.12)));
    mesh.quaternion.copy(labQ.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.22)));
    root.add(mesh);
    disposables.push(t, sm, sg);
    coriolisScreen = { c, t };
  }
  const labSpinBtn = makeBtn(
    'VonBraunSpinBtn',
    localPt(35.72, labDeg, labZ, new THREE.Vector3(-0.38, 0.52, -0.22)),
    labQ,
    mats.btnUpGlow,
  );
  buttonTargets.push({
    node: labSpinBtn,
    label: '[E] Cycle Station Spin Preset (Authentic / 1G / Lunar / 0G)',
    toast: () => `Station spin preset set to ${lastRpmLabel}`,
    callback: () => {
      lastRpmLabel = onCycleRpm();
    },
    maxDist: 4.5,
    minAlign: 0.18,
  });
  const labLightBtn = makeBtn(
    'VonBraunLightBtn',
    localPt(35.72, labDeg, labZ, new THREE.Vector3(0.38, 0.52, -0.22)),
    labQ,
    mats.accentAmber,
  );
  buttonTargets.push({
    node: labLightBtn,
    label: () => `[E] Station Lighting: ${lightNames[lightMode]} -> Next Mood`,
    toast: () => `Station lighting switched to ${lightNames[lightMode]}`,
    callback: () => {
      lightMode = ((lightMode + 1) % 3) as VonBraunLightMode;
      onLightModeChanged(lightMode);
    },
    maxDist: 4.5,
    minAlign: 0.18,
  });

  // --- SECTORS 06 & 12 (150° & 330°): 2001 Hilton Crew Lounges ---
  for (const deg of [150, 330]) {
    const q = qAt(deg);
    for (const sz of [-4.6, 4.6]) {
      // Woven crimson-bordered lounge rug (raised proud above r = 36.20 m floor)
      k.box(mats.crimsonFabric, at(36.175, deg, sz), new THREE.Vector3(3.8, 0.02, 6.2), q);
      k.box(mats.floorPorcelain, at(36.165, deg, sz), new THREE.Vector3(3.3, 0.016, 5.7), q);
      // Dedicated white pedestal side-table supporting coffee mug, tablet & bonsai
      k.cyl(mats.exteriorWhite, at(35.92, deg, sz), 0.10, 0.24, 0.54, 12, q);
      k.cyl(mats.bulkheadPlate, at(35.64, deg, sz), 0.44, 0.44, 0.04, 18, q);
      k.cyl(mats.exteriorWhite, localPt(35.62, deg, sz, new THREE.Vector3(0.20, 0.05, 0.14)), 0.045, 0.04, 0.10, 10, q);
      k.box(mats.consoleScreen, localPt(35.62, deg, sz, new THREE.Vector3(-0.18, 0.015, -0.10)), new THREE.Vector3(0.22, 0.015, 0.30), q);
      k.cyl(mats.warmWood, localPt(35.62, deg, sz, new THREE.Vector3(0.0, 0.035, -0.22)), 0.075, 0.065, 0.07, 10, q);
      k.ball(mats.plantGreen, localPt(35.62, deg, sz, new THREE.Vector3(0.0, 0.13, -0.22)), new THREE.Vector3(0.10, 0.085, 0.10), 8, 6, q);
    }
    // 2001 Picturephone comms booth
    const phonePos = at(35.55, deg + 5.5, -6.3);
    const phoneQ = qAt(deg + 5.5);
    k.box(mats.exteriorWhite, phonePos, new THREE.Vector3(1.1, 1.9, 0.65), phoneQ, 0.06);
    k.box(mats.consoleScreen, localPt(35.55, deg + 5.5, -6.3, new THREE.Vector3(0, 0.35, 0.34)), new THREE.Vector3(0.75, 0.5, 0.04), phoneQ);
    const pBtn = makeBtn(
      `Picturephone_${deg}`,
      localPt(35.55, deg + 5.5, -6.3, new THREE.Vector3(0, -0.1, 0.38)),
      phoneQ,
      mats.accentCyan,
    );
    buttonTargets.push({
      node: pBtn,
      label: '[E] Place Earth-Orbit Picturephone Call',
      toast: 'Picturephone Link: White Sands Ground Station · Signal 99.4% · Delay 11 ms',
      callback: () => {},
      maxDist: 4.5,
      minAlign: 0.18,
    });
  }

  // --- SECTOR 02 (30°): Chlorella Algae Life-Support + 96 Rising Bubbles ---
  const bubbleData: Array<{ deg: number; z: number; rBase: number; speed: number; phase: number; scale: number }> = [];
  const bubbleMatrices: THREE.Matrix4[] = [];
  const tmpMat = new THREE.Matrix4();
  const tmpQ = new THREE.Quaternion();
  for (const az of [-5, 0, 5]) {
    // Overhead brushed-steel nutrient manifold connecting bioreactors
    k.bar(mats.brushedSteel, at(32.8, 25, az), at(32.8, 35, az), 0.11, 8);
    k.cyl(mats.pipeBlue, at(34.5, 24.5, az), 0.14, 0.14, 3.2, 10, qAt(24.5));
    for (let i = 0; i < 32; i++) {
      const ang = rng.next() * Math.PI * 2;
      const deg = 30 + Math.cos(ang) * 0.4;
      const z = az + Math.sin(ang) * 0.3;
      const rBase = 35.6;
      const sc = rng.range(0.55, 1.25);
      bubbleData.push({ deg, z, rBase, speed: rng.range(0.45, 0.95), phase: rng.next() * 2.4, scale: sc });
      tmpMat.compose(at(rBase, deg, z), tmpQ, new THREE.Vector3(sc, sc, sc));
      bubbleMatrices.push(tmpMat.clone());
    }
  }
  const bGeom = new THREE.SphereGeometry(0.036, 6, 4);
  const bMat = new THREE.MeshStandardMaterial({
    color: '#b8ffd8',
    emissive: '#34ff92',
    emissiveIntensity: 1.2,
    roughness: 0.2,
  });
  const algaeBubbles = new THREE.InstancedMesh(bGeom, bMat, bubbleMatrices.length);
  algaeBubbles.name = 'AlgaeBubbles_NoCol';
  bubbleMatrices.forEach((m, i) => algaeBubbles.setMatrixAt(i, m));
  algaeBubbles.instanceMatrix.needsUpdate = true;
  root.add(algaeBubbles);
  disposables.push(bGeom, bMat);

  const algaeBtn = makeBtn(
    'AlgaeScrubberBtn',
    localPt(35.1, 30, -5.0, new THREE.Vector3(0, 0.2, -0.75)),
    qAt(30),
    mats.algaeGreen,
  );
  buttonTargets.push({
    node: algaeBtn,
    label: '[E] Inspect Chlorella O₂ Scrubber Telemetry',
    toast: 'Bioreactor Nominal: 21.2% O₂ · 0.04% CO₂ · 420 L/day potable condensate',
    callback: () => {},
    maxDist: 4.5,
    minAlign: 0.18,
  });

  // --- SECTOR 04 (90°): Command Bridge (Supporting Console Desk + 3 Live Screens + Elevated Holo-Ring) ---
  const bridgeQ = qAt(90);
  // Solid supporting console desk beneath the 3 screens and interactive Mercury Boiler button
  k.box(mats.darkCharcoal, at(35.72, 90, -5.2), new THREE.Vector3(3.8, 0.96, 0.78), bridgeQ, 0.05);
  k.box(mats.brushedSteel, at(35.22, 90, -5.2), new THREE.Vector3(3.9, 0.06, 0.86), bridgeQ, 0.02);
  const bridgeScreens: Array<{ c: HTMLCanvasElement; t: THREE.CanvasTexture }> = [];
  for (const sx of [-1.25, 0, 1.25]) {
    if (typeof document !== 'undefined') {
      const c = document.createElement('canvas');
      c.width = 320;
      c.height = 176;
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      const sm = new THREE.MeshBasicMaterial({ map: t, side: THREE.DoubleSide });
      const sg = new THREE.PlaneGeometry(1.12, 0.62);
      const mesh = new THREE.Mesh(sg, sm);
      mesh.position.copy(localPt(35.0, 90, -5.2, new THREE.Vector3(sx, 0.18, -0.22)));
      mesh.quaternion.copy(bridgeQ.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.18)));
      root.add(mesh);
      disposables.push(t, sm, sg);
      bridgeScreens.push({ c, t });
    }
  }
  const holoPivot = new THREE.Group();
  holoPivot.name = 'BridgeHoloRing_NoCol';
  holoPivot.position.copy(at(34.02, 90, 0));
  holoPivot.quaternion.copy(bridgeQ);
  root.add(holoPivot);
  const hk = new MeshKit(null);
  hk.torus(mats.accentCyan, new THREE.Vector3(0, 0, 0), 0.72, 0.025, 28, 6);
  hk.torus(mats.accentAmber, new THREE.Vector3(0, 0, 0), 0.46, 0.02, 22, 5, new THREE.Quaternion().setFromEuler(new THREE.Euler(0.9, 0.5, 0)));
  for (const hm of hk.commit(holoPivot, 'HoloRings')) disposables.push(hm.geometry);

  const boilerBtn = makeBtn(
    'MercuryBoilerBtn',
    localPt(35.15, 90, -5.2, new THREE.Vector3(0, 0.02, 0.25)),
    bridgeQ,
    mats.accentAmber,
  );
  buttonTargets.push({
    node: boilerBtn,
    label: '[E] Inspect Solar Mirror & Mercury Boiler (240 kW)',
    toast: 'Solar Concentrator Nominal: 240 kW gross · Steam Turbine 84% · Bus 440 VAC',
    callback: () => {},
    maxDist: 4.5,
    minAlign: 0.18,
  });

  // --- SECTOR 05 (120°): Optical Observatory ---
  const obsBtn = makeBtn(
    'VonBraunTelescopeBtn',
    localPt(35.2, 120, -4.5, new THREE.Vector3(0, 0.15, 0.35)),
    qAt(120),
    mats.accentCyan,
  );
  buttonTargets.push({
    node: obsBtn,
    label: '[E] Inspect 1952 Optical Earth Telescope',
    toast: '1,730 km Orbit · Earth Angular Dia: 103.7° · Period: 2h 00m · Cloud Cover 48%',
    callback: () => {},
    maxDist: 4.5,
    minAlign: 0.18,
  });
  makeCanvasSign(
    root,
    ['EARTH OBSERVATORY', 'ALT 1,730 KM · 103.7° DIA'],
    at(34.2, 120, -7.8),
    qAt(120),
    2.8,
    0.7,
    '#38b6ff',
    'rgba(10, 18, 30, 0.88)',
    '#d6f2ff',
    disposables,
  );

  // --- SECTOR 08 (210°): EVA & Logistics Airlock ---
  const evaQ = qAt(210);
  k.box(mats.darkCharcoal, at(34.8, 210, -7.75), new THREE.Vector3(2.4, 2.7, 0.3), evaQ);
  k.box(mats.ochrePad, at(34.8, 210, -7.62), new THREE.Vector3(2.05, 2.35, 0.18), evaQ);
  k.box(mats.exteriorWhite, at(34.8, 210, -7.54), new THREE.Vector3(1.75, 2.05, 0.16), evaQ);
  k.cyl(mats.glassWindow, at(34.6, 210, -7.45), 0.36, 0.36, 0.08, 16, evaQ.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI * 0.5)));
  // Stowed CTB cargo cases & O2 recharge tanks
  for (let i = 0; i < 3; i++) {
    k.box(i % 2 === 0 ? mats.ochrePad : mats.cushionBlue, at(35.85, 212 + i * 1.4, -6.2), new THREE.Vector3(0.75, 0.62, 0.92), qAt(212 + i * 1.4), 0.05);
  }
  const evaBtn = makeBtn(
    'VonBraunEvaBtn',
    localPt(34.8, 210, -7.2, new THREE.Vector3(1.25, 0, 0)),
    evaQ,
    mats.btnUpGlow,
  );
  buttonTargets.push({
    node: evaBtn,
    label: '[E] Inspect EVA Airlock Pressure (0.50 atm He/O₂)',
    toast: 'EVA Airlock Sealed · Cabin 50.7 kPa He/O₂ · Outer Vacuum 10⁻⁹ Pa · Suits Ready',
    callback: () => {},
    maxDist: 4.5,
    minAlign: 0.18,
  });

  // --- SECTOR 11 (300°): Comms & Mainframes (Animated Pulsing LED Bars) ---
  const mainframeMat = new THREE.MeshStandardMaterial({
    color: '#38b6ff',
    emissive: '#38b6ff',
    emissiveIntensity: 1.35,
    roughness: 0.25,
  });
  disposables.push(mainframeMat);
  for (let i = 0; i < 4; i++) {
    k.box(mainframeMat, at(34.7, 297 + i * 2, -7.45), new THREE.Vector3(0.18, 1.4, 0.06), qAt(297 + i * 2));
  }
  const commsBtn = makeBtn(
    'VonBraunCommsBtn',
    localPt(35.1, 300, -6.8, new THREE.Vector3(0, 0.2, 0.35)),
    qAt(300),
    mats.accentCyan,
  );
  buttonTargets.push({
    node: commsBtn,
    label: '[E] Ping Earth Ground Tracking Network',
    toast: 'Telemetry Ping: White Sands 11 ms · Ascension 28 ms · Guam 41 ms · 100% Lock',
    callback: () => {},
    maxDist: 4.5,
    minAlign: 0.18,
  });

  // --- SECTORS 01 & 07 (0° & 180°): Spoke Elevator Lobby Chevrons & Placards ---
  for (const [deg, name] of [[0, 'SPOKE EAST · HUB 0g'], [180, 'SPOKE WEST · HUB 0g']] as const) {
    makeCanvasSign(
      root,
      [name, 'DECK A (0.36g) ↔ DECK B ↔ HUB (0.00g)'],
      at(33.2, deg, -4.8),
      qAt(deg),
      3.8,
      0.86,
      '#22e89c',
      'rgba(12, 22, 34, 0.90)',
      '#eaf6ff',
      disposables,
    );
    k.box(mats.btnUpGlow, at(36.17, deg, -1.6), new THREE.Vector3(0.12, 0.02, 2.0), qAt(deg));
  }

  // --- CENTRAL ZERO-G HUB (r < 6.5 m): Zero-G Placard ---
  makeCanvasSign(
    root,
    ['CENTRAL HUB · 0.00g', '6-DOF THRUST: WASD · SPACE · CTRL · Q/E'],
    new THREE.Vector3(0, 4.2, -3.8),
    new THREE.Quaternion(),
    4.2,
    0.92,
    '#38b6ff',
    'rgba(8, 16, 28, 0.88)',
    '#d8f4ff',
    disposables,
  );

  for (const m of k.commit(root, 'VonBraunDecor')) disposables.push(m.geometry);

  let screenTimer = 0;
  const drawScreens = (rpm: number, omega: number, deckAG: number, deckBG: number) => {
    // Expected 4.0 m Coriolis drop drift approximation: dx ≈ (2/3) * omega * sqrt(2*h^3 / g)
    const gA = Math.max(0.1, deckAG * 9.80665);
    const tFlight = Math.sqrt((2 * 4.0) / gA);
    const driftCm = (2 / 3) * omega * 4.0 * tFlight * 100;

    if (coriolisScreen) {
      const ctx = coriolisScreen.c.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#091422';
        ctx.fillRect(0, 0, 512, 256);
        ctx.strokeStyle = '#38b6ff';
        ctx.lineWidth = 6;
        ctx.strokeRect(5, 5, 502, 246);
        ctx.fillStyle = '#7de6ff';
        ctx.font = 'bold 26px system-ui, sans-serif';
        ctx.fillText('CORIOLIS DROP LAB · SECTOR 10', 26, 44);
        ctx.fillStyle = '#f2fbff';
        ctx.font = 'bold 38px ui-monospace, Consolas, monospace';
        ctx.fillText(`${rpm.toFixed(2)} RPM  (${omega.toFixed(3)} rad/s)`, 26, 102);
        ctx.fillStyle = '#48ffbe';
        ctx.font = '600 24px ui-monospace, Consolas, monospace';
        ctx.fillText(`Deck A: ${deckAG.toFixed(3)}g  ·  Deck B: ${deckBG.toFixed(3)}g`, 24, 158);
        ctx.fillStyle = '#ffbe68';
        ctx.fillText(`4.0 m Drift: -${driftCm.toFixed(1)} cm (${tFlight.toFixed(2)} s)`, 24, 208);
        coriolisScreen.t.needsUpdate = true;
      }
    }

    if (bridgeScreens.length >= 3) {
      const texts = [
        { title: 'WHEEL ATTITUDE', line1: `${rpm.toFixed(2)} RPM`, line2: `Deck A ${deckAG.toFixed(3)}g`, col: '#38b6ff' },
        { title: 'SOLAR / MERCURY', line1: '240 kW BUS', line2: 'Turbine 84% · OK', col: '#ffbe68' },
        { title: 'ORBITAL TRACK', line1: 'ALT 1,730 km', line2: 'Earth Dia 103.7°', col: '#48ffbe' },
      ];
      bridgeScreens.forEach((sc, idx) => {
        const ctx = sc.c.getContext('2d');
        if (!ctx) return;
        const cfg = texts[idx];
        ctx.fillStyle = '#08121f';
        ctx.fillRect(0, 0, 320, 176);
        ctx.strokeStyle = cfg.col;
        ctx.lineWidth = 5;
        ctx.strokeRect(4, 4, 312, 168);
        ctx.fillStyle = cfg.col;
        ctx.font = 'bold 20px system-ui, sans-serif';
        ctx.fillText(cfg.title, 20, 38);
        ctx.fillStyle = '#f2fbff';
        ctx.font = 'bold 34px ui-monospace, Consolas, monospace';
        ctx.fillText(cfg.line1, 20, 96);
        ctx.fillStyle = '#b4d8f0';
        ctx.font = '600 22px system-ui, sans-serif';
        ctx.fillText(cfg.line2, 20, 142);
        sc.t.needsUpdate = true;
      });
    }
  };
  drawScreens(3.0, 0.314159, 0.364, 0.324);

  const rig: VonBraunDecorRig = {
    get lightMode() {
      return lightMode;
    },
    lightLabel() {
      return lightNames[lightMode];
    },
    update(timeSec, dt, rpm, omega, deckAG, deckBG) {
      holoPivot.rotation.y += dt * 0.65;
      plumbMat.opacity = 0.28 + Math.sin(timeSec * 2.8) * 0.16;
      mainframeMat.emissiveIntensity = 0.9 + Math.pow(0.5 + 0.5 * Math.sin(timeSec * 3.5), 2) * 1.1;

      for (let i = 0; i < bubbleData.length; i++) {
        const b = bubbleData[i];
        const r = b.rBase - ((timeSec * b.speed + b.phase) % 2.4);
        tmpMat.compose(at(r, b.deg, b.z), tmpQ, new THREE.Vector3(b.scale, b.scale, b.scale));
        algaeBubbles.setMatrixAt(i, tmpMat);
      }
      algaeBubbles.instanceMatrix.needsUpdate = true;

      screenTimer += dt;
      if (screenTimer >= 0.25) {
        screenTimer = 0;
        drawScreens(rpm, omega, deckAG, deckBG);
      }
    },
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };

  return rig;
}
