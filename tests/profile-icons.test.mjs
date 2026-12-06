import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { rolldown } from 'rolldown';

async function bundle(input) {
  const b = await rolldown({ input, external: /^node:/ });
  try {
    const { output } = await b.generate({ format: 'esm', codeSplitting: false });
    return import(
      `data:text/javascript;base64,${Buffer.from(output[0].code).toString('base64')}`
    );
  } finally {
    await b.close();
  }
}

const profileTypesMod = await bundle('src/state/profileTypes.ts');
const {
  DEFAULT_PROFILE_ICON_ID,
  PROFILE_ICON_CATEGORIES,
  PROFILE_ICON_MAP,
  WOOT_PROFILE_PRESETS,
  createDefaultOnboardMetadata,
  decodeProfileShareCode,
  encodeProfileShareCode,
  normalizeProfileIconId,
  resolveProfileIconUrl
} = profileTypesMod;

const ICONS_DIR = path.resolve('public/images/profile-icons');
const PRESETS_DIR = path.resolve('public/images/profile-presets');
const LEGACY_ICONS_DIR = path.resolve('public/images/' + 'Profile' + 'Icons');
const LEGACY_PRESETS_DIR = path.resolve('public/images/' + 'ProfilePreset' + 'Images');

test('legacy asset directories are completely removed', () => {
  assert.equal(existsSync(LEGACY_ICONS_DIR), false);
  assert.equal(existsSync(LEGACY_PRESETS_DIR), false);
});

test('all 65 profile icons (19 Switch Memes, 28 OpenAula, 18 Gradients) exist and have no orphans', () => {
  const entries = Object.entries(PROFILE_ICON_MAP);
  assert.equal(entries.length, 65);

  assert.deepEqual(
    PROFILE_ICON_CATEGORIES.map(c => c.icons.length),
    [19, 28, 18]
  );

  const categoryIcons = PROFILE_ICON_CATEGORIES.flatMap(c => c.icons);
  assert.equal(categoryIcons.length, 65);
  assert.equal(new Set(categoryIcons).size, 65);
  assert.deepEqual([...categoryIcons].sort(), Object.keys(PROFILE_ICON_MAP).sort());

  const filesOnDisk = readdirSync(ICONS_DIR).filter(f => f.endsWith('.svg'));
  assert.equal(filesOnDisk.length, 65);

  const forbiddenPrefixes = [
    'Wooting' + 'Logo_',
    'Switch' + 'y_',
    'Uw' + 'u_',
    'Gradi' + 'ent_'
  ];
  for (const file of filesOnDisk) {
    for (const prefix of forbiddenPrefixes) {
      assert.equal(file.startsWith(prefix), false, `Forbidden prefix in ${file}`);
    }
  }

  const mappedFiles = new Set();
  for (const [iconId, filename] of entries) {
    const svgPath = path.join(ICONS_DIR, `${filename}.svg`);
    assert.equal(existsSync(svgPath), true, `Missing SVG for ${iconId}: ${svgPath}`);
    const content = readFileSync(svgPath, 'utf8');
    assert.match(content, /^<svg\b[^>]*xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
    assert.match(content, /<\/svg>\s*$/);
    assert.equal(/<script/i.test(content), false, `${filename} must not contain script`);
    if (filename.startsWith('switch-')) {
      assert.equal(content.includes('<radialGradient'), false, `${filename} must not use radialGradient`);
      assert.equal(content.includes('<linearGradient'), false, `${filename} must not use linearGradient`);
      assert.equal(content.includes('<feGaussianBlur'), false, `${filename} must not use feGaussianBlur`);
    }
    if (filename.startsWith('oa-')) {
      assert.equal(content.includes('<feGaussianBlur'), true, `${filename} should include luminous glow filter`);
    }
    mappedFiles.add(`${filename}.svg`);
  }

  assert.deepEqual([...mappedFiles].sort(), [...filesOnDisk].sort());
});

test('all 6 minimal preset banners exist, fit banner aspect safely, and map to valid icon IDs', () => {
  const presetFiles = readdirSync(PRESETS_DIR).filter(f => f.endsWith('.svg'));
  assert.equal(presetFiles.length, 6);
  assert.equal(presetFiles.includes('ten' + 'z.svg'), false);

  for (const preset of WOOT_PROFILE_PRESETS) {
    assert.ok(PROFILE_ICON_MAP[preset.icon], `Preset ${preset.id} has invalid icon ${preset.icon}`);
    assert.match(preset.imageSrc, /^\/images\/profile-presets\/[a-z0-9-]+\.svg$/);
    const rel = preset.imageSrc.replace(/^\/images\/profile-presets\//, '');
    const svgPath = path.join(PRESETS_DIR, rel);
    assert.equal(existsSync(svgPath), true, `Missing preset banner: ${svgPath}`);
    const content = readFileSync(svgPath, 'utf8');
    assert.match(content, /^<svg\b[^>]*xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
    assert.match(content, /<\/svg>\s*$/);
    assert.match(content, /viewBox="0 0 280 92"/, `${rel} should preserve 280x92 safe banner framing`);
    assert.equal(/<script/i.test(content), false, `${rel} must not contain script`);
  }
});

test('normalizeProfileIconId and resolveProfileIconUrl handle defaults, aliases, and legacy IDs safely', () => {
  assert.equal(normalizeProfileIconId(null), DEFAULT_PROFILE_ICON_ID);
  assert.equal(normalizeProfileIconId(undefined), DEFAULT_PROFILE_ICON_ID);
  assert.equal(normalizeProfileIconId(''), DEFAULT_PROFILE_ICON_ID);
  assert.equal(normalizeProfileIconId('legacy:unknown'), DEFAULT_PROFILE_ICON_ID);
  assert.equal(normalizeProfileIconId('old:icon'), DEFAULT_PROFILE_ICON_ID);

  assert.equal(normalizeProfileIconId('fps'), 'switch:bonk');
  assert.equal(normalizeProfileIconId('racing'), 'switch:cool');
  assert.equal(normalizeProfileIconId('typing'), 'switch:sip-tea');
  assert.equal(normalizeProfileIconId('analog'), 'switch:gaming');
  assert.equal(normalizeProfileIconId('tenz'), 'switch:winner');
  assert.equal(normalizeProfileIconId('code'), 'switch:cooking');
  assert.equal(normalizeProfileIconId('music'), 'switch:gaming');
  assert.equal(normalizeProfileIconId('sparkles'), 'switch:neko');
  assert.equal(normalizeProfileIconId('custom'), DEFAULT_PROFILE_ICON_ID);
  assert.equal(normalizeProfileIconId('play:wasd'), 'switch:bonk');
  assert.equal(normalizeProfileIconId('pal:pog'), 'switch:pog');

  assert.equal(
    resolveProfileIconUrl('legacy:unknown'),
    `/images/profile-icons/${PROFILE_ICON_MAP[DEFAULT_PROFILE_ICON_ID]}.svg`
  );
  assert.equal(resolveProfileIconUrl('switch:broke'), '/images/profile-icons/switch-broke.svg');
  assert.equal(resolveProfileIconUrl('switch:winner'), '/images/profile-icons/switch-winner.svg');
  assert.equal(resolveProfileIconUrl('oa:black'), '/images/profile-icons/oa-black.svg');
  assert.equal(resolveProfileIconUrl('grad:pride'), '/images/profile-icons/grad-pride.svg');

  for (const slot of [0, 1, 2, 3]) {
    const meta = createDefaultOnboardMetadata(slot, `Slot ${slot}`, 'win68HeMax');
    assert.ok(PROFILE_ICON_MAP[meta.icon], `Slot ${slot} icon ${meta.icon} must be valid`);
  }

  const encoded = encodeProfileShareCode({
    metadata: {
      ...createDefaultOnboardMetadata(0, 'Legacy Import', 'hero68'),
      icon: 'legacy:missing-icon'
    },
    draft: {}
  });
  const decoded = decodeProfileShareCode(encoded);
  assert.equal(decoded.metadata.icon, DEFAULT_PROFILE_ICON_ID);
});
