import type { PlayerAppearance } from './characterPresets';
import type {
  ClientToServerMessage,
  EnemyBatchItem,
  EnemyFireBroadcast,
  EnemyInitEntry,
  GrenadeThrowNetEvent,
  MatchResultSummary,
  MeetingSnapshot,
  MpEnemyArchetype,
  MpWeaponId,
  PickupDropSpec,
  PlayerTransformSync,
  RemoteFireBroadcast,
  ServerToClientMessage,
} from './multiplayerTypes';
import type { KillTag } from './scoreSystem';

export interface SavedMeetingSession {
  code: string;
  playerId: string;
  reconnectToken: string;
}

export interface MultiplayerCallbacks {
  onConnectionChange?: (connected: boolean, reconnecting: boolean) => void;
  onMeetingJoined?: (data: {
    code: string;
    playerId: string;
    slotIndex: 0 | 1 | 2 | 3;
    meeting: MeetingSnapshot;
  }) => void;
  onMeetingUpdate?: (meeting: MeetingSnapshot, notice?: string) => void;
  onReturnedToLobby?: (meeting: MeetingSnapshot, notice?: string) => void;
  onMeetingError?: (errorCode: string, message: string) => void;
  onHostMigrated?: (newHostId: string, newHostName: string, meeting: MeetingSnapshot) => void;
  onMatchCountdown?: (data: {
    secondsRemaining: number;
    totalSeconds: number;
    missionNumber: number;
    meeting: MeetingSnapshot;
    spawnPoints: { playerId: string; slotIndex: number; x: number; z: number; yaw: number }[];
    serverTime: number;
  }) => void;
  onMatchStart?: (data: {
    meeting: MeetingSnapshot;
    spawnPoints: { playerId: string; slotIndex: number; x: number; z: number; yaw: number }[];
    missionNumber: number;
    matchStartedAt: number;
    serverTime: number;
  }) => void;
  onSyncSnapshot?: (
    players: PlayerTransformSync[],
    serverTime: number,
    matchElapsedSeconds: number,
    enemiesRemaining: number,
    enemiesTotal: number
  ) => void;
  onPlayerFired?: (ev: RemoteFireBroadcast) => void;
  onEnemyDamaged?: (data: {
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
  }) => void;
  onEnemyKilled?: (data: {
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
  }) => void;
  onEnemyBatch?: (enemies: EnemyBatchItem[]) => void;
  onEnemyFireEvents?: (events: EnemyFireBroadcast[]) => void;
  onGrenadeThrown?: (ev: GrenadeThrowNetEvent) => void;
  onPickupSpawned?: (pickup: PickupDropSpec) => void;
  onPickupClaimResult?: (data: { pickupId: string; granted: boolean; claimedBy: string | null }) => void;
  onPickupRemoved?: (data: { pickupId: string; claimedBy: string }) => void;
  onPlayerVitals?: (data: {
    playerId: string;
    health: number;
    armor: number;
    alive: boolean;
    damage?: number;
    reason?: string;
    deaths?: number;
    survivalSeconds?: number;
  }) => void;
  onObjectiveCompleted?: (data: {
    objectiveId: string;
    objectiveTitle?: string;
    completedBy: string;
    completedByName?: string;
    scoreAwarded: number;
    playerScore: number;
    playerContribution: number;
    teamScore: number;
  }) => void;
  onDoorState?: (data: { doorId: string; open: boolean; toggledBy?: string }) => void;
  onMatchEnded?: (data: {
    outcome: 'victory' | 'defeat';
    reason: string;
    meeting: MeetingSnapshot;
    result: MatchResultSummary;
  }) => void;
}

const SESSION_STORAGE_KEY = 'iron_ridge_mp_session_v1';

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private callbacks: MultiplayerCallbacks = {};
  private manualClose = false;
  private reconnectTimer: number | null = null;
  private pingTimer: number | null = null;
  private reconnectAttempts = 0;
  private opSeq = 0;

  public connected = false;
  public reconnecting = false;
  public code: string | null = null;
  public playerId: string | null = null;
  public slotIndex: 0 | 1 | 2 | 3 = 0;
  public reconnectToken: string | null = null;
  public meeting: MeetingSnapshot | null = null;

  public get isHost(): boolean {
    return Boolean(this.playerId && this.meeting && this.meeting.hostId === this.playerId);
  }

  public setCallbacks(cb: MultiplayerCallbacks) {
    this.callbacks = cb;
  }

  private getWsUrl(): string {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}/ws`;
  }

  public connect(): Promise<void> {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      return Promise.resolve();
    }
    if (this.ws && this.ws.readyState === WebSocket.CONNECTING) {
      return new Promise((resolve, reject) => {
        const ws = this.ws!;
        const onOpen = () => {
          cleanup();
          resolve();
        };
        const onErr = () => {
          cleanup();
          reject(new Error('Could not connect to Meeting server.'));
        };
        const cleanup = () => {
          ws.removeEventListener('open', onOpen);
          ws.removeEventListener('error', onErr);
        };
        ws.addEventListener('open', onOpen);
        ws.addEventListener('error', onErr);
      });
    }

    this.manualClose = false;
    return new Promise((resolve, reject) => {
      let settled = false;
      const ws = new WebSocket(this.getWsUrl());
      this.ws = ws;

      ws.onopen = () => {
        this.connected = true;
        this.reconnecting = false;
        this.reconnectAttempts = 0;
        this.callbacks.onConnectionChange?.(true, false);
        this.startPingLoop();

        if (this.code && this.playerId && this.reconnectToken) {
          this.send({
            type: 'meeting:reconnect',
            code: this.code,
            playerId: this.playerId,
            reconnectToken: this.reconnectToken,
          });
        }
        if (!settled) {
          settled = true;
          resolve();
        }
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as ServerToClientMessage;
          this.handleMessage(msg);
        } catch {
          // Ignore malformed packet
        }
      };

      ws.onerror = () => {
        if (!settled) {
          settled = true;
          reject(new Error('Network connection failed. Check your connection and try again.'));
        }
      };

      ws.onclose = () => {
        const wasOpen = this.connected;
        this.connected = false;
        this.stopPingLoop();
        if (this.ws === ws) {
          this.ws = null;
        }
        if (!settled) {
          settled = true;
          reject(new Error('Connection closed.'));
        }
        if (!this.manualClose && this.code && this.playerId && this.reconnectToken) {
          this.reconnecting = true;
          this.callbacks.onConnectionChange?.(false, true);
          this.scheduleReconnect();
        } else {
          this.reconnecting = false;
          this.callbacks.onConnectionChange?.(false, false);
          if (wasOpen && !this.manualClose) {
            this.callbacks.onMeetingError?.('DISCONNECTED', 'Connection lost.');
          }
        }
      };
    });
  }

  private scheduleReconnect() {
    if (this.reconnectTimer !== null || this.manualClose) return;
    if (this.reconnectAttempts >= 12) {
      this.reconnecting = false;
      this.callbacks.onConnectionChange?.(false, false);
      this.callbacks.onMeetingError?.('DISCONNECTED', 'Unable to reconnect to Meeting.');
      return;
    }
    const delay = Math.min(4500, 600 * Math.pow(1.45, this.reconnectAttempts));
    this.reconnectAttempts++;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      if (this.manualClose || !this.code) return;
      this.connect().catch(() => {
        if (!this.manualClose && this.code) {
          this.scheduleReconnect();
        }
      });
    }, delay);
  }

  private startPingLoop() {
    this.stopPingLoop();
    this.pingTimer = window.setInterval(() => {
      this.send({ type: 'ping', ts: Date.now() });
    }, 10000);
  }

  private stopPingLoop() {
    if (this.pingTimer !== null) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  public send(msg: ClientToServerMessage) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    try {
      this.ws.send(JSON.stringify(msg));
    } catch {
      // Ignore send failure during reconnect
    }
  }

  private saveSession() {
    if (this.code && this.playerId && this.reconnectToken) {
      try {
        sessionStorage.setItem(
          SESSION_STORAGE_KEY,
          JSON.stringify({
            code: this.code,
            playerId: this.playerId,
            reconnectToken: this.reconnectToken,
          } satisfies SavedMeetingSession)
        );
      } catch {
        // Ignore storage error
      }
    }
  }

  public clearSession() {
    this.code = null;
    this.playerId = null;
    this.reconnectToken = null;
    this.meeting = null;
    try {
      sessionStorage.removeItem(SESSION_STORAGE_KEY);
    } catch {
      // Ignore
    }
  }

  public getSavedSession(): SavedMeetingSession | null {
    try {
      const raw = sessionStorage.getItem(SESSION_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as SavedMeetingSession;
      if (parsed && parsed.code && parsed.playerId && parsed.reconnectToken) {
        return parsed;
      }
    } catch {
      // Ignore
    }
    return null;
  }

  public async createMeeting(appearance: PlayerAppearance, activeWeapon: MpWeaponId = 'carbine') {
    await this.connect();
    this.send({ type: 'meeting:create', appearance, activeWeapon });
  }

  public async joinMeeting(
    code: string,
    appearance: PlayerAppearance,
    activeWeapon: MpWeaponId = 'carbine'
  ) {
    await this.connect();
    this.send({ type: 'meeting:join', code: code.trim().toUpperCase(), appearance, activeWeapon });
  }

  public async resumeSavedSession(saved: SavedMeetingSession) {
    this.code = saved.code;
    this.playerId = saved.playerId;
    this.reconnectToken = saved.reconnectToken;
    await this.connect();
  }

  public leaveMeeting() {
    this.manualClose = true;
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.stopPingLoop();
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.send({ type: 'meeting:leave' });
    }
    try {
      this.ws?.close(1000, 'Left Meeting');
    } catch {
      // Ignore
    }
    this.ws = null;
    this.connected = false;
    this.reconnecting = false;
    this.clearSession();
    this.callbacks.onConnectionChange?.(false, false);
  }

  public setReady(ready: boolean) {
    this.send({ type: 'meeting:ready', ready });
  }

  public updateAppearance(appearance: PlayerAppearance, activeWeapon?: MpWeaponId) {
    this.send({ type: 'meeting:appearance', appearance, activeWeapon });
  }

  public startGame() {
    this.send({ type: 'meeting:start' });
  }

  public restartOrAdvanceMatch() {
    this.send({ type: 'meeting:restart' });
  }

  public returnToLobby() {
    this.send({ type: 'meeting:returnToLobby' });
  }

  public registerEnemies(enemies: EnemyInitEntry[]) {
    this.send({ type: 'match:enemyRegistry', enemies });
  }

  public sendEnemyAlerted(enemyId: string, playerId: string) {
    this.send({ type: 'stats:enemyAlerted', enemyId, playerId });
  }

  public sendPlayerState(state: Omit<PlayerTransformSync, 'playerId' | 'slotIndex' | 'serverTime'>) {
    this.send({ type: 'player:state', state });
  }

  public nextOperationId(prefix = 'op'): string {
    this.opSeq += 1;
    return `${prefix}_${this.playerId || 'local'}_${this.opSeq}`;
  }

  public sendPlayerFire(
    weaponId: MpWeaponId,
    suppressed: boolean,
    muzzle: { x: number; y: number; z: number },
    endPoint: { x: number; y: number; z: number },
    fireId?: string
  ) {
    this.send({
      type: 'player:fire',
      fireId: fireId || this.nextOperationId('fire'),
      weaponId,
      suppressed,
      muzzle,
      endPoint,
    });
  }

  public sendEnemyHit(
    enemyId: string,
    weaponId: MpWeaponId,
    isHeadshot: boolean,
    distance: number,
    hitDirX: number,
    suppressed = false,
    wasUndetected = false,
    hitPart: 'head' | 'body' | 'limb' | 'heavy' | 'explosion' = isHeadshot ? 'head' : 'body',
    shotId?: string
  ) {
    this.send({
      type: 'enemy:hit',
      shotId: shotId || this.nextOperationId('shot'),
      enemyId,
      weaponId,
      isHeadshot,
      hitPart,
      distance,
      hitDirX,
      suppressed,
      wasUndetected,
    });
  }

  public sendFragEnemyHits(hits: { enemyId: string; distance: number }[], fragId?: string) {
    if (hits.length === 0) return;
    this.send({
      type: 'enemy:fragHits',
      fragId: fragId || this.nextOperationId('frag'),
      hits,
    });
  }

  public sendEnemyBatch(enemies: EnemyBatchItem[]) {
    if (enemies.length === 0) return;
    this.send({ type: 'enemy:batch', enemies });
  }

  public sendEnemyFireEvents(events: EnemyFireBroadcast[]) {
    if (events.length === 0) return;
    this.send({
      type: 'enemy:fireEvents',
      events: events.map((ev) => (ev.eventId ? ev : { ...ev, eventId: this.nextOperationId('efire') })),
    });
  }

  public sendGrenadeThrow(event: GrenadeThrowNetEvent) {
    this.send({ type: 'grenade:throw', event });
  }

  public sendClaimPickup(pickupId: string) {
    this.send({ type: 'pickup:claim', pickupId });
  }

  public sendSpawnDroppedPickup(pickup: PickupDropSpec) {
    this.send({ type: 'pickup:spawnDropped', pickup });
  }

  public sendHeal(amount = 50) {
    this.send({ type: 'player:heal', amount });
  }

  public sendSelfDamage(damage: number, reason?: string) {
    this.send({ type: 'player:selfDamage', damage, reason });
  }

  public sendCompleteObjective(objectiveId: string, objectiveTitle?: string) {
    this.send({ type: 'objective:complete', objectiveId, objectiveTitle });
  }

  public sendDoorToggle(doorId: string, open: boolean) {
    this.send({ type: 'door:toggle', doorId, open });
  }

  private handleMessage(msg: ServerToClientMessage) {
    switch (msg.type) {
      case 'pong':
        break;
      case 'meeting:joined':
        this.code = msg.code;
        this.playerId = msg.playerId;
        this.slotIndex = msg.slotIndex;
        this.reconnectToken = msg.reconnectToken;
        this.meeting = msg.meeting;
        this.saveSession();
        this.callbacks.onMeetingJoined?.(msg);
        break;
      case 'meeting:error': {
        const lowerMsg = (msg.message || '').toLowerCase();
        if (
          msg.errorCode === 'INVALID_CODE' &&
          (!this.meeting || lowerMsg.includes('expired') || lowerMsg.includes('resume'))
        ) {
          if (this.reconnectTimer !== null) {
            clearTimeout(this.reconnectTimer);
            this.reconnectTimer = null;
          }
          this.reconnecting = false;
          this.clearSession();
          this.callbacks.onConnectionChange?.(this.connected, false);
        }
        this.callbacks.onMeetingError?.(msg.errorCode, msg.message);
        break;
      }
      case 'meeting:update':
        this.meeting = msg.meeting;
        this.callbacks.onMeetingUpdate?.(msg.meeting, msg.notice);
        break;
      case 'meeting:returnedToLobby':
        this.meeting = msg.meeting;
        this.callbacks.onReturnedToLobby?.(msg.meeting, msg.notice);
        break;
      case 'meeting:hostMigrated':
        this.meeting = msg.meeting;
        this.callbacks.onHostMigrated?.(msg.newHostId, msg.newHostName, msg.meeting);
        break;
      case 'match:countdown':
        this.meeting = msg.meeting;
        this.callbacks.onMatchCountdown?.(msg);
        break;
      case 'match:start':
        this.meeting = msg.meeting;
        this.callbacks.onMatchStart?.(msg);
        break;
      case 'match:syncSnapshot':
        this.callbacks.onSyncSnapshot?.(
          msg.players,
          msg.serverTime,
          msg.matchElapsedSeconds,
          msg.enemiesRemaining,
          msg.enemiesTotal
        );
        break;
      case 'player:fired':
        this.callbacks.onPlayerFired?.(msg.event);
        break;
      case 'enemy:damaged':
        this.callbacks.onEnemyDamaged?.(msg);
        break;
      case 'enemy:killed':
        this.callbacks.onEnemyKilled?.(msg);
        break;
      case 'enemy:batch':
        this.callbacks.onEnemyBatch?.(msg.enemies);
        break;
      case 'enemy:fireEvents':
        this.callbacks.onEnemyFireEvents?.(msg.events);
        break;
      case 'grenade:thrown':
        this.callbacks.onGrenadeThrown?.(msg.event);
        break;
      case 'pickup:spawned':
        this.callbacks.onPickupSpawned?.(msg.pickup);
        break;
      case 'pickup:claimResult':
        this.callbacks.onPickupClaimResult?.(msg);
        break;
      case 'pickup:removed':
        this.callbacks.onPickupRemoved?.(msg);
        break;
      case 'player:vitals':
        this.callbacks.onPlayerVitals?.(msg);
        break;
      case 'objective:completed':
        this.callbacks.onObjectiveCompleted?.(msg);
        break;
      case 'door:state':
        this.callbacks.onDoorState?.(msg);
        break;
      case 'match:ended':
        this.meeting = msg.meeting;
        this.callbacks.onMatchEnded?.(msg);
        break;
    }
  }
}
