import type { BoardRgbModeSpec } from '../types';

export type WitmodRgbMode = BoardRgbModeSpec & {
  firmwareId: number | null;
  directions: readonly number[];
  background: boolean;
  fullColor: boolean;
};

// Local profiles already use 0 for Off and 1 for Custom. Keep those IDs reserved.
export const WITMOD_RGB_OFF = 0;
export const WITMOD_RGB_CUSTOM = 1;
export const WITMOD_RGB_MAX_BRIGHTNESS = 4;
export const WITMOD_RGB_MAX_SPEED = 4;
const BUILT_IN_MODE_OFFSET = 300;

function builtIn(
  firmwareId: number,
  name: string,
  {
    reactive = false,
    speed = true,
    directions = []
  }: {
    reactive?: boolean;
    speed?: boolean;
    directions?: readonly number[];
  } = {}
): WitmodRgbMode {
  return {
    id: BUILT_IN_MODE_OFFSET + firmwareId,
    firmwareId,
    name,
    reactive,
    color: true,
    speed,
    directions,
    background: firmwareId !== 0,
    fullColor: firmwareId !== 0
  };
}

// HE 3.14.30, in the order returned by 0x0A. KZ uses this catalog for local simulation.
// Control flags follow refreshColorView in the AULA web driver.
export const WITMOD_RGB_MODES: readonly WitmodRgbMode[] = [
  {
    id: WITMOD_RGB_OFF,
    firmwareId: null,
    name: 'Off',
    reactive: false,
    color: false,
    speed: false,
    directions: [],
    background: false,
    fullColor: false
  },
  builtIn(2, 'Wave', { directions: [0, 1, 2, 3, 4, 5] }),
  builtIn(1, 'Breath'),
  builtIn(3, 'Neon'),
  builtIn(9, 'Twinkle'),
  builtIn(4, 'Radar', { directions: [0, 1] }),
  builtIn(0, 'Static', { speed: false }),
  builtIn(14, 'Auto Ripple'),
  builtIn(15, 'Striation', { directions: [0, 1] }),
  builtIn(6, 'Reactive', { reactive: true }),
  builtIn(7, 'Aurora', { reactive: true, directions: [4, 5] }),
  builtIn(11, 'Cross', { reactive: true }),
  builtIn(12, 'Speed Respond', { reactive: true, speed: false, directions: [2, 3] }),
  builtIn(16, 'Fireworks', { reactive: true }),
  builtIn(8, 'Ripple', { reactive: true }),
  {
    id: WITMOD_RGB_CUSTOM,
    firmwareId: 10,
    name: 'Custom',
    reactive: false,
    color: true,
    speed: false,
    perKey: true,
    directions: [],
    background: false,
    fullColor: false
  }
];

export function getWitmodRgbMode(id: number): WitmodRgbMode | undefined {
  return WITMOD_RGB_MODES.find(mode => mode.id === id);
}
