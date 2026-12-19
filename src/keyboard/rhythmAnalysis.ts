export type RhythmHit = { id: number; atMs: number; strength: number };
export type RhythmAnalysis = {
  level: number;
  bands: [number, number, number, number];
  hits: RhythmHit[];
  spectrum: number[];
};
export type RhythmTuning = {
  bassLow: number;
  bassHigh: number;
  bassSensitivity: number;
  transient: number;
  adaptiveGain: boolean;
  noiseGate: number;
  spectrumWindow?: 'hann' | 'hamming' | 'blackman';
};
export const rhythmTuning: RhythmTuning = {
  bassLow: 45,
  bassHigh: 180,
  bassSensitivity: 1,
  transient: 1,
  adaptiveGain: true,
  noiseGate: 0.003
};

const unit = (value: number) => Math.max(0, Math.min(1, value));

const FFT_SIZE = 2048;

class RhythmSpectrum {
  readonly values = new Array<number>(16).fill(0);
  private readonly samples = new Float64Array(FFT_SIZE);
  private readonly real = new Float64Array(FFT_SIZE);
  private readonly imag = new Float64Array(FFT_SIZE);
  private readonly window = new Float64Array(FFT_SIZE);
  private readonly reversed = new Uint16Array(FFT_SIZE);
  private readonly cos = new Float64Array(FFT_SIZE / 2);
  private readonly sin = new Float64Array(FFT_SIZE / 2);
  private readonly edges: number[];
  private offset = 0;
  private untilTransform = FFT_SIZE;

  constructor(
    private readonly rate: number,
    window: NonNullable<RhythmTuning['spectrumWindow']>
  ) {
    for (let i = 0; i < FFT_SIZE; i++) {
      const phase = (2 * Math.PI * i) / (FFT_SIZE - 1);
      this.window[i] =
        window === 'hamming'
          ? 0.54 - 0.46 * Math.cos(phase)
          : window === 'blackman'
            ? 0.42 - 0.5 * Math.cos(phase) + 0.08 * Math.cos(2 * phase)
            : 0.5 - 0.5 * Math.cos(phase);
      this.reversed[i] = (this.reversed[i >>> 1] >>> 1) | ((i & 1) * (FFT_SIZE / 2));
    }
    for (let i = 0; i < this.cos.length; i++) {
      this.cos[i] = Math.cos((-2 * Math.PI * i) / FFT_SIZE);
      this.sin[i] = Math.sin((-2 * Math.PI * i) / FFT_SIZE);
    }
    this.edges = Array.from({ length: 17 }, (_, i) =>
      Math.max(
        1,
        Math.min(
          FFT_SIZE / 2 - 1,
          Math.round((42 * Math.pow(12000 / 42, i / 16) * FFT_SIZE) / rate)
        )
      )
    );
  }

  push(sample: number) {
    this.samples[this.offset] = sample;
    this.offset = (this.offset + 1) & (FFT_SIZE - 1);
    if (--this.untilTransform > 0) return;
    this.untilTransform = Math.max(1, Math.round(this.rate / 50));
    for (let i = 0; i < FFT_SIZE; i++) {
      this.real[this.reversed[i]] =
        this.samples[(this.offset + i) & (FFT_SIZE - 1)] * this.window[i];
    }
    this.imag.fill(0);
    for (let length = 2; length <= FFT_SIZE; length *= 2) {
      const half = length / 2;
      const step = FFT_SIZE / length;
      for (let base = 0; base < FFT_SIZE; base += length) {
        for (let j = 0; j < half; j++) {
          const i = base + j;
          const k = i + half;
          const r = this.real[k] * this.cos[j * step] - this.imag[k] * this.sin[j * step];
          const q = this.real[k] * this.sin[j * step] + this.imag[k] * this.cos[j * step];
          this.real[k] = this.real[i] - r;
          this.imag[k] = this.imag[i] - q;
          this.real[i] += r;
          this.imag[i] += q;
        }
      }
    }
    for (let i = 0; i < 16; i++) {
      let peak = 0;
      for (let j = this.edges[i]; j < Math.max(this.edges[i] + 1, this.edges[i + 1]); j++) {
        peak = Math.max(peak, this.real[j] * this.real[j] + this.imag[j] * this.imag[j]);
      }
      this.values[i] = Math.sqrt(peak) * (4 / FFT_SIZE);
    }
  }
}

/** Processes continuous PCM. All timestamps use the input sample clock. */
export class RhythmAnalyzer {
  private readonly hop: number;
  private readonly poles: number[];
  private readonly filters = new Array<number>(6).fill(0);
  private readonly sums = new Array<number>(6).fill(0);
  private frames = 0;
  private sample = 0;
  private fast = 0;
  private slow = 0;
  private floor = 0;
  private loudness = 0;
  private lastHit = -Infinity;
  private hitId = 0;
  private armed = true;
  private hits: RhythmHit[] = [];
  private level = 0;
  private gain = 1;
  private readonly spectrum: RhythmSpectrum;
  private bands: RhythmAnalysis['bands'] = [0, 0, 0, 0];

  constructor(
    readonly sampleRate: number,
    private readonly tuning = rhythmTuning
  ) {
    this.spectrum = new RhythmSpectrum(sampleRate, tuning.spectrumWindow ?? 'hann');
    this.hop = Math.max(1, Math.round(sampleRate / 200));
    this.poles = [25, 60, 180, 2500, tuning.bassLow, tuning.bassHigh].map(
      hz => 1 - Math.exp((-2 * Math.PI * hz) / sampleRate)
    );
  }

  push(sample: number) {
    const x = Number.isFinite(sample) ? sample : 0;
    for (let i = 0; i < this.filters.length; i++) {
      this.filters[i] += (x - this.filters[i]) * this.poles[i];
    }
    this.addPower(0, this.filters[1] - this.filters[0]);
    this.addPower(1, this.filters[2] - this.filters[1]);
    this.addPower(2, this.filters[3] - this.filters[2]);
    this.addPower(3, x - this.filters[3]);
    this.addPower(4, this.filters[5] - this.filters[4]);
    this.addPower(5, x);
    this.spectrum.push(x);
    this.sample++;
    if (++this.frames === this.hop) {
      this.analyze();
      this.frames = 0;
      this.sums.fill(0);
      return true;
    }
    return false;
  }

  private addPower(band: number, sample: number) {
    this.sums[band] += sample * sample;
  }

  private analyze() {
    const rms = Math.sqrt(this.sums[5] / this.hop);
    const kick = Math.sqrt(this.sums[4] / this.hop) * this.tuning.bassSensitivity;
    this.loudness += (rms - this.loudness) * (rms > this.loudness ? 0.016 : 0.003);
    this.fast += (kick - this.fast) * 0.55;
    const rise = Math.max(0, this.fast - this.slow);
    const score = rise / (0.012 + this.slow * 0.65 + this.floor * 0.25);
    this.slow += (kick - this.slow) * 0.08;
    this.floor += (kick - this.floor) * 0.006;
    const audible = rms >= this.tuning.noiseGate && rms > 0.00001;
    const gain = this.tuning.adaptiveGain
      ? Math.max(0.65, Math.min(4, 0.22 / Math.max(0.025, this.loudness)))
      : 1;
    this.gain = gain;
    this.level = audible ? unit(Math.sqrt(rms * gain)) : 0;
    for (let i = 0; i < 4; i++) {
      this.bands[i] = audible ? unit(Math.sqrt(Math.sqrt(this.sums[i] / this.hop) * gain)) : 0;
    }
    const atMs = (this.sample * 1000) / this.sampleRate;
    const threshold = 0.31 / this.tuning.transient;
    if (score < threshold * 0.42) this.armed = true;
    const bassShare = Math.sqrt(this.sums[4] / this.hop) / Math.max(0.025, rms);
    if (
      audible &&
      bassShare >= 0.08 &&
      this.armed &&
      score >= threshold &&
      atMs - this.lastHit >= 42
    ) {
      this.armed = false;
      this.lastHit = atMs;
      const share = Math.min(1, kick / Math.max(0.03, rms));
      const strength = unit((0.48 + share * 0.45) * Math.sqrt(score / (score + 0.3)));
      this.hits.push({ id: ++this.hitId, atMs, strength });
      if (this.hits.length > 16) this.hits.shift();
    }
    while (this.hits.length && atMs - this.hits[0].atMs > 600) this.hits.shift();
  }

  snapshot(): RhythmAnalysis {
    return {
      level: this.level,
      bands: [...this.bands],
      hits: [...this.hits],
      spectrum:
        this.level > 0
          ? this.spectrum.values.map(value => unit(Math.sqrt(value * this.gain)))
          : new Array<number>(16).fill(0)
    };
  }
}
