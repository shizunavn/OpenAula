export const HP_REPORT_ID = 0;
export const HP_REPORT_SIZE = 64;
export const HP_VENDOR_ID = 0x38a6;
export const HP_PRODUCT_ID = 0x291a;
export const HP_USAGE_PAGE = 0xff00;
export const HP_USAGE = 1;
export const HP_ROWS = 5;
export const HP_COLUMNS = 14;
export const HP_BOARD_ID = '0204010440000000';

export type HpIdentity = {
  boardId: typeof HP_BOARD_ID;
  firmwareVersion: string;
  runMode: 1 | 2;
  fnLayers: number;
  profileCount: number;
  userProfileCount: number;
  lightProfileCount: number;
};

export function hpPacket(command: number, subcommand: number, ...data: number[]): Uint8Array {
  const bytes = [0, command, subcommand, ...data];
  if (
    bytes.length > HP_REPORT_SIZE ||
    bytes.some(byte => !Number.isInteger(byte) || byte < 0 || byte > 255)
  ) {
    throw new RangeError('Invalid PhotonLink report');
  }
  const buffer = new Uint8Array(HP_REPORT_SIZE);
  buffer.set(bytes);
  return buffer;
}

export const hpSync = () => hpPacket(0x01, 0x01);

export function hpReplyMatches(request: Uint8Array, reply: Uint8Array, echoEnd = 3): boolean {
  return (
    reply.length === HP_REPORT_SIZE &&
    request.subarray(0, echoEnd).every((byte, index) => reply[index] === byte)
  );
}

export function decodeHpIdentity(reply: Uint8Array): HpIdentity {
  if (!hpReplyMatches(hpSync(), reply)) {
    throw new Error('Invalid WIN60 SE identity report');
  }
  const boardId = Array.from(reply.subarray(3, 11), byte =>
    byte.toString(16).padStart(2, '0')
  ).join('');
  const runMode = reply[43];
  if (boardId !== HP_BOARD_ID || (runMode !== 1 && runMode !== 2)) {
    throw new Error('WIN60 SE application mode required');
  }
  const [fnLayers, rows, columns, profileCount, userProfileCount, lightProfileCount] =
    reply.subarray(48, 54);
  if (
    rows !== HP_ROWS ||
    columns !== HP_COLUMNS ||
    fnLayers < 1 ||
    profileCount < 1 ||
    profileCount > 4 ||
    userProfileCount > profileCount
  ) {
    throw new Error('Unsupported WIN60 SE capabilities');
  }
  return {
    boardId,
    runMode,
    firmwareVersion: reply.subarray(44, 48).join('.'),
    fnLayers,
    profileCount,
    userProfileCount,
    lightProfileCount
  };
}
