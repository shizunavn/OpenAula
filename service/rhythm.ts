import { defaultRhythm, validateRhythm, restoreRhythm, RHYTHM_MODES, nationStyles, type RhythmConfiguration } from '../src/keyboard/rhythm';
export { defaultRhythm, validateRhythm, restoreRhythm, RHYTHM_MODES };
export type { RhythmConfiguration };
export const RHYTHM_SIDE_VERIFIED = false;
/** Side modes that still need count/order/channel verification on real hardware. */
const RHYTHM_SIDE_UNVERIFIED: readonly RhythmConfiguration['sideMode'][] = [501, 502, 503, 504, 505, 506];
export function nativeRhythmCommand(input: RhythmConfiguration) {
  const c = validateRhythm(input);
  if (!RHYTHM_SIDE_VERIFIED && RHYTHM_SIDE_UNVERIFIED.includes(c.sideMode)) {
    throw Error('Side rhythm has not been verified on HERO68 hardware. Select Leave onboard for live playback.');
  }
  const response = c.response;
  const extra = response ? [2, nationStyles.indexOf(response.nationStyle), response.punch,
    response.attackMs, response.background, response.ducking, response.trailMs,
    response.elasticity, response.treble, response.bassLow, response.bassHigh,
    response.bassSensitivity, response.transient, Number(response.adaptiveGain), response.noiseGate] : [];
  return 'rhythm:' + [c.keyMode, c.sideMode, c.brightness, c.sensitivity, c.releaseMs, ...[1, 3, 5].map(i => parseInt(c.color.slice(i, i + 2), 16)), ['fixed', 'rainbow', 'aurora', 'fire'].indexOf(c.palette), c.spectrum.db, ['hann', 'hamming', 'blackman'].indexOf(c.spectrum.window), c.spectrum.spatialRadius, 1, Buffer.from(c.endpoint, 'utf8').toString('hex'), ...extra].join(';');
}
