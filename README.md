# Space Walking Simulator

**[▶ Play Live Browser Demo](https://mirzaakdeniz.github.io/Space-Habitats-Walking-Simulator/)**

A scientifically accurate, first-person **space habitat walking simulator** built with **TypeScript, Three.js, Rapier3D, and Vite** (`web-sim/`), focused on **feeling human scale** and **experiencing real spin gravity & Coriolis physics** inside classic rotating stations and planetary habitats.

> **New Developer or AI Session?**  
> Start by reading **[docs/PROJECT_BIBLE.md](docs/PROJECT_BIBLE.md)** — it contains the full project vision, copyright rules, repository map, exact CLI commands, and current state.

## Quick Launch
Double-click **`run_web_sim.bat`** in this folder, or run:
```powershell
cd .\web-sim
npm run dev -- --open
```

## Available Habitats (2×2 Startup Launcher)
| Key | Habitat | Gravity / Spin |
|---|---|---|
| `1` | **MAGICIAN Mars Centrifuge (2024 IEEE)** | `R = 33.1 m`, `5.00 RPM`, `67.7°` cant (`1.000g` net) |
| `2` | **Marius Hills Lunar Lava Tube** | Static Moon `0.165g`, `-40 m` cavern + open-top elevator to dome |
| `3` | **Martian Crater Maglev ("Ares Express")** | `R = 300 m`, `1.66 RPM`, `187.8 km/h`, `67.7°` bank (`1.000g` net) |
| `4` | **1952 Von Braun Rotating Wheel** | `76.2 m` dia, twin glass spoke elevators, `0g` hub, Blue Marble Earth |

## Controls
| Key | Action |
|---|---|
| `WASD` / `Shift` / `Space` | Walk / Sprint / Jump (6-DOF thrust in Zero-G with `Ctrl` down, `Q`/`E` roll) |
| `Right Mouse` (hold) | Binoculars zoom + 500 m laser rangefinder |
| `E` | Interact (elevators, call kiosks, consoles, benches, telescope) |
| `F` / `G` / `R` | Throw / Drop Coriolis test sphere / Clear spheres |
| `V` | Toggle External Orbit Camera (scroll wheel to zoom) |
| `1`–`4` / `[` `]` | Gravity / RPM presets & fine-tune |
| `Backspace` | Reset position (unstuck) |
| `H` / `F1` / `Esc` | Toggle HUD / Controls bar / Pause & Habitat Switcher menu |

## Copyright & Public Release Guarantee
- All TypeScript code, GLSL shaders, CSS, procedural 3D meshes, UI, and Web Audio API audio in `web-sim/` are **100% original work**.
- All bundled textures are verified **CC0 1.0 Universal (ambientCG)** or **NASA Public Domain (Blue Marble)**, and open-source runtime libraries are MIT / Apache-2.0 — see [`web-sim/CREDITS_AND_LICENSES.md`](web-sim/CREDITS_AND_LICENSES.md).
- Inspiration/blueprint images in `docs/references/` are **strictly outside** `web-sim/` and are never imported or shipped with the app.

## Documentation Index
- **[docs/PROJECT_BIBLE.md](docs/PROJECT_BIBLE.md)** — Master context, architecture map, rules, CLI commands
- **[docs/ARCHITECTURE_AND_PHYSICS.md](docs/ARCHITECTURE_AND_PHYSICS.md)** — Rotating-frame math, `BaseHabitat` contract, Web/Rapier3D gotchas
- **[docs/VON_BRAUN_STATION_SPEC.md](docs/VON_BRAUN_STATION_SPEC.md)** — 1952 Von Braun specs, Sectors 01–12 map, polish backlog
- **[docs/LUNAR_LAVA_TUBE_SPEC.md](docs/LUNAR_LAVA_TUBE_SPEC.md)** — Marius Hills Lunar Lava Tube habitat specs
- **[docs/MARTIAN_MAGLEV_SPEC.md](docs/MARTIAN_MAGLEV_SPEC.md)** — Martian Crater Maglev Centrifuge ("Ares Express") specs
- **[docs/MARS_MAGICIAN_SPEC.md](docs/MARS_MAGICIAN_SPEC.md)** — MAGICIAN Mars Centrifuge (2024 IEEE) specs
- **[docs/VISUAL_STYLE_GUIDE.md](docs/VISUAL_STYLE_GUIDE.md)** — Portal 2 / mid-2000s visual rules, PBR & lighting budgets
- **[docs/ROADMAP_AND_TODO.md](docs/ROADMAP_AND_TODO.md)** — Full Phase 1–5 roadmap and future habitat scientific specs
- **[docs/WEB_ASSETS_AND_RESOURCES_LIBRARY.md](docs/WEB_ASSETS_AND_RESOURCES_LIBRARY.md)** — Verified CC0/MIT asset, PBR texture & TypeScript library knowledge base
- **[docs/DEVLOG.md](docs/DEVLOG.md)** — Session-by-session engineering journal
- **[docs/references/REFERENCE_INDEX.md](docs/references/REFERENCE_INDEX.md)** — Public Domain NASA inspiration & cutaway catalog
