import type { AttachmentId } from './attachments';
import {
  CLOTHING_OPTIONS,
  HAIRSTYLE_OPTIONS,
  PlayerAppearance,
  SkinToneId,
  createDefaultAppearance,
  sanitizeDisplayName,
} from './characterPresets';
import type { MatchResultSummary } from './multiplayerTypes';
import {
  DEFAULT_GAME_SETTINGS,
  GameSettings,
  LEGACY_SETTINGS_STORAGE_KEY,
  cloneGameSettings,
  resetAllHudControls,
  sanitizeGameSettings,
} from './settings';
import type { GrenadeType, WeaponId } from './types';

export const SAVE_VERSION = 1;
export const SAVE_STORAGE_KEY = 'iron_ridge_save_v1';
const LEGACY_APPEARANCE_KEY = 'iron_ridge_appearance_v1';

const VALID_WEAPONS: WeaponId[] = ['pistol', 'smg', 'carbine', 'shotgun', 'dmr'];
const VALID_ATTACHMENTS: AttachmentId[] = [
  'red_dot',
  'scope_2x',
  'scope_4x',
  'ext_mag',
  'foregrip',
  'suppressor',
];
const VALID_GRENADES: GrenadeType[] = ['frag', 'smoke', 'flash'];
const VALID_SKIN_TONES: SkinToneId[] = ['fair', 'tan', 'bronze', 'deep'];

export interface PlayerStats {
  totalMatches: number;
  wins: number;
  losses: number;
  totalKills: number;
  totalDeaths: number;
  totalAssists: number;
  totalStealthKills: number;
  totalDamage: number;
  bestScore: number;
  totalRewards: number;
  favoriteWeapon: WeaponId;
  weaponKills: Record<WeaponId, number>;
  completedMissions: number[];
  unlockedContent: string[];
  xp: number;
  level: number;
  rank: string;
  achievements: string[];
}

export interface PersistentSaveData {
  saveVersion: number;
  updatedAt: number;
  playerId: string;
  playerName: string;
  selectedCharacter: PlayerAppearance;
  unlockedWeapons: WeaponId[];
  weaponAttachments: Record<WeaponId, AttachmentId[]>;
  inventoryData: {
    defaultLoadout: (WeaponId | null)[];
    lastActiveWeapon: WeaponId;
    preferredGrenade: GrenadeType;
  };
  stats: PlayerStats;
  settings: GameSettings;
}

function generateLocalPlayerId(): string {
  const rand = Math.random().toString(36).slice(2, 8).toUpperCase();
  const timePart = Date.now().toString(36).slice(-4).toUpperCase();
  return `OP-${timePart}-${rand}`;
}

export function computeRankFromXp(xp: number): { level: number; rank: string } {
  const level = Math.max(1, Math.floor(xp / 600) + 1);
  if (level >= 25) return { level, rank: 'SHADOW COMMANDER' };
  if (level >= 16) return { level, rank: 'GHOST CAPTAIN' };
  if (level >= 10) return { level, rank: 'SPEC-OPS LIEUTENANT' };
  if (level >= 5) return { level, rank: 'RECON SERGEANT' };
  if (level >= 2) return { level, rank: 'FIELD CORPORAL' };
  return { level, rank: 'TACTICAL PRIVATE' };
}

export function createDefaultSaveData(): PersistentSaveData {
  const defaultAppearance = createDefaultAppearance(0);
  const defaultSettings = cloneGameSettings(DEFAULT_GAME_SETTINGS);
  return {
    saveVersion: SAVE_VERSION,
    updatedAt: Date.now(),
    playerId: generateLocalPlayerId(),
    playerName: defaultAppearance.displayName,
    selectedCharacter: { ...defaultAppearance },
    unlockedWeapons: ['carbine', 'pistol'],
    weaponAttachments: {
      pistol: [],
      smg: [],
      carbine: ['suppressor'],
      shotgun: [],
      dmr: ['scope_4x'],
    },
    inventoryData: {
      defaultLoadout: ['carbine', 'pistol', null],
      lastActiveWeapon: 'carbine',
      preferredGrenade: 'frag',
    },
    stats: {
      totalMatches: 0,
      wins: 0,
      losses: 0,
      totalKills: 0,
      totalDeaths: 0,
      totalAssists: 0,
      totalStealthKills: 0,
      totalDamage: 0,
      bestScore: 0,
      totalRewards: 0,
      favoriteWeapon: 'carbine',
      weaponKills: {
        pistol: 0,
        smg: 0,
        carbine: 0,
        shotgun: 0,
        dmr: 0,
      },
      completedMissions: [],
      unlockedContent: ['mission_1', 'carbine_suppressor', 'pistol_suppressor'],
      xp: 0,
      level: 1,
      rank: 'TACTICAL PRIVATE',
      achievements: [],
    },
    settings: defaultSettings,
  };
}

function sanitizeAppearance(raw: unknown, fallbackName?: string): PlayerAppearance {
  const def = createDefaultAppearance(0);
  if (!raw || typeof raw !== 'object') {
    return {
      ...def,
      displayName: sanitizeDisplayName(fallbackName || def.displayName, def.displayName),
    };
  }
  const obj = raw as Partial<PlayerAppearance>;
  const hairstyle = HAIRSTYLE_OPTIONS.some((h) => h.id === obj.hairstyle)
    ? (obj.hairstyle as PlayerAppearance['hairstyle'])
    : def.hairstyle;
  const clothing = CLOTHING_OPTIONS.some((c) => c.id === obj.clothing)
    ? (obj.clothing as PlayerAppearance['clothing'])
    : def.clothing;
  const skinTone = VALID_SKIN_TONES.includes(obj.skinTone as SkinToneId)
    ? (obj.skinTone as SkinToneId)
    : def.skinTone;
  const hairColor =
    typeof obj.hairColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(obj.hairColor)
      ? obj.hairColor
      : def.hairColor;
  const displayName = sanitizeDisplayName(
    typeof obj.displayName === 'string' ? obj.displayName : fallbackName || def.displayName,
    def.displayName
  );
  return {
    presetId: typeof obj.presetId === 'string' && obj.presetId.length > 0 ? obj.presetId : def.presetId,
    displayName,
    hairstyle,
    clothing,
    skinTone,
    hairColor,
  };
}

function clampInt(val: unknown, min = 0): number {
  const n = typeof val === 'number' && Number.isFinite(val) ? Math.floor(val) : min;
  return Math.max(min, n);
}

function sanitizeWeaponList(raw: unknown, fallback: WeaponId[]): WeaponId[] {
  if (!Array.isArray(raw)) return [...fallback];
  const filtered = Array.from(
    new Set(raw.filter((w): w is WeaponId => typeof w === 'string' && VALID_WEAPONS.includes(w as WeaponId)))
  );
  // Guarantee baseline silenced weapons remain available
  for (const req of ['carbine', 'pistol'] as WeaponId[]) {
    if (!filtered.includes(req)) filtered.push(req);
  }
  return filtered;
}

export function sanitizeSaveData(raw: unknown): PersistentSaveData {
  const defaults = createDefaultSaveData();
  if (!raw || typeof raw !== 'object') return defaults;
  const obj = raw as Partial<PersistentSaveData>;

  const merged = createDefaultSaveData();
  merged.saveVersion = SAVE_VERSION;
  merged.updatedAt = typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt) ? obj.updatedAt : Date.now();
  merged.playerId =
    typeof obj.playerId === 'string' && obj.playerId.trim().length >= 4
      ? obj.playerId.trim().slice(0, 28)
      : defaults.playerId;

  const selectedCharacter = sanitizeAppearance(
    obj.selectedCharacter,
    typeof obj.playerName === 'string' ? obj.playerName : undefined
  );
  merged.selectedCharacter = selectedCharacter;
  merged.playerName = selectedCharacter.displayName;

  merged.settings = sanitizeGameSettings(obj.settings);
  merged.unlockedWeapons = sanitizeWeaponList(
    obj.unlockedWeapons ?? merged.settings.weaponSave.unlockedWeapons,
    defaults.unlockedWeapons
  );
  merged.settings.weaponSave.unlockedWeapons = [...merged.unlockedWeapons];

  if (obj.weaponAttachments && typeof obj.weaponAttachments === 'object') {
    for (const w of VALID_WEAPONS) {
      const list = obj.weaponAttachments[w];
      if (Array.isArray(list)) {
        merged.weaponAttachments[w] = Array.from(
          new Set(
            list.filter(
              (a): a is AttachmentId => typeof a === 'string' && VALID_ATTACHMENTS.includes(a as AttachmentId)
            )
          )
        );
      }
    }
  }
  if (!merged.weaponAttachments.carbine.includes('suppressor')) {
    merged.weaponAttachments.carbine.unshift('suppressor');
  }

  if (obj.inventoryData && typeof obj.inventoryData === 'object') {
    const inv = obj.inventoryData;
    if (Array.isArray(inv.defaultLoadout) && inv.defaultLoadout.length === 3) {
      merged.inventoryData.defaultLoadout = inv.defaultLoadout.map((item) =>
        typeof item === 'string' && VALID_WEAPONS.includes(item as WeaponId) ? (item as WeaponId) : null
      );
    }
    if (
      typeof inv.lastActiveWeapon === 'string' &&
      VALID_WEAPONS.includes(inv.lastActiveWeapon as WeaponId) &&
      merged.unlockedWeapons.includes(inv.lastActiveWeapon as WeaponId)
    ) {
      merged.inventoryData.lastActiveWeapon = inv.lastActiveWeapon as WeaponId;
    }
    if (typeof inv.preferredGrenade === 'string' && VALID_GRENADES.includes(inv.preferredGrenade as GrenadeType)) {
      merged.inventoryData.preferredGrenade = inv.preferredGrenade as GrenadeType;
    }
  } else {
    merged.inventoryData.defaultLoadout = [...merged.settings.weaponSave.defaultLoadout];
    merged.inventoryData.lastActiveWeapon = merged.settings.weaponSave.lastActiveWeapon;
  }

  if (obj.stats && typeof obj.stats === 'object') {
    const st = obj.stats;
    merged.stats.totalMatches = clampInt(st.totalMatches, 0);
    merged.stats.wins = clampInt(st.wins, 0);
    merged.stats.losses = clampInt(st.losses, 0);
    merged.stats.totalKills = clampInt(st.totalKills, 0);
    merged.stats.totalDeaths = clampInt(st.totalDeaths, 0);
    merged.stats.totalAssists = clampInt(st.totalAssists, 0);
    merged.stats.totalStealthKills = clampInt(st.totalStealthKills, 0);
    merged.stats.totalDamage = clampInt(st.totalDamage, 0);
    merged.stats.bestScore = clampInt(st.bestScore, 0);
    merged.stats.totalRewards = clampInt(st.totalRewards, 0);
    if (st.weaponKills && typeof st.weaponKills === 'object') {
      for (const w of VALID_WEAPONS) {
        merged.stats.weaponKills[w] = clampInt(st.weaponKills[w], 0);
      }
    }
    merged.stats.favoriteWeapon = computeFavoriteWeapon(merged.stats.weaponKills, merged.stats.favoriteWeapon);
    if (Array.isArray(st.completedMissions)) {
      merged.stats.completedMissions = Array.from(
        new Set(
          st.completedMissions
            .filter((m): m is number => typeof m === 'number' && Number.isInteger(m) && m >= 1 && m <= 99)
        )
      ).sort((a, b) => a - b);
    }
    if (Array.isArray(st.unlockedContent)) {
      merged.stats.unlockedContent = Array.from(
        new Set(st.unlockedContent.filter((c): c is string => typeof c === 'string' && c.length > 0))
      );
    }
    merged.stats.xp = clampInt(st.xp, 0);
    const rankInfo = computeRankFromXp(merged.stats.xp);
    merged.stats.level = rankInfo.level;
    merged.stats.rank = rankInfo.rank;
    if (Array.isArray(st.achievements)) {
      merged.stats.achievements = Array.from(
        new Set(st.achievements.filter((a): a is string => typeof a === 'string' && a.length > 0))
      );
    }
  }

  return merged;
}

function computeFavoriteWeapon(weaponKills: Record<WeaponId, number>, fallback: WeaponId): WeaponId {
  let best: WeaponId = fallback;
  let bestCount = -1;
  for (const w of VALID_WEAPONS) {
    const count = weaponKills[w] ?? 0;
    if (count > bestCount) {
      bestCount = count;
      best = w;
    }
  }
  return bestCount > 0 ? best : fallback;
}

export function loadSaveData(): PersistentSaveData {
  try {
    if (typeof localStorage === 'undefined') return createDefaultSaveData();

    const rawSave = localStorage.getItem(SAVE_STORAGE_KEY);
    if (rawSave) {
      try {
        const parsed = JSON.parse(rawSave);
        const sanitized = sanitizeSaveData(parsed);
        return sanitized;
      } catch {
        // Corrupt JSON: recreate clean defaults safely and persist them
        const clean = createDefaultSaveData();
        saveGameData(clean);
        return clean;
      }
    }

    // Migrate legacy keys from earlier versions cleanly
    const migrated = createDefaultSaveData();
    let didMigrate = false;

    const legacySettingsRaw = localStorage.getItem(LEGACY_SETTINGS_STORAGE_KEY);
    if (legacySettingsRaw) {
      try {
        migrated.settings = sanitizeGameSettings(JSON.parse(legacySettingsRaw));
        migrated.unlockedWeapons = sanitizeWeaponList(
          migrated.settings.weaponSave.unlockedWeapons,
          migrated.unlockedWeapons
        );
        migrated.inventoryData.defaultLoadout = [...migrated.settings.weaponSave.defaultLoadout];
        migrated.inventoryData.lastActiveWeapon = migrated.settings.weaponSave.lastActiveWeapon;
        didMigrate = true;
      } catch {
        // ignore invalid legacy settings
      }
    }

    const legacyAppearanceRaw = localStorage.getItem(LEGACY_APPEARANCE_KEY);
    if (legacyAppearanceRaw) {
      try {
        const cleanAppearance = sanitizeAppearance(JSON.parse(legacyAppearanceRaw));
        migrated.selectedCharacter = cleanAppearance;
        migrated.playerName = cleanAppearance.displayName;
        didMigrate = true;
      } catch {
        // ignore invalid legacy appearance
      }
    }

    if (didMigrate) {
      saveGameData(migrated);
    }
    return migrated;
  } catch {
    return createDefaultSaveData();
  }
}

export function saveGameData(data: PersistentSaveData): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const toWrite: PersistentSaveData = {
      ...data,
      saveVersion: SAVE_VERSION,
      updatedAt: Date.now(),
      playerName: data.selectedCharacter.displayName,
    };
    localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(toWrite));
    // Keep legacy keys synchronized so any helper reading them stays aligned
    localStorage.setItem(LEGACY_SETTINGS_STORAGE_KEY, JSON.stringify(toWrite.settings));
    localStorage.setItem(LEGACY_APPEARANCE_KEY, JSON.stringify(toWrite.selectedCharacter));
  } catch {
    // ignore storage quota or privacy-mode errors
  }
}

export function recordMatchCompletion(
  current: PersistentSaveData,
  input: {
    result: MatchResultSummary;
    localPlayerId: string;
    weaponKills?: Record<string, number>;
    unlockedWeapons?: WeaponId[];
    weaponAttachments?: Record<WeaponId, AttachmentId[]>;
    activeWeapon?: WeaponId;
    defaultLoadout?: (WeaponId | null)[];
    preferredGrenade?: GrenadeType;
  }
): PersistentSaveData {
  const next = sanitizeSaveData(current);
  const localPlayer =
    input.result.players.find((p) => p.playerId === input.localPlayerId) ??
    input.result.players[0];

  next.stats.totalMatches += 1;
  if (input.result.outcome === 'victory') {
    next.stats.wins += 1;
    if (!next.stats.completedMissions.includes(input.result.missionNumber)) {
      next.stats.completedMissions.push(input.result.missionNumber);
      next.stats.completedMissions.sort((a, b) => a - b);
    }
    const missionToken = `mission_${input.result.missionNumber}_cleared`;
    if (!next.stats.unlockedContent.includes(missionToken)) {
      next.stats.unlockedContent.push(missionToken);
    }
  } else {
    next.stats.losses += 1;
  }

  if (localPlayer) {
    next.stats.totalKills += Math.max(0, localPlayer.kills);
    next.stats.totalDeaths += Math.max(0, localPlayer.deaths);
    next.stats.totalAssists += Math.max(0, localPlayer.assists);
    next.stats.totalStealthKills += Math.max(0, localPlayer.stealthKills);
    next.stats.totalDamage += Math.max(0, Math.round(localPlayer.damageDealt));
    next.stats.bestScore = Math.max(next.stats.bestScore, Math.round(localPlayer.score));
    next.stats.totalRewards += Math.max(0, localPlayer.rewards?.totalReward ?? 0);
    next.stats.xp += Math.max(40, Math.round(localPlayer.score * 0.4 + (localPlayer.rewards?.totalReward ?? 0) * 0.5));
  }

  if (input.weaponKills) {
    for (const w of VALID_WEAPONS) {
      const k = clampInt(input.weaponKills[w], 0);
      next.stats.weaponKills[w] = (next.stats.weaponKills[w] ?? 0) + k;
    }
    next.stats.favoriteWeapon = computeFavoriteWeapon(next.stats.weaponKills, next.stats.favoriteWeapon);
  }

  if (input.unlockedWeapons) {
    for (const w of input.unlockedWeapons) {
      if (VALID_WEAPONS.includes(w) && !next.unlockedWeapons.includes(w)) {
        next.unlockedWeapons.push(w);
        const token = `weapon_${w}`;
        if (!next.stats.unlockedContent.includes(token)) {
          next.stats.unlockedContent.push(token);
        }
      }
    }
    next.settings.weaponSave.unlockedWeapons = [...next.unlockedWeapons];
  }

  if (input.weaponAttachments) {
    for (const w of VALID_WEAPONS) {
      const list = input.weaponAttachments[w];
      if (Array.isArray(list)) {
        const mergedAtt = Array.from(new Set([...(next.weaponAttachments[w] ?? []), ...list]));
        next.weaponAttachments[w] = mergedAtt.filter((a) => VALID_ATTACHMENTS.includes(a));
      }
    }
  }

  if (input.activeWeapon && VALID_WEAPONS.includes(input.activeWeapon)) {
    next.inventoryData.lastActiveWeapon = input.activeWeapon;
    next.settings.weaponSave.lastActiveWeapon = input.activeWeapon;
  }
  if (input.defaultLoadout && input.defaultLoadout.length === 3) {
    next.inventoryData.defaultLoadout = [...input.defaultLoadout];
    next.settings.weaponSave.defaultLoadout = [...input.defaultLoadout];
  }
  if (input.preferredGrenade && VALID_GRENADES.includes(input.preferredGrenade)) {
    next.inventoryData.preferredGrenade = input.preferredGrenade;
  }

  // Unlock milestone achievements cleanly
  const pushAchievement = (id: string) => {
    if (!next.stats.achievements.includes(id)) next.stats.achievements.push(id);
  };
  if (next.stats.totalKills >= 1) pushAchievement('first_elimination');
  if (next.stats.totalStealthKills >= 5) pushAchievement('silent_ghost');
  if (next.stats.wins >= 1) pushAchievement('first_victory');
  if (next.stats.bestScore >= 1500) pushAchievement('high_scorer');

  const rankInfo = computeRankFromXp(next.stats.xp);
  next.stats.level = rankInfo.level;
  next.stats.rank = rankInfo.rank;
  next.updatedAt = Date.now();
  return next;
}

export function resetControlsInSave(current: PersistentSaveData): PersistentSaveData {
  const next = sanitizeSaveData(current);
  next.settings.hudSizePreset = DEFAULT_GAME_SETTINGS.hudSizePreset;
  next.settings.hudGlobalOpacity = DEFAULT_GAME_SETTINGS.hudGlobalOpacity;
  next.settings.hudLayout = resetAllHudControls();
  next.updatedAt = Date.now();
  return next;
}

export function resetSettingsInSave(current: PersistentSaveData): PersistentSaveData {
  const next = sanitizeSaveData(current);
  const freshSettings = cloneGameSettings(DEFAULT_GAME_SETTINGS);
  freshSettings.weaponSave = {
    unlockedWeapons: [...next.unlockedWeapons],
    defaultLoadout: [...next.inventoryData.defaultLoadout],
    lastActiveWeapon: next.inventoryData.lastActiveWeapon,
  };
  next.settings = freshSettings;
  next.updatedAt = Date.now();
  return next;
}

export function resetAllLocalData(): PersistentSaveData {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(SAVE_STORAGE_KEY);
      localStorage.removeItem(LEGACY_SETTINGS_STORAGE_KEY);
      localStorage.removeItem(LEGACY_APPEARANCE_KEY);
    }
  } catch {
    // ignore storage removal errors
  }
  const clean = createDefaultSaveData();
  saveGameData(clean);
  return clean;
}
