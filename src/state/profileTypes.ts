import type { HeroDeviceModelId } from '../keyboard/devices';
import type { ProfileSlot } from '../protocol/hero68/types';
import type { ProfileDraft } from './persistence';

declare const Buffer:
  | {
      from: (input: string, encoding?: string) => { toString: (encoding?: string) => string };
    }
  | undefined;

export type ProfileNamespace = 'onboard' | 'linked' | 'inactive';

export type ProfileId =
  | { namespace: 'onboard'; slotIndex: ProfileSlot; deviceModel: HeroDeviceModelId }
  | {
      namespace: 'linked';
      uid: string;
      targetSlot?: ProfileSlot;
      deviceModel: HeroDeviceModelId;
    }
  | { namespace: 'inactive'; uid: string; deviceModel: HeroDeviceModelId };

export type AppFilterMatchType = 'AllMatches' | 'AnyMatches';

export type CustomAppFilter =
  | { kind: 'processName'; value: string; caseSensitive?: boolean }
  | { kind: 'processDirectory'; value: string; caseSensitive?: boolean }
  | { kind: 'windowTitle'; value: string; caseSensitive?: boolean }
  | { kind: 'processFullPath'; value: string; caseSensitive?: boolean };

export interface LinkedAppRule {
  id: string;
  name: string;
  iconUrl?: string;
  sourceType: 'running' | 'steam' | 'disk' | 'custom';
  steamAppId?: number;
  matchType: AppFilterMatchType;
  filters: CustomAppFilter[];
}

export type WootPresetType = 'fps' | 'racing' | 'typing' | 'analog' | 'tenz' | 'custom';

export interface WootProfileMetadata {
  uid: string;
  name: string; // Max 55 UTF-8 bytes
  color: string; // Hex color, default '#ffd45c'
  icon: string; // Profile icon ID: 'hw:keyboard', 'emo:cat', 'play:target', etc.
  tier?: ProfileNamespace;
  presetType?: WootPresetType;
  createdFor: HeroDeviceModelId;
  updatedAt: number;
  executionMode: 'slot-switch' | 'ram-stream';
  mappedOnboardSlot?: ProfileSlot; // Hardware slot (0..2 on HERO, 0..3 on WIN68 HE MAX)
  linkedApps: LinkedAppRule[];
}

export interface StoredProfileRecord {
  metadata: WootProfileMetadata;
  draft: ProfileDraft;
}

export type SavedKeyboardProfile = StoredProfileRecord;

export const MAX_PROFILE_NAME_BYTES = 55;
export const MAX_FILTERS_PER_APP = 3;
export const MAX_LINKED_PROFILES = 10;
export const MAX_INACTIVE_PROFILES = 25;
export const REQUIRED_AUTO_PROFILE_SERVICE_VERSION = '1.8.0';

export const WOOT_PROFILE_COLORS: readonly string[] = [
  '#ffd45c', // Amber Gold
  '#38bdf8', // Sky Blue
  '#4ade80', // Emerald Green
  '#f87171', // Coral Red
  '#a78bfa', // Violet
  '#fb923c', // Orange
  '#f472b6', // Pink
  '#2dd4bf', // Teal
  '#e2e8f0' // Silver
];

export const DEFAULT_PROFILE_ICON_ID = 'oa:black';

export const PROFILE_ICON_MAP: Readonly<Record<string, string>> = {
  // OpenAula Switch Mascot Memes (19)
  'switch:gaming': 'switch-gaming',
  'switch:bonk': 'switch-bonk',
  'switch:smug': 'switch-smug',
  'switch:cool': 'switch-cool',
  'switch:winner': 'switch-winner',
  'switch:pog': 'switch-pog',
  'switch:cooking': 'switch-cooking',
  'switch:neko': 'switch-neko',
  'switch:heart': 'switch-heart',
  'switch:o7': 'switch-o7',
  'switch:sip-tea': 'switch-sip-tea',
  'switch:popcorn': 'switch-popcorn',
  'switch:peek': 'switch-peek',
  'switch:shh': 'switch-shh',
  'switch:think': 'switch-think',
  'switch:pray': 'switch-pray',
  'switch:cold': 'switch-cold',
  'switch:broke': 'switch-broke',
  'switch:pirate': 'switch-pirate',

  // OpenAula Signature Glowing [ H ] (28)
  'oa:white': 'oa-white',
  'oa:black': 'oa-black',
  'oa:pastel-red': 'oa-pastel-red',
  'oa:pastel-orange': 'oa-pastel-orange',
  'oa:pastel-yellow': 'oa-pastel-yellow',
  'oa:pastel-green': 'oa-pastel-green',
  'oa:pastel-blue': 'oa-pastel-blue',
  'oa:pastel-purple': 'oa-pastel-purple',
  'oa:pastel-pink': 'oa-pastel-pink',
  'oa:red': 'oa-red',
  'oa:orange': 'oa-orange',
  'oa:yellow': 'oa-yellow',
  'oa:green': 'oa-green',
  'oa:turquoise': 'oa-turquoise',
  'oa:blue': 'oa-blue',
  'oa:purple': 'oa-purple',
  'oa:magenta': 'oa-magenta',
  'oa:pride': 'oa-pride',
  'oa:sunset': 'oa-sunset',
  'oa:amber-gold': 'oa-amber-gold',
  'oa:holo-pearl': 'oa-holo-pearl',
  'oa:peach-blue': 'oa-peach-blue',
  'oa:cyan-purple': 'oa-cyan-purple',
  'oa:aqua-mint': 'oa-aqua-mint',
  'oa:green-lime': 'oa-green-lime',
  'oa:iridescent': 'oa-iridescent',
  'oa:rose-violet': 'oa-rose-violet',
  'oa:coral-pink': 'oa-coral-pink',

  // Gradient Discs (18)
  'grad:silver': 'grad-silver',
  'grad:black': 'grad-black',
  'grad:pastel-red': 'grad-pastel-red',
  'grad:pastel-orange': 'grad-pastel-orange',
  'grad:pastel-yellow': 'grad-pastel-yellow',
  'grad:pastel-green': 'grad-pastel-green',
  'grad:pastel-blue': 'grad-pastel-blue',
  'grad:pastel-purple': 'grad-pastel-purple',
  'grad:pastel-pink': 'grad-pastel-pink',
  'grad:red': 'grad-red',
  'grad:orange': 'grad-orange',
  'grad:yellow': 'grad-yellow',
  'grad:green': 'grad-green',
  'grad:turquoise': 'grad-turquoise',
  'grad:blue': 'grad-blue',
  'grad:purple': 'grad-purple',
  'grad:magenta': 'grad-magenta',
  'grad:pride': 'grad-pride'
};

const PRESET_ICON_ALIASES: Readonly<Record<string, string>> = {
  fps: 'switch:bonk',
  racing: 'switch:cool',
  typing: 'switch:sip-tea',
  analog: 'switch:gaming',
  tenz: 'switch:winner',
  code: 'switch:cooking',
  music: 'switch:gaming',
  sparkles: 'switch:neko',
  custom: DEFAULT_PROFILE_ICON_ID,
  // Migration aliases for prior icon sets
  'emo:sunglasses': 'switch:cool',
  'emo:mind-blown': 'switch:pog',
  'emo:cat': 'switch:neko',
  'emo:cat-smirk': 'switch:smug',
  'emo:cat-cry': 'switch:broke',
  'hw:keyboard': 'switch:gaming',
  'hw:threshold': 'switch:gaming',
  'hw:circuit': 'switch:think',
  'hw:terminal': 'switch:cooking',
  'hw:settings': DEFAULT_PROFILE_ICON_ID,
  'play:target': 'switch:bonk',
  'play:racing': 'switch:cool',
  'play:trophy': 'switch:winner',
  'play:gamepad': 'switch:gaming',
  'play:music': 'switch:gaming',
  'sig:oa-ink': DEFAULT_PROFILE_ICON_ID,
  'sig:oa-cobalt': 'oa:blue',
  'pal:pog': 'switch:pog',
  'pal:smug': 'switch:smug',
  'pal:cry': 'switch:broke',
  'pal:cool': 'switch:cool',
  'pal:heart': 'switch:heart',
  'hw:keycap': 'switch:gaming',
  'hw:switch': 'switch:gaming',
  'hw:pcb': 'switch:think',
  'play:wasd': 'switch:bonk',
  'play:aim': 'switch:bonk',
  'play:apex': 'switch:cool',
  'play:rt': 'switch:bonk',
  'play:rhythm': 'switch:gaming',
  'play:pad': 'switch:gaming',
  'play:macro': 'switch:cooking'
};

export function normalizeProfileIconId(iconId?: string | null): string {
  if (!iconId) {
    return DEFAULT_PROFILE_ICON_ID;
  }
  if (PROFILE_ICON_MAP[iconId]) {
    return iconId;
  }
  if (PRESET_ICON_ALIASES[iconId]) {
    return PRESET_ICON_ALIASES[iconId];
  }
  return DEFAULT_PROFILE_ICON_ID;
}

export function resolveProfileIconUrl(iconId?: string | null): string {
  const normalized = normalizeProfileIconId(iconId);
  return `/images/profile-icons/${PROFILE_ICON_MAP[normalized]}.svg`;
}

export type ProfileIconCategory = 'switch' | 'signature' | 'gradients';

export const PROFILE_ICON_CATEGORIES: readonly {
  id: ProfileIconCategory;
  label: string;
  icons: readonly string[];
}[] = [
  {
    id: 'switch',
    label: 'SWITCH MEMES',
    icons: Object.keys(PROFILE_ICON_MAP).filter(k => k.startsWith('switch:'))
  },
  {
    id: 'signature',
    label: 'OPENAULA',
    icons: Object.keys(PROFILE_ICON_MAP).filter(k => k.startsWith('oa:'))
  },
  {
    id: 'gradients',
    label: 'GRADIENTS',
    icons: Object.keys(PROFILE_ICON_MAP).filter(k => k.startsWith('grad:'))
  }
];

export interface WootPresetDefinition {
  id: WootPresetType;
  title: string;
  description: string;
  defaultName: string;
  color: string;
  icon: string;
  imageSrc: string;
  actuationMm: number;
  rapidTrigger: boolean;
  rapidSensitivityMm: number;
}

export const WOOT_PROFILE_PRESETS: readonly WootPresetDefinition[] = [
  {
    id: 'fps',
    title: 'FPS',
    description:
      'Ultra-fast actuation (0.4 mm) and Rapid Trigger (0.15 mm) for competitive shooters.',
    defaultName: 'New FPS Profile',
    color: '#f87171',
    icon: 'switch:bonk',
    imageSrc: '/images/profile-presets/fps.svg',
    actuationMm: 0.4,
    rapidTrigger: true,
    rapidSensitivityMm: 0.15
  },
  {
    id: 'racing',
    title: 'Racing',
    description: 'Smooth travel response (1.2 mm) with balanced Rapid Trigger (0.35 mm).',
    defaultName: 'New Racing Profile',
    color: '#fb923c',
    icon: 'switch:cool',
    imageSrc: '/images/profile-presets/racing.svg',
    actuationMm: 1.2,
    rapidTrigger: true,
    rapidSensitivityMm: 0.35
  },
  {
    id: 'typing',
    title: 'Typing',
    description: 'Comfortable 2.0 mm actuation point with Rapid Trigger disabled to prevent typos.',
    defaultName: 'New Typing Profile',
    color: '#38bdf8',
    icon: 'switch:sip-tea',
    imageSrc: '/images/profile-presets/typing.svg',
    actuationMm: 2.0,
    rapidTrigger: false,
    rapidSensitivityMm: 0.65
  },
  {
    id: 'analog',
    title: 'Analog Movement',
    description: 'Optimized 1.0 mm actuation for hybrid keyboard + analog controller workflows.',
    defaultName: 'New Analog Profile',
    color: '#4ade80',
    icon: 'switch:gaming',
    imageSrc: '/images/profile-presets/analog.svg',
    actuationMm: 1.0,
    rapidTrigger: true,
    rapidSensitivityMm: 0.25
  },
  {
    id: 'tenz',
    title: 'TenZ Pro FPS',
    description:
      'Instant 0.1 mm actuation and 0.15 mm Rapid Trigger tuned for peak competitive play.',
    defaultName: 'TenZ Pro Profile',
    color: '#38bdf8',
    icon: 'switch:winner',
    imageSrc: '/images/profile-presets/pro-fps.svg',
    actuationMm: 0.2,
    rapidTrigger: true,
    rapidSensitivityMm: 0.15
  },
  {
    id: 'custom',
    title: 'Custom',
    description: 'Start from standard baseline settings (1.6 mm) and customize every key yourself.',
    defaultName: 'New Custom Profile',
    color: '#ffd45c',
    icon: DEFAULT_PROFILE_ICON_ID,
    imageSrc: '/images/profile-presets/custom.svg',
    actuationMm: 1.6,
    rapidTrigger: false,
    rapidSensitivityMm: 0.65
  }
];

export function utf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).length;
}

export function clampUtf8String(value: string, maxBytes = MAX_PROFILE_NAME_BYTES): string {
  const encoder = new TextEncoder();
  if (encoder.encode(value).length <= maxBytes) {
    return value;
  }
  let out = '';
  for (const ch of value) {
    if (encoder.encode(out + ch).length > maxBytes) {
      break;
    }
    out += ch;
  }
  return out;
}

export function displayOnboardProfileName(name: string, slot: ProfileSlot, fallback: string) {
  return !name || name === `Onboard Profile ${slot}` ? fallback : name;
}

export function createDefaultOnboardMetadata(
  slot: ProfileSlot,
  name: string,
  model: HeroDeviceModelId = 'hero68'
): WootProfileMetadata {
  const defaultColors: Record<ProfileSlot, string> = {
    0: '#ffd45c',
    1: '#38bdf8',
    2: '#4ade80',
    3: '#a78bfa'
  };
  const defaultIcons: Record<ProfileSlot, string> = {
    0: DEFAULT_PROFILE_ICON_ID,
    1: 'switch:bonk',
    2: 'switch:cool',
    3: 'switch:winner'
  };
  return {
    uid: `onboard-${slot}`,
    name: name || `Onboard Profile ${slot}`,
    color: defaultColors[slot] ?? '#ffd45c',
    icon: defaultIcons[slot] ?? DEFAULT_PROFILE_ICON_ID,
    tier: 'onboard',
    presetType: slot === 1 ? 'fps' : slot === 2 ? 'typing' : slot === 3 ? 'analog' : 'custom',
    createdFor: model,
    updatedAt: Date.now(),
    executionMode: 'slot-switch',
    mappedOnboardSlot: slot,
    linkedApps: []
  };
}

/** Deterministic dominant accent color derived from app name. */
export function extractDominantColorFromApp(appName: string): string {
  const lower = appName.toLowerCase();
  if (lower.includes('valorant') || lower.includes('apex') || lower.includes('doom')) {
    return '#f87171';
  }
  if (lower.includes('cs2') || lower.includes('counter-strike') || lower.includes('pubg')) {
    return '#ffd45c';
  }
  if (lower.includes('overwatch') || lower.includes('forza') || lower.includes('trackmania')) {
    return '#fb923c';
  }
  if (lower.includes('minecraft') || lower.includes('spotify') || lower.includes('razer')) {
    return '#4ade80';
  }
  if (lower.includes('discord') || lower.includes('code') || lower.includes('steam')) {
    return '#38bdf8';
  }
  if (lower.includes('osu')) {
    return '#f472b6';
  }
  let hash = 0;
  for (let i = 0; i < lower.length; i++) {
    hash = (hash * 31 + lower.charCodeAt(i)) >>> 0;
  }
  return WOOT_PROFILE_COLORS[hash % WOOT_PROFILE_COLORS.length];
}

export interface ExportedWootProfileBundle {
  schema: 'openaula-woot-profile';
  version: 2;
  metadata: WootProfileMetadata;
  draft: ProfileDraft;
}

export function encodeProfileShareCode(record: StoredProfileRecord): string {
  const bundle: ExportedWootProfileBundle = {
    schema: 'openaula-woot-profile',
    version: 2,
    metadata: record.metadata,
    draft: record.draft
  };
  const json = JSON.stringify(bundle);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (const b of bytes) {
    binary += String.fromCharCode(b);
  }
  const base64 =
    typeof btoa === 'function'
      ? btoa(binary)
      : typeof Buffer !== 'undefined'
        ? Buffer.from(json, 'utf8').toString('base64')
        : '';
  return `OA2-${base64}`;
}

export function decodeProfileShareCode(input: string): StoredProfileRecord {
  const trimmed = input.trim();
  let jsonText = trimmed;
  if (trimmed.startsWith('OA2-')) {
    const b64 = trimmed.slice(4).trim();
    if (typeof atob === 'function') {
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) {
        bytes[i] = bin.charCodeAt(i);
      }
      jsonText = new TextDecoder().decode(bytes);
    } else if (typeof Buffer !== 'undefined') {
      jsonText = Buffer.from(b64, 'base64').toString('utf8');
    }
  }
  const parsed = JSON.parse(jsonText) as Record<string, unknown>;
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Invalid profile format');
  }
  if (parsed.schema === 'openaula-woot-profile' && parsed.metadata && parsed.draft) {
    const meta = parsed.metadata as WootProfileMetadata;
    return {
      metadata: {
        ...meta,
        uid: `imported-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name: clampUtf8String(meta.name || 'Imported Profile'),
        color: meta.color || '#ffd45c',
        icon: normalizeProfileIconId(meta.icon),
        createdFor: (meta.createdFor as HeroDeviceModelId) || 'hero68',
        updatedAt: Date.now(),
        executionMode: meta.executionMode === 'ram-stream' ? 'ram-stream' : 'slot-switch',
        linkedApps: Array.isArray(meta.linkedApps) ? meta.linkedApps : []
      },
      draft: parsed.draft as ProfileDraft
    };
  }
  if (parsed.settings && typeof parsed.settings === 'object') {
    return {
      metadata: {
        uid: `imported-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name: clampUtf8String(typeof parsed.name === 'string' ? parsed.name : 'Imported Profile'),
        color: '#ffd45c',
        icon: DEFAULT_PROFILE_ICON_ID,
        createdFor: (parsed.deviceModel as HeroDeviceModelId) || 'hero68',
        updatedAt: Date.now(),
        executionMode: 'slot-switch',
        linkedApps: []
      },
      draft: parsed.settings as ProfileDraft
    };
  }
  throw new Error('Unrecognized profile file or share code');
}
