import * as THREE from 'three';

const ARCHITECTURAL_GLASS_VERT = /* glsl */ `
varying vec3 vWorldNormal;
varying vec3 vWorldPos;
varying vec2 vUv;

void main() {
  vUv = uv;
  vec4 worldPosition = modelMatrix * vec4(position, 1.0);
  vWorldPos = worldPosition.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * worldPosition;
}
`;

const ARCHITECTURAL_GLASS_FRAG = /* glsl */ `
uniform vec3 uGlassTint;
uniform vec3 uEdgeTint;
uniform float uBaseAlpha;
uniform float uEdgeAlpha;

varying vec3 vWorldNormal;
varying vec3 vWorldPos;
varying vec2 vUv;

void main() {
  vec3 n = normalize(vWorldNormal);
  vec3 v = normalize(cameraPosition - vWorldPos);
  float ndv = abs(dot(n, v));
  float fresnel = pow(clamp(1.0 - ndv, 0.0, 1.0), 2.2);

  // Subtle architectural sheen so glass reads clearly even head-on.
  float sheen = smoothstep(0.65, 0.95, sin((vUv.x + vUv.y) * 9.0)) * 0.06;

  vec3 col = mix(uGlassTint, uEdgeTint, fresnel * 0.75 + sheen);
  float alpha = clamp(mix(uBaseAlpha, uEdgeAlpha, fresnel) + sheen, 0.0, 1.0);
  gl_FragColor = vec4(col, alpha);
}
`;

export function createArchitecturalGlassMaterial(
  glassTintHex: string,
  edgeTintHex: string,
  baseAlpha: number,
  edgeAlpha: number,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: ARCHITECTURAL_GLASS_VERT,
    fragmentShader: ARCHITECTURAL_GLASS_FRAG,
    uniforms: {
      uGlassTint: { value: new THREE.Color(glassTintHex) },
      uEdgeTint: { value: new THREE.Color(edgeTintHex) },
      uBaseAlpha: { value: baseAlpha },
      uEdgeAlpha: { value: edgeAlpha },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

/**
 * 2001: A Space Odyssey / Portal 2 luxury white-space material library built
 * from verified CC0 1K PBR textures (ambientCG) and Fresnel architectural glass.
 */
export class MaterialLibrary {
  private readonly loader = new THREE.TextureLoader();
  private readonly textures: THREE.Texture[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly gltfMap: Record<string, THREE.Material>;

  public readonly wallPanelClean: THREE.MeshStandardMaterial;
  public readonly floorPorcelain: THREE.MeshStandardMaterial;
  public readonly bulkheadPlate: THREE.MeshStandardMaterial;
  public readonly silverTrim: THREE.MeshStandardMaterial;
  public readonly exteriorWhite: THREE.MeshStandardMaterial;
  public readonly exteriorBand: THREE.MeshStandardMaterial;
  public readonly darkCharcoal: THREE.MeshStandardMaterial;
  public readonly crimsonFabric: THREE.MeshStandardMaterial;
  public readonly ochrePad: THREE.MeshStandardMaterial;
  public readonly solarMirror: THREE.MeshStandardMaterial;
  public readonly glassWindow: THREE.ShaderMaterial;
  public readonly floorGrateGlass: THREE.ShaderMaterial;
  public readonly floorTarget: THREE.MeshStandardMaterial;

  public readonly ceilingPanel: THREE.MeshStandardMaterial;
  public readonly lightWarm: THREE.MeshStandardMaterial;
  public readonly lightCool: THREE.MeshStandardMaterial;
  public readonly accentAmber: THREE.MeshStandardMaterial;
  public readonly accentCyan: THREE.MeshStandardMaterial;
  public readonly algaeGreen: THREE.MeshStandardMaterial;
  public readonly mercuryGlow: THREE.MeshStandardMaterial;
  public readonly pipeBlue: THREE.MeshStandardMaterial;
  public readonly pipeOrange: THREE.MeshStandardMaterial;
  public readonly consoleScreen: THREE.MeshStandardMaterial;
  public readonly suitWhite: THREE.MeshStandardMaterial;
  public readonly cushionBlue: THREE.MeshStandardMaterial;

  // Shared Mars / Lunar materials ready for Phases 2–4
  public readonly domeSteel: THREE.MeshStandardMaterial;
  public readonly domeSteelLight: THREE.MeshStandardMaterial;
  public readonly domeGlass: THREE.ShaderMaterial;
  public readonly lunarDomeGlass: THREE.ShaderMaterial;
  public readonly marsRegolith: THREE.MeshStandardMaterial;
  public readonly maglevConcrete: THREE.MeshStandardMaterial;
  public readonly maglevCopper: THREE.MeshStandardMaterial;
  public readonly maglevGlow: THREE.MeshStandardMaterial;
  public readonly lunarBasalt: THREE.MeshStandardMaterial;
  public readonly lunarRegolith: THREE.MeshStandardMaterial;
  public readonly parkGrass: THREE.MeshStandardMaterial;
  public readonly sinteredPlaza: THREE.MeshStandardMaterial;
  public readonly tomatoRed: THREE.MeshStandardMaterial;
  public readonly craneYellow: THREE.MeshStandardMaterial;
  public readonly btnUpGlow: THREE.MeshStandardMaterial;
  public readonly btnDownGlow: THREE.MeshStandardMaterial;
  public readonly warmWood: THREE.MeshStandardMaterial;
  public readonly plantGreen: THREE.MeshStandardMaterial;
  public readonly solarPanel: THREE.MeshStandardMaterial;
  public readonly landerGold: THREE.MeshStandardMaterial;
  public readonly beaconRed: THREE.MeshStandardMaterial;
  public readonly brushedSteel: THREE.MeshStandardMaterial;
  public readonly bellowsRubber: THREE.MeshStandardMaterial;

  constructor(maxAnisotropy = 8) {
    const aniso = Math.min(8, Math.max(1, maxAnisotropy));

    this.wallPanelClean = this.buildPbr(
      'Porcelain001',
      'Porcelain001_1K-JPG',
      '#f2f4f7',
      0.22,
      0.03,
      0.36,
      false,
      false,
      aniso,
      2.2,
    );

    this.floorPorcelain = this.buildPbr(
      'Porcelain001',
      'Porcelain001_1K-JPG',
      '#eceff3',
      0.18,
      0.03,
      0.42,
      false,
      false,
      aniso,
      2.5,
    );

    this.bulkheadPlate = this.buildPbr(
      'Plastic013A',
      'Plastic013A_1K-JPG',
      '#edf0f4',
      0.24,
      0.04,
      0.40,
      false,
      false,
      aniso,
      2.0,
    );

    this.silverTrim = this.buildPbr(
      'Metal051C',
      'Metal051C_1K-JPG',
      '#cfd7e0',
      0.38,
      0.45,
      0.30,
      true,
      false,
      aniso,
      2.0,
    );

    this.exteriorWhite = this.buildPbr(
      'Plastic013A',
      'Plastic013A_1K-JPG',
      '#eaedf2',
      0.20,
      0.08,
      0.38,
      false,
      false,
      aniso,
      1.6,
    );

    this.exteriorBand = this.buildPbr(
      'Metal051C',
      'Metal051C_1K-JPG',
      '#232a34',
      0.32,
      0.35,
      0.44,
      true,
      false,
      aniso,
      1.8,
    );

    this.darkCharcoal = this.buildSimple('#1e232a', 0.45, 0.12);

    this.crimsonFabric = this.buildPbr(
      'Fabric026',
      'Fabric026_1K-JPG',
      '#c81e32',
      0.65,
      0.0,
      0.82,
      false,
      false,
      aniso,
      1.0,
    );

    this.ochrePad = this.buildSimple('#d9a536', 0.65, 0.02);
    this.solarMirror = this.buildSimple('#ecf2f8', 0.16, 0.72);

    this.glassWindow = createArchitecturalGlassMaterial('#add9f5', '#d6edff', 0.14, 0.50);
    this.floorGrateGlass = createArchitecturalGlassMaterial('#b8e0fa', '#d6edff', 0.30, 0.78);
    this.materials.push(this.glassWindow, this.floorGrateGlass);

    this.floorTarget = this.buildSimple('#dce4ed', 0.36, 0.05);

    this.ceilingPanel = this.buildEmissive('#fffaf0', 1.15);
    this.lightWarm = this.buildEmissive('#fff6e6', 1.3);
    this.lightCool = this.buildEmissive('#eef6ff', 1.3);
    this.accentAmber = this.buildEmissive('#ff8a3d', 1.45);
    this.accentCyan = this.buildEmissive('#38b6ff', 1.45);
    this.algaeGreen = this.buildEmissive('#26d97c', 1.25);
    this.mercuryGlow = this.buildEmissive('#ff7630', 1.8);

    this.pipeBlue = this.buildSimple('#3a8ad6', 0.30, 0.25);
    this.pipeOrange = this.buildSimple('#e67e35', 0.30, 0.25);
    this.consoleScreen = this.buildEmissive('#2088c8', 1.25);
    this.suitWhite = this.buildSimple('#f6f9fc', 0.42, 0.05);
    this.cushionBlue = this.buildSimple('#2d6ca8', 0.72, 0.04);

    // Mars / Lunar presets
    this.domeSteel = this.buildPbr(
      'Metal051C',
      'Metal051C_1K-JPG',
      '#2b323b',
      0.26,
      0.55,
      0.42,
      true,
      false,
      aniso,
      2.0,
    );
    this.domeSteelLight = this.buildSimple('#54606e', 0.38, 0.45);
    this.domeGlass = createArchitecturalGlassMaterial('#c2dbf0', '#f2e0d1', 0.10, 0.40);
    this.lunarDomeGlass = createArchitecturalGlassMaterial('#b3dbfa', '#e0f2ff', 0.14, 0.52);
    this.materials.push(this.domeGlass, this.lunarDomeGlass);

    this.marsRegolith = new THREE.MeshStandardMaterial({
      vertexColors: true,
      color: new THREE.Color('#ffffff'),
      roughness: 0.92,
      roughnessMap: this.loadTex('./assets/textures/Rock029/Rock029_1K-JPG_Roughness.jpg', false, aniso, 16.0),
      metalness: 0.02,
      normalMap: this.loadTex('./assets/textures/Rock029/Rock029_1K-JPG_NormalGL.jpg', false, aniso, 16.0),
      normalScale: new THREE.Vector2(0.45, 0.45),
      side: THREE.DoubleSide,
    });
    this.maglevConcrete = this.buildPbr(
      'Concrete034',
      'Concrete034_1K-JPG',
      '#98867a',
      0.45,
      0.02,
      0.86,
      false,
      false,
      aniso,
      3.0,
    );
    this.maglevCopper = this.buildSimple('#b86738', 0.34, 0.62);
    this.maglevGlow = this.buildEmissive('#28c8ff', 1.85);
    this.materials.push(this.marsRegolith);

    // Combine Gravel035 slate-grey albedo with Rock035 rugged normal relief (never dark AO!).
    this.lunarBasalt = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#7c828c'),
      map: this.loadTex('./assets/textures/Gravel035/Gravel035_1K-JPG_Color.jpg', true, aniso, 2.0),
      normalMap: this.loadTex('./assets/textures/Rock035/Rock035_1K-JPG_NormalGL.jpg', false, aniso, 2.0),
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.88,
      roughnessMap: this.loadTex('./assets/textures/Rock035/Rock035_1K-JPG_Roughness.jpg', false, aniso, 2.0),
      metalness: 0.03,
      side: THREE.DoubleSide,
    });
    this.materials.push(this.lunarBasalt);

    this.lunarRegolith = this.buildPbr(
      'Gravel035',
      'Gravel035_1K-JPG',
      '#dcdfe4',
      0.72,
      0.02,
      0.92,
      false,
      false,
      aniso,
      4.0,
    );
    this.parkGrass = this.buildPbr(
      'Grass004',
      'Grass004_1K-JPG',
      '#a8dc8e',
      0.55,
      0.0,
      0.85,
      false,
      false,
      aniso,
      2.0,
    );
    this.sinteredPlaza = this.buildPbr(
      'Tiles040',
      'Tiles040_1K-JPG',
      '#cfd4db',
      0.28,
      0.04,
      0.55,
      false,
      false,
      aniso,
      2.0,
    );
    this.tomatoRed = this.buildSimple('#d92b24', 0.45, 0.0);
    this.craneYellow = this.buildSimple('#e8ae24', 0.42, 0.28);
    this.btnUpGlow = this.buildEmissive('#22e89c', 1.85);
    this.btnDownGlow = this.buildEmissive('#ff9d2e', 1.85);
    this.warmWood = this.buildPbr(
      'Wood051',
      'Wood051_1K-JPG',
      '#d8b692',
      0.35,
      0.0,
      0.58,
      false,
      false,
      aniso,
      2.0,
    );
    this.plantGreen = this.buildSimple('#2d8c46', 0.68, 0.0);
    this.solarPanel = this.buildPbr(
      'SolarPanel002',
      'SolarPanel002_1K-JPG',
      '#d8e6ff',
      0.45,
      0.38,
      0.24,
      true,
      false,
      aniso,
      2.0,
    );
    this.landerGold = this.buildSimple('#d8a428', 0.28, 0.78);
    this.beaconRed = this.buildEmissive('#ff3222', 2.0);
    this.brushedSteel = this.buildPbr(
      'Metal049A',
      'Metal049A_1K-JPG',
      '#cfd7e2',
      0.35,
      0.55,
      0.32,
      true,
      false,
      aniso,
      2.0,
    );
    this.bellowsRubber = this.buildPbr(
      'Rubber004',
      'Rubber004_1K-JPG',
      '#3c424c',
      0.55,
      0.06,
      0.78,
      false,
      false,
      aniso,
      2.5,
    );

    this.gltfMap = {
      Mat_WhiteWall: this.wallPanelClean,
      Mat_FloorTile: this.floorPorcelain,
      Mat_WhiteComposite: this.bulkheadPlate,
      Mat_WhiteHull: this.exteriorWhite,
      Mat_DarkBand: this.exteriorBand,
      Mat_DarkCharcoal: this.darkCharcoal,
      Mat_CrimsonFabric: this.crimsonFabric,
      Mat_OchrePad: this.ochrePad,
      Mat_SilverTrim: this.silverTrim,
      Mat_WindowGlass: this.glassWindow,
      Mat_FloorGlass: this.floorGrateGlass,
      Mat_SolarMirror: this.solarMirror,
      Mat_MercuryGlow: this.mercuryGlow,
      Mat_CeilingLight: this.ceilingPanel,
      Mat_LightCool: this.lightCool,
      Mat_LightWarm: this.lightWarm,
      Mat_AccentCyan: this.accentCyan,
      Mat_AccentAmber: this.accentAmber,
      Mat_AlgaeGreen: this.algaeGreen,
      Mat_CushionBlue: this.cushionBlue,
      Mat_ConsoleScreen: this.consoleScreen,
      Mat_PipeBlue: this.pipeBlue,
      Mat_PipeOrange: this.pipeOrange,
      Mat_TargetPad: this.floorTarget,
      Mat_PlantGreen: this.plantGreen,
      Mat_BellowsRubber: this.bellowsRubber,
      Mat_WarmWood: this.warmWood,
      Mat_BrushedSteel: this.brushedSteel,
      Mat_MaglevGlow: this.maglevGlow,
      Mat_MaglevCopper: this.maglevCopper,
      Mat_DomeSteel: this.domeSteel,
      Mat_DomeSteelLight: this.domeSteelLight,
      Mat_LunarDomeGlass: this.lunarDomeGlass,
      Mat_SinteredPlaza: this.sinteredPlaza,
      Mat_ParkGrass: this.parkGrass,
      Mat_CraneYellow: this.craneYellow,
      Mat_LanderGold: this.landerGold,
      Mat_SolarPanel: this.solarPanel,
      Mat_BtnUpGlow: this.btnUpGlow,
      Mat_BtnDownGlow: this.btnDownGlow,
      Mat_SuitWhite: this.suitWhite,
      Mat_TomatoRed: this.tomatoRed,
    };
  }

  public applyToMeshTree(root: THREE.Object3D): void {
    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const mat = obj.material;
      let isTransparentOrEmissive = false;

      if (Array.isArray(mat)) {
        const mapped = mat.map((m) => {
          const replacement = this.gltfMap[m.name];
          const chosen = replacement ?? m;
          if (chosen.transparent) isTransparentOrEmissive = true;
          if (
            chosen instanceof THREE.MeshStandardMaterial &&
            chosen.emissiveIntensity > 0.2
          ) {
            isTransparentOrEmissive = true;
          }
          return chosen;
        });
        obj.material = mapped;
      } else if (mat) {
        const replacement = this.gltfMap[mat.name];
        const chosen = replacement ?? mat;
        obj.material = chosen;
        if (chosen.transparent) isTransparentOrEmissive = true;
        if (
          chosen instanceof THREE.MeshStandardMaterial &&
          chosen.emissiveIntensity > 0.2
        ) {
          isTransparentOrEmissive = true;
        }
      }

      obj.castShadow = !isTransparentOrEmissive;
      obj.receiveShadow = !isTransparentOrEmissive;
    });
  }

  private loadTex(
    url: string,
    srgb: boolean,
    anisotropy: number,
    repeat: number,
  ): THREE.Texture {
    const tex = this.loader.load(url);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat, repeat);
    tex.anisotropy = anisotropy;
    tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    this.textures.push(tex);
    return tex;
  }

  private buildPbr(
    folder: string,
    prefix: string,
    tintHex: string,
    normalScale: number,
    metalness: number,
    roughness: number,
    hasMetal: boolean,
    hasAo: boolean,
    anisotropy: number,
    repeat: number,
  ): THREE.MeshStandardMaterial {
    const base = `./assets/textures/${folder}/${prefix}`;
    const mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(tintHex),
      map: this.loadTex(`${base}_Color.jpg`, true, anisotropy, repeat),
      normalMap: this.loadTex(`${base}_NormalGL.jpg`, false, anisotropy, repeat),
      normalScale: new THREE.Vector2(normalScale, normalScale),
      roughness,
      roughnessMap: this.loadTex(`${base}_Roughness.jpg`, false, anisotropy, repeat),
      metalness,
      side: THREE.DoubleSide,
    });
    if (hasMetal) {
      mat.metalnessMap = this.loadTex(`${base}_Metalness.jpg`, false, anisotropy, repeat);
    }
    if (hasAo) {
      mat.aoMap = this.loadTex(`${base}_AmbientOcclusion.jpg`, false, anisotropy, repeat);
      mat.aoMapIntensity = 0.3;
    }
    this.materials.push(mat);
    return mat;
  }

  private buildSimple(
    hex: string,
    roughness: number,
    metalness: number,
  ): THREE.MeshStandardMaterial {
    const mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(hex),
      roughness,
      metalness,
      side: THREE.DoubleSide,
    });
    this.materials.push(mat);
    return mat;
  }

  private buildEmissive(hex: string, intensity: number): THREE.MeshStandardMaterial {
    const c = new THREE.Color(hex);
    const mat = new THREE.MeshStandardMaterial({
      color: c,
      emissive: c,
      emissiveIntensity: intensity,
      roughness: 0.25,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    this.materials.push(mat);
    return mat;
  }

  public dispose(): void {
    for (const tex of this.textures) tex.dispose();
    for (const mat of this.materials) mat.dispose();
  }
}
