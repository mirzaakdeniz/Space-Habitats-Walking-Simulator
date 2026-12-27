/**
 * 100% original Web Audio API procedural sound synthesizer:
 * subtle station hum, gravity-scaled footsteps, dual-tone elevator chime,
 * and velocity-scaled Coriolis sphere bounce.
 * Lazily unlocks AudioContext on the first user gesture.
 */
export class ProceduralAudio {
  private ctx: AudioContext | null = null;
  private stepBuffer: AudioBuffer | null = null;
  private chimeBuffer: AudioBuffer | null = null;
  private bounceBuffer: AudioBuffer | null = null;
  private ambienceStarted = false;

  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.stepBuffer = this.makeFootstep(this.ctx);
      this.chimeBuffer = this.makeChime(this.ctx);
      this.bounceBuffer = this.makeBounce(this.ctx);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    if (!this.ambienceStarted && this.ctx.state === 'running') {
      this.startAmbience(this.ctx);
    }
  }

  private startAmbience(ctx: AudioContext): void {
    this.ambienceStarted = true;
    const rate = ctx.sampleRate;
    const len = rate * 2;
    const buf = ctx.createBuffer(1, len, rate);
    const data = buf.getChannelData(0);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / rate;
      const hum =
        Math.sin(Math.PI * 2 * 55 * t) * 0.25 +
        Math.sin(Math.PI * 2 * 110 * t) * 0.12 +
        Math.sin(Math.PI * 2 * 165 * t) * 0.05;
      const air = (Math.random() * 2 - 1) * 0.22;
      lp = lp * 0.94 + air * 0.06;
      data[i] = (hum * 0.45 + lp * 0.85) * 0.65;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const gain = ctx.createGain();
    gain.gain.value = 0.085;
    src.connect(gain);
    gain.connect(ctx.destination);
    src.start();
  }

  private makeFootstep(ctx: AudioContext): AudioBuffer {
    const rate = ctx.sampleRate;
    const len = Math.floor(rate * 0.11);
    const buf = ctx.createBuffer(1, len, rate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const t = i / rate;
      const env = Math.exp(-t * 36);
      const thud = Math.sin(Math.PI * 2 * (115 - t * 380) * t) * 0.65;
      const clink = Math.sin(Math.PI * 2 * 420 * t) * Math.exp(-t * 75) * 0.25;
      const grit = (Math.random() * 2 - 1) * Math.exp(-t * 65) * 0.18;
      data[i] = (thud + clink + grit) * env;
    }
    return buf;
  }

  private makeChime(ctx: AudioContext): AudioBuffer {
    const rate = ctx.sampleRate;
    const len = Math.floor(rate * 0.45);
    const buf = ctx.createBuffer(1, len, rate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const t = i / rate;
      const env = Math.exp(-t * 6.5);
      const tone =
        Math.sin(Math.PI * 2 * 587.33 * t) * 0.4 +
        (t > 0.09 ? Math.sin(Math.PI * 2 * 880 * t) * 0.35 : 0);
      data[i] = tone * env * 0.55;
    }
    return buf;
  }

  private makeBounce(ctx: AudioContext): AudioBuffer {
    const rate = ctx.sampleRate;
    const len = Math.floor(rate * 0.09);
    const buf = ctx.createBuffer(1, len, rate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const t = i / rate;
      data[i] = Math.sin(Math.PI * 2 * 280 * t) * Math.exp(-t * 48) * 0.6;
    }
    return buf;
  }

  public playFootstep(gEff: number): void {
    if (!this.ctx || !this.stepBuffer || this.ctx.state !== 'running') return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.stepBuffer;
    src.playbackRate.value = Math.min(1.28, Math.max(0.72, 0.82 + gEff * 0.22 + (Math.random() - 0.5) * 0.12));
    const gain = this.ctx.createGain();
    gain.gain.value = Math.min(0.28, Math.max(0.08, 0.10 + gEff * 0.12));
    src.connect(gain);
    gain.connect(this.ctx.destination);
    src.start();
  }

  public playChime(): void {
    if (!this.ctx || !this.chimeBuffer || this.ctx.state !== 'running') return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.chimeBuffer;
    const gain = this.ctx.createGain();
    gain.gain.value = 0.25;
    src.connect(gain);
    gain.connect(this.ctx.destination);
    src.start();
  }

  public playBounce(speed: number): void {
    if (!this.ctx || !this.bounceBuffer || this.ctx.state !== 'running') return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.bounceBuffer;
    src.playbackRate.value = Math.min(1.5, Math.max(0.8, 0.9 + speed * 0.05));
    const gain = this.ctx.createGain();
    gain.gain.value = Math.min(0.32, Math.max(0.05, 0.06 + speed * 0.02));
    src.connect(gain);
    gain.connect(this.ctx.destination);
    src.start();
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
