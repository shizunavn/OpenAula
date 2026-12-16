import { MACRO_ACTIONS, validateMacro, type MacroDefinition } from '../../state/macros';
import { encodeMacroRemap, type MacroRemapBinding } from '../hero68/remap';
import { hpPacket } from './codec';
import { hpU16, isHpStandardUsage } from './configuration';
import type { HpExchange } from './session';

export const HP_MACRO_BASE = 0xf500;
const HP_MACRO_COUNT = 16;
const STEPS_PER_REPORT = 14;
const MACRO_MODES = { circle: 0, button: 2, repeat: 4 } as const;

export function isHpMacroValue(value: number) {
  return value >= HP_MACRO_BASE && value < HP_MACRO_BASE + HP_MACRO_COUNT;
}

async function readMacroMode(exchange: HpExchange, index: number) {
  const report = await exchange(hpPacket(4, 2, 0, 1, index), 6);
  return { mode: report[6], count: hpU16(report, 7), loops: hpU16(report, 9) };
}

export async function decodeHpMacroRemap(exchange: HpExchange, value: number) {
  const index = value - HP_MACRO_BASE;
  const { mode, count, loops } = await readMacroMode(exchange, index);
  if (!count) return value;
  if (mode === 2 && loops === 65000) return encodeMacroRemap(index, 'button', 1);
  if (mode === 4 || mode === 5) return encodeMacroRemap(index, 'repeat', 1);
  if (mode <= 3 && loops > 0 && loops <= 255) return encodeMacroRemap(index, 'circle', loops);
  return value;
}

export type HpMacroUpload = {
  index: number;
  mode: number;
  loops: number;
  events: number[][];
  alreadyStored: boolean;
};

async function readMacroPage(exchange: HpExchange, index: number, page: number) {
  return exchange(hpPacket(4, 2, 0, 2, index, page), 7);
}

export async function prepareHpMacro(
  exchange: HpExchange,
  binding: MacroRemapBinding,
  macro: MacroDefinition
) {
  validateMacro(macro);
  const report = await exchange(hpPacket(4, 2, 0, 0), 5);
  const delayUnit = report[5];
  const capacity = hpU16(report, 7);
  const index = binding.macroIndex;
  if (
    !delayUnit ||
    index >= Math.min(HP_MACRO_COUNT, report[6]) ||
    macro.events.length > capacity
  ) {
    throw new RangeError('WIN60 SE macro exceeds the device capacity');
  }
  const mode = MACRO_MODES[binding.mode];
  const loops =
    binding.mode === 'circle' ? binding.count : binding.mode === 'button' ? 65000 : 65535;
  const events = macro.events.map(event => {
    const usage = MACRO_ACTIONS.find(action => action.name === event.key)?.value;
    if (usage === undefined || !isHpStandardUsage(usage) || event.key.startsWith('Mouse')) {
      throw new RangeError('WIN60 SE beta macros accept standard keyboard keys');
    }
    const delay = Math.round(event.delayMs / delayUnit);
    if (delay < 0 || delay > 0x7fff) throw new RangeError('WIN60 SE macro delay exceeds its limit');
    return [(delay >> 8) | (event.type === 'down' ? 0x80 : 0), delay & 255, 0x10, usage];
  });
  const previous = await readMacroMode(exchange, index);
  const matches =
    previous.mode === mode && previous.count === events.length && previous.loops === loops;
  if (previous.count && (!matches || !(await verifyMacroPages(exchange, index, events)))) {
    throw new Error('WIN60 SE macro slot already contains different data');
  }
  return { index, mode, loops, events, alreadyStored: matches };
}

async function verifyMacroPages(exchange: HpExchange, index: number, events: number[][]) {
  for (let start = 0; start < events.length; start += STEPS_PER_REPORT) {
    const report = await readMacroPage(exchange, index, start / STEPS_PER_REPORT);
    const page = events.slice(start, start + STEPS_PER_REPORT).flat();
    if (page.some((byte, offset) => report[7 + offset] !== byte)) return false;
  }
  return true;
}

export async function writeHpMacro(
  exchange: HpExchange,
  upload: HpMacroUpload,
  verifySlot: () => Promise<void>
) {
  if (upload.alreadyStored) return;
  const { index, mode, loops, events } = upload;
  const count = events.length;
  await verifySlot();
  await exchange(
    hpPacket(4, 2, 1, 1, index, mode, count >> 8, count & 255, loops >> 8, loops & 255),
    6
  );
  for (let start = 0; start < count; start += STEPS_PER_REPORT) {
    await verifySlot();
    await exchange(
      hpPacket(
        4,
        2,
        1,
        2,
        index,
        start / STEPS_PER_REPORT,
        ...events.slice(start, start + STEPS_PER_REPORT).flat()
      ),
      7
    );
  }
  await verifySlot();
  const check = await readMacroMode(exchange, index);
  if (
    check.mode !== mode ||
    check.count !== count ||
    check.loops !== loops ||
    !(await verifyMacroPages(exchange, index, events))
  ) {
    throw new Error('WIN60 SE macro readback mismatch');
  }
}
