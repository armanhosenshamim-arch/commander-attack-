import type { MpEnemyArchetype } from './multiplayerTypes';

export type KillTag =
  | 'HEADSHOT'
  | 'SILENT'
  | 'UNDETECTED'
  | 'SNIPER'
  | 'STEALTH_STREAK';

export interface ScoreConfiguration {
  kill: {
    baseScore: number;
    headshotBonus: number;
    silentBonus: number;
    undetectedBonus: number;
    sniperBonus: number;
    multiKillStealthBonus: number;
    sniperMinDistance: number;
    dmrSniperMinDistance: number;
    multiKillWindowSeconds: number;
    archetypeBonus: Record<MpEnemyArchetype, number>;
  };
  assist: {
    minDamage: number;
    minDamageRatio: number;
    baseScore: number;
    maxDamageScaleBonus: number;
  };
  objective: {
    completeScore: number;
  };
  mvpWeights: {
    kill: number;
    assist: number;
    damagePerPoint: number;
    stealthKill: number;
    headshot: number;
    survivalPerMinute: number;
    aliveEndBonus: number;
    objectiveContribution: number;
    deathPenalty: number;
  };
  rewards: {
    killReward: number;
    headshotReward: number;
    stealthReward: number;
    assistReward: number;
    objectiveReward: number;
    survivalRewardPerMinute: number;
    aliveSurvivalBonus: number;
    teamVictoryReward: number;
    teamDefeatParticipation: number;
  };
}

export const SCORE_CONFIG: ScoreConfiguration = {
  kill: {
    baseScore: 100,
    headshotBonus: 50,
    silentBonus: 40,
    undetectedBonus: 60,
    sniperBonus: 75,
    multiKillStealthBonus: 50,
    sniperMinDistance: 42,
    dmrSniperMinDistance: 32,
    multiKillWindowSeconds: 12,
    archetypeBonus: {
      rusher: 0,
      soldier: 0,
      scout: 15,
      sniper: 25,
      heavy: 40,
    },
  },
  assist: {
    minDamage: 20,
    minDamageRatio: 0.2,
    baseScore: 35,
    maxDamageScaleBonus: 25,
  },
  objective: {
    completeScore: 250,
  },
  mvpWeights: {
    kill: 100,
    assist: 45,
    damagePerPoint: 0.2,
    stealthKill: 65,
    headshot: 40,
    survivalPerMinute: 35,
    aliveEndBonus: 80,
    objectiveContribution: 140,
    deathPenalty: 35,
  },
  rewards: {
    killReward: 35,
    headshotReward: 25,
    stealthReward: 45,
    assistReward: 20,
    objectiveReward: 120,
    survivalRewardPerMinute: 30,
    aliveSurvivalBonus: 100,
    teamVictoryReward: 300,
    teamDefeatParticipation: 75,
  },
};

export interface RewardBreakdown {
  killReward: number;
  headshotReward: number;
  stealthReward: number;
  assistReward: number;
  objectiveReward: number;
  survivalReward: number;
  teamSuccessReward: number;
  totalReward: number;
}

export interface PlayerScoreData {
  playerId: string;
  slotIndex: 0 | 1 | 2 | 3;
  displayName: string;
  isHost: boolean;
  connected: boolean;
  alive: boolean;
  totalScore: number;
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
  multiKillStreak: number;
  lastStealthKillTime: number;
  damageDealt: number;
  damageReceived: number;
  deaths: number;
  enemiesAlerted: number;
  survivalSeconds: number;
  survivalFrozenAt: number | null;
  objectiveContribution: number;
  mvpScore: number;
  rewards: RewardBreakdown;
}

export interface KillEvaluationInput {
  enemyId: string;
  killerId: string;
  archetype?: MpEnemyArchetype;
  weaponId?: string;
  distance: number;
  isHeadshot: boolean;
  isSilent: boolean;
  isUndetected: boolean;
  fullAlertTriggered: boolean;
  matchTimeSeconds: number;
}

export interface KillEvaluationResult {
  valid: boolean;
  baseScore: number;
  archetypeBonus: number;
  headshotBonus: number;
  silentBonus: number;
  undetectedBonus: number;
  sniperBonus: number;
  multiKillBonus: number;
  totalPoints: number;
  isStealthKill: boolean;
  isSilentKill: boolean;
  isUndetectedKill: boolean;
  isLongDistance: boolean;
  tags: KillTag[];
}

export interface AssistGrant {
  playerId: string;
  damage: number;
  points: number;
}

export interface KillResolution {
  valid: boolean;
  kill: KillEvaluationResult;
  assists: AssistGrant[];
  teamScoreDelta: number;
  teamScore: number;
  killerScore: number;
}

export interface MatchHighlights {
  mvpPlayerId: string | null;
  mvpScore: number;
  highestKillsPlayerId: string | null;
  highestKills: number;
  highestDamagePlayerId: string | null;
  highestDamage: number;
  bestStealthPlayerId: string | null;
  bestStealthKills: number;
}

export interface MatchStatistics {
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
  players: PlayerScoreData[];
}

export function createEmptyRewards(): RewardBreakdown {
  return {
    killReward: 0,
    headshotReward: 0,
    stealthReward: 0,
    assistReward: 0,
    objectiveReward: 0,
    survivalReward: 0,
    teamSuccessReward: 0,
    totalReward: 0,
  };
}

export function createPlayerScoreData(init: {
  playerId: string;
  slotIndex: 0 | 1 | 2 | 3;
  displayName: string;
  isHost?: boolean;
  connected?: boolean;
  alive?: boolean;
}): PlayerScoreData {
  return {
    playerId: init.playerId,
    slotIndex: init.slotIndex,
    displayName: init.displayName,
    isHost: Boolean(init.isHost),
    connected: init.connected ?? true,
    alive: init.alive ?? true,
    totalScore: 0,
    killScore: 0,
    assistScore: 0,
    objectiveScore: 0,
    kills: 0,
    assists: 0,
    stealthKills: 0,
    undetectedKills: 0,
    silentKills: 0,
    headshots: 0,
    longDistanceKills: 0,
    multiKillStreak: 0,
    lastStealthKillTime: -999,
    damageDealt: 0,
    damageReceived: 0,
    deaths: 0,
    enemiesAlerted: 0,
    survivalSeconds: 0,
    survivalFrozenAt: null,
    objectiveContribution: 0,
    mvpScore: 0,
    rewards: createEmptyRewards(),
  };
}

export class KillManager {
  private killedEnemyIds = new Set<string>();
  private streakByPlayer = new Map<string, { count: number; lastTime: number }>();

  private config: ScoreConfiguration;

  constructor(config: ScoreConfiguration = SCORE_CONFIG) {
    this.config = config;
  }

  public reset() {
    this.killedEnemyIds.clear();
    this.streakByPlayer.clear();
  }

  public hasBeenKilled(enemyId: string): boolean {
    return this.killedEnemyIds.has(enemyId);
  }

  public resetPlayerStealthStreak(playerId: string) {
    this.streakByPlayer.delete(playerId);
  }

  public evaluateKill(input: KillEvaluationInput): KillEvaluationResult {
    if (this.killedEnemyIds.has(input.enemyId)) {
      return {
        valid: false,
        baseScore: 0,
        archetypeBonus: 0,
        headshotBonus: 0,
        silentBonus: 0,
        undetectedBonus: 0,
        sniperBonus: 0,
        multiKillBonus: 0,
        totalPoints: 0,
        isStealthKill: false,
        isSilentKill: false,
        isUndetectedKill: false,
        isLongDistance: false,
        tags: [],
      };
    }

    this.killedEnemyIds.add(input.enemyId);

    const cfg = this.config.kill;
    const tags: KillTag[] = [];
    const baseScore = cfg.baseScore;
    const archetypeBonus = input.archetype ? cfg.archetypeBonus[input.archetype] ?? 0 : 0;

    const headshotBonus = input.isHeadshot ? cfg.headshotBonus : 0;
    if (input.isHeadshot) tags.push('HEADSHOT');

    const isSilentKill = Boolean(input.isSilent);
    const silentBonus = isSilentKill ? cfg.silentBonus : 0;
    if (isSilentKill) tags.push('SILENT');

    const isUndetectedKill = Boolean(input.isUndetected);
    const undetectedBonus = isUndetectedKill ? cfg.undetectedBonus : 0;
    if (isUndetectedKill) tags.push('UNDETECTED');

    const sniperThreshold =
      input.weaponId === 'dmr' ? cfg.dmrSniperMinDistance : cfg.sniperMinDistance;
    const isLongDistance = Number.isFinite(input.distance) && input.distance >= sniperThreshold;
    const sniperBonus = isLongDistance ? cfg.sniperBonus : 0;
    if (isLongDistance) tags.push('SNIPER');

    const isStealthKill = isSilentKill || isUndetectedKill;
    let multiKillBonus = 0;
    if (input.fullAlertTriggered) {
      this.streakByPlayer.delete(input.killerId);
    } else if (isStealthKill) {
      const prev = this.streakByPlayer.get(input.killerId);
      const withinWindow =
        prev !== undefined &&
        input.matchTimeSeconds - prev.lastTime <= cfg.multiKillWindowSeconds;
      const nextCount = withinWindow ? prev.count + 1 : 1;
      this.streakByPlayer.set(input.killerId, {
        count: nextCount,
        lastTime: input.matchTimeSeconds,
      });
      if (nextCount >= 2) {
        multiKillBonus = cfg.multiKillStealthBonus;
        tags.push('STEALTH_STREAK');
      }
    }

    const totalPoints =
      baseScore +
      archetypeBonus +
      headshotBonus +
      silentBonus +
      undetectedBonus +
      sniperBonus +
      multiKillBonus;

    return {
      valid: true,
      baseScore,
      archetypeBonus,
      headshotBonus,
      silentBonus,
      undetectedBonus,
      sniperBonus,
      multiKillBonus,
      totalPoints,
      isStealthKill,
      isSilentKill,
      isUndetectedKill,
      isLongDistance,
      tags,
    };
  }
}

export class AssistManager {
  private damageByEnemy = new Map<string, Map<string, number>>();

  private config: ScoreConfiguration;

  constructor(config: ScoreConfiguration = SCORE_CONFIG) {
    this.config = config;
  }

  public reset() {
    this.damageByEnemy.clear();
  }

  public recordDamage(enemyId: string, attackerId: string, damage: number) {
    if (!enemyId || !attackerId || !Number.isFinite(damage) || damage <= 0) return;
    let contrib = this.damageByEnemy.get(enemyId);
    if (!contrib) {
      contrib = new Map<string, number>();
      this.damageByEnemy.set(enemyId, contrib);
    }
    contrib.set(attackerId, (contrib.get(attackerId) ?? 0) + damage);
  }

  public consumeAssists(
    enemyId: string,
    killerId: string,
    enemyMaxHealth: number
  ): AssistGrant[] {
    const contrib = this.damageByEnemy.get(enemyId);
    this.damageByEnemy.delete(enemyId);
    if (!contrib) return [];

    const cfg = this.config.assist;
    const safeMaxHp = Math.max(20, enemyMaxHealth || 100);
    const grants: AssistGrant[] = [];

    for (const [playerId, dmg] of contrib.entries()) {
      if (playerId === killerId) continue;
      const ratio = dmg / safeMaxHp;
      if (dmg < cfg.minDamage && ratio < cfg.minDamageRatio) {
        continue;
      }
      const scaleBonus = Math.round(Math.min(1, ratio) * cfg.maxDamageScaleBonus);
      grants.push({
        playerId,
        damage: Math.round(dmg),
        points: cfg.baseScore + scaleBonus,
      });
    }

    return grants;
  }
}

export class RewardManager {
  private config: ScoreConfiguration;

  constructor(config: ScoreConfiguration = SCORE_CONFIG) {
    this.config = config;
  }

  public calculatePlayerRewards(
    player: PlayerScoreData,
    outcome: 'victory' | 'defeat'
  ): RewardBreakdown {
    const r = this.config.rewards;
    const killReward = player.kills * r.killReward;
    const headshotReward = player.headshots * r.headshotReward;
    const stealthReward = player.stealthKills * r.stealthReward;
    const assistReward = player.assists * r.assistReward;
    const objectiveReward = player.objectiveContribution * r.objectiveReward;
    const survivalMinutes = Math.max(0, player.survivalSeconds) / 60;
    const survivalReward =
      Math.round(survivalMinutes * r.survivalRewardPerMinute) +
      (outcome === 'victory' && player.alive ? r.aliveSurvivalBonus : 0);
    const teamSuccessReward =
      outcome === 'victory' ? r.teamVictoryReward : r.teamDefeatParticipation;

    const totalReward =
      killReward +
      headshotReward +
      stealthReward +
      assistReward +
      objectiveReward +
      survivalReward +
      teamSuccessReward;

    return {
      killReward,
      headshotReward,
      stealthReward,
      assistReward,
      objectiveReward,
      survivalReward,
      teamSuccessReward,
      totalReward,
    };
  }
}

export class MVPManager {
  private config: ScoreConfiguration;

  constructor(config: ScoreConfiguration = SCORE_CONFIG) {
    this.config = config;
  }

  public computeMvpScore(player: PlayerScoreData): number {
    const w = this.config.mvpWeights;
    const survivalMin = Math.max(0, player.survivalSeconds) / 60;
    const raw =
      player.kills * w.kill +
      player.assists * w.assist +
      player.damageDealt * w.damagePerPoint +
      player.stealthKills * w.stealthKill +
      player.headshots * w.headshot +
      survivalMin * w.survivalPerMinute +
      (player.alive ? w.aliveEndBonus : 0) +
      player.objectiveContribution * w.objectiveContribution -
      player.deaths * w.deathPenalty;
    return Math.max(0, Math.round(raw));
  }

  public computeHighlights(players: PlayerScoreData[]): MatchHighlights {
    if (players.length === 0) {
      return {
        mvpPlayerId: null,
        mvpScore: 0,
        highestKillsPlayerId: null,
        highestKills: 0,
        highestDamagePlayerId: null,
        highestDamage: 0,
        bestStealthPlayerId: null,
        bestStealthKills: 0,
      };
    }

    let mvp = players[0];
    let topKills = players[0];
    let topDmg = players[0];
    let topStealth = players[0];

    for (const p of players) {
      if (
        p.mvpScore > mvp.mvpScore ||
        (p.mvpScore === mvp.mvpScore && p.totalScore > mvp.totalScore)
      ) {
        mvp = p;
      }
      if (
        p.kills > topKills.kills ||
        (p.kills === topKills.kills && p.totalScore > topKills.totalScore)
      ) {
        topKills = p;
      }
      if (
        p.damageDealt > topDmg.damageDealt ||
        (p.damageDealt === topDmg.damageDealt && p.kills > topDmg.kills)
      ) {
        topDmg = p;
      }
      if (
        p.stealthKills > topStealth.stealthKills ||
        (p.stealthKills === topStealth.stealthKills &&
          (p.enemiesAlerted < topStealth.enemiesAlerted ||
            (p.enemiesAlerted === topStealth.enemiesAlerted &&
              p.totalScore > topStealth.totalScore)))
      ) {
        topStealth = p;
      }
    }

    return {
      mvpPlayerId: mvp.playerId,
      mvpScore: mvp.mvpScore,
      highestKillsPlayerId: topKills.kills > 0 ? topKills.playerId : mvp.playerId,
      highestKills: topKills.kills,
      highestDamagePlayerId: topDmg.damageDealt > 0 ? topDmg.playerId : mvp.playerId,
      highestDamage: topDmg.damageDealt,
      bestStealthPlayerId:
        topStealth.stealthKills > 0 ? topStealth.playerId : null,
      bestStealthKills: topStealth.stealthKills,
    };
  }
}

export class ScoreManager {
  public readonly killManager: KillManager;
  public readonly assistManager: AssistManager;
  public readonly rewardManager: RewardManager;
  public readonly mvpManager: MVPManager;

  private players = new Map<string, PlayerScoreData>();
  private completedObjectivesByMatch = new Set<string>();
  public teamScore = 0;

  private config: ScoreConfiguration;

  constructor(config: ScoreConfiguration = SCORE_CONFIG) {
    this.config = config;
    this.killManager = new KillManager(config);
    this.assistManager = new AssistManager(config);
    this.rewardManager = new RewardManager(config);
    this.mvpManager = new MVPManager(config);
  }

  public reset() {
    this.players.clear();
    this.completedObjectivesByMatch.clear();
    this.killManager.reset();
    this.assistManager.reset();
    this.teamScore = 0;
  }

  public upsertPlayer(init: {
    playerId: string;
    slotIndex: 0 | 1 | 2 | 3;
    displayName: string;
    isHost: boolean;
    connected: boolean;
    alive: boolean;
  }): PlayerScoreData {
    const existing = this.players.get(init.playerId);
    if (existing) {
      existing.slotIndex = init.slotIndex;
      existing.displayName = init.displayName;
      existing.isHost = init.isHost;
      existing.connected = init.connected;
      existing.alive = init.alive;
      return existing;
    }
    const created = createPlayerScoreData(init);
    this.players.set(init.playerId, created);
    return created;
  }

  public removePlayer(playerId: string) {
    this.players.delete(playerId);
    this.recomputeTeamScore();
  }

  public getPlayer(playerId: string): PlayerScoreData | undefined {
    return this.players.get(playerId);
  }

  public getAllPlayers(): PlayerScoreData[] {
    return Array.from(this.players.values());
  }

  public getSortedScoreboard(): PlayerScoreData[] {
    return Array.from(this.players.values()).sort((a, b) => {
      if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
      if (b.kills !== a.kills) return b.kills - a.kills;
      if (b.damageDealt !== a.damageDealt) return b.damageDealt - a.damageDealt;
      return a.slotIndex - b.slotIndex;
    });
  }

  private recomputeTeamScore() {
    let total = 0;
    for (const p of this.players.values()) {
      total += p.totalScore;
    }
    this.teamScore = total;
  }

  /**
   * Records damage dealt for statistics & assist qualification ONLY.
   * Never awards score simply for damaging an enemy.
   */
  public recordEnemyDamage(
    enemyId: string,
    attackerId: string,
    damageDealt: number
  ) {
    if (!Number.isFinite(damageDealt) || damageDealt <= 0) return;
    const p = this.players.get(attackerId);
    if (p) {
      p.damageDealt += Math.round(damageDealt);
    }
    this.assistManager.recordDamage(enemyId, attackerId, damageDealt);
  }

  public recordEnemyKill(
    input: KillEvaluationInput & { enemyMaxHealth: number }
  ): KillResolution {
    const evalRes = this.killManager.evaluateKill(input);
    if (!evalRes.valid) {
      return {
        valid: false,
        kill: evalRes,
        assists: [],
        teamScoreDelta: 0,
        teamScore: this.teamScore,
        killerScore: this.players.get(input.killerId)?.totalScore ?? 0,
      };
    }

    let delta = evalRes.totalPoints;
    const killer = this.players.get(input.killerId);
    if (killer) {
      killer.kills += 1;
      if (input.isHeadshot) killer.headshots += 1;
      if (evalRes.isStealthKill) killer.stealthKills += 1;
      if (evalRes.isSilentKill) killer.silentKills += 1;
      if (evalRes.isUndetectedKill) killer.undetectedKills += 1;
      if (evalRes.isLongDistance) killer.longDistanceKills += 1;
      killer.killScore += evalRes.totalPoints;
      killer.totalScore += evalRes.totalPoints;
      if (evalRes.isStealthKill && !input.fullAlertTriggered) {
        const within =
          input.matchTimeSeconds - killer.lastStealthKillTime <=
          this.config.kill.multiKillWindowSeconds;
        killer.multiKillStreak = within ? killer.multiKillStreak + 1 : 1;
        killer.lastStealthKillTime = input.matchTimeSeconds;
      } else if (input.fullAlertTriggered) {
        killer.multiKillStreak = 0;
      }
    }

    const assists = this.assistManager.consumeAssists(
      input.enemyId,
      input.killerId,
      input.enemyMaxHealth
    );
    for (const a of assists) {
      const assister = this.players.get(a.playerId);
      if (assister) {
        assister.assists += 1;
        assister.assistScore += a.points;
        assister.totalScore += a.points;
      }
      delta += a.points;
    }

    this.recomputeTeamScore();

    return {
      valid: true,
      kill: evalRes,
      assists,
      teamScoreDelta: delta,
      teamScore: this.teamScore,
      killerScore: killer?.totalScore ?? 0,
    };
  }

  public recordObjectiveContribution(
    playerId: string,
    objectiveId: string
  ): { awarded: boolean; points: number; playerScore: number; teamScore: number } {
    if (!objectiveId || this.completedObjectivesByMatch.has(objectiveId)) {
      return {
        awarded: false,
        points: 0,
        playerScore: this.players.get(playerId)?.totalScore ?? 0,
        teamScore: this.teamScore,
      };
    }
    this.completedObjectivesByMatch.add(objectiveId);
    const points = this.config.objective.completeScore;
    const p = this.players.get(playerId);
    if (p) {
      p.objectiveContribution += 1;
      p.objectiveScore += points;
      p.totalScore += points;
    }
    this.recomputeTeamScore();
    return {
      awarded: true,
      points,
      playerScore: p?.totalScore ?? 0,
      teamScore: this.teamScore,
    };
  }

  public recordPlayerDamageReceived(playerId: string, damage: number) {
    const p = this.players.get(playerId);
    if (p && damage > 0) {
      p.damageReceived += Math.round(damage);
    }
  }

  /**
   * Increments deaths & freezes survival time. Never deducts or resets earned score.
   */
  public recordPlayerDeath(playerId: string, matchElapsedSeconds: number) {
    const p = this.players.get(playerId);
    if (!p) return;
    p.deaths += 1;
    p.alive = false;
    if (p.survivalFrozenAt === null) {
      p.survivalFrozenAt = Math.max(0, Math.round(matchElapsedSeconds * 10) / 10);
      p.survivalSeconds = p.survivalFrozenAt;
    }
    this.killManager.resetPlayerStealthStreak(playerId);
  }

  public recordEnemyAlerted(playerId: string) {
    const p = this.players.get(playerId);
    if (p) {
      p.enemiesAlerted += 1;
      p.multiKillStreak = 0;
    }
    this.killManager.resetPlayerStealthStreak(playerId);
  }

  public syncSurvivalTimes(matchElapsedSeconds: number) {
    const safeElapsed = Math.max(0, Math.round(matchElapsedSeconds * 10) / 10);
    for (const p of this.players.values()) {
      if (p.alive) {
        p.survivalSeconds = safeElapsed;
      } else if (p.survivalFrozenAt !== null) {
        p.survivalSeconds = p.survivalFrozenAt;
      }
    }
  }

  public buildMatchStatistics(params: {
    outcome: 'victory' | 'defeat';
    reason: string;
    missionNumber: number;
    durationSeconds: number;
    enemiesEliminated: number;
    enemiesTotal: number;
  }): MatchStatistics {
    const duration = Math.max(0, Math.round(params.durationSeconds * 10) / 10);
    this.syncSurvivalTimes(duration);

    const list: PlayerScoreData[] = Array.from(this.players.values()).map((p) => {
      const survivalSeconds =
        p.survivalFrozenAt !== null ? Math.min(duration, p.survivalFrozenAt) : duration;
      const copy: PlayerScoreData = {
        ...p,
        survivalSeconds,
        rewards: createEmptyRewards(),
      };
      copy.mvpScore = this.mvpManager.computeMvpScore(copy);
      copy.rewards = this.rewardManager.calculatePlayerRewards(copy, params.outcome);
      return copy;
    });

    list.sort((a, b) => {
      if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
      if (b.kills !== a.kills) return b.kills - a.kills;
      return a.slotIndex - b.slotIndex;
    });

    const highlights = this.mvpManager.computeHighlights(list);
    let totalKills = 0;
    let totalAssists = 0;
    let totalDamage = 0;
    let totalRewards = 0;
    let playersAlive = 0;

    for (const p of list) {
      totalKills += p.kills;
      totalAssists += p.assists;
      totalDamage += p.damageDealt;
      totalRewards += p.rewards.totalReward;
      if (p.connected && p.alive) playersAlive += 1;
    }

    this.recomputeTeamScore();

    return {
      outcome: params.outcome,
      reason: params.reason,
      missionNumber: params.missionNumber,
      durationSeconds: duration,
      enemiesEliminated: params.enemiesEliminated,
      enemiesTotal: params.enemiesTotal,
      playersAlive,
      playersTotal: list.length,
      teamScore: this.teamScore,
      totalKills,
      totalAssists,
      totalDamage,
      totalRewards,
      highlights,
      players: list,
    };
  }
}
