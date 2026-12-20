export type RhythmHit = { id: number; atMs: number; strength: number };
export type RhythmAnalysis = {
  level: number;
  bassMotion?: number;
  bassWeight?: number;
  intensity?: number;
  density?: number;
  phase?: number;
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
  density = 0;
  breadth = 0;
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
    // Track changes above the bass range on each new FFT, independent of display gain.
    let rise = 0,
      total = 0,
      power = 0;
    for (let i = 0; i < 16; i++) {
      let peak = 0;
      for (let j = this.edges[i]; j < Math.max(this.edges[i] + 1, this.edges[i + 1]); j++) {
        peak = Math.max(peak, this.real[j] * this.real[j] + this.imag[j] * this.imag[j]);
      }
      const magnitude = Math.sqrt(peak) * (4 / FFT_SIZE);
      if (i >= 4) {
        rise += Math.max(0, magnitude - this.values[i]);
        total += magnitude;
        power += magnitude * magnitude;
      }
      this.values[i] = magnitude;
    }
    const change = unit((rise / Math.max(0.00001, total) - 0.035) * 3.4);
    this.density += (change - this.density) * (change > this.density ? 0.25 : 0.13);
    // Effective number of active bands. A single sustained tone contributes little.
    this.breadth = unit(((total * total) / Math.max(0.00000001, power) - 2) / 8);
  }
}

// A separate 30 ms Hann window keeps onset timing independent of the display FFT.
// Average each 5 ms hop into ten samples, then project only the low-frequency bins.
class BassFlux {
  private readonly window = new Float64Array(60);
  private readonly cos = new Float64Array(60 * 9);
  private readonly sin = new Float64Array(60 * 9);
  private readonly history = new Float64Array(4 * 9);
  private readonly bassHistory = new Float64Array(6);
  private readonly treble = new Float64Array(5);
  private readonly weights = new Float64Array(9);
  private offset = 0;
  private count = 0;
  private sum = 0;
  private step = 0;
  private reference = 0;
  private meanFlux = 0;
  motion = 0;
  weight = 0;

  constructor(
    private readonly tuning: RhythmTuning,
    private readonly hop: number,
    rate: number
  ) {
    for (let b = 0; b < 9; b++) {
      const hz = ((b + 1) * rate) / (6 * hop);
      const outside = Math.max(tuning.bassLow - hz, hz - tuning.bassHigh, 0);
      this.weights[b] = unit(1 - outside / 34);
      for (let i = 0; i < 60; i++) {
        const w = (1 - Math.cos((2 * Math.PI * i) / 59)) / 30;
        const phase = (2 * Math.PI * (b + 1) * i) / 60;
        this.cos[b * 60 + i] = w * Math.cos(phase);
        this.sin[b * 60 + i] = w * Math.sin(phase);
      }
    }
  }

  push(x: number, frame: number) {
    this.sum += x;
    this.count++;
    if ((frame + 1) * 10 < ((this.offset % 10) + 1) * this.hop) return;
    this.window[this.offset] = this.sum / this.count;
    this.offset = (this.offset + 1) % 60;
    this.sum = this.count = 0;
  }

  score(rms: number, high: number, audible: boolean) {
    let flux = 0,
      body = 0;
    let power = 0,
      lowPower = 0;
    const slot = this.step % 4;
    for (let b = 0; b < 9; b++) {
      if (!this.weights[b] && b >= 4) continue;
      let re = 0,
        im = 0;
      for (let i = 0; i < 60; i++) {
        const x = this.window[(this.offset + i) % 60];
        re += x * this.cos[b * 60 + i];
        im += x * this.sin[b * 60 + i];
      }
      const raw = Math.sqrt(re * re + im * im);
      if (b < 4) body += raw * raw;
      const magnitude = raw * this.weights[b];
      // Compare with both 15 and 20 ms ago to reject short dips in a sustained note.
      const past = Math.max(this.history[slot * 9 + b], this.history[((slot + 1) % 4) * 9 + b]);
      this.history[slot * 9 + b] = magnitude;
      const rise = Math.max(0, magnitude - past);
      flux += rise * rise;
      power += magnitude * magnitude;
      if (b < 3) lowPower += magnitude * magnitude;
    }
    this.reference += (rms - this.reference) * (rms > this.reference ? 0.04 : 0.004);
    const ref = Math.max(0.00001, this.tuning.noiseGate, this.reference, rms * 0.6);
    // A softer kick may have no click. Compare energy below 110 Hz with 25-30 ms ago,
    // discounting rises that merely shift energy between already loud bins.
    const amplitude = Math.sqrt(lowPower);
    const old = Math.max(this.bassHistory[this.step % 6], this.bassHistory[(this.step + 1) % 6]);
    this.bassHistory[this.step % 6] = amplitude;
    const attack = (amplitude - old) / (ref * 0.34 + old * 1.08);
    this.treble[this.step++ % 5] = high;
    // A simultaneous click supports a kick, but cannot produce one without bass flux.
    const contrast = Math.max(...this.treble) / ref;
    const edge = Math.max(
      unit((contrast - 0.12) * 4.5),
      0.85 * unit(1 - this.meanFlux / (0.22 * ref))
    );
    const change = Math.sqrt(flux);
    const novelty = change / (ref + 1.4 * this.meanFlux);
    // Preserve isolated soft attacks after a steady passage.
    const isolated = unit(1.5 - this.meanFlux / (0.035 * ref));
    this.meanFlux += (change - this.meanFlux) * 0.025;
    const bass = audible ? unit(Math.sqrt(power) / (ref * 1.6)) : 0;
    this.motion += (bass - this.motion) * (bass > this.motion ? 0.18 : 0.065);
    // Short pitched notes can leak into a bass bin. Keep the body of the last
    // few hops separate from the user-selected onset band.
    const bodyRatio = audible ? unit(Math.sqrt(body) / (1.5 * ref)) : 0;
    this.weight += (bodyRatio - this.weight) * (bodyRatio > this.weight ? 0.14 : 0.085);
    const confidence = Math.max(isolated, unit((this.weight + 0.22 * bodyRatio - 0.17) / 0.36));
    // A bass-only drum roll has no high-frequency click to confirm its attacks.
    const support = Math.max(edge, unit(1.45 - contrast * 12));
    const accents = (novelty * (0.4 + 0.6 * support)) / (1.15 - 0.32 * support);
    return (
      confidence *
      Math.max(accents, attack * (0.1 + 0.9 * edge * edge)) *
      Math.sqrt(this.tuning.bassSensitivity)
    );
  }
}

/** Processes continuous PCM. All timestamps use the input sample clock. */
export class RhythmAnalyzer {
  private readonly hop: number;
  private readonly poles: number[];
  private readonly filters = new Array<number>(4).fill(0);
  private readonly sums = new Array<number>(5).fill(0);
  private frames = 0;
  private sample = 0;
  private readonly flux: BassFlux;
  private loudness = 0;
  private recent = 0;
  private intensity = 0;
  private relative = 0;
  private density = 0;
  private phase = 0;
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
    this.flux = new BassFlux(tuning, this.hop, sampleRate);
    this.poles = [25, 60, 180, 2500].map(hz => 1 - Math.exp((-2 * Math.PI * hz) / sampleRate));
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
    this.addPower(4, x);
    this.flux.push(x, this.frames);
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
    const rms = Math.sqrt(this.sums[4] / this.hop);
    this.loudness += (rms - this.loudness) * (rms > this.loudness ? 0.016 : 0.003);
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
    const score = this.flux.score(rms, Math.sqrt(this.sums[3] / this.hop), audible);
    // Compare the current phrase with a slowly falling level reference.
    this.recent += (rms - this.recent) * (rms > this.recent ? 0.09 : 0.04);
    this.relative = unit(
      (this.recent / Math.max(0.00001, this.tuning.noiseGate, this.loudness) - 0.45) * 1.8
    );
    this.density = audible ? this.spectrum.density : 0;
    const drive = audible
      ? this.relative *
        (0.46 * this.spectrum.breadth + 0.32 * this.density + 0.22 * this.flux.weight)
      : 0;
    this.intensity += (drive - this.intensity) * (drive > this.intensity ? 0.075 : 0.028);
    if (audible) {
      this.phase =
        (this.phase + ((0.008 + 0.086 * this.density) * this.hop * 200) / this.sampleRate) %
        (2 * Math.PI);
    }
    const threshold = 0.47 / this.tuning.transient;
    if (score < threshold * 0.57) this.armed = true;
    // Refine strength for 15 ms, without moving the first crossing or adding a second hit.
    const strength =
      (1 - Math.exp(-2.1 * Math.max(score * 0.5, score - 0.17))) *
      Math.min(1, 0.32 + 1.55 * this.flux.weight);
    if (audible && atMs - this.lastHit <= 15) {
      const last = this.hits[this.hits.length - 1];
      if (strength > last.strength) this.hits[this.hits.length - 1] = { ...last, strength };
    }
    if (audible && this.armed && score >= threshold && atMs - this.lastHit >= 42) {
      this.armed = false;
      this.lastHit = atMs;
      this.hits.push({ id: ++this.hitId, atMs, strength });
      if (this.hits.length > 16) this.hits.shift();
    }
    while (this.hits.length && atMs - this.hits[0].atMs > 600) this.hits.shift();
  }

  snapshot(): RhythmAnalysis {
    return {
      level: this.level,
      bassMotion: this.flux.motion,
      bassWeight: this.level > 0 ? this.flux.weight : 0,
      intensity: this.level > 0 ? this.intensity * Math.min(1, this.relative * 2) : 0,
      density: this.density,
      phase: this.phase,
      bands: [...this.bands],
      hits: [...this.hits],
      spectrum:
        this.level > 0
          ? this.spectrum.values.map(value => unit(Math.sqrt(value * this.gain)))
          : new Array<number>(16).fill(0)
    };
  }
}
