import type { AttachmentId } from './attachments';
import type { EnemyArchetype, GrenadeType, WeaponId } from './types';

export type LootCategory = 'weapons' | 'ammo' | 'equipment' | 'special' | 'health_room';

export type PickupKind =
  | 'weapon'
  | 'ammo'
  | 'armor'
  | 'health_plus'
  | 'medkit'
  | 'grenade'
  | 'special';

export type SpecialItemId = 'thermal_cell' | 'attachment_kit';

export interface PickupDropSpec {
  id: string;
  kind: PickupKind;
  category: LootCategory;
  weaponId?: WeaponId;
  grenadeType?: GrenadeType;
  specialId?: SpecialItemId;
  attachmentId?: AttachmentId;
  attachments?: AttachmentId[];
  x: number;
  y: number;
  z: number;
  amount: number;
  isStaticWorldSpawn?: boolean;
}

export interface EnemyArchetypeLootRule {
  weaponPool: WeaponId[];
  guaranteedWeapon?: boolean;
  ammoScale: number;
  armorChanceMod: number; // e.g. 1 = never, 2 = 1/2, 4 = 1/4
  armorAmount: number;
  grenadeChanceMod: number;
  specialChanceMod: number;
  grenadePool: GrenadeType[];
  specialPool: SpecialItemId[];
}

export interface MapLootConfig {
  mapId: number;
  mapLabel: string;
  allowEnemyHealthDrops: false; // Health belongs strictly in the dedicated Health Room
  worldSpawns: PickupDropSpec[];
  enemyArchetypeTables: Record<EnemyArchetype, EnemyArchetypeLootRule>;
}

const ATTACHMENT_DROP_POOL: AttachmentId[] = [
  'red_dot',
  'scope_2x',
  'ext_mag',
  'foregrip',
  'suppressor',
  'scope_4x',
];

const WEAPON_BASE_MAG: Record<WeaponId, number> = {
  pistol: 15,
  smg: 32,
  carbine: 30,
  shotgun: 8,
  dmr: 10,
};

/**
 * Expandable Map 1 Loot Configuration.
 * Rules:
 * - Zero randomly scattered world loot across buildings/streets.
 * - Strictly ONE dedicated PLUS (+) Health Room pickup inside Medical Aid Station (+).
 * - Sniper Rifles placed only on designated tall Overwatch / NW Radar tower sniper positions (+ sniper enemy drops).
 * - Enemy eliminations are the primary source of weapons, ammo, equipment, and special items.
 */
export const MAP1_LOOT_CONFIG: MapLootConfig = {
  mapId: 1,
  mapLabel: 'Iron Ridge Compound',
  allowEnemyHealthDrops: false,
  worldSpawns: [
    {
      id: 'mk_aid_station_plus',
      kind: 'health_plus',
      category: 'health_room',
      x: 26.5,
      y: 0.24,
      z: 22.0,
      amount: 60,
      isStaticWorldSpawn: true,
    },
    {
      id: 'wp_tower_sniper',
      kind: 'weapon',
      category: 'weapons',
      weaponId: 'dmr',
      attachments: ['scope_4x'],
      x: -29.0,
      y: 11.1,
      z: 29.0,
      amount: 1,
      isStaticWorldSpawn: true,
    },
    {
      id: 'wp_tower_nw_sniper',
      kind: 'weapon',
      category: 'weapons',
      weaponId: 'dmr',
      attachments: ['scope_4x'],
      x: -58.0,
      y: 10.5,
      z: -77.0,
      amount: 1,
      isStaticWorldSpawn: true,
    },
  ],
  enemyArchetypeTables: {
    rusher: {
      weaponPool: ['smg', 'smg', 'pistol'],
      guaranteedWeapon: true,
      ammoScale: 2,
      armorChanceMod: 0,
      armorAmount: 0,
      grenadeChanceMod: 3,
      specialChanceMod: 6,
      grenadePool: ['flash', 'frag', 'smoke'],
      specialPool: ['thermal_cell', 'attachment_kit'],
    },
    soldier: {
      weaponPool: ['carbine', 'carbine', 'smg'],
      guaranteedWeapon: true,
      ammoScale: 2,
      armorChanceMod: 4,
      armorAmount: 30,
      grenadeChanceMod: 3,
      specialChanceMod: 5,
      grenadePool: ['frag', 'smoke', 'flash'],
      specialPool: ['attachment_kit', 'thermal_cell'],
    },
    heavy: {
      weaponPool: ['shotgun', 'carbine'],
      guaranteedWeapon: true,
      ammoScale: 2,
      armorChanceMod: 1, // Heavy troopers reliably drop ceramic armor plates
      armorAmount: 45,
      grenadeChanceMod: 2,
      specialChanceMod: 4,
      grenadePool: ['frag', 'smoke'],
      specialPool: ['attachment_kit'],
    },
    scout: {
      weaponPool: ['carbine', 'smg'],
      guaranteedWeapon: true,
      ammoScale: 2,
      armorChanceMod: 5,
      armorAmount: 25,
      grenadeChanceMod: 3,
      specialChanceMod: 2, // Scouts carry optics / thermal cells more frequently
      grenadePool: ['smoke', 'flash'],
      specialPool: ['thermal_cell', 'attachment_kit'],
    },
    sniper: {
      weaponPool: ['dmr'], // Snipers always drop the SR-76 sniper rifle
      guaranteedWeapon: true,
      ammoScale: 2,
      armorChanceMod: 0,
      armorAmount: 0,
      grenadeChanceMod: 0,
      specialChanceMod: 2,
      grenadePool: ['smoke'],
      specialPool: ['attachment_kit', 'thermal_cell'],
    },
  },
};

export function getLootConfigForMap(mapId = 1): MapLootConfig {
  switch (mapId) {
    case 1:
    default:
      return MAP1_LOOT_CONFIG;
  }
}

export function hashLootSeed(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.max(1, h >>> 0);
}

/**
 * Generates configurable enemy elimination loot drops cleanly (weapons, ammo,
 * equipment, special items). Never generates health/medkit pickups.
 */
export function computeEnemyDeathLootSpecs(
  unitId: string,
  archetype: EnemyArchetype,
  enemyWeaponId: WeaponId,
  x: number,
  y: number,
  z: number,
  killSeq: number,
  mapId = 1
): PickupDropSpec[] {
  const config = getLootConfigForMap(mapId);
  const rule = config.enemyArchetypeTables[archetype] ?? config.enemyArchetypeTables.soldier;
  const seed = Math.max(1, Math.abs(Math.floor(killSeq)));
  const specs: PickupDropSpec[] = [];

  const pool = rule.weaponPool;
  const dropWeaponId: WeaponId =
    archetype === 'sniper'
      ? 'dmr'
      : pool.length > 0
        ? pool[seed % pool.length]
        : enemyWeaponId;

  const weaponAttachments: AttachmentId[] =
    dropWeaponId === 'dmr'
      ? ['scope_4x']
      : archetype === 'scout' && seed % 2 === 0
        ? ['suppressor']
        : [];

  // 1. Weapons Category
  specs.push({
    id: `loot_wp_${seed}_${unitId}`,
    kind: 'weapon',
    category: 'weapons',
    weaponId: dropWeaponId,
    attachments: weaponAttachments,
    x: Number((x - 0.38).toFixed(2)),
    y: Number(y.toFixed(2)),
    z: Number((z + 0.22).toFixed(2)),
    amount: 1,
  });

  // 2. Ammo Category
  const ammoWeaponId: WeaponId =
    dropWeaponId === 'dmr' || dropWeaponId === 'carbine' || seed % 2 === 1
      ? dropWeaponId
      : 'carbine';
  const ammoAmount = Math.max(12, WEAPON_BASE_MAG[ammoWeaponId] * rule.ammoScale);
  specs.push({
    id: `loot_am_${seed}_${unitId}`,
    kind: 'ammo',
    category: 'ammo',
    weaponId: ammoWeaponId,
    x: Number((x + 0.44).toFixed(2)),
    y: Number(y.toFixed(2)),
    z: Number((z - 0.22).toFixed(2)),
    amount: ammoAmount,
  });

  // 3. Equipment (Armor / Grenade) OR 4. Special Items (Thermal Cell / Attachment Kit)
  if (rule.armorChanceMod > 0 && seed % rule.armorChanceMod === 0) {
    specs.push({
      id: `loot_ar_${seed}_${unitId}`,
      kind: 'armor',
      category: 'equipment',
      x: Number((x + 0.06).toFixed(2)),
      y: Number(y.toFixed(2)),
      z: Number((z + 0.54).toFixed(2)),
      amount: rule.armorAmount,
    });
  } else if (rule.specialChanceMod > 0 && seed % rule.specialChanceMod === 1) {
    const specialId = rule.specialPool[seed % rule.specialPool.length] ?? 'thermal_cell';
    const attachmentId =
      specialId === 'attachment_kit'
        ? ATTACHMENT_DROP_POOL[seed % ATTACHMENT_DROP_POOL.length]
        : undefined;
    specs.push({
      id: `loot_sp_${seed}_${unitId}`,
      kind: 'special',
      category: 'special',
      specialId,
      attachmentId,
      x: Number((x + 0.06).toFixed(2)),
      y: Number(y.toFixed(2)),
      z: Number((z + 0.54).toFixed(2)),
      amount: specialId === 'thermal_cell' ? 45 : 1,
    });
  } else if (rule.grenadeChanceMod > 0 && seed % rule.grenadeChanceMod === 0) {
    const gType = rule.grenadePool[seed % rule.grenadePool.length] ?? 'frag';
    specs.push({
      id: `loot_gr_${seed}_${unitId}`,
      kind: 'grenade',
      category: 'equipment',
      grenadeType: gType,
      x: Number((x + 0.06).toFixed(2)),
      y: Number(y.toFixed(2)),
      z: Number((z + 0.54).toFixed(2)),
      amount: 1,
    });
  }

  return specs;
}
