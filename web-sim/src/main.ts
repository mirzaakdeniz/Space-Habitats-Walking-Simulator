import * as THREE from 'three';
import { PhysicsWorld } from './core/physics';
import type { Habitat, HabitatId } from './core/types';
import { LunarLavaTubeHabitat } from './habitats/lunarLavaTube/lunarLavaTubeHabitat';
import { MagicianHabitat } from './habitats/marsMagician/magicianHabitat';
import { moduleTransform } from './habitats/marsMagician/magicianBuilder';
import { MartianMaglevHabitat } from './habitats/martianMaglev/martianMaglevHabitat';
import { VonBraunStation } from './habitats/vonBraun/vonBraunStation';
import { StationPlayer } from './player/playerController';
import { ProceduralAudio } from './player/proceduralAudio';
import './styles/main.css';
import { StationHUD } from './ui/hud';
import { LauncherMenu } from './ui/launcherMenu';
import { InertialUniverse } from './world/inertialUniverse';
import { MaterialLibrary } from './world/materials';
import { createLunarSky, createMarsSky, createSpaceSky, type SkyHandle } from './world/skies';

const FIXED_DT = 1 / 60;
const MAX_FRAME_DT = 0.05;

class App {
  private readonly canvas: HTMLCanvasElement;
  private readonly uiRoot: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly materials: MaterialLibrary;
  private readonly audio: ProceduralAudio;
  private readonly menuCamera: THREE.PerspectiveCamera;
  private sky: SkyHandle;

  private physics: PhysicsWorld | null = null;
  private habitat: Habitat | null = null;
  private universe: InertialUniverse | null = null;
  private player: StationPlayer | null = null;
  private hud: StationHUD | null = null;
  private launcher: LauncherMenu | null = null;

  private lastTime = performance.now();
  private accumulator = 0;
  private loading = false;

  constructor() {
    this.canvas = document.getElementById('sim-canvas') as HTMLCanvasElement;
    this.uiRoot = document.getElementById('ui-root') as HTMLElement;

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#050810');

    this.materials = new MaterialLibrary(this.renderer.capabilities.getMaxAnisotropy());
    this.audio = new ProceduralAudio();

    this.sky = createSpaceSky(new THREE.Vector3(0.32, 0.22, 0.92).normalize());
    this.scene.add(this.sky.mesh);

    this.menuCamera = new THREE.PerspectiveCamera(
      62,
      window.innerWidth / Math.max(1, window.innerHeight),
      0.1,
      6000,
    );
    this.menuCamera.rotation.set(0.18, -0.35, 0);

    window.addEventListener('resize', () => this.onResize());

    const params = new URLSearchParams(window.location.search);
    const directId = params.get('habitat') as HabitatId | null;
    const directView = params.get('view');
    if (
      directId === 'von_braun' ||
      directId === 'lunar_lava_tube' ||
      directId === 'martian_maglev' ||
      directId === 'mars_magician'
    ) {
      void this.loadHabitat(directId, directView);
    } else {
      this.showLauncher();
    }

    requestAnimationFrame((t) => this.loop(t));
  }

  private clearActive(): void {
    this.launcher?.dispose();
    this.launcher = null;

    this.hud?.dispose();
    this.hud = null;

    this.player?.dispose();
    this.player = null;

    if (this.universe) {
      this.scene.remove(this.universe.group);
      this.universe.dispose();
      this.universe = null;
    }

    if (this.habitat) {
      this.scene.remove(this.habitat.root);
      this.habitat.dispose();
      this.habitat = null;
    }

    if (this.physics) {
      this.physics.dispose();
      this.physics = null;
    }
  }

  private setSky(kind: 'space' | 'lunar' | 'mars'): void {
    this.scene.remove(this.sky.mesh);
    this.sky.dispose();
    const sunDir =
      kind === 'lunar'
        ? new THREE.Vector3(-0.62, 0.56, -0.55).normalize()
        : kind === 'mars'
          ? new THREE.Vector3(-0.62, 0.44, -0.65).normalize()
          : new THREE.Vector3(0.32, 0.22, 0.92).normalize();
    this.sky =
      kind === 'lunar'
        ? createLunarSky(sunDir)
        : kind === 'mars'
          ? createMarsSky(sunDir)
          : createSpaceSky(sunDir);
    this.scene.add(this.sky.mesh);
  }

  private showLauncher(): void {
    this.clearActive();
    if (document.pointerLockElement === this.canvas) {
      document.exitPointerLock();
    }
    this.setSky('space');
    this.sky.setSpinAngle(0);
    this.sky.mesh.position.set(0, 0, 0);
    this.launcher = new LauncherMenu(this.uiRoot, (id) => {
      void this.loadHabitat(id);
    });
  }

  private async loadHabitat(id: HabitatId, viewPreset: string | null = null): Promise<void> {
    if (this.loading) return;
    this.loading = true;
    this.clearActive();

    const banner = document.createElement('div');
    banner.className = 'loading-banner';
    banner.textContent =
      id === 'lunar_lava_tube'
        ? 'Initializing Rapier3D physics & generating Marius Hills Lunar Lava Tube...'
        : 'Initializing Rapier3D physics & loading 1952 Von Braun Wheel...';
    this.uiRoot.appendChild(banner);

    try {
      this.physics = await PhysicsWorld.create();

      if (id === 'von_braun') {
        this.setSky('space');
        const vb = new VonBraunStation();
        this.scene.add(vb.root);
        await vb.build(this.materials, this.physics);
        this.habitat = vb;

        this.universe = new InertialUniverse(vb, this.materials, this.sky);
        this.scene.add(this.universe.group);
      } else if (id === 'lunar_lava_tube') {
        this.setSky('lunar');
        const lunar = new LunarLavaTubeHabitat();
        this.scene.add(lunar.root);
        lunar.build(this.materials, this.physics, this.sky);
        this.habitat = lunar;
      } else if (id === 'martian_maglev') {
        this.setSky('mars');
        const mars = new MartianMaglevHabitat();
        this.scene.add(mars.root);
        mars.build(this.materials, this.physics, this.sky);
        this.habitat = mars;
      } else if (id === 'mars_magician') {
        this.setSky('mars');
        const mag = new MagicianHabitat();
        this.scene.add(mag.root);
        mag.build(this.materials, this.physics, this.sky);
        this.habitat = mag;
      } else {
        banner.textContent = `Habitat "${id}" is queued for a later migration phase.`;
        this.loading = false;
        setTimeout(() => {
          banner.remove();
          this.showLauncher();
        }, 1200);
        return;
      }

      const activeHab = this.habitat;
      let hudRef: StationHUD | null = null;
      this.player = new StationPlayer(
        this.scene,
        this.canvas,
        activeHab,
        this.physics,
        this.audio,
        {
          onTelemetry: (data) => hudRef?.setTelemetry(data),
          onInteraction: (prompt) => hudRef?.setInteraction(prompt),
          onBallLog: (text) => hudRef?.setBallLog(text),
          onPauseToggled: (paused) => hudRef?.setPaused(paused),
          onToast: (msg) => hudRef?.showToast(msg),
          onPointerLockChange: (locked) => hudRef?.setPointerLocked(locked),
        },
      );

      // Optional direct view preset for showcase/verification
      if (id === 'von_braun' && viewPreset) {
        const vbPose = (r: number, deg: number, z: number, lookDeg = deg + 8) => {
          const th = THREE.MathUtils.degToRad(deg);
          const pos = new THREE.Vector3(Math.cos(th) * r, Math.sin(th) * r, z);
          const up = activeHab.getLocalUp(pos);
          const lth = THREE.MathUtils.degToRad(lookDeg);
          const target = new THREE.Vector3(Math.cos(lth) * r, Math.sin(lth) * r, z);
          const fwd = target.sub(pos).normalize();
          const right = new THREE.Vector3().crossVectors(fwd, up).normalize();
          this.player!.position.copy(pos);
          this.player!.quaternion.setFromRotationMatrix(
            new THREE.Matrix4().makeBasis(right, up, fwd.clone().negate()),
          );
        };
        if (viewPreset === 'bridge') {
          vbPose(35.0, 84, -3.8, 90);
        } else if (viewPreset === 'lounge') {
          vbPose(35.0, 144, -2.5, 152);
        } else if (viewPreset === 'deckb') {
          vbPose(31.1, 266, 4.4, 272);
        } else if (viewPreset === 'cab') {
          vbPose(36.2, 8, 0, 0);
        } else if (viewPreset === 'hub') {
          this.player.position.set(0, 0, 3.2);
          this.player.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0);
        } else if (viewPreset === 'orbit') {
          this.player.setOrbitView(false, -0.68, 0.35, 92);
        }
      } else if (id === 'lunar_lava_tube' && viewPreset) {
        if (viewPreset === 'dome') {
          this.player.position.set(-14, 1.5, -16);
          this.player.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI * 0.85);
        } else if (viewPreset === 'west') {
          this.player.position.set(-28, -38.5, 0);
          this.player.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI * 0.5);
        } else if (viewPreset === 'east') {
          this.player.position.set(28, -38.5, 0);
          this.player.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.PI * 0.5);
        }
      } else if (id === 'martian_maglev' && viewPreset) {
        const marsHab = activeHab as MartianMaglevHabitat;
        if (viewPreset === 'lounge' && marsHab.carPivots[0]) {
          this.player.position.copy(marsHab.carPivots[0].localToWorld(new THREE.Vector3(0.6, 1.0, 2.5)));
          this.player.quaternion.copy(marsHab.carPivots[0].quaternion);
        } else if (viewPreset === 'lab' && marsHab.carPivots[2]) {
          this.player.position.copy(marsHab.carPivots[2].localToWorld(new THREE.Vector3(0.0, 1.0, -11.5)));
          this.player.quaternion.copy(marsHab.carPivots[2].quaternion.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI)));
        } else if (viewPreset === 'xray') {
          marsHab.toggleXRay();
          this.player.setOrbitMode(2, 0.52, 0.62, 520);
        } else if (viewPreset === 'trackside') {
          marsHab.toggleXRay();
          this.player.setOrbitMode(1, -0.78, 0.22, 65);
        } else if (viewPreset === 'orbit') {
          this.player.setOrbitMode(0, -0.78, 0.25, 65);
        } else if (viewPreset === 'crater') {
          this.player.setOrbitMode(2, 0.52, 0.42, 520);
        }
      } else if (id === 'mars_magician' && viewPreset) {
        if (viewPreset === 'command') {
          const xf = moduleTransform(0);
          this.player.position.copy(new THREE.Vector3(0, 1.0, 2.2).applyQuaternion(xf.quaternion).add(xf.position));
          this.player.quaternion.copy(xf.quaternion);
        } else if (viewPreset === 'lab') {
          const xf = moduleTransform(4);
          this.player.position.copy(new THREE.Vector3(0, 1.0, 2.4).applyQuaternion(xf.quaternion).add(xf.position));
          this.player.quaternion.copy(xf.quaternion);
        } else if (viewPreset === 'airlock') {
          const xf = moduleTransform(6);
          this.player.position.copy(new THREE.Vector3(0, 1.0, -2.5).applyQuaternion(xf.quaternion).add(xf.position));
          this.player.quaternion.copy(xf.quaternion.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI)));
        } else if (viewPreset === 'orbit') {
          this.player.setOrbitView(false, -0.68, 0.28, 38);
        } else if (viewPreset === 'overview') {
          this.player.setOrbitView(true, -0.58, 0.44, 128);
        }
      }
      this.player.syncBodyToPosition();

      this.hud = new StationHUD(this.uiRoot, activeHab, this.player, {
        onHabitatSwitch: (nextId) => void this.loadHabitat(nextId),
        onLauncherRequested: () => this.showLauncher(),
      });
      hudRef = this.hud;
    } catch (err) {
      console.error('Failed to load habitat:', err);
      banner.textContent = `Error loading habitat: ${String(err)}`;
      this.loading = false;
      return;
    } finally {
      this.loading = false;
    }

    banner.remove();
  }

  private onResize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.menuCamera.aspect = w / Math.max(1, h);
    this.menuCamera.updateProjectionMatrix();
    this.player?.resize(w, h);
  }

  private loop(now: number): void {
    requestAnimationFrame((t) => this.loop(t));
    const dt = Math.min(MAX_FRAME_DT, Math.max(0, (now - this.lastTime) / 1000));
    this.lastTime = now;

    if (this.habitat && this.player && this.physics) {
      this.accumulator += dt;
      while (this.accumulator >= FIXED_DT) {
        this.habitat.update(FIXED_DT);
        this.physics.step();
        this.player.fixedUpdate(FIXED_DT);
        this.accumulator -= FIXED_DT;
      }
      this.universe?.update(dt);
      this.hud?.update(dt);

      const cam = this.player.getActiveCamera();
      this.sky.mesh.position.copy(cam.position);
      this.renderer.render(this.scene, cam);
    } else {
      // Gentle slow drift on the starfield behind the Launcher menu
      this.menuCamera.rotation.y = -0.35 + Math.sin(now * 0.00008) * 0.12;
      this.sky.mesh.position.copy(this.menuCamera.position);
      this.renderer.render(this.scene, this.menuCamera);
    }
  }
}

new App();
