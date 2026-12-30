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
