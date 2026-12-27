# Marius Hills Lunar Lava Tube Habitat — Technical Specification

## 1. Scientific Reference & Physics
Inspired by the user-provided **Marius Hills / Mare Tranquillitatis** cutaway concept (`Inspo/Lunar Lava Tube Habitat/4gejuutojyyf1.jpeg`) and **Feng et al. (2024)**, *"A comprehensive review of lunar lava tube base construction and field research on a potential Earth test site"*, *International Journal of Mining Science and Technology* 34 (2024) 1201–1216:

| Parameter | Value | Scientific Basis |
|---|---|---|
| Lunar surface gravity (`G_MOON`) | **`1.622 m/s²` (`0.1654g`)** | Non-rotating planetary surface (`0.00 RPM`) |
| Vertical jump height (`v₀ = 4.4 m/s`) | `~5.97 m` (`5.4 s` hang time) | Verified with in-cavern `2 m / 4 m / 6 m` Jump Lab gauge |
| Subterranean thermal environment | **`17°C` constant** | Diviner / Horvath et al. thermal stability inside shielded pits |
| Radiation & micrometeorite shielding | Negligible dose | `>6 m` basalt overburden blocks GCRs, SPEs & micrometeorites |
| Skylight pit opening | `R = 22.0 m` (`44.0 m` dia) | Comparable to Marius Hills Hole (`~49–58 m × 40 m` deep) |
| Pit depth | **`40.0 m`** (`y = 0.0` → `-40.0 m`) | Stratified volcanic basalt shaft with lower cavern flare |
| Subterranean lava tube cavern | `180 m × 52 m × 25 m` vault | Arched basalt tube (`x ∈ [-90, +90]`, `floor y = -40 m`, `vault y = -15 m`) |

---

## 2. Surface Geodesic Glass Dome & Lunar Base (`y = 0.0 m`)
- **Surface Glass Dome:** `50.0 m` diameter (`R = 25.0 m`, `14.0 m` high), triangulated steel geodesic frame (`16` meridians × `5` latitude rings + diagonal braces), continuous Fresnel glass shell (`lunar_dome_glass`).
- **Walkable Ring Concourse & Bridge:** Solid `sintered_plaza` observation ring (`r = 10.6..24.8 m`) with glass-and-steel safety balustrade overlooking the `40 m` shaft, plus a North Access Bridge (`z ∈ [-11.0, -2.86]`) flush with the elevator top landing.
- **External Lunar Surface Base (visible through glass):**
  - `48`-panel tilted solar photovoltaic array (`MultiMeshInstance3D`)
  - `2` pressurized 6-wheeled white lunar rovers & twin parabolic comms dishes
  - `3` regolith-shielded surface habitat modules
  - Northeast launchpad with vertical lunar lander & cyan beacons
  - **NASA Blue Marble Earth** (`nasa_blue_marble_2048.jpg`) hanging in the pitch-black airless starfield sky (`world/lunar_sky.gdshader`).

---

## 3. Open-Top Two-Button Platform Elevator (`openPlatformElevator.ts`)
- **Stops:** **`-40.0 m`** (Lava Tube Skylight Plaza) ↔ **`0.0 m`** (Surface Glass Dome Concourse).
- **Platform:** Completely **open-top** `5.6 m × 5.6 m` deck with waist-high glass/aluminum safety balustrades on East/West/South edges, wide open North boarding edge, and **twin ringed cylindrical guide towers** flanking `x = ±3.32 m`.
- **TWO Distinct Physical 3D Buttons:**
  - **`▲ UP` (green-cyan glow, `btn_up_glow`):** Ascends to Surface Glass Dome (`0.0 m`).
  - **`▼ DOWN` (warm-amber glow, `btn_down_glow`):** Descends to Lava Tube Plaza (`-40.0 m`).
  - Mounted on the **moving platform control pedestal** AND on **landing call pedestals** at both levels. Selected cleanly using camera aim-ray + proximity scoring (`[E]` to press).

---

## 4. Subterranean Cavern Zones (`y = -40.0 m`)
- **Center Skylight Arrival Plaza (`x ∈ [-18, +18]`):** Sunlit apron directly under the `40 m` pit shaft with interactive benches, cyan perimeter ring, and signage.
- **West Wing (`x ∈ [-82, -18]`):** Terraced 2–3 story modular cubic residential apartments with glowing warm windows & rooftop gardens, lush CC0 `Grass004` park lawns, `12` park trees, and the **`0.165g` Jump Lab** (`2 m / 4 m / 6 m` gauge post).
- **East Wing (`x ∈ [+18, +82]`):** Hydroponic crop beds, `3` glowing emerald-green algae photobioreactor silos, `4` vertical tomato & vine farm towers with red clusters & grow lights, in-situ basalt boulders, and the **ISRU Bay** featuring a bright-yellow **overhead bridge gantry crane** + `3` horizontal white cryo tanks.

---

## 5. Startup Habitat Selector Launcher (`ui/launcherMenu.ts`)
- Launches on startup with 3 interactive side-by-side station cards (`[1]` Lunar Lava Tube, `[2]` Martian Crater Maglev, `[3]` 1952 Von Braun Rotating Wheel, `[Esc]` Quit).
- Accessible anytime in-game via `[Esc]` → **Return to Main Launcher** or direct CLI shortcut: `run_station.bat lunar | mars | vonbraun`.

---

## 6. CC0 PBR Textures Used (ambientCG, CC0 1.0 Public Domain)
- `Rock035` (`NormalGL`, `Roughness`) — volcanic basalt relief
- `Gravel035` (`Color`, `NormalGL`, `Roughness`) — lunar mare regolith & slate-grey basalt albedo
- `Grass004` (`Color`, `NormalGL`, `Roughness`) — subterranean park lawns
