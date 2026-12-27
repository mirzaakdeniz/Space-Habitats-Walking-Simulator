import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Habitat } from '../core/types';
import type { MaterialLibrary } from './materials';
import { createEarthAtmosphereMaterial, type SpaceSkyHandle } from './skies';

/**
 * Counter-rotating inertial celestial frame:
 * rotates sky shader, Sun, Earth (exact 103.7 deg angular diameter at 1,730 km),
 * and the despun docking collar at -omega around +Z.
 */
export class InertialUniverse {
  public static readonly EARTH_RADIUS_M = 1592.75; // 6371 km / 4
  public static readonly EARTH_CENTER_DIST_M = 2025.25; // (6371 + 1730) km / 4
  public static readonly ORBIT_PERIOD_SEC = 7200.0;

  public readonly group = new THREE.Group();
  public readonly sunDirInertial = new THREE.Vector3(0.32, 0.22, 0.92).normalize();

  private readonly habitat: Habitat;
  private readonly sky: SpaceSkyHandle;
  private readonly sunLight: THREE.DirectionalLight;
  private earthMesh: THREE.Mesh | null = null;
  private spinAngle = 0;
  private earthOrbitAngle = 0;
  private readonly disposables: Array<{ dispose(): void }> = [];

  constructor(habitat: Habitat, materials: MaterialLibrary, sky: SpaceSkyHandle) {
    this.habitat = habitat;
    this.sky = sky;
    this.group.name = 'InertialUniverse';

    this.sky.setSunDir(this.sunDirInertial);

    // Sun directional light with crisp shadows covering the 76.2 m wheel
    this.sunLight = new THREE.DirectionalLight('#fff8ea', 2.4);
    this.sunLight.position.copy(this.sunDirInertial).multiplyScalar(120);
    this.sunLight.target.position.set(0, 0, 0);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 280;
    this.sunLight.shadow.camera.left = -65;
    this.sunLight.shadow.camera.right = 65;
    this.sunLight.shadow.camera.top = 65;
    this.sunLight.shadow.camera.bottom = -65;
    this.sunLight.shadow.bias = -0.0005;
    this.group.add(this.sunLight);
    this.group.add(this.sunLight.target);

    this.buildEarth();
    void this.loadDespunAssembly(materials);
  }

  public static getEarthAngularDiameterDeg(): number {
    return THREE.MathUtils.radToDeg(
      2.0 * Math.asin(InertialUniverse.EARTH_RADIUS_M / InertialUniverse.EARTH_CENTER_DIST_M),
    );
  }

  private buildEarth(): void {
    const earthPivot = new THREE.Group();
    earthPivot.name = 'EarthPivot';
    earthPivot.position.set(-180, -InertialUniverse.EARTH_CENTER_DIST_M, -190);
    this.group.add(earthPivot);

    const sphereGeom = new THREE.SphereGeometry(InertialUniverse.EARTH_RADIUS_M, 64, 32);
    const texLoader = new THREE.TextureLoader();
    const earthTex = texLoader.load('./assets/textures/earth/nasa_blue_marble_2048.jpg');
    earthTex.colorSpace = THREE.SRGBColorSpace;
    earthTex.anisotropy = 8;

    const earthMat = new THREE.MeshStandardMaterial({
      map: earthTex,
      roughness: 0.88,
      metalness: 0.0,
    });

    this.earthMesh = new THREE.Mesh(sphereGeom, earthMat);
    this.earthMesh.name = 'EarthMesh';
    this.earthMesh.castShadow = false;
    this.earthMesh.receiveShadow = false;
    this.earthMesh.rotation.set(0.45, 1.35, 0.25);
    earthPivot.add(this.earthMesh);

    const atmoGeom = new THREE.SphereGeometry(InertialUniverse.EARTH_RADIUS_M + 32, 48, 24);
    const atmoMat = createEarthAtmosphereMaterial(this.sunDirInertial, 1.35);
    const atmoMesh = new THREE.Mesh(atmoGeom, atmoMat);
    atmoMesh.name = 'EarthAtmosphere';
    earthPivot.add(atmoMesh);

    this.disposables.push(sphereGeom, earthTex, earthMat, atmoGeom, atmoMat);
  }

  private async loadDespunAssembly(materials: MaterialLibrary): Promise<void> {
    const loader = new GLTFLoader();
    try {
      const gltf = await loader.loadAsync('./assets/models/despun_assembly.glb');
      const model = gltf.scene;
      model.name = 'DespunModel';
      model.rotation.x = Math.PI * 0.5;
      materials.applyToMeshTree(model);
      this.group.add(model);
    } catch (err) {
      console.warn('Could not load despun_assembly.glb:', err);
    }
  }

  public update(dt: number): void {
    const twoPi = Math.PI * 2;
    this.spinAngle = ((this.spinAngle + this.habitat.omega * dt) % twoPi + twoPi) % twoPi;
    this.group.rotation.z = -this.spinAngle;
    this.sky.setSpinAngle(this.spinAngle);

    this.earthOrbitAngle =
      (this.earthOrbitAngle + (twoPi / InertialUniverse.ORBIT_PERIOD_SEC) * dt) % twoPi;
    if (this.earthMesh) {
      this.earthMesh.rotation.x = this.earthOrbitAngle;
    }
  }

  public dispose(): void {
    for (const d of this.disposables) d.dispose();
  }
}
