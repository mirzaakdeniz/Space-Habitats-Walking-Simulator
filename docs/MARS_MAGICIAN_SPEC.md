# MAGICIAN — Mars Artificial Gravity Habitat with Centrifugation (2024 IEEE)

Technical specification based on **Arias, Hester, Long, Diaz-Artiles et al. (Texas A&M University / UC Davis, 2024 IEEE Aerospace Conference)** (`Inspo/Mars Artificial Gravity Habitat with Centrifugation/Mars_Artificial_Gravity_Habitat_with_Centrifugation_MAGICIAN.pdf`).

## 1. Exact Physics & Track Parameters
| Parameter | Value | PDF Reference |
|---|---|---|
| Site | **Elysium Planitia, Mars** (`4.502°N, 135.623°E`) | NASA InSight site (Sec. 4) |
| Mars surface gravity | `3.721 m/s²` (`0.3794g`) along `-Y` | Fig. 2 |
| Circular track radius | **`33.1 m`** (`66.2 m` dia, `207.97 m` circumference) | Abstract & Sec. 3 |
| Nominal spin rate | **`5.00 RPM`** (`ω = 0.5236 rad/s`, `12.0 s` rev) | Abstract & Sec. 4 |
| Tangential velocity | **`17.33 m/s` (`62.4 km/h`)** | Req 4.001.001 (`17.28–17.3 m/s`) |
| Centrifugal acceleration | `9.075 m/s²` | Fig. 2 (`9.08 m/s²`) |
| Resultant floor gravity | **`1.000g`** (`9.808 m/s²`) perpendicular to floor | Fig. 2 |
| Track cant / bank angle | **`67.70°`** from vertical | Req 4.002 (`67.7°`) |
| Head-to-waist gradient | `1.000g` floor → `0.984g` waist (`R = 32.5 m`) | Real short-radius physics! |
| Cabin atmosphere | **`9.4 psia · 28.5% O₂ / 70.5% N₂ · 18–26°C`** | Sec. 4 Life Support |

## 2. 7-Module Walkable Train Architecture (`Table 1` & `Fig. 5`)
Each module is a `5.0 m` OD × `8.0 m` cylindrical pressure vessel (`20 g/cm²` white polyethylene radiation shell) enclosing a `4.0 m × 3.0 m` habitable interior, joined at `15.6°` pitch by **6 ribbed inter-module bellows vestibules** (walkable end-to-end, ~62 m total). Underneath sit rail bogies + third-rail power shoes with glowing electric-violet **Plasma Broom** dust-clearing emitters:

1. **Module 01 · Command** — Panoramic bow observation bulkhead looking straight down the rushing `67.7°` track, triple flight/comms screens (`10 Tb/day`, `300 Mbps`), interactive Commander Chair, standing crew.
2. **Module 02 · Galley** — 6-seat crew dining table (interactive `Bench`), food prep counter, AWP potable water dispenser.
3. **Module 03 · Living Quarters** — 6 recessed personal crew sleep alcoves (3 inner, 3 outer) with wood privacy dividers and reading lights.
4. **Module 04 · Recreation / Hygiene** — 1g exercise ergometer & resistance rig + enclosed shower stall, stainless vanity sink, and laundry unit.
5. **Module 05 · Laboratory & Medical** — Geological core-sample glovebox, **4-column MABR Biological Water Processor (`BWP`)** / `TAS`, medical exam bed & vital signs screen, crew scientist.
6. **Module 06 · Storage & ECLSS** — Color-coded Cargo Transfer Bags (`CTB`s), **NORS `O₂`/`N₂` tank rack**, and **ITCS 60/40 Water/Propylene-Glycol** copper/blue coolant pipe manifold.
7. **Module 07 · Transportation & Staged Airlock (`Fig. 10`)** — 4 white EVA suits with gold visors, bulkhead partition, Transition Airlock with glowing cyan **Electrodynamic Dust Shield (`EDS`)** floor grating, and aft docking hatch.

## 3. Rotating Surface Complex (`ElysiumWorld`)
- **Aluminum 6061-T6 Circular Track (`R = 33.1 m`, `67.7°` cant)** with twin rails, copper third rail, ring girder, and **exact `16` vertical + slanted support pylons** with regolith footings (Sec. 4 Final Design).
- **Twin `65 m` Sweeping Transitional Ramps** untwisting smoothly from **`67.7°` → `0.0°` horizontal** into the **Stationary Platform** (Surface Mudroom Airlock, Garage, backup NORS tanks, telerobotic forklift rover).
- **Power Complex (Page 7):** **`7` NASA KRUSTY Kilopower Nuclear Reactors (`70 kW`)** with umbrella radiator discs, **`118 m²` α-SiGe Solar Membrane Array (`20 kW`)**, and **`6,700 kg` Solid-State Battery Vault**.
- **Surface Operations:** Vertical **Food Supply Cargo Rocket** (`500`-day pallets), **MOXIE `O₂` Unit**, **Earth-Mars High-Gain Dish**, cratered **Elysium Planitia** terrain with scattered basalt rocks, and standing EVA astronauts.

## 4. Batched `MeshKit` Implementation
- Built using `src/core/meshKit.ts` (matching the batched-per-material draw-call efficiency, chamfered boxes, lathed vessels, pipes, and open truss girders).
- Launcher upgraded to a **2×2 grid** (`src/ui/launcherMenu.ts`) supporting all **4** habitats (`[1]`–`[4]` or `?habitat=magician|lunar|mars|vonbraun`).
