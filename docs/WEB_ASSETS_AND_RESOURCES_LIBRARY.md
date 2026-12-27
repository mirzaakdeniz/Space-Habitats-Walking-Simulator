# Web Assets, Textures & TypeScript Libraries Knowledge Base

A living reference of verified free, copyright-safe **CC0 1.0 / MIT / Public Domain** asset libraries, PBR textures, and TypeScript/Three.js helper packages researched via browser for **Space Walking Simulator (`web-sim/`)**.

---

## 1. Verified 3D Asset & PBR Texture Libraries

| Library | URL | Verified License | Formats | Three.js / TypeScript Notes |
|---|---|---|---|---|
| **ambientCG** | https://ambientcg.com | **CC0 1.0 Universal** ([license](https://docs.ambientcg.com/license/)) | `1K–8K JPG/PNG` PBR zips, HDRIs, 34 3D models (direct download, no login) | Ideal for `MeshStandardMaterial`. **Always use `NormalGL`** (OpenGL normal maps), **never `NormalDX`**. Keep `Color` in `SRGBColorSpace` and `NormalGL`/`Roughness`/`Metalness` in `NoColorSpace`. `1K-JPG` keeps web bundles fast (2.7–9.6 MB/zip). |
| **Kenney.nl** | https://kenney.nl/assets | **CC0 1.0 Universal** | `.zip` packs with **GLB**, FBX, OBJ, textures (direct download, no login) | Fast low-poly web loading via `GLTFLoader`. Checked kits: *Space Kit* (150 assets, **staged locally**), *Space Station Kit* (90), *Furniture Kit* (140), *Nature Kit* (330). Stylized/low-poly look; verify included colormap textures map cleanly. |
| **Poly Haven** | https://polyhaven.com/models · https://polyhaven.com/textures | **CC0 1.0 Universal** ([license](https://polyhaven.com/license)) | `glTF`, `Blend`, `USD`, `FBX` (`1K–8K`), HDRIs, PBR textures (no login) | Photorealistic PBR props (522+ models across Furniture, Industrial, Nature). Note: `gltf.zip` often unpacks `.gltf` + external `.bin`/textures — best repacked as `.glb` for production web delivery. |
| **Quaternius** | https://quaternius.com | **Mixed — verify per pack!** | `FBX`, `OBJ`, `Blend`, `glTF` | **License nuance:** Site-wide [QAL v1.0](https://quaternius.com/license.html) allows free commercial/personal use in games but restricts redistributing standalone assets (*not* CC0). Older individual pack pages (*Ultimate Space Kit* 92, *Modular Sci-Fi Megakit* 277, *Stylized Nature MegaKit* 116) still show CC0 links — check each zip's license file before use. Downloads currently redirect through Google Drive (requires manual browser download if sandboxed). |

### Browser Automation Notes & Gotchas
- **ambientCG** and **Kenney.nl** support clean direct `.zip` downloads with **zero login walls** and **zero CAPTCHAs**.
- **Poly Haven** requires no login for manual browser download, though sandboxed automated downloads may be blocked by origin/zip policy (`DOWNLOAD_BLOCKED`).
- **Quaternius** Google Drive download links redirect to `accounts.google.com` auth checks in automated browsers — download manually when needed.
- Always double-check **individual pack license files** inside zips rather than assuming a site-wide license hasn't changed.

---

## 2. Verified MIT TypeScript / Three.js Helper Libraries

| Package | URL | License | Fit for Space Walking Simulator |
|---|---|---|---|
| **three-mesh-bvh** | https://www.npmjs.com/package/three-mesh-bvh | **MIT** (0 deps) | Accelerates raycasting and spatial queries via Bounding Volume Hierarchies (supports WebWorker BVH generation and sphere/capsule collision). Great option if future kilometer-scale habitats (O'Neill Cylinder, Stanford Torus) need faster visual raycasts alongside Rapier3D. |
| **three-stdlib** | https://www.npmjs.com/package/three-stdlib | **MIT** | TypeScript-first standalone ESM/CJS port of `three/examples/jsm` (loaders, controls, post-processing). Standardize on either `three/examples/jsm` or `three-stdlib` (not both) so Vite doesn't bundle duplicate helpers. |

---

## 3. Locally Staged CC0 1.0 Asset Inventory (`web-sim/public/assets/`)

### PBR Textures — ambientCG (`1K-JPG`, CC0 1.0)
| Folder | Maps Staged | Primary Habitat Usage |
|---|---|---|
| `Porcelain001/` | Color, NormalGL, Roughness | Seamless gleaming white *2001* floors & walls |
| `Fabric026/` | Color, NormalGL, Roughness | Deep crimson ribbed upholstery (lounge chairs) |
| `Tiles107/` | Color, NormalGL, Roughness | Clean white architectural wall panels |
| `Tiles040/` | Color, NormalGL, Roughness | Terrazzo floor tiles & sintered lunar plazas |
| `Plastic013A/` | Color, NormalGL, Roughness | Satin white composite bulkheads & outer hulls |
| `Metal051C/` | Color, NormalGL, Roughness, Metalness | Brushed aluminum trim & dome steel frames |
| `Rock035/` | Color, NormalGL, Roughness | Dark volcanic basalt normal/roughness relief (Lunar Lava Tube) |
| `Gravel035/` | Color, NormalGL, Roughness | Slate-grey lunar mare regolith |
| `Grass004/` | Color, NormalGL, Roughness | Subterranean park & hydroponic grass |
| **`Rock029/`** *(new)* | Color, NormalGL, Roughness | Warm Martian red/orange cliff stone & regolith relief |
| **`SolarPanel002/`** *(new)* | Color, NormalGL, Roughness, Metalness | Photovoltaic cell grid for all solar farms/arrays |
| **`Wood051/`** *(new)* | Color, NormalGL, Roughness | Dark polished hardwood for cabin tables, bunks & partitions |
| **`Metal049A/`** *(new)* | Color, NormalGL, Roughness, Metalness | Clean brushed silver steel for hull rings, pylons & rails |
| **`Concrete034/`** *(new)* | Color, NormalGL, Roughness | Light grey concrete / sintered regolith masonry & viaducts |
| **`Rubber004/`** *(new)* | Color, NormalGL, Roughness | Dark ribbed rubber for accordion bellows vestibules & airlock mats |

### 3D Model Kits — Kenney.nl (CC0 1.0)
| Folder | Source | Contents |
|---|---|---|
| **`kits/kenney-space-kit/`** *(new)* | https://kenney.nl/assets/space-kit | 153 low-poly `.glb` space models + `License.txt` (ready for future Mars/Moon surface props, O'Neill/Stanford landmarks, and quick prototyping) |

### Planetary Imagery — NASA Earth Observatory (Public Domain)
| Path | Description |
|---|---|
| `textures/earth/nasa_blue_marble_2048.jpg` | *Blue Marble (2002)* 2048×1024 equirectangular true-color Earth map |
