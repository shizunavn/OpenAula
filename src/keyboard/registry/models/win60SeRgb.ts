import type { BoardRgbModeSpec } from '../types';

// WIN60 SE P4 onboard lighting catalog (metadata only; no transport mapping).
// IDs and order are the OEM hub `w` array (assets/HOQN05A_.js); names are from
// `lightEffectPhotonLink` in the OEM web app. Local firmware checks confirm
// command 0x06/0x02 round-trips IDs 0-19 and the OEM table stops at 20.
// That is readback evidence only: actual effect rendering and per-mode control
// support (color/speed/reactive) have not been verified on hardware, so the
// flags below are conservative UI defaults, not claims about the firmware.
export const WIN60_SE_RGB_MODES: readonly BoardRgbModeSpec[] = [
  { id: 0, name: 'Serene Eternity', reactive: false, color: true, speed: false },
  { id: 1, name: 'Dynamic Wave', reactive: false, color: true, speed: true },
  { id: 2, name: 'Wind Over Wheat', reactive: false, color: true, speed: true },
  { id: 3, name: 'Spectrum Breathing', reactive: false, color: true, speed: true },
  { id: 4, name: 'Steady Spectrum', reactive: false, color: true, speed: true },
  { id: 5, name: 'Brook Flow', reactive: false, color: true, speed: true },
  { id: 6, name: 'Rainbow Loop', reactive: false, color: true, speed: true },
  { id: 7, name: 'Grain of Light', reactive: false, color: true, speed: true },
  { id: 8, name: 'Chaos', reactive: false, color: true, speed: true },
  { id: 9, name: 'Downpour', reactive: false, color: true, speed: true },
  { id: 10, name: 'Dragonfly Touch', reactive: false, color: true, speed: true },
  { id: 11, name: 'Pinwheel Spin', reactive: false, color: true, speed: true },
  { id: 12, name: 'Tides', reactive: false, color: true, speed: true },
  { id: 13, name: 'Water Vortex', reactive: false, color: true, speed: true },
  { id: 14, name: 'Double Vortex', reactive: false, color: true, speed: true },
  { id: 15, name: 'Scan', reactive: false, color: true, speed: true },
  { id: 16, name: 'Color Block Slide', reactive: false, color: true, speed: true },
  { id: 17, name: 'Spark', reactive: false, color: true, speed: true },
  { id: 18, name: 'Snow Trail', reactive: false, color: true, speed: true },
  { id: 19, name: 'Ripple Touch', reactive: false, color: true, speed: true }
];
