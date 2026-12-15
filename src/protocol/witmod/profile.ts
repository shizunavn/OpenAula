import { validateFx, type Fx } from './effects';
import { ledOffset } from './ledMap';
import { type OfflineBoard } from '../../keyboard/registry/models/witmod';
import { encodeTrigger, encodeDeadband, encodeSwitches, type Trigger } from './hall';
import { encodeLayer, encodeAdvanced, encodeMacros, encodePairs, type Macro } from './mapping';
import {
  encodePerformance,
  encodeLight,
  encodePolling,
  encodeColors,
  type Light
} from './lighting';
import { sample } from './driver';
import { byte } from './frame';

export type Hall = Trigger & { top: number; bottom: number; switchId: number };
export type Advanced = {
  type: 1 | 2 | 3 | 4 | 5;
  keys: number[];
  routes: number[];
  steps: number[];
  duration: number;
};
export function advancedRecord(board: OfflineBoard, a: Advanced) {
  const data = new Uint8Array(40);
  if (
    ![1, 2, 3, 4, 5].includes(a.type) ||
    a.keys.length !== 4 ||
    a.routes.length !== 4 ||
    a.steps.length !== 16
  )
    throw new Error('Invalid binding');
  data[0] = a.type;
  const keys = a.keys.map(index => {
    const k = board.keys.find(v => v.index === index);
    if (!k) throw new Error('Key');
    return k;
  });
  const key = (offset: number, i: number) => data.set([0, keys[i].hid, 0, 0], offset);
  if (a.type === 1) {
    data.set(a.routes.map(byte), 1);
    for (let i = 0; i < 4; i++) {
      key(5 + i * 8, i);
      data.set(a.steps.slice(i * 4, i * 4 + 4).map(byte), 9 + i * 8);
    }
  } else if (a.type === 2) {
    key(1, 1);
    key(5, 0);
    data[9] = byte(a.duration);
  } else if (a.type === 3) key(1, 0);
  else {
    key(1, 0);
    key(7, 1);
    if (a.type === 4)
      for (let i = 0; i < 2; i++)
        data.set([Math.floor(keys[i].index / 22), keys[i].index % 22], 5 + 6 * i);
  }
  return data;
}
export type KeyState = {
  hall: Hall;
  base: number;
  fn: number;
  colors: [string, string];
  macro: number | null;
  // Optional so existing v1 browser profiles stay readable.
  binding?: number | null;
};
export type Profile = {
  fx?: Fx;
  product: string;
  keys: Record<number, KeyState>;
  macros: (Macro | null)[];
  advanced: Record<number, Advanced>;
  pairs: number[][];
  enabled: boolean;
  light: Light;
  side: Light;
  locks: number;
  rate: number;
};
export function defaults(board: OfflineBoard): Profile {
  const light = {
    mode: 1,
    brightness: 2,
    speed: 3,
    foreground: '#0a141e',
    background: '#0a141e',
    direction: 0,
    fullColor: false,
    power: true
  };
  const keys: Profile['keys'] = {};
  for (const k of board.keys)
    keys[k.index] = {
      base: k.hid,
      fn: 0,
      macro: null,
      colors: ['#000000', '#000000'],
      hall: { mode: 13, travel: 150, down: 20, up: 30, top: 5, bottom: 6, switchId: 1 }
    };
  return {
    product: board.product,
    keys,
    macros: Array(10).fill(null),
    advanced: {},
    pairs: [],
    enabled: false,
    light,
    side: { ...light },
    locks: 0,
    rate: 1
  };
}
export function preview(board: OfflineBoard, p: Profile) {
  if (
    !p ||
    board.product !== p.product ||
    !p.keys ||
    typeof p.keys !== 'object' ||
    Array.isArray(p.keys) ||
    !p.advanced ||
    typeof p.advanced !== 'object' ||
    Array.isArray(p.advanced) ||
    !Array.isArray(p.macros) ||
    !Array.isArray(p.pairs) ||
    Object.keys(p.keys).length !== board.keys.length ||
    p.macros.length !== 10 ||
    typeof p.enabled !== 'boolean'
  )
    throw new Error('Invalid profile');
  if (p.fx !== undefined) validateFx(p.fx);
  const base = new Uint8Array(528),
    fn = new Uint8Array(528),
    bands = new Uint8Array(264),
    switches = new Uint8Array(132);
  const colors = [new Uint8Array(396), new Uint8Array(396)];
  const groups = new Map<string, { indices: number[]; hall: Hall }>();
  for (const k of board.keys) {
    const i = k.index,
      v = p.keys[i];
    if (!Object.hasOwn(p.keys, i) || !v?.hall || !Array.isArray(v.colors))
      throw new Error('Invalid profile');
    const h = v.hall;
    if (
      ![1, 2, 3, 5].includes(h.switchId) ||
      [h.top, h.bottom].some(x => x > 100) ||
      [h.travel, h.down, h.up].some(x => x < 8) ||
      (h.mode === 12 && h.down !== h.up)
    )
      throw new Error('Invalid Hall settings');
    const id = [h.mode, h.travel, h.down, h.up].join(',');
    const group = groups.get(id) ?? { indices: [], hall: h };
    group.indices.push(i);
    groups.set(id, group);
    bands.set([byte(h.top), byte(h.bottom)], i * 2);
    switches[i] = h.switchId;
    base.set([k.code === 'KeyFn' && v.base === k.hid ? 1 : 0, byte(v.base)], 4 * i);
    if (v.binding != null) {
      const slot = byte(v.binding);
      if (
        v.macro !== null ||
        slot >= board.preview.advanced ||
        !p.advanced[slot] ||
        ![1, 2, 3].includes(p.advanced[slot].type)
      )
        throw new Error('Invalid advanced slot');
      // OEM wmIndex 1342–1346, agreement 340–341. Base layer only.
      base.set([23, slot, slot, 0], 4 * i);
    }
    if (v.macro !== null) {
      if (!p.macros[byte(v.macro)]) throw new Error('Unassigned macro');
      base.set([16, k.hid, v.macro, 0], 4 * i);
    }
    fn[i * 4 + 1] = byte(v.fn);
    colors.forEach((data, b) => {
      const c = v.colors[b];
      if (!/^#[0-9a-f]{6}$/i.test(c)) throw new Error('Color');
      for (let j = 0; j < 3; j++)
        data[ledOffset(i) + j] = parseInt(c.slice(1 + 2 * j, 3 + 2 * j), 16);
    });
  }
  return {
    base: encodeLayer(0, base),
    fn: encodeLayer(2, fn),
    trigger: [...groups.values()].map(g => encodeTrigger(g.indices, g.hall)),
    deadband: encodeDeadband(bands),
    switches: encodeSwitches(switches),
    macros: encodeMacros(p.macros),
    advanced: encodeAdvanced(
      new Map(Object.entries(p.advanced).map(([i, a]) => [Number(i), advancedRecord(board, a)]))
    ),
    pairs: encodePairs(p.pairs),
    pairState: sample(p.enabled ? 'enablePairs' : 'disablePairs'),
    light: encodeLight(p.light),
    side: encodeLight(p.side, true),
    colors: colors.map((c, i) => encodeColors(i as 0 | 1, c)),
    performance: encodePerformance(p.locks, false),
    polling: encodePolling(p.rate)
  };
}
export function storageKey(board: OfflineBoard, slot: number) {
  if (!Number.isInteger(slot) || slot < 1 || slot > board.preview.slots)
    throw new RangeError('slot');
  return ['OpenAula', 'witmod', 'v1', board.product, slot].join('.');
}
export function restore(board: OfflineBoard, raw: string | null): Profile {
  if (raw === null) return defaults(board);
  const p: Profile = JSON.parse(raw);
  preview(board, p);
  return p;
}
