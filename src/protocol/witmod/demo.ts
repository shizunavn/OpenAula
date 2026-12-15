import { syntheticHall } from './mock';

const MAX_RAW = 340;
const ATTACK_MS = 48;
const HOLD_MS = 92;
const RELEASE_MS = 120;
const ACTIVE_MS = ATTACK_MS + HOLD_MS + RELEASE_MS;
const STEP_MS = 180;
export const PATTERN: readonly number[] = [46, 68, 69, 70, 116, 103, 124, 125, 126];
export const CYCLE_MS = (PATTERN.length + 1) * STEP_MS;

function envelope(elapsed: number): number {
  if (elapsed < 0 || elapsed >= ACTIVE_MS) return 0;

  if (elapsed < ATTACK_MS) {
    return 0.5 - 0.5 * Math.cos((Math.PI * elapsed) / ATTACK_MS);
  }

  if (elapsed < ATTACK_MS + HOLD_MS) return 1;

  const releaseElapsed = elapsed - ATTACK_MS - HOLD_MS;
  return 0.5 + 0.5 * Math.cos((Math.PI * releaseElapsed) / RELEASE_MS);
}

export function demoDepth(index: number, ms: number): number {
  if (!Number.isFinite(ms)) return 0;

  const slot = PATTERN.indexOf(index);
  if (slot < 0) return 0;

  const cycleTime = ((ms % CYCLE_MS) + CYCLE_MS) % CYCLE_MS;
  const elapsed = cycleTime - slot * STEP_MS;
  const level = envelope(elapsed);
  if (level <= 0) return 0;

  const raw = Math.round(MAX_RAW * level);
  return Math.max(0, Math.min(MAX_RAW, raw));
}

export function demoReport(index: number, ms: number): Uint8Array {
  return syntheticHall(index, demoDepth(index, ms), 1);
}
