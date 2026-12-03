import * as THREE from 'three';
import {
  findGroundPath,
  isGridLineClear,
  isGridPointOpen,
  isPathSafeFromGrenades,
  NavGrid,
  NavWaypoint,
  TowerNavData,
} from './navigation';
import {
  buildSoldierModel,
  disposeSoldierRig,
  setActiveWeaponMesh,
  SoldierRig,
  updateSoldierPose,
} from './soldierModel';
import { TacticalTextureBank } from './textures';
import {
  AABB,
  AIDifficulty,
  AIPlayerTarget,
  CoverSpot,
  EnemyArchetype,
  EnemySnapshot,
  EnemyState,
  EnemySyncState,
  EnemyTacticalRole,
  EnemyTacticalState,
  GrenadeDangerZone,
  MINIMAP_DETECTION_RADIUS,
  STEALTH_SOUND_CONFIG,
  WeaponId,
} from './types';

export { STEALTH_SOUND_CONFIG } from './types';

export interface EnemyWeaponProfile {
  weaponId: WeaponId;
  maxMag: number;
  reloadDuration: number;
  maxWeaponRange: number;
  preferredMinDist: number;
  preferredMaxDist: number;
  minStandoffDist: number;
  burstMin: number;
  burstMax: number;
  shotDelay: number;
  burstPauseMin: number;
  burstPauseMax: number;
  baseSpread: number;
  baseDamage: number;
}

export interface EnemyArchetypeConfig {
  archetype: EnemyArchetype;
  weaponKey: WeaponId;
  maxHealth: number;
  moveSpeed: number;
  patrolSpeed: number;
  turnSpeed: number;
  sightRange: number;
  preferredMinDist: number;
  preferredMaxDist: number;
  minStandoffDist: number;
  baseSpread: number;
  baseDamage: number;
  burstMin: number;
  burstMax: number;
  retreatHealthRatio: number;
}

// Preserve existing enemy HP pools while improving lethality via smarter positioning & weapon profiles
export const ENEMY_ARCHETYPE_CONFIGS: Record<EnemyArchetype, EnemyArchetypeConfig> = {
  rusher: {
    archetype: 'rusher',
    weaponKey: 'smg',
    maxHealth: 75,
    moveSpeed: 4.65,
    patrolSpeed: 2.08,
    turnSpeed: 9.5,
    sightRange: 44,
    preferredMinDist: 4.5,
    preferredMaxDist: 14.5,
    minStandoffDist: 3.4,
    baseSpread: 0.045,
    baseDamage: 16,
    burstMin: 4,
    burstMax: 6,
    retreatHealthRatio: 0.22,
  },
  soldier: {
    archetype: 'soldier',
    weaponKey: 'carbine',
    maxHealth: 100,
    moveSpeed: 3.6,
    patrolSpeed: 1.75,
    turnSpeed: 7.8,
    sightRange: 50,
    preferredMinDist: 10.5,
    preferredMaxDist: 28,
    minStandoffDist: 6.8,
    baseSpread: 0.036,
    baseDamage: 24,
    burstMin: 2,
    burstMax: 4,
    retreatHealthRatio: 0.36,
  },
  heavy: {
    archetype: 'heavy',
    weaponKey: 'carbine',
    maxHealth: 185,
    moveSpeed: 2.32,
    patrolSpeed: 1.35,
    turnSpeed: 5.5,
    sightRange: 48,
    preferredMinDist: 9.0,
    preferredMaxDist: 25,
    minStandoffDist: 6.0,
    baseSpread: 0.052,
    baseDamage: 30,
    burstMin: 4,
    burstMax: 6,
    retreatHealthRatio: 0.25,
  },
  scout: {
    archetype: 'scout',
    weaponKey: 'smg',
    maxHealth: 85,
    moveSpeed: 4.45,
    patrolSpeed: 2.2,
    turnSpeed: 9.0,
    sightRange: 66,
    preferredMinDist: 12,
    preferredMaxDist: 36,
    minStandoffDist: 7.5,
    baseSpread: 0.034,
    baseDamage: 22,
    burstMin: 3,
    burstMax: 5,
    retreatHealthRatio: 0.38,
  },
  sniper: {
    archetype: 'sniper',
    weaponKey: 'dmr',
    maxHealth: 85,
    moveSpeed: 3.2,
    patrolSpeed: 1.55,
    turnSpeed: 7.5,
    sightRange: 98,
    preferredMinDist: 25,
    preferredMaxDist: 78,
    minStandoffDist: 15.0,
    baseSpread: 0.021,
    baseDamage: 48,
    burstMin: 1,
    burstMax: 1,
    retreatHealthRatio: 0.45,
  },
};

export interface DifficultyTuning {
  reactionMult: number;
  spreadMult: number;
  detectionRateMult: number;
  pushAggressionMult: number;
  maxSimultaneousPushers: number;
  flankCadenceMult: number;
}

export const AI_DIFFICULTY_TUNING: Record<AIDifficulty, DifficultyTuning> = {
  easy: {
    reactionMult: 1.42,
    spreadMult: 1.42,
    detectionRateMult: 0.75,
    pushAggressionMult: 0.68,
    maxSimultaneousPushers: 1,
    flankCadenceMult: 0.72,
  },
  normal: {
    reactionMult: 0.92,
    spreadMult: 0.96,
    detectionRateMult: 1.05,
    pushAggressionMult: 1.04,
    maxSimultaneousPushers: 2,
    flankCadenceMult: 1.04,
  },
  hard: {
    reactionMult: 0.68,
    spreadMult: 0.80, // Harder & deadlier reaction, NEVER 100% laser accuracy
    detectionRateMult: 1.3,
    pushAggressionMult: 1.28,
    maxSimultaneousPushers: 3,
    flankCadenceMult: 1.28,
  },
};

export const ENEMY_WEAPON_PROFILES: Record<WeaponId, EnemyWeaponProfile> = {
  pistol: {
    weaponId: 'pistol',
    maxMag: 15,
    reloadDuration: 1.35,
    maxWeaponRange: 30,
    preferredMinDist: 4,
    preferredMaxDist: 14,
    minStandoffDist: 3.2,
    burstMin: 2,
    burstMax: 3,
    shotDelay: 0.21,
    burstPauseMin: 0.65,
    burstPauseMax: 1.15,
    baseSpread: 0.042,
    baseDamage: 18,
  },
  smg: {
    weaponId: 'smg',
    maxMag: 30,
    reloadDuration: 1.65,
    maxWeaponRange: 38,
    preferredMinDist: 4.5,
    preferredMaxDist: 16,
    minStandoffDist: 3.5,
    burstMin: 4,
    burstMax: 6,
    shotDelay: 0.085,
    burstPauseMin: 0.72,
    burstPauseMax: 1.25,
    baseSpread: 0.048,
    baseDamage: 16,
  },
  carbine: {
    weaponId: 'carbine',
    maxMag: 28,
    reloadDuration: 1.95,
    maxWeaponRange: 56,
    preferredMinDist: 10.5,
    preferredMaxDist: 28,
    minStandoffDist: 6.8,
    burstMin: 2,
    burstMax: 4,
    shotDelay: 0.13,
    burstPauseMin: 0.85,
    burstPauseMax: 1.42,
    baseSpread: 0.036,
    baseDamage: 24,
  },
  shotgun: {
    weaponId: 'shotgun',
    maxMag: 6,
    reloadDuration: 2.1,
    maxWeaponRange: 22,
    preferredMinDist: 3.2,
    preferredMaxDist: 10.5,
    minStandoffDist: 2.8,
    burstMin: 1,
    burstMax: 2,
    shotDelay: 0.78,
    burstPauseMin: 0.95,
    burstPauseMax: 1.45,
    baseSpread: 0.064,
    baseDamage: 34,
  },
  dmr: {
    weaponId: 'dmr',
    maxMag: 10,
    reloadDuration: 2.35,
    maxWeaponRange: 112,
    preferredMinDist: 24,
    preferredMaxDist: 75,
    minStandoffDist: 14,
    burstMin: 1,
    burstMax: 1,
    shotDelay: 1.15,
    burstPauseMin: 1.25,
    burstPauseMax: 1.85,
    baseSpread: 0.022,
    baseDamage: 48,
  },
};

export interface KnownTargetMemory {
  x: number;
  y: number;
  z: number;
  memoryTimer: number;
  confirmedLOS: boolean;
}

export interface EnemyUnit {
  // Core Identity & Archetype
  id: string;
  role: 'patrol' | 'guard' | 'tower' | 'interior';
  archetype: EnemyArchetype;
  archetypeCfg: EnemyArchetypeConfig;
  squadId: string;
  weaponId: WeaponId;
  profile: EnemyWeaponProfile;

  // Render & Hitbox Rig (decoupled from pure decision data)
  rig: SoldierRig;

  // Spatial / Physics State
  position: THREE.Vector3;
  yaw: number;
  headYaw: number;
  pitchAim: number;

  // Vitals
  health: number;
  maxHealth: number;
  visualHealth: number;

  // Tactical FSM & Decision State
  state: EnemyState;
  tacticalState: EnemyTacticalState;
  tacticalRole: EnemyTacticalRole;
  targetPlayerId: string | null;
  retreating: boolean;
  flankSign: -1 | 1;
  flankAngleOffset: number;
  flankSwitchTimer: number;
  waypoints: THREE.Vector3[];
  waypointIndex: number;
  waitTimer: number;
  midPauseCooldown: number;
  midPauseTimer: number;
  awareness: number; // 0..1 gradual visual/audio detection
  suspicion: number; // 0..1 tiered stealth gauge (notice -> escalated -> combat)
  alertStage: 'none' | 'suspicious' | 'escalated' | 'combat';
  investigatePhase: 'none' | 'turn' | 'investigate' | 'search';
  investigateTimer: number;
  alertTimer: number; // visible ALERT reaction window before chasing/combat
  alertReactionTimer: number; // crisp startled upper-body reaction
  reactionTimer: number; // human reaction delay before first shot
  calloutCooldown: number; // squad radio cooldown
  alertOrigin: THREE.Vector3 | null;
  alertOriginVec: THREE.Vector3; // pre-allocated backing vector (zero heap alloc)
  memoryTimer: number; // searches last-known position
  searchTimer: number; // sweeps nearby cover/corners before returning to patrol
  searchPoint: THREE.Vector3 | null;
  searchPointVec: THREE.Vector3; // pre-allocated backing vector (zero heap alloc)
  searchSweepIndex: number;
  searchStuckTimer: number;
  searchRefX: number;
  searchRefZ: number;
  stateHoldTimer: number;
  returningHome: boolean;
  canSeePlayer: boolean;
  crouching: boolean;
  inCover: boolean;
  coverSpotIndex: number;
  coverCycleTimer: number;
  coverMoveTimer: number;
  coverProgressTimer: number;
  coverRefX: number;
  coverRefZ: number;
  failedCoverIndex: number;
  failedCoverUntil: number;
  chaseStuckTimer: number;
  chaseRefX: number;
  chaseRefZ: number;

  // Vertical / Ground Physics & Gait Pose Sync
  verticalVel: number;
  grounded: boolean;
  landingImpact: number;
  lastSprinting: boolean;
  lastWalking: boolean;

  // Multiplayer Threat & Per-Target Memory Maps
  threatByPlayer: Map<string, number>;
  lastKnownByPlayer: Map<string, KnownTargetMemory>;
  cachedLosByPlayer: Map<string, boolean>;
  losCheckCooldown: number;

  // Weapon / Combat & Switching State
  primaryWeaponId: WeaponId;
  backupWeaponId: WeaponId | null;
  magByWeapon: Partial<Record<WeaponId, number>>;
  switching: boolean;
  switchTimer: number;
  switchDuration: number;
  pendingWeaponId: WeaponId | null;
  mag: number;
  maxMag: number;
  reloading: boolean;
  reloadTimer: number;
  reloadDuration: number;
  fireCooldown: number;
  burstRemaining: number;
  burstSpread: number;
  strafeDir: number;
  strafeTimer: number;
  recoil: number;
  muzzleFlashTimer: number;

  // Navigation, Repositioning & Tower Stair State
  burstsFired: number;
  repositionCooldown: number;
  navPath: NavWaypoint[];
  navPathIndex: number;
  navRefreshTimer: number;
  assignedTowerId: string | null;
  deckWaypointIndex: number;
  stairGoalMode: 'up' | 'down' | null;
  stairWaypointIndex: number;

  // Hit, Grenade Flash & Death State
  flashTimer: number;
  hitStagger: number;
  staggerSlowTimer: number;
  hitPart: 'head' | 'body' | 'limb' | 'heavy' | 'explosion';
  hitDirX: number;
  deathTimer: number;
  corpseTimer: number;
  removedFromScene: boolean;
  detectedPlayer: boolean;
  minimapDetected: boolean;
}

// Module-level scratch objects (zero per-frame heap allocations on mobile Android)
const _dir = new THREE.Vector3();
const _eyeOrigin = new THREE.Vector3();
const _peekOrigin = new THREE.Vector3();
const _targetEye = new THREE.Vector3();
const _targetTorso = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _muzzleWorld = new THREE.Vector3();
const _shotDir = new THREE.Vector3();
const _rightVec = new THREE.Vector3();
const _upVec = new THREE.Vector3(0, 1, 0);
const _moveTarget = new THREE.Vector3();
const _fallbackPos = new THREE.Vector3();

const _singlePlayerTarget: AIPlayerTarget = {
  id: 'player_1',
  position: new THREE.Vector3(),
  alive: true,
  crouching: false,
  prone: false,
  inCover: false,
  speedRatio: 0,
  recentDamageDealt: 0,
  threatLevel: 0.5,
};
const _singlePlayerArray: AIPlayerTarget[] = [_singlePlayerTarget];
const _targetClaimCounts = new Map<string, number>();
const _squadGroups = new Map<string, EnemyUnit[]>();

export function createEnemyUnit(
  scene: THREE.Scene,
  textures: TacticalTextureBank,
  groundHeightAt: (x: number, z: number) => number,
  opts: {
    id: string;
    role: EnemyUnit['role'];
    archetype?: EnemyArchetype;
    weaponId?: WeaponId;
    backupWeaponId?: WeaponId | null;
    squadId?: string;
    assignedTowerId?: string | null;
    waypoints: [number, number, number?][];
    initialYaw?: number;
  }
): { unit: EnemyUnit; hitMeshes: THREE.Object3D[] } {
  const archetype: EnemyArchetype =
    opts.archetype ?? (opts.role === 'tower' ? 'sniper' : 'soldier');
  const cfg = ENEMY_ARCHETYPE_CONFIGS[archetype];
  const primaryWeaponId: WeaponId = opts.weaponId ?? cfg.weaponKey;
  const backupWeaponId: WeaponId | null =
    opts.backupWeaponId !== undefined
      ? opts.backupWeaponId
      : primaryWeaponId === 'dmr' || primaryWeaponId === 'shotgun' || opts.role === 'guard'
        ? 'pistol'
        : null;
  const baseProfile = ENEMY_WEAPON_PROFILES[primaryWeaponId];
  const isCustomWeapon = primaryWeaponId !== cfg.weaponKey;
  const profile: EnemyWeaponProfile = {
    ...baseProfile,
    preferredMinDist: isCustomWeapon ? baseProfile.preferredMinDist : cfg.preferredMinDist,
    preferredMaxDist: isCustomWeapon ? baseProfile.preferredMaxDist : cfg.preferredMaxDist,
    minStandoffDist: isCustomWeapon ? baseProfile.minStandoffDist : cfg.minStandoffDist,
    baseSpread: isCustomWeapon ? baseProfile.baseSpread : cfg.baseSpread,
    baseDamage: isCustomWeapon ? baseProfile.baseDamage : cfg.baseDamage,
    burstMin: isCustomWeapon ? baseProfile.burstMin : cfg.burstMin,
    burstMax: isCustomWeapon ? baseProfile.burstMax : cfg.burstMax,
    maxWeaponRange: Math.max(baseProfile.maxWeaponRange, cfg.sightRange + 6),
  };

  const rig = buildSoldierModel(
    textures,
    true,
    archetype === 'sniper' ? 'sniper' : opts.role === 'interior' ? 'guard' : opts.role
  );
  setActiveWeaponMesh(rig, profile.weaponId);

  const [wx, wz, wy] = opts.waypoints[0];
  const startY = wy !== undefined ? wy : groundHeightAt(wx, wz);
  const initialYaw = opts.initialYaw ?? 0;

  rig.root.position.set(wx, startY, wz);
  rig.root.rotation.y = initialYaw;
  scene.add(rig.root);

  rig.headHitbox.userData = { enemyId: opts.id, hitPart: 'head', sharedResource: true };
  rig.bodyHitbox.userData = { enemyId: opts.id, hitPart: 'body', sharedResource: true };
  for (const lm of rig.limbHitboxes) {
    lm.userData = { enemyId: opts.id, hitPart: 'limb', sharedResource: true };
  }

  const wpVecs = opts.waypoints.map(
    ([x, z, y]) => new THREE.Vector3(x, y !== undefined ? y : groundHeightAt(x, z), z)
  );

  const magByWeapon: Partial<Record<WeaponId, number>> = {
    [primaryWeaponId]: profile.maxMag,
  };
  if (backupWeaponId) {
    magByWeapon[backupWeaponId] = ENEMY_WEAPON_PROFILES[backupWeaponId].maxMag;
  }

  const unit: EnemyUnit = {
    id: opts.id,
    role: opts.role,
    archetype,
    archetypeCfg: cfg,
    squadId: opts.squadId ?? 'sq_default',
    weaponId: profile.weaponId,
    primaryWeaponId,
    backupWeaponId,
    magByWeapon,
    switching: false,
    switchTimer: 0,
    switchDuration: 0.42,
    pendingWeaponId: null,
    profile,
    rig,
    position: new THREE.Vector3(wx, startY, wz),
    yaw: initialYaw,
    headYaw: 0,
    pitchAim: 0,
    health: cfg.maxHealth,
    maxHealth: cfg.maxHealth,
    visualHealth: cfg.maxHealth,
    state:
      opts.role === 'patrol' || (opts.role === 'interior' && opts.waypoints.length > 1)
        ? 'PATROL'
        : 'IDLE',
    tacticalState: 'PATROL',
    tacticalRole: archetype === 'rusher' ? 'push' : 'suppress',
    targetPlayerId: null,
    retreating: false,
    flankSign: Math.random() > 0.5 ? 1 : -1,
    flankAngleOffset: 1.05,
    flankSwitchTimer: 2.5 + Math.random() * 2.0,
    waypoints: wpVecs,
    waypointIndex: 0,
    waitTimer: 0,
    midPauseCooldown: 5.5 + Math.random() * 5.0,
    midPauseTimer: 0,
    awareness: 0,
    suspicion: 0,
    alertStage: 'none',
    investigatePhase: 'none',
    investigateTimer: 0,
    alertTimer: 0,
    alertReactionTimer: 0,
    reactionTimer: 0.28 + Math.random() * 0.2,
    calloutCooldown: 0,
    alertOrigin: null,
    alertOriginVec: new THREE.Vector3(wx, startY, wz),
    memoryTimer: 0,
    searchTimer: 0,
    searchPoint: null,
    searchPointVec: new THREE.Vector3(wx, startY, wz),
    searchSweepIndex: 0,
    searchStuckTimer: 0,
    searchRefX: wx,
    searchRefZ: wz,
    stateHoldTimer: 0,
    returningHome: false,
    canSeePlayer: false,
    crouching: false,
    inCover: false,
    coverSpotIndex: -1,
    coverCycleTimer: Math.random() * 1.4,
    coverMoveTimer: 0,
    coverProgressTimer: 0,
    coverRefX: wx,
    coverRefZ: wz,
    failedCoverIndex: -1,
    failedCoverUntil: 0,
    chaseStuckTimer: 0,
    chaseRefX: wx,
    chaseRefZ: wz,
    verticalVel: 0,
    grounded: true,
    landingImpact: 0,
    lastSprinting: false,
    lastWalking: true,
    threatByPlayer: new Map(),
    lastKnownByPlayer: new Map(),
    cachedLosByPlayer: new Map(),
    losCheckCooldown: Math.random() * 0.08, // Stagger initial raycasts across frames
    mag: profile.maxMag,
    maxMag: profile.maxMag,
    reloading: false,
    reloadTimer: 0,
    reloadDuration: profile.reloadDuration,
    fireCooldown: 0.45 + Math.random() * 0.35,
    burstRemaining: 0,
    burstSpread: 0,
    strafeDir: Math.random() > 0.5 ? 1 : -1,
    strafeTimer: 1.5,
    recoil: 0,
    muzzleFlashTimer: 0,
    burstsFired: 0,
    repositionCooldown: 0,
    navPath: [],
    navPathIndex: 0,
    navRefreshTimer: Math.random() * 0.25,
    assignedTowerId: opts.assignedTowerId ?? null,
    deckWaypointIndex: 0,
    stairGoalMode: null,
    stairWaypointIndex: 0,
    flashTimer: 0,
    hitStagger: 0,
    staggerSlowTimer: 0,
    hitPart: 'body',
    hitDirX: 0,
    deathTimer: 0,
    corpseTimer: 0,
    removedFromScene: false,
    detectedPlayer: false,
    minimapDetected: false,
  };

  return { unit, hitMeshes: [rig.headHitbox, rig.bodyHitbox, ...rig.limbHitboxes] };
}

export function spawnEnemyGarrison(
  scene: THREE.Scene,
  textures: TacticalTextureBank,
  groundHeightAt: (x: number, z: number) => number
): { units: EnemyUnit[]; hitMeshes: THREE.Object3D[] } {
  const units: EnemyUnit[] = [];
  const hitMeshes: THREE.Object3D[] = [];

  const addUnit = (
    id: string,
    role: EnemyUnit['role'],
    archetype: EnemyArchetype,
    squadId: string,
    waypoints: [number, number, number?][],
    initialYaw = 0,
    assignedTowerId: string | null = null,
    weaponId?: WeaponId
  ) => {
    const built = createEnemyUnit(scene, textures, groundHeightAt, {
      id,
      role,
      archetype,
      weaponId,
      squadId,
      assignedTowerId,
      waypoints,
      initialYaw,
    });
    built.unit.losCheckCooldown = (units.length % 12) * 0.018;
    units.push(built.unit);
    hitMeshes.push(...built.hitMeshes);
  };

  // ---------------------------------------------------------------------------
  // A. OUTDOOR PATROLS & SENTRIES (17 units across streets, gates & objectives)
  // ---------------------------------------------------------------------------
  addUnit(
    'p_gate_road',
    'patrol',
    'rusher',
    'sq_gate',
    [
      [-16, 46],
      [16, 46],
      [16, 32],
      [-16, 32],
    ],
    Math.PI / 2
  );

  addUnit(
    'p_courtyard_w',
    'patrol',
    'soldier',
    'sq_courtyard_w',
    [
      [-22, 16],
      [-22, -24],
      [-8, -24],
      [-8, 16],
    ],
    0
  );

  addUnit(
    'p_courtyard_e',
    'patrol',
    'rusher',
    'sq_courtyard_e',
    [
      [16, 12],
      [16, -26],
      [26, -26],
      [26, 12],
    ],
    Math.PI
  );

  addUnit(
    'p_north_service',
    'patrol',
    'scout',
    'sq_north',
    [
      [-34, -66],
      [34, -66],
    ],
    Math.PI / 2
  );

  addUnit(
    'p_south_flank',
    'patrol',
    'soldier',
    'sq_gate',
    [
      [-26, 44],
      [-10, 44],
      [-10, 35],
      [-26, 35],
    ],
    Math.PI / 2
  );

  addUnit(
    'p_medical_exterior',
    'patrol',
    'rusher',
    'sq_courtyard_e',
    [
      [17, 29],
      [35, 29],
      [35, 13],
      [17, 13],
    ],
    0
  );

  addUnit(
    'p_west_yard',
    'patrol',
    'soldier',
    'sq_courtyard_w',
    [
      [-48, 16],
      [-48, -28],
      [-27, -28],
      [-27, 16],
    ],
    0
  );

  addUnit(
    'p_east_perimeter',
    'patrol',
    'scout',
    'sq_courtyard_e',
    [
      [48, 14],
      [48, -32],
      [30, -32],
      [30, 14],
    ],
    0
  );

  addUnit('g_checkpoint_1', 'guard', 'soldier', 'sq_gate', [[4.5, 42.5]], 0.15, null, 'carbine');
  addUnit('g_checkpoint_2', 'guard', 'heavy', 'sq_gate', [[-4.8, 37.5]], -0.2, null, 'carbine');
  addUnit('g_helipad', 'guard', 'soldier', 'sq_courtyard_e', [[11.5, -14]], -Math.PI * 0.6, null, 'carbine');
  addUnit('g_helipad_w', 'guard', 'rusher', 'sq_courtyard_w', [[-9.5, -12]], Math.PI * 0.55, null, 'smg');
  addUnit('g_hq_door', 'guard', 'heavy', 'sq_north', [[-2.8, -36.5]], 0.1, null, 'carbine');
  addUnit('g_radar', 'guard', 'scout', 'sq_north', [[-37.5, -72]], 0.5, null, 'carbine');
  addUnit('g_comms', 'guard', 'soldier', 'sq_north', [[35.5, -67.2]], -0.6, null, 'smg');
  addUnit('g_medical_door', 'guard', 'soldier', 'sq_courtyard_e', [[19.5, 20.5]], -1.1, null, 'pistol');
  addUnit('g_warehouse_alley', 'guard', 'heavy', 'sq_courtyard_w', [[-28.0, -28.0]], 0.4, null, 'shotgun');
  addUnit(
    'p_west_alley_recon',
    'patrol',
    'scout',
    'sq_courtyard_w',
    [
      [-61, 20],
      [-61, -24],
      [-52, -24],
      [-52, 8],
    ],
    0
  );
  addUnit(
    'p_east_logistics_alley',
    'patrol',
    'soldier',
    'sq_courtyard_e',
    [
      [61, 18],
      [61, -26],
      [53, -26],
      [53, 8],
    ],
    Math.PI
  );

  // ---------------------------------------------------------------------------
  // B. 3-LEVEL TALL TOWER GARRISON (10 units across strictly the 4 major towers)
  //    Counts vary per tower (1, 3, 2, 4). Snipers placed ONLY on 2 of 4 towers.
  // ---------------------------------------------------------------------------
  // Tower 1: Outside Ridge Recon Tower (-69, 62) -> 1 Scout Spotter (NO sniper)
  addUnit(
    't_outside_spotter',
    'tower',
    'scout',
    'sq_towers',
    [
      [-70.5, 60.5, 11.4],
      [-67.5, 60.5, 11.4],
    ],
    2.35, // Watches compound gate/west road, never locked directly onto spawn ridge
    'tower_outside_ridge'
  );

  // Tower 2: Central Overwatch Command Tower (-29, 29) -> 3 units (1 Sniper, 1 L1 Soldier, 1 Base Rusher)
  addUnit(
    't_overwatch_sniper',
    'tower',
    'sniper',
    'sq_towers',
    [
      [-27.4, 30.4, 11.1],
      [-27.4, 27.4, 11.1],
      [-30.4, 27.4, 11.1],
    ],
    0.25,
    'tower_overwatch'
  );
  addUnit(
    't_overwatch_mid',
    'tower',
    'soldier',
    'sq_towers',
    [
      [-30.2, 30.2, 3.7],
      [-30.0, 27.6, 3.7],
    ],
    0.3,
    'tower_overwatch'
  );
  addUnit(
    'g_tower_base',
    'guard',
    'rusher',
    'sq_courtyard_w',
    [[-24.2, 33.75]],
    1.1,
    'tower_overwatch',
    'shotgun'
  );

  // Tower 3: NW Radar Lattice Tower (-58, -77) -> 2 units (1 Sniper, 1 L1 Soldier)
  addUnit(
    't_nw_sniper',
    'tower',
    'sniper',
    'sq_towers',
    [
      [-56.5, -75.5, 10.5],
      [-59.5, -75.5, 10.5],
    ],
    0.45,
    'tower_nw'
  );
  addUnit(
    't_nw_mid',
    'tower',
    'soldier',
    'sq_towers',
    [
      [-59.2, -78.2, 3.5],
      [-59.0, -75.6, 3.5],
    ],
    0.6,
    'tower_nw'
  );

  // Tower 4: SE Gatehouse Bastion Tower (49, 32) -> 4 units (Scout, L2 Soldier, L1 Heavy, Base Rusher — NO sniper)
  addUnit(
    't_se_scout',
    'tower',
    'scout',
    'sq_towers',
    [
      [47.5, 30.5, 10.2],
      [50.4, 30.5, 10.2],
    ],
    -0.65,
    'tower_se'
  );
  addUnit(
    't_se_l2',
    'tower',
    'soldier',
    'sq_towers',
    [
      [47.8, 30.8, 6.8],
      [50.2, 33.2, 6.8],
    ],
    -0.5,
    'tower_se'
  );
  addUnit(
    't_se_mid',
    'tower',
    'heavy',
    'sq_towers',
    [
      [50.2, 33.2, 3.4],
      [50.2, 30.6, 3.4],
    ],
    -0.45,
    'tower_se'
  );
  addUnit(
    'g_tower_se_base',
    'guard',
    'rusher',
    'sq_courtyard_e',
    [[45.2, 36.7]],
    -0.9,
    'tower_se',
    'shotgun'
  );

  // ---------------------------------------------------------------------------
  // C. ROOFTOP OVERWATCH UNITS (5 units guarding HQ, Warehouses, Quarters & Logistics Roofs)
  // ---------------------------------------------------------------------------
  addUnit(
    'r_hq_roof_sniper',
    'interior',
    'sniper',
    'sq_north',
    [
      [-9.5, -42.5, 8.4],
      [8.5, -42.5, 8.4],
    ],
    0
  );
  addUnit(
    'r_wh_alpha_roof',
    'interior',
    'scout',
    'sq_courtyard_w',
    [
      [-34.0, -18.0, 7.6],
      [-34.0, -2.0, 7.6],
    ],
    Math.PI / 2
  );
  addUnit(
    'r_wh_bravo_roof',
    'interior',
    'soldier',
    'sq_courtyard_e',
    [
      [34.0, -20.0, 7.6],
      [34.0, -4.0, 7.6],
    ],
    -Math.PI / 2
  );
  addUnit(
    'r_barracks_west_roof',
    'interior',
    'soldier',
    'sq_north',
    [
      [-42.0, -45.5, 4.2],
      [-34.0, -45.5, 4.2],
    ],
    0
  );
  addUnit(
    'r_logistics_roof',
    'interior',
    'scout',
    'sq_courtyard_e',
    [
      [70.5, -8.5, 7.0],
      [74.5, -5.0, 7.0],
    ],
    -Math.PI / 2
  );

  // ---------------------------------------------------------------------------
  // D. INDOOR / MULTI-FLOOR DEFENDERS (22 units across HQ, Bunker, Warehouses, Houses, Offices & Shops)
  // ---------------------------------------------------------------------------
  addUnit(
    'i_hq_lobby',
    'interior',
    'soldier',
    'sq_north',
    [
      [0.0, -44.2, 0],
      [4.5, -47.5, 0],
    ],
    0
  );
  addUnit(
    'i_hq_briefing',
    'interior',
    'rusher',
    'sq_north',
    [
      [-10.5, -45.5, 0],
      [-9.2, -52.8, 0],
    ],
    0.4,
    null,
    'shotgun'
  );
  addUnit('i_hq_corridor_e', 'interior', 'heavy', 'sq_north', [[13.2, -44.0, 0]], 0);
  addUnit(
    'i_hq_2f_cmd',
    'interior',
    'soldier',
    'sq_north',
    [
      [-8.5, -42.2, 4.2],
      [-2.0, -42.2, 4.2],
    ],
    0
  );
  addUnit(
    'i_hq_2f_east',
    'interior',
    'scout',
    'sq_north',
    [
      [6.5, -42.2, 4.2],
      [9.5, -50.5, 4.2],
    ],
    -0.3
  );
  addUnit('i_bunker', 'interior', 'heavy', 'sq_bunker', [[1.5, -59.5, -4.2]], 0);
  addUnit(
    'i_bunker_guard',
    'interior',
    'rusher',
    'sq_bunker',
    [
      [9.8, -58.5, -4.2],
      [8.5, -63.5, -4.2],
    ],
    -Math.PI / 2
  );
  addUnit(
    'i_wh_alpha',
    'interior',
    'soldier',
    'sq_courtyard_w',
    [
      [-35.0, -8.0, 0.2],
      [-33.5, -13.0, 0.2],
    ],
    Math.PI / 2
  );
  addUnit('i_wh_alpha_room', 'interior', 'rusher', 'sq_courtyard_w', [[-39.5, -18.5, 0.2]], 0.2, null, 'shotgun');
  addUnit(
    'i_wh_alpha_loft',
    'interior',
    'scout',
    'sq_courtyard_w',
    [
      [-44.3, -15.5, 3.6],
      [-44.3, -6.5, 3.6],
    ],
    Math.PI / 2
  );
  addUnit(
    'i_wh_bravo',
    'interior',
    'rusher',
    'sq_courtyard_e',
    [
      [35.0, -10.0, 0.2],
      [33.5, -15.0, 0.2],
    ],
    -Math.PI / 2,
    null,
    'smg'
  );
  addUnit('i_wh_bravo_room', 'interior', 'soldier', 'sq_courtyard_e', [[39.5, -20.5, 0.2]], -0.2, null, 'shotgun');
  addUnit(
    'i_wh_bravo_loft',
    'interior',
    'heavy',
    'sq_courtyard_e',
    [
      [44.3, -17.5, 3.6],
      [44.3, -8.5, 3.6],
    ],
    -Math.PI / 2
  );
  addUnit(
    'i_barracks_w_1',
    'interior',
    'soldier',
    'sq_north',
    [
      [-41.5, -43.5, 0.18],
      [-34.5, -43.5, 0.18],
    ],
    0
  );
  addUnit(
    'i_barracks_e_1',
    'interior',
    'rusher',
    'sq_north',
    [
      [41.5, -43.5, 0.18],
      [34.5, -43.5, 0.18],
    ],
    0
  );
  // SW Tactical Watchhouse (-74, 26): GF living area + 2F lookout balcony
  addUnit(
    'i_substation_gf',
    'interior',
    'soldier',
    'sq_courtyard_w',
    [
      [-71.2, 24.8, 0.2],
      [-71.2, 27.8, 0.2],
    ],
    Math.PI / 2
  );
  addUnit(
    'i_substation_2f',
    'interior',
    'scout',
    'sq_courtyard_w',
    [
      [-72.8, 23.5, 3.8],
      [-76.8, 23.5, 3.8],
    ],
    0
  );
  // East Logistics 2F Office (74, -4): GF corridor + 2F office/balcony
  addUnit(
    'i_logistics_gf',
    'interior',
    'rusher',
    'sq_courtyard_e',
    [
      [74.5, -7.8, 0.2],
      [74.5, -1.5, 0.2],
    ],
    -Math.PI / 2
  );
  addUnit(
    'i_logistics_2f',
    'interior',
    'soldier',
    'sq_courtyard_e',
    [
      [73.6, -7.5, 3.8],
      [73.6, -0.8, 3.8],
    ],
    -Math.PI / 2
  );
  // North Motor Pool Garage (-16, -80)
  addUnit(
    'i_motorpool_gf',
    'interior',
    'soldier',
    'sq_north',
    [
      [-13.5, -77.5, 0.18],
      [-13.5, -82.5, 0.18],
    ],
    0
  );
  // West Compound Residence House (-76, -16)
  addUnit(
    'i_residence_gf',
    'interior',
    'soldier',
    'sq_courtyard_w',
    [
      [-73.2, -14.8, 0.2],
      [-78.2, -15.2, 0.2],
    ],
    Math.PI / 2
  );
  // South Gate Provision Shop (22, 46) — safely enclosed inside brick shop walls
  addUnit(
    'i_south_shop',
    'interior',
    'rusher',
    'sq_gate',
    [
      [19.2, 44.5, 0.2],
      [21.6, 44.5, 0.2],
    ],
    -Math.PI / 2,
    null,
    'shotgun'
  );

  return { units, hitMeshes };
}

/**
 * Registers player damage on an enemy, escalating that player's threat score
 * without breaking wall-fairness (if shot from afar behind smoke/cover, unit learns
 * only approximate origin rather than omniscient wallhack tracking).
 */
export function notifyEnemyDamaged(
  unit: EnemyUnit,
  attackerId: string,
  damage: number,
  approxOrigin?: THREE.Vector3,
  isHeavyHit = false
) {
  if (unit.state === 'DEAD') return;
  const prevThreat = unit.threatByPlayer.get(attackerId) ?? 0;
  unit.threatByPlayer.set(attackerId, Math.min(100, prevThreat + 22 + damage * 0.65));
  unit.staggerSlowTimer = Math.max(unit.staggerSlowTimer, isHeavyHit || damage >= 36 ? 0.36 : 0.14);

  if (approxOrigin) {
    const jitterX = (Math.random() - 0.5) * 2.2;
    const jitterZ = (Math.random() - 0.5) * 2.2;
    const existing = unit.lastKnownByPlayer.get(attackerId);
    if (existing) {
      existing.x = approxOrigin.x + jitterX;
      existing.y = approxOrigin.y;
      existing.z = approxOrigin.z + jitterZ;
      existing.memoryTimer = 10.0;
    } else {
      unit.lastKnownByPlayer.set(attackerId, {
        x: approxOrigin.x + jitterX,
        y: approxOrigin.y,
        z: approxOrigin.z + jitterZ,
        memoryTimer: 10.0,
        confirmedLOS: false,
      });
    }
    unit.alertOrigin = unit.alertOriginVec.set(
      approxOrigin.x + jitterX,
      approxOrigin.y,
      approxOrigin.z + jitterZ
    );
  }

  unit.suspicion = 1.0;
  unit.awareness = 1.0;
  unit.alertStage = 'combat';
  unit.investigatePhase = 'none';
  unit.returningHome = false;
  unit.searchTimer = 0;
  unit.searchPoint = null;
  unit.memoryTimer = 10.0;
  unit.stateHoldTimer = 0.65;
  unit.chaseStuckTimer = 0;
  unit.losCheckCooldown = 0; // Immediately re-evaluate LOS when hit
  if (!unit.targetPlayerId || prevThreat + damage > (unit.threatByPlayer.get(unit.targetPlayerId) ?? 0)) {
    unit.targetPlayerId = attackerId;
  }
  if (unit.state === 'IDLE' || unit.state === 'PATROL' || unit.state === 'ALERT') {
    unit.state = 'CHASE';
    unit.tacticalState = 'COMBAT';
    unit.alertReactionTimer = Math.max(unit.alertReactionTimer, 0.24);
    unit.detectedPlayer = true;
  }
}

export type SoundAlertKind =
  | 'gunshot'
  | 'silenced_shot'
  | 'footstep'
  | 'door'
  | 'jump'
  | 'vault'
  | 'explosion'
  | 'grenade';

export function alertEnemiesBySound(
  units: EnemyUnit[],
  origin: THREE.Vector3,
  radius: number,
  sourcePlayerId = 'player_1',
  options?: { kind?: SoundAlertKind; suspicionScale?: number }
) {
  if (radius <= 0.1) return;
  const kind: SoundAlertKind = options?.kind ?? 'gunshot';
  const isSoftDisturbance =
    kind === 'footstep' ||
    kind === 'door' ||
    kind === 'jump' ||
    kind === 'vault' ||
    kind === 'grenade' ||
    kind === 'silenced_shot';

  for (const u of units) {
    if (u.state === 'DEAD') continue;
    const dist = u.position.distanceTo(origin);
    if (dist > radius) continue;

    // Height attenuation for multi-floor interior/tower acoustic isolation
    const vertGap = Math.abs(u.position.y - origin.y);
    if (isSoftDisturbance && vertGap > 4.5 && dist > radius * 0.65) {
      continue;
    }

    // Sound provides an approximate origin (higher uncertainty at longer range)
    const jitter = Math.min(3.2, 0.35 + (dist / Math.max(1, radius)) * 2.2);
    const approxX = origin.x + (Math.random() - 0.5) * jitter;
    const approxZ = origin.z + (Math.random() - 0.5) * jitter;

    u.alertOrigin = u.alertOriginVec.set(approxX, origin.y, approxZ);

    const mem = u.lastKnownByPlayer.get(sourcePlayerId);
    const memDur = isSoftDisturbance ? 7.0 : 9.0;
    if (mem) {
      mem.x = approxX;
      mem.y = origin.y;
      mem.z = approxZ;
      mem.memoryTimer = Math.max(mem.memoryTimer, memDur);
    } else {
      u.lastKnownByPlayer.set(sourcePlayerId, {
        x: approxX,
        y: origin.y,
        z: approxZ,
        memoryTimer: memDur,
        confirmedLOS: false,
      });
    }

    const proximityRatio = THREE.MathUtils.clamp(1 - dist / Math.max(1, radius), 0, 1);
    const prevThreat = u.threatByPlayer.get(sourcePlayerId) ?? 0;
    u.threatByPlayer.set(
      sourcePlayerId,
      Math.min(100, prevThreat + (isSoftDisturbance ? 4 : 10) + proximityRatio * (isSoftDisturbance ? 8 : 18))
    );

    const baseGain =
      kind === 'footstep' || kind === 'door' || kind === 'jump' || kind === 'vault'
        ? 0.24 + proximityRatio * 0.28
        : kind === 'silenced_shot'
          ? 0.34 + proximityRatio * 0.32
          : kind === 'grenade'
            ? 0.42 + proximityRatio * 0.3
            : kind === 'explosion'
              ? 0.62 + proximityRatio * 0.4
              : 0.45 + proximityRatio * 0.45;
    const gain = baseGain * (options?.suspicionScale ?? 1);

    u.suspicion = Math.min(1, u.suspicion + gain);
    u.awareness = Math.min(1, Math.max(u.awareness, u.suspicion * 0.92));
    u.memoryTimer = Math.max(u.memoryTimer, memDur);
    u.losCheckCooldown = 0;

    if (u.state === 'IDLE' || u.state === 'PATROL') {
      if (u.suspicion >= STEALTH_SOUND_CONFIG.suspicionNoticeThreshold) {
        u.state = 'ALERT';
        u.returningHome = false;
        u.searchTimer = 0;
        u.searchPoint = null;
        u.searchSweepIndex = 0;
        u.searchStuckTimer = 0;
        u.searchRefX = u.position.x;
        u.searchRefZ = u.position.z;
        u.navPath.length = 0;
        u.investigatePhase = 'turn';
        u.investigateTimer = STEALTH_SOUND_CONFIG.investigationTurnSeconds;
        u.alertTimer = STEALTH_SOUND_CONFIG.investigationWalkSeconds;
        u.alertReactionTimer = 0.28;
        u.reactionTimer = 0.28;
        u.stateHoldTimer = 0.45;
        u.alertStage =
          u.suspicion >= STEALTH_SOUND_CONFIG.suspicionEscalatedThreshold
            ? 'escalated'
            : 'suspicious';
        u.tacticalState = u.alertStage === 'escalated' ? 'ALERT' : 'SUSPICIOUS';
        if (!u.targetPlayerId) u.targetPlayerId = sourcePlayerId;
      }
    } else if (u.state === 'ALERT') {
      u.investigatePhase = 'investigate';
      u.tacticalState = 'INVESTIGATING';
      u.searchPoint = null;
      u.searchStuckTimer = 0;
      u.searchRefX = u.position.x;
      u.searchRefZ = u.position.z;
      u.navPath.length = 0;
      u.alertTimer = Math.max(u.alertTimer, STEALTH_SOUND_CONFIG.investigationWalkSeconds);
      u.investigateTimer = Math.max(u.investigateTimer, STEALTH_SOUND_CONFIG.investigationWalkSeconds);
      if (u.suspicion >= STEALTH_SOUND_CONFIG.suspicionEscalatedThreshold && u.alertStage === 'suspicious') {
        u.alertStage = 'escalated';
      }
      // Only non-silenced explosions or point-blank loud shots escalate ALERT directly to investigating CHASE
      if (
        !isSoftDisturbance &&
        (kind === 'explosion' || dist < Math.min(14, radius * 0.36))
      ) {
        u.alertStage = 'combat';
        u.investigatePhase = 'none';
        u.state = dist <= u.profile.maxWeaponRange && u.canSeePlayer ? 'COMBAT' : 'CHASE';
        u.tacticalState = u.state === 'COMBAT' ? 'COMBAT' : 'ALERT';
        u.alertReactionTimer = Math.max(u.alertReactionTimer, 0.22);
        u.stateHoldTimer = 0.6;
        u.chaseStuckTimer = 0;
        u.detectedPlayer = true;
      }
    }
  }
}

export interface EnemyFireEvent {
  weaponId: WeaponId;
  targetPlayerId: string | null;
  muzzlePos: THREE.Vector3;
  targetPos: THREE.Vector3;
  hitPlayer: boolean;
  hitSurface?: 'metal' | 'concrete' | 'wood' | 'ground';
  hitNormal?: THREE.Vector3;
  hitDistance?: number;
  damage: number;
  distance: number;
}

interface SpatialColliderCache {
  cellSize: number;
  allGrid: Map<number, AABB[]>;
  solidWallList: AABB[];
  losWallGrid: Map<number, AABB[]>;
}

const _colliderSpatialCache = new WeakMap<AABB[], SpatialColliderCache>();
const _seenAabbSet = new Set<AABB>();

function cellKey2D(cx: number, cz: number): number {
  return ((cx + 512) << 12) ^ (cz + 512);
}

function getColliderCache(colliders: AABB[]): SpatialColliderCache {
  let cached = _colliderSpatialCache.get(colliders);
  if (cached) return cached;

  const cellSize = 10;
  const allGrid = new Map<number, AABB[]>();
  const losWallGrid = new Map<number, AABB[]>();
  const solidWallList: AABB[] = [];

  for (let i = 0; i < colliders.length; i++) {
    const box = colliders[i];
    const minCx = Math.floor(box.minX / cellSize);
    const maxCx = Math.floor(box.maxX / cellSize);
    const minCz = Math.floor(box.minZ / cellSize);
    const maxCz = Math.floor(box.maxZ / cellSize);
    const isSolidStaticLos =
      box.tag === 'wall' || box.tag === 'building' || box.tag === 'truck';
    if (isSolidStaticLos) solidWallList.push(box);

    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const k = cellKey2D(cx, cz);
        let bucket = allGrid.get(k);
        if (!bucket) {
          bucket = [];
          allGrid.set(k, bucket);
        }
        bucket.push(box);
        if (isSolidStaticLos) {
          let wBucket = losWallGrid.get(k);
          if (!wBucket) {
            wBucket = [];
            losWallGrid.set(k, wBucket);
          }
          wBucket.push(box);
        }
      }
    }
  }

  cached = { cellSize, allGrid, solidWallList, losWallGrid };
  _colliderSpatialCache.set(colliders, cached);
  return cached;
}

function rayIntersectsAabb(
  ox: number,
  oy: number,
  oz: number,
  invDx: number,
  invDy: number,
  invDz: number,
  maxT: number,
  b: AABB
): boolean {
  let t1 = (b.minX - ox) * invDx;
  let t2 = (b.maxX - ox) * invDx;
  let tmin = Math.min(t1, t2);
  let tmax = Math.max(t1, t2);

  t1 = (b.minY - oy) * invDy;
  t2 = (b.maxY - oy) * invDy;
  tmin = Math.max(tmin, Math.min(t1, t2));
  tmax = Math.min(tmax, Math.max(t1, t2));
  if (tmax < tmin) return false;

  t1 = (b.minZ - oz) * invDz;
  t2 = (b.maxZ - oz) * invDz;
  tmin = Math.max(tmin, Math.min(t1, t2));
  tmax = Math.min(tmax, Math.max(t1, t2));
  return tmax >= Math.max(0.05, tmin) && tmin <= maxT;
}

function isSegmentBlockedByStaticWall(
  from: THREE.Vector3,
  to: THREE.Vector3,
  colliders?: AABB[]
): boolean {
  if (!colliders || colliders.length === 0) return false;
  const cache = getColliderCache(colliders);
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  const len = Math.hypot(dx, dy, dz);
  if (len <= 0.45) return false;
  const maxT = Math.max(0.05, (len - 0.35) / len);
  const invDx = Math.abs(dx) > 1e-6 ? 1 / dx : 1e9;
  const invDy = Math.abs(dy) > 1e-6 ? 1 / dy : 1e9;
  const invDz = Math.abs(dz) > 1e-6 ? 1 / dz : 1e9;

  // Step along horizontal cells intersected by segment using coarse 5m substeps along ray
  const cs = cache.cellSize;
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / (cs * 0.65)));
  _seenAabbSet.clear();
  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    const cx = Math.floor((from.x + dx * t) / cs);
    const cz = Math.floor((from.z + dz * t) / cs);
    const bucket = cache.losWallGrid.get(cellKey2D(cx, cz));
    if (!bucket) continue;
    for (let i = 0; i < bucket.length; i++) {
      const b = bucket[i];
      if (_seenAabbSet.has(b)) continue;
      _seenAabbSet.add(b);
      if (rayIntersectsAabb(from.x, from.y, from.z, invDx, invDy, invDz, maxT, b)) {
        return true;
      }
    }
  }
  return false;
}

function resolveEnemyCollisions(pos: THREE.Vector3, colliders: AABB[], radius = 0.4) {
  pos.x = THREE.MathUtils.clamp(pos.x, -150, 150);
  pos.z = THREE.MathUtils.clamp(pos.z, -150, 150);
  const cache = getColliderCache(colliders);
  const cs = cache.cellSize;
  const minCx = Math.floor((pos.x - radius) / cs);
  const maxCx = Math.floor((pos.x + radius) / cs);
  const minCz = Math.floor((pos.z - radius) / cs);
  const maxCz = Math.floor((pos.z + radius) / cs);
  _seenAabbSet.clear();

  for (let gx = minCx; gx <= maxCx; gx++) {
    for (let gz = minCz; gz <= maxCz; gz++) {
      const bucket = cache.allGrid.get(cellKey2D(gx, gz));
      if (!bucket) continue;
      for (let i = 0; i < bucket.length; i++) {
        const box = bucket[i];
        if (_seenAabbSet.has(box)) continue;
        _seenAabbSet.add(box);
        if (pos.y + 1.55 < box.minY || pos.y >= box.maxY - 0.14) continue;
        const cx = THREE.MathUtils.clamp(pos.x, box.minX, box.maxX);
        const cz = THREE.MathUtils.clamp(pos.z, box.minZ, box.maxZ);
        const dx = pos.x - cx;
        const dz = pos.z - cz;
        const distSq = dx * dx + dz * dz;
        if (distSq < radius * radius) {
          const dist = Math.sqrt(distSq);
          if (dist > 0.0001) {
            const push = radius - dist;
            pos.x += (dx / dist) * push;
            pos.z += (dz / dist) * push;
          }
        }
      }
    }
  }
}

const _filteredObs: THREE.Object3D[] = [];

function isInTreelessZone(x: number, z: number): boolean {
  return (Math.abs(x) < 90 && z > -94 && z < 52) || (Math.abs(x) < 16 && z >= 46 && z <= 88);
}

function isSegmentBlockedByTerrain(
  from: THREE.Vector3,
  to: THREE.Vector3,
  groundHeightAt: (x: number, z: number, refY?: number) => number
): boolean {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  const horiz = Math.hypot(dx, dz);
  if (horiz < 2.0) return false;
  const steps = Math.min(12, Math.max(4, Math.ceil(horiz / 10)));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const sx = from.x + dx * t;
    const sy = from.y + dy * t;
    const sz = from.z + dz * t;
    const gy = groundHeightAt(sx, sz, sy);
    if (sy < gy - 0.12) {
      return true;
    }
  }
  return false;
}

function hasClearSegment(
  from: THREE.Vector3,
  to: THREE.Vector3,
  raycaster: THREE.Raycaster,
  obstacles: THREE.Object3D[],
  smokeBlocked?: (a: THREE.Vector3, b: THREE.Vector3) => boolean,
  colliders?: AABB[],
  groundHeightAt?: (x: number, z: number, refY?: number) => number
): boolean {
  if (smokeBlocked && smokeBlocked(from, to)) {
    return false;
  }
  if (isSegmentBlockedByStaticWall(from, to, colliders)) {
    return false;
  }
  if (groundHeightAt && isSegmentBlockedByTerrain(from, to, groundHeightAt)) {
    return false;
  }
  _rayDir.subVectors(to, from);
  const rayDist = _rayDir.length();
  if (rayDist <= 0.45) return true;
  _rayDir.divideScalar(rayDist);
  raycaster.set(from, _rayDir);
  raycaster.far = rayDist - 0.35;

  const skipTrees = isInTreelessZone(from.x, from.z) && isInTreelessZone(to.x, to.z);
  const skipTerrain = Boolean(groundHeightAt);
  let targets = obstacles;
  if (skipTrees || skipTerrain) {
    _filteredObs.length = 0;
    for (let i = 0; i < obstacles.length; i++) {
      const o = obstacles[i];
      if (skipTerrain && o.userData?.isTerrain) continue;
      if (
        skipTrees &&
        (o.userData?.isOuterForest ||
          ((o as THREE.InstancedMesh).isInstancedMesh && (o as THREE.InstancedMesh).count > 100))
      ) {
        continue;
      }
      _filteredObs.push(o);
    }
    targets = _filteredObs;
  }

  const hits = raycaster.intersectObjects(targets, false);
  return hits.length === 0;
}

/**
 * Applies Flashbang stun/blind reaction fairly based on distance, solid wall occlusion, and enemy facing angle.
 */
export function applyFlashToEnemies(
  units: EnemyUnit[],
  flashOrigin: THREE.Vector3,
  radius: number,
  raycaster: THREE.Raycaster,
  obstacles: THREE.Object3D[]
): number {
  let affected = 0;
  for (const u of units) {
    if (u.state === 'DEAD') continue;
    const dist = u.position.distanceTo(flashOrigin);
    if (dist > radius) continue;

    _eyeOrigin.set(u.position.x, u.position.y + (u.crouching ? 1.05 : 1.56), u.position.z);
    _targetEye.set(flashOrigin.x, flashOrigin.y + 0.2, flashOrigin.z);
    if (!hasClearSegment(_eyeOrigin, _targetEye, raycaster, obstacles)) {
      continue; // Solid walls/cover block the flashbang cleanly
    }

    _dir.set(flashOrigin.x - u.position.x, 0, flashOrigin.z - u.position.z);
    const dHoriz = _dir.length();
    let facingBonus = 1.0;
    if (dHoriz > 0.2) {
      _dir.divideScalar(dHoriz);
      const lookDot = Math.sin(u.yaw) * _dir.x + Math.cos(u.yaw) * _dir.z;
      facingBonus = lookDot > 0.15 ? 1.0 : lookDot > -0.35 ? 0.65 : 0.42;
    }

    const distFactor = Math.max(0.28, 1 - dist / Math.max(1, radius));
    const stunDuration = (1.6 + 2.4 * distFactor) * facingBonus;
    u.flashTimer = Math.max(u.flashTimer, stunDuration);
    u.burstRemaining = 0;
    u.fireCooldown = Math.max(u.fireCooldown, 0.8);
    u.hitStagger = Math.max(u.hitStagger, 0.9);
    u.hitPart = 'head';
    u.awareness = Math.min(1, u.awareness + 0.5);
    if (u.state === 'IDLE' || u.state === 'PATROL') {
      u.state = 'ALERT';
      u.alertTimer = 0.6;
      u.alertOrigin = u.alertOriginVec.copy(flashOrigin);
    }
    affected++;
  }
  return affected;
}

interface MinimapLosCacheEntry {
  nextAt: number;
  lastPx: number;
  lastPz: number;
  lastYaw: number;
  detected: boolean;
}

const _minimapLosCache = new WeakMap<EnemyUnit, MinimapLosCacheEntry>();

function wrapAngleDelta(a: number, b: number): number {
  let d = ((a - b + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return Math.abs(d);
}

/**
 * Determines whether the player can reasonably detect an enemy for mini-map display:
 * - Never reveals dead units
 * - Never reveals enemies beyond detectionRadius
 * - Never reveals enemies hidden behind walls/cover/terrain (requires clear LOS)
 * - Checks forward/peripheral visual awareness or nearby active threat
 */
export function computeEnemyMinimapDetected(
  unit: EnemyUnit,
  playerPos: THREE.Vector3,
  playerEyeY: number,
  playerViewYaw: number,
  raycaster: THREE.Raycaster,
  obstacles: THREE.Object3D[],
  detectionRadius = MINIMAP_DETECTION_RADIUS,
  smokeBlocked?: (a: THREE.Vector3, b: THREE.Vector3) => boolean,
  colliders?: AABB[],
  groundHeightAt?: (x: number, z: number, refY?: number) => number
): boolean {
  if (unit.state === 'DEAD' || unit.removedFromScene) return false;

  const dx = unit.position.x - playerPos.x;
  const dz = unit.position.z - playerPos.z;
  const horizDist = Math.hypot(dx, dz);
  if (horizDist > detectionRadius) return false;

  if (horizDist > 0.5) {
    const fx = Math.sin(playerViewYaw);
    const fz = Math.cos(playerViewYaw);
    const dot = (fx * dx + fz * dz) / horizDist;
    const reasonablyNoticed =
      dot >= -0.05 ||
      horizDist <= 15 ||
      unit.muzzleFlashTimer > 0 ||
      unit.state === 'COMBAT';
    if (!reasonablyNoticed) return false;
  }

  _eyeOrigin.set(playerPos.x, playerEyeY, playerPos.z);
  _targetEye.set(unit.position.x, unit.position.y + (unit.crouching ? 1.05 : 1.56), unit.position.z);
  if (hasClearSegment(_eyeOrigin, _targetEye, raycaster, obstacles, smokeBlocked, colliders, groundHeightAt)) {
    return true;
  }
  _targetTorso.set(unit.position.x, unit.position.y + (unit.crouching ? 0.65 : 1.12), unit.position.z);
  return hasClearSegment(_eyeOrigin, _targetTorso, raycaster, obstacles, smokeBlocked, colliders, groundHeightAt);
}

const _minimapRayBudgetState = { remaining: 8 };

function computeEnemyMinimapDetectedCached(
  unit: EnemyUnit,
  index: number,
  nowSec: number,
  playerPos: THREE.Vector3,
  playerEyeY: number,
  playerViewYaw: number,
  raycaster: THREE.Raycaster,
  obstacles: THREE.Object3D[],
  detectionRadius: number,
  smokeBlocked?: (a: THREE.Vector3, b: THREE.Vector3) => boolean,
  colliders?: AABB[],
  groundHeightAt?: (x: number, z: number, refY?: number) => number
): boolean {
  if (unit.state === 'DEAD' || unit.removedFromScene) return false;
  const cached = _minimapLosCache.get(unit);
  if (
    cached &&
    unit.muzzleFlashTimer <= 0 &&
    nowSec < cached.nextAt &&
    Math.hypot(playerPos.x - cached.lastPx, playerPos.z - cached.lastPz) < 1.5 &&
    wrapAngleDelta(playerViewYaw, cached.lastYaw) < 0.42
  ) {
    return cached.detected;
  }
  // Cap per-frame minimap LOS raycasts so cold-cache frames or camera sweeps never cause CPU spikes
  if (_minimapRayBudgetState.remaining <= 0 && unit.muzzleFlashTimer <= 0) {
    if (cached) {
      return cached.detected;
    }
    _minimapLosCache.set(unit, {
      nextAt: nowSec + 0.04 + (index % 8) * 0.02,
      lastPx: playerPos.x,
      lastPz: playerPos.z,
      lastYaw: playerViewYaw,
      detected: false,
    });
    return false;
  }
  _minimapRayBudgetState.remaining--;
  const det = computeEnemyMinimapDetected(
    unit,
    playerPos,
    playerEyeY,
    playerViewYaw,
    raycaster,
    obstacles,
    detectionRadius,
    smokeBlocked,
    colliders,
    groundHeightAt
  );
  // Stagger refresh window (0.16s - 0.30s) across enemy indices so raycasts spread smoothly across frames
  const stagger = 0.16 + ((index % 7) * 0.02);
  if (cached) {
    cached.nextAt = nowSec + stagger;
    cached.lastPx = playerPos.x;
    cached.lastPz = playerPos.z;
    cached.lastYaw = playerViewYaw;
    cached.detected = det;
  } else {
    _minimapLosCache.set(unit, {
      nextAt: nowSec + stagger,
      lastPx: playerPos.x,
      lastPz: playerPos.z,
      lastYaw: playerViewYaw,
      detected: det,
    });
  }
  return det;
}

export function updateMinimapEnemyDetection(
  units: EnemyUnit[],
  playerPos: THREE.Vector3,
  playerEyeY: number,
  playerViewYaw: number,
  raycaster: THREE.Raycaster,
  obstacles: THREE.Object3D[],
  isPlaying: boolean,
  detectionRadius = MINIMAP_DETECTION_RADIUS,
  smokeBlocked?: (a: THREE.Vector3, b: THREE.Vector3) => boolean,
  colliders?: AABB[],
  groundHeightAt?: (x: number, z: number, refY?: number) => number
) {
  const nowSec = performance.now() * 0.001;
  _minimapRayBudgetState.remaining = 6;
  for (let i = 0; i < units.length; i++) {
    const u = units[i];
    if (!isPlaying || u.state === 'DEAD' || u.removedFromScene) {
      u.minimapDetected = false;
      continue;
    }
    u.minimapDetected = computeEnemyMinimapDetectedCached(
      u,
      i,
      nowSec,
      playerPos,
      playerEyeY,
      playerViewYaw,
      raycaster,
      obstacles,
      detectionRadius,
      smokeBlocked,
      colliders,
      groundHeightAt
    );
  }
}

function findBestCoverSpot(
  unit: EnemyUnit,
  threatPos: THREE.Vector3,
  coverSpots: CoverSpot[],
  units: EnemyUnit[],
  preferRetreat = false,
  elapsed = 0,
  colliders?: AABB[],
  navGrid?: NavGrid,
  assignedTower?: TowerNavData
): number {
  let bestIdx = -1;
  let bestScore = Infinity;
  const curDistToThreat = unit.position.distanceTo(threatPos);
  const onTowerDeck = Boolean(
    assignedTower && Math.abs(unit.position.y - assignedTower.deckY) < 1.25
  );

  for (let i = 0; i < coverSpots.length; i++) {
    if (i === unit.failedCoverIndex && elapsed < unit.failedCoverUntil) continue;
    const spot = coverSpots[i];
    if (Math.abs(spot.position.y - unit.position.y) > 2.2) continue;

    // Tower units must only choose cover spots strictly inside their deck perimeter
    if (unit.role === 'tower') {
      if (!assignedTower || !onTowerDeck) continue;
      if (
        spot.position.x < assignedTower.deckBounds.minX ||
        spot.position.x > assignedTower.deckBounds.maxX ||
        spot.position.z < assignedTower.deckBounds.minZ ||
        spot.position.z > assignedTower.deckBounds.maxZ
      ) {
        continue;
      }
    }

    const distFromEnemy = unit.position.distanceTo(spot.position);
    if (distFromEnemy > (unit.role === 'interior' ? 9.5 : 21)) continue;

    if (
      unit.role === 'interior' &&
      isSegmentBlockedByStaticWall(unit.position, spot.position, colliders)
    ) {
      continue;
    }

    if (
      unit.role !== 'tower' &&
      unit.role !== 'interior' &&
      navGrid &&
      !isGridPointOpen(navGrid, spot.position.x, spot.position.z)
    ) {
      // Allow spot slightly next to wall if unit can approach it, otherwise skip deeply embedded cell
      if (distFromEnemy > 3.0 && isSegmentBlockedByStaticWall(unit.position, spot.position, colliders)) {
        // Still allow if NavGrid can route around; skip only if very far behind walls while retreating close
        if (distFromEnemy > 15) continue;
      }
    }

    let claimed = false;
    for (const other of units) {
      if (other !== unit && other.state !== 'DEAD' && other.coverSpotIndex === i) {
        claimed = true;
        break;
      }
    }
    if (claimed) continue;

    _dir.subVectors(threatPos, spot.position);
    _dir.y = 0;
    const dThreat = _dir.length();
    if (dThreat < 5.0 || dThreat > unit.profile.maxWeaponRange) continue;
    _dir.divideScalar(dThreat);

    const blockAlignment = _dir.x * spot.normal.x + _dir.z * spot.normal.z;
    if (blockAlignment < 0.2) continue;

    let score = distFromEnemy - blockAlignment * 6.0;
    if (preferRetreat && dThreat > curDistToThreat) {
      score -= Math.min(8, (dThreat - curDistToThreat) * 0.7);
    }
    if (score < bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestIdx;
}

function checkTargetLineOfSight(
  u: EnemyUnit,
  target: AIPlayerTarget,
  raycaster: THREE.Raycaster,
  obstacles: THREE.Object3D[],
  isPlaying: boolean,
  smokeBlocked?: (a: THREE.Vector3, b: THREE.Vector3) => boolean,
  colliders?: AABB[],
  groundHeightAt?: (x: number, z: number, refY?: number) => number
): { canSee: boolean; distToTarget: number; maxSight: number } {
  const distToTarget = u.position.distanceTo(target.position);
  const movementBoost = 1 + target.speedRatio * 0.36;
  const stealthFactor = target.inCover
    ? 0.52
    : target.prone
      ? 0.44
      : target.crouching
        ? 0.72
        : 1.0;
  const maxSight = u.archetypeCfg.sightRange * stealthFactor * movementBoost;

  if (!isPlaying || !target.alive || distToTarget >= maxSight || u.flashTimer > 0) {
    return { canSee: false, distToTarget, maxSight };
  }

  _dir.subVectors(target.position, u.position);
  _dir.y = 0;
  if (_dir.lengthSq() <= 0.001) {
    return { canSee: false, distToTarget, maxSight };
  }
  _dir.normalize();

  const effectiveLookYaw = u.yaw + u.headYaw * 0.65;
  const dot = Math.sin(effectiveLookYaw) * _dir.x + Math.cos(effectiveLookYaw) * _dir.z;

  const isEngaged =
    u.state === 'COMBAT' || u.state === 'CHASE' || u.state === 'TAKE_COVER';
  // Snipers keep long observation reach downrange but narrower calm FOV & weaker close peripheral awareness
  const calmBaseFov =
    u.archetype === 'sniper'
      ? Math.max(0.46, 0.64 - target.speedRatio * 0.16)
      : Math.max(0.22, 0.44 - target.speedRatio * 0.20);
  const fovThreshold = isEngaged
    ? -0.52
    : u.state === 'ALERT'
      ? (u.archetype === 'sniper' ? 0.12 : -0.05)
      : calmBaseFov;

  const horizDist = Math.hypot(
    target.position.x - u.position.x,
    target.position.z - u.position.z
  );
  const vertDiff = Math.abs(target.position.y - u.position.y);
  // Prevent tower snipers from auto-spotting sneaky crouched players directly beneath tower overhang
  if (
    u.archetype === 'sniper' &&
    !isEngaged &&
    vertDiff > 4.2 &&
    horizDist < 9.5 &&
    (target.crouching || target.prone || target.speedRatio < 0.72)
  ) {
    return { canSee: false, distToTarget, maxSight };
  }

  const closeAwarenessDist = u.archetype === 'sniper' ? 3.2 : 5.2;
  const sprintingNearby = target.speedRatio > 0.78 && distToTarget < 10.5;
  if (dot <= fovThreshold && distToTarget >= closeAwarenessDist && !sprintingNearby) {
    return { canSee: false, distToTarget, maxSight };
  }

  _eyeOrigin.set(u.position.x, u.position.y + (u.crouching ? 1.05 : 1.56), u.position.z);
  _targetEye.set(
    target.position.x,
    target.position.y + (target.prone ? 0.34 : target.crouching ? 0.92 : 1.48),
    target.position.z
  );
  _targetTorso.set(
    target.position.x,
    target.position.y + (target.prone ? 0.24 : target.crouching ? 0.62 : 1.06),
    target.position.z
  );

  const seeHead = hasClearSegment(
    _eyeOrigin,
    _targetEye,
    raycaster,
    obstacles,
    smokeBlocked,
    colliders,
    groundHeightAt
  );
  if (seeHead) {
    return { canSee: true, distToTarget, maxSight };
  }
  if (!isEngaged && distToTarget > 32) {
    return { canSee: false, distToTarget, maxSight };
  }
  const seeTorso = hasClearSegment(
    _eyeOrigin,
    _targetTorso,
    raycaster,
    obstacles,
    smokeBlocked,
    colliders,
    groundHeightAt
  );
  return { canSee: seeTorso, distToTarget, maxSight };
}

function tryEnemyShoot(
  u: EnemyUnit,
  delta: number,
  target: AIPlayerTarget,
  distToTarget: number,
  raycaster: THREE.Raycaster,
  obstacles: THREE.Object3D[],
  fireEvents: EnemyFireEvent[],
  difficulty: DifficultyTuning,
  colliders?: AABB[]
) {
  if (!target.alive || distToTarget > u.profile.maxWeaponRange) return;
  if (u.reloading || u.crouching || !u.canSeePlayer || u.flashTimer > 0) return;

  if (u.reactionTimer > 0) {
    u.reactionTimer -= delta;
    return;
  }

  u.fireCooldown -= delta;
  if (u.fireCooldown > 0 || u.mag <= 0) return;

  u.rig.root.updateMatrixWorld(true);
  u.rig.muzzlePoint.getWorldPosition(_muzzleWorld);

  const aimPointY =
    target.position.y + (target.prone ? 0.30 : target.crouching ? 0.80 : 1.24);
  _shotDir.set(
    target.position.x - _muzzleWorld.x,
    aimPointY - _muzzleWorld.y,
    target.position.z - _muzzleWorld.z
  );
  const shotDist = Math.max(0.5, _shotDir.length());
  _shotDir.divideScalar(shotDist);

  // Never shoot through solid walls or cover; if standing behind waist/tower parapet and muzzle clips close parapet (<2.5m), raise fire line to shoulder height (y+1.50) when clear
  const muzzleClear = hasClearSegment(
    _muzzleWorld,
    _targetTorso.set(target.position.x, aimPointY, target.position.z),
    raycaster,
    obstacles,
    undefined,
    colliders
  );
  if (!muzzleClear) {
    _eyeOrigin.set(u.position.x, u.position.y + 1.52, u.position.z);
    const shoulderClear =
      !u.crouching &&
      hasClearSegment(
        _eyeOrigin,
        _targetEye.set(
          target.position.x,
          target.position.y + (target.prone ? 0.34 : target.crouching ? 0.90 : 1.44),
          target.position.z
        ),
        raycaster,
        obstacles,
        undefined,
        colliders
      );
    if (!shoulderClear) {
      return;
    }
    _muzzleWorld.y = Math.max(_muzzleWorld.y, u.position.y + 1.46);
    _shotDir.set(
      target.position.x - _muzzleWorld.x,
      _targetEye.y - _muzzleWorld.y,
      target.position.z - _muzzleWorld.z
    );
    const raisedDist = Math.max(0.5, _shotDir.length());
    _shotDir.divideScalar(raisedDist);
  }

  if (u.burstRemaining <= 0) {
    const span = u.profile.burstMax - u.profile.burstMin + 1;
    u.burstRemaining = u.profile.burstMin + Math.floor(Math.random() * span);
  }
  u.burstRemaining--;
  if (u.burstRemaining <= 0) {
    u.burstsFired++;
  }
  u.mag--;
  u.fireCooldown =
    u.burstRemaining > 0
      ? u.profile.shotDelay
      : u.profile.burstPauseMin +
        Math.random() * (u.profile.burstPauseMax - u.profile.burstPauseMin);

  u.recoil = 1.0;
  u.burstSpread = Math.min(0.06, u.burstSpread + (u.weaponId === 'dmr' ? 0.014 : 0.010));
  u.muzzleFlashTimer = 0.05;
  u.rig.muzzleFlash.visible = true;
  u.rig.muzzleFlash.rotation.z = Math.random() * Math.PI * 2;

  const movePenalty = target.speedRatio * 0.028;
  const coverPenalty = target.inCover
    ? 0.026
    : target.prone
      ? 0.022
      : target.crouching
        ? 0.012
        : 0;
  const woundedPenalty = u.health < u.maxHealth * 0.45 ? 0.018 : 0;
  const suppressPenalty = u.tacticalRole === 'suppress' ? 0.008 : 0;
  const totalSpread = Math.max(
    0.018,
    (u.profile.baseSpread + movePenalty + coverPenalty + woundedPenalty + suppressPenalty + u.burstSpread) *
      difficulty.spreadMult
  );

  _rightVec.crossVectors(_shotDir, _upVec).normalize();
  const spreadX = (Math.random() - 0.5) * 2 * totalSpread;
  const spreadY = (Math.random() - 0.5) * 2 * totalSpread * 0.72;
  _shotDir.addScaledVector(_rightVec, spreadX);
  _shotDir.y += spreadY;
  _shotDir.normalize();

  raycaster.set(_muzzleWorld, _shotDir);
  raycaster.far = Math.min(130, shotDist + 18);
  const worldHits = raycaster.intersectObjects(obstacles, false);
  const blockerDist = worldHits.length > 0 ? worldHits[0].distance : Infinity;

  const toTargetX = target.position.x - _muzzleWorld.x;
  const toTargetY = aimPointY - _muzzleWorld.y;
  const toTargetZ = target.position.z - _muzzleWorld.z;
  const proj = toTargetX * _shotDir.x + toTargetY * _shotDir.y + toTargetZ * _shotDir.z;

  let hitPlayer = false;
  let endPoint: THREE.Vector3;
  let hitSurface: EnemyFireEvent['hitSurface'];
  let hitNormal: THREE.Vector3 | undefined;

  const hitRadius = target.inCover
    ? 0.24
    : target.prone
      ? 0.24
      : target.crouching
        ? 0.31
        : 0.39;
  if (proj > 0 && proj < blockerDist) {
    const closestX = _muzzleWorld.x + _shotDir.x * proj;
    const closestY = _muzzleWorld.y + _shotDir.y * proj;
    const closestZ = _muzzleWorld.z + _shotDir.z * proj;
    const missDist = Math.hypot(
      closestX - target.position.x,
      (closestY - aimPointY) * 0.72,
      closestZ - target.position.z
    );
    if (missDist <= hitRadius) {
      hitPlayer = true;
    }
  }

  if (hitPlayer) {
    endPoint = new THREE.Vector3(
      _muzzleWorld.x + _shotDir.x * proj,
      _muzzleWorld.y + _shotDir.y * proj,
      _muzzleWorld.z + _shotDir.z * proj
    );
  } else if (worldHits.length > 0) {
    const wh = worldHits[0];
    endPoint = wh.point.clone();
    const surf = wh.object.userData?.surfaceType;
    if (surf === 'metal' || surf === 'concrete' || surf === 'wood' || surf === 'ground') {
      hitSurface = surf;
    } else {
      hitSurface = 'concrete';
    }
    if (wh.face) {
      hitNormal = wh.face.normal.clone().transformDirection(wh.object.matrixWorld).normalize();
    }
  } else {
    endPoint = _muzzleWorld.clone().addScaledVector(_shotDir, Math.min(95, shotDist + 14));
  }

  fireEvents.push({
    weaponId: u.weaponId,
    targetPlayerId: target.id,
    muzzlePos: _muzzleWorld.clone(),
    targetPos: endPoint,
    hitPlayer,
    hitSurface,
    hitNormal,
    hitDistance: worldHits.length > 0 ? worldHits[0].distance : undefined,
    damage: u.profile.baseDamage + Math.floor(Math.random() * 4),
    distance: distToTarget,
  });
}

function buildWeaponProfileForUnit(u: EnemyUnit, weaponId: WeaponId): EnemyWeaponProfile {
  const baseProfile = ENEMY_WEAPON_PROFILES[weaponId];
  const cfg = u.archetypeCfg;
  const isCustomWeapon = weaponId !== cfg.weaponKey;
  return {
    ...baseProfile,
    preferredMinDist: isCustomWeapon ? baseProfile.preferredMinDist : cfg.preferredMinDist,
    preferredMaxDist: isCustomWeapon ? baseProfile.preferredMaxDist : cfg.preferredMaxDist,
    minStandoffDist: isCustomWeapon ? baseProfile.minStandoffDist : cfg.minStandoffDist,
    baseSpread: isCustomWeapon ? baseProfile.baseSpread : cfg.baseSpread,
    baseDamage: isCustomWeapon ? baseProfile.baseDamage : cfg.baseDamage,
    burstMin: isCustomWeapon ? baseProfile.burstMin : cfg.burstMin,
    burstMax: isCustomWeapon ? baseProfile.burstMax : cfg.burstMax,
    maxWeaponRange: Math.max(baseProfile.maxWeaponRange, cfg.sightRange + 6),
  };
}

function startEnemyWeaponSwitch(u: EnemyUnit, nextWeapon: WeaponId) {
  if (u.switching || u.weaponId === nextWeapon) return;
  u.magByWeapon[u.weaponId] = u.mag;
  u.reloading = false;
  u.reloadTimer = 0;
  u.burstRemaining = 0;
  u.switching = true;
  u.switchTimer = 0;
  u.switchDuration = 0.42;
  u.pendingWeaponId = nextWeapon;
}

function updateEnemyWeaponSwitch(u: EnemyUnit, delta: number) {
  if (!u.switching) return;
  u.switchTimer += delta;
  if (u.pendingWeaponId && u.switchTimer >= u.switchDuration * 0.42) {
    const targetWeapon = u.pendingWeaponId;
    u.pendingWeaponId = null;
    u.weaponId = targetWeapon;
    u.profile = buildWeaponProfileForUnit(u, targetWeapon);
    u.maxMag = u.profile.maxMag;
    u.reloadDuration = u.profile.reloadDuration;
    u.mag = u.magByWeapon[targetWeapon] ?? u.maxMag;
    u.burstSpread = 0;
    u.fireCooldown = Math.min(u.fireCooldown, 0.18);
    setActiveWeaponMesh(u.rig, targetWeapon);
  }
  if (u.switchTimer >= u.switchDuration) {
    u.switching = false;
    u.switchTimer = 0;
  }
}

function applyEnemyGroundStep(
  u: EnemyUnit,
  groundHeightAt: (x: number, z: number, refY?: number) => number,
  delta: number
) {
  const groundY = groundHeightAt(u.position.x, u.position.z, u.position.y);
  if (u.position.y > groundY + 0.18) {
    u.grounded = false;
    u.verticalVel = Math.max(-24, u.verticalVel - 22 * delta);
    u.position.y += u.verticalVel * delta;
    if (u.position.y <= groundY) {
      u.landingImpact = Math.min(1, Math.abs(u.verticalVel) / 8.5);
      u.position.y = groundY;
      u.verticalVel = 0;
      u.grounded = true;
    }
  } else {
    if (!u.grounded && u.verticalVel < -1.2) {
      u.landingImpact = Math.min(1, Math.abs(u.verticalVel) / 8.5);
    }
    u.position.y = groundY;
    u.verticalVel = 0;
    u.grounded = true;
  }
}

function clampTowerDeckXZ(
  pos: THREE.Vector3,
  tower: TowerNavData | undefined,
  active: boolean
): void {
  if (!tower || !active) return;
  const inset = 0.14;
  const minX = tower.deckBounds.minX + inset;
  const maxX = tower.deckBounds.maxX - inset;
  const minZ = tower.deckBounds.minZ + inset;
  const maxZ = tower.deckBounds.maxZ - inset;
  if (minX <= maxX) pos.x = THREE.MathUtils.clamp(pos.x, minX, maxX);
  if (minZ <= maxZ) pos.z = THREE.MathUtils.clamp(pos.z, minZ, maxZ);
}

function syncUnitTacticalState(u: EnemyUnit) {
  if (u.state === 'DEAD') {
    u.tacticalState = 'DEAD';
  } else if (u.state === 'COMBAT' || u.state === 'CHASE' || u.state === 'TAKE_COVER') {
    u.tacticalState = 'COMBAT';
  } else if (u.state === 'ALERT') {
    if (u.investigatePhase === 'search') {
      u.tacticalState = 'SEARCHING';
    } else if (u.alertReactionTimer > 0 && u.alertStage === 'combat') {
      u.tacticalState = 'ALERT';
    } else if (u.investigatePhase === 'investigate') {
      u.tacticalState = 'INVESTIGATING';
    } else if (u.alertStage === 'escalated') {
      u.tacticalState = 'ALERT';
    } else {
      u.tacticalState = 'SUSPICIOUS';
    }
  } else {
    u.tacticalState = u.returningHome ? 'RETURN_TO_PATROL' : 'PATROL';
  }
}

function updateUnitReload(
  u: EnemyUnit,
  delta: number,
  distToTarget = Infinity,
  allowStart = true
) {
  if (u.switching) return;
  if (u.reloading) {
    u.reloadTimer += delta;
    if (u.reloadTimer >= u.reloadDuration) {
      u.mag = u.maxMag;
      u.magByWeapon[u.weaponId] = u.mag;
      u.reloading = false;
      u.reloadTimer = 0;
      u.burstSpread = 0;
    }
  } else if (
    allowStart &&
    (u.mag <= 0 ||
      (!u.canSeePlayer && u.mag <= Math.max(2, Math.floor(u.maxMag * 0.25))))
  ) {
    // Draw backup sidearm if pressured close with empty primary sniper/shotgun/guard rifle
    if (
      u.mag <= 0 &&
      u.backupWeaponId &&
      u.weaponId === u.primaryWeaponId &&
      u.canSeePlayer &&
      distToTarget < 13.5 &&
      (u.magByWeapon[u.backupWeaponId] ?? ENEMY_WEAPON_PROFILES[u.backupWeaponId].maxMag) > 0
    ) {
      startEnemyWeaponSwitch(u, u.backupWeaponId);
      return;
    }
    u.reloading = true;
    u.reloadTimer = 0;
    u.burstRemaining = 0;
  }
}

function assignSquadTacticalRoles(
  units: EnemyUnit[],
  targetMap: Map<string, AIPlayerTarget>,
  difficulty: DifficultyTuning
) {
  _squadGroups.clear();
  for (const u of units) {
    if (u.state === 'DEAD') continue;
    if (u.state !== 'COMBAT' && u.state !== 'CHASE' && u.state !== 'TAKE_COVER') {
      u.tacticalRole = u.archetype === 'rusher' ? 'push' : 'investigate';
      continue;
    }
    let list = _squadGroups.get(u.squadId);
    if (!list) {
      list = [];
      _squadGroups.set(u.squadId, list);
    }
    list.push(u);
  }

  for (const members of _squadGroups.values()) {
    let pushCount = 0;
    let flankCount = 0;
    let coverCount = 0;
    let flankToggle: -1 | 1 = 1;

    for (const u of members) {
      if (u.role === 'tower') {
        u.tacticalRole = 'suppress';
        continue;
      }
      if (u.role === 'interior') {
        u.tacticalRole = u.health < u.maxHealth * 0.5 ? 'hold_cover' : 'suppress';
        continue;
      }

      const tgt = u.targetPlayerId ? targetMap.get(u.targetPlayerId) : undefined;
      const wounded = u.health < u.maxHealth * u.archetypeCfg.retreatHealthRatio;

      if (wounded || u.reloading) {
        u.tacticalRole = 'hold_cover';
        u.retreating = wounded;
        coverCount++;
        continue;
      }
      u.retreating = false;

      if (u.archetype === 'rusher' && pushCount < difficulty.maxSimultaneousPushers) {
        u.tacticalRole = 'push';
        pushCount++;
      } else if (
        (tgt?.inCover || !u.canSeePlayer || members.length >= 2) &&
        flankCount < 2 &&
        u.archetype !== 'heavy'
      ) {
        u.tacticalRole = 'flank';
        u.flankSign = flankToggle;
        flankToggle = flankToggle === 1 ? -1 : 1;
        flankCount++;
      } else if (coverCount === 0 && u.archetype !== 'rusher') {
        u.tacticalRole = 'hold_cover';
        coverCount++;
      } else if (pushCount < difficulty.maxSimultaneousPushers && u.archetype === 'soldier') {
        u.tacticalRole = 'push';
        pushCount++;
      } else {
        u.tacticalRole = 'suppress';
      }
    }
  }
}

export interface StepEnemiesAIParams {
  delta: number;
  elapsed: number;
  players: AIPlayerTarget[];
  difficulty?: AIDifficulty;
  raycaster: THREE.Raycaster;
  obstacles: THREE.Object3D[];
  colliders: AABB[];
  coverSpots: CoverSpot[];
  groundHeightAt: (x: number, z: number, refY?: number) => number;
  isPlaying: boolean;
  smokeVisionBlocked?: (a: THREE.Vector3, b: THREE.Vector3) => boolean;
  grenadeDangers?: readonly GrenadeDangerZone[];
  navGrid?: NavGrid;
  towerNavMap?: Map<string, TowerNavData>;
  skipMinimapDetection?: boolean;
  cameraPosition?: THREE.Vector3;
  cameraForward?: THREE.Vector3;
}

const _playerLookup = new Map<string, AIPlayerTarget>();
const _farCalmAccum = new WeakMap<EnemyUnit, number>();
const _farPoseFlip = new WeakMap<EnemyUnit, boolean>();
const _throttledUnits = new Set<EnemyUnit>();
const _farUnitsSet = new Set<EnemyUnit>();
const _reusableSnapshots: EnemySnapshot[] = [];
const MAX_ASTAR_PER_FRAME = 3;

export function stepEnemiesAI(
  units: EnemyUnit[],
  params: StepEnemiesAIParams
): {
  fireEvents: EnemyFireEvent[];
  alertLevel: 'CLEAR' | 'SUSPICIOUS' | 'ESCALATED' | 'HOSTILE';
  alertTriggered: 'combat' | 'escalated' | 'suspicious' | null;
  snapshots: EnemySnapshot[];
} {
  const {
    delta,
    elapsed,
    players,
    raycaster,
    obstacles,
    colliders,
    coverSpots,
    groundHeightAt,
    isPlaying,
    smokeVisionBlocked,
    grenadeDangers,
    navGrid,
    towerNavMap,
    skipMinimapDetection = false,
    cameraPosition,
    cameraForward,
  } = params;
  const difficulty = AI_DIFFICULTY_TUNING[params.difficulty ?? 'normal'];
  const fireEvents: EnemyFireEvent[] = [];
  let anyCombat = false;
  let anyEscalated = false;
  let anyAlert = false;
  let alertTriggered: 'combat' | 'escalated' | 'suspicious' | null = null;
  let astarUsedThisFrame = 0;

  _playerLookup.clear();
  _targetClaimCounts.clear();
  for (const p of players) {
    _playerLookup.set(p.id, p);
  }
  for (const u of units) {
    if (
      u.state !== 'DEAD' &&
      u.targetPlayerId &&
      (u.state === 'COMBAT' || u.state === 'CHASE' || u.state === 'TAKE_COVER')
    ) {
      _targetClaimCounts.set(
        u.targetPlayerId,
        (_targetClaimCounts.get(u.targetPlayerId) ?? 0) + 1
      );
    }
  }

  _throttledUnits.clear();
  _farUnitsSet.clear();

  for (const u of units) {
    try {
      // Coordinate NaN/Infinity recovery guard so corrupted state can never crash or lock frames
      if (
        !Number.isFinite(u.position.x) ||
        !Number.isFinite(u.position.y) ||
        !Number.isFinite(u.position.z) ||
        !Number.isFinite(u.yaw)
      ) {
        const safeWp = u.waypoints[0];
        if (safeWp && Number.isFinite(safeWp.x) && Number.isFinite(safeWp.z)) {
          u.position.copy(safeWp);
        } else {
          u.position.set(0, groundHeightAt(0, 0, 0), 0);
        }
        u.yaw = 0;
        u.verticalVel = 0;
        u.grounded = true;
        u.navPath.length = 0;
      }
      // DEAD STATE
      if (u.health <= 0 && u.state !== 'DEAD') {
        u.state = 'DEAD';
        u.tacticalState = 'DEAD';
      }
      if (u.state === 'DEAD') {
        u.tacticalState = 'DEAD';
        u.visualHealth = THREE.MathUtils.damp(u.visualHealth, 0, 14, delta);
        u.deathTimer = Math.min(1, u.deathTimer + delta * 2.5);
        u.corpseTimer += delta;
        u.switching = false;
        u.rig.muzzleFlash.visible = false;
        if (u.rig.alertIndicator) u.rig.alertIndicator.visible = false;
        u.canSeePlayer = false;
        u.minimapDetected = false;
        u.crouching = false;
        u.inCover = false;

        if (!u.removedFromScene) {
          updateSoldierPose(u.rig, {
            time: elapsed,
            delta,
            speedRatio: 0,
            crouching: false,
            aiming: false,
            inCover: false,
            recoil: 0,
            reloading: false,
            reloadProgress: 0,
            pitchAim: 0,
            turnRate: 0,
            weaponId: u.weaponId,
            hitDirX: u.hitDirX,
            dead: true,
            deathProgress: u.deathTimer,
          });
          if (u.corpseTimer >= 6.5) {
            u.removedFromScene = true;
            u.rig.root.parent?.remove(u.rig.root);
            disposeSoldierRig(u.rig);
          }
        }
        continue;
      }

      // Compute nearest alive player distance squared once for Android LOD/AI frequency scaling
      let nearestPlayerDistSq = Infinity;
      for (const p of players) {
        if (!p.alive) continue;
        const ddx = u.position.x - p.position.x;
        const ddz = u.position.z - p.position.z;
        const dSq = ddx * ddx + ddz * ddz;
        if (dSq < nearestPlayerDistSq) nearestPlayerDistSq = dSq;
      }
      if (nearestPlayerDistSq > 64 * 64) {
        _farUnitsSet.add(u);
      }
      const isCalmOrReturning =
        (u.state === 'IDLE' || u.state === 'PATROL') &&
        !u.detectedPlayer &&
        u.suspicion <= 0.05;
      const throttleInterval =
        nearestPlayerDistSq > 58 * 58
          ? 0.16
          : nearestPlayerDistSq > 30 * 30
            ? 0.045
            : 0;
      if (isPlaying && isCalmOrReturning && throttleInterval > 0 && delta < throttleInterval) {
        const nextAcc = (_farCalmAccum.get(u) ?? 0) + delta;
        if (nextAcc < throttleInterval) {
          _farCalmAccum.set(u, nextAcc);
          _throttledUnits.add(u);
          u.visualHealth = THREE.MathUtils.damp(u.visualHealth, Math.max(0, u.health), 12, delta);
          u.recoil = Math.max(0, u.recoil - delta * 6.5);
          u.hitStagger = Math.max(0, u.hitStagger - delta * 3.4);
          u.staggerSlowTimer = Math.max(0, u.staggerSlowTimer - delta);
          u.landingImpact = Math.max(0, u.landingImpact - delta * 4.5);
          continue;
        }
        _farCalmAccum.set(u, 0);
      }

      u.visualHealth = THREE.MathUtils.damp(u.visualHealth, Math.max(0, u.health), 12, delta);
      u.recoil = Math.max(0, u.recoil - delta * 6.5);
      u.burstSpread = Math.max(0, u.burstSpread - delta * 0.035);
      u.hitStagger = Math.max(0, u.hitStagger - delta * 3.4);
      u.staggerSlowTimer = Math.max(0, u.staggerSlowTimer - delta);
      u.alertReactionTimer = Math.max(0, u.alertReactionTimer - delta);
      u.landingImpact = Math.max(0, u.landingImpact - delta * 4.5);
      u.flashTimer = Math.max(0, u.flashTimer - delta);
      u.calloutCooldown = Math.max(0, u.calloutCooldown - delta);
      u.repositionCooldown = Math.max(0, u.repositionCooldown - delta);
      u.navRefreshTimer = Math.max(0, u.navRefreshTimer - delta);
      u.stateHoldTimer = Math.max(0, u.stateHoldTimer - delta);
      u.flankSwitchTimer -= delta * difficulty.flankCadenceMult;
      if (u.flankSwitchTimer <= 0) {
        u.flankSwitchTimer = 3.2 + Math.random() * 2.4;
        u.flankSign = u.flankSign === 1 ? -1 : 1;
      }
      updateEnemyWeaponSwitch(u, delta);

      if (u.muzzleFlashTimer > 0) {
        u.muzzleFlashTimer -= delta;
        if (u.muzzleFlashTimer <= 0) u.rig.muzzleFlash.visible = false;
      }

      // Decay threat scores gently over time
      for (const [pid, tVal] of u.threatByPlayer.entries()) {
        const nextVal = tVal - delta * 2.5;
        if (nextVal <= 0.1) {
          u.threatByPlayer.delete(pid);
        } else {
          u.threatByPlayer.set(pid, nextVal);
        }
      }

      // Staggered LOS raycast interval for Android performance when unit is calm vs engaged
      u.losCheckCooldown -= delta;
      const shouldRunLosRay = u.losCheckCooldown <= 0;
      if (shouldRunLosRay) {
        const isEngaged =
          u.state === 'COMBAT' || u.state === 'CHASE' || u.state === 'TAKE_COVER';
        u.losCheckCooldown = isEngaged ? 0.06 : u.state === 'ALERT' ? 0.09 : 0.16;
      }

      // 1. MULTI-PLAYER FAIR TARGET EVALUATION (NO WALLHACKS)
      let bestTarget: AIPlayerTarget | null = null;
      let bestScore = -Infinity;
      let bestHasLos = false;
      let bestDist = Infinity;
      let bestMaxSight = u.archetypeCfg.sightRange;

      for (const p of players) {
        if (!p.alive || !isPlaying) {
          u.cachedLosByPlayer.set(p.id, false);
          u.lastKnownByPlayer.delete(p.id);
          continue;
        }

        let hasLos = u.cachedLosByPlayer.get(p.id) ?? false;
        let dist = u.position.distanceTo(p.position);
        let maxSight = u.archetypeCfg.sightRange;

        if (shouldRunLosRay || (p.speedRatio > 0.78 && dist < 12)) {
          const losRes = checkTargetLineOfSight(
            u,
            p,
            raycaster,
            obstacles,
            isPlaying,
            smokeVisionBlocked,
            colliders,
            groundHeightAt
          );
          hasLos = losRes.canSee;
          dist = losRes.distToTarget;
          maxSight = losRes.maxSight;
          u.cachedLosByPlayer.set(p.id, hasLos);
        }

        if (hasLos) {
          const existingMem = u.lastKnownByPlayer.get(p.id);
          if (existingMem) {
            existingMem.x = p.position.x;
            existingMem.y = p.position.y;
            existingMem.z = p.position.z;
            existingMem.memoryTimer = 9.0;
            existingMem.confirmedLOS = true;
          } else {
            u.lastKnownByPlayer.set(p.id, {
              x: p.position.x,
              y: p.position.y,
              z: p.position.z,
              memoryTimer: 9.0,
              confirmedLOS: true,
            });
          }
          // Unobstructed close proximity raises base threat organically
          const prevThreat = u.threatByPlayer.get(p.id) ?? 0;
          const proxBoost = THREE.MathUtils.clamp(1 - dist / Math.max(12, maxSight), 0, 1) * 10 * delta;
          u.threatByPlayer.set(p.id, Math.min(100, prevThreat + proxBoost));
        } else {
          const mem = u.lastKnownByPlayer.get(p.id);
          if (mem) {
            mem.confirmedLOS = false;
            mem.memoryTimer -= delta;
            if (mem.memoryTimer <= 0) {
              u.lastKnownByPlayer.delete(p.id);
            }
          }
        }

        // Hidden & unremembered players are invisible to target selection
        const mem = u.lastKnownByPlayer.get(p.id);
        if (!hasLos && !mem) continue;

        const evalX = hasLos ? p.position.x : mem!.x;
        const evalY = hasLos ? p.position.y : mem!.y;
        const evalZ = hasLos ? p.position.z : mem!.z;
        const evalDist = Math.hypot(
          evalX - u.position.x,
          evalY - u.position.y,
          evalZ - u.position.z
        );

        const losBonus = hasLos ? 46 : 8;
        const distScore = THREE.MathUtils.clamp(1 - evalDist / Math.max(18, maxSight * 1.25), 0, 1) * 34;
        const threatScore = Math.min(55, (u.threatByPlayer.get(p.id) ?? 0) * 0.85);
        const aggroScore = Math.min(24, p.recentDamageDealt * 0.25 + p.threatLevel * 18);
        const exposureScore = hasLos ? (p.inCover ? -12 : p.prone ? -8 : 14) : -6;
        const continuityBonus = u.targetPlayerId === p.id ? 9 : 0;

        // Crowd-spreading penalty so squads split targets when multiple players exist
        const existingClaims = _targetClaimCounts.get(p.id) ?? 0;
        const othersClaiming = u.targetPlayerId === p.id ? Math.max(0, existingClaims - 1) : existingClaims;
        const crowdingPenalty = players.length > 1 && othersClaiming >= 1 ? othersClaiming * 15 : 0;

        const totalScore =
          losBonus + distScore + threatScore + aggroScore + exposureScore + continuityBonus - crowdingPenalty;

        if (totalScore > bestScore) {
          bestScore = totalScore;
          bestTarget = p;
          bestHasLos = hasLos;
          bestDist = evalDist;
          bestMaxSight = maxSight;
        }
      }

      if (bestTarget) {
        if (u.targetPlayerId !== bestTarget.id) {
          if (u.targetPlayerId) {
            const oldC = _targetClaimCounts.get(u.targetPlayerId) ?? 1;
            _targetClaimCounts.set(u.targetPlayerId, Math.max(0, oldC - 1));
          }
          _targetClaimCounts.set(bestTarget.id, (_targetClaimCounts.get(bestTarget.id) ?? 0) + 1);
          u.targetPlayerId = bestTarget.id;
        }
      } else {
        u.targetPlayerId = null;
      }

      const activeTarget = bestTarget;
      const activeMem = activeTarget ? u.lastKnownByPlayer.get(activeTarget.id) : undefined;
      const canSeeTarget = Boolean(activeTarget && bestHasLos);
      u.canSeePlayer = canSeeTarget;

      const prevState = u.state;
      const prevStage = u.alertStage;
      if (canSeeTarget && activeTarget) {
        const distNorm = THREE.MathUtils.clamp(
          1 - bestDist / Math.max(12, bestMaxSight),
          0.18,
          1.0
        );
        const speedMult = 1 + activeTarget.speedRatio * 1.3;
        const stealthMult = activeTarget.inCover ? 0.52 : activeTarget.crouching ? 0.7 : 1.0;
        const detectRate =
          (1.22 + distNorm * 2.45) * speedMult * stealthMult * difficulty.detectionRateMult;
        u.awareness = Math.min(1, u.awareness + detectRate * delta);
        u.suspicion = Math.min(1, Math.max(u.suspicion + detectRate * 0.92 * delta, u.awareness));

        u.alertOrigin = u.alertOriginVec.copy(activeTarget.position);
        u.memoryTimer = 9.0;

        if (u.state === 'IDLE' || u.state === 'PATROL') {
          if (u.awareness >= STEALTH_SOUND_CONFIG.suspicionNoticeThreshold) {
            u.state = 'ALERT';
            u.returningHome = false;
            u.searchTimer = 0;
            u.searchPoint = null;
            u.searchSweepIndex = 0;
            u.searchStuckTimer = 0;
            u.searchRefX = u.position.x;
            u.searchRefZ = u.position.z;
            u.navPath.length = 0;
            u.alertStage =
              u.suspicion >= STEALTH_SOUND_CONFIG.suspicionEscalatedThreshold
                ? 'escalated'
                : 'suspicious';
            u.investigatePhase = 'turn';
            u.investigateTimer = STEALTH_SOUND_CONFIG.investigationTurnSeconds;
            u.alertTimer = STEALTH_SOUND_CONFIG.investigationWalkSeconds * difficulty.reactionMult;
            u.alertReactionTimer = 0.28;
            u.stateHoldTimer = 0.45;
            u.reactionTimer = (0.28 + Math.random() * 0.16) * difficulty.reactionMult;
          }
        } else if (u.state === 'ALERT') {
          if (
            u.suspicion >= STEALTH_SOUND_CONFIG.suspicionEscalatedThreshold &&
            u.alertStage === 'suspicious'
          ) {
            u.alertStage = 'escalated';
          }
          if (u.awareness >= STEALTH_SOUND_CONFIG.suspicionCombatThreshold) {
            u.alertStage = 'combat';
            u.investigatePhase = 'none';
            u.searchTimer = 0;
            u.searchPoint = null;
            u.returningHome = false;
            u.alertReactionTimer = Math.max(u.alertReactionTimer, 0.22);
            u.stateHoldTimer = 0.65;
            u.chaseStuckTimer = 0;
            u.chaseRefX = u.position.x;
            u.chaseRefZ = u.position.z;
            u.detectedPlayer = true;
            u.state = bestDist <= u.profile.maxWeaponRange ? 'COMBAT' : 'CHASE';
          }
        }
      } else {
        u.awareness = Math.max(0, u.awareness - delta * 0.22);
        u.suspicion = Math.max(0, u.suspicion - delta * 0.15);
        if (
          u.state === 'CHASE' ||
          u.state === 'COMBAT' ||
          u.state === 'TAKE_COVER'
        ) {
          u.memoryTimer -= delta;
          if (u.memoryTimer <= 0 && !activeMem && u.stateHoldTimer <= 0) {
            // Transition cleanly into tactical SEARCHING around last-known position + nearby cover (never omniscient)
            u.state = 'ALERT';
            u.alertStage = 'escalated';
            u.investigatePhase = 'search';
            u.searchTimer = 6.5;
            u.investigateTimer = 6.5;
            u.searchSweepIndex = 0;
            u.searchPoint = null;
            u.searchStuckTimer = 0;
            u.searchRefX = u.position.x;
            u.searchRefZ = u.position.z;
            u.stateHoldTimer = 0.65;
            u.coverSpotIndex = -1;
            u.inCover = false;
            u.crouching = false;
            u.detectedPlayer = false;
            u.navPath.length = 0;
            if (!u.alertOrigin) u.alertOrigin = u.alertOriginVec.copy(u.position);
          }
        } else if (u.state === 'ALERT' && u.investigatePhase === 'none') {
          u.memoryTimer -= delta;
          if (u.memoryTimer <= 0 && !activeMem) {
            u.investigatePhase = 'search';
            u.searchTimer = STEALTH_SOUND_CONFIG.searchScanSeconds;
            u.investigateTimer = STEALTH_SOUND_CONFIG.searchScanSeconds;
            u.searchSweepIndex = 0;
            u.searchPoint = null;
            u.searchStuckTimer = 0;
            u.searchRefX = u.position.x;
            u.searchRefZ = u.position.z;
          }
        }
      }

      if (u.state === 'COMBAT' || u.state === 'CHASE' || u.state === 'TAKE_COVER') {
        u.alertStage = 'combat';
        u.returningHome = false;
      }

      syncUnitTacticalState(u);

      if (u.state !== prevState || u.alertStage !== prevStage) {
        if (u.state === 'COMBAT' || u.state === 'CHASE') {
          alertTriggered = 'combat';
        } else if (u.alertStage === 'escalated' && alertTriggered !== 'combat') {
          alertTriggered = 'escalated';
        } else if (
          (u.state === 'ALERT' || u.alertStage === 'suspicious') &&
          alertTriggered === null
        ) {
          alertTriggered = 'suspicious';
        }
      }

      // Bounded Local Voice Warning during Tier 2 Escalation (only immediate squadmates within 15m)
      if (
        isPlaying &&
        u.state === 'ALERT' &&
        u.alertStage === 'escalated' &&
        u.alertOrigin &&
        u.calloutCooldown <= 0
      ) {
        u.calloutCooldown = 5.5;
        for (const mate of units) {
          if (mate === u || mate.state === 'DEAD') continue;
          if (mate.state !== 'IDLE' && mate.state !== 'PATROL') continue;
          if (mate.position.distanceTo(u.position) <= STEALTH_SOUND_CONFIG.localVoiceAlertRange) {
            mate.state = 'ALERT';
            mate.alertStage = 'suspicious';
            mate.investigatePhase = 'turn';
            mate.investigateTimer = STEALTH_SOUND_CONFIG.investigationTurnSeconds;
            mate.alertTimer = STEALTH_SOUND_CONFIG.investigationWalkSeconds;
            mate.suspicion = Math.max(mate.suspicion, 0.36);
            mate.awareness = Math.max(mate.awareness, 0.32);
            mate.memoryTimer = 7.0;
            mate.searchPoint = null;
            mate.searchSweepIndex = 0;
            mate.searchStuckTimer = 0;
            mate.alertOrigin = mate.alertOriginVec.copy(u.alertOrigin);
            if (!mate.targetPlayerId) mate.targetPlayerId = u.targetPlayerId;
            if (alertTriggered === null) alertTriggered = 'suspicious';
          }
        }
      }

      // Squad Radio Communication: Strictly limited range (never alerts the entire map!)
      if (
        isPlaying &&
        activeTarget &&
        (u.state === 'COMBAT' || u.state === 'CHASE' || u.state === 'TAKE_COVER') &&
        canSeeTarget &&
        u.calloutCooldown <= 0
      ) {
        u.calloutCooldown = u.archetype === 'scout' ? 3.5 : 5.4;
        const radioRange =
          u.archetype === 'scout' || u.role === 'tower'
            ? STEALTH_SOUND_CONFIG.scoutRadioCalloutRange
            : STEALTH_SOUND_CONFIG.baseRadioCalloutRange;
        for (const mate of units) {
          if (mate === u || mate.state === 'DEAD') continue;
          const sameSquadBonus = mate.squadId === u.squadId ? 10 : 0;
          const mateDist = mate.position.distanceTo(u.position);
          if (mateDist <= radioRange + sameSquadBonus) {
            const approxX = activeTarget.position.x + (Math.random() - 0.5) * 3.2;
            const approxZ = activeTarget.position.z + (Math.random() - 0.5) * 3.2;
            mate.alertOrigin = mate.alertOriginVec.set(approxX, activeTarget.position.y, approxZ);

            const mateMem = mate.lastKnownByPlayer.get(activeTarget.id);
            if (mateMem) {
              mateMem.x = approxX;
              mateMem.y = activeTarget.position.y;
              mateMem.z = approxZ;
              mateMem.memoryTimer = 8.5;
            } else {
              mate.lastKnownByPlayer.set(activeTarget.id, {
                x: approxX,
                y: activeTarget.position.y,
                z: approxZ,
                memoryTimer: 8.5,
                confirmedLOS: false,
              });
            }

            mate.awareness = Math.max(mate.awareness, 0.72);
            mate.suspicion = Math.max(mate.suspicion, 0.72);
            mate.memoryTimer = 8.5;
            if (mate.state === 'IDLE' || mate.state === 'PATROL') {
              mate.state = 'ALERT';
              mate.alertStage = 'escalated';
              mate.investigatePhase = 'investigate';
              mate.investigateTimer = STEALTH_SOUND_CONFIG.investigationWalkSeconds;
              mate.searchPoint = null;
              mate.searchSweepIndex = 0;
              mate.searchStuckTimer = 0;
              mate.searchRefX = mate.position.x;
              mate.searchRefZ = mate.position.z;
              mate.targetPlayerId = activeTarget.id;
              mate.alertTimer = STEALTH_SOUND_CONFIG.investigationWalkSeconds;
              mate.reactionTimer = (0.45 + Math.random() * 0.22) * difficulty.reactionMult;
              if (alertTriggered !== 'combat') alertTriggered = 'escalated';
            }
          }
        }
      }

      if (u.rig.alertIndicator) {
        const showAlert = u.state === 'ALERT' || (u.detectedPlayer && u.reactionTimer > 0);
        u.rig.alertIndicator.visible = showAlert;
        if (showAlert) {
          const isCombatFlash = u.detectedPlayer && u.reactionTimer > 0;
          const isEscalated = u.alertStage === 'escalated';
          u.rig.alertIndicator.rotation.y =
            -u.yaw + Math.sin(elapsed * (isEscalated ? 9 : 5)) * 0.12;
          const indScale = isCombatFlash ? 1.18 : isEscalated ? 1.04 : 0.78;
          u.rig.alertIndicator.scale.setScalar(indScale);
          if (u.rig.alertMaterial) {
            u.rig.alertMaterial.color.setHex(
              isCombatFlash ? 0xef4444 : isEscalated ? 0xf97316 : 0xfbbf24
            );
            u.rig.alertMaterial.opacity = isEscalated
              ? 0.75 + Math.sin(elapsed * 12) * 0.22
              : 0.88;
          }
        }
      }
    } catch {
      // Per-unit isolation
    }
  }

  // Assign Squad Tactical Roles cleanly across all engaged squads
  assignSquadTacticalRoles(units, _playerLookup, difficulty);

  // Second pass: execute movement, cover, flanking, and shooting
  for (const u of units) {
    if (u.state === 'DEAD' || _throttledUnits.has(u)) continue;
    try {
      const activeTarget = u.targetPlayerId ? _playerLookup.get(u.targetPlayerId) : undefined;
      const activeMem = activeTarget ? u.lastKnownByPlayer.get(activeTarget.id) : undefined;
      const canSeeTarget = Boolean(activeTarget && u.canSeePlayer);

      // Fair target coordinate: LIVE ONLY when unit has direct clear LOS; otherwise last-known position!
      if (canSeeTarget && activeTarget) {
        _fallbackPos.copy(activeTarget.position);
      } else if (activeMem) {
        _fallbackPos.set(activeMem.x, activeMem.y, activeMem.z);
      } else if (u.alertOrigin) {
        _fallbackPos.copy(u.alertOrigin);
      } else {
        _fallbackPos.copy(u.position);
      }
      const distToKnown = u.position.distanceTo(_fallbackPos);

      let speedRatio = 0;
      let targetHeadYaw = 0;
      let isSprinting = false;
      let isWalking = false;
      const staggerSpeedScale = u.staggerSlowTimer > 0 ? 0.52 : 1.0;
      u.pitchAim = 0;

      // Advance any active magazine reload safely across non-dead states so reloading never deadlocks on state exit
      if (u.reloading && u.state !== 'COMBAT' && u.state !== 'CHASE' && u.state !== 'TAKE_COVER') {
        updateUnitReload(u, delta, distToKnown, false);
      }

      // Tactical sidearm vs primary switching (e.g., sniper rushed up close draws pistol; recovers primary at distance)
      if (
        isPlaying &&
        !u.switching &&
        u.backupWeaponId &&
        (u.state === 'COMBAT' || u.state === 'CHASE' || u.state === 'TAKE_COVER')
      ) {
        if (
          u.weaponId === u.primaryWeaponId &&
          u.primaryWeaponId === 'dmr' &&
          canSeeTarget &&
          distToKnown < 8.5 &&
          (u.magByWeapon[u.backupWeaponId] ?? ENEMY_WEAPON_PROFILES[u.backupWeaponId].maxMag) > 0
        ) {
          startEnemyWeaponSwitch(u, u.backupWeaponId);
        } else if (
          u.weaponId === u.backupWeaponId &&
          (!canSeeTarget || distToKnown > 14.5) &&
          (u.magByWeapon[u.primaryWeaponId] ?? 1) > 0
        ) {
          startEnemyWeaponSwitch(u, u.primaryWeaponId);
        }
      }

      // Flashbang disorientation overrides combat actions cleanly
      if (u.flashTimer > 0) {
        u.crouching = false;
        u.inCover = false;
        targetHeadYaw = Math.sin(elapsed * 14.0 + u.position.x) * 0.55;
        if (u.role !== 'tower' && u.role !== 'interior') {
          const stumbleX = Math.sin(elapsed * 3.5 + u.position.z);
          const stumbleZ = Math.cos(elapsed * 3.1 + u.position.x);
          const stumbleStep = u.archetypeCfg.patrolSpeed * 0.55 * delta;
          u.position.x += stumbleX * stumbleStep;
          u.position.z += stumbleZ * stumbleStep;
          resolveEnemyCollisions(u.position, colliders);
          applyEnemyGroundStep(u, groundHeightAt, delta);
          speedRatio = 0.28;
          isWalking = true;
        }
        u.headYaw = THREE.MathUtils.damp(u.headYaw, targetHeadYaw, 10, delta);
        u.rig.root.position.copy(u.position);
        u.rig.root.rotation.y = u.yaw;
        updateSoldierPose(u.rig, {
          time: elapsed + u.position.x * 0.3,
          delta,
          speedRatio,
          walking: isWalking,
          crouching: false,
          aiming: false,
          inCover: false,
          airborne: !u.grounded,
          verticalVel: u.verticalVel,
          landingImpact: u.landingImpact,
          recoil: 0,
          reloading: false,
          reloadProgress: 0,
          pitchAim: -0.25,
          headYaw: u.headYaw,
          turnRate: 0,
          weaponId: u.weaponId,
          hitStagger: Math.max(u.hitStagger, 0.35),
          hitPart: 'head',
          hitDirX: Math.sin(elapsed * 10) * 0.6,
          wounded: u.health < u.maxHealth * 0.45,
          dead: false,
          deathProgress: 0,
        });
        continue;
      }

      // Grenade Evasion: recognize nearby visible/audible armed grenades & move clear (no wallhacks!)
      let evadedGrenade = false;
      const assignedTower =
        u.assignedTowerId && towerNavMap ? towerNavMap.get(u.assignedTowerId) : undefined;
      const onTowerDeck = Boolean(
        assignedTower && Math.abs(u.position.y - assignedTower.deckY) < 1.25
      );
      const onTowerMid1 = Boolean(
        assignedTower &&
          assignedTower.midRoomY !== undefined &&
          Math.abs(u.position.y - assignedTower.midRoomY) < 1.25
      );
      const onTowerMid2 = Boolean(
        assignedTower &&
          assignedTower.midRoomY2 !== undefined &&
          Math.abs(u.position.y - assignedTower.midRoomY2) < 1.25
      );
      const onTowerMid = onTowerMid1 || onTowerMid2;

      if (grenadeDangers && grenadeDangers.length > 0 && u.role !== 'interior') {
        let nearestDanger: GrenadeDangerZone | null = null;
        let nearestDangerDist = onTowerDeck || onTowerMid ? 6.2 : 9.0;
        _eyeOrigin.set(u.position.x, u.position.y + 1.4, u.position.z);
        for (const gd of grenadeDangers) {
          const d = u.position.distanceTo(gd.position);
          if (d >= nearestDangerDist) continue;
          const audibleClose = d <= 3.6;
          const seesGrenade =
            audibleClose ||
            hasClearSegment(_eyeOrigin, gd.position, raycaster, obstacles, smokeVisionBlocked);
          if (seesGrenade) {
            nearestDangerDist = d;
            nearestDanger = gd;
          }
        }
        if (nearestDanger) {
          anyCombat = true;
          evadedGrenade = true;
          u.crouching = false;
          u.inCover = false;
          u.navPath.length = 0;
          let awayX = u.position.x - nearestDanger.position.x;
          let awayZ = u.position.z - nearestDanger.position.z;
          const awayLen = Math.hypot(awayX, awayZ);
          if (awayLen < 0.25) {
            awayX = Math.sin(u.yaw + Math.PI);
            awayZ = Math.cos(u.yaw + Math.PI);
          } else {
            awayX /= awayLen;
            awayZ /= awayLen;
          }
          u.yaw = lerpAngle(u.yaw, Math.atan2(awayX, awayZ), delta * 11.0);
          const sprintStep = u.archetypeCfg.moveSpeed * 1.15 * delta;
          u.position.x += awayX * sprintStep;
          u.position.z += awayZ * sprintStep;
          resolveEnemyCollisions(u.position, colliders);
          clampTowerDeckXZ(
            u.position,
            assignedTower,
            u.role === 'tower' && (onTowerDeck || onTowerMid)
          );
          applyEnemyGroundStep(u, groundHeightAt, delta);
          speedRatio = 0.94;
          isSprinting = true;
          if (u.state === 'IDLE' || u.state === 'PATROL') {
            u.state = 'ALERT';
            u.alertTimer = 0.5;
            u.alertReactionTimer = 0.25;
            u.alertOrigin = u.alertOriginVec.copy(nearestDanger.position);
          }
          // Warn nearby squadmates within earshot about the live grenade
          for (const mate of units) {
            if (mate === u || mate.state === 'DEAD') continue;
            if (mate.position.distanceTo(u.position) <= 13 && (mate.state === 'IDLE' || mate.state === 'PATROL')) {
              mate.state = 'ALERT';
              mate.alertTimer = 0.4;
              mate.awareness = Math.max(mate.awareness, 0.72);
              mate.alertOrigin = mate.alertOriginVec.copy(nearestDanger.position);
            }
          }
        }
      }

      // Check tower floor-change triggers
      if (!evadedGrenade && assignedTower && u.role !== 'interior') {
        if (
          u.role === 'tower' &&
          !onTowerDeck &&
          !onTowerMid &&
          u.stairGoalMode === null &&
          assignedTower.stairWaypoints.length >= 2
        ) {
          u.stairGoalMode = 'up';
          u.stairWaypointIndex = 0;
        } else if (
          u.role === 'guard' &&
          u.stairGoalMode === null &&
          !onTowerDeck &&
          !onTowerMid &&
          activeTarget &&
          activeTarget.position.y >= assignedTower.deckY - 1.4 &&
          Math.hypot(
            activeTarget.position.x - assignedTower.deckCenter.x,
            activeTarget.position.z - assignedTower.deckCenter.z
          ) < 12 &&
          (u.state === 'COMBAT' || u.state === 'CHASE' || u.state === 'ALERT') &&
          assignedTower.stairWaypoints.length >= 2
        ) {
          u.stairGoalMode = 'up';
          u.stairWaypointIndex = 0;
        }
      }

      // Execute multi-flight Tower Stair Traversal cleanly step-by-step (no teleporting!)
      let traversingStairs = false;
      if (!evadedGrenade && u.stairGoalMode && assignedTower && assignedTower.stairWaypoints.length >= 2) {
        const wps = assignedTower.stairWaypoints;
        const idx = THREE.MathUtils.clamp(u.stairWaypointIndex, 0, wps.length - 1);
        const wp = wps[idx];
        const dx = wp.x - u.position.x;
        const dz = wp.z - u.position.z;
        const d = Math.hypot(dx, dz);
        traversingStairs = true;
        anyCombat = anyCombat || u.state === 'COMBAT' || u.state === 'CHASE';
        u.crouching = false;
        u.inCover = false;

        if (d < 0.65) {
          if (u.stairGoalMode === 'up') {
            if (u.stairWaypointIndex + 1 >= wps.length) {
              u.stairGoalMode = null;
            } else {
              u.stairWaypointIndex++;
            }
          } else {
            if (u.stairWaypointIndex <= 0) {
              u.stairGoalMode = null;
            } else {
              u.stairWaypointIndex--;
            }
          }
        } else {
          u.yaw = lerpAngle(u.yaw, Math.atan2(dx, dz), delta * 8.5);
          const step = u.archetypeCfg.moveSpeed * 0.9 * staggerSpeedScale * delta;
          u.position.x += (dx / d) * step;
          u.position.z += (dz / d) * step;
          resolveEnemyCollisions(u.position, colliders);
          applyEnemyGroundStep(u, groundHeightAt, delta);
          speedRatio = 0.72;
        }
        if (canSeeTarget && activeTarget && u.state === 'COMBAT') {
          tryEnemyShoot(u, delta, activeTarget, distToKnown, raycaster, obstacles, fireEvents, difficulty, colliders);
        }
      }

      if (!evadedGrenade && !traversingStairs)
      switch (u.state) {
        case 'IDLE':
        case 'PATROL': {
          u.crouching = false;
          u.inCover = false;
          u.coverSpotIndex = -1;

          if (u.returningHome) {
            const home = u.waypoints[0];
            const hdx = home.x - u.position.x;
            const hdz = home.z - u.position.z;
            const hd = Math.hypot(hdx, hdz);
            if (hd <= 1.25 || u.role === 'tower') {
              u.returningHome = false;
              u.navPath.length = 0;
              u.state =
                u.role === 'patrol' || (u.role === 'interior' && u.waypoints.length > 1)
                  ? 'PATROL'
                  : 'IDLE';
              break;
            }
            let steerX = home.x;
            let steerZ = home.z;
            if (navGrid && u.role !== 'interior') {
              if (u.navRefreshTimer <= 0 || u.navPath.length === 0) {
                if (astarUsedThisFrame < MAX_ASTAR_PER_FRAME) {
                  astarUsedThisFrame++;
                  u.navRefreshTimer = 0.65 + Math.random() * 0.25;
                  findGroundPath(navGrid, u.position.x, u.position.z, home.x, home.z, u.navPath, grenadeDangers);
                  u.navPathIndex = 0;
                } else {
                  u.navRefreshTimer = 0.05;
                }
              }
              if (u.navPath.length > 0 && u.navPathIndex < u.navPath.length) {
                const wp = u.navPath[u.navPathIndex];
                if (Math.hypot(wp.x - u.position.x, wp.z - u.position.z) < 0.95) {
                  if (u.navPathIndex + 1 < u.navPath.length) u.navPathIndex++;
                }
                steerX = u.navPath[u.navPathIndex].x;
                steerZ = u.navPath[u.navPathIndex].z;
              }
            }
            const sdx = steerX - u.position.x;
            const sdz = steerZ - u.position.z;
            const sd = Math.max(0.25, Math.hypot(sdx, sdz));
            u.yaw = lerpAngle(u.yaw, Math.atan2(sdx, sdz), delta * 5.2);
            const retStep = u.archetypeCfg.patrolSpeed * 1.05 * delta;
            const nx = u.position.x + (sdx / sd) * retStep;
            const nz = u.position.z + (sdz / sd) * retStep;
            const nextFloorY = groundHeightAt(nx, nz, u.position.y);
            if (u.role !== 'interior' || Math.abs(nextFloorY - u.position.y) < 0.85) {
              u.position.x = nx;
              u.position.z = nz;
              resolveEnemyCollisions(u.position, colliders);
              applyEnemyGroundStep(u, groundHeightAt, delta);
              speedRatio = 0.40;
              isWalking = true;
            }
            targetHeadYaw = Math.sin(elapsed * 1.1 + u.position.x * 0.2) * 0.24;
            break;
          }

          if (u.state === 'IDLE') {
            const scanSpeed = u.role === 'tower' ? 0.55 : 0.75;
            targetHeadYaw = Math.sin(elapsed * scanSpeed + u.position.x * 0.37) * 0.44;
            const activeTowerPts =
              onTowerMid2 && assignedTower?.midRoom2PatrolPoints?.length
                ? assignedTower.midRoom2PatrolPoints
                : onTowerMid1 && assignedTower?.midRoomPatrolPoints?.length
                  ? assignedTower.midRoomPatrolPoints
                  : onTowerDeck && assignedTower?.deckPatrolPoints.length
                    ? assignedTower.deckPatrolPoints
                    : null;
            if (u.role === 'tower' && activeTowerPts) {
              const dp = activeTowerPts[u.deckWaypointIndex % activeTowerPts.length];
              const dx = dp.x - u.position.x;
              const dz = dp.z - u.position.z;
              const d = Math.hypot(dx, dz);
              if (d < 0.55) {
                u.waitTimer += delta;
                if (u.waitTimer > 2.2) {
                  u.waitTimer = 0;
                  u.deckWaypointIndex = (u.deckWaypointIndex + 1) % activeTowerPts.length;
                }
              } else {
                u.yaw = lerpAngle(u.yaw, Math.atan2(dx, dz), delta * 4.2);
                const step = u.archetypeCfg.patrolSpeed * 0.72 * delta;
                u.position.x += (dx / d) * step;
                u.position.z += (dz / d) * step;
                resolveEnemyCollisions(u.position, colliders);
                clampTowerDeckXZ(u.position, assignedTower, onTowerDeck || onTowerMid);
                applyEnemyGroundStep(u, groundHeightAt, delta);
                speedRatio = 0.34;
                isWalking = true;
              }
            }
            break;
          }

          if (u.midPauseTimer > 0) {
            u.midPauseTimer -= delta;
            targetHeadYaw = Math.sin(elapsed * 1.45 + u.position.x * 0.2) * 0.48;
          } else {
            u.midPauseCooldown -= delta;
            const target = u.waypoints[u.waypointIndex];
            const dx = target.x - u.position.x;
            const dz = target.z - u.position.z;
            const d = Math.hypot(dx, dz);

            if (d < 0.75) {
              u.waitTimer += delta;
              targetHeadYaw = Math.sin(u.waitTimer * 1.9 + u.waypointIndex) * 0.52;
              if (u.waitTimer > 2.4) {
                u.waitTimer = 0;
                u.waypointIndex = (u.waypointIndex + 1) % u.waypoints.length;
              }
            } else if (u.midPauseCooldown <= 0) {
              u.midPauseTimer = 1.6 + Math.random() * 1.3;
              u.midPauseCooldown = 7.0 + Math.random() * 6.0;
            } else {
              u.yaw = lerpAngle(u.yaw, Math.atan2(dx, dz), delta * 4.8);
              const step = u.archetypeCfg.patrolSpeed * delta;
              const nextX = u.position.x + (dx / d) * step;
              const nextZ = u.position.z + (dz / d) * step;
              const nextFloorY = groundHeightAt(nextX, nextZ, u.position.y);
              if (u.role !== 'interior' || Math.abs(nextFloorY - u.position.y) < 0.85) {
                u.position.x = nextX;
                u.position.z = nextZ;
                resolveEnemyCollisions(u.position, colliders);
                applyEnemyGroundStep(u, groundHeightAt, delta);
                speedRatio = 0.38;
                isWalking = true;
              }
              targetHeadYaw = Math.sin(elapsed * 0.8 + u.position.z * 0.15) * 0.16;
            }
          }
          break;
        }

        case 'ALERT': {
          if (u.alertStage === 'escalated') {
            anyEscalated = true;
          } else {
            anyAlert = true;
          }
          u.crouching = false;
          u.inCover = false;

          if (!u.alertOrigin) {
            u.investigatePhase = 'search';
          }

          if (u.investigatePhase === 'turn') {
            if (u.alertOrigin) {
              const dx = u.alertOrigin.x - u.position.x;
              const dz = u.alertOrigin.z - u.position.z;
              u.yaw = lerpAngle(u.yaw, Math.atan2(dx, dz), delta * u.archetypeCfg.turnSpeed);
            }
            targetHeadYaw = Math.sin(elapsed * 3.0 + u.position.z) * 0.34;
            u.investigateTimer -= delta;
            if (u.investigateTimer <= 0) {
              u.investigatePhase = 'investigate';
              u.investigateTimer = STEALTH_SOUND_CONFIG.investigationWalkSeconds;
              u.searchStuckTimer = 0;
              u.searchRefX = u.position.x;
              u.searchRefZ = u.position.z;
            }
          } else if (u.investigatePhase === 'investigate' && u.alertOrigin) {
            const origin = u.alertOrigin;
            const goalDist = Math.hypot(origin.x - u.position.x, origin.z - u.position.z);
            u.investigateTimer -= delta;

            // Stuck failsafe during investigation so blocked corners smoothly enter visual search
            u.searchStuckTimer += delta;
            let invStuck = false;
            if (u.searchStuckTimer >= 1.4) {
              const moved = Math.hypot(u.position.x - u.searchRefX, u.position.z - u.searchRefZ);
              u.searchRefX = u.position.x;
              u.searchRefZ = u.position.z;
              u.searchStuckTimer = 0;
              if (moved < 0.25) invStuck = true;
            }

            if (goalDist <= 1.9 || u.investigateTimer <= 0 || invStuck) {
              u.investigatePhase = 'search';
              u.searchTimer = STEALTH_SOUND_CONFIG.searchScanSeconds;
              u.investigateTimer = STEALTH_SOUND_CONFIG.searchScanSeconds;
              u.searchSweepIndex = 0;
              u.searchPoint = null;
              u.searchStuckTimer = 0;
              u.searchRefX = u.position.x;
              u.searchRefZ = u.position.z;
              targetHeadYaw = Math.sin(elapsed * 2.4 + u.position.x) * 0.52;
            } else if (u.role === 'tower' && assignedTower && (onTowerDeck || onTowerMid)) {
              // Tower units edge toward the facing side of their deck/room to peer down
              u.yaw = lerpAngle(
                u.yaw,
                Math.atan2(origin.x - u.position.x, origin.z - u.position.z),
                delta * u.archetypeCfg.turnSpeed
              );
              const invSpeed = u.archetypeCfg.patrolSpeed * 0.85 * delta;
              u.position.x += ((origin.x - u.position.x) / goalDist) * invSpeed;
              u.position.z += ((origin.z - u.position.z) / goalDist) * invSpeed;
              resolveEnemyCollisions(u.position, colliders);
              clampTowerDeckXZ(u.position, assignedTower, true);
              u.position.y = groundHeightAt(u.position.x, u.position.z, u.position.y);
              speedRatio = 0.35;
              targetHeadYaw = Math.sin(elapsed * 2.6 + u.position.z) * 0.32;
            } else if (u.role === 'interior') {
              // Interior defenders cautiously step toward room entrance/sound origin on same floor
              const dx = origin.x - u.position.x;
              const dz = origin.z - u.position.z;
              u.yaw = lerpAngle(u.yaw, Math.atan2(dx, dz), delta * u.archetypeCfg.turnSpeed);
              const approachScale = goalDist < 4.5 ? THREE.MathUtils.lerp(0.6, 1.0, (goalDist - 1.5) / 3.0) : 1.0;
              const step = u.archetypeCfg.patrolSpeed * 0.92 * approachScale * delta;
              const nextX = u.position.x + (dx / goalDist) * step;
              const nextZ = u.position.z + (dz / goalDist) * step;
              const nextY = groundHeightAt(nextX, nextZ, u.position.y);
              if (Math.abs(nextY - u.position.y) < 0.75) {
                u.position.x = nextX;
                u.position.z = nextZ;
                resolveEnemyCollisions(u.position, colliders);
                u.position.y = groundHeightAt(u.position.x, u.position.z, u.position.y);
                speedRatio = 0.42 * approachScale;
              }
              targetHeadYaw = Math.sin(elapsed * 2.2 + u.position.x) * 0.36;
            } else {
              // Ground enemies navigate cleanly along NavGrid toward suspicious sound/glimpse origin & slow on approach
              let steerX = origin.x;
              let steerZ = origin.z;
              if (navGrid) {
                if (u.navRefreshTimer <= 0 || u.navPath.length === 0) {
                  if (astarUsedThisFrame < MAX_ASTAR_PER_FRAME) {
                    astarUsedThisFrame++;
                    u.navRefreshTimer = 0.55 + Math.random() * 0.25;
                    findGroundPath(
                      navGrid,
                      u.position.x,
                      u.position.z,
                      origin.x,
                      origin.z,
                      u.navPath,
                      grenadeDangers
                    );
                    u.navPathIndex = 0;
                  } else {
                    // Defer non-critical A* refresh smoothly to next frame
                    u.navRefreshTimer = 0.04 + Math.random() * 0.06;
                  }
                }
                if (u.navPath.length > 0 && u.navPathIndex < u.navPath.length) {
                  const wp = u.navPath[u.navPathIndex];
                  if (Math.hypot(wp.x - u.position.x, wp.z - u.position.z) < 0.95) {
                    if (u.navPathIndex + 1 < u.navPath.length) u.navPathIndex++;
                  }
                  const activeWp = u.navPath[u.navPathIndex];
                  steerX = activeWp.x;
                  steerZ = activeWp.z;
                }
              }
              const sdx = steerX - u.position.x;
              const sdz = steerZ - u.position.z;
              const sd = Math.max(0.25, Math.hypot(sdx, sdz));
              u.yaw = lerpAngle(u.yaw, Math.atan2(sdx, sdz), delta * u.archetypeCfg.turnSpeed);
              // Slow down smoothly when approaching target sound/suspicion origin
              const approachFactor =
                goalDist < 4.5
                  ? THREE.MathUtils.clamp(0.58 + ((goalDist - 1.8) / 2.7) * 0.42, 0.58, 1.0)
                  : 1.0;
              const baseInvSpeed =
                u.alertStage === 'escalated'
                  ? u.archetypeCfg.moveSpeed * 0.72
                  : u.archetypeCfg.patrolSpeed * 1.15;
              const step = baseInvSpeed * approachFactor * delta;
              u.position.x += (sdx / sd) * step;
              u.position.z += (sdz / sd) * step;
              resolveEnemyCollisions(u.position, colliders);
              applyEnemyGroundStep(u, groundHeightAt, delta);
              speedRatio = (u.alertStage === 'escalated' ? 0.58 : 0.44) * approachFactor;
              isWalking = u.alertStage !== 'escalated' || approachFactor < 0.85;
              targetHeadYaw = Math.sin(elapsed * 2.4 + u.position.z) * (approachFactor < 0.85 ? 0.42 : 0.28);
            }
          } else {
            // SEARCHING phase: sweep nearby cover/corners around last-known position before RETURN_TO_PATROL
            u.searchTimer = Math.max(u.searchTimer, u.investigateTimer) - delta;
            u.investigateTimer = u.searchTimer;

            if (u.role !== 'tower' && u.role !== 'interior' && u.alertOrigin) {
              if (!u.searchPoint) {
                // Pick an adjacent reachable cover spot within 12m or a valid open sweep offset
                const nearbySpotIdx =
                  coverSpots.length > 0
                    ? findBestCoverSpot(u, u.alertOrigin, coverSpots, units, false, elapsed, colliders, navGrid, assignedTower)
                    : -1;
                if (
                  nearbySpotIdx >= 0 &&
                  u.searchSweepIndex === 0 &&
                  coverSpots[nearbySpotIdx].position.distanceTo(u.alertOrigin) <= 12 &&
                  (!navGrid ||
                    isGridPointOpen(
                      navGrid,
                      coverSpots[nearbySpotIdx].position.x,
                      coverSpots[nearbySpotIdx].position.z
                    ))
                ) {
                  u.searchPoint = u.searchPointVec.copy(coverSpots[nearbySpotIdx].position);
                } else {
                  let chosenX = u.position.x;
                  let chosenZ = u.position.z;
                  for (let attempt = 0; attempt < 4; attempt++) {
                    const sweepAng =
                      u.yaw +
                      ((u.searchSweepIndex + attempt) % 2 === 0 ? 1.15 : -1.15) +
                      attempt * 0.65;
                    const candX = u.alertOrigin.x + Math.sin(sweepAng) * 4.0;
                    const candZ = u.alertOrigin.z + Math.cos(sweepAng) * 4.0;
                    const candY = groundHeightAt(candX, candZ, u.position.y);
                    if (
                      Math.abs(candY - u.position.y) < 1.25 &&
                      (!navGrid || isGridPointOpen(navGrid, candX, candZ))
                    ) {
                      chosenX = candX;
                      chosenZ = candZ;
                      break;
                    }
                  }
                  u.searchPoint = u.searchPointVec.set(chosenX, u.alertOrigin.y, chosenZ);
                }
                u.navPath.length = 0;
                u.navRefreshTimer = 0;
                u.searchStuckTimer = 0;
                u.searchRefX = u.position.x;
                u.searchRefZ = u.position.z;
              }

              const sdxGoal = u.searchPoint.x - u.position.x;
              const sdzGoal = u.searchPoint.z - u.position.z;
              const sdGoal = Math.hypot(sdxGoal, sdzGoal);

              if (sdGoal > 1.35) {
                let steerX = u.searchPoint.x;
                let steerZ = u.searchPoint.z;
                if (navGrid) {
                  if (u.navRefreshTimer <= 0 || u.navPath.length === 0) {
                    if (astarUsedThisFrame < MAX_ASTAR_PER_FRAME) {
                      astarUsedThisFrame++;
                      u.navRefreshTimer = 0.6;
                      findGroundPath(
                        navGrid,
                        u.position.x,
                        u.position.z,
                        u.searchPoint.x,
                        u.searchPoint.z,
                        u.navPath,
                        grenadeDangers
                      );
                      u.navPathIndex = 0;
                    } else {
                      u.navRefreshTimer = 0.05;
                    }
                  }
                  if (u.navPath.length > 0 && u.navPathIndex < u.navPath.length) {
                    const wp = u.navPath[u.navPathIndex];
                    if (Math.hypot(wp.x - u.position.x, wp.z - u.position.z) < 0.9) {
                      if (u.navPathIndex + 1 < u.navPath.length) u.navPathIndex++;
                    }
                    steerX = u.navPath[u.navPathIndex].x;
                    steerZ = u.navPath[u.navPathIndex].z;
                  }
                }
                const sdx = steerX - u.position.x;
                const sdz = steerZ - u.position.z;
                const sd = Math.max(0.25, Math.hypot(sdx, sdz));
                u.yaw = lerpAngle(u.yaw, Math.atan2(sdx, sdz), delta * 5.2);
                const searchStep = u.archetypeCfg.patrolSpeed * 0.95 * staggerSpeedScale * delta;
                u.position.x += (sdx / sd) * searchStep;
                u.position.z += (sdz / sd) * searchStep;
                resolveEnemyCollisions(u.position, colliders);
                applyEnemyGroundStep(u, groundHeightAt, delta);
                speedRatio = 0.38;
                isWalking = true;
                targetHeadYaw = Math.sin(elapsed * 2.4 + u.position.x * 0.35) * 0.48;

                // Stuck check: if blocked reaching search point, advance sweep angle or look around in place
                u.searchStuckTimer += delta;
                if (u.searchStuckTimer >= 1.15) {
                  const moved = Math.hypot(u.position.x - u.searchRefX, u.position.z - u.searchRefZ);
                  u.searchRefX = u.position.x;
                  u.searchRefZ = u.position.z;
                  u.searchStuckTimer = 0;
                  if (moved < 0.25) {
                    u.searchSweepIndex++;
                    u.searchPoint = null;
                  }
                }
              } else {
                u.yaw += Math.sin(elapsed * 1.5 + u.position.x) * 0.95 * delta;
                targetHeadYaw = Math.sin(elapsed * 2.5 + u.position.x * 0.4) * 0.56;
                if (u.searchTimer > 2.2 && u.searchSweepIndex === 0) {
                  u.searchSweepIndex = 1;
                  u.searchPoint = null;
                }
              }
            } else {
              if (u.alertOrigin) {
                const dx = u.alertOrigin.x - u.position.x;
                const dz = u.alertOrigin.z - u.position.z;
                if (dx * dx + dz * dz > 0.25) {
                  u.yaw = lerpAngle(u.yaw, Math.atan2(dx, dz), delta * 3.5);
                } else {
                  u.yaw += Math.sin(elapsed * 1.4 + u.position.x) * 0.85 * delta;
                }
              }
              targetHeadYaw = Math.sin(elapsed * 2.2 + u.position.x * 0.4) * 0.56;
            }

            if (u.searchTimer <= 0 && !canSeeTarget) {
              u.investigatePhase = 'none';
              u.searchTimer = 0;
              u.searchPoint = null;
              u.searchSweepIndex = 0;
              u.searchStuckTimer = 0;
              u.alertStage = 'none';
              u.suspicion = 0;
              u.awareness = 0;
              u.detectedPlayer = false;
              u.coverSpotIndex = -1;
              u.inCover = false;
              u.crouching = false;
              u.targetPlayerId = null;
              u.alertOrigin = null;
              u.navPath.length = 0;
              const homeDist = u.waypoints[0] ? u.position.distanceTo(u.waypoints[0]) : 0;
              u.returningHome = u.role !== 'tower' && homeDist > 2.0;
              u.state =
                u.returningHome || u.role === 'patrol' || (u.role === 'interior' && u.waypoints.length > 1)
                  ? 'PATROL'
                  : 'IDLE';
            }
          }
          break;
        }

        case 'CHASE': {
          anyCombat = true;
          u.crouching = false;
          u.inCover = false;

          // Tower units in CHASE reposition along upper deck or mid-room to regain visual sightline
          if (u.role === 'tower' && (onTowerDeck || onTowerMid) && assignedTower) {
            const activeTowerPts =
              onTowerMid2 && assignedTower.midRoom2PatrolPoints?.length
                ? assignedTower.midRoom2PatrolPoints
                : onTowerMid1 && assignedTower.midRoomPatrolPoints?.length
                  ? assignedTower.midRoomPatrolPoints
                  : assignedTower.deckPatrolPoints;
            let dp = activeTowerPts[u.deckWaypointIndex % activeTowerPts.length];
            let bestPtDist = Infinity;
            for (let ti = 0; ti < activeTowerPts.length; ti++) {
              const pt = activeTowerPts[ti];
              const dTgt = Math.hypot(_fallbackPos.x - pt.x, _fallbackPos.z - pt.z);
              if (dTgt < bestPtDist) {
                bestPtDist = dTgt;
                dp = pt;
              }
            }
            const ddx = dp.x - u.position.x;
            const ddz = dp.z - u.position.z;
            const dd = Math.hypot(ddx, ddz);
            const ldx = _fallbackPos.x - u.position.x;
            const ldz = _fallbackPos.z - u.position.z;
            u.yaw = lerpAngle(u.yaw, Math.atan2(ldx, ldz), delta * u.archetypeCfg.turnSpeed);
            if (dd >= 0.55) {
              const step = u.archetypeCfg.moveSpeed * 0.75 * delta;
              u.position.x += (ddx / dd) * step;
              u.position.z += (ddz / dd) * step;
              resolveEnemyCollisions(u.position, colliders);
              clampTowerDeckXZ(u.position, assignedTower, true);
              u.position.y = groundHeightAt(u.position.x, u.position.z, u.position.y);
              speedRatio = 0.56;
            }
            if (canSeeTarget && activeTarget && distToKnown <= u.profile.maxWeaponRange) {
              u.state = 'COMBAT';
            }
            break;
          }

          // Compute flank angle offset or last-known pursuit point
          const isFlanking =
            u.tacticalRole === 'flank' && u.role !== 'tower' && u.role !== 'interior';
          if (isFlanking) {
            const toKnownX = _fallbackPos.x - u.position.x;
            const toKnownZ = _fallbackPos.z - u.position.z;
            const baseDist = Math.max(4, Math.hypot(toKnownX, toKnownZ));
            const flankAngle =
              Math.atan2(u.position.x - _fallbackPos.x, u.position.z - _fallbackPos.z) +
              u.flankSign * u.flankAngleOffset;
            const desiredRadius = Math.max(
              u.profile.preferredMinDist,
              Math.min(baseDist * 0.88, u.profile.preferredMaxDist * 0.82)
            );
            _moveTarget.set(
              _fallbackPos.x + Math.sin(flankAngle) * desiredRadius,
              _fallbackPos.y,
              _fallbackPos.z + Math.cos(flankAngle) * desiredRadius
            );
          } else {
            _moveTarget.copy(_fallbackPos);
          }

          // Real obstacle-aware A* pathfinding + unsafe flank cancellation
          let steerX = _moveTarget.x;
          let steerZ = _moveTarget.z;
          if (navGrid && u.role !== 'tower' && u.role !== 'interior') {
            if (u.navRefreshTimer <= 0 || u.navPath.length === 0) {
              if (astarUsedThisFrame < MAX_ASTAR_PER_FRAME) {
                astarUsedThisFrame++;
                u.navRefreshTimer = 0.45 + Math.random() * 0.2;
                const ok = findGroundPath(
                  navGrid,
                  u.position.x,
                  u.position.z,
                  _moveTarget.x,
                  _moveTarget.z,
                  u.navPath,
                  grenadeDangers
                );
                u.navPathIndex = 0;

                // Cancel flank cleanly if no clear path, path crosses grenade hazard, or unit gets heavily wounded
                if (
                  isFlanking &&
                  (!ok ||
                    !isPathSafeFromGrenades(u.navPath, grenadeDangers, u.position.x, u.position.z) ||
                    u.health < u.maxHealth * 0.42)
                ) {
                  u.tacticalRole = 'hold_cover';
                  u.navPath.length = 0;
                  if (coverSpots.length > 0) {
                    const safeSpot = findBestCoverSpot(u, _fallbackPos, coverSpots, units, true, elapsed, colliders, navGrid, assignedTower);
                    if (safeSpot >= 0) {
                      u.coverSpotIndex = safeSpot;
                      u.coverMoveTimer = 0;
                      u.coverProgressTimer = 0;
                      u.coverRefX = u.position.x;
                      u.coverRefZ = u.position.z;
                      u.navPath.length = 0;
                      u.navRefreshTimer = 0;
                      u.state = 'TAKE_COVER';
                      break;
                    }
                  }
                }
              } else {
                u.navRefreshTimer = 0.04 + Math.random() * 0.06;
              }
            }

            if (u.navPath.length > 0 && u.navPathIndex < u.navPath.length) {
              const wp = u.navPath[u.navPathIndex];
              if (Math.hypot(wp.x - u.position.x, wp.z - u.position.z) < 1.05) {
                if (u.navPathIndex + 1 < u.navPath.length) {
                  u.navPathIndex++;
                }
              }
              const activeWp = u.navPath[u.navPathIndex];
              steerX = activeWp.x;
              steerZ = activeWp.z;
            }
          }

          const mdx = steerX - u.position.x;
          const mdz = steerZ - u.position.z;
          const moveDist = Math.max(0.4, Math.hypot(mdx, mdz));
          const goalDist = Math.hypot(_moveTarget.x - u.position.x, _moveTarget.z - u.position.z);

          const ldx = _fallbackPos.x - u.position.x;
          const ldz = _fallbackPos.z - u.position.z;
          const lookDist = Math.max(0.4, Math.hypot(ldx, ldz));
          const desiredYaw = canSeeTarget ? Math.atan2(ldx, ldz) : Math.atan2(mdx, mdz);
          u.yaw = lerpAngle(u.yaw, desiredYaw, delta * u.archetypeCfg.turnSpeed);

          const selfEyeH = u.position.y + 1.48;
          const targetH = _fallbackPos.y + (activeTarget?.crouching ? 0.85 : 1.32);
          u.pitchAim = THREE.MathUtils.clamp(Math.atan2(targetH - selfEyeH, lookDist), -0.58, 0.52);
          updateUnitReload(u, delta, distToKnown);

          const standoff =
            u.tacticalRole === 'push'
              ? u.profile.minStandoffDist * 0.9
              : isFlanking
                ? 1.5
                : u.profile.preferredMinDist;
          if (u.role !== 'tower' && u.role !== 'interior' && goalDist > standoff) {
            const chaseBoost = u.tacticalRole === 'push' || !canSeeTarget ? 1.1 : 1.0;
            const step = u.archetypeCfg.moveSpeed * chaseBoost * staggerSpeedScale * delta;
            u.position.x += (mdx / moveDist) * step;
            u.position.z += (mdz / moveDist) * step;
            resolveEnemyCollisions(u.position, colliders);
            applyEnemyGroundStep(u, groundHeightAt, delta);
            speedRatio = Math.min(1, (u.archetypeCfg.moveSpeed * chaseBoost) / 4.2);
            isSprinting = speedRatio > 0.78 && !canSeeTarget;
            if (!canSeeTarget) {
              const movedStep = Math.hypot(u.position.x - u.chaseRefX, u.position.z - u.chaseRefZ);
              if (movedStep < 0.22 * delta * 3.0) {
                u.chaseStuckTimer += delta;
              } else {
                u.chaseStuckTimer = Math.max(0, u.chaseStuckTimer - delta * 2);
                u.chaseRefX = u.position.x;
                u.chaseRefZ = u.position.z;
              }
            }
          } else {
            applyEnemyGroundStep(u, groundHeightAt, delta);
          }

          // If chasing a last-known position with no LOS and unit arrives or gets blocked -> switch into active SEARCH
          if (!canSeeTarget && u.stateHoldTimer <= 0) {
            const arrivedAtLastKnown =
              lookDist <= Math.max(2.1, u.profile.minStandoffDist * 0.55) ||
              (u.role === 'interior' && u.memoryTimer <= 6.2);
            if (arrivedAtLastKnown || u.chaseStuckTimer >= 2.1) {
              u.state = 'ALERT';
              u.alertStage = 'escalated';
              u.investigatePhase = 'search';
              u.searchTimer = 5.5;
              u.investigateTimer = 5.5;
              u.searchSweepIndex = 0;
              u.searchPoint = null;
              u.searchStuckTimer = 0;
              u.searchRefX = u.position.x;
              u.searchRefZ = u.position.z;
              u.chaseStuckTimer = 0;
              u.detectedPlayer = false;
              u.navPath.length = 0;
              u.alertOrigin = u.alertOriginVec.copy(_fallbackPos);
              break;
            }
          }

          if (canSeeTarget && activeTarget && distToKnown <= u.profile.maxWeaponRange) {
            u.chaseStuckTimer = 0;
            if (
              u.role !== 'tower' &&
              u.role !== 'interior' &&
              (u.tacticalRole === 'hold_cover' || u.retreating) &&
              coverSpots.length > 0
            ) {
              const spotIdx = findBestCoverSpot(u, _fallbackPos, coverSpots, units, u.retreating, elapsed, colliders, navGrid, assignedTower);
              if (spotIdx >= 0) {
                u.coverSpotIndex = spotIdx;
                u.coverMoveTimer = 0;
                u.coverProgressTimer = 0;
                u.coverRefX = u.position.x;
                u.coverRefZ = u.position.z;
                u.navPath.length = 0;
                u.navRefreshTimer = 0;
                u.state = 'TAKE_COVER';
                break;
              }
            }
            if (lookDist <= u.profile.preferredMaxDist) {
              u.state = 'COMBAT';
            } else {
              tryEnemyShoot(
                u,
                delta,
                activeTarget,
                distToKnown,
                raycaster,
                obstacles,
                fireEvents,
                difficulty,
                colliders
              );
            }
          }
          break;
        }

        case 'COMBAT': {
          anyCombat = true;
          u.inCover = false;
          u.crouching = false;

          const dx = _fallbackPos.x - u.position.x;
          const dz = _fallbackPos.z - u.position.z;
          const horizDist = Math.max(0.4, Math.hypot(dx, dz));
          u.yaw = lerpAngle(u.yaw, Math.atan2(dx, dz), delta * u.archetypeCfg.turnSpeed);

          const selfEyeH = u.position.y + 1.48;
          const targetH = _fallbackPos.y + (activeTarget?.crouching ? 0.85 : 1.32);
          u.pitchAim = THREE.MathUtils.clamp(Math.atan2(targetH - selfEyeH, horizDist), -0.58, 0.52);

          updateUnitReload(u, delta, horizDist);

          // Reposition after repeated bursts (Soldiers, Scouts & Snipers take cover / shift firing positions)
          const burstThreshold = u.archetype === 'sniper' ? 1 : 2;
          if (
            (u.archetype === 'soldier' || u.archetype === 'scout' || u.archetype === 'sniper') &&
            u.burstsFired >= burstThreshold &&
            u.repositionCooldown <= 0
          ) {
            u.burstsFired = 0;
            u.repositionCooldown = u.archetype === 'sniper' ? 3.2 + Math.random() * 1.8 : 4.0 + Math.random() * 2.0;
            if (u.role === 'tower' && assignedTower && assignedTower.deckPatrolPoints.length > 1) {
              u.deckWaypointIndex =
                (u.deckWaypointIndex + 1) % assignedTower.deckPatrolPoints.length;
            }
            if (coverSpots.length > 0 && !(u.role === 'tower' && onTowerMid) && u.role !== 'interior') {
              const nextSpot = findBestCoverSpot(u, _fallbackPos, coverSpots, units, false, elapsed, colliders, navGrid, assignedTower);
              if (nextSpot >= 0) {
                u.coverSpotIndex = nextSpot;
                u.coverMoveTimer = 0;
                u.coverProgressTimer = 0;
                u.coverRefX = u.position.x;
                u.coverRefZ = u.position.z;
                u.navPath.length = 0;
                u.navRefreshTimer = 0;
                u.state = 'TAKE_COVER';
                break;
              }
            }
            if (u.role === 'interior' && u.waypoints.length > 1) {
              u.waypointIndex = (u.waypointIndex + 1) % u.waypoints.length;
            } else {
              u.flankSign = u.flankSign === 1 ? -1 : 1;
            }
          }

          // If target breaks LOS (behind cover/wall) or out of range, chase/flank or reposition on deck
          if (!canSeeTarget || distToKnown > u.profile.maxWeaponRange) {
            if (u.role !== 'interior') {
              u.state = 'CHASE';
              u.chaseStuckTimer = 0;
              u.chaseRefX = u.position.x;
              u.chaseRefZ = u.position.z;
            } else if (u.waypoints.length > 1) {
              const wp = u.waypoints[u.waypointIndex];
              const wdx = wp.x - u.position.x;
              const wdz = wp.z - u.position.z;
              const wd = Math.hypot(wdx, wdz);
              if (wd < 0.6) {
                u.waypointIndex = (u.waypointIndex + 1) % u.waypoints.length;
              } else {
                const step = u.archetypeCfg.moveSpeed * 0.6 * staggerSpeedScale * delta;
                const nx = u.position.x + (wdx / wd) * step;
                const nz = u.position.z + (wdz / wd) * step;
                const ny = groundHeightAt(nx, nz, u.position.y);
                if (Math.abs(ny - u.position.y) < 0.85) {
                  u.position.x = nx;
                  u.position.z = nz;
                  resolveEnemyCollisions(u.position, colliders);
                  applyEnemyGroundStep(u, groundHeightAt, delta);
                  speedRatio = 0.45;
                }
              }
            }
            break;
          }

          // Take cover if wounded, reloading, or assigned hold_cover (ground AND tower/rooftop parapet cover!)
          if (
            !(u.role === 'tower' && onTowerMid) &&
            u.role !== 'interior' &&
            (u.reloading || u.retreating || u.tacticalRole === 'hold_cover') &&
            coverSpots.length > 0
          ) {
            const spotIdx = findBestCoverSpot(u, _fallbackPos, coverSpots, units, u.retreating, elapsed, colliders, navGrid, assignedTower);
            if (spotIdx >= 0) {
              u.coverSpotIndex = spotIdx;
              u.coverMoveTimer = 0;
              u.coverProgressTimer = 0;
              u.coverRefX = u.position.x;
              u.coverRefZ = u.position.z;
              u.navPath.length = 0;
              u.navRefreshTimer = 0;
              u.state = 'TAKE_COVER';
              break;
            }
          }

          if (u.role === 'tower' && (onTowerDeck || onTowerMid) && assignedTower) {
            // Snipers crouch behind tower parapet while chambering/reloading after firing
            if (
              u.archetype === 'sniper' &&
              (u.reloading || (u.fireCooldown > 0.35 && u.burstsFired >= 1))
            ) {
              u.crouching = true;
            }
            const activeTowerPts =
              onTowerMid2 && assignedTower.midRoom2PatrolPoints?.length
                ? assignedTower.midRoom2PatrolPoints
                : onTowerMid1 && assignedTower.midRoomPatrolPoints?.length
                  ? assignedTower.midRoomPatrolPoints
                  : assignedTower.deckPatrolPoints;
            let dp = activeTowerPts[u.deckWaypointIndex % activeTowerPts.length];
            let bestPtDist = Infinity;
            for (let ti = 0; ti < activeTowerPts.length; ti++) {
              const pt = activeTowerPts[ti];
              const dTgt = Math.hypot(_fallbackPos.x - pt.x, _fallbackPos.z - pt.z);
              if (dTgt < bestPtDist) {
                bestPtDist = dTgt;
                dp = pt;
              }
            }
            const ddx = dp.x - u.position.x;
            const ddz = dp.z - u.position.z;
            const dd = Math.hypot(ddx, ddz);
            if (dd > 0.45) {
              const step = u.archetypeCfg.moveSpeed * 0.65 * staggerSpeedScale * delta;
              u.position.x += (ddx / dd) * step;
              u.position.z += (ddz / dd) * step;
              resolveEnemyCollisions(u.position, colliders);
              clampTowerDeckXZ(u.position, assignedTower, true);
              applyEnemyGroundStep(u, groundHeightAt, delta);
              speedRatio = 0.48;
            }
          } else if (u.role === 'interior' && u.waypoints.length > 1) {
            const wp = u.waypoints[u.waypointIndex];
            const wdx = wp.x - u.position.x;
            const wdz = wp.z - u.position.z;
            const wd = Math.hypot(wdx, wdz);
            if (wd > 0.45) {
              const step = u.archetypeCfg.moveSpeed * 0.55 * staggerSpeedScale * delta;
              const nx = u.position.x + (wdx / wd) * step;
              const nz = u.position.z + (wdz / wd) * step;
              const ny = groundHeightAt(nx, nz, u.position.y);
              if (Math.abs(ny - u.position.y) < 0.85) {
                u.position.x = nx;
                u.position.z = nz;
                resolveEnemyCollisions(u.position, colliders);
                applyEnemyGroundStep(u, groundHeightAt, delta);
                speedRatio = 0.42;
              }
            }
          } else if (u.role !== 'tower' && u.role !== 'interior') {
            u.strafeTimer -= delta;
            if (u.strafeTimer <= 0) {
              u.strafeTimer = 1.4 + Math.random() * 1.2;
              u.strafeDir *= -1;
            }
            const sx = -Math.cos(u.yaw) * u.strafeDir;
            const sz = Math.sin(u.yaw) * u.strafeDir;

            if (horizDist < u.profile.minStandoffDist || u.retreating) {
              const backSpeed = u.archetypeCfg.moveSpeed * 0.72 * staggerSpeedScale;
              const backStep = backSpeed * delta;
              u.position.x -= (dx / horizDist) * backStep - sx * 0.9 * delta;
              u.position.z -= (dz / horizDist) * backStep - sz * 0.9 * delta;
              resolveEnemyCollisions(u.position, colliders);
              applyEnemyGroundStep(u, groundHeightAt, delta);
              speedRatio = 0.62;
            } else if (u.tacticalRole === 'flank') {
              const flankDir = u.flankSign;
              const fx = -Math.cos(u.yaw) * flankDir;
              const fz = Math.sin(u.yaw) * flankDir;
              const step = u.archetypeCfg.moveSpeed * 0.8 * staggerSpeedScale * delta;
              u.position.x += (fx * 0.85 + (dx / horizDist) * 0.25) * step;
              u.position.z += (fz * 0.85 + (dz / horizDist) * 0.25) * step;
              resolveEnemyCollisions(u.position, colliders);
              applyEnemyGroundStep(u, groundHeightAt, delta);
              speedRatio = 0.74;
            } else if (u.tacticalRole === 'push' && horizDist > u.profile.preferredMinDist) {
              const step = u.archetypeCfg.moveSpeed * 0.78 * staggerSpeedScale * delta;
              u.position.x += ((dx / horizDist) * 0.85 + sx * 0.35) * step;
              u.position.z += ((dz / horizDist) * 0.85 + sz * 0.35) * step;
              resolveEnemyCollisions(u.position, colliders);
              applyEnemyGroundStep(u, groundHeightAt, delta);
              speedRatio = 0.7;
            } else {
              const strafeStep = Math.min(1.65, u.archetypeCfg.moveSpeed * 0.45) * staggerSpeedScale * delta;
              u.position.x += sx * strafeStep;
              u.position.z += sz * strafeStep;
              resolveEnemyCollisions(u.position, colliders);
              applyEnemyGroundStep(u, groundHeightAt, delta);
              speedRatio = 0.42;
            }
          }
          // Crouch tactically when reloading exposed outside cover
          if (u.reloading && !u.inCover && u.role !== 'tower') {
            u.crouching = true;
          }

          if (activeTarget && !u.switching) {
            tryEnemyShoot(
              u,
              delta,
              activeTarget,
              distToKnown,
              raycaster,
              obstacles,
              fireEvents,
              difficulty,
              colliders
            );
          }
          break;
        }

        case 'TAKE_COVER': {
          anyCombat = true;
          const dx = _fallbackPos.x - u.position.x;
          const dz = _fallbackPos.z - u.position.z;
          const horizDist = Math.max(0.4, Math.hypot(dx, dz));
          u.yaw = lerpAngle(u.yaw, Math.atan2(dx, dz), delta * u.archetypeCfg.turnSpeed);

          const selfEyeH = u.position.y + (u.crouching ? 1.0 : 1.48);
          const targetH = _fallbackPos.y + (activeTarget?.crouching ? 0.85 : 1.32);
          u.pitchAim = THREE.MathUtils.clamp(Math.atan2(targetH - selfEyeH, horizDist), -0.58, 0.52);

          updateUnitReload(u, delta, horizDist);

          if (u.coverSpotIndex < 0 || u.coverSpotIndex >= coverSpots.length) {
            u.coverSpotIndex = findBestCoverSpot(u, _fallbackPos, coverSpots, units, u.retreating, elapsed, colliders, navGrid, assignedTower);
            if (u.coverSpotIndex < 0) {
              u.inCover = false;
              u.crouching = u.reloading && u.role !== 'tower';
              u.state = !canSeeTarget || distToKnown > u.profile.maxWeaponRange ? 'CHASE' : 'COMBAT';
              break;
            }
            u.coverMoveTimer = 0;
            u.coverProgressTimer = 0;
            u.coverRefX = u.position.x;
            u.coverRefZ = u.position.z;
            u.navPath.length = 0;
            u.navRefreshTimer = 0;
          }

          if (horizDist < 5.2 && !u.retreating) {
            u.coverSpotIndex = -1;
            u.inCover = false;
            u.crouching = u.reloading && u.role !== 'tower';
            u.state = 'COMBAT';
            break;
          }

          const spot = coverSpots[u.coverSpotIndex];
          const cdx = spot.position.x - u.position.x;
          const cdz = spot.position.z - u.position.z;
          const cDist = Math.hypot(cdx, cdz);

          if (cDist > 0.85) {
            u.inCover = false;
            u.crouching = false;
            u.coverMoveTimer += delta;
            u.coverProgressTimer += delta;

            let steerX = spot.position.x;
            let steerZ = spot.position.z;
            if (
              navGrid &&
              u.role !== 'tower' &&
              u.role !== 'interior' &&
              !isGridLineClear(navGrid, u.position.x, u.position.z, spot.position.x, spot.position.z)
            ) {
              if (u.navRefreshTimer <= 0 || u.navPath.length === 0) {
                if (astarUsedThisFrame < MAX_ASTAR_PER_FRAME) {
                  astarUsedThisFrame++;
                  u.navRefreshTimer = 0.55;
                  findGroundPath(
                    navGrid,
                    u.position.x,
                    u.position.z,
                    spot.position.x,
                    spot.position.z,
                    u.navPath,
                    grenadeDangers
                  );
                  u.navPathIndex = 0;
                } else {
                  u.navRefreshTimer = 0.05;
                }
              }
              if (u.navPath.length > 0 && u.navPathIndex < u.navPath.length) {
                const wp = u.navPath[u.navPathIndex];
                if (Math.hypot(wp.x - u.position.x, wp.z - u.position.z) < 0.9) {
                  if (u.navPathIndex + 1 < u.navPath.length) u.navPathIndex++;
                }
                steerX = u.navPath[u.navPathIndex].x;
                steerZ = u.navPath[u.navPathIndex].z;
              }
            }

            const sdx = steerX - u.position.x;
            const sdz = steerZ - u.position.z;
            const sDist = Math.max(0.25, Math.hypot(sdx, sdz));
            const moveStep = u.archetypeCfg.moveSpeed * 1.08 * staggerSpeedScale * delta;
            u.position.x += (sdx / sDist) * moveStep;
            u.position.z += (sdz / sDist) * moveStep;
            resolveEnemyCollisions(u.position, colliders);
            clampTowerDeckXZ(
              u.position,
              assignedTower,
              u.role === 'tower' && (onTowerDeck || onTowerMid)
            );
            applyEnemyGroundStep(u, groundHeightAt, delta);
            speedRatio = 0.84;
            isSprinting = true;

            // Stuck/timeout failsafe: never get stuck forever trying to reach an unreachable cover spot
            let coverBlocked = u.coverMoveTimer > 3.6;
            if (!coverBlocked && u.coverProgressTimer >= 1.05) {
              const moved = Math.hypot(u.position.x - u.coverRefX, u.position.z - u.coverRefZ);
              u.coverRefX = u.position.x;
              u.coverRefZ = u.position.z;
              u.coverProgressTimer = 0;
              if (moved < 0.35) coverBlocked = true;
            }
            if (coverBlocked) {
              u.failedCoverIndex = u.coverSpotIndex;
              u.failedCoverUntil = elapsed + 7.0;
              u.coverSpotIndex = -1;
              u.inCover = false;
              u.crouching = u.reloading && u.role !== 'tower';
              u.navPath.length = 0;
              u.coverMoveTimer = 0;
              u.state = !canSeeTarget || distToKnown > u.profile.maxWeaponRange ? 'CHASE' : 'COMBAT';
              break;
            }
          } else {
            u.coverMoveTimer = 0;
            u.coverProgressTimer = 0;
            applyEnemyGroundStep(u, groundHeightAt, delta);
            u.inCover = true;
            u.coverCycleTimer += delta;
            if (!u.reloading && !u.retreating && u.tacticalRole !== 'hold_cover' && (u.coverCycleTimer >= 4.2 || (u.burstsFired >= 2 && u.repositionCooldown <= 0))) {
              u.coverCycleTimer = 0;
              u.burstsFired = 0;
              u.repositionCooldown = 3.8;
              u.coverSpotIndex = -1;
              u.inCover = false;
              u.crouching = false;
              u.state = distToKnown > u.profile.maxWeaponRange ? 'CHASE' : 'COMBAT';
              break;
            }
            if (u.reloading) {
              u.crouching = true;
            } else {
              const cycle = u.coverCycleTimer % 2.9;
              const wantsPeek = cycle >= 1.2;
              if (wantsPeek && activeTarget) {
                _peekOrigin.set(u.position.x, u.position.y + 1.54, u.position.z);
                _targetTorso.set(
                  _fallbackPos.x,
                  _fallbackPos.y + (activeTarget.crouching ? 0.65 : 1.12),
                  _fallbackPos.z
                );
                const clearPeek =
                  isPlaying &&
                  canSeeTarget &&
                  distToKnown <= u.profile.maxWeaponRange &&
                  hasClearSegment(_peekOrigin, _targetTorso, raycaster, obstacles, undefined, colliders);
                u.crouching = !clearPeek;
                if (clearPeek && !u.switching) {
                  u.canSeePlayer = true;
                  tryEnemyShoot(
                    u,
                    delta,
                    activeTarget,
                    distToKnown,
                    raycaster,
                    obstacles,
                    fireEvents,
                    difficulty,
                    colliders
                  );
                }
              } else {
                u.crouching = true;
              }
            }
          }
          break;
        }
      }

      if (u.role === 'tower' && (onTowerDeck || onTowerMid) && assignedTower && u.stairGoalMode === null) {
        clampTowerDeckXZ(u.position, assignedTower, true);
        u.position.y = groundHeightAt(u.position.x, u.position.z, u.position.y);
      }

      syncUnitTacticalState(u);
      u.lastSprinting = isSprinting;
      u.lastWalking = isWalking;
      u.headYaw = THREE.MathUtils.damp(u.headYaw, targetHeadYaw, 7.5, delta);
      u.rig.root.position.copy(u.position);
      u.rig.root.rotation.y = u.yaw;

      const isAimingState =
        isPlaying &&
        (u.state === 'COMBAT' || u.state === 'CHASE' || u.state === 'TAKE_COVER') &&
        !u.reloading &&
        !u.switching;
      const isInvestigatingState =
        u.tacticalState === 'SUSPICIOUS' ||
        u.tacticalState === 'INVESTIGATING' ||
        u.tacticalState === 'SEARCHING';

      // Camera frustum + distance animation culling for Android GPU/CPU efficiency
      let isPoseCulled = false;
      if (cameraPosition && cameraForward) {
        const camDx = u.position.x - cameraPosition.x;
        const camDy = u.position.y - cameraPosition.y;
        const camDz = u.position.z - cameraPosition.z;
        const camDistSq = camDx * camDx + camDy * camDy + camDz * camDz;
        if (camDistSq > 95 * 95) {
          isPoseCulled = true;
        } else if (camDistSq > 20 * 20) {
          const invCamDist = 1 / Math.sqrt(camDistSq);
          const fwdDot =
            (camDx * cameraForward.x + camDy * cameraForward.y + camDz * cameraForward.z) * invCamDist;
          if (fwdDot < -0.24) {
            isPoseCulled = true;
          }
        }
      }

      // Throttle non-combat distant pose evaluations & pass culled flag
      let runPose = true;
      if (_farUnitsSet.has(u) && !isAimingState) {
        const flip = !(_farPoseFlip.get(u) ?? false);
        _farPoseFlip.set(u, flip);
        runPose = flip;
      }
      if (runPose) {
        updateSoldierPose(u.rig, {
          time: elapsed + u.position.x * 0.3,
          delta,
          speedRatio,
          sprinting: isSprinting,
          walking: isWalking,
          crouching: u.crouching,
          aiming: isAimingState,
          firing: u.muzzleFlashTimer > 0,
          investigating: isInvestigatingState,
          alertReacting: u.alertReactionTimer > 0,
          inCover: u.inCover,
          airborne: !u.grounded,
          verticalVel: u.verticalVel,
          landingImpact: u.landingImpact,
          recoil: u.recoil,
          reloading: u.reloading,
          reloadProgress: u.reloading ? u.reloadTimer / u.reloadDuration : 0,
          switching: u.switching,
          switchProgress: u.switching ? u.switchTimer / Math.max(0.01, u.switchDuration) : 0,
          pitchAim: u.pitchAim,
          headYaw: u.headYaw,
          turnRate: 0,
          weaponId: u.weaponId,
          hitStagger: u.hitStagger,
          hitPart: u.hitPart,
          hitDirX: u.hitDirX,
          wounded: u.health < u.maxHealth * 0.45,
          dead: false,
          deathProgress: 0,
          culled: isPoseCulled,
        });
      }

      // Minimap visibility updated from primary player target perspective (index 0) unless caller supplies view-yaw pass
      if (!skipMinimapDetection) {
        if (isPlaying && players.length > 0) {
          const primary = players[0];
          const pEyeY =
            primary.position.y + (primary.prone ? 0.36 : primary.crouching ? 0.96 : 1.52);
          const uIdx = units.indexOf(u);
          u.minimapDetected = computeEnemyMinimapDetectedCached(
            u,
            uIdx >= 0 ? uIdx : 0,
            elapsed,
            primary.position,
            pEyeY,
            0,
            raycaster,
            obstacles,
            MINIMAP_DETECTION_RADIUS,
            smokeVisionBlocked,
            colliders
          );
        } else {
          u.minimapDetected = false;
        }
      }
    } catch {
      // Isolate per-enemy AI/pose errors so one unit never freezes the game loop
    }
  }

  const alertLevel: 'CLEAR' | 'SUSPICIOUS' | 'ESCALATED' | 'HOSTILE' = anyCombat
    ? 'HOSTILE'
    : anyEscalated
      ? 'ESCALATED'
      : anyAlert
        ? 'SUSPICIOUS'
        : 'CLEAR';

  // Reuse pre-allocated EnemySnapshot slots (zero per-frame heap array/object churn)
  _reusableSnapshots.length = units.length;
  for (let i = 0; i < units.length; i++) {
    const u = units[i];
    let slot = _reusableSnapshots[i];
    if (!slot) {
      slot = {
        id: u.id,
        x: u.position.x,
        z: u.position.z,
        yaw: u.yaw,
        state: u.state,
        tacticalState: u.tacticalState,
        role: u.role,
        detected: u.minimapDetected,
        archetype: u.archetype,
        weaponId: u.weaponId,
        targetPlayerId: u.targetPlayerId,
        tacticalRole: u.tacticalRole,
      };
      _reusableSnapshots[i] = slot;
    } else {
      slot.id = u.id;
      slot.x = u.position.x;
      slot.z = u.position.z;
      slot.yaw = u.yaw;
      slot.state = u.state;
      slot.tacticalState = u.tacticalState;
      slot.role = u.role;
      slot.detected = u.minimapDetected;
      slot.archetype = u.archetype;
      slot.weaponId = u.weaponId;
      slot.targetPlayerId = u.targetPlayerId;
      slot.tacticalRole = u.tacticalRole;
    }
  }

  return { fireEvents, alertLevel, alertTriggered, snapshots: _reusableSnapshots };
}

/**
 * Pure synchronization extractor separating Enemy entity/AI decision state from
 * any future multiplayer transport layer.
 */
export function getEnemySyncStates(units: readonly EnemyUnit[]): EnemySyncState[] {
  return units.map((u) => ({
    id: u.id,
    archetype: u.archetype,
    weaponId: u.weaponId,
    squadId: u.squadId,
    state: u.state,
    tacticalState: u.tacticalState,
    attackState:
      u.state === 'DEAD'
        ? 'idle'
        : u.reloading
          ? 'reloading'
          : u.retreating
            ? 'retreating'
            : u.muzzleFlashTimer > 0
              ? 'firing'
              : u.inCover && !u.crouching
                ? 'peeking'
                : u.state === 'ALERT'
                  ? 'alerting'
                  : u.state === 'CHASE' || u.state === 'TAKE_COVER'
                    ? 'moving'
                    : 'idle',
    tacticalRole: u.tacticalRole,
    targetPlayerId: u.targetPlayerId,
    position: { x: u.position.x, y: u.position.y, z: u.position.z },
    yaw: u.yaw,
    health: u.health,
    maxHealth: u.maxHealth,
  }));
}

/**
 * Single-player backward-compatible adapter that wraps the local player into
 * the multiplayer-ready `stepEnemiesAI` pipeline without heap allocation.
 */
export function updateEnemiesAI(
  units: EnemyUnit[],
  delta: number,
  elapsed: number,
  playerPos: THREE.Vector3,
  playerCrouching: boolean,
  playerInCover: boolean,
  playerSpeedRatio: number,
  raycaster: THREE.Raycaster,
  obstacles: THREE.Object3D[],
  colliders: AABB[],
  coverSpots: CoverSpot[],
  groundHeightAt: (x: number, z: number, refY?: number) => number,
  isPlaying: boolean,
  playerProne = false,
  playerViewYaw = 0,
  playerEyeHeight = 1.52,
  difficulty: AIDifficulty = 'normal',
  playerRecentDamageDealt = 0,
  playerThreatLevel = 0.5,
  smokeVisionBlocked?: (a: THREE.Vector3, b: THREE.Vector3) => boolean,
  grenadeDangers?: readonly GrenadeDangerZone[],
  navGrid?: NavGrid,
  towerNavMap?: Map<string, TowerNavData>,
  cameraPosition?: THREE.Vector3,
  cameraForward?: THREE.Vector3
): {
  fireEvents: EnemyFireEvent[];
  alertLevel: 'CLEAR' | 'SUSPICIOUS' | 'ESCALATED' | 'HOSTILE';
  alertTriggered: 'combat' | 'escalated' | 'suspicious' | null;
  snapshots: EnemySnapshot[];
} {
  const safeDelta = Number.isFinite(delta) ? Math.min(0.1, Math.max(0.0001, delta)) : 0.016;
  const safeElapsed = Number.isFinite(elapsed) ? elapsed : 0;
  if (
    Number.isFinite(playerPos.x) &&
    Number.isFinite(playerPos.y) &&
    Number.isFinite(playerPos.z)
  ) {
    _singlePlayerTarget.position.copy(playerPos);
  }
  _singlePlayerTarget.alive = isPlaying;
  _singlePlayerTarget.crouching = playerCrouching;
  _singlePlayerTarget.prone = playerProne;
  _singlePlayerTarget.inCover = playerInCover;
  _singlePlayerTarget.speedRatio = Number.isFinite(playerSpeedRatio) ? playerSpeedRatio : 0;
  _singlePlayerTarget.recentDamageDealt = Number.isFinite(playerRecentDamageDealt)
    ? playerRecentDamageDealt
    : 0;
  _singlePlayerTarget.threatLevel = Number.isFinite(playerThreatLevel) ? playerThreatLevel : 0.5;

  const res = stepEnemiesAI(units, {
    delta: safeDelta,
    elapsed: safeElapsed,
    players: _singlePlayerArray,
    difficulty,
    raycaster,
    obstacles,
    colliders,
    coverSpots,
    groundHeightAt,
    isPlaying,
    smokeVisionBlocked,
    grenadeDangers,
    navGrid,
    towerNavMap,
    skipMinimapDetection: true,
    cameraPosition,
    cameraForward,
  });

  // Update minimap detection using player's exact view yaw (staggered cached LOS)
  const safeViewYaw = Number.isFinite(playerViewYaw) ? playerViewYaw : 0;
  const playerEyeY = _singlePlayerTarget.position.y + (Number.isFinite(playerEyeHeight) ? playerEyeHeight : 1.52);
  _minimapRayBudgetState.remaining = 6;
  for (let i = 0; i < units.length; i++) {
    const u = units[i];
    let det = false;
    try {
      det = isPlaying
        ? computeEnemyMinimapDetectedCached(
            u,
            i,
            safeElapsed,
            _singlePlayerTarget.position,
            playerEyeY,
            safeViewYaw,
            raycaster,
            obstacles,
            MINIMAP_DETECTION_RADIUS,
            smokeVisionBlocked,
            colliders,
            groundHeightAt
          )
        : false;
    } catch {
      det = false;
    }
    u.minimapDetected = det;
    if (res.snapshots[i]) {
      res.snapshots[i].detected = det;
    }
  }

  return res;
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * Math.min(1, t);
}
