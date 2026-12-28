import * as THREE from 'three';
import { MeshKit } from '../../core/meshKit';
import { NoiseField, SeededRng } from '../../core/noise';
import type { MaterialLibrary } from '../../world/materials';

export const TRACK_RADIUS = 300.0;
export const TRACK_CENTER_Y = -12.0;
export const TUNNEL_RADIUS = 7.4;
export const DOME_HALF_SPAN = TUNNEL_RADIUS;
export const DOME_BASE_Y = TRACK_CENTER_Y - 1.5;
export const DOME_HEIGHT = TUNNEL_RADIUS + 1.5;
export const FLOOR_Y = -18.0;
export const SHELF_Y = 0.5;

export interface MarsCraterRig {
  commsDish: THREE.Object3D;
  beaconMat: THREE.MeshStandardMaterial;
  patrolRover: THREE.Group;
  dustPoints: THREE.Points;
  dustBasePos: Float32Array;
  setXRay(enabled: boolean): void;
  isXRay(): boolean;
  dispose(): void;
}

function frameBasis(angle: number, bankRad: number): THREE.Matrix4 {
  const uR = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle));
  const uY = new THREE.Vector3(0, 1, 0);
  const fwd = new THREE.Vector3(Math.sin(angle), 0, -Math.cos(angle));
  const right = uR.clone().multiplyScalar(Math.cos(bankRad)).addScaledVector(uY, Math.sin(bankRad)).normalize();
  const up = uR.clone().multiplyScalar(-Math.sin(bankRad)).addScaledVector(uY, Math.cos(bankRad)).normalize();
  return new THREE.Matrix4().makeBasis(right, up, fwd.negate());
}

function ringBasis(angle: number): THREE.Matrix4 {
  const uR = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle));
  const fwd = new THREE.Vector3(Math.sin(angle), 0, -Math.cos(angle));
  return new THREE.Matrix4().makeBasis(uR, new THREE.Vector3(0, 1, 0), fwd.negate());
}

function terrainHeight(r: number, theta: number): number {
  const n1 = Math.sin(theta * 5 + r * 0.015) * Math.cos(theta * 3 - r * 0.011);
  const n2 = Math.sin(theta * 13 + r * 0.045) * 0.5 + Math.cos(theta * 9 - r * 0.032) * 0.5;
  const n3 = Math.sin(theta * 23 + r * 0.08) * 0.35;

  if (r <= 165) {
    return FLOOR_Y + n1 * 0.45 + n2 * 0.2;
  } else if (r <= 265) {
    const t = (r - 165) / 100;
    const smoothT = t * t * (3 - 2 * t);
    const slopeNoise = (n1 * 1.1 + n2 * 0.5) * Math.sin(t * Math.PI);
    return FLOOR_Y + (SHELF_Y - FLOOR_Y) * smoothT + slopeNoise;
  } else if (r <= 340) {
    // Natural flat Martian surface terrace around y ≈ +0.5 m strictly above the buried y = -3.9 m tunnel vault crown
    return SHELF_Y + n1 * 0.18 + n2 * 0.12;
  } else if (r <= 440) {
    const t = (r - 340) / 100;
    const peak = Math.sin(t * Math.PI);
    return SHELF_Y + (1.8 - SHELF_Y) * t + peak * (12.0 + n1 * 3.8 + n2 * 1.8);
  } else {
    const t = THREE.MathUtils.clamp((r - 440) / 1360, 0, 1);
    const plains = 1.8 + Math.sin(r * 0.008 + theta * 2) * 5.5 + n1 * 6.5 + n2 * 3.5;
    const ridge = t * t * (48 + Math.sin(theta * 7 + 0.4) * 26 + Math.cos(theta * 11 - 0.8) * 16 + n3 * 12);
    return plains + ridge;
  }
}

function terrainColor(r: number, y: number): THREE.Color {
  const basin = new THREE.Color(0.68, 0.36, 0.22);
  const wall = new THREE.Color(0.46, 0.24, 0.16);
  const rim = new THREE.Color(0.75, 0.43, 0.27);
  const plains = new THREE.Color(0.64, 0.34, 0.21);
  if (r < 165) return basin;
  if (r < 265) return basin.clone().lerp(wall, Math.sin(((r - 165) / 100) * Math.PI) * 0.85);
  if (r < 340) return new THREE.Color(0.56, 0.31, 0.21);
  if (r < 440) return wall.clone().lerp(rim, THREE.MathUtils.clamp((y + 4) / 18, 0, 1));
  return plains.clone().lerp(new THREE.Color(0.55, 0.3, 0.19), THREE.MathUtils.clamp((r - 440) / 1200, 0, 1));
}

function tunnelArchPt(t: number, radialOffset: number): THREE.Vector2 {
  const ang = Math.PI * (1 - t);
  const r = TUNNEL_RADIUS + radialOffset;
  return new THREE.Vector2(
    r * Math.cos(ang),
    r * Math.sin(ang),
  );
}

function extrudeProfile(
  segs: number,
  profilePts: THREE.Vector2[],
  bankRad: number,
  closed = true,
): THREE.BufferGeometry {
  const verts: number[] = [];
  const uvs: number[] = [];
  const np = profilePts.length;
  const edgeCount = closed ? np : np - 1;
  const v00 = new THREE.Vector3();
  const v01 = new THREE.Vector3();
  const v10 = new THREE.Vector3();
  const v11 = new THREE.Vector3();
  const x0 = new THREE.Vector3();
  const y0 = new THREE.Vector3();
  const z0 = new THREE.Vector3();
  const x1 = new THREE.Vector3();
  const y1 = new THREE.Vector3();
  const z1 = new THREE.Vector3();

  for (let si = 0; si < segs; si++) {
    const a0 = (si * Math.PI * 2) / segs;
    const a1 = ((si + 1) * Math.PI * 2) / segs;
    const c0 = new THREE.Vector3(Math.cos(a0) * TRACK_RADIUS, TRACK_CENTER_Y, Math.sin(a0) * TRACK_RADIUS);
    const c1 = new THREE.Vector3(Math.cos(a1) * TRACK_RADIUS, TRACK_CENTER_Y, Math.sin(a1) * TRACK_RADIUS);
    frameBasis(a0, bankRad).extractBasis(x0, y0, z0);
    frameBasis(a1, bankRad).extractBasis(x1, y1, z1);

    for (let pi = 0; pi < edgeCount; pi++) {
      const pa = profilePts[pi];
      const pb = profilePts[(pi + 1) % np];
      v00.copy(c0).addScaledVector(x0, pa.x).addScaledVector(y0, pa.y);
      v01.copy(c0).addScaledVector(x0, pb.x).addScaledVector(y0, pb.y);
      v10.copy(c1).addScaledVector(x1, pa.x).addScaledVector(y1, pa.y);
      v11.copy(c1).addScaledVector(x1, pb.x).addScaledVector(y1, pb.y);

      verts.push(v00.x, v00.y, v00.z, v01.x, v01.y, v01.z, v11.x, v11.y, v11.z);
      verts.push(v00.x, v00.y, v00.z, v11.x, v11.y, v11.z, v10.x, v10.y, v10.z);
      uvs.push(si * 0.5, pi, si * 0.5, pi + 1, (si + 1) * 0.5, pi + 1);
      uvs.push(si * 0.5, pi, (si + 1) * 0.5, pi + 1, (si + 1) * 0.5, pi);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.computeVertexNormals();
  return g;
}

function addTrussBox(
  verts: number[],
  p0: THREE.Vector3,
  p1: THREE.Vector3,
  thickness: number,
  depth: number,
): void {
  const dir = p1.clone().sub(p0);
  const len = dir.length();
  if (len < 0.01) return;
  const zAxis = dir.divideScalar(len);
  const refUp = Math.abs(zAxis.z) > 0.92 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
  const xAxis = new THREE.Vector3().crossVectors(refUp, zAxis).normalize();
  const yAxis = new THREE.Vector3().crossVectors(zAxis, xAxis).normalize();
  const hw = thickness * 0.5;
  const hd = depth * 0.5;

  const mkRing = (p: THREE.Vector3) => [
    p.clone().addScaledVector(xAxis, -hw).addScaledVector(yAxis, -hd),
    p.clone().addScaledVector(xAxis, hw).addScaledVector(yAxis, -hd),
    p.clone().addScaledVector(xAxis, hw).addScaledVector(yAxis, hd),
    p.clone().addScaledVector(xAxis, -hw).addScaledVector(yAxis, hd),
  ];
  const c0 = mkRing(p0);
  const c1 = mkRing(p1);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    verts.push(c0[i].x, c0[i].y, c0[i].z, c0[j].x, c0[j].y, c0[j].z, c1[j].x, c1[j].y, c1[j].z);
    verts.push(c0[i].x, c0[i].y, c0[i].z, c1[j].x, c1[j].y, c1[j].z, c1[i].x, c1[i].y, c1[i].z);
  }
}

function rockGeom(seed: number): THREE.BufferGeometry {
  const noise = new NoiseField(seed, 1.15, 3);
  const segs = 10;
  const rings = 6;
  const verts: number[] = [];
  const pt = (s: number, r: number) => {
    const a = ((s % segs) * Math.PI * 2) / segs;
    const f = -Math.PI * 0.5 + (r * Math.PI) / rings;
    const d = new THREE.Vector3(Math.cos(f) * Math.cos(a), Math.sin(f), Math.cos(f) * Math.sin(a));
    const v = d.clone().multiplyScalar(1 + noise.noise3D(d.x, d.y, d.z) * 0.65);
    v.y = Math.max(v.y * 0.65, -0.35);
    return v;
  };
  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < segs; s++) {
      const q = [pt(s, r), pt(s + 1, r), pt(s + 1, r + 1), pt(s, r + 1)];
      for (const k of [0, 1, 2, 0, 2, 3]) verts.push(q[k].x, q[k].y, q[k].z);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  g.computeVertexNormals();
  return g;
}

export function buildMarsCraterWorld(
  root: THREE.Group,
  mats: MaterialLibrary,
  bankRad: number,
): MarsCraterRig {
  const disposables: Array<{ dispose(): void }> = [];
  const rng = new SeededRng(20261227);

  // 1. 600 m Crater Terrain
  const radii = [
    0, 18, 38, 62, 88, 116, 145, 170, 186, 202, 218, 234, 250, 265, 278,
    286, 294, 300, 306, 314, 322, 340, 360, 385, 410, 430,
    490, 560, 650, 760, 890, 1040, 1210, 1400, 1600, 1820,
  ];
  const tSegs = 120;
  const tVerts: number[] = [];
  const tColors: number[] = [];
  const tUvs: number[] = [];
  for (let ri = 0; ri < radii.length - 1; ri++) {
    const r0 = radii[ri];
    const r1 = radii[ri + 1];
    for (let si = 0; si < tSegs; si++) {
      const a0 = (si * Math.PI * 2) / tSegs;
      const a1 = ((si + 1) * Math.PI * 2) / tSegs;
      const p00 = new THREE.Vector3(Math.cos(a0) * r0, terrainHeight(r0, a0), Math.sin(a0) * r0);
      const p10 = new THREE.Vector3(Math.cos(a1) * r0, terrainHeight(r0, a1), Math.sin(a1) * r0);
      const p01 = new THREE.Vector3(Math.cos(a0) * r1, terrainHeight(r1, a0), Math.sin(a0) * r1);
      const p11 = new THREE.Vector3(Math.cos(a1) * r1, terrainHeight(r1, a1), Math.sin(a1) * r1);
      const c00 = terrainColor(r0, p00.y);
      const c10 = terrainColor(r0, p10.y);
      const c01 = terrainColor(r1, p01.y);
      const c11 = terrainColor(r1, p11.y);
      const pushV = (p: THREE.Vector3, c: THREE.Color) => {
        tVerts.push(p.x, p.y, p.z);
        tColors.push(c.r, c.g, c.b);
        tUvs.push(p.x * 0.04, p.z * 0.04);
      };
      pushV(p00, c00); pushV(p01, c01); pushV(p11, c11);
      pushV(p00, c00); pushV(p11, c11); pushV(p10, c10);
    }
  }
  const tGeom = new THREE.BufferGeometry();
  tGeom.setAttribute('position', new THREE.Float32BufferAttribute(tVerts, 3));
  tGeom.setAttribute('color', new THREE.Float32BufferAttribute(tColors, 3));
  tGeom.setAttribute('uv', new THREE.Float32BufferAttribute(tUvs, 2));
  tGeom.computeVertexNormals();
  const terrainMat = mats.marsRegolith.clone();
  terrainMat.side = THREE.DoubleSide;
  const terrainMesh = new THREE.Mesh(tGeom, terrainMat);
  terrainMesh.name = 'CraterTerrain_NoCol';
  terrainMesh.receiveShadow = true;
  terrainMesh.renderOrder = 2;
  root.add(terrainMesh);
  disposables.push(tGeom, terrainMat);

  // 2. Sculpted Martian Boulders (noise-displaced instanced rocks)
  const rockMat = new THREE.MeshStandardMaterial({ color: '#73402b', roughness: 0.94, metalness: 0.02, side: THREE.DoubleSide });
  disposables.push(rockMat);
  for (let v = 0; v < 3; v++) {
    const rg = rockGeom(101 + v * 17);
    const count = 45;
    const im = new THREE.InstancedMesh(rg, rockMat, count);
    im.name = `CraterBoulders${v}_NoCol`;
    for (let i = 0; i < count; i++) {
      const a = rng.next() * Math.PI * 2;
      const r = i < 28 ? rng.range(115, 265) : rng.range(330, 420);
      const y = terrainHeight(r, a);
      const s = rng.range(0.85, 3.8);
      const mat4 = new THREE.Matrix4().compose(
        new THREE.Vector3(Math.cos(a) * r, y + s * 0.16, Math.sin(a) * r),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rng.next() * Math.PI * 2),
        new THREE.Vector3(s * rng.range(0.9, 1.5), s * rng.range(0.6, 1.0), s),
      );
      im.setMatrixAt(i, mat4);
    }
    im.instanceMatrix.needsUpdate = true;
    root.add(im);
    disposables.push(rg);
  }

  // 3. Banked 67.70° Superconducting Maglev Guideway
  const gSegs = 180;
  const bedGeom = extrudeProfile(gSegs, [
    new THREE.Vector2(-4.8, -1.32),
    new THREE.Vector2(4.8, -1.32),
    new THREE.Vector2(4.5, -2.18),
    new THREE.Vector2(-4.5, -2.18),
  ], bankRad);
  const bedMesh = new THREE.Mesh(bedGeom, mats.maglevConcrete);
  bedMesh.name = 'MaglevViaductBed_NoCol';
  root.add(bedMesh);
  disposables.push(bedGeom);

  for (const side of [-1, 1]) {
    const cx = side * 2.85;
    const rGeom = extrudeProfile(gSegs, [
      new THREE.Vector2(cx - 0.32, -1.16),
      new THREE.Vector2(cx + 0.32, -1.16),
      new THREE.Vector2(cx + 0.32, -1.34),
      new THREE.Vector2(cx - 0.32, -1.34),
    ], bankRad);
    const rMesh = new THREE.Mesh(rGeom, mats.silverTrim);
    root.add(rMesh);
    disposables.push(rGeom);

    const lipX = cx + side * 0.24;
    const lGeom = extrudeProfile(gSegs, [
      new THREE.Vector2(lipX - 0.14, -1.04),
      new THREE.Vector2(lipX + 0.14, -1.04),
      new THREE.Vector2(lipX + 0.14, -1.18),
      new THREE.Vector2(lipX - 0.14, -1.18),
    ], bankRad);
    const lMesh = new THREE.Mesh(lGeom, mats.domeSteel);
    root.add(lMesh);
    disposables.push(lGeom);
  }

  const keelGeom = extrudeProfile(gSegs, [
    new THREE.Vector2(-0.36, -1.18),
    new THREE.Vector2(0.36, -1.18),
    new THREE.Vector2(0.42, -1.34),
    new THREE.Vector2(-0.42, -1.34),
  ], bankRad);
  root.add(new THREE.Mesh(keelGeom, mats.domeSteel));
  disposables.push(keelGeom);

  // 360 LSM copper-winding stator coils
  const coilGeom = new THREE.BoxGeometry(1.55, 0.16, 2.35);
  const coilIm = new THREE.InstancedMesh(coilGeom, mats.maglevCopper, 360);
  const bx = new THREE.Vector3();
  const by = new THREE.Vector3();
  const bz = new THREE.Vector3();
  for (let i = 0; i < 360; i++) {
    const a = (i * Math.PI * 2) / 360;
    const m = frameBasis(a, bankRad);
    m.extractBasis(bx, by, bz);
    const pos = new THREE.Vector3(Math.cos(a) * TRACK_RADIUS, TRACK_CENTER_Y, Math.sin(a) * TRACK_RADIUS).addScaledVector(by, -1.24);
    m.setPosition(pos);
    coilIm.setMatrixAt(i, m);
  }
  coilIm.instanceMatrix.needsUpdate = true;
  root.add(coilIm);
  disposables.push(coilGeom);

  // 180 viaduct piers flush under viaduct underside inside the buried tunnel invert
  const pierGeom = new THREE.BoxGeometry(1.8, 5.2, 1.2);
  const pierIm = new THREE.InstancedMesh(pierGeom, mats.domeSteel, 180);
  for (let i = 0; i < 180; i++) {
    const a = (i * Math.PI * 2) / 180;
    const m = ringBasis(a);
    m.setPosition(Math.cos(a) * (TRACK_RADIUS + 2.02), TRACK_CENTER_Y - 3.8, Math.sin(a) * (TRACK_RADIUS + 2.02));
    pierIm.setMatrixAt(i, m);
  }
  pierIm.instanceMatrix.needsUpdate = true;
  root.add(pierIm);
  disposables.push(pierGeom);

  // 4. Underground Radiation-Shielded Bored Concrete Tunnel Vault (strictly below y = 0!)
  // Inner radius 7.4 m (crown y = -4.6 m, outer concrete crown y = -3.9 m, invert y = -18.5 m).
  // Buried under ~4.5 m of flat Martian regolith (surface y ≈ +0.5 m, 0.08 mSv/day).
  const tunnelMat = mats.maglevConcrete.clone();
  tunnelMat.side = THREE.DoubleSide;
  const tunnelWireMat = new THREE.MeshBasicMaterial({
    color: '#2ad4ff',
    wireframe: true,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
  });
  disposables.push(tunnelMat, tunnelWireMat);

  const vaultPts: THREE.Vector2[] = [];
  for (let ai = 0; ai <= 14; ai++) vaultPts.push(tunnelArchPt(ai / 14, 0.0));
  const vaultGeom = extrudeProfile(gSegs, vaultPts, 0, false);
  const vaultMesh = new THREE.Mesh(vaultGeom, tunnelMat);
  vaultMesh.name = 'TunnelVault_NoCol';
  vaultMesh.renderOrder = 1;
  root.add(vaultMesh);
  const vaultWire = new THREE.Mesh(vaultGeom, tunnelWireMat);
  vaultWire.name = 'TunnelVaultWire_NoCol';
  vaultWire.visible = false;
  root.add(vaultWire);
  disposables.push(vaultGeom);

  // Tunnel invert floor liner (at y = TRACK_CENTER_Y - 6.5 = -18.5 m)
  const invertGeom = extrudeProfile(gSegs, [
    new THREE.Vector2(-TUNNEL_RADIUS, -6.5),
    new THREE.Vector2(TUNNEL_RADIUS, -6.5),
    new THREE.Vector2(TUNNEL_RADIUS, -7.1),
    new THREE.Vector2(-TUNNEL_RADIUS, -7.1),
  ], 0);
  const invertMesh = new THREE.Mesh(invertGeom, tunnelMat);
  invertMesh.name = 'TunnelInvert_NoCol';
  root.add(invertMesh);
  disposables.push(invertGeom);

  // 180 internal concrete structural stiffening ribs + overhead tunnel light strips
  const ribVerts: number[] = [];
  const steps = 12;
  for (let i = 0; i < steps; i++) {
    const t0 = i / steps;
    const t1 = (i + 1) / steps;
    const a0 = tunnelArchPt(t0, -0.25);
    const a1 = tunnelArchPt(t1, -0.25);
    addTrussBox(ribVerts, new THREE.Vector3(a0.x, a0.y, 0), new THREE.Vector3(a1.x, a1.y, 0), 0.45, 0.58);
  }
  const ribGeom = new THREE.BufferGeometry();
  ribGeom.setAttribute('position', new THREE.Float32BufferAttribute(ribVerts, 3));
  ribGeom.computeVertexNormals();
  const ribIm = new THREE.InstancedMesh(ribGeom, tunnelMat, gSegs);
  for (let i = 0; i < gSegs; i++) {
    const a = (i * Math.PI * 2) / gSegs;
    const m = ringBasis(a);
    m.setPosition(Math.cos(a) * TRACK_RADIUS, TRACK_CENTER_Y, Math.sin(a) * TRACK_RADIUS);
    ribIm.setMatrixAt(i, m);
  }
  ribIm.instanceMatrix.needsUpdate = true;
  root.add(ribIm);
  disposables.push(ribGeom);

  // Continuous overhead cool-white tunnel LED strip mounted along inner vault crown
  const stripPt = tunnelArchPt(0.5, -0.55);
  const stripGeom = extrudeProfile(gSegs, [
    new THREE.Vector2(stripPt.x - 0.30, stripPt.y - 0.08),
    new THREE.Vector2(stripPt.x + 0.30, stripPt.y - 0.08),
    new THREE.Vector2(stripPt.x + 0.30, stripPt.y + 0.08),
    new THREE.Vector2(stripPt.x - 0.30, stripPt.y + 0.08),
  ], 0);
  const stripMesh = new THREE.Mesh(stripGeom, mats.lightCool);
  stripMesh.name = 'TunnelLEDStrip_NoCol';
  root.add(stripMesh);
  disposables.push(stripGeom);

  // Tunnel lower sidewall retaining liners (y = -6.5 .. 0.2 relative to TRACK_CENTER_Y)
  for (const side of [-1, 1]) {
    const wx = side * (TUNNEL_RADIUS - 0.32);
    const wg = extrudeProfile(gSegs, [
      new THREE.Vector2(wx - 0.45, -6.6),
      new THREE.Vector2(wx + 0.45, -6.6),
      new THREE.Vector2(wx + 0.45, 0.3),
      new THREE.Vector2(wx - 0.45, 0.3),
    ], 0);
    root.add(new THREE.Mesh(wg, tunnelMat));
    disposables.push(wg);
  }

  // Distance chevron markers every 30° (157 m) inside the tunnel
  const chevronGeom = new THREE.BoxGeometry(0.35, 2.2, 0.30);
  const chevronIm = new THREE.InstancedMesh(chevronGeom, mats.accentAmber, 12);
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI * 2) / 12;
    const m = ringBasis(a);
    m.setPosition(Math.cos(a) * (TRACK_RADIUS - (TUNNEL_RADIUS - 0.95)), TRACK_CENTER_Y + 0.8, Math.sin(a) * (TRACK_RADIUS - (TUNNEL_RADIUS - 0.95)));
    chevronIm.setMatrixAt(i, m);
  }
  chevronIm.instanceMatrix.needsUpdate = true;
  root.add(chevronIm);
  disposables.push(chevronGeom);

  // 12 compact Surface Radiation-Monitoring Pylons & Thermal Exhaust Vents at ground level (y ≈ +0.5 m)
  const ventGeom = new THREE.BoxGeometry(2.8, 3.6, 5.4);
  const ventIm = new THREE.InstancedMesh(ventGeom, mats.brushedSteel, 12);
  const radCapGeom = new THREE.CylinderGeometry(0.45, 0.45, 1.4, 10);
  const radCapIm = new THREE.InstancedMesh(radCapGeom, mats.accentCyan, 12);
  for (let i = 0; i < 12; i++) {
    const a = ((i + 0.5) * Math.PI * 2) / 12;
    const vy = terrainHeight(TRACK_RADIUS, a);
    const m = ringBasis(a);
    m.setPosition(Math.cos(a) * TRACK_RADIUS, vy + 1.4, Math.sin(a) * TRACK_RADIUS);
    ventIm.setMatrixAt(i, m);
    const mc = ringBasis(a);
    mc.setPosition(Math.cos(a) * TRACK_RADIUS, vy + 3.6, Math.sin(a) * TRACK_RADIUS);
    radCapIm.setMatrixAt(i, mc);
  }
  ventIm.instanceMatrix.needsUpdate = true;
  radCapIm.instanceMatrix.needsUpdate = true;
  root.add(ventIm, radCapIm);
  disposables.push(ventGeom, radCapGeom);

  // 5. Central Martian Base (batched with MeshKit)
  const base = new THREE.Group();
  base.name = 'CentralMartianBase';
  root.add(base);
  const bk = new MeshKit(null);

  const addGeoDome = (radius: number, center: THREE.Vector3) => {
    const sg = new THREE.SphereGeometry(radius, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.5);
    const sh = new THREE.Mesh(sg, mats.exteriorWhite);
    sh.position.copy(center);
    sh.castShadow = true;
    sh.receiveShadow = true;
    base.add(sh);
    disposables.push(sg);
    bk.cyl(mats.maglevConcrete, center.clone().add(new THREE.Vector3(0, 0.4, 0)), radius * 1.07, radius * 1.03, 1.4, 20);
    bk.cyl(mats.lightWarm, center.clone().add(new THREE.Vector3(0, 2.2, 0)), radius * 1.005, radius * 1.005, 1.25, 20);
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 6;
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI * 0.5, a, 0));
      bk.torus(mats.domeSteel, center, radius + 0.06, 0.18, 24, 5, q);
    }
  };
  const pHub = new THREE.Vector3(0, FLOOR_Y, 0);
  const pWest = new THREE.Vector3(-28, FLOOR_Y, 14);
  const pEast = new THREE.Vector3(26, FLOOR_Y, -16);
  addGeoDome(13, pHub);
  addGeoDome(8.5, pWest);
  addGeoDome(8.5, pEast);
  bk.bar(mats.exteriorWhite, pHub.clone().add(new THREE.Vector3(0, 2, 0)), pWest.clone().add(new THREE.Vector3(0, 2, 0)), 1.9, 14);
  bk.bar(mats.exteriorWhite, pHub.clone().add(new THREE.Vector3(0, 2, 0)), pEast.clone().add(new THREE.Vector3(0, 2, 0)), 1.9, 14);

  // Roads
  bk.box(mats.maglevConcrete, new THREE.Vector3(6, FLOOR_Y + 0.15, 44), new THREE.Vector3(11, 0.35, 92));
  bk.box(mats.maglevConcrete, new THREE.Vector3(28, FLOOR_Y + 0.15, -32), new THREE.Vector3(58, 0.35, 7), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.42));

  // 56-panel solar farm (instanced)
  const spGeom = new THREE.BoxGeometry(6.8, 0.14, 3.8);
  const spIm = new THREE.InstancedMesh(spGeom, mats.solarPanel, 56);
  const postGeom = new THREE.CylinderGeometry(0.22, 0.28, 2.6, 8);
  const postIm = new THREE.InstancedMesh(postGeom, mats.domeSteelLight, 56);
  const tiltQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(THREE.MathUtils.degToRad(28), THREE.MathUtils.degToRad(-18), 0));
  let sIdx = 0;
  for (let rx = 0; rx < 4; rx++) {
    for (let rz = 0; rz < 8; rz++) {
      const px = -96 + rx * 14;
      const pz = -46 + rz * 12;
      spIm.setMatrixAt(sIdx, new THREE.Matrix4().compose(new THREE.Vector3(px, FLOOR_Y + 2.5, pz), tiltQ, new THREE.Vector3(1, 1, 1)));
      postIm.setMatrixAt(sIdx, new THREE.Matrix4().makeTranslation(px, FLOOR_Y + 1.2, pz));
      sIdx++;
    }
  }
  for (let rx = 0; rx < 4; rx++) {
    for (let rz = 0; rz < 6; rz++) {
      const px = 42 + rx * 14;
      const pz = 16 + rz * 11.5;
      spIm.setMatrixAt(sIdx, new THREE.Matrix4().compose(new THREE.Vector3(px, FLOOR_Y + 2.5, pz), tiltQ, new THREE.Vector3(1, 1, 1)));
      postIm.setMatrixAt(sIdx, new THREE.Matrix4().makeTranslation(px, FLOOR_Y + 1.2, pz));
      sIdx++;
    }
  }
  spIm.instanceMatrix.needsUpdate = true;
  postIm.instanceMatrix.needsUpdate = true;
  base.add(spIm, postIm);
  disposables.push(spGeom, postGeom);

  // ISRU Sabatier Plant & Cryogenic Tank Farm
  const isruOrigin = new THREE.Vector3(52, FLOOR_Y, -44);
  bk.box(mats.maglevConcrete, isruOrigin.clone().add(new THREE.Vector3(0, 0.2, 0)), new THREE.Vector3(34, 0.7, 26));
  for (let ti = 0; ti < 6; ti++) {
    const tx = -9 + (ti % 3) * 9;
    const tz = ti < 3 ? -5.5 : 5.5;
    bk.ball(mats.exteriorWhite, isruOrigin.clone().add(new THREE.Vector3(tx, 4.6, tz)), new THREE.Vector3(3.1, 3.1, 3.1), 18, 10);
    bk.cyl(mats.domeSteel, isruOrigin.clone().add(new THREE.Vector3(tx, 1.4, tz)), 2.0, 1.5, 2.4, 12);
  }
  bk.cyl(mats.silverTrim, isruOrigin.clone().add(new THREE.Vector3(13, 6.8, 0)), 1.6, 1.3, 13.5, 14);
  bk.bar(mats.pipeBlue, isruOrigin.clone().add(new THREE.Vector3(-10, 1.8, 0)), isruOrigin.clone().add(new THREE.Vector3(12, 1.8, 0)), 0.22, 6);
  bk.bar(mats.pipeOrange, isruOrigin.clone().add(new THREE.Vector3(-10, 2.5, 0.9)), isruOrigin.clone().add(new THREE.Vector3(12, 2.5, 0.9)), 0.22, 6);

  // Kilopower Nuclear Station
  const nucOrigin = new THREE.Vector3(-76, FLOOR_Y, -74);
  bk.cyl(mats.domeSteel, nucOrigin.clone().add(new THREE.Vector3(0, 2.6, 0)), 2.8, 2.4, 5.2, 14);
  for (let fi = 0; fi < 6; fi++) {
    const fa = (fi * Math.PI * 2) / 6;
    bk.box(
      mats.exteriorWhite,
      nucOrigin.clone().add(new THREE.Vector3(Math.cos(fa) * 5.2, 6.8, Math.sin(fa) * 5.2)),
      new THREE.Vector3(0.28, 12, 4.6),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -fa + Math.PI * 0.5),
    );
  }

  // Mars Landing Pad & Vertical Mars Lander
  const padOrigin = new THREE.Vector3(10, FLOOR_Y, 86);
  bk.cyl(mats.maglevConcrete, padOrigin.clone().add(new THREE.Vector3(0, 0.4, 0)), 24.5, 22, 1.2, 8);
  bk.cyl(mats.domeSteelLight, padOrigin.clone().add(new THREE.Vector3(0, 0.42, 0)), 12, 12, 1.28, 24);
  for (let li = 0; li < 8; li++) {
    const la = (li * Math.PI * 2) / 8;
    bk.cyl(mats.accentAmber, padOrigin.clone().add(new THREE.Vector3(Math.cos(la) * 20.5, 1.1, Math.sin(la) * 20.5)), 0.55, 0.45, 0.9, 8);
  }
  const lBase = padOrigin.clone().add(new THREE.Vector3(0, 1.0, 0));
  bk.cyl(mats.landerGold, lBase.clone().add(new THREE.Vector3(0, 4.2, 0)), 4.3, 4.1, 3.6, 8);
  bk.cyl(mats.exteriorWhite, lBase.clone().add(new THREE.Vector3(0, 10.6, 0)), 3.8, 2.9, 9.4, 18);
  bk.cyl(mats.exteriorBand, lBase.clone().add(new THREE.Vector3(0, 16.9, 0)), 2.9, 0.9, 3.2, 16);
  bk.cyl(mats.lightCool, lBase.clone().add(new THREE.Vector3(0, 13.8, 0)), 3.25, 3.12, 0.9, 18);
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI * 0.5 + Math.PI * 0.25;
    const foot = lBase.clone().add(new THREE.Vector3(Math.cos(a) * 5.4, 0.15, Math.sin(a) * 5.4));
    bk.bar(mats.domeSteel, lBase.clone().add(new THREE.Vector3(Math.cos(a) * 3.8, 5.2, Math.sin(a) * 3.8)), foot, 0.28, 6);
    bk.cyl(mats.domeSteelLight, foot, 1.4, 1.2, 0.35, 12);
  }

  // Comms Complex with live-tracking dish & pulsing red mast beacon
  const commsOrigin = new THREE.Vector3(-18, FLOOR_Y, -34);
  bk.cyl(mats.domeSteel, commsOrigin.clone().add(new THREE.Vector3(-5, 2.5, 0)), 1.6, 1.1, 5.0, 12);
  bk.truss(mats.domeSteelLight, commsOrigin.clone().add(new THREE.Vector3(6, 0, 0)), commsOrigin.clone().add(new THREE.Vector3(6, 28, 0)), 1.1, 14, 0.08);
  const beaconMat = new THREE.MeshStandardMaterial({ color: '#ff2b1a', emissive: '#ff2b1a', emissiveIntensity: 2.2 });
  const beaconGeom = new THREE.SphereGeometry(0.65, 10, 8);
  const beaconMesh = new THREE.Mesh(beaconGeom, beaconMat);
  beaconMesh.position.copy(commsOrigin).add(new THREE.Vector3(6, 28.6, 0));
  base.add(beaconMesh);
  disposables.push(beaconMat, beaconGeom);

  const commsDish = new THREE.Group();
  commsDish.position.copy(commsOrigin).add(new THREE.Vector3(-5, 5.4, 0));
  base.add(commsDish);
  const dk = new MeshKit(null);
  const dProf = [0, 1, 2, 3, 4, 5].map((i) => new THREE.Vector2(i * 0.95, Math.pow(i / 5, 2) * 1.4));
  dk.lathe(mats.exteriorWhite, new THREE.Vector3(0, 0, 0), dProf, 20, new THREE.Quaternion().setFromEuler(new THREE.Euler(0.55, 0, 0.25)));
  for (const m of dk.commit(commsDish, 'MarsCommsDish')) disposables.push(m.geometry);

  for (const m of bk.commit(base, 'MartianBase')) disposables.push(m.geometry);

  // UPGRADE: Patrolling 6-Wheeled Pressurized Mars Rover circling the base!
  const patrolRover = new THREE.Group();
  patrolRover.name = 'PatrolMarsRover';
  base.add(patrolRover);
  const rk = new MeshKit(null);
  rk.box(mats.exteriorWhite, new THREE.Vector3(0, 1.8, 0), new THREE.Vector3(3.2, 2.0, 5.8), undefined, 0.3);
  rk.box(mats.lightCool, new THREE.Vector3(0, 2.1, 2.95), new THREE.Vector3(2.8, 0.9, 0.35), undefined, 0.08);
  const wQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI * 0.5);
  for (let wi = 0; wi < 6; wi++) {
    const wx = wi % 2 === 0 ? -1.85 : 1.85;
    const wz = -1.9 + Math.floor(wi / 2) * 1.9;
    rk.cyl(mats.darkCharcoal, new THREE.Vector3(wx, 0.72, wz), 0.72, 0.72, 0.52, 12, wQ);
  }
  for (const m of rk.commit(patrolRover, 'RoverMesh')) disposables.push(m.geometry);

  // UPGRADE: Drifting warm Martian dust motes across the crater floor
  const dustCount = 200;
  const dustBasePos = new Float32Array(dustCount * 3);
  const dustPos = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++) {
    const a = rng.next() * Math.PI * 2;
    const rr = Math.sqrt(rng.next()) * 190;
    const y = FLOOR_Y + rng.range(1, 28);
    dustBasePos[i * 3] = Math.cos(a) * rr;
    dustBasePos[i * 3 + 1] = y;
    dustBasePos[i * 3 + 2] = Math.sin(a) * rr;
    dustPos[i * 3] = dustBasePos[i * 3];
    dustPos[i * 3 + 1] = y;
    dustPos[i * 3 + 2] = dustBasePos[i * 3 + 2];
  }
  const dustGeom = new THREE.BufferGeometry();
  dustGeom.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dustMat = new THREE.PointsMaterial({ color: '#e6a37a', size: 1.4, transparent: true, opacity: 0.42, depthWrite: false });
  const dustPoints = new THREE.Points(dustGeom, dustMat);
  dustPoints.name = 'MarsDust_NoCol';
  root.add(dustPoints);
  disposables.push(dustGeom, dustMat);

  let xrayEnabled = false;
  const setXRay = (enabled: boolean) => {
    xrayEnabled = enabled;
    if (enabled) {
      terrainMat.transparent = true;
      terrainMat.opacity = 0.24;
      terrainMat.depthWrite = false;
      terrainMat.emissive.set('#145a78');
      terrainMat.emissiveIntensity = 0.30;
      tunnelMat.transparent = true;
      tunnelMat.opacity = 0.14;
      tunnelMat.depthWrite = false;
      tunnelMat.emissive.set('#1d82a8');
      tunnelMat.emissiveIntensity = 0.35;
      tunnelWireMat.opacity = 0.22;
      vaultWire.visible = true;
    } else {
      terrainMat.transparent = false;
      terrainMat.opacity = 1.0;
      terrainMat.depthWrite = true;
      terrainMat.emissive.set('#000000');
      terrainMat.emissiveIntensity = 0.0;
      tunnelMat.transparent = false;
      tunnelMat.opacity = 1.0;
      tunnelMat.depthWrite = true;
      tunnelMat.emissive.set('#000000');
      tunnelMat.emissiveIntensity = 0.0;
      tunnelWireMat.opacity = 0.0;
      vaultWire.visible = false;
    }
    terrainMat.needsUpdate = true;
    tunnelMat.needsUpdate = true;
  };

  return {
    commsDish,
    beaconMat,
    patrolRover,
    dustPoints,
    dustBasePos,
    setXRay,
    isXRay() {
      return xrayEnabled;
    },
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}
