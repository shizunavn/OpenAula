import { RhythmAnalyzer, type RhythmTuning } from '../keyboard/rhythmAnalysis';

declare const sampleRate: number;
declare const currentFrame: number;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}
declare function registerProcessor(name: string, processor: typeof AudioWorkletProcessor): void;

class RhythmProcessor extends AudioWorkletProcessor {
  private analyzer = new RhythmAnalyzer(sampleRate);
  private originMs: number | undefined;
  private nextReport = 0;

  constructor() {
    super();
    this.port.onmessage = (event: MessageEvent<RhythmTuning>) => {
      this.analyzer = new RhythmAnalyzer(sampleRate, event.data);
      this.originMs = undefined;
    };
  }

  process(inputs: Float32Array[][]) {
    const channels = inputs[0];
    if (!channels?.length) return true;
    const ms = (currentFrame * 1000) / sampleRate;
    this.originMs ??= ms;
    for (let i = 0; i < channels[0].length; i++) {
      // Preserve bass in mixes with wide or inverted stereo channels.
      let sample = channels[0][i];
      for (let c = 1; c < channels.length; c++) {
        if (Math.abs(channels[c][i]) > Math.abs(sample)) sample = channels[c][i];
      }
      this.analyzer.push(sample);
    }
    if (ms >= this.nextReport) {
      this.nextReport = ms + 10;
      this.port.postMessage({
        frameMs: ms,
        originMs: this.originMs,
        analysis: this.analyzer.snapshot()
      });
    }
    return true;
  }
}

registerProcessor('openaula-rhythm', RhythmProcessor);
