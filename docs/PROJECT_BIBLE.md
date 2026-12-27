# Project Bible — Space Walking Simulator

**Last updated:** 2026-12-27 (Session 12)  
**Engine:** TypeScript + Three.js + Rapier3D (`@dimforge/rapier3d-compat`) + Vite (`web-sim/`)  
**Current Milestone:** All 4 Core Habitats Live on the 2×2 Web Launcher (`14/14` Vitest tests passing)

---

## 1. Core Vision & Non-Negotiable Goals
1. **Scientific Accuracy First:** Real orbital altitudes, accurate angular diameter of Earth, authentic habitat dimensions, exact centrifugal (`ω²r`) and Coriolis (`-2ω × v`) physics — **no fake default gravity**.
2. **Human Scale & Presence:** Focus on *standing inside* classic space habitats, seeing floors curve upward around you, riding glass spoke elevators from artificial gravity to `0g`, and throwing/dropping objects to watch Coriolis deflection happen visibly in 3D.
3. **Portal 2 / Mid-2000s Visual Target:** Clean, readable, high-contrast industrial sci-fi (crisp normal maps, balanced PBR roughness, intentional warm vs. cool lighting) — **not too simple, not hyper-realistic**. Runs smoothly on modest PCs and supports massive future interior spaces (O'Neill Cylinder, Stanford Torus).
4. **Public Release / Strictly Copyright-Safe:** Every line of TypeScript, GLSL shader, CSS, procedural mesh, and Web Audio sample is **100% original**. Third-party textures bundled in `web-sim/public/assets/` must be **CC0** or **Public Domain** and documented in `web-sim/CREDITS_AND_LICENSES.md`.

---

## 2. Strict Asset & Folder Separation Rules
- **Everything the web app imports or serves lives inside `web-sim/`.**
- **Reference images, cutaways, Blender sources, and devlog screenshots live in `docs/references/`, `docs/blender/`, and `docs/devlog_shots/`.** Never put reference-only images inside `web-sim/`.
- **No stolen/copied code or unverified licenses.** When adding any external texture, audio, model, or library to `web-sim/`, record its exact source URL and license in `web-sim/CREDITS_AND_LICENSES.md`.

---

## 3. Repository & Codebase Map

```text
Space Walking Simulator/
├── run_web_sim.bat                       # One-click dev server launcher
├── Starter.md                            # Original user design notes
├── README.md                             # Entry point & quickstart
├── AGENTS.md                             # Always-on project guardrails
├── .agents/skills/
│   └── web-threejs-habitat-craft/        # TypeScript + Three.js + Rapier3D runbook
├── docs/                                 # Persistent knowledge base (NOT bundled in web-sim)
│   ├── PROJECT_BIBLE.md                  # THIS FILE — start here in every new session
│   ├── ARCHITECTURE_AND_PHYSICS.md       # Math, BaseHabitat contract, Web/Rapier3D gotchas
│   ├── VON_BRAUN_STATION_SPEC.md         # 1952 specs, sector map, polish backlog
│   ├── LUNAR_LAVA_TUBE_SPEC.md           # Marius Hills Lunar Lava Tube specs
│   ├── MARTIAN_MAGLEV_SPEC.md            # Martian Crater Maglev ("Ares Express") specs
│   ├── MARS_MAGICIAN_SPEC.md             # MAGICIAN Mars Centrifuge (2024 IEEE) specs
│   ├── VISUAL_STYLE_GUIDE.md             # Portal 2 aesthetic, PBR tuning, perf budgets
│   ├── ROADMAP_AND_TODO.md               # Phase 1-5 checklist & future habitat parameters
│   ├── WEB_ASSETS_AND_RESOURCES_LIBRARY.md # CC0/MIT asset, texture & TS library knowledge base
│   ├── DEVLOG.md                         # Engineering log per session
│   ├── blender/                          # Source .blend files for exported GLB models
│   ├── devlog_shots/                     # Saved rendered screenshots for regression tracking
│   └── references/                       # Small NASA Public Domain inspiration images
│       └── REFERENCE_INDEX.md            # Verified sources & design notes
└── web-sim/                              # Web app root (TypeScript + Three.js + Rapier3D + Vite)
    ├── package.json                      # Scripts: dev, build, typecheck, test
    ├── tsconfig.json
    ├── vite.config.ts
    ├── index.html
    ├── CREDITS_AND_LICENSES.md           # Public-release license ledger
    ├── public/assets/
    │   ├── models/                       # Exported GLB assets (Von Braun wheel, cab, despun)
    │   └── textures/                     # CC0 ambientCG PBR packs + NASA Blue Marble 2048
    ├── src/
    │   ├── main.ts                       # Entry point, render/physics loop, habitat switcher
    │   ├── core/
    │   │   ├── types.ts                  # Shared interfaces & constants
    │   │   ├── physics.ts                # Rapier3D PhysicsWorld (double-sided trimesh, ray/shape cast)
    │   │   ├── meshKit.ts                # Batched per-material procedural BufferGeometry builder
    │   │   └── noise.ts                  # SeededRng + multi-octave NoiseField
    │   ├── world/
    │   │   ├── materials.ts              # CC0 PBR materials + custom GLSL Fresnel glass
    │   │   ├── skies.ts                  # Procedural space, lunar & mars skies + Earth limb glow
    │   │   └── inertialUniverse.ts       # Counter-rotating frame, Sun, NASA Earth (103.7° scale)
    │   ├── habitats/
    │   │   ├── baseHabitat.ts            # Shared physics & geometry interface for all habitats
    │   │   ├── vonBraun/                 # 1952 Von Braun Rotating Wheel + twin spoke elevators
    │   │   ├── lunarLavaTube/            # Marius Hills Lunar Lava Tube + open-top 2-button elevator
    │   │   ├── martianMaglev/            # Martian Crater Maglev Centrifuge ("Ares Express")
    │   │   └── marsMagician/             # MAGICIAN Mars Centrifuge (2024 IEEE 7-module habitat)
    │   ├── player/
    │   │   ├── playerController.ts       # Curved-G FPS + Zero-G 6-DOF + Orbit Cam + Binoculars
    │   │   ├── coriolisBall.ts           # Rotating-frame sphere physics + 3D trajectory ribbon
    │   │   └── proceduralAudio.ts        # Runtime-synthesized Web Audio API hum, steps, chimes
    │   ├── ui/
    │   │   ├── launcherMenu.ts           # 2×2 graphical habitat selector menu
    │   │   └── hud.ts                    # Telemetry HUD, rangefinder reticle, Esc menu
    │   └── styles/
    │       └── main.css
    └── tests/                            # Headless Vitest suites (14/14 passing)
        ├── physics.test.ts
        ├── lunarLavaTube.test.ts
        ├── martianMaglev.test.ts
        └── marsMagician.test.ts
```

---

## 4. Essential CLI Commands (Windows PowerShell)

**Run the dev server:**
```powershell
cd .\web-sim
npm run dev -- --open
```

**Typecheck, test, and build:**
```powershell
cd .\web-sim
npm run typecheck
npm test
npm run build
```

**Direct habitat / camera view URL shortcuts:**
- `http://localhost:5173/?habitat=mars_magician&view=command|lab|airlock|orbit|overview`
- `http://localhost:5173/?habitat=lunar_lava_tube&view=dome|west|east`
- `http://localhost:5173/?habitat=martian_maglev&view=lounge|orbit|crater`
- `http://localhost:5173/?habitat=von_braun`

---

## 5. How to Pick Up Work in a New Conversation
1. Read `docs/DEVLOG.md` (latest session entry) to see what was just completed and what bugs/items remain.
2. Read `docs/ROADMAP_AND_TODO.md` to pick the next task.
3. Read `.agents/skills/web-threejs-habitat-craft/SKILL.md` before building, upgrading, or debugging habitats in `web-sim/`.
4. Consult `docs/ARCHITECTURE_AND_PHYSICS.md` and `docs/VISUAL_STYLE_GUIDE.md` before changing physics, materials, or lights.
5. After every meaningful milestone: run `npm run typecheck`, `npm test`, `npm run build`, visually inspect browser screenshots, and append a concise entry to `docs/DEVLOG.md`.
