import { WIN60_SE_MATRIX_BY_KEY } from '../../keyboard/registry/models/win60Se.layout';
import { HP_COLUMNS, HP_ROWS, hpPacket } from './codec';
import { supportsHpWrites } from './driver';
import { hpSession } from './session';

export function setHpCalibration(active: boolean) {
  return hpSession.run(async (exchange, identity) => {
    if (!supportsHpWrites(identity)) throw new Error('WIN60 SE firmware is read-only');
    const packet = hpPacket(7, 1, 1, 1, Number(active));
    await exchange(packet, 6);
  });
}

export function readHpCalibrationProgress() {
  return hpSession.run(async exchange => {
    const rows: Uint8Array[] = [];
    for (let row = 0; row < HP_ROWS; row++) {
      const reply = await exchange(hpPacket(4, 9, row, 255, 0), 6);
      rows.push(reply.subarray(6, 6 + HP_COLUMNS));
    }
    const cells = Object.values(WIN60_SE_MATRIX_BY_KEY);
    return {
      count: cells.filter(([row, col]) => rows[row][col] === 2).length,
      total: cells.length
    };
  });
}
