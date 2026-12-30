export const DEFAULT_AUTO_SWITCH_DEBOUNCE_MS = 800;
export const MAX_AUTO_SWITCH_DEBOUNCE_MS = 5000;

export function normalizeAutoSwitchDebounceMs(
  value: unknown,
  fallback = DEFAULT_AUTO_SWITCH_DEBOUNCE_MS
) {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(MAX_AUTO_SWITCH_DEBOUNCE_MS, Math.max(0, Math.round(value)))
    : fallback;
}

export const DEFAULT_AUTO_SWITCH_DWELL_MS = 3000;
export const MIN_AUTO_SWITCH_DWELL_MS = 1000;
export const MAX_AUTO_SWITCH_DWELL_MS = 10000;

export function normalizeAutoSwitchDwellMs(
  value: unknown,
  fallback = DEFAULT_AUTO_SWITCH_DWELL_MS
) {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(MAX_AUTO_SWITCH_DWELL_MS, Math.max(MIN_AUTO_SWITCH_DWELL_MS, Math.round(value)))
    : fallback;
}
