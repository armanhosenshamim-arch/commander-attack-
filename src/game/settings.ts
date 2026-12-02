import { WeaponId } from './types';

export type HudControlId =
  | 'joystick'
  | 'fire'
  | 'aim'
  | 'reload'
  | 'crouch'
  | 'prone'
  | 'jump'
  | 'sprint'
  | 'thermal'
  | 'weaponSwitch'
  | 'cycleWeapon'
  | 'backpack'
  | 'interact'
  | 'cover'
  | 'holster'
  | 'heal'
  | 'grenade';

export interface HudControlMeta {
  id: HudControlId;
  label: string;
  shortLabel: string;
  baseWidth: number;
  baseHeight: number;
}

export const HUD_CONTROL_META: Record<HudControlId, HudControlMeta> = {
  joystick: { id: 'joystick', label: 'Movement Joystick', shortLabel: 'MOVE', baseWidth: 144, baseHeight: 144 },
  fire: { id: 'fire', label: 'Fire Button', shortLabel: 'FIRE', baseWidth: 76, baseHeight: 76 },
  aim: { id: 'aim', label: 'Aim (ADS)', shortLabel: 'AIM', baseWidth: 56, baseHeight: 56 },
  reload: { id: 'reload', label: 'Reload', shortLabel: 'RELOAD', baseWidth: 44, baseHeight: 44 },
  crouch: { id: 'crouch', label: 'Crouch', shortLabel: 'CROUCH', baseWidth: 48, baseHeight: 48 },
  prone: { id: 'prone', label: 'Prone', shortLabel: 'PRONE', baseWidth: 46, baseHeight: 46 },
  jump: { id: 'jump', label: 'Jump', shortLabel: 'JUMP', baseWidth: 48, baseHeight: 48 },
  sprint: { id: 'sprint', label: 'Sprint Lock', shortLabel: 'SPRINT', baseWidth: 56, baseHeight: 56 },
  thermal: { id: 'thermal', label: 'Thermal Vision', shortLabel: 'THERM', baseWidth: 96, baseHeight: 38 },
  weaponSwitch: { id: 'weaponSwitch', label: 'Weapon & Ammo HUD', shortLabel: 'WEAPONS', baseWidth: 184, baseHeight: 68 },
  cycleWeapon: { id: 'cycleWeapon', label: 'Switch Weapon Button', shortLabel: 'SWAP', baseWidth: 48, baseHeight: 48 },
  backpack: { id: 'backpack', label: 'Backpack / Loadout', shortLabel: 'BAG', baseWidth: 48, baseHeight: 44 },
  interact: { id: 'interact', label: 'Mission / Loot Interact', shortLabel: 'INTERACT', baseWidth: 170, baseHeight: 44 },
  cover: { id: 'cover', label: 'Take Cover', shortLabel: 'COVER', baseWidth: 42, baseHeight: 42 },
  holster: { id: 'holster', label: 'Holster / Draw Weapon', shortLabel: 'HOLSTER', baseWidth: 42, baseHeight: 42 },
  heal: { id: 'heal', label: 'Use Medkit (Heal)', shortLabel: 'HEAL', baseWidth: 48, baseHeight: 48 },
  grenade: { id: 'grenade', label: 'Throwable / Grenade', shortLabel: 'GRENADE', baseWidth: 52, baseHeight: 52 },
};

export const HUD_CONTROL_IDS: HudControlId[] = [
  'joystick',
  'fire',
  'aim',
  'reload',
  'crouch',
  'prone',
  'jump',
  'sprint',
  'heal',
  'grenade',
  'thermal',
  'backpack',
  'weaponSwitch',
  'cycleWeapon',
  'interact',
  'cover',
  'holster',
];

export interface HudControlLayout {
  xPct: number; // 4..96 horizontal percentage of landscape stage
  yPct: number; // 10..94 vertical percentage of landscape stage
  scale: number; // 0.65..1.45
  opacity: number; // 0..1
}

export type HudLayoutMap = Record<HudControlId, HudControlLayout>;

export type ButtonSizePreset = 'small' | 'medium' | 'large' | 'custom';

export type CameraPreset = 'low' | 'medium' | 'high' | 'custom';

export interface CameraSettings {
  preset: CameraPreset;
  cameraSens: number; // 0.25 .. 2.5
  aimSens: number; // 0.25 .. 2.5
  adsSens: number; // 0.25 .. 2.5 (red-dot / iron sight ADS multiplier)
  scopeSens: number; // 0.25 .. 2.5 (magnified optics)
  verticalSens: number; // 0.25 .. 2.5
  horizontalSens: number; // 0.25 .. 2.5
}

export type AimAssistMode = 'off' | 'low' | 'high';
export type GraphicsQuality = 'low' | 'medium' | 'high';
export type ShadowQuality = 'off' | 'low' | 'high';
export type EffectsQuality = 'low' | 'medium' | 'high';
export type TargetFps = 30 | 60;
export type LanguageCode = 'en' | 'bn' | 'hi' | 'ar';

export interface GameplaySettings {
  aimAssist: AimAssistMode;
  autoReload: boolean;
  autoPickup: boolean;
  gyroscope: boolean;
  autoSprint: boolean;
  vibration: boolean;
  masterVolume: number; // 0..100
  sfxVolume: number; // 0..100
  musicVolume: number; // 0..100
  voiceVolume: number; // 0..100
  graphics: GraphicsQuality;
  shadowQuality: ShadowQuality;
  effectsQuality: EffectsQuality;
  renderScale: number; // 0.7 .. 1.0
  targetFps: TargetFps;
  language: LanguageCode;
}

export interface WeaponSaveData {
  unlockedWeapons: WeaponId[];
  defaultLoadout: (WeaponId | null)[];
  lastActiveWeapon: WeaponId;
}

export interface GameSettings {
  hudSizePreset: ButtonSizePreset;
  hudGlobalOpacity: number; // 0..100
  hudLayout: HudLayoutMap;
  camera: CameraSettings;
  gameplay: GameplaySettings;
  weaponSave: WeaponSaveData;
}

export const DEFAULT_HUD_LAYOUT: HudLayoutMap = {
  joystick: { xPct: 11.5, yPct: 76, scale: 1.0, opacity: 0.92 },
  sprint: { xPct: 7.5, yPct: 48, scale: 1.0, opacity: 0.88 },
  fire: { xPct: 91, yPct: 81, scale: 1.0, opacity: 0.92 },
  aim: { xPct: 80, yPct: 81, scale: 1.0, opacity: 0.90 },
  jump: { xPct: 91.5, yPct: 58, scale: 1.0, opacity: 0.88 },
  crouch: { xPct: 16.5, yPct: 50, scale: 1.0, opacity: 0.88 },
  prone: { xPct: 25.5, yPct: 54, scale: 1.0, opacity: 0.88 },
  reload: { xPct: 70, yPct: 83, scale: 1.0, opacity: 0.88 },
  cover: { xPct: 70, yPct: 65, scale: 1.0, opacity: 0.86 },
  holster: { xPct: 70, yPct: 49, scale: 1.0, opacity: 0.88 },
  cycleWeapon: { xPct: 91, yPct: 40, scale: 1.0, opacity: 0.90 },
  thermal: { xPct: 90.5, yPct: 22, scale: 1.0, opacity: 0.90 },
  backpack: { xPct: 37.5, yPct: 87.5, scale: 1.0, opacity: 0.90 },
  weaponSwitch: { xPct: 54.5, yPct: 87.5, scale: 1.0, opacity: 0.90 },
  interact: { xPct: 50, yPct: 70, scale: 1.0, opacity: 0.95 },
  heal: { xPct: 26.5, yPct: 68, scale: 1.0, opacity: 0.90 },
  grenade: { xPct: 80.5, yPct: 64, scale: 1.0, opacity: 0.90 },
};

export const CAMERA_PRESETS: Record<'low' | 'medium' | 'high', Omit<CameraSettings, 'preset'>> = {
  low: {
    cameraSens: 0.65,
    aimSens: 0.55,
    adsSens: 0.58,
    scopeSens: 0.45,
    verticalSens: 0.75,
    horizontalSens: 0.80,
  },
  medium: {
    cameraSens: 1.0,
    aimSens: 0.95,
    adsSens: 0.95,
    scopeSens: 0.85,
    verticalSens: 1.0,
    horizontalSens: 1.0,
  },
  high: {
    cameraSens: 1.55,
    aimSens: 1.35,
    adsSens: 1.35,
    scopeSens: 1.20,
    verticalSens: 1.35,
    horizontalSens: 1.45,
  },
};

export const DEFAULT_GAME_SETTINGS: GameSettings = {
  hudSizePreset: 'medium',
  hudGlobalOpacity: 90,
  hudLayout: cloneHudLayout(DEFAULT_HUD_LAYOUT),
  camera: {
    preset: 'medium',
    ...CAMERA_PRESETS.medium,
  },
  gameplay: {
    aimAssist: 'off',
    autoReload: true,
    autoPickup: false,
    gyroscope: false,
    autoSprint: false,
    vibration: true,
    masterVolume: 100,
    sfxVolume: 85,
    musicVolume: 25,
    voiceVolume: 85,
    graphics: 'high',
    shadowQuality: 'high',
    effectsQuality: 'high',
    renderScale: 1.0,
    targetFps: 60,
    language: 'en',
  },
  weaponSave: {
    unlockedWeapons: ['carbine', 'pistol'],
    defaultLoadout: ['carbine', 'pistol', null],
    lastActiveWeapon: 'carbine',
  },
};

export const LEGACY_SETTINGS_STORAGE_KEY = 'iron_ridge_game_settings_v1';
const VALID_WEAPONS: WeaponId[] = ['pistol', 'smg', 'carbine', 'shotgun', 'dmr'];

function isWeaponId(v: unknown): v is WeaponId {
  return typeof v === 'string' && VALID_WEAPONS.includes(v as WeaponId);
}

export function cloneHudLayout(src: HudLayoutMap): HudLayoutMap {
  const out = {} as HudLayoutMap;
  for (const id of HUD_CONTROL_IDS) {
    out[id] = { ...(src[id] ?? DEFAULT_HUD_LAYOUT[id]) };
  }
  return out;
}

export function cloneGameSettings(src: GameSettings): GameSettings {
  return {
    hudSizePreset: src.hudSizePreset,
    hudGlobalOpacity: src.hudGlobalOpacity,
    hudLayout: cloneHudLayout(src.hudLayout),
    camera: { ...src.camera },
    gameplay: { ...src.gameplay },
    weaponSave: {
      unlockedWeapons: [...src.weaponSave.unlockedWeapons],
      defaultLoadout: [...src.weaponSave.defaultLoadout],
      lastActiveWeapon: src.weaponSave.lastActiveWeapon,
    },
  };
}

export function getPresetScale(preset: Exclude<ButtonSizePreset, 'custom'>): number {
  if (preset === 'small') return 0.82;
  if (preset === 'large') return 1.24;
  return 1.0;
}

function clampNum(v: unknown, min: number, max: number, fallback: number): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : fallback;
  return Math.min(max, Math.max(min, n));
}

export function sanitizeGameSettings(raw: unknown): GameSettings {
  const defaults = cloneGameSettings(DEFAULT_GAME_SETTINGS);
  if (!raw || typeof raw !== 'object') return defaults;
  const parsed = raw as Partial<GameSettings>;
  const merged = cloneGameSettings(defaults);

  if (
    parsed.hudSizePreset === 'small' ||
    parsed.hudSizePreset === 'medium' ||
    parsed.hudSizePreset === 'large' ||
    parsed.hudSizePreset === 'custom'
  ) {
    merged.hudSizePreset = parsed.hudSizePreset;
  }
  merged.hudGlobalOpacity = clampNum(parsed.hudGlobalOpacity, 0, 100, defaults.hudGlobalOpacity);

  if (parsed.hudLayout && typeof parsed.hudLayout === 'object') {
    for (const id of HUD_CONTROL_IDS) {
      const item = parsed.hudLayout[id];
      const def = DEFAULT_HUD_LAYOUT[id];
      if (item && typeof item === 'object') {
        merged.hudLayout[id] = {
          xPct: clampNum(item.xPct, 4, 96, def.xPct),
          yPct: clampNum(item.yPct, 10, 94, def.yPct),
          scale: clampNum(item.scale, 0.65, 1.45, def.scale),
          opacity: clampNum(item.opacity, 0, 1, def.opacity),
        };
      }
    }
    if (
      (Math.abs(merged.hudLayout.crouch.xPct - 80.5) < 0.05 &&
        Math.abs(merged.hudLayout.crouch.yPct - 62) < 0.05) ||
      (Math.abs(merged.hudLayout.crouch.xPct - 18.5) < 0.05 &&
        Math.abs(merged.hudLayout.crouch.yPct - 51) < 0.05)
    ) {
      merged.hudLayout.crouch.xPct = DEFAULT_HUD_LAYOUT.crouch.xPct;
      merged.hudLayout.crouch.yPct = DEFAULT_HUD_LAYOUT.crouch.yPct;
    }
  }

  if (parsed.camera && typeof parsed.camera === 'object') {
    const c = parsed.camera;
    if (c.preset === 'low' || c.preset === 'medium' || c.preset === 'high' || c.preset === 'custom') {
      merged.camera.preset = c.preset;
    }
    merged.camera.cameraSens = clampNum(c.cameraSens, 0.25, 2.5, defaults.camera.cameraSens);
    merged.camera.aimSens = clampNum(c.aimSens, 0.25, 2.5, defaults.camera.aimSens);
    merged.camera.adsSens = clampNum(
      typeof c.adsSens === 'number' ? c.adsSens : c.aimSens,
      0.25,
      2.5,
      defaults.camera.adsSens
    );
    merged.camera.scopeSens = clampNum(c.scopeSens, 0.25, 2.5, defaults.camera.scopeSens);
    merged.camera.verticalSens = clampNum(c.verticalSens, 0.25, 2.5, defaults.camera.verticalSens);
    merged.camera.horizontalSens = clampNum(c.horizontalSens, 0.25, 2.5, defaults.camera.horizontalSens);
  }

  if (parsed.gameplay && typeof parsed.gameplay === 'object') {
    const g = parsed.gameplay;
    if (g.aimAssist === 'off' || g.aimAssist === 'low' || g.aimAssist === 'high') {
      merged.gameplay.aimAssist = g.aimAssist;
    }
    if (typeof g.autoReload === 'boolean') merged.gameplay.autoReload = g.autoReload;
    if (typeof g.autoPickup === 'boolean') merged.gameplay.autoPickup = g.autoPickup;
    if (typeof g.gyroscope === 'boolean') merged.gameplay.gyroscope = g.gyroscope;
    if (typeof g.autoSprint === 'boolean') merged.gameplay.autoSprint = g.autoSprint;
    if (typeof g.vibration === 'boolean') merged.gameplay.vibration = g.vibration;
    merged.gameplay.masterVolume = clampNum(g.masterVolume, 0, 100, defaults.gameplay.masterVolume);
    merged.gameplay.sfxVolume = clampNum(g.sfxVolume, 0, 100, defaults.gameplay.sfxVolume);
    merged.gameplay.musicVolume = clampNum(g.musicVolume, 0, 100, defaults.gameplay.musicVolume);
    merged.gameplay.voiceVolume = clampNum(g.voiceVolume, 0, 100, defaults.gameplay.voiceVolume);
    if (g.graphics === 'low' || g.graphics === 'medium' || g.graphics === 'high') {
      merged.gameplay.graphics = g.graphics;
    }
    if (g.shadowQuality === 'off' || g.shadowQuality === 'low' || g.shadowQuality === 'high') {
      merged.gameplay.shadowQuality = g.shadowQuality;
    } else {
      merged.gameplay.shadowQuality =
        merged.gameplay.graphics === 'low'
          ? 'off'
          : merged.gameplay.graphics === 'medium'
            ? 'low'
            : 'high';
    }
    if (g.effectsQuality === 'low' || g.effectsQuality === 'medium' || g.effectsQuality === 'high') {
      merged.gameplay.effectsQuality = g.effectsQuality;
    } else {
      merged.gameplay.effectsQuality = merged.gameplay.graphics;
    }
    merged.gameplay.renderScale = clampNum(
      g.renderScale,
      0.65,
      1.0,
      merged.gameplay.graphics === 'low' ? 0.75 : merged.gameplay.graphics === 'medium' ? 0.9 : 1.0
    );
    if (g.targetFps === 30 || g.targetFps === 60) {
      merged.gameplay.targetFps = g.targetFps;
    }
    if (g.language === 'en' || g.language === 'bn' || g.language === 'hi' || g.language === 'ar') {
      merged.gameplay.language = g.language;
    }
  }

  if (parsed.weaponSave && typeof parsed.weaponSave === 'object') {
    const ws = parsed.weaponSave;
    if (Array.isArray(ws.unlockedWeapons)) {
      const cleanUnlocked = Array.from(new Set(ws.unlockedWeapons.filter(isWeaponId)));
      if (cleanUnlocked.length > 0) merged.weaponSave.unlockedWeapons = cleanUnlocked;
    }
    if (Array.isArray(ws.defaultLoadout) && ws.defaultLoadout.length === 3) {
      merged.weaponSave.defaultLoadout = ws.defaultLoadout.map((item) =>
        isWeaponId(item) ? item : null
      );
    }
    if (isWeaponId(ws.lastActiveWeapon)) {
      merged.weaponSave.lastActiveWeapon = ws.lastActiveWeapon;
    }
  }

  return merged;
}

export function loadGameSettings(): GameSettings {
  const defaults = cloneGameSettings(DEFAULT_GAME_SETTINGS);
  try {
    if (typeof localStorage === 'undefined') return defaults;
    const raw = localStorage.getItem(LEGACY_SETTINGS_STORAGE_KEY);
    if (!raw) return defaults;
    return sanitizeGameSettings(JSON.parse(raw));
  } catch {
    return defaults;
  }
}

export function saveGameSettings(settings: GameSettings): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(LEGACY_SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage quota or privacy-mode errors
  }
}

export function resetHudControl(layout: HudLayoutMap, id: HudControlId): HudLayoutMap {
  const next = cloneHudLayout(layout);
  next[id] = { ...DEFAULT_HUD_LAYOUT[id] };
  return next;
}

export function resetAllHudControls(): HudLayoutMap {
  return cloneHudLayout(DEFAULT_HUD_LAYOUT);
}
