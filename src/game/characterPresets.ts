export type HairstyleId =
  | 'helmet_nvg'
  | 'short_fade'
  | 'undercut'
  | 'mohawk'
  | 'tactical_cap'
  | 'ponytail';

export type ClothingStyleId =
  | 'ranger_olive'
  | 'desert_tan'
  | 'night_ops'
  | 'alpine_slate'
  | 'crimson_spec';

export type SkinToneId = 'fair' | 'tan' | 'bronze' | 'deep';

export interface PlayerAppearance {
  presetId: string;
  displayName: string;
  hairstyle: HairstyleId;
  clothing: ClothingStyleId;
  skinTone: SkinToneId;
  hairColor: string;
}

export interface CharacterPreset {
  id: string;
  label: string;
  roleTitle: string;
  hairstyle: HairstyleId;
  clothing: ClothingStyleId;
  skinTone: SkinToneId;
  hairColor: string;
  defaultWeapon: 'carbine' | 'smg' | 'shotgun' | 'dmr' | 'pistol';
}

export const HAIRSTYLE_OPTIONS: { id: HairstyleId; label: string }[] = [
  { id: 'helmet_nvg', label: 'FAST Helmet + NVG' },
  { id: 'short_fade', label: 'Tactical Fade' },
  { id: 'undercut', label: 'Operator Undercut' },
  { id: 'mohawk', label: 'Strike Mohawk' },
  { id: 'tactical_cap', label: 'Recon Cap + Headset' },
  { id: 'ponytail', label: 'Combat Bun / Tail' },
];

export const CLOTHING_OPTIONS: {
  id: ClothingStyleId;
  label: string;
  swatch: string;
  shirtHex: number;
  pantsHex: number;
  vestHex: number;
  gearHex: number;
  helmetHex: number;
}[] = [
  {
    id: 'ranger_olive',
    label: 'Ranger Olive',
    swatch: '#4b513e',
    shirtHex: 0x4b513e,
    pantsHex: 0x454c39,
    vestHex: 0x625a47,
    gearHex: 0x454135,
    helmetHex: 0x565140,
  },
  {
    id: 'desert_tan',
    label: 'Arid Coyote',
    swatch: '#8b775a',
    shirtHex: 0x7d6c53,
    pantsHex: 0x6f5e46,
    vestHex: 0x9b8667,
    gearHex: 0x544838,
    helmetHex: 0x877457,
  },
  {
    id: 'night_ops',
    label: 'Midnight Spec-Ops',
    swatch: '#272c33',
    shirtHex: 0x22262c,
    pantsHex: 0x1d2126,
    vestHex: 0x333a44,
    gearHex: 0x181b1f,
    helmetHex: 0x262b32,
  },
  {
    id: 'alpine_slate',
    label: 'Alpine Slate',
    swatch: '#5d6b75',
    shirtHex: 0x526069,
    pantsHex: 0x455159,
    vestHex: 0x303940,
    gearHex: 0x242a30,
    helmetHex: 0x606e78,
  },
  {
    id: 'crimson_spec',
    label: 'Vanguard Maroon',
    swatch: '#6b3234',
    shirtHex: 0x5c2d2f,
    pantsHex: 0x2b2d30,
    vestHex: 0x25282c,
    gearHex: 0x1c1e21,
    helmetHex: 0x3d2426,
  },
];

export const SKIN_TONE_HEX: Record<SkinToneId, number> = {
  fair: 0xd9ae91,
  tan: 0xc99672,
  bronze: 0x9c6b4b,
  deep: 0x68432d,
};

export const CHARACTER_PRESETS: CharacterPreset[] = [
  {
    id: 'nomad',
    label: 'VANGUARD-1',
    roleTitle: 'Assault Lead',
    hairstyle: 'helmet_nvg',
    clothing: 'ranger_olive',
    skinTone: 'fair',
    hairColor: '#231d19',
    defaultWeapon: 'carbine',
  },
  {
    id: 'specter',
    label: 'SPECTER',
    roleTitle: 'Recon Marksman',
    hairstyle: 'undercut',
    clothing: 'night_ops',
    skinTone: 'tan',
    hairColor: '#1b1817',
    defaultWeapon: 'dmr',
  },
  {
    id: 'falcon',
    label: 'FALCON',
    roleTitle: 'Point Breacher',
    hairstyle: 'tactical_cap',
    clothing: 'desert_tan',
    skinTone: 'bronze',
    hairColor: '#2b2019',
    defaultWeapon: 'shotgun',
  },
  {
    id: 'kestrel',
    label: 'KESTREL',
    roleTitle: 'Tactical Specialist',
    hairstyle: 'ponytail',
    clothing: 'alpine_slate',
    skinTone: 'fair',
    hairColor: '#4c2c1a',
    defaultWeapon: 'smg',
  },
  {
    id: 'blitz',
    label: 'BLITZ',
    roleTitle: 'Shock Flanker',
    hairstyle: 'mohawk',
    clothing: 'crimson_spec',
    skinTone: 'deep',
    hairColor: '#181615',
    defaultWeapon: 'smg',
  },
  {
    id: 'ghost',
    label: 'WARDEN',
    roleTitle: 'Heavy Support',
    hairstyle: 'short_fade',
    clothing: 'ranger_olive',
    skinTone: 'tan',
    hairColor: '#3a322c',
    defaultWeapon: 'carbine',
  },
];

export function createDefaultAppearance(seedIdx = 0): PlayerAppearance {
  const preset = CHARACTER_PRESETS[seedIdx % CHARACTER_PRESETS.length];
  return {
    presetId: preset.id,
    displayName: `OPERATOR ${seedIdx + 1}`,
    hairstyle: preset.hairstyle,
    clothing: preset.clothing,
    skinTone: preset.skinTone,
    hairColor: preset.hairColor,
  };
}

export function sanitizeDisplayName(raw: string, fallback = 'OPERATOR'): string {
  const cleaned = raw.replace(/[^\w\s-]/g, '').trim().slice(0, 14);
  return cleaned.length > 0 ? cleaned.toUpperCase() : fallback;
}
