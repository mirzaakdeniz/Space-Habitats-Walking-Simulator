# Visual Style Guide — Portal 2 / Mid-2000s Industrial Sci-Fi

Target bar: **Portal 2 / Half-Life 2 / early-2010s clean industrial** — crisp, readable, timeless, and lightweight enough to run smoothly on integrated GPUs and modest laptops even inside huge future habitats.

---

## 1. Visual Principles
- **Clean Silhouettes & Strong Readability:** Prefer bold architectural ribs, clean bulkhead arches, recessed window bays, and clear directional signage over noisy micro-detail.
- **Warm vs. Cool Contrast:** Use cool overhead strips (`#d6eeff`) and cyan accents (`#38d4ff`) along technical/observatory/spinward surfaces; warm strips (`#fff2dc`) and amber accents (`#ff9e2c`) for crew, power, and anti-spinward cues; emerald green (`#22e07a`) for Chlorella algae life-support.
- **PBR Surface Realism Without Heavy Cost:** 1K-resolution CC0 PBR maps (`Color`, `NormalGL`, `Roughness`, `Metalness`, `AO`) with **8× anisotropic filtering** keep curved metal floors razor-sharp at grazing angles.
- **Never Pitch Black, Never Blown Out:** Space outside windows is dark, so interiors must feel purposefully illuminated with soft cool-blue ambient fill and localized light strips.

---

## 2. PBR Material Calibration (`web-sim/src/world/materials.ts`)

Important real-time rendering rule: without baked IBL/reflection probes, very high `metallic` values reflect the dark space sky and turn interior floors black. Use these calibrated ranges:

| Material Key | Source CC0 Set | Albedo Tint | Normal Scale | Metallic | Roughness | Usage |
|---|---|---|---|---|---|---|
| `wall_panel_clean` | `MetalPlates017A` | `#f5f8fc` | `0.70` | `0.16` | `0.85` | Primary Portal-2 clean octagonal sci-fi wall panels |
| `bulkhead_plate` | `MetalPlates004` | `#dce4ec` | `0.75` | `0.28` | `0.85` | Bulkhead arches, soffits, spoke shaft walls |
| `floor_diamond` | `DiamondPlate008C` | `#b4c0cc` | `0.85` | `0.34` | `0.88` | Industrial promenade & ramp decking |
| `dark_steel` | `Metal010` | `#5a6470` | `0.75` | `0.48` | `0.85` | Structural ribs, window frames, racks, pedestals |
| `exterior_white` | `MetalPlates004` | `#f2f4f7` | `0.55` | `0.14` | `0.45` | 1952 Bonestell matte-white thermal torus hull |
| `exterior_band` | `Metal010` | `#2a313a` | `0.65` | `0.65` | `1.0` | Prominent dark equatorial outer rim band |
| `solar_mirror` | Procedural | `#e8eef5` | — | `0.96` | `0.08` | Sunward parabolic solar concentrator trough |
| `glass_window` | Procedural Alpha | `rgba(0.55,0.78,0.92,0.20)` | — | `0.15` | `0.06` | Observation portholes, hub dome, skylights |
| `floor_grate_glass` | Procedural Alpha | `rgba(0.45,0.66,0.80,0.28)` | — | `0.15` | `0.12` | Deck A glass inspection strips over Deck C pipes |

**Emissive Accents (balanced for ACES + subtle bloom):**
- `light_warm`: `#fff2dc` (`energy = 1.55`)
- `light_cool`: `#d6eeff` (`energy = 1.45`)
- `accent_amber`: `#ff9e2c` (`energy = 1.85`)
- `accent_cyan`: `#38d4ff` (`energy = 1.75`)
- `algae_green`: `#22e07a` (`energy = 1.45`)
- `mercury_glow`: `#ff6b2b` (`energy = 2.15`)

---

## 3. Environment, Lighting & Shadows (`web-sim/src/main.ts`)
- **Renderer:** Three.js WebGL2 (`PCFShadowMap` `1024×1024`, DPR capped at `1.5`).
- **Tonemapping:** `ACESFilmicToneMapping`
- **Fill & Point Lights:** Balanced `HemisphereLight` paired with `PointLight(..., decay = 1.0–1.2)` (avoiding `decay = 2` falloff inside large white habitats).
- **Shadow Budget:** Keep `castShadow = false` on dense batched `MeshKit` detail meshes.

---

## 4. Performance Budgets for Large Future Habitats
When building multi-hundred-meter habitats (Kalpana One, Stanford Torus, O'Neill Cylinder):
1. **Batch repeated props with `THREE.InstancedMesh`** (trees, streetlights, benches, windows, solar cells, buildings).
2. **Merge static architecture per material** with `MeshKit` (`BufferGeometry`) → aim for `< 150` draw calls per habitat view.
3. **Never put `PointLight`s on every lamp!** Use emissive strips for visual fixtures and spaced non-shadowing fill lights.
4. **Use chunked visibility or simple distance fog** in kilometer-scale cylinders (plus atmospheric haze tinting near the central axis, matching Don Davis's O'Neill paintings).
5. **Keep textures at 1K (512–1024 px) for tiling materials** and max 2K for planetary maps.

---

## 5. UI / HUD Aesthetic (`web-sim/src/ui/hud.ts`)
- Translucent dark-slate cards: `rgba(12, 20, 31, 0.78)` with crisp 1 px `#479ed9` (45% alpha) border, `4 px` corner radius — **no `backdrop-filter: blur(...)`** on live-updating WebGL cards (prevents per-frame canvas re-blur stutter).
- Bottom controls strip always needs a dark pill backing so it remains 100% readable over bright Earth clouds!
- Keep center crosshair minimal (4 px white dot); show rangefinder telemetry only while holding Right Click.
