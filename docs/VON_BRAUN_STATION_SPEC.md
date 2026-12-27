# 1952 Wernher von Braun Space Station — Scientific Specification & Sector Map

Primary visual reference: [`docs/references/von_braun_1952_bonestell.jpg`](references/von_braun_1952_bonestell.jpg) (NASA MSFC-71-PD-4000-130, Chesley Bonestell, 1952 *Collier's* series *"Man Will Conquer Space Soon!"*).

---

## 1. Verified Historical & Scientific Parameters

| Parameter | Historical Spec | Our Implementation (`baseHabitat.ts` / `inertialUniverse.ts`) |
|---|---|---|
| **Outer Diameter** | `250 ft` (~`76.2 m`) | `OUTER_RADIUS = 38.1 m` (`76.2 m` diameter) |
| **Interior Decks** | `3` decks (2 living/working + 1 outer utility ring) | Deck A (`R=36.6 m`), Deck B (`R=33.4 m`), Deck C utility (`R=36.6–38.0 m`) |
| **Pressurized Volume** | `18,400 m³` | Multi-deck torus + 2 radial spokes + hollow hub |
| **Spokes** | `2` opposite radial transfer tubes | Spoke Alpha (`90°`, `+Y`) & Spoke Beta (`270°`, `-Y`) with glass elevators |
| **Central Hub** | Spherical docking nave w/ despun axial boom | `HUB_RADIUS = 5.5 m` hollow Zero-G atrium + despun boom & Space Taxi |
| **Rotation Speed** | `3.00 RPM` (`ω = 0.31416 rad/s`) | Default `3.00 RPM` (presets: `4.94` Earth 1G, `2.00` Lunar, `0.00` Zero-G) |
| **Artificial Gravity** | `~1/3 g` (~`0.37–0.38 g`) | `0.368 g` Deck A, `0.336 g` Deck B, `0.383 g` outer rim |
| **Orbital Altitude** | `1,075 mi` (`1,730 km`) circular | Exact `103.71°` Earth angular diameter (scaled `1:4000`) |
| **Orbital Period** | `2 hours` (`7,200 s`), terminator sun-synchronous | Earth rotates/drifts at `TAU / 7200 rad/s` |
| **Atmosphere** | `0.50 atm He/O₂` (lighter, lower decompression risk) | Displayed in telemetry HUD (`0.50 atm He/O₂`) |
| **Power Plant** | Parabolic solar mirror heating mercury (`700 °C`, `500 kWe`) | Sunward `+Z` concave mirror trough + glowing amber mercury boiler ring |
| **Life Support** | `23 m² × 3 cm` Chlorella algae CO₂→O₂ tanks | Illuminated emerald photobioreactor tanks in Sector 03 |
| **Crew** | `~80` crew | Quarters & mess in Sector 04 |
| **Structure & Exterior** | Inflatable nylon/rubber torus, 3 cm offset meteoroid bumper, matte-white w/ dark outer band | Matte-white segmented exterior + dark equatorial band + portholes |

---

## 2. Sector-by-Sector Map (12 × 30° Sectors)

| Sector | Center Angle | Name | Accent | Current Key Features |
|---|---|---|---|---|
| **01** | `90°` (`+Y`) | **Spoke Alpha Lobby** | Cyan | Opening into Spoke Alpha shaft + Elevator Alpha (`Deck A ↔ B ↔ Hub`) |
| **02** | `60°` | **Earth Observation** | Cyan | Optical telescopes pointing out observation windows |
| **03** | `30°` | **Algae Life-Support** | Green | 6 glowing emerald Chlorella photobioreactor tanks |
| **04** | `0°` (`+X`) | **Crew Quarters · Ramp** | Amber | Curved walkable Deck A ↔ B ramp + viewpoint bench |
| **05** | `330°` | **Coriolis Physics Lab** | Cyan | **Player spawn**, open Deck B drop balcony, bullseye mat, cyan plumb laser, bench |
| **06** | `300°` | **Comms & Computers** | Amber | Retro-futurist mainframe cabinets with glowing console screens |
| **07** | `270°` (`-Y`) | **Spoke Beta Lobby** | Cyan | Opening into Spoke Beta shaft + Elevator Beta (`Deck A ↔ B ↔ Hub`) |
| **08** | `240°` | **Solar Power Control** | Amber | Window overlook toward sunward parabolic mirror & mercury boiler |
| **09** | `210°` | **Medical & Vestibular** | Cyan | Clean bay alcove (ready for Phase 2 medical beds/diagnostics) |
| **10** | `180°` (`-X`) | **Obs Lounge · Ramp** | Amber | Curved walkable Deck A ↔ B ramp + observation bench |
| **11** | `150°` | **EVA & Logistics** | Amber | Stylized white EVA pressure suits & helmets |
| **12** | `120°` | **Command Bridge** | Cyan | Pedestal with glowing cyan orbital ring holo-model |

---

## 3. Visual Notes From Bonestell Painting (`von_braun_1952_bonestell.jpg`)

Comparing our Session 1 external orbit shot (`docs/devlog_shots/session1_external_orbit.png`) against Chesley Bonestell's 1952 painting:
- **Outer Rim:** Bonestell shows a thick, high-contrast **black equatorial band** with clusters of rectangular exterior access/window panels flanking it.
- **Spoke-to-Rim Joints:** White spokes have a gentle flared fillet where they join the inner ring wall.
- **Central Hub:** Classic **smooth white sphere** with a dark equatorial bearing stripe separating the rotating nave from the despun axial mast.
- **Despun Antenna Boom:** Features a compact lattice mast and **two small radar/comms dish antennas** in addition to the docked Space Taxi / ferry.
- **Parabolic Mirror:** Projects proudly out from the sun-facing side with a clean curved profile and visible support struts.

---

## 4. Phase 2 Polish Backlog (Prioritized)
1. **Deck B Drop Balcony Safety Railings (Sector 05)** + metric edge markings (`0.0 m`, `-0.5 m`, `-1.0 m`).
2. **Ramp Cutout Railings (Sectors 04 & 10)** + clear `TO DECK B` / `TO DECK A` wall signage.
3. **Elevator Call Panels** at Deck A, Deck B, and Hub entrances so a cab parked elsewhere can be summoned with `[E]`.
4. **Spoke Hub Transition Polish:** Handrails/grab straps inside the Zero-G Hub + subtle flared spoke-to-ring collars.
5. **Exterior Bonestell Upgrades:** Spherical hub shell option, dual comms dish antennas on despun mast, exterior hull seam rings & clustered access panels.
6. **Sector Interior Dressing:** Populate Sector 04 (bunks/tables), Sector 08 (solar turbine gauges), Sector 09 (medical bay exam table & screens), and add animated blinking/scrolling LEDs + Deck C water-ballast flow shader.
7. **New Coriolis Toys:** Radial flare/tracer launcher aimed toward Zero-G axis + suspended Foucault/Coriolis pendulum in Sector 05.
