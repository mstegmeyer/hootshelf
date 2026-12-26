const outputRate = 16_000;
const halfCrossings = 12;

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

/** Any rate to 16 kHz. Output sample n lies at input position n * rate / 16000, so hours do not drift. */
export class Resampler {
  /** The input position of the next sample to push. */
  end: number;
  // In whole numbers: an output sample advances step / phases input samples.
  private readonly step: number;
  private readonly phases: number;
  private readonly half: number;
  private readonly filters: Float32Array[];
  private next: number;
  private base: number;
  private pending = new Float32Array(0);

  constructor(inputRate: number, firstOutput = 0) {
    const divisor = gcd(inputRate, outputRate);
    this.step = inputRate / divisor;
    this.phases = outputRate / divisor;
    const cutoff = 0.95 * Math.min(1, outputRate / inputRate);
    this.half = Math.ceil(halfCrossings / cutoff);
    this.filters = Array.from({ length: this.phases }, (_, phase) =>
      windowedSinc(this.half, cutoff, phase / this.phases),
    );
    this.next = firstOutput;
    this.base = this.firstNeeded();
    this.end = this.base;
  }

  push(input: Float32Array, last = false): Float32Array {
    const joined = new Float32Array(this.pending.length + input.length);
    joined.set(this.pending);
    joined.set(input, this.pending.length);
    this.end += input.length;

    const out: number[] = [];
    for (;;) {
      const at = this.next * this.step;
      const center = Math.floor(at / this.phases);
      if (center + (last ? 0 : this.half) >= this.end) break;
      const taps = this.filters[at % this.phases] as Float32Array;
      const first = center - this.half + 1 - this.base;
      let value = 0;
      for (let i = 0; i < taps.length; i++) {
        value += (taps[i] as number) * (joined[first + i] ?? 0);
      }
      out.push(value);
      this.next++;
    }

    const keep = this.firstNeeded();
    this.pending = joined.slice(keep - this.base);
    this.base = keep;
    return Float32Array.from(out);
  }

  /** The earliest input position the next output sample hears. */
  private firstNeeded(): number {
    const center = Math.floor((this.next * this.step) / this.phases);
    return Math.max(0, center - this.half);
  }
}

function windowedSinc(half: number, cutoff: number, offset: number) {
  const taps = Float32Array.from({ length: 2 * half }, (_, i) => {
    const x = i - half + 1 - offset;
    const angle = Math.PI * cutoff * x;
    const sinc = x === 0 ? 1 : Math.sin(angle) / angle;
    return sinc * (0.5 + 0.5 * Math.cos((Math.PI * x) / half));
  });
  const sum = taps.reduce((total, tap) => total + tap, 0);
  return taps.map((tap) => tap / sum);
}
