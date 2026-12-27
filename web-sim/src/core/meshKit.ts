import * as THREE from 'three';
import type { PhysicsWorld } from './physics';

const UV_SCALE = 0.25;

interface BatchData {
  verts: number[];
  normals: number[];
  uvs: number[];
}

/**
 * Batched procedural mesh kit.
 * Accumulates geometry per material and commits ONE BufferGeometry / Mesh per material
 * for ultra-low draw calls, while optionally registering explicit Rapier colliders.
 */
export class MeshKit {
  private readonly batches = new Map<THREE.Material, BatchData>();
  private readonly physics: PhysicsWorld | null;

  constructor(physics: PhysicsWorld | null = null) {
    this.physics = physics;
  }

  private batch(mat: THREE.Material): BatchData {
    let b = this.batches.get(mat);
    if (!b) {
      b = { verts: [], normals: [], uvs: [] };
      this.batches.set(mat, b);
    }
    return b;
  }

  private static planarUv(p: THREE.Vector3, n: THREE.Vector3): [number, number] {
    const ax = Math.abs(n.x);
    const ay = Math.abs(n.y);
    const az = Math.abs(n.z);
    if (ay >= ax && ay >= az) return [p.x * UV_SCALE, p.z * UV_SCALE];
    if (ax >= az) return [p.z * UV_SCALE, -p.y * UV_SCALE];
    return [p.x * UV_SCALE, -p.y * UV_SCALE];
  }

  /** Triangle with explicit normals. Winding is auto-aligned CCW to face the normals (Three.js front face). */
  public triN(
    mat: THREE.Material,
    a: THREE.Vector3,
    b: THREE.Vector3,
    c: THREE.Vector3,
    na: THREE.Vector3,
    nb: THREE.Vector3,
    nc: THREE.Vector3,
  ): void {
    const arr = this.batch(mat);
    const ab = new THREE.Vector3().subVectors(b, a);
    const ac = new THREE.Vector3().subVectors(c, a);
    const face = new THREE.Vector3().crossVectors(ab, ac);
    if (face.lengthSq() < 1e-10) return;
    const avgN = new THREE.Vector3().add(na).add(nb).add(nc);
    const flip = face.dot(avgN) < 0;
    const pts = flip ? [a, c, b] : [a, b, c];
    const ns = flip ? [na, nc, nb] : [na, nb, nc];
    const fn = face.normalize();
    for (let i = 0; i < 3; i++) {
      const p = pts[i];
      const n = ns[i];
      const [u, v] = MeshKit.planarUv(p, fn);
      arr.verts.push(p.x, p.y, p.z);
      arr.normals.push(n.x, n.y, n.z);
      arr.uvs.push(u, v);
    }
  }

  /** Flat triangle facing away from `inside`. */
  public tri(
    mat: THREE.Material,
    a: THREE.Vector3,
    b: THREE.Vector3,
    c: THREE.Vector3,
    inside: THREE.Vector3,
  ): void {
    const ab = new THREE.Vector3().subVectors(b, a);
    const ac = new THREE.Vector3().subVectors(c, a);
    const n = new THREE.Vector3().crossVectors(ab, ac).normalize();
    const centroid = new THREE.Vector3().add(a).add(b).add(c).multiplyScalar(1 / 3);
    if (n.dot(centroid.sub(inside)) < 0) n.negate();
    this.triN(mat, a, b, c, n, n, n);
  }

  public quad(
    mat: THREE.Material,
    a: THREE.Vector3,
    b: THREE.Vector3,
    c: THREE.Vector3,
    d: THREE.Vector3,
    inside: THREE.Vector3,
  ): void {
    this.tri(mat, a, b, c, inside);
    this.tri(mat, a, c, d, inside);
  }

  public collideBox(center: THREE.Vector3, size: THREE.Vector3, quat?: THREE.Quaternion): void {
    this.physics?.addStaticBox(center, size, quat);
  }

  public collideCyl(
    center: THREE.Vector3,
    radius: number,
    height: number,
    quat?: THREE.Quaternion,
  ): void {
    this.physics?.addStaticCylinder(center, radius, height, quat);
  }

  /** Box with optional chamfered edges (`bevel = 0` gives sharp box). */
  public box(
    mat: THREE.Material,
    center: THREE.Vector3,
    size: THREE.Vector3,
    quat = new THREE.Quaternion(),
    bevel = 0,
    solid = false,
  ): void {
    const h = size.clone().multiplyScalar(0.5);
    const b = Math.min(bevel, Math.min(h.x, h.y, h.z) * 0.9);
    const mat4 = new THREE.Matrix4().compose(center, quat, new THREE.Vector3(1, 1, 1));
    const pt = (sx: number, sy: number, sz: number, face: number): THREE.Vector3 => {
      const v = new THREE.Vector3(sx * (h.x - b), sy * (h.y - b), sz * (h.z - b));
      if (face === 0) v.x = sx * h.x;
      else if (face === 1) v.y = sy * h.y;
      else v.z = sz * h.z;
      return v.applyMatrix4(mat4);
    };

    for (const s of [-1, 1]) {
      this.quad(mat, pt(s, -1, -1, 0), pt(s, 1, -1, 0), pt(s, 1, 1, 0), pt(s, -1, 1, 0), center);
      this.quad(mat, pt(-1, s, -1, 1), pt(1, s, -1, 1), pt(1, s, 1, 1), pt(-1, s, 1, 1), center);
      this.quad(mat, pt(-1, -1, s, 2), pt(1, -1, s, 2), pt(1, 1, s, 2), pt(-1, 1, s, 2), center);
    }

    if (b > 0.001) {
      for (const s1 of [-1, 1]) {
        for (const s2 of [-1, 1]) {
          this.quad(
            mat,
            pt(-1, s1, s2, 1),
            pt(1, s1, s2, 1),
            pt(1, s1, s2, 2),
            pt(-1, s1, s2, 2),
            center,
          );
          this.quad(
            mat,
            pt(s1, -1, s2, 0),
            pt(s1, 1, s2, 0),
            pt(s1, 1, s2, 2),
            pt(s1, -1, s2, 2),
            center,
          );
          this.quad(
            mat,
            pt(s1, s2, -1, 0),
            pt(s1, s2, 1, 0),
            pt(s1, s2, 1, 1),
            pt(s1, s2, -1, 1),
            center,
          );
          for (const s3 of [-1, 1]) {
            this.tri(mat, pt(s1, s2, s3, 0), pt(s1, s2, s3, 1), pt(s1, s2, s3, 2), center);
          }
        }
      }
    }

    if (solid) this.collideBox(center, size, quat);
  }

  /** Surface of revolution from [Vector2(radius, height), ...] bottom to top. */
  public lathe(
    mat: THREE.Material,
    origin: THREE.Vector3,
    profile: THREE.Vector2[],
    segs = 24,
    quat = new THREE.Quaternion(),
  ): void {
    const mat4 = new THREE.Matrix4().compose(origin, quat, new THREE.Vector3(1, 1, 1));
    for (let i = 0; i < profile.length - 1; i++) {
      const p0 = profile[i];
      const p1 = profile[i + 1];
      const dx = p1.x - p0.x;
      const dy = p1.y - p0.y;
      const pn = new THREE.Vector2(dy, -dx).normalize();
      for (let s = 0; s < segs; s++) {
        const a0 = (Math.PI * 2 * s) / segs;
        const a1 = (Math.PI * 2 * (s + 1)) / segs;
        const r0 = new THREE.Vector3(Math.cos(a0), 0, Math.sin(a0));
        const r1 = new THREE.Vector3(Math.cos(a1), 0, Math.sin(a1));

        const v00 = r0.clone().multiplyScalar(p0.x).add(new THREE.Vector3(0, p0.y, 0)).applyMatrix4(mat4);
        const v10 = r1.clone().multiplyScalar(p0.x).add(new THREE.Vector3(0, p0.y, 0)).applyMatrix4(mat4);
        const v01 = r0.clone().multiplyScalar(p1.x).add(new THREE.Vector3(0, p1.y, 0)).applyMatrix4(mat4);
        const v11 = r1.clone().multiplyScalar(p1.x).add(new THREE.Vector3(0, p1.y, 0)).applyMatrix4(mat4);

        const n0 = r0.clone().multiplyScalar(pn.x).add(new THREE.Vector3(0, pn.y, 0)).applyQuaternion(quat).normalize();
        const n1 = r1.clone().multiplyScalar(pn.x).add(new THREE.Vector3(0, pn.y, 0)).applyQuaternion(quat).normalize();

        if (p0.x > 0.0001) this.triN(mat, v00, v10, v11, n0, n1, n1);
        if (p1.x > 0.0001) this.triN(mat, v00, v11, v01, n0, n1, n0);
      }
    }
  }

  public cyl(
    mat: THREE.Material,
    center: THREE.Vector3,
    rBot: number,
    rTop: number,
    height: number,
    segs = 16,
    quat = new THREE.Quaternion(),
    solid = false,
  ): void {
    const hh = height * 0.5;
    this.lathe(
      mat,
      center,
      [
        new THREE.Vector2(0, -hh),
        new THREE.Vector2(rBot, -hh),
        new THREE.Vector2(rTop, hh),
        new THREE.Vector2(0, hh),
      ],
      segs,
      quat,
    );
    if (solid) this.collideCyl(center, Math.max(rBot, rTop), height, quat);
  }

  public bar(
    mat: THREE.Material,
    p0: THREE.Vector3,
    p1: THREE.Vector3,
    radius: number,
    segs = 6,
  ): void {
    const d = new THREE.Vector3().subVectors(p1, p0);
    const len = d.length();
    if (len < 0.01) return;
    this.lathe(
      mat,
      p0,
      [new THREE.Vector2(radius, 0), new THREE.Vector2(radius, len)],
      segs,
      MeshKit.quatFromY(d),
    );
  }

  public pipe(mat: THREE.Material, points: THREE.Vector3[], radius: number, segs = 8): void {
    const radVec = new THREE.Vector3(radius * 1.25, radius * 1.25, radius * 1.25);
    for (let i = 0; i < points.length - 1; i++) {
      this.bar(mat, points[i], points[i + 1], radius, segs);
      if (i > 0) this.ball(mat, points[i], radVec, segs, 4);
    }
  }

  private static sph(a: number, f: number): THREE.Vector3 {
    return new THREE.Vector3(Math.cos(f) * Math.cos(a), Math.sin(f), Math.cos(f) * Math.sin(a));
  }

  public ball(
    mat: THREE.Material,
    center: THREE.Vector3,
    radii: THREE.Vector3,
    segs = 16,
    rings = 8,
    quat = new THREE.Quaternion(),
  ): void {
    const mat4 = new THREE.Matrix4().compose(center, quat, new THREE.Vector3(1, 1, 1));
    for (let r = 0; r < rings; r++) {
      const f0 = -Math.PI * 0.5 + (Math.PI * r) / rings;
      const f1 = -Math.PI * 0.5 + (Math.PI * (r + 1)) / rings;
      for (let s = 0; s < segs; s++) {
        const a0 = (Math.PI * 2 * s) / segs;
        const a1 = (Math.PI * 2 * (s + 1)) / segs;
        const u = [
          MeshKit.sph(a0, f0),
          MeshKit.sph(a1, f0),
          MeshKit.sph(a1, f1),
          MeshKit.sph(a0, f1),
        ];
        const v = u.map((q) => q.clone().multiply(radii).applyMatrix4(mat4));
        const n = u.map((q) => q.clone().divide(radii).applyQuaternion(quat).normalize());
        this.triN(mat, v[0], v[1], v[2], n[0], n[1], n[2]);
        this.triN(mat, v[0], v[2], v[3], n[0], n[2], n[3]);
      }
    }
  }

  public torus(
    mat: THREE.Material,
    center: THREE.Vector3,
    ringR: number,
    tubeR: number,
    segs = 32,
    sides = 6,
    quat = new THREE.Quaternion(),
  ): void {
    const mat4 = new THREE.Matrix4().compose(center, quat, new THREE.Vector3(1, 1, 1));
    for (let s = 0; s < segs; s++) {
      for (let k = 0; k < sides; k++) {
        const pairs: [number, number][] = [
          [s, k],
          [s + 1, k],
          [s + 1, k + 1],
          [s, k + 1],
        ];
        const v: THREE.Vector3[] = [];
        const n: THREE.Vector3[] = [];
        for (const [px, py] of pairs) {
          const a = (Math.PI * 2 * px) / segs;
          const b = (Math.PI * 2 * py) / sides;
          const out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
          const nn = out.clone().multiplyScalar(Math.cos(b)).add(new THREE.Vector3(0, Math.sin(b), 0));
          v.push(out.multiplyScalar(ringR).add(nn.clone().multiplyScalar(tubeR)).applyMatrix4(mat4));
          n.push(nn.applyQuaternion(quat).normalize());
        }
        this.triN(mat, v[0], v[1], v[2], n[0], n[1], n[2]);
        this.triN(mat, v[0], v[2], v[3], n[0], n[2], n[3]);
      }
    }
  }

  public ring(
    mat: THREE.Material,
    center: THREE.Vector3,
    rIn: number,
    rOut: number,
    segs = 48,
  ): void {
    const up = new THREE.Vector3(0, 1, 0);
    for (let s = 0; s < segs; s++) {
      const a0 = (Math.PI * 2 * s) / segs;
      const a1 = (Math.PI * 2 * (s + 1)) / segs;
      const d0 = new THREE.Vector3(Math.cos(a0), 0, Math.sin(a0));
      const d1 = new THREE.Vector3(Math.cos(a1), 0, Math.sin(a1));
      const p0i = center.clone().addScaledVector(d0, rIn);
      const p0o = center.clone().addScaledVector(d0, rOut);
      const p1o = center.clone().addScaledVector(d1, rOut);
      const p1i = center.clone().addScaledVector(d1, rIn);
      this.triN(mat, p0i, p0o, p1o, up, up, up);
      this.triN(mat, p0i, p1o, p1i, up, up, up);
    }
  }

  public truss(
    mat: THREE.Material,
    p0: THREE.Vector3,
    p1: THREE.Vector3,
    width: number,
    bays: number,
    r = 0.06,
  ): void {
    const q = MeshKit.quatFromY(new THREE.Vector3().subVectors(p1, p0));
    const bx = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
    const bz = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
    const corners = [
      bx.clone().add(bz),
      bx.clone().sub(bz),
      bx.clone().negate().sub(bz),
      bx.clone().negate().add(bz),
    ];
    for (let i = 0; i < 4; i++) {
      const o = corners[i].clone().multiplyScalar(width * 0.5);
      const o2 = corners[(i + 1) % 4].clone().multiplyScalar(width * 0.5);
      this.bar(mat, p0.clone().add(o), p1.clone().add(o), r, 5);
      for (let k = 0; k < bays; k++) {
        const a = p0.clone().lerp(p1, k / bays);
        const c = p0.clone().lerp(p1, (k + 1) / bays);
        this.bar(mat, a.clone().add(o), a.clone().add(o2), r * 0.6, 4);
        this.bar(mat, a.clone().add(o), c.clone().add(o2), r * 0.6, 4);
      }
    }
  }

  public static basisY(dir: THREE.Vector3): THREE.Matrix4 {
    const y = dir.clone().normalize();
    const ref = Math.abs(y.y) < 0.95 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    const x = new THREE.Vector3().crossVectors(ref, y).normalize();
    const z = new THREE.Vector3().crossVectors(x, y).normalize();
    return new THREE.Matrix4().makeBasis(x, y, z);
  }

  public static quatFromY(dir: THREE.Vector3): THREE.Quaternion {
    return new THREE.Quaternion().setFromRotationMatrix(MeshKit.basisY(dir));
  }

  /** Commits all accumulated triangles into one THREE.Mesh per material. */
  public commit(parent: THREE.Object3D, prefix: string): THREE.Mesh[] {
    const created: THREE.Mesh[] = [];
    let i = 0;
    for (const [mat, data] of this.batches.entries()) {
      if (data.verts.length === 0) continue;
      const geom = new THREE.BufferGeometry();
      geom.setAttribute('position', new THREE.Float32BufferAttribute(data.verts, 3));
      geom.setAttribute('normal', new THREE.Float32BufferAttribute(data.normals, 3));
      geom.setAttribute('uv', new THREE.Float32BufferAttribute(data.uvs, 2));
      geom.computeBoundingSphere();

      const mesh = new THREE.Mesh(geom, mat);
      mesh.name = `${prefix}_${i}_NoCol`;
      const isTransparent = mat.transparent;
      // Avoid flooding shadow maps with tens of thousands of small procedural detail tris.
      mesh.castShadow = false;
      mesh.receiveShadow = !isTransparent;
      parent.add(mesh);
      created.push(mesh);
      i++;
    }
    this.batches.clear();
    return created;
  }
}
