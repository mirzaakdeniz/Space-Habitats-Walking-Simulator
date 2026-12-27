# Martian Crater Maglev Centrifuge Habitat ("Ares Express") — Technical Specification

## 1. Scientific Physics Basis (`Mars Gravity + Spin = 1.000g`)

| Parameter | Value | Formula / Rationale |
|---|---|---|
| Mars surface gravity (`G_MARS`) | `3.721 m/s²` (`0.3794g`) | Mean equatorial Martian gravity along `-Y` |
| Target floor gravity (`G_STANDARD`) | `9.80665 m/s²` (`1.000g`) | Strictly perpendicular to the residential cabin floor |
| Required centrifugal accel (`a_c`) | `9.07329 m/s²` | $\sqrt{g_{\text{Earth}}^2 - g_{\text{Mars}}^2}$ |
| Exact bank angle (`BANK_ANGLE_RAD`) | **`67.70°`** (`1.18157 rad`) | $\arctan(a_c / g_{\text{Mars}})$ |
| Crater track radius (`TRACK_RADIUS`) | **`300.0 m`** (`600.0 m` diameter) | Large enough to keep vestibular spin **below 2.0 RPM** |
| Circumference | `1,884.96 m` | $2\pi R$ |
| Angular velocity (`ω`) | `0.173913 rad/s` | $\sqrt{a_c / R}$ |
| Spin rate (`DEFAULT_MARS_RPM`) | **`1.661 RPM`** | Well below the NASA ~2 RPM comfort threshold |
| Maglev cruise speed (`v`) | **`52.17 m/s` (`187.8 km/h`)** | $\omega R$ (`36.13 s` per full lap) |
| Head-to-waist gravity gradient | `1.000g` floor → `0.998g` waist | Natural radius drop of `~0.93 m` inside the banked coach |

### Rotating Reference Frame Implementation
- **Spin axis:** `+Y` (`omega_vec = Vector3(0, omega, 0)`).
- **Single residential wagon:** Fixed at world `(300.0, 0.0, 0.0)` inside `WagonPivot` tilted by `rotation.z = +67.70°` for **zero-jitter walking and physics**.
- **MartianWorld:** The entire `600 m` crater, banked captive-C maglev guideway, `180`-arch steel-and-glass train-shed dome, and Central Martian Base rotate around `+Y` by `rotation.y -= omega * delta` every physics frame so **the train is actively running at `187.8 km/h` the instant you spawn**.
- **Active Trunnion Gimbal Tilt:** When switching speed presets (`[1]`–`[4]` or `[` / `]`), `WagonPivot` smoothly tilts to the new equilibrium angle $\arctan(\omega^2 R / g_{\text{Mars}})$ while the lower superconducting bogies remain locked to the `67.70°` captive C-rails. At `0.00 RPM` ("Station Stop"), Mars still provides **`0.379g`** (never Zero-G).

---

## 2. Maglev Engineering (`Superconducting EDS + LSM + Captive C-Rails`)
- **Guideway:** Continuous `180`-segment sintered Martian basalt concrete viaduct anchored to the graded `y = -5.5 m` rim shelf by `180` structural steel piers (`y = -6.8 m` to `-0.8 m`, flush against the viaduct underside).
- **Propulsion:** **`360` laminated copper LSM stator coil blocks** spaced every `1.0°` (`5.24 m`) along the banked centerline, pushing against the bogie's central reaction platen — zero wheels, zero rail friction, zero wear.
- **Levitation & Fail-Safe Containment:** Twin continuous steel **captive wrap-around C-rails** spaced `5.7 m` apart with outer retention lips. Twin **cryogenic superconducting EDS bogies** (`z = ±11.5 m`, liquid-helium dewars) hover with a crisp **`62 mm` air gap** above the rails and include glowing cyan coil status strips visible right through the cabin's glass floor inspection viewport (`z = -12.0 m`).

---

## 3. Arched Steel-and-Glass Train-Shed Dome
- Continuous **`360°` pressurized annular vault** (`26.0 m` wide span, `r = 287..313 m`, rising `25.5 m` from `y = -6.0 m` footings to `y = +19.5 m` apex) — generous `6–14 m` clearance around all corners of the `67.7°`-banked coach.
- **`180` heavy Warren-truss steel arch bays** (`MultiMeshInstance3D`, every `2.0°` = `10.47 m`) featuring outer/inner curved I-beam chords, radial webs, diagonal bracing, bolted abutment piers, and overhead tension tie-rods.
- **`9` continuous longitudinal steel purlin rings** + twin `2.6 m` basalt retaining parapet walls + continuous **Fresnel architectural glass shell** (`architectural_glass.gdshader`).

---

## 4. Central Martian Base (`y = -26.0 m` crater floor)
- **3 interconnected hemispherical geodesic habitat domes** (Command Dome `R = 13 m`, West Hab `R = 8.5 m`, East Lab `R = 8.5 m`) with glowing warm equatorial window belts and ribbed airlock tunnels.
- **56-panel tilted photovoltaic solar farm** (`MultiMeshInstance3D`, west 4×8 & east 4×6 arrays).
- **ISRU Sabatier plant & 6-tank cryogenic LOX/CH₄ farm** with blue/orange manifold piping and distillation tower.
- **Kilopower nuclear fission station** with `6` vertical white heat-rejection radiator fins.
- **Octagonal blast landing pad** with `8` amber perimeter lights and a `17 m` **vertical Mars Lander** (gold Kapton descent stage, white ascent hull, 4 landing legs).
- **Deep-space high-gain dish & `28 m` comms mast** with blinking red beacon.
- **6-wheeled pressurized Mars Rover** parked on the graded basalt service road.

---

## 5. Long-Term Residential Maglev Wagon (`"ARES EXPRESS · HAB-01"`)
- **Dimensions:** `8.0 m` clear interior width × `34.0 m` length × `3.55–3.85 m` vaulted ceiling.
- **Key Zones:**
  - **Bow Observation Cockpit (`z = -17..-10.5`):** 3-pane panoramic windshield, curved navigation console with 3 cyan telemetry screens, 2 interactive bow seats, and a **`2.4 × 3.2 m` floor glass Maglev Inspection Viewport** directly over the forward bogie & copper LSM coils.
  - **Crater-View Lounge (`z = -7.8..+1.5`, left):** 2 crimson lounge sofas (interactive `Bench`), oak floor inlay, white Tulip coffee table facing down into the crater.
  - **Galley & Dining Counter (`z = -7.2..-1.2`, right):** White counter, dark slate top, espresso/water unit, 2 barstools.
  - **Vertical Hydroponic Atrium (`z = -0.4..+4.0`, right):** 3 framed glass-fronted 4-tier racks filled with lush greenery under warm grow lights.
  - **Crew Sleeping Alcove & Study (`z = +3.5..+10.2`):** Half-height oak/glass privacy screen, raised bed platform, wardrobe, desk & monitor, bookshelf.
  - **Aft Coriolis Physics Zone & Coupling Airlock (`z = +10.5..+17.0`):** Drop target pad (`[F]` throw / `[G]` drop) and circular pressurized inter-car airlock bulkhead with glass porthole.
- **Watertight Colliders:** `176` generated `ConcavePolygonShape3D` trimesh colliders (all `backface_collision = true`).
