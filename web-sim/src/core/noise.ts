/**
 * Deterministic seeded PRNG (Mulberry32) and multi-octave value noise field
 * so Lunar craters, basalt cavern strata, and ejecta rocks are 100% reproducible.
 */
export class SeededRng {
  private state: number;

  constructor(seed: number) {
    this.state = seed >>> 0;
  }

  /** Uniform float in [0, 1). */
  public next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  public range(min: number, max: number): number {
    return min + (max - min) * this.next();
  }

  public int(max: number): number {
    return Math.floor(this.next() * max);
  }

  /** Approximate Gaussian via Box-Muller transform. */
  public gaussian(mean = 0, std = 1): number {
    const u1 = Math.max(1e-7, this.next());
    const u2 = this.next();
    const z = Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(Math.PI * 2 * u2);
    return mean + z * std;
  }
}

function fade(t: number): number {
  return t * t * (3 - 2 * t);
}

function hash2(ix: number, iy: number, seed: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 2147483648 - 1;
}

function hash3(ix: number, iy: number, iz: number, seed: number): number {
  let n =
    Math.imul(ix, 374761393) +
    Math.imul(iy, 668265263) +
    Math.imul(iz, 2147483647) +
    Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 2147483648 - 1;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export class NoiseField {
  private readonly seed: number;
  private readonly frequency: number;
  private readonly octaves: number;

  constructor(seed: number, frequency = 1.0, octaves = 4) {
    this.seed = seed | 0;
    this.frequency = frequency;
    this.octaves = octaves;
  }

  private value2D(x: number, y: number, s: number): number {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = fade(x - ix);
    const fy = fade(y - iy);
    const n00 = hash2(ix, iy, s);
    const n10 = hash2(ix + 1, iy, s);
    const n01 = hash2(ix, iy + 1, s);
    const n11 = hash2(ix + 1, iy + 1, s);
    return lerp(lerp(n00, n10, fx), lerp(n01, n11, fx), fy);
  }

  private value3D(x: number, y: number, z: number, s: number): number {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const iz = Math.floor(z);
    const fx = fade(x - ix);
    const fy = fade(y - iy);
    const fz = fade(z - iz);

    const n000 = hash3(ix, iy, iz, s);
    const n100 = hash3(ix + 1, iy, iz, s);
    const n010 = hash3(ix, iy + 1, iz, s);
    const n110 = hash3(ix + 1, iy + 1, iz, s);
    const n001 = hash3(ix, iy, iz + 1, s);
    const n101 = hash3(ix + 1, iy, iz + 1, s);
    const n011 = hash3(ix, iy + 1, iz + 1, s);
    const n111 = hash3(ix + 1, iy + 1, iz + 1, s);

    const nx00 = lerp(n000, n100, fx);
    const nx10 = lerp(n010, n110, fx);
    const nx01 = lerp(n001, n101, fx);
    const nx11 = lerp(n011, n111, fx);
    return lerp(lerp(nx00, nx10, fy), lerp(nx01, nx11, fy), fz);
  }

  public noise2D(x: number, y: number): number {
    let sum = 0;
    let amp = 0.5;
    let freq = this.frequency;
    let norm = 0;
    for (let o = 0; o < this.octaves; o++) {
      sum += this.value2D(x * freq, y * freq, this.seed + o * 31) * amp;
      norm += amp;
      amp *= 0.5;
      freq *= 2.02;
    }
    return norm > 0 ? sum / norm : 0;
  }

  public noise3D(x: number, y: number, z: number): number {
    let sum = 0;
    let amp = 0.5;
    let freq = this.frequency;
    let norm = 0;
    for (let o = 0; o < this.octaves; o++) {
      sum += this.value3D(x * freq, y * freq, z * freq, this.seed + o * 31) * amp;
      norm += amp;
      amp *= 0.5;
      freq *= 2.02;
    }
    return norm > 0 ? sum / norm : 0;
  }
}
