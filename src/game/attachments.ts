import { WeaponId, WEAPONS } from './types';

export type AttachmentSlot = 'optic' | 'magazine' | 'underbarrel' | 'muzzle';

export type AttachmentId =
  | 'red_dot'
  | 'scope_2x'
  | 'scope_4x'
  | 'ext_mag'
  | 'foregrip'
  | 'suppressor';

export type ScopeOverlayType = 'none' | 'red_dot' | '2x' | '4x' | 'sniper';

export interface AttachmentSpec {
  id: AttachmentId;
  name: string;
  shortLabel: string;
  slot: AttachmentSlot;
  description: string;
  statSummary: string;
  fovOverride?: number;
  dmrFovOverride?: number;
  adsSpeedMult?: number;
  spreadAdsMult?: number;
  spreadBaseMult?: number;
  magCapacityMult?: number;
  recoilMult?: number;
  soundRadiusMult?: number;
  muzzleFlashMult?: number;
  audioGainMult?: number;
  suppressed?: boolean;
  scopeType?: ScopeOverlayType;
}

export const ATTACHMENTS: Record<AttachmentId, AttachmentSpec> = {
  red_dot: {
    id: 'red_dot',
    name: 'Red Dot Sight',
    shortLabel: 'RDS',
    slot: 'optic',
    description: 'Reflex holographic optic for fast close-to-medium target acquisition.',
    statSummary: 'Crisp Sight · +ADS Precision',
    fovOverride: 44,
    adsSpeedMult: 1.06,
    spreadAdsMult: 0.78,
    scopeType: 'red_dot',
  },
  scope_2x: {
    id: 'scope_2x',
    name: '2x Tactical Scope',
    shortLabel: '2x',
    slot: 'optic',
    description: 'Mid-range magnified prism optic with clean rangefinder reticles.',
    statSummary: '2x Zoom · Higher Precision',
    fovOverride: 30,
    adsSpeedMult: 0.92,
    spreadAdsMult: 0.62,
    scopeType: '2x',
  },
  scope_4x: {
    id: 'scope_4x',
    name: '4x Precision Scope',
    shortLabel: '4x',
    slot: 'optic',
    description: 'Long-range magnified optic for precision engagements.',
    statSummary: '4x Zoom · High Precision · Slower ADS',
    fovOverride: 20,
    dmrFovOverride: 15,
    adsSpeedMult: 0.76,
    spreadAdsMult: 0.45,
    scopeType: '4x',
  },
  ext_mag: {
    id: 'ext_mag',
    name: 'Extended Magazine',
    shortLabel: 'EXT MAG',
    slot: 'magazine',
    description: 'Expanded magazine housing holding +40% ammunition capacity.',
    statSummary: '+40% Mag Capacity',
    magCapacityMult: 1.4,
  },
  foregrip: {
    id: 'foregrip',
    name: 'Vertical Foregrip',
    shortLabel: 'GRIP',
    slot: 'underbarrel',
    description: 'Stabilizes muzzle climb and tightens sustained fire control.',
    statSummary: '-26% Recoil · -10% Hip Spread',
    recoilMult: 0.74,
    spreadBaseMult: 0.9,
  },
  suppressor: {
    id: 'suppressor',
    name: 'Tactical Suppressor',
    shortLabel: 'SUPP',
    slot: 'muzzle',
    description: 'Muffles firing report and suppresses muzzle flash signature.',
    statSummary: '-62% Sound · Reduced Flash',
    soundRadiusMult: 0.38,
    muzzleFlashMult: 0.32,
    audioGainMult: 0.52,
    suppressed: true,
  },
};

export const ALL_ATTACHMENT_IDS: AttachmentId[] = [
  'red_dot',
  'scope_2x',
  'scope_4x',
  'ext_mag',
  'foregrip',
  'suppressor',
];

export const WEAPON_COMPATIBLE_ATTACHMENTS: Record<WeaponId, AttachmentId[]> = {
  pistol: ['red_dot', 'ext_mag', 'suppressor'],
  smg: ['red_dot', 'ext_mag', 'foregrip', 'suppressor'],
  carbine: ['red_dot', 'scope_2x', 'scope_4x', 'ext_mag', 'foregrip', 'suppressor'],
  shotgun: ['ext_mag', 'foregrip'],
  dmr: ['scope_4x'],
};

export function isAttachmentCompatible(weaponId: WeaponId, attachmentId: AttachmentId): boolean {
  return WEAPON_COMPATIBLE_ATTACHMENTS[weaponId].includes(attachmentId);
}

export function getCompatibleAttachments(weaponId: WeaponId): AttachmentSpec[] {
  return WEAPON_COMPATIBLE_ATTACHMENTS[weaponId].map((id) => ATTACHMENTS[id]);
}

export function getEquippedOpticType(
  weaponId: WeaponId,
  equipped: readonly AttachmentId[]
): ScopeOverlayType {
  for (const id of equipped) {
    const spec = ATTACHMENTS[id];
    if (spec?.slot === 'optic' && spec.scopeType) {
      return spec.scopeType;
    }
  }
  return weaponId === 'dmr' ? 'sniper' : 'none';
}

export interface EffectiveWeaponStats {
  weaponId: WeaponId;
  magSize: number;
  adsFov: number;
  adsSpeedMult: number;
  spreadBase: number;
  spreadAds: number;
  recoilKick: number;
  recoilYawKick: number;
  soundRadius: number;
  muzzleScale: number;
  suppressed: boolean;
  audioGainMult: number;
  scopeType: ScopeOverlayType;
}

export function computeEffectiveWeaponStats(
  weaponId: WeaponId,
  equipped: readonly AttachmentId[] = []
): EffectiveWeaponStats {
  const base = WEAPONS[weaponId];
  let magSize = base.magSize;
  let adsFov = base.adsFov;
  let adsSpeedMult = 1.0;
  let spreadBase = base.spreadBase;
  let spreadAds = base.spreadAds;
  let recoilKick = base.recoilKick;
  let recoilYawKick = base.recoilYawKick;
  let soundRadius = base.soundRadius;
  let muzzleScale = base.muzzleScale;
  let suppressed = base.suppressed;
  let audioGainMult = 1.0;
  let scopeType: ScopeOverlayType = weaponId === 'dmr' ? 'sniper' : 'none';

  for (const attId of equipped) {
    if (!isAttachmentCompatible(weaponId, attId)) continue;
    const att = ATTACHMENTS[attId];
    if (!att) continue;

    if (att.fovOverride !== undefined) {
      const target =
        weaponId === 'dmr' && att.dmrFovOverride !== undefined
          ? att.dmrFovOverride
          : att.fovOverride;
      adsFov = Math.min(adsFov, target);
    }
    if (att.adsSpeedMult !== undefined) {
      adsSpeedMult *= att.adsSpeedMult;
    }
    if (att.spreadAdsMult !== undefined) {
      spreadAds *= att.spreadAdsMult;
    }
    if (att.spreadBaseMult !== undefined) {
      spreadBase *= att.spreadBaseMult;
    }
    if (att.magCapacityMult !== undefined) {
      magSize = Math.max(base.magSize + 1, Math.round(base.magSize * att.magCapacityMult));
    }
    if (att.recoilMult !== undefined) {
      recoilKick *= att.recoilMult;
      recoilYawKick *= att.recoilMult;
    }
    if (att.soundRadiusMult !== undefined) {
      soundRadius *= att.soundRadiusMult;
    }
    if (att.muzzleFlashMult !== undefined) {
      muzzleScale *= att.muzzleFlashMult;
    }
    if (att.audioGainMult !== undefined) {
      audioGainMult *= att.audioGainMult;
    }
    if (att.suppressed) {
      suppressed = true;
    }
    if (att.scopeType) {
      scopeType = att.scopeType;
    }
  }

  return {
    weaponId,
    magSize,
    adsFov,
    adsSpeedMult,
    spreadBase,
    spreadAds,
    recoilKick,
    recoilYawKick,
    soundRadius,
    muzzleScale,
    suppressed,
    audioGainMult,
    scopeType,
  };
}
