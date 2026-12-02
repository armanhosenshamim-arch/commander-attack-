import type { PlayerAppearance } from './characterPresets';
import type { PickupDropSpec } from './lootConfig';
import type {
  KillTag,
  MatchHighlights,
  RewardBreakdown,
} from './scoreSystem';

export type MpWeaponId = 'pistol' | 'smg' | 'carbine' | 'shotgun' | 'dmr';
export type MpGrenadeType = 'frag' | 'smoke' | 'flash';
export type MpEnemyState =
  | 'IDLE'
  | 'PATROL'
  | 'ALERT'
  | 'CHASE'
  | 'COMBAT'
  | 'TAKE_COVER'
  | 'DEAD';
export type MpEnemyTacticalState =
  | 'PATROL'
  | 'SUSPICIOUS'
  | 'INVESTIGATING'
  | 'ALERT'
  | 'COMBAT'
  | 'SEARCHING'
  | 'RETURN_TO_PATROL'
  | 'DEAD';
export type MpEnemyArchetype = 'rusher' | 'soldier' | 'heavy' | 'scout' | 'sniper';
export type MpEnemyTacticalRole = 'suppress' | 'flank' | 'hold_cover' | 'push' | 'investigate';

export type MeetingPhase = 'lobby' | 'countdown' | 'playing' | 'victory' | 'defeat';

export interface MeetingSlotInfo {
  slotIndex: 0 | 1 | 2 | 3;
  playerId: string | null;
  isHost: boolean;
  ready: boolean;
  connected: boolean;
  appearance: PlayerAppearance | null;
  activeWeapon: MpWeaponId;
  alive: boolean;
  health: number;
  maxHealth: number;
  armor: number;
  maxArmor: number;
  score: number;
  kills: number;
  assists: number;
  stealthKills: number;
  headshots: number;
  deaths: number;
  damageDealt: number;
  damageReceived: number;
  enemiesAlerted: number;
  survivalSeconds: number;
  objectiveContribution: number;
}

export interface MatchPlayerResult {
  playerId: string;
  slotIndex: 0 | 1 | 2 | 3;
  displayName: string;
  isHost: boolean;
  connected: boolean;
  alive: boolean;
  score: number;
  killScore: number;
  assistScore: number;
  objectiveScore: number;
  kills: number;
  assists: number;
  stealthKills: number;
  undetectedKills: number;
  silentKills: number;
  headshots: number;
  longDistanceKills: number;
  deaths: number;
  damageDealt: number;
  damageReceived: number;
  enemiesAlerted: number;
  survivalSeconds: number;
  objectiveContribution: number;
  mvpScore: number;
  rewards: RewardBreakdown;
}

export interface MatchResultSummary {
  outcome: 'victory' | 'defeat';
  reason: string;
  missionNumber: number;
  durationSeconds: number;
  enemiesEliminated: number;
  enemiesTotal: number;
  playersAlive: number;
  playersTotal: number;
  teamScore: number;
  totalKills: number;
  totalAssists: number;
  totalDamage: number;
  totalRewards: number;
  highlights: MatchHighlights;
  players: MatchPlayerResult[];
}

export interface MeetingSnapshot {
  code: string;
  phase: MeetingPhase;
  hostId: string;
  maxPlayers: 4;
  missionNumber: number;
  slots: MeetingSlotInfo[];
  expiresAt: number;
  completedObjectives: string[];
  enemiesRemaining: number;
  enemiesTotal: number;
  teamScore: number;
  matchStartedAt: number | null;
  matchElapsedSeconds: number;
}

export interface PlayerTransformSync {
  playerId: string;
  slotIndex: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  aimPitch: number;
  speedRatio: number;
  walking?: boolean;
  sprinting: boolean;
  crouching: boolean;
  prone: boolean;
  aiming: boolean;
  firing: boolean;
  inCover: boolean;
  grounded: boolean;
  verticalVel?: number;
  vaulting: boolean;
  onZipline: boolean;
  reloading: boolean;
  reloadProgress: number;
  switching?: boolean;
  switchProgress?: number;
  healing: boolean;
  healProgress: number;
  holstered?: boolean;
  holsterProgress?: number;
  activeWeapon: MpWeaponId;
  health: number;
  armor: number;
  alive: boolean;
  serverTime: number;
}

export interface EnemyBatchItem {
  id: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitchAim: number;
  headYaw: number;
  state: MpEnemyState;
  tacticalState?: MpEnemyTacticalState;
  attackState: 'idle' | 'alerting' | 'moving' | 'peeking' | 'firing' | 'reloading' | 'retreating';
  tacticalRole: MpEnemyTacticalRole;
  targetPlayerId: string | null;
  weaponId?: MpWeaponId;
  sprinting?: boolean;
  walking?: boolean;
  crouching: boolean;
  inCover: boolean;
  reloading: boolean;
  reloadProgress: number;
  switching?: boolean;
  switchProgress?: number;
  airborne?: boolean;
  verticalVel?: number;
  hitStagger?: number;
  hitPart?: 'head' | 'body' | 'limb' | 'heavy' | 'explosion';
  hitDirX?: number;
  health: number;
  maxHealth: number;
}

export interface EnemyInitEntry {
  id: string;
  archetype: MpEnemyArchetype;
  weaponId: MpWeaponId;
  health: number;
  maxHealth: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export interface RemoteFireBroadcast {
  fireId?: string;
  playerId: string;
  weaponId: MpWeaponId;
  suppressed: boolean;
  muzzle: { x: number; y: number; z: number };
  endPoint: { x: number; y: number; z: number };
}

export interface EnemyFireBroadcast {
  eventId?: string;
  weaponId: MpWeaponId;
  targetPlayerId: string | null;
  muzzlePos: { x: number; y: number; z: number };
  targetPos: { x: number; y: number; z: number };
  hitPlayer: boolean;
  damage: number;
}

export type { PickupDropSpec };

export interface GrenadeThrowNetEvent {
  id: string;
  ownerId: string;
  type: MpGrenadeType;
  origin: { x: number; y: number; z: number };
  velocity: { x: number; y: number; z: number };
  fuseSeconds: number;
}

export const MULTIPLAYER_SPAWN_POINTS: ReadonlyArray<{
  x: number;
  z: number;
  yaw: number;
}> = [
  { x: -10.5, z: 74.5, yaw: Math.PI + 0.14 },
  { x: -6.5, z: 73.8, yaw: Math.PI + 0.11 },
  { x: -2.5, z: 74.5, yaw: Math.PI + 0.08 },
  { x: -14.2, z: 73.8, yaw: Math.PI + 0.17 },
];

export type ClientToServerMessage =
  | { type: 'ping'; ts: number }
  | { type: 'meeting:create'; appearance: PlayerAppearance; activeWeapon?: MpWeaponId }
  | { type: 'meeting:join'; code: string; appearance: PlayerAppearance; activeWeapon?: MpWeaponId }
  | { type: 'meeting:reconnect'; code: string; playerId: string; reconnectToken: string }
  | { type: 'meeting:leave' }
  | { type: 'meeting:ready'; ready: boolean }
  | { type: 'meeting:appearance'; appearance: PlayerAppearance; activeWeapon?: MpWeaponId }
  | { type: 'meeting:start' }
  | { type: 'meeting:restart' }
  | { type: 'meeting:returnToLobby' }
  | { type: 'match:enemyRegistry'; enemies: EnemyInitEntry[] }
  | { type: 'stats:enemyAlerted'; enemyId: string; playerId: string }
  | {
      type: 'player:state';
      state: Omit<PlayerTransformSync, 'playerId' | 'slotIndex' | 'serverTime'>;
    }
  | {
      type: 'player:fire';
      fireId?: string;
      weaponId: MpWeaponId;
      suppressed: boolean;
      muzzle: { x: number; y: number; z: number };
      endPoint: { x: number; y: number; z: number };
    }
  | {
      type: 'enemy:hit';
      shotId?: string;
      enemyId: string;
      weaponId: MpWeaponId;
      isHeadshot: boolean;
      hitPart?: 'head' | 'body' | 'limb' | 'heavy' | 'explosion';
      distance: number;
      hitDirX: number;
      suppressed?: boolean;
      wasUndetected?: boolean;
    }
  | {
      type: 'enemy:fragHits';
      fragId?: string;
      hits: { enemyId: string; distance: number }[];
    }
  | { type: 'enemy:batch'; enemies: EnemyBatchItem[] }
  | { type: 'enemy:fireEvents'; events: EnemyFireBroadcast[] }
  | { type: 'grenade:throw'; event: GrenadeThrowNetEvent }
  | { type: 'pickup:claim'; pickupId: string }
  | { type: 'pickup:spawnDropped'; pickup: PickupDropSpec }
  | { type: 'player:heal'; amount: number }
  | { type: 'player:selfDamage'; damage: number; reason?: string }
  | { type: 'objective:complete'; objectiveId: string; objectiveTitle?: string }
  | { type: 'door:toggle'; doorId: string; open: boolean };

export type ServerToClientMessage =
  | { type: 'pong'; ts: number; serverTime: number }
  | {
      type: 'meeting:joined';
      code: string;
      playerId: string;
      slotIndex: 0 | 1 | 2 | 3;
      reconnectToken: string;
      meeting: MeetingSnapshot;
    }
  | {
      type: 'meeting:error';
      errorCode: 'INVALID_CODE' | 'MEETING_FULL' | 'NOT_HOST' | 'MATCH_IN_PROGRESS' | 'BAD_REQUEST';
      message: string;
    }
  | { type: 'meeting:update'; meeting: MeetingSnapshot; notice?: string }
  | {
      type: 'meeting:returnedToLobby';
      meeting: MeetingSnapshot;
      notice?: string;
    }
  | {
      type: 'meeting:hostMigrated';
      newHostId: string;
      newHostName: string;
      meeting: MeetingSnapshot;
    }
  | {
      type: 'match:countdown';
      secondsRemaining: number;
      totalSeconds: number;
      missionNumber: number;
      meeting: MeetingSnapshot;
      spawnPoints: { playerId: string; slotIndex: number; x: number; z: number; yaw: number }[];
      serverTime: number;
    }
  | {
      type: 'match:start';
      meeting: MeetingSnapshot;
      spawnPoints: { playerId: string; slotIndex: number; x: number; z: number; yaw: number }[];
      missionNumber: number;
      matchStartedAt: number;
      serverTime: number;
    }
  | {
      type: 'match:syncSnapshot';
      players: PlayerTransformSync[];
      serverTime: number;
      matchElapsedSeconds: number;
      enemiesRemaining: number;
      enemiesTotal: number;
    }
  | { type: 'player:fired'; event: RemoteFireBroadcast }
  | {
      type: 'enemy:damaged';
      enemyId: string;
      attackerId: string;
      damage?: number;
      health: number;
      maxHealth: number;
      isHeadshot: boolean;
      hitPart?: 'head' | 'body' | 'limb' | 'heavy' | 'explosion';
      hitDirX: number;
      enemiesRemaining: number;
      enemiesTotal: number;
    }
  | {
      type: 'enemy:killed';
      enemyId: string;
      enemyArchetype?: MpEnemyArchetype;
      killerId: string;
      killerName?: string;
      isHeadshot: boolean;
      scoreAwarded: number;
      killTags: KillTag[];
      killerScore: number;
      killerKills: number;
      killerHeadshots: number;
      killerStealthKills: number;
      assists: {
        playerId: string;
        displayName: string;
        assistScore: number;
        totalAssists: number;
        totalScore: number;
      }[];
      teamScore: number;
      enemiesRemaining: number;
      enemiesTotal: number;
      droppedLoot?: PickupDropSpec[];
    }
  | { type: 'enemy:batch'; enemies: EnemyBatchItem[] }
  | { type: 'enemy:fireEvents'; events: EnemyFireBroadcast[] }
  | { type: 'grenade:thrown'; event: GrenadeThrowNetEvent }
  | { type: 'pickup:spawned'; pickup: PickupDropSpec }
  | { type: 'pickup:claimResult'; pickupId: string; granted: boolean; claimedBy: string | null }
  | { type: 'pickup:removed'; pickupId: string; claimedBy: string }
  | {
      type: 'player:vitals';
      playerId: string;
      health: number;
      armor: number;
      alive: boolean;
      damage?: number;
      reason?: string;
      deaths?: number;
      survivalSeconds?: number;
    }
  | {
      type: 'objective:completed';
      objectiveId: string;
      objectiveTitle?: string;
      completedBy: string;
      completedByName?: string;
      scoreAwarded: number;
      playerScore: number;
      playerContribution: number;
      teamScore: number;
    }
  | {
      type: 'door:state';
      doorId: string;
      open: boolean;
      toggledBy?: string;
    }
  | {
      type: 'match:ended';
      outcome: 'victory' | 'defeat';
      reason: string;
      meeting: MeetingSnapshot;
      result: MatchResultSummary;
    };
