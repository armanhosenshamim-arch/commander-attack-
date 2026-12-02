import * as THREE from 'three';
import type { AttachmentId, ScopeOverlayType } from './attachments';
import type { SpecialItemId } from './lootConfig';
import type { MatchResultSummary } from './multiplayerTypes';
import type { KillTag, PlayerScoreData } from './scoreSystem';

export type WeaponId = 'pistol' | 'smg' | 'carbine' | 'shotgun' | 'dmr';

export const MAX_WEAPON_SLOTS = 3;

export interface WeaponSpec {
  id: WeaponId;
  name: string;
  shortLabel: string;
  category: 'Pistol' | 'SMG' | 'Assault Rifle' | 'Shotgun' | 'Sniper Rifle';
  ammoLabel: string;
  caliber: string;
  magSize: number;
  reserveMax: number;
  fireRate: number; // shots per second
  damage: number;
  headshotMultiplier: number;
  pellets: number;
  pelletSpread: number; // angular spread for multi-pellet shotgun blasts
  falloffStart: number; // meters before damage begins tapering
  falloffEnd: number; // meters at minimum damage ratio
  minDamageRatio: number;
  spreadBase: number;
  spreadAds: number;
  recoilKick: number;
  recoilYawKick: number;
  cameraShake: number;
  switchTime: number; // seconds to draw/ready weapon
  muzzleScale: number;
  suppressed: boolean;
  soundRadius: number; // meters
  reloadTime: number; // seconds
  adsFov: number;
  automatic: boolean;
}

export const WEAPONS: Record<WeaponId, WeaponSpec> = {
  pistol: {
    id: 'pistol',
    name: 'P9 Tactical Pistol',
    shortLabel: 'P9',
    category: 'Pistol',
    ammoLabel: 'Pistol Ammo',
    caliber: '9x19mm Parabellum',
    magSize: 15,
    reserveMax: 90,
    fireRate: 6.0,
    damage: 28,
    headshotMultiplier: 2.1,
    pellets: 1,
    pelletSpread: 0,
    falloffStart: 25,
    falloffEnd: 65,
    minDamageRatio: 0.65,
    spreadBase: 0.012,
    spreadAds: 0.004,
    recoilKick: 0.008,
    recoilYawKick: 0.0018,
    cameraShake: 0.0022,
    switchTime: 0.20,
    muzzleScale: 0.62,
    suppressed: false,
    soundRadius: 22,
    reloadTime: 1.15,
    adsFov: 50,
    automatic: false,
  },
  smg: {
    id: 'smg',
    name: 'MP-7 Submachine Gun',
    shortLabel: 'MP-7',
    category: 'SMG',
    ammoLabel: 'SMG Ammo',
    caliber: '4.6x30mm PDW',
    magSize: 32,
    reserveMax: 160,
    fireRate: 13.5,
    damage: 21,
    headshotMultiplier: 1.9,
    pellets: 1,
    pelletSpread: 0,
    falloffStart: 22,
    falloffEnd: 58,
    minDamageRatio: 0.52,
    spreadBase: 0.022,
    spreadAds: 0.007,
    recoilKick: 0.013,
    recoilYawKick: 0.0042,
    cameraShake: 0.0032,
    switchTime: 0.24,
    muzzleScale: 0.85,
    suppressed: false,
    soundRadius: 34,
    reloadTime: 1.55,
    adsFov: 47,
    automatic: true,
  },
  carbine: {
    id: 'carbine',
    name: 'VX-4 Assault Rifle',
    shortLabel: 'VX-4',
    category: 'Assault Rifle',
    ammoLabel: 'Rifle Ammo',
    caliber: '5.56x45mm NATO',
    magSize: 30,
    reserveMax: 120,
    fireRate: 9.6,
    damage: 28,
    headshotMultiplier: 2.2,
    pellets: 1,
    pelletSpread: 0,
    falloffStart: 42,
    falloffEnd: 95,
    minDamageRatio: 0.72,
    spreadBase: 0.016,
    spreadAds: 0.003,
    recoilKick: 0.0115,
    recoilYawKick: 0.0028,
    cameraShake: 0.0032,
    switchTime: 0.28,
    muzzleScale: 0.98,
    suppressed: false,
    soundRadius: 44,
    reloadTime: 1.85,
    adsFov: 44,
    automatic: true,
  },
  shotgun: {
    id: 'shotgun',
    name: 'M870 Tactical Shotgun',
    shortLabel: 'M870',
    category: 'Shotgun',
    ammoLabel: 'Shotgun Shells',
    caliber: '12-Gauge 00 Buck',
    magSize: 8,
    reserveMax: 40,
    fireRate: 1.15,
    damage: 16, // 8 pellets -> 128 close-range burst, tapers over distance
    headshotMultiplier: 1.65,
    pellets: 8,
    pelletSpread: 0.048,
    falloffStart: 12,
    falloffEnd: 34,
    minDamageRatio: 0.35,
    spreadBase: 0.045,
    spreadAds: 0.032,
    recoilKick: 0.028,
    recoilYawKick: 0.006,
    cameraShake: 0.0072,
    switchTime: 0.32,
    muzzleScale: 1.38,
    suppressed: false,
    soundRadius: 56,
    reloadTime: 2.20,
    adsFov: 48,
    automatic: false,
  },
  dmr: {
    id: 'dmr',
    name: 'SR-76 Sniper Rifle',
    shortLabel: 'SR-76',
    category: 'Sniper Rifle',
    ammoLabel: 'Sniper Ammo',
    caliber: '7.62x51mm Match',
    magSize: 8,
    reserveMax: 40,
    fireRate: 1.25,
    damage: 88,
    headshotMultiplier: 2.5,
    pellets: 1,
    pelletSpread: 0,
    falloffStart: 85,
    falloffEnd: 180,
    minDamageRatio: 0.85,
    spreadBase: 0.024,
    spreadAds: 0.0005,
    recoilKick: 0.034,
    recoilYawKick: 0.0035,
    cameraShake: 0.008,
    switchTime: 0.35,
    muzzleScale: 1.32,
    suppressed: false,
    soundRadius: 75,
    reloadTime: 2.40,
    adsFov: 22,
    automatic: false,
  },
};

export interface WeaponRuntime {
  mag: number;
  reserve: number;
}

export interface AABB {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  tag?: string;
}

export interface CoverSpot {
  position: THREE.Vector3;
  normal: THREE.Vector3;
  height: number;
  label: string;
}

export type EnemyState =
  | 'IDLE'
  | 'PATROL'
  | 'ALERT'
  | 'CHASE'
  | 'COMBAT'
  | 'TAKE_COVER'
  | 'DEAD';

export type EnemyTacticalState =
  | 'PATROL'
  | 'SUSPICIOUS'
  | 'INVESTIGATING'
  | 'ALERT'
  | 'COMBAT'
  | 'SEARCHING'
  | 'RETURN_TO_PATROL'
  | 'DEAD';

export type EnemyArchetype = 'rusher' | 'soldier' | 'heavy' | 'scout' | 'sniper';

export type EnemyTacticalRole = 'suppress' | 'flank' | 'hold_cover' | 'push' | 'investigate';

export type AIDifficulty = 'easy' | 'normal' | 'hard';

export interface AIPlayerTarget {
  id: string;
  position: THREE.Vector3;
  alive: boolean;
  crouching: boolean;
  prone: boolean;
  inCover: boolean;
  speedRatio: number;
  recentDamageDealt: number;
  threatLevel: number;
}

export interface EnemySyncState {
  id: string;
  archetype: EnemyArchetype;
  weaponId?: WeaponId;
  squadId: string;
  state: EnemyState;
  tacticalState?: EnemyTacticalState;
  attackState: 'idle' | 'alerting' | 'moving' | 'peeking' | 'firing' | 'reloading' | 'retreating';
  tacticalRole: EnemyTacticalRole;
  targetPlayerId: string | null;
  position: { x: number; y: number; z: number };
  yaw: number;
  health: number;
  maxHealth: number;
}

export interface EnemySnapshot {
  id: string;
  x: number;
  z: number;
  yaw: number;
  state: EnemyState;
  tacticalState?: EnemyTacticalState;
  role: 'patrol' | 'guard' | 'tower' | 'interior';
  detected: boolean;
  archetype?: EnemyArchetype;
  weaponId?: WeaponId;
  targetPlayerId?: string | null;
  tacticalRole?: EnemyTacticalRole;
}

export const MINIMAP_DETECTION_RADIUS = 52; // meters: enemies beyond this or behind walls do not appear

export interface StealthSoundConfig {
  silencedWeaponScale: number;
  silencedMinRadius: number;
  unsuppressedGunshotScale: number;
  bulletImpactNoticeRadius: number;
  sprintFootstepRadius: number;
  walkFootstepRadius: number;
  crouchFootstepRadius: number;
  doorToggleRadius: number;
  jumpLandRadius: number;
  vaultRadius: number;
  grenadeBounceRadius: number;
  smokeDeployRadius: number;
  fragExplosionRadius: number;
  flashExplosionRadius: number;
  suspicionNoticeThreshold: number;
  suspicionEscalatedThreshold: number;
  suspicionCombatThreshold: number;
  investigationTurnSeconds: number;
  investigationWalkSeconds: number;
  searchScanSeconds: number;
  baseRadioCalloutRange: number;
  scoutRadioCalloutRange: number;
  localVoiceAlertRange: number;
}

export const STEALTH_SOUND_CONFIG: StealthSoundConfig = {
  silencedWeaponScale: 0.38,
  silencedMinRadius: 9.5,
  unsuppressedGunshotScale: 1.0,
  bulletImpactNoticeRadius: 5.5,
  sprintFootstepRadius: 11.5,
  walkFootstepRadius: 3.5,
  crouchFootstepRadius: 0,
  doorToggleRadius: 7.5,
  jumpLandRadius: 8.5,
  vaultRadius: 7.0,
  grenadeBounceRadius: 9.5,
  smokeDeployRadius: 22.0,
  fragExplosionRadius: 48.0,
  flashExplosionRadius: 36.0,
  suspicionNoticeThreshold: 0.28,
  suspicionEscalatedThreshold: 0.68,
  suspicionCombatThreshold: 0.98,
  investigationTurnSeconds: 0.45,
  investigationWalkSeconds: 6.0,
  searchScanSeconds: 4.5,
  baseRadioCalloutRange: 28.0,
  scoutRadioCalloutRange: 46.0,
  localVoiceAlertRange: 15.0,
};

export type MinimapMarkerType =
  | 'weapon_pickup'
  | 'ammo_pickup'
  | 'medkit'
  | 'objective'
  | 'safe_location';

export interface MinimapMarker {
  id: string;
  type: MinimapMarkerType;
  x: number;
  z: number;
  label?: string;
  active?: boolean;
  color?: string;
}

export interface MissionObjective {
  id: string;
  title: string;
  locationLabel: string;
  x: number;
  y: number;
  z: number;
  completed: boolean;
  requiresPrior?: boolean;
  type?: 'reach' | 'interact';
  radius?: number;
}

export interface TargetEnemyHud {
  id: string;
  health: number;
  maxHealth: number;
  visualHealth: number;
  role: 'patrol' | 'guard' | 'tower' | 'interior';
}

export interface NearbyWeaponPickup {
  id: string;
  weaponId: WeaponId;
  name: string;
  shortLabel: string;
  category: WeaponSpec['category'];
  slotsFull: boolean;
  alreadyEquipped: boolean;
  attachments: AttachmentId[];
}

export type GrenadeType = 'frag' | 'smoke' | 'flash';

export type ThrowableInventory = Record<GrenadeType, number>;

export const MAX_THROWABLES: ThrowableInventory = {
  frag: 4,
  smoke: 4,
  flash: 4,
};

export interface GrenadeDangerZone {
  id: string;
  type: GrenadeType;
  position: THREE.Vector3;
  radius: number;
  fuseRemaining: number;
}

export interface GrenadeSyncState {
  id: string;
  ownerId: string;
  type: GrenadeType;
  position: { x: number; y: number; z: number };
  velocity: { x: number; y: number; z: number };
  fuseRemaining: number;
  exploded: boolean;
}

export const MEDKIT_HEAL_AMOUNT = 50;
export const MAX_MEDKITS = 5;

export type SupplyPickupKind = 'armor' | 'medkit' | 'grenade' | 'health_plus' | 'special';

export interface NearbySupplyPickup {
  id: string;
  kind: SupplyPickupKind;
  grenadeType?: GrenadeType;
  specialId?: SpecialItemId;
  attachmentId?: AttachmentId;
  name: string;
  sublabel: string;
  amount: number;
  canPickup: boolean;
}

export interface DamageIndicatorHud {
  id: number;
  angleDeg: number; // 0 = front/top, +90 = right, 180 = behind/bottom, -90 = left
  alpha: number;
}

export interface PlayerSurvivalState {
  health: number;
  maxHealth: number;
  armor: number;
  maxArmor: number;
  medkits: number;
  maxMedkits: number;
}

export interface PickupToast {
  id: number;
  text: string;
  kind: 'ammo' | 'weapon' | 'armor' | 'medkit' | 'grenade' | 'special';
}

export interface LobbyPlayerBadge {
  slotIndex: number;
  playerId: string;
  displayName: string;
  isHost: boolean;
  ready: boolean;
  connected: boolean;
  isLocal: boolean;
  screenX: number; // 0..1 normalized stage coordinate
  screenY: number; // 0..1 normalized stage coordinate
  visible: boolean;
}

export interface KillFeedItem {
  id: number;
  killerId: string;
  killerName: string;
  victimLabel: string;
  weaponId: WeaponId;
  points: number;
  tags: KillTag[];
  createdAt: number;
}

export interface ScorePopupHud {
  id: number;
  points: number;
  label: string;
  tags: KillTag[];
  alpha: number;
}

export interface TeammateHudInfo {
  playerId: string;
  slotIndex: number;
  displayName: string;
  isHost: boolean;
  isLocal?: boolean;
  connected: boolean;
  alive: boolean;
  health: number;
  maxHealth: number;
  armor: number;
  score: number;
  kills: number;
  assists: number;
  stealthKills: number;
  deaths: number;
  damageDealt: number;
  damageReceived: number;
  objectiveContribution: number;
  survivalSeconds: number;
  activeWeapon: WeaponId;
  x: number;
  z: number;
  yaw: number;
  screenX: number;
  screenY: number;
  visible: boolean;
}

export interface HudSnapshot {
  phase: 'briefing' | 'lobby' | 'countdown' | 'playing' | 'victory' | 'defeat';
  countdownSeconds: number;
  goBannerVisible: boolean;
  missionNumber: number;
  missionTitle: string;
  health: number;
  visualHealth: number;
  maxHealth: number;
  armor: number;
  visualArmor: number;
  maxArmor: number;
  medkits: number;
  maxMedkits: number;
  healing: boolean;
  healProgress: number;
  stamina: number;
  crouching: boolean;
  prone: boolean;
  vaulting: boolean;
  canVault: boolean;
  vaultActionLabel: 'VAULT' | 'CLIMB';
  sprinting: boolean;
  sprintLocked: boolean;
  grounded: boolean;
  aiming: boolean;
  thermalActive: boolean;
  thermalBattery: number;
  inCover: boolean;
  coverLabel: string | null;
  reloading: boolean;
  reloadProgress: number;
  emptyClickPrompt: boolean;
  switching: boolean;
  switchProgress: number;
  holstered: boolean;
  holsterProgress: number;
  activeWeapon: WeaponId;
  weaponSlots: (WeaponId | null)[];
  activeSlotIndex: number;
  weaponAttachments: Record<WeaponId, AttachmentId[]>;
  activeScopeType: ScopeOverlayType;
  activeEffectiveMagSize: number;
  ammo: Record<WeaponId, WeaponRuntime>;
  throwables: ThrowableInventory;
  activeGrenade: GrenadeType;
  grenadeThrowMode: boolean;
  grenadeCharge: number;
  flashBlindAlpha: number;
  inSmokeEffect: boolean;
  playerX: number;
  playerY: number;
  playerZ: number;
  playerYaw: number;
  cameraYaw: number;
  crosshairSpread: number;
  targetOnEnemy: boolean;
  targetEnemy: TargetEnemyHud | null;
  hitMarkerAlpha: number;
  hitHeadshot: boolean;
  damageFlashAlpha: number;
  damageIndicators: DamageIndicatorHud[];
  alertLevel: 'CLEAR' | 'SUSPICIOUS' | 'ESCALATED' | 'HOSTILE';
  enemiesAlive: number;
  enemiesRemaining: number;
  enemiesTotal: number;
  kills: number;
  assists: number;
  stealthKills: number;
  headshots: number;
  deaths: number;
  damageDealt: number;
  shotsFired: number;
  shotsHit: number;
  damageTaken: number;
  enemiesAlerted: number;
  objectiveContribution: number;
  bonusScore: number;
  score: number;
  teamScore: number;
  killFeed: KillFeedItem[];
  scorePopups: ScorePopupHud[];
  scoreboardPlayers: PlayerScoreData[];
  failureReason: string | null;
  resultTransitionOutcome: 'victory' | 'defeat' | null;
  matchResult: MatchResultSummary | null;
  objectives: MissionObjective[];
  activeObjectiveIndex: number;
  nearbyObjective: MissionObjective | null;
  interactProgress: number;
  nearbyWeaponPickup: NearbyWeaponPickup | null;
  nearbySupplyPickup: NearbySupplyPickup | null;
  replacePromptTick?: number;
  nearbyZiplineLabel: string | null;
  nearbyDoor: { id: string; label: string; isOpen: boolean } | null;
  onZipline: boolean;
  pickupToast: PickupToast | null;
  insideAreaLabel: string | null;
  enemies: EnemySnapshot[];
  minimapMarkers: MinimapMarker[];
  minimapDetectionRadius: number;
  elapsedSeconds: number;
  pointerLocked: boolean;
  isMultiplayer: boolean;
  lobbyBadges: LobbyPlayerBadge[];
  teammates: TeammateHudInfo[];
  downedSpectatingName: string | null;
}

export interface MobileInputState {
  moveX: number; // -1..1
  moveY: number; // -1..1 (forward positive)
  sprint: boolean;
  firing: boolean;
}
