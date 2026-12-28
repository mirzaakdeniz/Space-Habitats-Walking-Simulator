import type { Habitat, HabitatId, TelemetryData } from '../core/types';
import type { StationPlayer } from '../player/playerController';

export interface HudCallbacks {
  onHabitatSwitch(id: HabitatId): void;
  onLauncherRequested(): void;
}

export class StationHUD {
  public readonly el: HTMLDivElement;

  private readonly telemetryEl: HTMLPreElement;
  private readonly ballEl: HTMLPreElement;
  private readonly promptEl: HTMLDivElement;
  private readonly controlsBarEl: HTMLDivElement;
  private readonly reticleEl: HTMLDivElement;
  private readonly toastEl: HTMLDivElement;
  private readonly lookHintEl: HTMLDivElement;
  private readonly pauseOverlayEl: HTMLDivElement;

  private hudVisible = true;
  private controlsVisible = true;
  private toastTimer = 0;
  private readonly boundKeyDown: (e: KeyboardEvent) => void;

  constructor(
    parent: HTMLElement,
    habitat: Habitat,
    player: StationPlayer,
    callbacks: HudCallbacks,
  ) {
    this.el = document.createElement('div');
    this.el.className = 'hud-root';

    // Top-left telemetry card
    const tlCard = document.createElement('div');
    tlCard.className = 'hud-card hud-tl';
    this.telemetryEl = document.createElement('pre');
    this.telemetryEl.className = 'hud-mono';
    tlCard.appendChild(this.telemetryEl);
    this.el.appendChild(tlCard);

    // Top-right Coriolis lab card
    const trCard = document.createElement('div');
    trCard.className = 'hud-card hud-tr';
    this.ballEl = document.createElement('pre');
    this.ballEl.className = 'hud-mono hud-cyan';
    this.ballEl.textContent = 'CORIOLIS LAB TELEMETRY\nPress [F] to throw · [G] to drop a test sphere';
    trCard.appendChild(this.ballEl);
    this.el.appendChild(trCard);

    // Center crosshair dot
    const dot = document.createElement('div');
    dot.className = 'hud-crosshair';
    this.el.appendChild(dot);

    // Binoculars rangefinder readout
    this.reticleEl = document.createElement('div');
    this.reticleEl.className = 'hud-reticle';
    this.reticleEl.hidden = true;
    this.el.appendChild(this.reticleEl);

    // Click-to-look subtle hint
    this.lookHintEl = document.createElement('div');
    this.lookHintEl.className = 'hud-look-hint';
    this.lookHintEl.textContent = 'Click viewport or drag mouse to look around · [Esc] Menu';
    this.el.appendChild(this.lookHintEl);

    // Status toast
    this.toastEl = document.createElement('div');
    this.toastEl.className = 'hud-toast';
    this.toastEl.hidden = true;
    this.el.appendChild(this.toastEl);

    // Center-bottom interaction prompt
    this.promptEl = document.createElement('div');
    this.promptEl.className = 'hud-prompt';
    this.el.appendChild(this.promptEl);

    // Bottom keybind strip
    const xrayHint = habitat.toggleXRay ? '  [X] X-Ray' : '';
    const camHint = habitat.getGroundRotationY ? '  [C] Cam' : '';
    this.controlsBarEl = document.createElement('div');
    this.controlsBarEl.className = 'hud-controls-bar';
    this.controlsBarEl.textContent =
      `[WASD] Move  [Shift] Sprint  [Space] Jump  [RMB] Binoculars  [E] Interact  [F/G] Ball  [R] Clear  [V] Orbit${camHint}${xrayHint}  [Bksp] Reset  [1-4] ${habitat.getPresetHotkeyLabel()}  [Esc] Menu`;
    this.el.appendChild(this.controlsBarEl);

    // Pause / Settings overlay
    this.pauseOverlayEl = document.createElement('div');
    this.pauseOverlayEl.className = 'pause-overlay';
    this.pauseOverlayEl.hidden = true;

    const panel = document.createElement('div');
    panel.className = 'pause-panel';

    const title = document.createElement('h2');
    title.className = 'pause-title';
    title.textContent = `${habitat.title} · SETTINGS`;
    panel.appendChild(title);

    const switchHeading = document.createElement('div');
    switchHeading.className = 'pause-label';
    switchHeading.textContent = 'HABITAT SWITCHER';
    panel.appendChild(switchHeading);

    const magBtn = document.createElement('button');
    magBtn.type = 'button';
    magBtn.className = 'pause-btn';
    magBtn.textContent = 'Switch to: MAGICIAN Mars Centrifuge (5 RPM · 1.00g)';
    magBtn.disabled = habitat.id === 'mars_magician';
    magBtn.addEventListener('click', () => callbacks.onHabitatSwitch('mars_magician'));
    panel.appendChild(magBtn);

    const lunarBtn = document.createElement('button');
    lunarBtn.type = 'button';
    lunarBtn.className = 'pause-btn';
    lunarBtn.textContent = 'Switch to: Lunar Lava Tube (0.165g)';
    lunarBtn.disabled = habitat.id === 'lunar_lava_tube';
    lunarBtn.addEventListener('click', () => callbacks.onHabitatSwitch('lunar_lava_tube'));
    panel.appendChild(lunarBtn);

    const marsBtn = document.createElement('button');
    marsBtn.type = 'button';
    marsBtn.className = 'pause-btn';
    marsBtn.textContent = 'Switch to: Mars Crater Maglev (1.00g · 188 km/h)';
    marsBtn.disabled = habitat.id === 'martian_maglev';
    marsBtn.addEventListener('click', () => callbacks.onHabitatSwitch('martian_maglev'));
    panel.appendChild(marsBtn);

    const vbBtn = document.createElement('button');
    vbBtn.type = 'button';
    vbBtn.className = 'pause-btn';
    vbBtn.textContent = 'Switch to: 1952 Von Braun Wheel (0.36g)';
    vbBtn.disabled = habitat.id === 'von_braun';
    vbBtn.addEventListener('click', () => callbacks.onHabitatSwitch('von_braun'));
    panel.appendChild(vbBtn);

    const presetsHeading = document.createElement('div');
    presetsHeading.className = 'pause-label';
    presetsHeading.textContent = `${habitat.getPresetHotkeyLabel().toUpperCase()} PRESETS`;
    panel.appendChild(presetsHeading);

    const presets = habitat.getRpmPresets();
    presets.forEach((p, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pause-btn';
      btn.textContent = p.customText
        ? `[${idx + 1}] ${p.customText}`
        : `[${idx + 1}] ${p.rpm.toFixed(2)} RPM — ${p.label} (${p.desc})`;
      btn.addEventListener('click', () => habitat.applyPreset(idx));
      panel.appendChild(btn);
    });

    const sensLabel = document.createElement('label');
    sensLabel.className = 'pause-slider-label';
    sensLabel.innerHTML = '<span>Mouse Sensitivity</span>';
    const sensSlider = document.createElement('input');
    sensSlider.type = 'range';
    sensSlider.min = '0.0008';
    sensSlider.max = '0.0055';
    sensSlider.step = '0.0001';
    sensSlider.value = String(player.mouseSensitivity);
    sensSlider.addEventListener('input', () => {
      player.mouseSensitivity = Number(sensSlider.value);
    });
    sensLabel.appendChild(sensSlider);
    panel.appendChild(sensLabel);

    const fovLabel = document.createElement('label');
    fovLabel.className = 'pause-slider-label';
    fovLabel.innerHTML = '<span>Field of View (FOV)</span>';
    const fovSlider = document.createElement('input');
    fovSlider.type = 'range';
    fovSlider.min = '55';
    fovSlider.max = '95';
    fovSlider.step = '1';
    fovSlider.value = String(player.userFov);
    fovSlider.addEventListener('input', () => {
      player.userFov = Number(fovSlider.value);
    });
    fovLabel.appendChild(fovSlider);
    panel.appendChild(fovLabel);

    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'pause-btn';
    resetBtn.textContent = 'Reset Position (Unstuck) [Backspace]';
    resetBtn.addEventListener('click', () => {
      player.resetToSpawn();
      player.setPaused(false);
    });
    panel.appendChild(resetBtn);

    if (habitat.toggleXRay) {
      const xrayBtn = document.createElement('button');
      xrayBtn.type = 'button';
      xrayBtn.className = 'pause-btn';
      const syncXRayLabel = () => {
        const on = habitat.isXRayEnabled?.() ?? false;
        xrayBtn.textContent = `X-Ray Underground Vision: ${on ? 'ON' : 'OFF'} [X]`;
      };
      syncXRayLabel();
      xrayBtn.addEventListener('click', () => {
        habitat.toggleXRay?.();
        syncXRayLabel();
      });
      panel.appendChild(xrayBtn);
    }

    const launcherBtn = document.createElement('button');
    launcherBtn.type = 'button';
    launcherBtn.className = 'pause-btn';
    launcherBtn.textContent = 'Return to Main Launcher';
    launcherBtn.addEventListener('click', () => callbacks.onLauncherRequested());
    panel.appendChild(launcherBtn);

    const row = document.createElement('div');
    row.className = 'pause-row';
    const resumeBtn = document.createElement('button');
    resumeBtn.type = 'button';
    resumeBtn.className = 'pause-btn pause-btn--primary';
    resumeBtn.textContent = 'Resume';
    resumeBtn.addEventListener('click', () => player.setPaused(false));
    row.appendChild(resumeBtn);

    const reloadBtn = document.createElement('button');
    reloadBtn.type = 'button';
    reloadBtn.className = 'pause-btn';
    reloadBtn.textContent = 'Reload Station';
    reloadBtn.addEventListener('click', () => callbacks.onHabitatSwitch(habitat.id));
    row.appendChild(reloadBtn);
    panel.appendChild(row);

    this.pauseOverlayEl.appendChild(panel);
    parent.appendChild(this.el);
    parent.appendChild(this.pauseOverlayEl);

    this.boundKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.code === 'KeyH') {
        this.hudVisible = !this.hudVisible;
        this.el.style.display = this.hudVisible ? '' : 'none';
      } else if (e.code === 'F1') {
        e.preventDefault();
        this.controlsVisible = !this.controlsVisible;
        this.controlsBarEl.style.display = this.controlsVisible ? '' : 'none';
      }
    };
    window.addEventListener('keydown', this.boundKeyDown);
  }

  public update(dt: number): void {
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) {
        this.toastEl.hidden = true;
      }
    }
  }

  public setTelemetry(d: TelemetryData): void {
    const extraLine = d.extra ? `\n${d.extra}` : '';
    const sign = d.gDelta >= 0 ? '+' : '';
    this.telemetryEl.textContent =
      `${d.title}  ·  ${d.mode}\n` +
      `${d.sector}\n` +
      `${d.deck}\n` +
      `Spin: ${d.rpm.toFixed(2)} RPM (${d.omega.toFixed(3)} rad/s)  |  ${d.preset}\n` +
      `g_eff: ${d.gEff.toFixed(3)}g (${sign}${d.gDelta.toFixed(3)}g)  |  ${d.envSummary}${extraLine}`;

    this.ballEl.textContent = `CORIOLIS LAB TELEMETRY\n${d.lastBall}`;

    if (d.zooming) {
      this.reticleEl.hidden = false;
      this.reticleEl.textContent =
        d.rangeDist > 0
          ? `RANGE: ${d.rangeDist.toFixed(1)} m\n${d.rangeTarget}`
          : 'RANGE: >500 m (DEEP SPACE)';
    } else {
      this.reticleEl.hidden = true;
    }
  }

  public setInteraction(prompt: string): void {
    this.promptEl.textContent = prompt;
  }

  public setBallLog(text: string): void {
    this.ballEl.textContent = `CORIOLIS LAB TELEMETRY\n${text}`;
  }

  public setPaused(paused: boolean): void {
    this.pauseOverlayEl.hidden = !paused;
    this.lookHintEl.hidden = paused;
  }

  public setPointerLocked(locked: boolean): void {
    this.lookHintEl.hidden = locked || !this.pauseOverlayEl.hidden;
  }

  public showToast(msg: string): void {
    if (!msg) return;
    this.toastEl.textContent = msg;
    this.toastEl.hidden = false;
    this.toastTimer = 2.6;
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.boundKeyDown);
    this.el.remove();
    this.pauseOverlayEl.remove();
  }
}
