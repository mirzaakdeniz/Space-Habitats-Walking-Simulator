# Roadmap & TODO

This living checklist tracks every phase from the playable Von Braun vertical slice through multi-habitat expansion and standalone `.exe` public release.

---

## Phase 1: Vertical Slice — 1952 Von Braun Station ✅ DONE
- [x] Research verified 1952 Wernher von Braun specifications (Collier's / NASA MSFC-9132079)
- [x] Download & verify CC0 PBR textures (`ambientCG`) and NASA Public Domain *Blue Marble*
- [x] Create TypeScript + Three.js + Rapier3D + Vite project (`web-sim/`) with `CREDITS_AND_LICENSES.md` and `run_web_sim.bat`
- [x] Implement exact rotating-frame physics (`BaseHabitat`: centrifugal + Coriolis + effective g)
- [x] Build procedural 1952 wheel (12 sectors, Decks A/B/C, 2 spokes, Zero-G hub, parabolic solar mirror, mercury boiler)
- [x] Build `InertialUniverse` (procedural star sky shader, Sun, 103.7° Earth w/ atmospheric limb glow, despun collar + Space Taxi)
- [x] Build `StationPlayer` (curved-gravity FPS, Zero-G 6-DOF, binoculars rangefinder, orbit cam, presets)
- [x] Build `SpokeElevator` (2 interactive glass radial cabs carrying player smoothly across Deck A ↔ Deck B ↔ Hub)
- [x] Build `CoriolisBall` (custom rotating-frame physics, 3D trajectory ribbon, drift readout)
- [x] Build `ProceduralAudio` (100% original synthesized hum, footsteps, chimes, bounces)
- [x] Build `StationHUD` (telemetry card, Coriolis readout, rangefinder, Esc settings menu)
- [x] Automated verification (Vitest `14/14 passed` across all 4 habitats) + visual screenshot inspection & fixes
- [x] Create persistent `docs/` knowledge base + download NASA Public Domain reference images

---

## Phase 2: Von Braun Station Polish & Museum-Grade Accuracy (Next!)
- [ ] **Safety railings** (glass + brushed steel) around Sector 05 Deck B drop balcony and Sector 04/10 ramp cutouts
- [ ] **Elevator call panels** on Deck A, Deck B, and Hub walls so players can summon a cab that's parked at another stop
- [ ] **Deck B lighting & signage** improvements (clear `DECK B · OBSERVATORY` signs, drop-balcony metric edge markers `0.0 m`, `-0.5 m`, `-1.0 m`)
- [ ] **Richer interior trim** inspired by `docs/references/iss_cupola_interior.jpg` and `iss_harmony_interior.jpg` (chamfered window mullions, overhead cable/pipe trays, handrails along spoke shafts & walls, grab straps in Zero-G hub)
- [ ] **Animated life & micro-details**: pulsing/scrolling telemetry displays in Comms/Bridge, gently shimmering algae tanks (Sector 03), subtle flowing shader on Deck C water-ballast pipes, rotating warning beacon on despun docking boom
- [ ] **New interactive physics toys**:
  - [ ] Flare / tracer dart launcher aimed toward the central Zero-G axis (watch it spiral!)
  - [ ] Suspended Coriolis pendulum / plumb-bob in Sector 05
- [ ] **Exterior Bonestell polish** (comparing against `docs/references/von_braun_1952_bonestell.jpg`):
  - [ ] Subtle inflatable-segment seam rings around white torus exterior
  - [ ] Exterior thermal radiator panels & porthole window frames
  - [ ] Fix tiny `2 ObjectDB instances leaked at exit` warning in headless test runs
- [ ] **Optional 3rd-person orbit polish**: add smooth camera damping and subtle label showing station RPM/diameter in Orbit view

---

## Phase 3: Multi-Habitat Platform & Reusable Generators
- [x] **Main Menu / Habitat Selector** (`web-sim/src/ui/launcherMenu.ts`) allowing seamless switching between all 4 live habitats
- [ ] **Refactor shared props & utilities** into reusable `web-sim/src/core/` / generator modules:
  - `flatToCurved.ts` (wraps flat `(x, y, z)` coordinates onto any habitat surface)
  - `architecture.ts` (arches, ramps, stairs, glass railings, benches, console desks)
  - `cityBuilder.ts` (low-poly/Portal-2 houses, mid-rise towers, lit window shaders)
  - `natureBuilder.ts` (`THREE.InstancedMesh` trees, parks, farmland patches, rivers)
- [ ] **Vehicles & Shared Transit**:
  - [ ] Electric bicycle (feel spinward heavier vs. anti-spinward lighter at speed!)
  - [ ] Automated open-top ring tram/train (for larger habitats like Kalpana One / Stanford Torus / O'Neill Cylinder)
- [ ] **Day / Night Sun-Mirror Dial** (noon → sunset → night with glowing city windows overhead)

---

## Phase 4: Additional Scientifically Accurate Habitats
Pre-computed parameters for `1.00g` at the rim ($g = \omega^2 R \Rightarrow \text{RPM} = \frac{60}{2\pi}\sqrt{g/R}$):

| # | Habitat | Radius `R` | Width / Length | RPM for 1.0g | Default Feel | Reference Image in `docs/references/` |
|---|---|---|---|---|---|---|
| 1 | **Von Braun Wheel (1952)** | `38.1 m` (Deck A `36.6 m`) | `7.6 m` wide | `4.94 RPM` | `3.00 RPM` (`0.37g`) | `von_braun_1952_bonestell.jpg` |
| 2 | **Kalpana One** | `250 m` | `325 m` long | `1.89 RPM` | `1.89 RPM` (`1.00g`) | — (short stubby cylinder) |
| 3 | **Stanford Torus** | `830 m` (rim `~895 m`) | `130 m` tube dia | `1.04 RPM` | `1.00 RPM` (`0.93g`) | `stanford_torus_cutaway.jpg`, `stanford_torus_interior.jpg` |
| 4 | **Bernal Sphere** | `250 m` (equator) | `500 m` sphere | `1.89 RPM` | `1.89 RPM` (`1.00g`) | `bernal_sphere_cutaway.jpg` |
| 5 | **O'Neill Cylinder** | `3,200 m` | `32 km` long (scaled?) | `0.53 RPM` | `0.53 RPM` (`1.00g`) | `oneill_cylinder_interior.jpg` |
| 6 | **Hollowed Asteroid** | `~200 m` | `~600 m` cavity | `2.11 RPM` | `1.30 RPM` (`0.38g` Mars) | — |
| 7 | **Lunar Crater Dome** | `~300 m` dome | static Moon `0.165g` | `0 RPM` | Static `0.165g` | — |
| 8 | **Martian Crater Maglev Centrifuge ("Ares Express")** ✅ | `300 m` (`600 m` dia) | `1,885 m` ring, `8 m × 34 m` wagon | `1.66 RPM` (1.00g net) | `1.66 RPM` (`187.8 km/h`, `67.7°` bank) | See `docs/MARTIAN_MAGLEV_SPEC.md` |
| 9 | **Marius Hills Lunar Lava Tube Habitat** ✅ | `R = 22 m` pit, `50 m` dome | `180 × 52 × 25 m` cavern, `-40 m` | `0 RPM` (Moon `0.165g`) | Static `0.165g`, open-top 2-button elevator | See `docs/LUNAR_LAVA_TUBE_SPEC.md` |
| 10 | **MAGICIAN Mars Centrifuge (2024 IEEE)** ✅ | `33.1 m` (`66.2 m` dia) | `7` walkable `5 × 8 m` modules | `5.00 RPM` (`1.00g` net) | `5.00 RPM` (`17.3 m/s`, `67.7°` cant) | See `docs/MARS_MAGICIAN_SPEC.md` |

---

## Phase 5: Audio, Performance, License Audit & Public Release
- [ ] Spatial 3D audio (`PannerNode` in Web Audio API) for elevator motor hum, algae bubbling, mainframe fans, and dock beacon
- [ ] Performance profiling on integrated GPU / low-spec target (60 FPS locked at 1280×720)
- [ ] Automated license audit confirming **zero** non-CC0/non-PD files inside `web-sim/`
- [ ] Publish production `vite build` web bundle + `CREDITS_AND_LICENSES.md` + `README.md`
