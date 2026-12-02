import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import type { AttachmentId } from './src/game/attachments.ts';
import type { PlayerAppearance } from './src/game/characterPresets.ts';
import { createDefaultAppearance, sanitizeDisplayName } from './src/game/characterPresets.ts';
import {
  computeEnemyDeathLootSpecs,
  getLootConfigForMap,
  hashLootSeed,
  type PickupDropSpec,
} from './src/game/lootConfig.ts';
import type {
  ClientToServerMessage,
  EnemyBatchItem,
  EnemyFireBroadcast,
  EnemyInitEntry,
  MatchPlayerResult,
  MatchResultSummary,
  MeetingPhase,
  MeetingSlotInfo,
  MeetingSnapshot,
  MpEnemyArchetype,
  MpWeaponId,
  PlayerTransformSync,
  ServerToClientMessage,
} from './src/game/multiplayerTypes.ts';
import { MULTIPLAYER_SPAWN_POINTS } from './src/game/multiplayerTypes.ts';
import { ScoreManager } from './src/game/scoreSystem.ts';

const PORT = Number(process.env.PORT) || 3000;
const MEETING_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MEETING_LOBBY_TTL_MS = 1000 * 60 * 30;
const MEETING_FINISHED_TTL_MS = 1000 * 60 * 5;
const RECONNECT_GRACE_LOBBY_MS = 4000;
const RECONNECT_GRACE_MATCH_MS = 18000;
const HOST_MIGRATION_DELAY_MS = 3200;

interface ServerWeaponBalance {
  damage: number;
  headshotMult: number;
  pellets: number;
  falloffStart: number;
  falloffEnd: number;
  minDamageRatio: number;
  fireRate: number;
}

const WEAPON_BALANCE: Record<MpWeaponId, ServerWeaponBalance> = {
  pistol: {
    damage: 28,
    headshotMult: 2.1,
    pellets: 1,
    falloffStart: 25,
    falloffEnd: 65,
    minDamageRatio: 0.65,
    fireRate: 6.0,
  },
  smg: {
    damage: 21,
    headshotMult: 1.9,
    pellets: 1,
    falloffStart: 22,
    falloffEnd: 58,
    minDamageRatio: 0.52,
    fireRate: 13.5,
  },
  carbine: {
    damage: 28,
    headshotMult: 2.2,
    pellets: 1,
    falloffStart: 42,
    falloffEnd: 95,
    minDamageRatio: 0.72,
    fireRate: 9.6,
  },
  shotgun: {
    damage: 16,
    headshotMult: 1.65,
    pellets: 8,
    falloffStart: 12,
    falloffEnd: 34,
    minDamageRatio: 0.35,
    fireRate: 1.15,
  },
  dmr: {
    damage: 88,
    headshotMult: 2.5,
    pellets: 1,
    falloffStart: 85,
    falloffEnd: 180,
    minDamageRatio: 0.85,
    fireRate: 1.25,
  },
};

interface ServerPlayer {
  playerId: string;
  reconnectToken: string;
  slotIndex: 0 | 1 | 2 | 3;
  ws: WebSocket | null;
  connected: boolean;
  isHost: boolean;
  ready: boolean;
  appearance: PlayerAppearance;
  activeWeapon: MpWeaponId;
  health: number;
  maxHealth: number;
  armor: number;
  maxArmor: number;
  medkits: number;
  alive: boolean;
  kills: number;
  headshots: number;
  deaths: number;
  damageDealt: number;
  damageReceived: number;
  enemiesAlerted: number;
  lastHitAt: number;
  lastShotCreditAt: number;
  lastShotId: string | null;
  lastTransform: PlayerTransformSync;
  disconnectTimer: ReturnType<typeof setTimeout> | null;
}

interface ServerEnemy {
  id: string;
  archetype: MpEnemyArchetype;
  weaponId: MpWeaponId;
  x: number;
  y: number;
  z: number;
  health: number;
  maxHealth: number;
  alive: boolean;
  latestState: EnemyBatchItem | null;
}

interface MeetingRoom {
  code: string;
  phase: MeetingPhase;
  hostId: string;
  missionNumber: number;
  slots: (ServerPlayer | null)[];
  enemies: Map<string, ServerEnemy>;
  enemiesTotal: number;
  pickups: Map<string, PickupDropSpec>;
  claimedPickups: Set<string>;
  killSeq: number;
  completedObjectives: Set<string>;
  alertedEnemies: Set<string>;
  doorStates: Map<string, boolean>;
  scoreManager: ScoreManager;
  dirtyTransforms: boolean;
  lastSnapshotBroadcastAt: number;
  matchStartedAt: number | null;
  matchEndedAt: number | null;
  frozenDurationSeconds: number;
  countdownSecondsRemaining: number;
  countdownTimer: ReturnType<typeof setInterval> | null;
  lastResult: MatchResultSummary | null;
  expiresAt: number;
  hostMigrationTimer: ReturnType<typeof setTimeout> | null;
  processedEventIds: Set<string>;
  processedEventQueue: string[];
}

interface SocketSession {
  meetingCode: string | null;
  playerId: string | null;
  alivePing: boolean;
}

const meetings = new Map<string, MeetingRoom>();
const socketSessions = new WeakMap<WebSocket, SocketSession>();

function generateMeetingCode(): string {
  for (let attempt = 0; attempt < 24; attempt++) {
    const bytes = crypto.randomBytes(6);
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += MEETING_CODE_CHARS[bytes[i] % MEETING_CODE_CHARS.length];
    }
    if (!meetings.has(code)) return code;
  }
  return `M${Date.now().toString(36).slice(-5).toUpperCase()}`;
}

function sendJson(ws: WebSocket | null, payload: ServerToClientMessage) {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  try {
    ws.send(JSON.stringify(payload));
  } catch {
    // Socket closed mid-send
  }
}

function broadcastRoom(room: MeetingRoom, payload: ServerToClientMessage, excludePlayerId?: string) {
  const encoded = JSON.stringify(payload);
  for (const p of room.slots) {
    if (!p || !p.connected || !p.ws || p.ws.readyState !== WebSocket.OPEN) continue;
    if (excludePlayerId && p.playerId === excludePlayerId) continue;
    try {
      p.ws.send(encoded);
    } catch {
      // Ignore transient send error
    }
  }
}

function sanitizeAppearance(raw: unknown, slotIndex: number): PlayerAppearance {
  const def = createDefaultAppearance(slotIndex);
  if (!raw || typeof raw !== 'object') return def;
  const obj = raw as Record<string, unknown>;
  const validHair = new Set([
    'helmet_nvg',
    'short_fade',
    'undercut',
    'mohawk',
    'tactical_cap',
    'ponytail',
  ]);
  const validClothing = new Set([
    'ranger_olive',
    'desert_tan',
    'night_ops',
    'alpine_slate',
    'crimson_spec',
  ]);
  const validSkin = new Set(['fair', 'tan', 'bronze', 'deep']);
  return {
    presetId: typeof obj.presetId === 'string' ? obj.presetId.slice(0, 24) : def.presetId,
    displayName: sanitizeDisplayName(
      typeof obj.displayName === 'string' ? obj.displayName : def.displayName,
      `OPERATOR ${slotIndex + 1}`
    ),
    hairstyle:
      typeof obj.hairstyle === 'string' && validHair.has(obj.hairstyle)
        ? (obj.hairstyle as PlayerAppearance['hairstyle'])
        : def.hairstyle,
    clothing:
      typeof obj.clothing === 'string' && validClothing.has(obj.clothing)
        ? (obj.clothing as PlayerAppearance['clothing'])
        : def.clothing,
    skinTone:
      typeof obj.skinTone === 'string' && validSkin.has(obj.skinTone)
        ? (obj.skinTone as PlayerAppearance['skinTone'])
        : def.skinTone,
    hairColor:
      typeof obj.hairColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(obj.hairColor)
        ? obj.hairColor
        : def.hairColor,
  };
}

function sanitizeWeaponId(raw: unknown): MpWeaponId {
  if (raw === 'pistol' || raw === 'smg' || raw === 'carbine' || raw === 'shotgun' || raw === 'dmr') {
    return raw;
  }
  return 'carbine';
}

const VALID_ATTACHMENTS = new Set<AttachmentId>([
  'red_dot',
  'scope_2x',
  'scope_4x',
  'ext_mag',
  'foregrip',
  'suppressor',
]);

function seedRoomWorldPickups(room: MeetingRoom) {
  room.pickups.clear();
  room.claimedPickups.clear();
  room.killSeq = 0;
  const config = getLootConfigForMap(room.missionNumber);
  for (const sp of config.worldSpawns) {
    room.pickups.set(sp.id, { ...sp });
  }
}

function generateServerEnemyDropLoot(room: MeetingRoom, enemy: ServerEnemy): PickupDropSpec[] {
  room.killSeq += 1;
  const ex = enemy.latestState ? enemy.latestState.x : enemy.x;
  const ey = enemy.latestState ? enemy.latestState.y : enemy.y;
  const ez = enemy.latestState ? enemy.latestState.z : enemy.z;
  const seed = hashLootSeed(enemy.id) + room.killSeq;
  const specs = computeEnemyDeathLootSpecs(
    enemy.id,
    enemy.archetype,
    enemy.weaponId,
    ex,
    ey,
    ez,
    seed,
    room.missionNumber
  );
  for (const spec of specs) {
    room.pickups.set(spec.id, spec);
  }
  return specs;
}

function clearCountdownTimer(room: MeetingRoom) {
  if (room.countdownTimer) {
    clearInterval(room.countdownTimer);
    room.countdownTimer = null;
  }
}

function getEnemyCounts(room: MeetingRoom): { enemiesRemaining: number; enemiesTotal: number } {
  if (room.enemies.size === 0) {
    const fallbackTotal = room.enemiesTotal > 0 ? room.enemiesTotal : 56;
    return { enemiesRemaining: fallbackTotal, enemiesTotal: fallbackTotal };
  }
  let alive = 0;
  for (const e of room.enemies.values()) {
    if (e.alive) alive++;
  }
  return {
    enemiesRemaining: alive,
    enemiesTotal: room.enemiesTotal > 0 ? room.enemiesTotal : room.enemies.size,
  };
}

function getMatchElapsedSeconds(room: MeetingRoom): number {
  if (room.phase === 'lobby' || room.phase === 'countdown') return 0;
  if (room.phase === 'victory' || room.phase === 'defeat') return room.frozenDurationSeconds;
  if (!room.matchStartedAt) return 0;
  return Math.max(0, (Date.now() - room.matchStartedAt) / 1000);
}

function syncRoomScorePlayers(room: MeetingRoom) {
  const elapsed = getMatchElapsedSeconds(room);
  for (const p of room.slots) {
    if (!p) continue;
    room.scoreManager.upsertPlayer({
      playerId: p.playerId,
      slotIndex: p.slotIndex,
      displayName: p.appearance.displayName,
      isHost: p.isHost,
      connected: p.connected,
      alive: p.alive,
    });
  }
  room.scoreManager.syncSurvivalTimes(elapsed);
}

function buildMeetingSnapshot(room: MeetingRoom): MeetingSnapshot {
  syncRoomScorePlayers(room);
  const slots: MeetingSlotInfo[] = [0, 1, 2, 3].map((idx) => {
    const slotIndex = idx as 0 | 1 | 2 | 3;
    const p = room.slots[slotIndex];
    if (!p) {
      return {
        slotIndex,
        playerId: null,
        isHost: false,
        ready: false,
        connected: false,
        appearance: null,
        activeWeapon: 'carbine',
        alive: false,
        health: 100,
        maxHealth: 100,
        armor: 75,
        maxArmor: 100,
        score: 0,
        kills: 0,
        assists: 0,
        stealthKills: 0,
        headshots: 0,
        deaths: 0,
        damageDealt: 0,
        damageReceived: 0,
        enemiesAlerted: 0,
        survivalSeconds: 0,
        objectiveContribution: 0,
      };
    }
    const sc = room.scoreManager.getPlayer(p.playerId);
    return {
      slotIndex,
      playerId: p.playerId,
      isHost: p.isHost,
      ready: p.ready,
      connected: p.connected,
      appearance: p.appearance,
      activeWeapon: p.activeWeapon,
      alive: p.alive,
      health: Math.round(p.health),
      maxHealth: p.maxHealth,
      armor: Math.round(p.armor),
      maxArmor: p.maxArmor,
      score: sc?.totalScore ?? 0,
      kills: sc?.kills ?? p.kills,
      assists: sc?.assists ?? 0,
      stealthKills: sc?.stealthKills ?? 0,
      headshots: sc?.headshots ?? p.headshots,
      deaths: sc?.deaths ?? p.deaths,
      damageDealt: Math.round(sc?.damageDealt ?? p.damageDealt),
      damageReceived: Math.round(sc?.damageReceived ?? p.damageReceived),
      enemiesAlerted: sc?.enemiesAlerted ?? p.enemiesAlerted,
      survivalSeconds: sc?.survivalSeconds ?? 0,
      objectiveContribution: sc?.objectiveContribution ?? 0,
    };
  });

  const { enemiesRemaining, enemiesTotal } = getEnemyCounts(room);

  return {
    code: room.code,
    phase: room.phase,
    hostId: room.hostId,
    maxPlayers: 4,
    missionNumber: room.missionNumber,
    slots,
    expiresAt: room.expiresAt,
    completedObjectives: Array.from(room.completedObjectives),
    enemiesRemaining,
    enemiesTotal,
    teamScore: room.scoreManager.teamScore,
    matchStartedAt: room.matchStartedAt,
    matchElapsedSeconds: getMatchElapsedSeconds(room),
  };
}

function buildMatchResult(
  room: MeetingRoom,
  outcome: 'victory' | 'defeat',
  reason: string
): MatchResultSummary {
  syncRoomScorePlayers(room);
  const { enemiesRemaining, enemiesTotal } = getEnemyCounts(room);
  const stats = room.scoreManager.buildMatchStatistics({
    outcome,
    reason,
    missionNumber: room.missionNumber,
    durationSeconds: room.frozenDurationSeconds,
    enemiesEliminated: Math.max(0, enemiesTotal - enemiesRemaining),
    enemiesTotal,
  });

  const players: MatchPlayerResult[] = stats.players.map((p) => ({
    playerId: p.playerId,
    slotIndex: p.slotIndex,
    displayName: p.displayName,
    isHost: p.isHost,
    connected: p.connected,
    alive: p.alive,
    score: p.totalScore,
    killScore: p.killScore,
    assistScore: p.assistScore,
    objectiveScore: p.objectiveScore,
    kills: p.kills,
    assists: p.assists,
    stealthKills: p.stealthKills,
    undetectedKills: p.undetectedKills,
    silentKills: p.silentKills,
    headshots: p.headshots,
    longDistanceKills: p.longDistanceKills,
    deaths: p.deaths,
    damageDealt: p.damageDealt,
    damageReceived: p.damageReceived,
    enemiesAlerted: p.enemiesAlerted,
    survivalSeconds: p.survivalSeconds,
    objectiveContribution: p.objectiveContribution,
    mvpScore: p.mvpScore,
    rewards: p.rewards,
  }));

  return {
    outcome: stats.outcome,
    reason: stats.reason,
    missionNumber: stats.missionNumber,
    durationSeconds: stats.durationSeconds,
    enemiesEliminated: stats.enemiesEliminated,
    enemiesTotal: stats.enemiesTotal,
    playersAlive: stats.playersAlive,
    playersTotal: stats.playersTotal,
    teamScore: stats.teamScore,
    totalKills: stats.totalKills,
    totalAssists: stats.totalAssists,
    totalDamage: stats.totalDamage,
    totalRewards: stats.totalRewards,
    highlights: stats.highlights,
    players,
  };
}

function finalizeMatch(room: MeetingRoom, outcome: 'victory' | 'defeat', reason: string) {
  if (room.phase === 'victory' || room.phase === 'defeat') return;
  clearCountdownTimer(room);
  room.matchEndedAt = Date.now();
  room.frozenDurationSeconds = room.matchStartedAt
    ? Math.max(0, Math.round(((room.matchEndedAt - room.matchStartedAt) / 1000) * 10) / 10)
    : 0;
  room.phase = outcome;
  room.expiresAt = Date.now() + MEETING_FINISHED_TTL_MS;
  const result = buildMatchResult(room, outcome, reason);
  room.lastResult = result;
  broadcastRoom(room, {
    type: 'match:ended',
    outcome,
    reason,
    meeting: buildMeetingSnapshot(room),
    result,
  });
}

function recordDedupId(room: MeetingRoom, key: string): boolean {
  if (room.processedEventIds.has(key)) return false;
  room.processedEventIds.add(key);
  room.processedEventQueue.push(key);
  if (room.processedEventQueue.length > 650) {
    const oldest = room.processedEventQueue.shift();
    if (oldest) room.processedEventIds.delete(oldest);
  }
  return true;
}

function buildCanonicalEnemyBatchItem(enemy: ServerEnemy): EnemyBatchItem {
  if (enemy.latestState) {
    return {
      ...enemy.latestState,
      health: enemy.alive ? enemy.health : 0,
      maxHealth: enemy.maxHealth,
      state: enemy.alive ? enemy.latestState.state : 'DEAD',
      tacticalState: enemy.alive ? enemy.latestState.tacticalState : 'DEAD',
    };
  }
  return {
    id: enemy.id,
    x: enemy.x,
    y: enemy.y,
    z: enemy.z,
    yaw: 0,
    pitchAim: 0,
    headYaw: 0,
    state: enemy.alive ? 'PATROL' : 'DEAD',
    tacticalState: enemy.alive ? 'PATROL' : 'DEAD',
    attackState: 'idle',
    tacticalRole: 'hold_cover',
    targetPlayerId: null,
    weaponId: enemy.weaponId,
    crouching: false,
    inCover: false,
    reloading: false,
    reloadProgress: 0,
    health: enemy.alive ? enemy.health : 0,
    maxHealth: enemy.maxHealth,
  };
}

function syncServerEnemyLatestState(enemy: ServerEnemy) {
  if (enemy.latestState) {
    enemy.latestState.health = enemy.alive ? enemy.health : 0;
    if (!enemy.alive) {
      enemy.latestState.state = 'DEAD';
      enemy.latestState.tacticalState = 'DEAD';
      enemy.latestState.attackState = 'idle';
      enemy.latestState.reloading = false;
    }
  } else {
    enemy.latestState = buildCanonicalEnemyBatchItem(enemy);
  }
}

function sanitizeVec3(
  raw: unknown,
  minCoord = -240,
  maxCoord = 240
): { x: number; y: number; z: number } | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const x = Number(obj.x);
  const y = Number(obj.y);
  const z = Number(obj.z);
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return null;
  return {
    x: Math.max(minCoord, Math.min(maxCoord, Math.round(x * 1000) / 1000)),
    y: Math.max(-50, Math.min(80, Math.round(y * 1000) / 1000)),
    z: Math.max(minCoord, Math.min(maxCoord, Math.round(z * 1000) / 1000)),
  };
}

function createInitialTransform(playerId: string, slotIndex: 0 | 1 | 2 | 3): PlayerTransformSync {
  const sp = MULTIPLAYER_SPAWN_POINTS[slotIndex];
  return {
    playerId,
    slotIndex,
    x: sp.x,
    y: 3.87,
    z: sp.z,
    yaw: sp.yaw,
    aimPitch: -0.1,
    speedRatio: 0,
    walking: false,
    sprinting: false,
    crouching: false,
    prone: false,
    aiming: false,
    firing: false,
    inCover: false,
    grounded: true,
    verticalVel: 0,
    vaulting: false,
    onZipline: false,
    reloading: false,
    reloadProgress: 0,
    switching: false,
    switchProgress: 0,
    healing: false,
    healProgress: 0,
    holstered: false,
    holsterProgress: 0,
    activeWeapon: 'carbine',
    health: 100,
    armor: 75,
    alive: true,
    serverTime: Date.now(),
  };
}

function computeServerWeaponDamage(
  weaponId: MpWeaponId,
  distance: number,
  isHeadshot: boolean,
  hitPart: 'head' | 'body' | 'limb' | 'heavy' | 'explosion' = isHeadshot ? 'head' : 'body'
): number {
  const spec = WEAPON_BALANCE[weaponId];
  const d = Math.max(0, Math.min(260, Number.isFinite(distance) ? distance : 40));
  let falloff = 1;
  if (d > spec.falloffStart) {
    const t = Math.min(1, Math.max(0, (d - spec.falloffStart) / Math.max(1, spec.falloffEnd - spec.falloffStart)));
    falloff = 1 + (spec.minDamageRatio - 1) * t;
  }
  const partMult = isHeadshot || hitPart === 'head' ? spec.headshotMult : hitPart === 'limb' ? 0.78 : 1;
  const perHit = spec.damage * falloff * partMult;
  // Allow shotgun buckshot multi-pellet bursts capped at spec.pellets
  return Math.round(perHit * (weaponId === 'shotgun' ? Math.min(spec.pellets, 8) : 1) * 1.05);
}

function applyDamageToServerPlayer(
  room: MeetingRoom,
  player: ServerPlayer,
  rawDamage: number,
  reason = 'Eliminated by hostile forces'
) {
  if (room.phase !== 'playing' || !player.alive) return;
  const dmg = Math.max(0, Math.min(200, Number.isFinite(rawDamage) ? rawDamage : 0));
  if (dmg <= 0) return;

  const absorbed = Math.min(player.armor, dmg);
  player.armor = Math.max(0, player.armor - absorbed);
  const overflow = Math.max(0, dmg - absorbed);
  player.health = Math.max(0, player.health - overflow);
  player.damageReceived += Math.round(dmg);
  player.lastTransform.health = Math.round(player.health);
  player.lastTransform.armor = Math.round(player.armor);
  room.scoreManager.recordPlayerDamageReceived(player.playerId, dmg);

  let frozenSurvival: number | undefined;
  if (player.health <= 0) {
    player.health = 0;
    player.alive = false;
    player.deaths += 1;
    player.lastTransform.alive = false;
    player.lastTransform.health = 0;
    const elapsed = getMatchElapsedSeconds(room);
    room.scoreManager.recordPlayerDeath(player.playerId, elapsed);
    frozenSurvival = room.scoreManager.getPlayer(player.playerId)?.survivalSeconds ?? elapsed;
  }

  broadcastRoom(room, {
    type: 'player:vitals',
    playerId: player.playerId,
    health: Math.round(player.health),
    armor: Math.round(player.armor),
    alive: player.alive,
    damage: Math.round(dmg),
    reason: player.alive ? undefined : reason,
    deaths: player.deaths,
    survivalSeconds: frozenSurvival,
  });

  // Check if entire connected squad has been eliminated
  const anyConnectedAlive = room.slots.some((p) => p && p.connected && p.alive);
  if (!anyConnectedAlive && room.slots.some((p) => p && p.connected)) {
    finalizeMatch(room, 'defeat', 'All squad operators neutralized in combat');
  }
}

function migrateHostIfNeeded(room: MeetingRoom, immediate = false) {
  const currentHost = room.slots.find((p) => p && p.playerId === room.hostId);
  if (currentHost && currentHost.connected) {
    if (room.hostMigrationTimer) {
      clearTimeout(room.hostMigrationTimer);
      room.hostMigrationTimer = null;
    }
    return;
  }

  const doMigrate = () => {
    room.hostMigrationTimer = null;
    const stillDisconnected = !room.slots.some(
      (p) => p && p.playerId === room.hostId && p.connected
    );
    if (!stillDisconnected) return;

    const nextHost = room.slots.find((p) => p && p.connected);
    if (!nextHost) {
      // No connected players remain; let disconnect expiry clean up room
      return;
    }
    for (const p of room.slots) {
      if (p) p.isHost = p.playerId === nextHost.playerId;
    }
    room.hostId = nextHost.playerId;
    broadcastRoom(room, {
      type: 'meeting:hostMigrated',
      newHostId: nextHost.playerId,
      newHostName: nextHost.appearance.displayName,
      meeting: buildMeetingSnapshot(room),
    });
  };

  if (immediate) {
    if (room.hostMigrationTimer) {
      clearTimeout(room.hostMigrationTimer);
      room.hostMigrationTimer = null;
    }
    doMigrate();
  } else if (!room.hostMigrationTimer) {
    room.hostMigrationTimer = setTimeout(doMigrate, HOST_MIGRATION_DELAY_MS);
  }
}

function removePlayerFromMeeting(room: MeetingRoom, player: ServerPlayer, notice?: string) {
  if (player.disconnectTimer) {
    clearTimeout(player.disconnectTimer);
    player.disconnectTimer = null;
  }
  const wasHost = player.isHost;
  room.slots[player.slotIndex] = null;
  room.scoreManager.removePlayer(player.playerId);

  const remaining = room.slots.filter((p): p is ServerPlayer => p !== null);
  if (remaining.length === 0) {
    clearCountdownTimer(room);
    if (room.hostMigrationTimer) clearTimeout(room.hostMigrationTimer);
    meetings.delete(room.code);
    return;
  }

  if (wasHost) {
    migrateHostIfNeeded(room, true);
  }
  broadcastRoom(room, {
    type: 'meeting:update',
    meeting: buildMeetingSnapshot(room),
    notice,
  });

  if (room.phase === 'playing' || room.phase === 'countdown') {
    const anyAlive = room.slots.some((p) => p && p.connected && p.alive);
    if (!anyAlive) {
      finalizeMatch(room, 'defeat', 'Remaining operators offline or neutralized');
    }
  }
}

function detachSocketSession(ws: WebSocket, intentionalLeave = false) {
  const session = socketSessions.get(ws);
  if (!session || !session.meetingCode || !session.playerId) return;
  const room = meetings.get(session.meetingCode);
  const playerId = session.playerId;
  session.meetingCode = null;
  session.playerId = null;

  if (!room) return;
  const player = room.slots.find((p) => p && p.playerId === playerId);
  if (!player) return;

  if (intentionalLeave) {
    removePlayerFromMeeting(room, player, `${player.appearance.displayName} left the Meeting.`);
    return;
  }

  player.connected = false;
  player.ws = null;
  broadcastRoom(room, {
    type: 'meeting:update',
    meeting: buildMeetingSnapshot(room),
    notice: `${player.appearance.displayName} connection interrupted...`,
  });

  if (player.isHost) {
    migrateHostIfNeeded(room, false);
  }

  const graceMs =
    room.phase === 'playing' || room.phase === 'countdown'
      ? RECONNECT_GRACE_MATCH_MS
      : RECONNECT_GRACE_LOBBY_MS;
  if (player.disconnectTimer) clearTimeout(player.disconnectTimer);
  player.disconnectTimer = setTimeout(() => {
    player.disconnectTimer = null;
    if (!player.connected) {
      removePlayerFromMeeting(
        room,
        player,
        `${player.appearance.displayName} disconnected.`
      );
    }
  }, graceMs);
}

function buildSpawnPoints(room: MeetingRoom, live = false) {
  const spawnPoints: { playerId: string; slotIndex: number; x: number; z: number; yaw: number }[] = [];
  for (const p of room.slots) {
    if (!p) continue;
    const sp = MULTIPLAYER_SPAWN_POINTS[p.slotIndex];
    spawnPoints.push({
      playerId: p.playerId,
      slotIndex: p.slotIndex,
      x: live && Number.isFinite(p.lastTransform.x) ? p.lastTransform.x : sp.x,
      z: live && Number.isFinite(p.lastTransform.z) ? p.lastTransform.z : sp.z,
      yaw: live && Number.isFinite(p.lastTransform.yaw) ? p.lastTransform.yaw : sp.yaw,
    });
  }
  return spawnPoints;
}

function startOrRestartMatch(room: MeetingRoom, missionNumber: number) {
  clearCountdownTimer(room);
  room.phase = 'countdown';
  room.missionNumber = missionNumber;
  room.enemies.clear();
  room.enemiesTotal = 56;
  seedRoomWorldPickups(room);
  room.completedObjectives.clear();
  room.alertedEnemies.clear();
  room.doorStates.clear();
  room.processedEventIds.clear();
  room.processedEventQueue.length = 0;
  room.scoreManager.reset();
  room.lastResult = null;
  room.matchStartedAt = null;
  room.matchEndedAt = null;
  room.frozenDurationSeconds = 0;
  room.countdownSecondsRemaining = 3;
  room.expiresAt = Date.now() + MEETING_LOBBY_TTL_MS;

  for (const p of room.slots) {
    if (!p) continue;
    p.health = 100;
    p.maxHealth = 100;
    p.armor = 75;
    p.maxArmor = 100;
    p.medkits = 2;
    p.alive = true;
    p.kills = 0;
    p.headshots = 0;
    p.deaths = 0;
    p.damageDealt = 0;
    p.damageReceived = 0;
    p.enemiesAlerted = 0;
    p.lastShotId = null;
    p.lastShotCreditAt = 0;
    p.lastTransform = createInitialTransform(p.playerId, p.slotIndex);
    p.lastTransform.activeWeapon = p.activeWeapon;
    room.scoreManager.upsertPlayer({
      playerId: p.playerId,
      slotIndex: p.slotIndex,
      displayName: p.appearance.displayName,
      isHost: p.isHost,
      connected: p.connected,
      alive: true,
    });
  }

  const spawnPoints = buildSpawnPoints(room);
  broadcastRoom(room, {
    type: 'match:countdown',
    secondsRemaining: 3,
    totalSeconds: 3,
    missionNumber: room.missionNumber,
    meeting: buildMeetingSnapshot(room),
    spawnPoints,
    serverTime: Date.now(),
  });

  room.countdownTimer = setInterval(() => {
    if (room.phase !== 'countdown') {
      clearCountdownTimer(room);
      return;
    }
    room.countdownSecondsRemaining -= 1;
    if (room.countdownSecondsRemaining > 0) {
      broadcastRoom(room, {
        type: 'match:countdown',
        secondsRemaining: room.countdownSecondsRemaining,
        totalSeconds: 3,
        missionNumber: room.missionNumber,
        meeting: buildMeetingSnapshot(room),
        spawnPoints: buildSpawnPoints(room),
        serverTime: Date.now(),
      });
      return;
    }

    clearCountdownTimer(room);
    const now = Date.now();
    room.phase = 'playing';
    room.matchStartedAt = now;
    room.lastSnapshotBroadcastAt = now;
    broadcastRoom(room, {
      type: 'match:start',
      meeting: buildMeetingSnapshot(room),
      spawnPoints: buildSpawnPoints(room),
      missionNumber: room.missionNumber,
      matchStartedAt: now,
      serverTime: now,
    });
  }, 1000);
}

function returnRoomToLobby(room: MeetingRoom) {
  clearCountdownTimer(room);
  room.phase = 'lobby';
  room.enemies.clear();
  room.enemiesTotal = 0;
  room.pickups.clear();
  room.claimedPickups.clear();
  room.killSeq = 0;
  room.completedObjectives.clear();
  room.alertedEnemies.clear();
  room.doorStates.clear();
  room.processedEventIds.clear();
  room.processedEventQueue.length = 0;
  room.scoreManager.reset();
  room.lastResult = null;
  room.matchStartedAt = null;
  room.matchEndedAt = null;
  room.frozenDurationSeconds = 0;
  room.expiresAt = Date.now() + MEETING_LOBBY_TTL_MS;

  for (const p of room.slots) {
    if (!p) continue;
    p.ready = p.isHost;
    p.alive = true;
    p.health = 100;
    p.maxHealth = 100;
    p.armor = 75;
    p.maxArmor = 100;
    p.medkits = 2;
    p.kills = 0;
    p.headshots = 0;
    p.deaths = 0;
    p.damageDealt = 0;
    p.damageReceived = 0;
    p.enemiesAlerted = 0;
    p.lastTransform = createInitialTransform(p.playerId, p.slotIndex);
    p.lastTransform.activeWeapon = p.activeWeapon;
    room.scoreManager.upsertPlayer({
      playerId: p.playerId,
      slotIndex: p.slotIndex,
      displayName: p.appearance.displayName,
      isHost: p.isHost,
      connected: p.connected,
      alive: true,
    });
  }

  broadcastRoom(room, {
    type: 'meeting:returnedToLobby',
    meeting: buildMeetingSnapshot(room),
    notice: 'Squad returned to Meeting Lobby.',
  });
}

function handleClientMessage(ws: WebSocket, msg: ClientToServerMessage) {
  const session = socketSessions.get(ws);
  if (!session) return;

  if (msg.type === 'ping') {
    sendJson(ws, { type: 'pong', ts: msg.ts, serverTime: Date.now() });
    return;
  }

  if (msg.type === 'meeting:create') {
    detachSocketSession(ws, true);
    const code = generateMeetingCode();
    const playerId = `op_${crypto.randomBytes(5).toString('hex')}`;
    const reconnectToken = crypto.randomBytes(12).toString('hex');
    const appearance = sanitizeAppearance(msg.appearance, 0);
    const weapon = sanitizeWeaponId(msg.activeWeapon);

    const hostPlayer: ServerPlayer = {
      playerId,
      reconnectToken,
      slotIndex: 0,
      ws,
      connected: true,
      isHost: true,
      ready: true,
      appearance,
      activeWeapon: weapon,
      health: 100,
      maxHealth: 100,
      armor: 75,
      maxArmor: 100,
      medkits: 2,
      alive: true,
      kills: 0,
      headshots: 0,
      deaths: 0,
      damageDealt: 0,
      damageReceived: 0,
      enemiesAlerted: 0,
      lastHitAt: 0,
      lastShotCreditAt: 0,
      lastShotId: null,
      lastTransform: createInitialTransform(playerId, 0),
      disconnectTimer: null,
    };

    const room: MeetingRoom = {
      code,
      phase: 'lobby',
      hostId: playerId,
      missionNumber: 1,
      slots: [hostPlayer, null, null, null],
      enemies: new Map(),
      enemiesTotal: 0,
      pickups: new Map(),
      claimedPickups: new Set(),
      killSeq: 0,
      completedObjectives: new Set(),
      alertedEnemies: new Set(),
      doorStates: new Map(),
      scoreManager: new ScoreManager(),
      dirtyTransforms: false,
      lastSnapshotBroadcastAt: 0,
      matchStartedAt: null,
      matchEndedAt: null,
      frozenDurationSeconds: 0,
      countdownSecondsRemaining: 0,
      countdownTimer: null,
      lastResult: null,
      expiresAt: Date.now() + MEETING_LOBBY_TTL_MS,
      hostMigrationTimer: null,
      processedEventIds: new Set(),
      processedEventQueue: [],
    };

    room.scoreManager.upsertPlayer({
      playerId,
      slotIndex: 0,
      displayName: appearance.displayName,
      isHost: true,
      connected: true,
      alive: true,
    });

    meetings.set(code, room);
    session.meetingCode = code;
    session.playerId = playerId;

    sendJson(ws, {
      type: 'meeting:joined',
      code,
      playerId,
      slotIndex: 0,
      reconnectToken,
      meeting: buildMeetingSnapshot(room),
    });
    return;
  }

  if (msg.type === 'meeting:join') {
    const cleanCode = (msg.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
    const room = meetings.get(cleanCode);
    if (!room || Date.now() > room.expiresAt) {
      if (room && Date.now() > room.expiresAt) meetings.delete(cleanCode);
      sendJson(ws, {
        type: 'meeting:error',
        errorCode: 'INVALID_CODE',
        message: 'Meeting code not found or expired.',
      });
      return;
    }
    if (room.phase !== 'lobby') {
      sendJson(ws, {
        type: 'meeting:error',
        errorCode: 'MATCH_IN_PROGRESS',
        message: 'This Meeting is already in active combat.',
      });
      return;
    }

    const freeIdx = room.slots.findIndex((s) => s === null);
    if (freeIdx < 0) {
      sendJson(ws, {
        type: 'meeting:error',
        errorCode: 'MEETING_FULL',
        message: 'MEETING FULL — Maximum players = 4.',
      });
      return;
    }

    detachSocketSession(ws, true);
    const slotIndex = freeIdx as 0 | 1 | 2 | 3;
    const playerId = `op_${crypto.randomBytes(5).toString('hex')}`;
    const reconnectToken = crypto.randomBytes(12).toString('hex');
    const appearance = sanitizeAppearance(msg.appearance, slotIndex);
    const weapon = sanitizeWeaponId(msg.activeWeapon);

    const player: ServerPlayer = {
      playerId,
      reconnectToken,
      slotIndex,
      ws,
      connected: true,
      isHost: false,
      ready: false,
      appearance,
      activeWeapon: weapon,
      health: 100,
      maxHealth: 100,
      armor: 75,
      maxArmor: 100,
      medkits: 2,
      alive: true,
      kills: 0,
      headshots: 0,
      deaths: 0,
      damageDealt: 0,
      damageReceived: 0,
      enemiesAlerted: 0,
      lastHitAt: 0,
      lastShotCreditAt: 0,
      lastShotId: null,
      lastTransform: createInitialTransform(playerId, slotIndex),
      disconnectTimer: null,
    };

    room.slots[slotIndex] = player;
    room.expiresAt = Date.now() + MEETING_LOBBY_TTL_MS;
    session.meetingCode = cleanCode;
    session.playerId = playerId;

    const snap = buildMeetingSnapshot(room);
    sendJson(ws, {
      type: 'meeting:joined',
      code: cleanCode,
      playerId,
      slotIndex,
      reconnectToken,
      meeting: snap,
    });
    broadcastRoom(
      room,
      {
        type: 'meeting:update',
        meeting: snap,
        notice: `${appearance.displayName} joined the Meeting.`,
      },
      playerId
    );
    return;
  }

  if (msg.type === 'meeting:reconnect') {
    const cleanCode = (msg.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
    const room = meetings.get(cleanCode);
    if (!room) {
      sendJson(ws, {
        type: 'meeting:error',
        errorCode: 'INVALID_CODE',
        message: 'Meeting session expired.',
      });
      return;
    }
    const player = room.slots.find(
      (p) => p && p.playerId === msg.playerId && p.reconnectToken === msg.reconnectToken
    );
    if (!player) {
      sendJson(ws, {
        type: 'meeting:error',
        errorCode: 'INVALID_CODE',
        message: 'Could not resume Meeting slot.',
      });
      return;
    }

    if (player.disconnectTimer) {
      clearTimeout(player.disconnectTimer);
      player.disconnectTimer = null;
    }
    if (player.ws && player.ws !== ws && player.ws.readyState === WebSocket.OPEN) {
      try {
        player.ws.close(4001, 'Superseded by reconnect');
      } catch {
        // ignore
      }
    }
    player.ws = ws;
    player.connected = true;
    session.meetingCode = cleanCode;
    session.playerId = player.playerId;

    if (player.isHost && room.hostMigrationTimer) {
      clearTimeout(room.hostMigrationTimer);
      room.hostMigrationTimer = null;
    }

    const snap = buildMeetingSnapshot(room);
    sendJson(ws, {
      type: 'meeting:joined',
      code: cleanCode,
      playerId: player.playerId,
      slotIndex: player.slotIndex,
      reconnectToken: player.reconnectToken,
      meeting: snap,
    });
    if (room.phase === 'countdown') {
      sendJson(ws, {
        type: 'match:countdown',
        secondsRemaining: Math.max(1, room.countdownSecondsRemaining),
        totalSeconds: 3,
        missionNumber: room.missionNumber,
        meeting: snap,
        spawnPoints: buildSpawnPoints(room),
        serverTime: Date.now(),
      });
    } else if (room.phase === 'playing') {
      sendJson(ws, {
        type: 'match:start',
        meeting: snap,
        spawnPoints: buildSpawnPoints(room, true),
        missionNumber: room.missionNumber,
        matchStartedAt: room.matchStartedAt ?? Date.now(),
        serverTime: Date.now(),
      });
      const liveTransforms: PlayerTransformSync[] = [];
      for (const pSlot of room.slots) {
        if (pSlot) liveTransforms.push(pSlot.lastTransform);
      }
      if (liveTransforms.length > 0) {
        const { enemiesRemaining, enemiesTotal } = getEnemyCounts(room);
        sendJson(ws, {
          type: 'match:syncSnapshot',
          players: liveTransforms,
          serverTime: Date.now(),
          matchElapsedSeconds: getMatchElapsedSeconds(room),
          enemiesRemaining,
          enemiesTotal,
        });
      }
      const enemyBatch: EnemyBatchItem[] = [];
      for (const e of room.enemies.values()) {
        enemyBatch.push(buildCanonicalEnemyBatchItem(e));
      }
      if (enemyBatch.length > 0) {
        sendJson(ws, { type: 'enemy:batch', enemies: enemyBatch });
      }
      for (const pid of room.claimedPickups) {
        sendJson(ws, { type: 'pickup:removed', pickupId: pid, claimedBy: '' });
      }
      for (const pickup of room.pickups.values()) {
        if (!pickup.isStaticWorldSpawn) {
          sendJson(ws, { type: 'pickup:spawned', pickup });
        }
      }
      for (const objId of room.completedObjectives) {
        sendJson(ws, {
          type: 'objective:completed',
          objectiveId: objId,
          completedBy: '',
          scoreAwarded: 0,
          playerScore: 0,
          playerContribution: 0,
          teamScore: room.scoreManager.teamScore,
        });
      }
      for (const [doorId, open] of room.doorStates.entries()) {
        sendJson(ws, {
          type: 'door:state',
          doorId,
          open,
        });
      }
    } else if ((room.phase === 'victory' || room.phase === 'defeat') && room.lastResult) {
      sendJson(ws, {
        type: 'match:ended',
        outcome: room.lastResult.outcome,
        reason: room.lastResult.reason,
        meeting: snap,
        result: room.lastResult,
      });
    }

    broadcastRoom(
      room,
      {
        type: 'meeting:update',
        meeting: snap,
        notice: `${player.appearance.displayName} reconnected.`,
      },
      player.playerId
    );
    return;
  }

  if (msg.type === 'meeting:leave') {
    detachSocketSession(ws, true);
    return;
  }

  // Remaining messages require active Meeting session
  if (!session.meetingCode || !session.playerId) return;
  const room = meetings.get(session.meetingCode);
  if (!room) return;
  const player = room.slots.find((p) => p && p.playerId === session.playerId);
  if (!player) return;
  room.expiresAt = Date.now() + MEETING_LOBBY_TTL_MS;

  switch (msg.type) {
    case 'meeting:ready': {
      if (room.phase !== 'lobby') return;
      player.ready = Boolean(msg.ready);
      broadcastRoom(room, {
        type: 'meeting:update',
        meeting: buildMeetingSnapshot(room),
      });
      break;
    }

    case 'meeting:appearance': {
      player.appearance = sanitizeAppearance(msg.appearance, player.slotIndex);
      if (msg.activeWeapon) {
        player.activeWeapon = sanitizeWeaponId(msg.activeWeapon);
        player.lastTransform.activeWeapon = player.activeWeapon;
      }
      broadcastRoom(room, {
        type: 'meeting:update',
        meeting: buildMeetingSnapshot(room),
      });
      break;
    }

    case 'meeting:start': {
      if (!player.isHost) {
        sendJson(ws, {
          type: 'meeting:error',
          errorCode: 'NOT_HOST',
          message: 'Only the HOST can start the match.',
        });
        return;
      }
      if (room.phase !== 'lobby') return;
      startOrRestartMatch(room, 1);
      break;
    }

    case 'meeting:restart': {
      if (!player.isHost) {
        sendJson(ws, {
          type: 'meeting:error',
          errorCode: 'NOT_HOST',
          message: 'Only the HOST can restart the match.',
        });
        return;
      }
      startOrRestartMatch(room, room.missionNumber);
      break;
    }

    case 'meeting:returnToLobby': {
      if (!player.isHost) {
        sendJson(ws, {
          type: 'meeting:error',
          errorCode: 'NOT_HOST',
          message: 'Only the HOST can return the squad to the Meeting Lobby.',
        });
        return;
      }
      if (room.phase === 'lobby') return;
      returnRoomToLobby(room);
      break;
    }

    case 'match:enemyRegistry': {
      if (!player.isHost || (room.phase !== 'playing' && room.phase !== 'countdown')) return;
      if (room.enemies.size > 0 || !Array.isArray(msg.enemies)) return;
      const validArchetypes = new Set<MpEnemyArchetype>(['rusher', 'soldier', 'heavy', 'scout', 'sniper']);
      for (const entry of msg.enemies.slice(0, 128)) {
        if (!entry || typeof entry.id !== 'string') continue;
        const maxHp = Math.max(20, Math.min(400, Number(entry.maxHealth) || 100));
        const hp = Math.max(0, Math.min(maxHp, Number(entry.health) || maxHp));
        const archetype: MpEnemyArchetype = validArchetypes.has(entry.archetype)
          ? entry.archetype
          : 'soldier';
        room.enemies.set(entry.id, {
          id: entry.id.slice(0, 64),
          archetype,
          weaponId: sanitizeWeaponId(entry.weaponId),
          x: Number.isFinite(entry.x) ? Math.max(-220, Math.min(220, entry.x)) : 0,
          y: Number.isFinite(entry.y) ? Math.max(-40, Math.min(60, entry.y)) : 0,
          z: Number.isFinite(entry.z) ? Math.max(-220, Math.min(220, entry.z)) : 0,
          health: hp,
          maxHealth: maxHp,
          alive: hp > 0,
          latestState: null,
        });
      }
      room.enemiesTotal = room.enemies.size;
      broadcastRoom(room, {
        type: 'meeting:update',
        meeting: buildMeetingSnapshot(room),
      });
      break;
    }

    case 'stats:enemyAlerted': {
      if (!player.isHost || room.phase !== 'playing') return;
      if (typeof msg.enemyId !== 'string' || !msg.enemyId) return;
      if (room.alertedEnemies.has(msg.enemyId)) return;
      room.alertedEnemies.add(msg.enemyId);
      const culprit =
        room.slots.find((p) => p && p.playerId === msg.playerId) ?? player;
      culprit.enemiesAlerted += 1;
      room.scoreManager.recordEnemyAlerted(culprit.playerId);
      break;
    }

    case 'player:state': {
      if (room.phase !== 'playing' || !player.alive) return;
      const st = msg.state;
      if (!st || !Number.isFinite(st.x) || !Number.isFinite(st.y) || !Number.isFinite(st.z)) return;
      const activeWeapon = sanitizeWeaponId(st.activeWeapon);
      player.activeWeapon = activeWeapon;
      player.lastTransform = {
        playerId: player.playerId,
        slotIndex: player.slotIndex,
        x: Math.round(Math.max(-160, Math.min(160, st.x)) * 1000) / 1000,
        y: Math.round(Math.max(-25, Math.min(45, st.y)) * 1000) / 1000,
        z: Math.round(Math.max(-160, Math.min(160, st.z)) * 1000) / 1000,
        yaw: Number.isFinite(st.yaw) ? Math.round(st.yaw * 1000) / 1000 : 0,
        aimPitch: Number.isFinite(st.aimPitch) ? Math.round(st.aimPitch * 1000) / 1000 : 0,
        speedRatio: Math.round(Math.max(0, Math.min(1.5, Number(st.speedRatio) || 0)) * 1000) / 1000,
        walking: Boolean(st.walking),
        sprinting: Boolean(st.sprinting),
        crouching: Boolean(st.crouching),
        prone: Boolean(st.prone),
        aiming: Boolean(st.aiming),
        firing: Boolean(st.firing),
        inCover: Boolean(st.inCover),
        grounded: Boolean(st.grounded),
        verticalVel: Number.isFinite(Number(st.verticalVel))
          ? Math.round(Math.max(-25, Math.min(25, Number(st.verticalVel))) * 100) / 100
          : 0,
        vaulting: Boolean(st.vaulting),
        onZipline: Boolean(st.onZipline),
        reloading: Boolean(st.reloading),
        reloadProgress: Math.max(0, Math.min(1, Number(st.reloadProgress) || 0)),
        switching: Boolean(st.switching),
        switchProgress: Math.max(0, Math.min(1, Number(st.switchProgress) || 0)),
        healing: Boolean(st.healing),
        healProgress: Math.max(0, Math.min(1, Number(st.healProgress) || 0)),
        holstered: Boolean(st.holstered),
        holsterProgress: Math.max(0, Math.min(1, Number(st.holsterProgress) || 0)),
        activeWeapon,
        health: Math.round(player.health),
        armor: Math.round(player.armor),
        alive: player.alive,
        serverTime: Date.now(),
      };
      room.dirtyTransforms = true;
      break;
    }

    case 'player:fire': {
      if (room.phase !== 'playing' || !player.alive) return;
      const fireId =
        typeof msg.fireId === 'string' && msg.fireId.length > 0 ? msg.fireId.slice(0, 64) : undefined;
      if (fireId && !recordDedupId(room, `fire:${player.playerId}:${fireId}`)) return;
      const muzzle = sanitizeVec3(msg.muzzle);
      const endPoint = sanitizeVec3(msg.endPoint);
      if (!muzzle || !endPoint) return;
      const weaponId = sanitizeWeaponId(msg.weaponId);
      broadcastRoom(
        room,
        {
          type: 'player:fired',
          event: {
            fireId,
            playerId: player.playerId,
            weaponId,
            suppressed: Boolean(msg.suppressed),
            muzzle,
            endPoint,
          },
        },
        player.playerId
      );
      break;
    }

    case 'enemy:hit': {
      if (room.phase !== 'playing' || !player.alive) return;
      if (typeof msg.enemyId !== 'string') return;
      const enemy = room.enemies.get(msg.enemyId);
      if (!enemy || !enemy.alive) return;

      const shotId =
        typeof msg.shotId === 'string' && msg.shotId.length > 0 ? msg.shotId.slice(0, 64) : null;
      if (shotId && !recordDedupId(room, `hit:${player.playerId}:${shotId}:${enemy.id}`)) {
        return;
      }

      const weaponId = sanitizeWeaponId(msg.weaponId);
      const spec = WEAPON_BALANCE[weaponId];
      const now = Date.now();
      const minShotIntervalMs = (1000 / spec.fireRate) * 0.62;
      const isSameMultiPelletShot = Boolean(shotId && player.lastShotId === shotId);
      if (!isSameMultiPelletShot && now - player.lastShotCreditAt < minShotIntervalMs) return;
      if (!isSameMultiPelletShot) {
        player.lastShotCreditAt = now;
        player.lastShotId = shotId;
      }

      const distance = Math.max(0, Math.min(260, Number(msg.distance) || 20));
      const isHeadshot = Boolean(msg.isHeadshot);
      const hitPart: 'head' | 'body' | 'limb' | 'heavy' | 'explosion' =
        msg.hitPart === 'head' || isHeadshot
          ? 'head'
          : msg.hitPart === 'limb'
            ? 'limb'
            : msg.hitPart === 'heavy' || weaponId === 'dmr' || weaponId === 'shotgun'
              ? 'heavy'
              : 'body';
      const dmg = computeServerWeaponDamage(weaponId, distance, isHeadshot, hitPart);
      const prevHp = enemy.health;
      enemy.health = Math.max(0, enemy.health - dmg);
      const actualDealt = Math.round(prevHp - enemy.health);
      player.damageDealt += actualDealt;
      room.scoreManager.recordEnemyDamage(enemy.id, player.playerId, actualDealt);

      if (enemy.health <= 0 && enemy.alive) {
        enemy.alive = false;
        syncServerEnemyLatestState(enemy);
        player.kills += 1;
        if (isHeadshot) player.headshots += 1;

        const isSilent = Boolean(msg.suppressed);
        const isUndetected = !room.alertedEnemies.has(enemy.id) && (msg.wasUndetected ?? true);
        const fullAlertTriggered = room.alertedEnemies.size >= 3;
        const resolution = room.scoreManager.recordEnemyKill({
          enemyId: enemy.id,
          enemyMaxHealth: enemy.maxHealth,
          killerId: player.playerId,
          archetype: enemy.archetype,
          weaponId,
          distance,
          isHeadshot,
          isSilent,
          isUndetected,
          fullAlertTriggered,
          matchTimeSeconds: getMatchElapsedSeconds(room),
        });
        const killerScoreObj = room.scoreManager.getPlayer(player.playerId);
        const droppedLoot = generateServerEnemyDropLoot(room, enemy);

        const { enemiesRemaining, enemiesTotal } = getEnemyCounts(room);
        broadcastRoom(room, {
          type: 'enemy:killed',
          enemyId: enemy.id,
          enemyArchetype: enemy.archetype,
          killerId: player.playerId,
          killerName: player.appearance.displayName,
          isHeadshot,
          scoreAwarded: resolution.kill.totalPoints,
          killTags: resolution.kill.tags,
          killerScore: resolution.killerScore,
          killerKills: player.kills,
          killerHeadshots: player.headshots,
          killerStealthKills: killerScoreObj?.stealthKills ?? 0,
          assists: resolution.assists.map((a) => {
            const p = room.scoreManager.getPlayer(a.playerId);
            return {
              playerId: a.playerId,
              displayName: p?.displayName ?? 'ALLY',
              assistScore: a.points,
              totalAssists: p?.assists ?? 1,
              totalScore: p?.totalScore ?? a.points,
            };
          }),
          teamScore: resolution.teamScore,
          enemiesRemaining,
          enemiesTotal,
          droppedLoot,
        });
        if (room.enemies.size > 0 && enemiesRemaining === 0) {
          finalizeMatch(room, 'victory', 'All hostile forces eliminated');
        }
      } else {
        syncServerEnemyLatestState(enemy);
        const { enemiesRemaining, enemiesTotal } = getEnemyCounts(room);
        broadcastRoom(room, {
          type: 'enemy:damaged',
          enemyId: enemy.id,
          attackerId: player.playerId,
          damage: actualDealt,
          health: Math.round(enemy.health),
          maxHealth: enemy.maxHealth,
          isHeadshot,
          hitPart: hitPart === 'body' && actualDealt >= 35 ? 'heavy' : hitPart,
          hitDirX: Math.max(-1, Math.min(1, Number(msg.hitDirX) || 0)),
          enemiesRemaining,
          enemiesTotal,
        });
      }
      break;
    }

    case 'enemy:fragHits': {
      if (room.phase !== 'playing' || !player.alive) return;
      if (!Array.isArray(msg.hits)) return;
      const fragId =
        typeof msg.fragId === 'string' && msg.fragId.length > 0 ? msg.fragId.slice(0, 64) : null;
      if (fragId && !recordDedupId(room, `frag:${player.playerId}:${fragId}`)) {
        return;
      }
      for (const h of msg.hits.slice(0, 16)) {
        if (!h || typeof h.enemyId !== 'string') continue;
        const enemy = room.enemies.get(h.enemyId);
        if (!enemy || !enemy.alive) continue;
        const d = Math.max(0, Math.min(9.5, Number(h.distance) || 9.5));
        const falloff = Math.pow(Math.max(0, 1 - d / 9.0), 1.25);
        const dmg = Math.round(128 * falloff);
        if (dmg < 4) continue;
        const prevHp = enemy.health;
        enemy.health = Math.max(0, enemy.health - dmg);
        const actualDealt = Math.round(prevHp - enemy.health);
        player.damageDealt += actualDealt;
        room.scoreManager.recordEnemyDamage(enemy.id, player.playerId, actualDealt);

        if (enemy.health <= 0 && enemy.alive) {
          enemy.alive = false;
          syncServerEnemyLatestState(enemy);
          player.kills += 1;
          const resolution = room.scoreManager.recordEnemyKill({
            enemyId: enemy.id,
            enemyMaxHealth: enemy.maxHealth,
            killerId: player.playerId,
            archetype: enemy.archetype,
            weaponId: 'carbine',
            distance: 10,
            isHeadshot: false,
            isSilent: false,
            isUndetected: !room.alertedEnemies.has(enemy.id),
            fullAlertTriggered: room.alertedEnemies.size >= 3,
            matchTimeSeconds: getMatchElapsedSeconds(room),
          });
          const killerScoreObj = room.scoreManager.getPlayer(player.playerId);
          const droppedLoot = generateServerEnemyDropLoot(room, enemy);
          const { enemiesRemaining, enemiesTotal } = getEnemyCounts(room);
          broadcastRoom(room, {
            type: 'enemy:killed',
            enemyId: enemy.id,
            enemyArchetype: enemy.archetype,
            killerId: player.playerId,
            killerName: player.appearance.displayName,
            isHeadshot: false,
            scoreAwarded: resolution.kill.totalPoints,
            killTags: resolution.kill.tags,
            killerScore: resolution.killerScore,
            killerKills: player.kills,
            killerHeadshots: player.headshots,
            killerStealthKills: killerScoreObj?.stealthKills ?? 0,
            assists: resolution.assists.map((a) => {
              const p = room.scoreManager.getPlayer(a.playerId);
              return {
                playerId: a.playerId,
                displayName: p?.displayName ?? 'ALLY',
                assistScore: a.points,
                totalAssists: p?.assists ?? 1,
                totalScore: p?.totalScore ?? a.points,
              };
            }),
            teamScore: resolution.teamScore,
            enemiesRemaining,
            enemiesTotal,
            droppedLoot,
          });
          if (room.enemies.size > 0 && enemiesRemaining === 0) {
            finalizeMatch(room, 'victory', 'All hostile forces eliminated');
            break;
          }
        } else {
          syncServerEnemyLatestState(enemy);
          const { enemiesRemaining, enemiesTotal } = getEnemyCounts(room);
          broadcastRoom(room, {
            type: 'enemy:damaged',
            enemyId: enemy.id,
            attackerId: player.playerId,
            damage: actualDealt,
            health: Math.round(enemy.health),
            maxHealth: enemy.maxHealth,
            isHeadshot: false,
            hitPart: 'explosion',
            hitDirX: 0,
            enemiesRemaining,
            enemiesTotal,
          });
        }
      }
      break;
    }

    case 'enemy:batch': {
      if (!player.isHost || room.phase !== 'playing' || !Array.isArray(msg.enemies)) return;
      const sanitized: EnemyBatchItem[] = [];
      for (const item of msg.enemies.slice(0, 128)) {
        if (!item || typeof item.id !== 'string') continue;
        if (!Number.isFinite(item.x) || !Number.isFinite(item.y) || !Number.isFinite(item.z)) continue;
        const srv = room.enemies.get(item.id);
        if (!srv) continue;
        const clamped: EnemyBatchItem = {
          ...item,
          x: Math.max(-220, Math.min(220, item.x)),
          y: Math.max(-40, Math.min(60, item.y)),
          z: Math.max(-220, Math.min(220, item.z)),
          yaw: Number.isFinite(item.yaw) ? item.yaw : 0,
          pitchAim: Number.isFinite(item.pitchAim) ? item.pitchAim : 0,
          headYaw: Number.isFinite(item.headYaw) ? item.headYaw : 0,
          health: srv.alive ? srv.health : 0,
          maxHealth: srv.maxHealth,
          state: srv.alive ? item.state : 'DEAD',
          tacticalState: srv.alive ? item.tacticalState : 'DEAD',
        };
        srv.latestState = clamped;
        sanitized.push(clamped);
      }
      if (sanitized.length > 0) {
        broadcastRoom(room, { type: 'enemy:batch', enemies: sanitized }, player.playerId);
      }
      break;
    }

    case 'enemy:fireEvents': {
      if (!player.isHost || room.phase !== 'playing' || !Array.isArray(msg.events)) return;
      const validEvents: EnemyFireBroadcast[] = [];
      for (const ev of msg.events.slice(0, 24)) {
        if (!ev) continue;
        const eventId =
          typeof ev.eventId === 'string' && ev.eventId.length > 0
            ? ev.eventId.slice(0, 64)
            : undefined;
        if (eventId && !recordDedupId(room, `efire:${eventId}`)) continue;
        const muzzlePos = sanitizeVec3(ev.muzzlePos);
        const targetPos = sanitizeVec3(ev.targetPos);
        if (!muzzlePos || !targetPos) continue;
        const clampedDmg = Math.max(1, Math.min(56, Math.round(Number(ev.damage) || 16)));
        const cleanEv: EnemyFireBroadcast = {
          eventId,
          weaponId: sanitizeWeaponId(ev.weaponId),
          targetPlayerId: typeof ev.targetPlayerId === 'string' ? ev.targetPlayerId : null,
          muzzlePos,
          targetPos,
          hitPlayer: Boolean(ev.hitPlayer),
          damage: clampedDmg,
        };
        validEvents.push(cleanEv);
        if (cleanEv.hitPlayer && cleanEv.targetPlayerId) {
          const targetPlayer = room.slots.find((p) => p && p.playerId === cleanEv.targetPlayerId);
          if (targetPlayer && targetPlayer.connected && targetPlayer.alive) {
            applyDamageToServerPlayer(room, targetPlayer, clampedDmg, 'Eliminated by hostile forces');
          }
        }
      }
      if (validEvents.length > 0) {
        broadcastRoom(room, { type: 'enemy:fireEvents', events: validEvents }, player.playerId);
      }
      break;
    }

    case 'grenade:throw': {
      if (room.phase !== 'playing' || !player.alive || !msg.event) return;
      const rawEv = msg.event;
      if (typeof rawEv.id !== 'string' || !rawEv.id) return;
      const gid = rawEv.id.slice(0, 64);
      if (!recordDedupId(room, `grenade:${gid}`)) return;
      const gType =
        rawEv.type === 'frag' || rawEv.type === 'smoke' || rawEv.type === 'flash'
          ? rawEv.type
          : null;
      const origin = sanitizeVec3(rawEv.origin);
      const velocity = sanitizeVec3(rawEv.velocity, -60, 60);
      if (!gType || !origin || !velocity) return;
      const ev = {
        id: gid,
        ownerId: player.playerId,
        type: gType,
        origin,
        velocity,
        fuseSeconds: Math.max(0.4, Math.min(8, Number(rawEv.fuseSeconds) || 2.5)),
      };
      broadcastRoom(room, { type: 'grenade:thrown', event: ev }, player.playerId);
      break;
    }

    case 'pickup:spawnDropped': {
      if (room.phase !== 'playing' || !player.alive || !msg.pickup) return;
      const raw = msg.pickup;
      if (typeof raw.id !== 'string' || !raw.id.startsWith('wp_drop_')) return;
      const pid = raw.id.slice(0, 80);
      if (room.pickups.has(pid) || room.claimedPickups.has(pid)) return;
      if (!Number.isFinite(raw.x) || !Number.isFinite(raw.y) || !Number.isFinite(raw.z)) return;
      const dropDist = Math.hypot(player.lastTransform.x - raw.x, player.lastTransform.z - raw.z);
      if (dropDist > 8.5) return;

      const sanitized: PickupDropSpec = {
        id: pid,
        kind: 'weapon',
        category: 'weapons',
        weaponId: sanitizeWeaponId(raw.weaponId),
        attachments: Array.isArray(raw.attachments)
          ? raw.attachments.filter((a): a is AttachmentId => VALID_ATTACHMENTS.has(a)).slice(0, 6)
          : [],
        x: Math.max(-155, Math.min(155, Number(raw.x.toFixed(2)))),
        y: Math.max(-20, Math.min(40, Number(raw.y.toFixed(2)))),
        z: Math.max(-155, Math.min(155, Number(raw.z.toFixed(2)))),
        amount: 1,
      };
      room.pickups.set(pid, sanitized);
      broadcastRoom(room, { type: 'pickup:spawned', pickup: sanitized }, player.playerId);
      break;
    }

    case 'pickup:claim': {
      if (room.phase !== 'playing' || !player.alive || typeof msg.pickupId !== 'string') return;
      const pid = msg.pickupId.slice(0, 80);
      const entry = room.pickups.get(pid);
      if (room.claimedPickups.has(pid) || !entry) {
        sendJson(ws, {
          type: 'pickup:claimResult',
          pickupId: pid,
          granted: false,
          claimedBy: null,
        });
        return;
      }

      // Server-authoritative proximity check against player's synced transform
      const horizDist = Math.hypot(player.lastTransform.x - entry.x, player.lastTransform.z - entry.z);
      const vertDist = Math.abs(player.lastTransform.y - entry.y);
      if (horizDist > 7.5 || vertDist > 4.8) {
        sendJson(ws, {
          type: 'pickup:claimResult',
          pickupId: pid,
          granted: false,
          claimedBy: null,
        });
        return;
      }

      // Dedicated Health Room PLUS (+) station: never consume if player is already full health
      if (entry.kind === 'health_plus') {
        if (player.health >= player.maxHealth) {
          sendJson(ws, {
            type: 'pickup:claimResult',
            pickupId: pid,
            granted: false,
            claimedBy: null,
          });
          return;
        }
        room.claimedPickups.add(pid);
        room.pickups.delete(pid);
        player.health = Math.min(player.maxHealth, player.health + Math.max(10, entry.amount));
        player.lastTransform.health = Math.round(player.health);
        sendJson(ws, {
          type: 'pickup:claimResult',
          pickupId: pid,
          granted: true,
          claimedBy: player.playerId,
        });
        broadcastRoom(
          room,
          { type: 'pickup:removed', pickupId: pid, claimedBy: player.playerId },
          player.playerId
        );
        broadcastRoom(room, {
          type: 'player:vitals',
          playerId: player.playerId,
          health: Math.round(player.health),
          armor: Math.round(player.armor),
          alive: player.alive,
        });
        return;
      }

      room.claimedPickups.add(pid);
      room.pickups.delete(pid);

      if (entry.kind === 'medkit') {
        player.medkits = Math.min(5, player.medkits + Math.max(1, entry.amount));
      } else if (entry.kind === 'armor') {
        player.armor = Math.min(player.maxArmor, player.armor + Math.max(10, entry.amount));
        player.lastTransform.armor = Math.round(player.armor);
        broadcastRoom(room, {
          type: 'player:vitals',
          playerId: player.playerId,
          health: Math.round(player.health),
          armor: Math.round(player.armor),
          alive: player.alive,
        });
      }

      sendJson(ws, {
        type: 'pickup:claimResult',
        pickupId: pid,
        granted: true,
        claimedBy: player.playerId,
      });
      broadcastRoom(room, { type: 'pickup:removed', pickupId: pid, claimedBy: player.playerId }, player.playerId);
      break;
    }

    case 'player:heal': {
      if (room.phase !== 'playing' || !player.alive) return;
      if (player.medkits <= 0 || player.health >= player.maxHealth) return;
      player.medkits = Math.max(0, player.medkits - 1);
      player.health = Math.min(player.maxHealth, player.health + 50);
      player.lastTransform.health = Math.round(player.health);
      broadcastRoom(room, {
        type: 'player:vitals',
        playerId: player.playerId,
        health: Math.round(player.health),
        armor: Math.round(player.armor),
        alive: player.alive,
      });
      break;
    }

    case 'player:selfDamage': {
      if (room.phase !== 'playing' || !player.alive) return;
      const dmg = Math.max(0, Math.min(130, Number(msg.damage) || 0));
      applyDamageToServerPlayer(
        room,
        player,
        dmg,
        typeof msg.reason === 'string' ? msg.reason.slice(0, 64) : 'Eliminated by fragmentation blast'
      );
      break;
    }

    case 'objective:complete': {
      if (room.phase !== 'playing' || !player.alive || typeof msg.objectiveId !== 'string') return;
      const objId = msg.objectiveId.slice(0, 48);
      if (room.completedObjectives.has(objId)) return;
      room.completedObjectives.add(objId);
      const contrib = room.scoreManager.recordObjectiveContribution(player.playerId, objId);
      const pScore = room.scoreManager.getPlayer(player.playerId);
      broadcastRoom(room, {
        type: 'objective:completed',
        objectiveId: objId,
        objectiveTitle:
          typeof msg.objectiveTitle === 'string' ? msg.objectiveTitle.slice(0, 64) : undefined,
        completedBy: player.playerId,
        completedByName: player.appearance.displayName,
        scoreAwarded: contrib.points,
        playerScore: contrib.playerScore,
        playerContribution: pScore?.objectiveContribution ?? 1,
        teamScore: contrib.teamScore,
      });
      break;
    }

    case 'door:toggle': {
      if (room.phase !== 'playing' || !player.alive || typeof msg.doorId !== 'string') return;
      const doorId = msg.doorId.slice(0, 64).trim();
      if (!doorId) return;
      const open = Boolean(msg.open);
      room.doorStates.set(doorId, open);
      broadcastRoom(
        room,
        {
          type: 'door:state',
          doorId,
          open,
          toggledBy: player.playerId,
        },
        player.playerId
      );
      break;
    }
  }
}

async function startServer() {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, activeMeetings: meetings.size });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true, maxPayload: 128 * 1024 });

  server.on('upgrade', (req, socket, head) => {
    try {
      const parsed = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      if (parsed.pathname === '/ws') {
        wss.handleUpgrade(req, socket, head, (ws) => {
          wss.emit('connection', ws, req);
        });
      } else {
        socket.destroy();
      }
    } catch {
      socket.destroy();
    }
  });

  wss.on('connection', (ws) => {
    socketSessions.set(ws, {
      meetingCode: null,
      playerId: null,
      alivePing: true,
    });

    ws.on('pong', () => {
      const s = socketSessions.get(ws);
      if (s) s.alivePing = true;
    });

    ws.on('message', (rawData) => {
      try {
        const text = typeof rawData === 'string' ? rawData : rawData.toString('utf8');
        const msg = JSON.parse(text) as ClientToServerMessage;
        handleClientMessage(ws, msg);
      } catch {
        sendJson(ws, {
          type: 'meeting:error',
          errorCode: 'BAD_REQUEST',
          message: 'Malformed multiplayer message.',
        });
      }
    });

    ws.on('close', () => {
      detachSocketSession(ws, false);
    });

    ws.on('error', () => {
      detachSocketSession(ws, false);
    });
  });

  // 20Hz batched transform + synchronized match clock & enemy counter broadcast
  setInterval(() => {
    const now = Date.now();
    for (const room of meetings.values()) {
      if (room.phase !== 'playing') continue;
      const heartbeatDue = now - room.lastSnapshotBroadcastAt >= 450;
      if (!room.dirtyTransforms && !heartbeatDue) continue;
      room.dirtyTransforms = false;
      room.lastSnapshotBroadcastAt = now;
      const players: PlayerTransformSync[] = [];
      for (const p of room.slots) {
        if (p && p.connected) {
          players.push(p.lastTransform);
        }
      }
      const { enemiesRemaining, enemiesTotal } = getEnemyCounts(room);
      if (players.length > 0) {
        broadcastRoom(room, {
          type: 'match:syncSnapshot',
          players,
          serverTime: now,
          matchElapsedSeconds: getMatchElapsedSeconds(room),
          enemiesRemaining,
          enemiesTotal,
        });
      }
    }
  }, 50);

  // Heartbeat keepalive & expired Meeting garbage collector
  setInterval(() => {
    const now = Date.now();
    for (const ws of wss.clients) {
      const s = socketSessions.get(ws);
      if (!s) continue;
      if (!s.alivePing) {
        ws.terminate();
        continue;
      }
      s.alivePing = false;
      try {
        ws.ping();
      } catch {
        // ignore
      }
    }

    for (const [code, room] of meetings.entries()) {
      if (now > room.expiresAt || room.slots.every((p) => p === null)) {
        clearCountdownTimer(room);
        if (room.hostMigrationTimer) clearTimeout(room.hostMigrationTimer);
        meetings.delete(code);
      }
    }
  }, 20000);

  const distDir = path.resolve(process.cwd(), 'dist');
  const hasDist = fs.existsSync(path.join(distDir, 'index.html'));
  const isDevLifecycle =
    process.env.npm_lifecycle_event === 'dev' ||
    process.execArgv.some((arg) => arg.includes('tsx')) ||
    process.argv.some((arg) => arg.includes('tsx'));
  const useViteDev = (isDevLifecycle && process.env.NODE_ENV !== 'production') || !hasDist;

  if (useViteDev) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Operation Iron Ridge server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup failure:', err);
  process.exit(1);
});
