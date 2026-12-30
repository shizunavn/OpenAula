import type { BoardDescriptor } from '../types';
import { HERO84_BOARD } from './hero84.board';

// HERO75 HE V1.10 shares the 84-key ByteTech layout. Keep its identity
// separate so profiles and future switch/lighting overrides stay board-specific.
export const HERO75_BOARD: BoardDescriptor = {
  ...HERO84_BOARD,
  id: 'hero75',
  capabilities: { ...HERO84_BOARD.capabilities, writablePollingRate: true },
  deviceSettings: { ...HERO84_BOARD.deviceSettings, writablePollingRate: true },
  name: 'Hero75',
  label: 'AULA HERO 75 HE',
  usb: {
    ...HERO84_BOARD.usb,
    productIds: [0x103e, 0x1000],
    productNames: ['AULA HERO 75 HE', 'HERO 75 HE', 'AULA HERO75 HE', 'HERO75HE', 'HERO75'],
    deviceUuids: ['120000000015'],
    modelByte: 0x15
  }
};
