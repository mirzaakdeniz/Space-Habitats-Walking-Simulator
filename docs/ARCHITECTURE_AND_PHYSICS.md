# Architecture & Physics Specification

This document describes the rotating-frame coordinate system, exact equations, `BaseHabitat` contract, procedural mesh conventions, and Web / Rapier3D gotchas learned during development.

---

## 1. Rotating Reference Frame Strategy

In a walking simulator inside a spinning station, rotating the *station mesh* every frame causes floating-point jitter, sliding physics glitches on curved floors, and broken trimesh collision contacts.

Instead, we use the exact **co-rotating station frame**:
- **The station structure is fixed in Three.js world space** (`rotation = (0, 0, 0)`).
- **Spin axis is `+Z`:** $\vec{\omega} = (0, 0, \omega)$, where $\omega = \text{RPM} \times \frac{2\pi}{60}$.
- **`InertialUniverse` (Sun, NASA Earth, despun docking collar, Space Taxi)** rotates around `+Z` at **`-ω`** (`rotation.z = -spin_angle`).
- **`skies.ts` (`createSpaceSky`)** rotates each sky ray by **`+spinAngle`** around `+Z` into the inertial celestial frame so stars, Milky Way, and the Sun disk stay locked to `InertialUniverse`.
- **Rapier3D (`physics.ts`)** initializes with zero world gravity (`{ x: 0, y: 0, z: 0 }`) so the engine never injects fake downward gravity.

### Sign Conventions (Right-Handed Three.js Y-Up)
At angle $\theta$ in the XY plane (`cos θ, sin θ, 0`):
- **Outward radial:** $\hat{r} = (\cos\theta, \sin\theta, 0)$
- **Local "up" (toward spin axis):** $\hat{u} = -\hat{r}$
- **Spinward direction (forward tangent of rotation):** $\hat{t} = \hat{z} \times \hat{r} = (-\sin\theta, \cos\theta, 0)$
  - At the bottom of the wheel `(0, -R, 0)`: $\hat{u} = (0, +1, 0)$, $\hat{t} = (+1, 0, 0)$ (to the right / `+X`).
- Because the station rotates counter-clockwise in XY (`+Z` right-hand rule), inertial stars appear to rotate **clockwise** (`-Z`) from inside the station.

---

## 2. Exact Rotating-Frame Physics Equations

Implemented in [`web-sim/src/habitats/baseHabitat.ts`](../web-sim/src/habitats/baseHabitat.ts):

1. **Centrifugal Acceleration (radial outward):**
   $$\vec{a}_{\text{cent}}(x, y, z) = \omega^2 (x, y, 0)$$
   - At `3.00 RPM` ($\omega = 0.314159\text{ rad/s}$) and `R = 36.6 m` (Deck A):
     $|\vec{a}_{\text{cent}}| = 3.6123\text{ m/s}^2 = 0.368g$.
   - At `R = 33.4 m` (Deck B):
     $|\vec{a}_{\text{cent}}| = 3.2964\text{ m/s}^2 = 0.336g$ (real 8.7% drop across 3.2 m elevation).
   - At `R = 38.1 m` (outer rim):
     $|\vec{a}_{\text{cent}}| = 3.7603\text{ m/s}^2 = 0.383g$.

2. **Coriolis Acceleration:**
   $$\vec{a}_{\text{cor}}(\vec{v}) = -2\,\vec{\omega} \times \vec{v} = (2\omega v_y,\; -2\omega v_x,\; 0)$$
   - Moving **spinward** (`v_x > 0` at bottom): pushes **downward** (`-Y`) → you feel **heavier**.
   - Moving **anti-spinward** (`v_x < 0` at bottom): pushes **upward** (`+Y`) → you feel **lighter**.
   - Dropping radially **outward** (`v_y < 0` at bottom): pushes **anti-spinward** (`-X`) → measurable sideways drift!
   - Jumping radially **inward** (`v_y > 0` at bottom): pushes **spinward** (`+X`).

3. **Total Apparent Acceleration:**
   $$\vec{a}_{\text{app}}(\vec{r}, \vec{v}) = \vec{a}_{\text{cent}}(\vec{r}) + \vec{a}_{\text{cor}}(\vec{v})$$

4. **Effective Felt Gravity (`get_effective_gravity_g`):**
   Accounts for both apparent acceleration and the centripetal acceleration required to follow the curved floor at tangential speed $v_t = \vec{v} \cdot \hat{t}$:
   $$g_{\text{eff}} = \frac{\max\left(0,\; \vec{a}_{\text{app}} \cdot (-\hat{u}) + v_t^2 / r\right)}{9.80665}$$

5. **Verified Drop Benchmark (Von Braun Sector 05):**
   Dropping a `CoriolisBall` from rest on Deck B (`R = 33.4 m`) to Deck A (`R = 36.6 m`) at `3.00 RPM`:
   - Flight time: `1.43 s`
   - First-impact horizontal drift: **`-98.01 cm` anti-spinward**.

---

## 3. Earth Scale & Orbital Math (`InertialUniverse`)

To avoid Z-fighting and float32 precision issues at 8,101 km scale, Earth is uniformly scaled down by **`1:4000`**, preserving the **exact angular diameter** seen from `1,730 km` (1,075 miles) altitude:
- Actual Earth radius: `6,371 km` → Scaled radius: **`1,592.75 m`**
- Actual orbit center distance: `6,371 + 1,730 = 8,101 km` → Scaled distance: **`2,025.25 m`**
- Angular diameter: $2 \arcsin(6371 / 8101) = \mathbf{103.71^\circ}$.
- Orbital drift speed: `TAU / 7200.0 rad/s` (authentic 2-hour orbital period).

Note: `PerspectiveCamera.far` is set to `6000.0` (FP) and `8000.0` (Orbit) so Earth + atmosphere never clip at the far plane.

---

## 4. `BaseHabitat` Interface Contract (For Adding New Habitats)

Every future habitat (`StanfordTorus`, `ONeillCylinder`, `KalpanaOne`, `BernalSphere`, etc.) extends `BaseHabitat` and implements/overrides:
- `build()` — constructs meshes, colliders, lighting, and interactables
- `getSpawnTransform()` — upright spawn inside the habitat
- `getSectorInfo(pos)` — human-readable zone/sector name for HUD & rangefinder
- `getDeckLabel(pos)` — altitude/deck readout
- `getRpmPresets()` — habitat-appropriate gravity presets
- Optional arrays `elevators` and `buttons` (consumed automatically by `StationPlayer`)

`StationPlayer`, `CoriolisBall`, `InertialUniverse`, and `StationHUD` operate entirely against `BaseHabitat` math, so adding a new habitat requires zero physics rewrites.

---

## 5. Procedural Mesh & Collision Conventions (`MeshKit` & `PhysicsWorld`)

- **Material Batching:** `src/core/meshKit.ts` buckets static geometry into one `BufferGeometry` / `THREE.Mesh` per material, keeping draw calls very low even for large multi-sector structures.
- **Double-Sided Trimeshes:** `addStaticTrimeshFromObject` emits both `(i0, i1, i2)` and `(i0, i2, i1)` indices for watertight containment from both winding sides. Always call `root.updateWorldMatrix(true, true)` after rotating `.glb` roots (`rotation.x = PI / 2`).
- **Continuous Box Colliders & Low-Poly Proxies:** Use single continuous floor/side-wall box colliders for walkable coaches/modules and invisible low-poly proxies for large curved rock/cavern trimeshes.

---

## 6. Three.js + Rapier3D Gotchas Already Solved (Read Before Editing!)

1. **Immediate Kinematic Sync:** Sync moving kinematic Rapier bodies (`player`, `elevator`, gimbaled coach) with `setTranslation(..., true)` / `setRotation(..., true)` instead of lagged `setNextKinematic*` alone.
2. **Physical Light Decay:** Three.js r155+ uses physical `decay = 2` by default, which makes `PointLight`s nearly invisible in large stations. Pair a balanced `HemisphereLight` with `PointLight(..., decay = 1.0–1.2)`.
3. **HUD Blur Lag:** Never put `backdrop-filter: blur(...)` on live-updating WebGL HUD cards; throttle DOM telemetry writes to ~10 Hz.
4. **CSS `[hidden]` Override:** Always include `[hidden] { display: none !important; }` when pairing HTML `hidden` with `display: flex`/`grid`.
5. **Headless Vitest Compatibility:** Guard all `document.createElement('canvas')` calls with `typeof document !== 'undefined'` so habitats build and raycast cleanly in Node.
