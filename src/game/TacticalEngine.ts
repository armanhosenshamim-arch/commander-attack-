import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { TacticalAudio } from './audio';
import {
  AttachmentId,
  ATTACHMENTS,
  computeEffectiveWeaponStats,
  EffectiveWeaponStats,
  getCompatibleAttachments,
  isAttachmentCompatible,
} from './attachments';
import {
  createDefaultAppearance,
  PlayerAppearance,
} from './characterPresets';
import {
  computeFootstepProfile,
  detectCharacterGroundSurface,
  resolveCharacterState,
} from './characterState';
import {
  buildMilitaryCompound,
  CompoundData,
  MAP1_FOUNDATION,
  WalkableSurface,
} from './compoundBuilder';
import { MapDoorRuntime, setDoorOpenState, updateDoorAnimation } from './maps/map1Interiors';
import {
  alertEnemiesBySound,
  applyFlashToEnemies,
  EnemyUnit,
  getEnemySyncStates,
  notifyEnemyDamaged,
  SoundAlertKind,
  spawnEnemyGarrison,
  stepEnemiesAI,
  updateEnemiesAI,
  updateMinimapEnemyDetection,
} from './enemyAI';
import {
  addThrowableToInventory,
  consumeThrowableFromInventory,
  createInitialThrowableInventory,
  GRENADE_TYPES,
  GRENADES,
  GrenadeManager,
} from './grenades';
import { MultiplayerClient } from './MultiplayerClient';
import type {
  EnemyBatchItem,
  EnemyFireBroadcast,
  GrenadeThrowNetEvent,
  MatchResultSummary,
  MeetingSnapshot,
  PickupDropSpec,
  PlayerTransformSync,
  RemoteFireBroadcast,
} from './multiplayerTypes';
import { MULTIPLAYER_SPAWN_POINTS } from './multiplayerTypes';
import {
  buildNavGrid,
  NavGrid,
  TowerNavData,
  ZiplineDef,
} from './navigation';
import {
  createWorldPickupFromSpec,
  disposeWorldPickups,
  enforcePickupPoolBudget,
  spawnDroppedWeaponPickup,
  spawnEnemyDeathLoot,
  spawnWorldPickups,
  updateWorldPickups,
  WorldPickup,
} from './pickups';
import {
  buildSoldierModel,
  disposeSoldierRig,
  setActiveWeaponMesh,
  setSoldierLod,
  SoldierRig,
  updateSoldierPose,
} from './soldierModel';
import { createTacticalTextures, TacticalTextureBank } from './textures';
import { ThermalVisionController } from './thermalVision';
import { PerfMonitor } from './perfMonitor';
import {
  DEFAULT_GAME_SETTINGS,
  GameSettings,
} from './settings';
import {
  createEmptyRewards,
  createPlayerScoreData,
  KillTag,
  PlayerScoreData,
  ScoreManager,
} from './scoreSystem';
import {
  AIDifficulty,
  AIPlayerTarget,
  DamageIndicatorHud,
  EnemySyncState,
  EnemyTacticalState,
  GrenadeDangerZone,
  GrenadeSyncState,
  GrenadeType,
  HudSnapshot,
  KillFeedItem,
  LobbyPlayerBadge,
  MAX_MEDKITS,
  MAX_THROWABLES,
  MAX_WEAPON_SLOTS,
  MEDKIT_HEAL_AMOUNT,
  STEALTH_SOUND_CONFIG,
  MINIMAP_DETECTION_RADIUS,
  MinimapMarker,
  MissionObjective,
  MobileInputState,
  NearbySupplyPickup,
  NearbyWeaponPickup,
  PickupToast,
  PlayerSurvivalState,
  ScorePopupHud,
  TeammateHudInfo,
  ThrowableInventory,
  WeaponId,
  WEAPONS,
  WeaponRuntime,
} from './types';

interface LobbySlotVisual {
  slotIndex: 0 | 1 | 2 | 3;
  playerId: string | null;
  appearanceKey: string;
  activeWeapon: WeaponId;
  displayName: string;
  isHost: boolean;
  ready: boolean;
  connected: boolean;
  position: THREE.Vector3;
  baseYaw: number;
  rig: SoldierRig | null;
  padRing: THREE.Mesh;
  padMat: THREE.MeshBasicMaterial;
}

interface RemotePlayerVisual {
  playerId: string;
  slotIndex: number;
  displayName: string;
  isHost: boolean;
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
  appearance: PlayerAppearance;
  rig: SoldierRig;
  pos: THREE.Vector3;
  targetPos: THREE.Vector3;
  vel: THREE.Vector3;
  yaw: number;
  targetYaw: number;
  aimPitch: number;
  targetAimPitch: number;
  speedRatio: number;
  walking: boolean;
  sprinting: boolean;
  crouching: boolean;
  prone: boolean;
  aiming: boolean;
  firing: boolean;
  inCover: boolean;
  grounded: boolean;
  prevGrounded: boolean;
  landingImpact: number;
  vaulting: boolean;
  onZipline: boolean;
  reloading: boolean;
  reloadProgress: number;
  healing: boolean;
  healProgress: number;
  holstered: boolean;
  holsterProgress: number;
  activeWeapon: WeaponId;
  muzzleFlashTimer: number;
  verticalVel: number;
  switching: boolean;
  switchProgress: number;
  hitStagger: number;
  hitPart: 'head' | 'body' | 'limb' | 'heavy' | 'explosion';
  hitDirX: number;
  turnRate: number;
  prevYaw: number;
  stepTimer: number;
  deathProgress: number;
  removedCorpse: boolean;
  lastPacketAt: number;
}

interface TracerFX {
  mesh: THREE.Line;
  positions: Float32Array;
  posAttr: THREE.BufferAttribute;
  mat: THREE.LineBasicMaterial;
  active: boolean;
  life: number;
  maxLife: number;
  baseOpacity: number;
}

type ImpactKind = 'box' | 'splinter' | 'smoke';

interface ImpactFX {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  vel: THREE.Vector3;
  active: boolean;
  life: number;
  maxLife: number;
  gravity: number;
  growSpeed: number;
  baseScale: number;
  baseOpacity: number;
  kind: ImpactKind;
}

interface ShellCasingFX {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  floorY: number;
  active: boolean;
  life: number;
}

interface PickupBurstFX {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  life: number;
  maxLife: number;
  baseY: number;
}

interface AlertPulseFX {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  life: number;
  maxLife: number;
}

type SurfaceType = 'metal' | 'concrete' | 'wood' | 'ground';

const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _vecC = new THREE.Vector3();
const _vecD = new THREE.Vector3();
const _muzzleWorld = new THREE.Vector3();
const _aimEndPoint = new THREE.Vector3();
const _hitNormal = new THREE.Vector3();
const _shotDir = new THREE.Vector3();
const _camTarget = new THREE.Vector3();
const _camDesired = new THREE.Vector3();
const _vec2Zero = new THREE.Vector2(0, 0);
const _upZ = new THREE.Vector3(0, 0, 1);
const _quatTmp = new THREE.Quaternion();

export class TacticalEngine {
  private container: HTMLElement;
  private onHudUpdate: (snap: HudSnapshot) => void;
  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private sunLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private skyMat: THREE.ShaderMaterial | null = null;
  private muzzlePointLight!: THREE.PointLight;
  private textures!: TacticalTextureBank;
  private compound!: CompoundData;
  private navGrid!: NavGrid;
  private towerNavMap = new Map<string, TowerNavData>();
  private colliderGrid = new Map<number, CompoundData['colliders'][number][]>();
  private doorColliders: CompoundData['colliders'][number][] = [];
  private surfaceGrid = new Map<number, WalkableSurface[]>();
  private colliderScratch = new Set<CompoundData['colliders'][number]>();
  private surfaceScratch = new Set<WalkableSurface>();
  private playerRig!: SoldierRig;
  private enemies: EnemyUnit[] = [];
  private enemyMap = new Map<string, EnemyUnit>();
  private enemyHitMeshes: THREE.Object3D[] = [];
  private crosshairCandidateMeshes: THREE.Object3D[] = [];
  private worldObstacleTargets: THREE.Object3D[] = [];
  private compoundObstacleTargets: THREE.Object3D[] = [];
  private aimRayTargets: THREE.Object3D[] = [];
  private thermal = new ThermalVisionController();
  public audio = new TacticalAudio();

  private isSoftwareGl = false;
  private frameId = 0;
  private disposed = false;
  private isRestarting = false;
  private lastTime = performance.now();
  private lastRenderTime = performance.now();
  private elapsed = 0;
  private playerDeathProgress = 0;
  private alertCueCooldown = 0;
  private hudThrottle = 0;
  private inventoryPaused = false;
  private droppedPickupSeq = 0;
  private settings: GameSettings = DEFAULT_GAME_SETTINGS;
  private aiDifficulty: AIDifficulty = 'normal';
  private playerRecentDamageDealt = 0;

  // Customization & 4-Player Online Multiplayer State
  private localAppearance: PlayerAppearance = createDefaultAppearance(0);
  private mpClient: MultiplayerClient | null = null;
  private isMultiplayer = false;
  private mpMeeting: MeetingSnapshot | null = null;
  private mpLocalPlayerId: string | null = null;
  private mpLocalDead = false;
  private mpSpectatePlayerId: string | null = null;
  private mpSendTimer = 0;
  private mpLastSentPlayerState: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    aimPitch: number;
    speedRatio: number;
    walking: boolean;
    sprinting: boolean;
    crouching: boolean;
    prone: boolean;
    aiming: boolean;
    firing: boolean;
    inCover: boolean;
    grounded: boolean;
    vaulting: boolean;
    onZipline: boolean;
    reloading: boolean;
    switching: boolean;
    healing: boolean;
    holstered: boolean;
    holsterProgress: number;
    activeWeapon: WeaponId;
    health: number;
    armor: number;
    alive: boolean;
  } | null = null;
  private mpSeenEventIds = new Set<string>();
  private mpSeenEventQueue: string[] = [];
  private mpEnemySendTimer = 0;
  private mpEnemyHeartbeatTimer = 0;
  private mpLastEnemySent = new Map<
    string,
    {
      x: number;
      y: number;
      z: number;
      yaw: number;
      hp: number;
      state: string;
      tacticalState: string;
      atk: string;
      weaponId: WeaponId;
      switching: boolean;
      crouch: boolean;
      cover: boolean;
      reload: boolean;
    }
  >();
  private mpWasHost = false;
  private mpEnemiesRegistered = false;
  private mpLobbySlots: LobbySlotVisual[] = [];
  private remotePlayers = new Map<string, RemotePlayerVisual>();
  private enemyRemoteTargets = new Map<
    string,
    {
      x: number;
      y: number;
      z: number;
      yaw: number;
      pitchAim: number;
      headYaw: number;
      crouching: boolean;
      inCover: boolean;
      reloading: boolean;
      reloadProgress: number;
      state: EnemyUnit['state'];
      tacticalState?: EnemyTacticalState;
      attackState: EnemyBatchItem['attackState'];
      targetPlayerId: string | null;
      weaponId?: WeaponId;
      sprinting: boolean;
      walking: boolean;
      switching: boolean;
      switchProgress: number;
      airborne: boolean;
      verticalVel: number;
      hitStagger: number;
      hitPart: 'head' | 'body' | 'limb' | 'heavy' | 'explosion';
      hitDirX: number;
    }
  >();
  private pendingPickupClaims = new Map<string, { cb: () => void; createdAt: number }>();
  private perfMonitor = new PerfMonitor();
  private frameCounter = 0;
  private lastAiMs = 0;
  private lastFxAndPhysicsMs = 0;
  private hudFallbackSnaps: HudSnapshot['enemies'] = [];
  private lastSunAnchorX = 9999;
  private lastSunAnchorZ = 9999;
  private aiCamPos = new THREE.Vector3();
  private aiCamFwd = new THREE.Vector3();
  private readonly smokeBlockerCb = (a: THREE.Vector3, b: THREE.Vector3) =>
    this.grenades.isSegmentBlockedBySmoke(a, b);
  private readonly groundHeightAiCb = (x: number, z: number, refY?: number) =>
    this.floorHeightAt(x, z, refY ?? 0);
  private readonly groundHeightPlayerCb = (x: number, z: number, refY?: number) =>
    this.floorHeightAt(x, z, refY ?? this.playerPos.y);
  private mpAiTargets: AIPlayerTarget[] = [];
  private projScratch = new THREE.Vector3();
  private lastAimTarget = new THREE.Vector3();

  // Level 18 Match Flow, Synchronized Timer & Authoritative Result State
  private countdownSeconds = 0;
  private goBannerTimer = 0;
  private mpEnemiesRemaining = 47;
  private mpEnemiesTotal = 47;
  private mpMatchElapsed = 0;
  private mpClockStartedAt = 0;
  private localDeaths = 0;
  private localDamageDealt = 0;
  private enemiesAlerted = 0;
  private alertedEnemyIds = new Set<string>();
  private resultTransitionOutcome: 'victory' | 'defeat' | null = null;
  private resultTransitionTimer = 0;
  private matchResult: MatchResultSummary | null = null;
  private reportedMatchFinished = false;

  // Level 19 Score / Kill / Assist / Kill Feed & Level 20 Persistence Hooks
  private scoreManager = new ScoreManager();
  private localScore = 0;
  private localAssists = 0;
  private localStealthKills = 0;
  private localObjectiveContribution = 0;
  private localSurvivalFrozenAt: number | null = null;
  private mpTeamScore = 0;
  private killFeed: KillFeedItem[] = [];
  private killFeedSeq = 0;
  private scorePopups: ScorePopupHud[] = [];
  private scorePopupSeq = 0;
  private weaponKillsThisMatch: Record<WeaponId, number> = {
    pistol: 0,
    smg: 0,
    carbine: 0,
    shotgun: 0,
    dmr: 0,
  };
  private unlockedWeaponsSet = new Set<WeaponId>(['carbine', 'pistol']);
  private persistentAttachments: Record<WeaponId, AttachmentId[]> = {
    pistol: [],
    smg: [],
    carbine: ['suppressor'],
    shotgun: [],
    dmr: ['scope_4x'],
  };
  private preferredStartGrenade: GrenadeType = 'frag';
  private onMatchFinishedCallback?: (data: {
    result: MatchResultSummary;
    localPlayerId: string;
    weaponKills: Record<string, number>;
    unlockedWeapons: WeaponId[];
    weaponAttachments: Record<WeaponId, AttachmentId[]>;
    activeWeapon: WeaponId;
    defaultLoadout: (WeaponId | null)[];
    preferredGrenade: GrenadeType;
  }) => void;

  // Game & Player State
  private phase: HudSnapshot['phase'] = 'briefing';
  private missionNumber = 1;
  private missionTitle = 'MISSION 01 — INFILTRATION';
  private playerPos = new THREE.Vector3(-7.5, 0, 74);
  private playerYaw = Math.PI + 0.14; // Facing North (-Z) slightly angled toward base center
  private cameraYaw = Math.PI + 0.14;
  private cameraPitch = -0.14;
  private targetCameraYaw = Math.PI + 0.14;
  private targetCameraPitch = -0.14;
  private currentFov = 58;

  private health = 100;
  private visualHealth = 100;
  private maxHealth = 100;
  private armor = 75;
  private visualArmor = 75;
  private maxArmor = 100;
  private medkits = 2;
  private maxMedkits = MAX_MEDKITS;
  private stamina = 100;
  private crouching = false;
  private prone = false;
  private walking = false;
  private walkToggle = false;
  private sprinting = false;
  private sprintHeld = false;
  private sprintLocked = false;
  private aiming = false;
  private prevAiming = false;
  private inCover = false;
  private coverLock = false;
  private coverLabel: string | null = null;
  private prevPlayerYaw = Math.PI + 0.14;
  private turnRate = 0;
  private playerHeadYaw = 0;
  private playerHitStagger = 0;
  private playerHitPart: 'head' | 'body' | 'limb' | 'heavy' | 'explosion' = 'body';
  private playerHitDirX = 0;

  // Jump, Vault & Smooth Locomotion State
  private verticalVel = 0;
  private grounded = true;
  private jumpPreservedSprint = false;
  private landingImpact = 0;
  private crouchBlend = 0;
  private proneBlend = 0;
  private vaulting = false;
  private vaultProgress = 0;
  private vaultDuration = 0.46;
  private vaultStartPos = new THREE.Vector3();
  private vaultPeakPos = new THREE.Vector3();
  private vaultEndPos = new THREE.Vector3();
  private vaultYaw = 0;
  private vaultColliderRef: CompoundData['colliders'][number] | null = null;
  private vaultCandidate: {
    start: THREE.Vector3;
    peak: THREE.Vector3;
    end: THREE.Vector3;
    yaw: number;
    duration: number;
    mode: 'vault' | 'climb';
    box: CompoundData['colliders'][number];
  } | null = null;
  private vaultCandidateScratch = {
    start: new THREE.Vector3(),
    peak: new THREE.Vector3(),
    end: new THREE.Vector3(),
    yaw: 0,
    duration: 0.44,
    mode: 'vault' as 'vault' | 'climb',
    box: null as unknown as CompoundData['colliders'][number],
  };
  private onZipline = false;
  private ziplineDef: ZiplineDef | null = null;
  private ziplineProgress = 0;
  private ziplineDuration = 1.6;
  private ziplineMountPos = new THREE.Vector3();
  private ziplineStart = new THREE.Vector3();
  private ziplineEnd = new THREE.Vector3();
  private ziplineLand = new THREE.Vector3();
  private ziplineYaw = 0;
  private nearbyZipline: ZiplineDef | null = null;
  private nearbyZiplineToB = true;
  private nearbyZiplineLabel: string | null = null;
  private doors: MapDoorRuntime[] = [];
  private doorMap = new Map<string, MapDoorRuntime>();
  private nearbyDoor: MapDoorRuntime | null = null;
  private smoothInputX = 0;
  private smoothInputY = 0;
  private currentMoveSpeed = 0;
  private sprintBlockedTimer = 0;

  private weaponSlots: (WeaponId | null)[] = ['carbine', 'pistol', null];
  private activeSlotIndex = 0;
  private activeWeapon: WeaponId = 'carbine';
  private weaponAttachments: Record<WeaponId, AttachmentId[]> = {
    pistol: [],
    smg: [],
    carbine: ['suppressor'],
    shotgun: [],
    dmr: [],
  };
  private effectiveStatsCache: Record<WeaponId, EffectiveWeaponStats> = {
    pistol: computeEffectiveWeaponStats('pistol', []),
    smg: computeEffectiveWeaponStats('smg', []),
    carbine: computeEffectiveWeaponStats('carbine', ['suppressor']),
    shotgun: computeEffectiveWeaponStats('shotgun', []),
    dmr: computeEffectiveWeaponStats('dmr', []),
  };
  private ammo: Record<WeaponId, WeaponRuntime> = {
    pistol: { mag: WEAPONS.pistol.magSize, reserve: 75 },
    smg: { mag: WEAPONS.smg.magSize, reserve: 96 },
    carbine: { mag: WEAPONS.carbine.magSize, reserve: 120 },
    shotgun: { mag: WEAPONS.shotgun.magSize, reserve: 24 },
    dmr: { mag: WEAPONS.dmr.magSize, reserve: 24 },
  };
  private fireTimer = 0;
  private reloading = false;
  private reloadTimer = 0;
  private healing = false;
  private healTimer = 0;
  private healDuration = 2.0;
  private emptyClickPromptTimer = 0;
  private dryFireCooldown = 0;
  private switching = false;
  private switchTimer = 0;
  private switchDuration = 0.25;
  private holstered = false;
  private holsterBlend = 0;
  private holsterCooldown = 0;
  private lastWheelSwitchAt = 0;
  private recoil = 0;
  private recoilPitchOffset = 0;
  private cameraRecoilPitch = 0;
  private cameraRecoilYaw = 0;
  private cameraShake = 0;
  private muzzleFlashTimer = 0;
  private stepTimer = 0;

  // Grenade & Throwable System
  private grenades!: GrenadeManager;
  private throwables: ThrowableInventory = createInitialThrowableInventory();
  private activeGrenade: GrenadeType = 'frag';
  private grenadeThrowMode = false;
  private grenadeCharge = 0;
  private flashBlindAlpha = 0;
  private inSmokeEffect = false;
  private grenadeDangerZones: GrenadeDangerZone[] = [];
  private grenadeThrowOrigin = new THREE.Vector3();
  private grenadeThrowVel = new THREE.Vector3();

  private worldPickups: WorldPickup[] = [];
  private nearbyWeaponPickup: WorldPickup | null = null;
  private nearbySupplyPickup: WorldPickup | null = null;
  private replacePromptTick = 0;
  private pickupToast: PickupToast | null = null;
  private pickupToastTimer = 0;
  private pickupToastSeq = 0;

  private hitMarkerAlpha = 0;
  private hitHeadshot = false;
  private damageFlashAlpha = 0;
  private damageIndicators: { id: number; attackerX: number; attackerZ: number; alpha: number }[] = [];
  private damageIndicatorSeq = 0;
  private targetOnEnemy = false;
  private prevTargetOnEnemy = false;
  private crosshairEnemyId: string | null = null;
  private lastDamagedEnemyId: string | null = null;
  private lastDamagedTimer = 0;
  private kills = 0;
  private headshots = 0;
  private shotsFired = 0;
  private shotsHit = 0;
  private damageTaken = 0;
  private bonusScore = 0;
  private failureReason: string | null = null;
  private interactProgress = 0;
  private alertLevel: HudSnapshot['alertLevel'] = 'CLEAR';
  private dynamicMarkers: THREE.Mesh[] = [];

  // Pre-allocated FX Pools & Shared Geometries (zero GC per shot / drop / alert)
  private tracers: TracerFX[] = [];
  private tracerCursor = 0;
  private impacts: ImpactFX[] = [];
  private impactCursor: Record<ImpactKind, number> = { box: 0, splinter: 0, smoke: 0 };
  private impactMarks: THREE.Mesh[] = [];
  private impactMarkCursor = 0;
  private casings: ShellCasingFX[] = [];
  private casingCursor = 0;
  private pickupBursts: PickupBurstFX[] = [];
  private pickupBurstCursor = 0;
  private alertPulses: AlertPulseFX[] = [];
  private alertPulseCursor = 0;
  private fxBoxGeo = new THREE.BoxGeometry(0.05, 0.05, 0.05);
  private fxSplinterGeo = new THREE.BoxGeometry(0.024, 0.024, 0.09);
  private fxSmokeGeo = new THREE.SphereGeometry(0.06, 6, 6);
  private fxMarkGeo = new THREE.CircleGeometry(0.042, 8);
  private fxCasingGeo = new THREE.CylinderGeometry(0.006, 0.006, 0.028, 6);
  private fxBurstRingGeo = new THREE.RingGeometry(0.24, 0.36, 18);
  private fxCasingBrassMat = new THREE.MeshBasicMaterial({ color: 0xd9a441 });
  private fxCasingShellMat = new THREE.MeshBasicMaterial({ color: 0xb91c1c });
  private fxMarkMat = new THREE.MeshBasicMaterial({
    color: 0x161615,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  private raycaster = new THREE.Raycaster();

  // Input State
  private keys: Record<string, boolean> = {};
  private mouseDownLeft = false;
  private mouseDownRight = false;
  private pointerLocked = false;
  private mobileInput: MobileInputState = { moveX: 0, moveY: 0, sprint: false, firing: false };
  private mobileAimActive = false;
  private interacting = false;
  private lastTouchInputAt = 0;

  // Stabilized Camera & Aiming State
  private camFollowPos = new THREE.Vector3();
  private lastValidPlayerPos = new THREE.Vector3(0, 0, 74);
  private safeShoulderSmooth = 0.60;
  private camDistCurrent = 2.75;
  private adsBlend = 0;
  private smoothAimPoint = new THREE.Vector3();
  private hasSmoothAim = false;
  private aimYawOffset = 0;
  private aimTargetPitch = 0;
  private thermalBattery = 100;
  private subsystemErrorLogAt = new Map<string, number>();

  constructor(container: HTMLElement, onHudUpdate: (snap: HudSnapshot) => void) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.init();
  }

  private detectSoftwareGl(): boolean {
    try {
      const probe = document.createElement('canvas');
      const gl = probe.getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    } catch {
      return false;
    }
  }

  private init() {
    this.isSoftwareGl = this.detectSoftwareGl();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false, // Tile-GPU bandwidth optimization (captureScreenshot renders synchronously on demand)
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.6));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    if (!this.isSoftwareGl) {
      this.renderer.shadowMap.autoUpdate = false;
      this.renderer.shadowMap.needsUpdate = true;
    }

    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h);
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    const horizonColor = 0x8ea1b0;
    this.scene.background = new THREE.Color(horizonColor);
    this.scene.fog = new THREE.FogExp2(horizonColor, 0.0042);

    this.camera = new THREE.PerspectiveCamera(this.currentFov, w / h, 0.12, 420);

    // Procedural Studio IBL Environment Map for metallic weapons, vehicles, and optics on hardware GPUs
    if (!this.isSoftwareGl) {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      pmrem.dispose();
    } else {
      this.scene.environment = null;
    }

    // Atmospheric Sky Dome (gradient zenith to misty horizon)
    this.addSkyDome();

    // 3-Point Outdoor Tactical Daylight Rig (Warm key sun + Cool sky/ground hemisphere + Rim backlight)
    const hemi = new THREE.HemisphereLight(0xb9d1e6, 0x3e4234, 0.85);
    this.hemiLight = hemi;
    this.scene.add(hemi);

    this.sunLight = new THREE.DirectionalLight(0xfff1d6, 2.15);
    this.sunLight.position.set(58, 72, 44);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.width = 1024;
    this.sunLight.shadow.mapSize.height = 1024;
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 165;
    const d = 46;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.025;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    const rimLight = new THREE.DirectionalLight(0x9ab8d4, 0.45);
    rimLight.position.set(-50, 35, -60);
    this.scene.add(rimLight);

    // Procedural Textures & World
    this.textures = createTacticalTextures(
      this.isSoftwareGl ? 1 : this.renderer.capabilities.getMaxAnisotropy()
    );
    this.compound = buildMilitaryCompound(this.textures);
    const theme = this.compound.theme;
    this.scene.background = new THREE.Color(theme.fogHex);
    this.scene.fog = new THREE.FogExp2(theme.fogHex, theme.fogDensity);
    this.hemiLight.color.setHex(theme.hemiSkyHex);
    this.hemiLight.groundColor.setHex(theme.hemiGroundHex);
    this.hemiLight.intensity = theme.hemiIntensity;
    this.sunLight.color.setHex(theme.sunColorHex);
    this.sunLight.intensity = theme.sunIntensity;
    if (this.skyMat) {
      this.skyMat.uniforms.topColor.value.setHex(theme.skyTopHex);
      this.skyMat.uniforms.midColor.value.setHex(theme.skyMidHex);
      this.skyMat.uniforms.bottomColor.value.setHex(theme.skyBottomHex);
    }
    this.doors = this.compound.doors || [];
    this.doorMap.clear();
    for (const d of this.doors) {
      this.doorMap.set(d.id, d);
    }
    this.buildSpatialHashes();
    this.navGrid = buildNavGrid(this.compound.colliders, this.compound.doors);
    this.towerNavMap.clear();
    for (const tn of this.compound.towerNavs) {
      this.towerNavMap.set(tn.id, tn);
    }
    this.scene.add(this.compound.root);
    this.tagCompoundSurfaces();
    this.configureMissionObjectives(1);
    this.freezeStaticCompoundMatrices();

    // Player Special-Operations Soldier
    this.playerRig = buildSoldierModel(this.textures, false, 'operator', this.localAppearance);
    setActiveWeaponMesh(this.playerRig, this.activeWeapon);
    this.scene.add(this.playerRig.root);

    this.muzzlePointLight = new THREE.PointLight(0xffb74d, 0, 9, 2);
    this.scene.add(this.muzzlePointLight);

    // Spawn Enemy Garrison (Patrols, Checkpoint Guards, Watchtowers, Bunker/Warehouse defenders)
    const garrison = spawnEnemyGarrison(this.scene, this.textures, this.compound.groundHeightAt);
    this.enemies = garrison.units;
    this.enemyHitMeshes = garrison.hitMeshes;
    this.rebuildEnemyMap();
    this.rebuildAimRayTargets();
    this.worldPickups = spawnWorldPickups(this.scene, this.compound.groundHeightAt);
    this.initFxPools();
    this.grenades = new GrenadeManager(this.scene);
    this.initLobbyStagingPads();

    // Position player on south overlooking ridge
    this.resetPlayerToSpawn();
    this.scoreManager.reset();
    this.scoreManager.upsertPlayer({
      playerId: 'player_1',
      slotIndex: 0,
      displayName: this.localAppearance.displayName,
      isHost: true,
      connected: true,
      alive: true,
    });

    this.warmupPooledShaders();

    this.bindEvents();
    this.emitHud();
    this.tick();
  }

  private rebuildEnemyMap() {
    this.enemyMap.clear();
    for (const u of this.enemies) {
      this.enemyMap.set(u.id, u);
    }
  }

  private getAppearanceKey(a: PlayerAppearance): string {
    return `${a.presetId}|${a.displayName}|${a.hairstyle}|${a.clothing}|${a.skinTone}|${a.hairColor}`;
  }

  private initLobbyStagingPads() {
    const slots: Array<{ x: number; z: number; yaw: number }> = [
      { x: -10.2, z: 74.0, yaw: 0.18 },
      { x: -8.4, z: 73.6, yaw: 0.06 },
      { x: -6.6, z: 73.6, yaw: -0.06 },
      { x: -4.8, z: 74.0, yaw: -0.18 },
    ];
    this.mpLobbySlots = slots.map((cfg, idx) => {
      const y = this.floorHeightAt(cfg.x, cfg.z, 5);
      const ringGeo = new THREE.RingGeometry(0.46, 0.58, 32);
      const padMat = new THREE.MeshBasicMaterial({
        color: 0x64748b,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.72,
      });
      const padRing = new THREE.Mesh(ringGeo, padMat);
      padRing.rotation.x = -Math.PI / 2;
      padRing.position.set(cfg.x, y + 0.04, cfg.z);
      padRing.visible = false;
      this.scene.add(padRing);

      return {
        slotIndex: idx as 0 | 1 | 2 | 3,
        playerId: null,
        appearanceKey: '',
        activeWeapon: 'carbine',
        displayName: '',
        isHost: false,
        ready: false,
        connected: false,
        position: new THREE.Vector3(cfg.x, y, cfg.z),
        baseYaw: cfg.yaw,
        rig: null,
        padRing,
        padMat,
      };
    });
  }

  private disposeLobbySlotRigs() {
    for (const slot of this.mpLobbySlots) {
      slot.padRing.visible = false;
      slot.playerId = null;
      slot.appearanceKey = '';
      if (slot.rig) {
        this.scene.remove(slot.rig.root);
        disposeSoldierRig(slot.rig);
        slot.rig = null;
      }
    }
  }

  private disposeRemotePlayers() {
    for (const rp of this.remotePlayers.values()) {
      this.scene.remove(rp.rig.root);
      disposeSoldierRig(rp.rig);
    }
    this.remotePlayers.clear();
  }

  public setLocalAppearance(appearance: PlayerAppearance, previewWeapon?: WeaponId) {
    this.localAppearance = { ...appearance };
    if (previewWeapon && (this.phase === 'briefing' || this.phase === 'lobby')) {
      this.activeWeapon = previewWeapon;
      this.weaponSlots[0] = previewWeapon === 'pistol' ? 'carbine' : previewWeapon;
    }

    const prevPos = this.playerRig ? this.playerRig.root.position.clone() : this.playerPos.clone();
    const prevRotY = this.playerRig ? this.playerRig.root.rotation.y : this.playerYaw;
    const wasVisible = this.playerRig ? this.playerRig.root.visible : true;

    if (this.playerRig) {
      this.scene.remove(this.playerRig.root);
      disposeSoldierRig(this.playerRig);
    }
    this.playerRig = buildSoldierModel(this.textures, false, 'operator', this.localAppearance);
    setActiveWeaponMesh(this.playerRig, this.activeWeapon);
    this.playerRig.root.position.copy(prevPos);
    this.playerRig.root.rotation.y = prevRotY;
    this.playerRig.root.visible = wasVisible;
    this.scene.add(this.playerRig.root);

    if (this.phase === 'lobby' && this.mpMeeting && this.mpLocalPlayerId) {
      const localSlot = this.mpLobbySlots.find((s) => s.playerId === this.mpLocalPlayerId);
      if (localSlot) {
        localSlot.displayName = this.localAppearance.displayName;
        localSlot.activeWeapon = this.activeWeapon;
        localSlot.appearanceKey = this.getAppearanceKey(this.localAppearance);
        if (localSlot.rig) {
          this.scene.remove(localSlot.rig.root);
          disposeSoldierRig(localSlot.rig);
        }
        localSlot.rig = buildSoldierModel(this.textures, false, 'operator', this.localAppearance);
        setActiveWeaponMesh(localSlot.rig, this.activeWeapon);
        localSlot.rig.root.position.copy(localSlot.position);
        localSlot.rig.root.rotation.y = localSlot.baseYaw;
        this.scene.add(localSlot.rig.root);
      }
      this.mpClient?.updateAppearance(this.localAppearance, this.activeWeapon);
    }

    this.hudThrottle = 0;
    this.emitHud();
  }

  public setOnMatchFinished(
    cb?: (data: {
      result: MatchResultSummary;
      localPlayerId: string;
      weaponKills: Record<string, number>;
      unlockedWeapons: WeaponId[];
      weaponAttachments: Record<WeaponId, AttachmentId[]>;
      activeWeapon: WeaponId;
      defaultLoadout: (WeaponId | null)[];
      preferredGrenade: GrenadeType;
    }) => void
  ) {
    this.onMatchFinishedCallback = cb;
  }

  public applyPersistentProfile(profile: {
    unlockedWeapons: WeaponId[];
    weaponAttachments: Record<WeaponId, AttachmentId[]>;
    preferredGrenade?: GrenadeType;
  }) {
    this.unlockedWeaponsSet = new Set<WeaponId>(['carbine', 'pistol', ...profile.unlockedWeapons]);
    const weapons: WeaponId[] = ['pistol', 'smg', 'carbine', 'shotgun', 'dmr'];
    for (const w of weapons) {
      const list = profile.weaponAttachments[w];
      if (Array.isArray(list)) {
        this.persistentAttachments[w] = [...list];
      }
    }
    if (profile.preferredGrenade) {
      this.preferredStartGrenade = profile.preferredGrenade;
      if (this.phase === 'briefing' || this.phase === 'lobby') {
        this.activeGrenade = profile.preferredGrenade;
      }
    }
  }

  public attachMultiplayerClient(client: MultiplayerClient | null) {
    this.mpClient = client;
  }

  public enterMeetingLobby(meeting: MeetingSnapshot, localPlayerId: string) {
    if (this.disposed) return;
    this.isMultiplayer = true;
    this.mpMeeting = meeting;
    this.mpLocalPlayerId = localPlayerId;
    this.mpLocalDead = false;
    this.mpSpectatePlayerId = null;
    this.mpWasHost = Boolean(meeting.hostId === localPlayerId);
    this.mpEnemiesRegistered = false;
    this.countdownSeconds = 0;
    this.goBannerTimer = 0;
    this.resultTransitionOutcome = null;
    this.resultTransitionTimer = 0;
    this.matchResult = null;
    this.disposeRemotePlayers();
    this.enemyRemoteTargets.clear();
    this.mpLastEnemySent.clear();
    this.mpLastSentPlayerState = null;
    this.mpSeenEventIds.clear();
    this.mpSeenEventQueue.length = 0;
    this.mpEnemyHeartbeatTimer = 0;
    this.pendingPickupClaims.clear();
    this.thermal.forceReset(this.scene, this.sunLight, this.hemiLight, this.skyMat);
    this.clearAllInputState();

    this.phase = 'lobby';
    if (this.playerRig) {
      this.playerRig.root.visible = false;
    }
    this.currentFov = 56;
    this.camera.fov = 56;
    this.camera.updateProjectionMatrix();

    this.syncMeetingSnapshot(meeting, localPlayerId);
  }

  public syncMeetingSnapshot(meeting: MeetingSnapshot, localPlayerId: string | null) {
    this.mpMeeting = meeting;
    if (localPlayerId) {
      this.mpLocalPlayerId = localPlayerId;
    }
    if (meeting.enemiesTotal > 0) {
      this.mpEnemiesRemaining = meeting.enemiesRemaining;
      this.mpEnemiesTotal = meeting.enemiesTotal;
    }

    if (this.phase === 'lobby') {
      for (let i = 0; i < this.mpLobbySlots.length; i++) {
        const slot = this.mpLobbySlots[i];
        const info = meeting.slots[i];
        if (!info || !info.playerId || !info.appearance) {
          slot.padRing.visible = false;
          slot.playerId = null;
          slot.appearanceKey = '';
          if (slot.rig) {
            this.scene.remove(slot.rig.root);
            disposeSoldierRig(slot.rig);
            slot.rig = null;
          }
          continue;
        }

        slot.playerId = info.playerId;
        slot.displayName = info.appearance.displayName;
        slot.isHost = info.isHost;
        slot.ready = info.ready;
        slot.connected = info.connected;
        slot.activeWeapon = info.activeWeapon;
        slot.padRing.visible = true;
        slot.padMat.color.setHex(
          !info.connected
            ? 0xef4444
            : info.isHost
              ? 0xf59e0b
              : info.ready
                ? 0x10b981
                : 0x64748b
        );

        const nextKey = this.getAppearanceKey(info.appearance);
        if (!slot.rig || slot.appearanceKey !== nextKey) {
          if (slot.rig) {
            this.scene.remove(slot.rig.root);
            disposeSoldierRig(slot.rig);
          }
          slot.rig = buildSoldierModel(this.textures, false, 'operator', info.appearance);
          slot.rig.root.position.copy(slot.position);
          slot.rig.root.rotation.y = slot.baseYaw;
          this.scene.add(slot.rig.root);
          slot.appearanceKey = nextKey;
        }
        setActiveWeaponMesh(slot.rig, info.activeWeapon);
      }
    } else if (this.isMultiplayer) {
      this.mpTeamScore = meeting.teamScore ?? this.mpTeamScore;
      const activeIds = new Set<string>();
      for (const s of meeting.slots) {
        if (!s.playerId) continue;
        activeIds.add(s.playerId);
        if (s.playerId === this.mpLocalPlayerId) {
          this.localScore = s.score ?? this.localScore;
          this.localAssists = s.assists ?? this.localAssists;
          this.localStealthKills = s.stealthKills ?? this.localStealthKills;
          this.localObjectiveContribution = s.objectiveContribution ?? this.localObjectiveContribution;
          this.localDeaths = s.deaths;
          this.localDamageDealt = s.damageDealt;
          if (!s.alive && !this.mpLocalDead) {
            this.mpLocalDead = true;
            if (this.localSurvivalFrozenAt === null) {
              this.localSurvivalFrozenAt = s.survivalSeconds || this.elapsed;
            }
          }
          continue;
        }
        const rp = this.remotePlayers.get(s.playerId);
        if (rp) {
          rp.isHost = s.isHost;
          rp.connected = s.connected;
          rp.alive = s.alive;
          rp.health = s.health;
          rp.armor = s.armor;
          rp.score = s.score ?? rp.score;
          rp.kills = s.kills;
          rp.assists = s.assists ?? rp.assists;
          rp.stealthKills = s.stealthKills ?? rp.stealthKills;
          rp.deaths = s.deaths;
          rp.damageDealt = s.damageDealt;
          rp.damageReceived = s.damageReceived;
          rp.objectiveContribution = s.objectiveContribution ?? rp.objectiveContribution;
          rp.survivalSeconds = s.survivalSeconds ?? rp.survivalSeconds;
          if (!rp.connected) {
            rp.vel.set(0, 0, 0);
            rp.speedRatio = 0;
            rp.walking = false;
            rp.sprinting = false;
            rp.firing = false;
            rp.aiming = false;
            rp.muzzleFlashTimer = 0;
            rp.rig.muzzleFlash.visible = false;
          }
          if (s.appearance) {
            rp.displayName = s.appearance.displayName;
          }
        }
      }
      for (const [pid, rp] of this.remotePlayers.entries()) {
        if (!activeIds.has(pid)) {
          this.scene.remove(rp.rig.root);
          disposeSoldierRig(rp.rig);
          this.remotePlayers.delete(pid);
          if (this.mpSpectatePlayerId === pid) {
            this.cycleSpectateTarget();
          }
        }
      }

      if (
        (this.phase === 'playing' || this.phase === 'countdown') &&
        this.mpClient?.isHost &&
        !this.mpWasHost
      ) {
        this.mpWasHost = true;
        for (const u of this.enemies) {
          if (u.state === 'DEAD' || u.removedFromScene) continue;
          const tgt = this.enemyRemoteTargets.get(u.id);
          if (tgt && Number.isFinite(tgt.x) && Number.isFinite(tgt.y) && Number.isFinite(tgt.z)) {
            u.position.set(tgt.x, tgt.y, tgt.z);
            u.yaw = Number.isFinite(tgt.yaw) ? tgt.yaw : u.yaw;
            u.pitchAim = Number.isFinite(tgt.pitchAim) ? tgt.pitchAim : u.pitchAim;
            u.headYaw = Number.isFinite(tgt.headYaw) ? tgt.headYaw : u.headYaw;
            u.rig.root.position.copy(u.position);
            u.rig.root.rotation.y = u.yaw;
          }
        }
        this.mpLastEnemySent.clear();
        this.mpEnemyHeartbeatTimer = 1.0;
        this.registerHostEnemiesIfNeeded();
        this.mpEnemySendTimer = 0.08;
      }
    }

    this.hudThrottle = 0;
    this.emitHud();
  }

  public leaveMultiplayerLobby() {
    this.disposeLobbySlotRigs();
    this.disposeRemotePlayers();
    this.enemyRemoteTargets.clear();
    this.mpSeenEventIds.clear();
    this.mpSeenEventQueue.length = 0;
    this.pendingPickupClaims.clear();
    this.isMultiplayer = false;
    this.mpMeeting = null;
    this.mpLocalPlayerId = null;
    this.mpLocalDead = false;
    this.mpSpectatePlayerId = null;
    this.mpWasHost = false;
    this.mpEnemiesRegistered = false;
    this.mpClient = null;
    this.resetSession('briefing', 1);
  }

  private spawnMultiplayerOperators(
    meeting: MeetingSnapshot,
    spawnPoints: { playerId: string; slotIndex: number; x: number; z: number; yaw: number }[]
  ) {
    this.disposeRemotePlayers();
    const localSp = spawnPoints.find((sp) => sp.playerId === this.mpLocalPlayerId) ?? spawnPoints[0];
    if (localSp) {
      const sy = this.floorHeightAt(localSp.x, localSp.z, 5);
      this.playerPos.set(localSp.x, sy, localSp.z);
      this.playerYaw = localSp.yaw;
      this.prevPlayerYaw = localSp.yaw;
      this.cameraYaw = localSp.yaw;
      this.targetCameraYaw = localSp.yaw;
      this.camFollowPos.copy(this.playerPos);
      this.playerRig.root.position.copy(this.playerPos);
      this.playerRig.root.rotation.y = this.playerYaw;
      this.playerRig.root.visible = true;
      this.computeDesiredCamera(_camDesired, _camTarget, true);
      this.camera.position.copy(_camDesired);
      this.camera.lookAt(_camTarget);
      this.camera.updateMatrixWorld(true);
    }

    for (const slot of meeting.slots) {
      if (!slot.playerId || slot.playerId === this.mpLocalPlayerId || !slot.appearance) continue;
      const sp = spawnPoints.find((p) => p.playerId === slot.playerId);
      const fallback = MULTIPLAYER_SPAWN_POINTS[slot.slotIndex] ?? MULTIPLAYER_SPAWN_POINTS[0];
      const sx = sp ? sp.x : fallback.x;
      const sz = sp ? sp.z : fallback.z;
      const sy = this.floorHeightAt(sx, sz, 5);
      const yaw = sp ? sp.yaw : fallback.yaw;

      const rig = buildSoldierModel(this.textures, false, 'operator', slot.appearance);
      setActiveWeaponMesh(rig, slot.activeWeapon || 'carbine');
      rig.root.position.set(sx, sy, sz);
      rig.root.rotation.y = yaw;
      this.scene.add(rig.root);

      this.remotePlayers.set(slot.playerId, {
        playerId: slot.playerId,
        slotIndex: slot.slotIndex,
        displayName: slot.appearance.displayName,
        isHost: slot.isHost,
        connected: slot.connected,
        alive: slot.alive,
        health: slot.health,
        maxHealth: 100,
        armor: slot.armor,
        score: slot.score ?? 0,
        kills: slot.kills,
        assists: slot.assists ?? 0,
        stealthKills: slot.stealthKills ?? 0,
        deaths: slot.deaths,
        damageDealt: slot.damageDealt,
        damageReceived: slot.damageReceived,
        objectiveContribution: slot.objectiveContribution ?? 0,
        survivalSeconds: slot.survivalSeconds ?? 0,
        appearance: slot.appearance,
        rig,
        pos: new THREE.Vector3(sx, sy, sz),
        targetPos: new THREE.Vector3(sx, sy, sz),
        vel: new THREE.Vector3(),
        yaw,
        targetYaw: yaw,
        aimPitch: -0.1,
        targetAimPitch: -0.1,
        speedRatio: 0,
        walking: false,
        sprinting: false,
        crouching: false,
        prone: false,
        aiming: false,
        firing: false,
        inCover: false,
        grounded: true,
        prevGrounded: true,
        landingImpact: 0,
        vaulting: false,
        onZipline: false,
        reloading: false,
        reloadProgress: 0,
        healing: false,
        healProgress: 0,
        holstered: false,
        holsterProgress: 0,
        activeWeapon: slot.activeWeapon || 'carbine',
        muzzleFlashTimer: 0,
        verticalVel: 0,
        switching: false,
        switchProgress: 0,
        hitStagger: 0,
        hitPart: 'body',
        hitDirX: 0,
        turnRate: 0,
        prevYaw: yaw,
        stepTimer: 0.25,
        deathProgress: slot.alive ? 0 : 1,
        removedCorpse: false,
        lastPacketAt: performance.now(),
      });
    }
  }

  private registerHostEnemiesIfNeeded() {
    if (!this.isMultiplayer || !this.mpClient?.isHost || this.mpEnemiesRegistered) return;
    this.mpEnemiesRegistered = true;
    this.mpEnemiesTotal = this.enemies.length;
    this.mpEnemiesRemaining = this.enemies.filter((u) => u.state !== 'DEAD').length;
    this.mpClient.registerEnemies(
      this.enemies.map((u) => ({
        id: u.id,
        archetype: u.archetype,
        weaponId: u.weaponId,
        health: u.health,
        maxHealth: u.maxHealth,
        x: u.position.x,
        y: u.position.y,
        z: u.position.z,
        yaw: u.yaw,
      }))
    );
  }

  public beginMultiplayerCountdown(
    meeting: MeetingSnapshot,
    spawnPoints: { playerId: string; slotIndex: number; x: number; z: number; yaw: number }[],
    missionNumber: number,
    secondsRemaining: number
  ) {
    if (this.disposed) return;
    this.isMultiplayer = true;
    this.mpMeeting = meeting;
    this.mpWasHost = Boolean(this.mpClient?.isHost);

    if (this.phase !== 'countdown') {
      this.mpLocalDead = false;
      this.mpSpectatePlayerId = null;
      this.disposeLobbySlotRigs();
      this.resetSession('countdown', missionNumber);
      this.spawnMultiplayerOperators(meeting, spawnPoints);
      this.mpEnemiesTotal = this.enemies.length;
      this.mpEnemiesRemaining = this.enemies.length;
      this.mpMatchElapsed = 0;
      this.goBannerTimer = 0;
      this.registerHostEnemiesIfNeeded();
    }

    this.countdownSeconds = Math.max(1, secondsRemaining);
    this.audio.playWeaponSwitch();
    this.hudThrottle = 0;
    this.emitHud();
  }

  public startMultiplayerMatch(
    meeting: MeetingSnapshot,
    spawnPoints: { playerId: string; slotIndex: number; x: number; z: number; yaw: number }[],
    missionNumber: number,
    matchStartedAt?: number
  ) {
    if (this.disposed) return;
    const isInPlaceReconnect =
      this.phase === 'playing' &&
      this.isMultiplayer &&
      Boolean(this.mpMeeting?.code) &&
      this.mpMeeting?.code === meeting.code;

    this.isMultiplayer = true;
    this.mpMeeting = meeting;
    this.mpWasHost = Boolean(this.mpClient?.isHost);
    this.disposeLobbySlotRigs();

    if (this.phase === 'countdown') {
      this.phase = 'playing';
      this.countdownSeconds = 0;
      this.goBannerTimer = 0.95;
      this.elapsed = 0;
      this.mpMatchElapsed = 0;
      this.mpClockStartedAt = performance.now();
      this.lastTime = performance.now();
      this.registerHostEnemiesIfNeeded();
      this.audio.playRadioCue();
      this.hudThrottle = 0;
      this.emitHud();
      return;
    }

    if (!isInPlaceReconnect) {
      this.mpLocalDead = false;
      this.mpSpectatePlayerId = null;
      this.resetSession('playing', missionNumber);
      this.spawnMultiplayerOperators(meeting, spawnPoints);
    } else {
      this.syncMeetingSnapshot(meeting, this.mpLocalPlayerId);
    }
    this.mpEnemiesTotal = meeting.enemiesTotal > 0 ? meeting.enemiesTotal : this.enemies.length;
    this.mpEnemiesRemaining = meeting.enemiesTotal > 0 ? meeting.enemiesRemaining : this.enemies.length;
    const elapsedSec = meeting.matchElapsedSeconds > 0
      ? meeting.matchElapsedSeconds
      : matchStartedAt
        ? Math.max(0, (Date.now() - matchStartedAt) / 1000)
        : 0;
    this.mpMatchElapsed = elapsedSec;
    this.elapsed = elapsedSec;
    this.mpClockStartedAt = performance.now() - elapsedSec * 1000;

    const localSlot = meeting.slots.find((s) => s.playerId === this.mpLocalPlayerId);
    if (localSlot) {
      this.health = localSlot.health;
      this.visualHealth = localSlot.health;
      this.armor = localSlot.armor;
      this.visualArmor = localSlot.armor;
      this.localScore = localSlot.score ?? 0;
      this.kills = localSlot.kills;
      this.localAssists = localSlot.assists ?? 0;
      this.localStealthKills = localSlot.stealthKills ?? 0;
      this.headshots = localSlot.headshots;
      this.localDeaths = localSlot.deaths;
      this.localDamageDealt = localSlot.damageDealt;
      this.localObjectiveContribution = localSlot.objectiveContribution ?? 0;
      if (!localSlot.alive) {
        this.mpLocalDead = true;
        this.localSurvivalFrozenAt = localSlot.survivalSeconds ?? elapsedSec;
        const firstAlive = Array.from(this.remotePlayers.values()).find(
          (rp) => rp.alive && rp.connected
        );
        this.mpSpectatePlayerId = firstAlive?.playerId ?? null;
      }
    }
    this.mpTeamScore = meeting.teamScore ?? 0;

    this.registerHostEnemiesIfNeeded();
    this.hudThrottle = 0;
    this.emitHud();
  }

  public returnToMeetingLobby(meeting: MeetingSnapshot) {
    if (this.disposed) return;
    this.resultTransitionOutcome = null;
    this.resultTransitionTimer = 0;
    this.matchResult = null;
    this.countdownSeconds = 0;
    this.goBannerTimer = 0;
    this.enterMeetingLobby(meeting, this.mpLocalPlayerId || '');
  }

  public cycleSpectateTarget() {
    if (!this.isMultiplayer || !this.mpLocalDead) return;
    const aliveIds = Array.from(this.remotePlayers.values())
      .filter((rp) => rp.alive && rp.connected)
      .map((rp) => rp.playerId);
    if (aliveIds.length === 0) {
      this.mpSpectatePlayerId = null;
      return;
    }
    const idx = this.mpSpectatePlayerId ? aliveIds.indexOf(this.mpSpectatePlayerId) : -1;
    this.mpSpectatePlayerId = aliveIds[(idx + 1) % aliveIds.length];
    this.emitHud();
  }

  private recordRemoteEventDedup(key: string): boolean {
    if (this.mpSeenEventIds.has(key)) return false;
    this.mpSeenEventIds.add(key);
    this.mpSeenEventQueue.push(key);
    if (this.mpSeenEventQueue.length > 400) {
      const oldest = this.mpSeenEventQueue.shift();
      if (oldest) this.mpSeenEventIds.delete(oldest);
    }
    return true;
  }

  public applyRemoteSyncSnapshot(
    players: PlayerTransformSync[],
    matchElapsedSeconds?: number,
    enemiesRemaining?: number,
    enemiesTotal?: number
  ) {
    if (!this.isMultiplayer || (this.phase !== 'playing' && this.phase !== 'countdown')) return;
    if (
      typeof matchElapsedSeconds === 'number' &&
      !this.resultTransitionOutcome &&
      this.phase === 'playing'
    ) {
      this.mpMatchElapsed = matchElapsedSeconds;
      this.mpClockStartedAt = performance.now() - matchElapsedSeconds * 1000;
      this.elapsed = matchElapsedSeconds;
    }
    if (typeof enemiesTotal === 'number' && enemiesTotal > 0) {
      this.mpEnemiesTotal = enemiesTotal;
    }
    if (typeof enemiesRemaining === 'number' && enemiesRemaining >= 0) {
      this.mpEnemiesRemaining = enemiesRemaining;
    }

    const now = performance.now();
    for (const p of players) {
      if (p.playerId === this.mpLocalPlayerId) continue;
      if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z)) continue;
      const rp = this.remotePlayers.get(p.playerId);
      if (!rp) continue;

      const distSq =
        (p.x - rp.pos.x) * (p.x - rp.pos.x) +
        (p.y - rp.pos.y) * (p.y - rp.pos.y) +
        (p.z - rp.pos.z) * (p.z - rp.pos.z);

      if (distSq > 100) {
        rp.pos.set(p.x, p.y, p.z);
        rp.vel.set(0, 0, 0);
      } else {
        const dt = Math.max(0.03, Math.min(0.25, (now - rp.lastPacketAt) / 1000));
        const vx = THREE.MathUtils.clamp((p.x - rp.targetPos.x) / dt, -14, 14);
        const vy = THREE.MathUtils.clamp((p.y - rp.targetPos.y) / dt, -20, 20);
        const vz = THREE.MathUtils.clamp((p.z - rp.targetPos.z) / dt, -14, 14);
        rp.vel.set(vx, vy, vz);
      }

      if (!rp.prevGrounded && p.grounded) {
        rp.landingImpact = 0.85;
      }
      rp.prevGrounded = p.grounded;

      rp.targetPos.set(p.x, p.y, p.z);
      rp.targetYaw = Number.isFinite(p.yaw) ? p.yaw : rp.targetYaw;
      rp.targetAimPitch = Number.isFinite(p.aimPitch) ? p.aimPitch : rp.targetAimPitch;
      rp.speedRatio = p.speedRatio;
      rp.walking =
        typeof p.walking === 'boolean'
          ? p.walking
          : !p.sprinting && !p.crouching && !p.prone && p.speedRatio > 0.08 && p.speedRatio < 0.58;
      rp.sprinting = p.sprinting;
      rp.crouching = p.crouching;
      rp.prone = p.prone;
      rp.aiming = p.aiming;
      rp.firing = p.firing;
      rp.inCover = p.inCover;
      rp.grounded = p.grounded;
      rp.verticalVel = typeof p.verticalVel === 'number' ? p.verticalVel : 0;
      rp.vaulting = p.vaulting;
      rp.onZipline = p.onZipline;
      rp.reloading = p.reloading;
      rp.reloadProgress = p.reloadProgress;
      rp.switching = Boolean(p.switching);
      rp.switchProgress = typeof p.switchProgress === 'number' ? p.switchProgress : 0;
      rp.healing = p.healing;
      rp.healProgress = p.healProgress;
      rp.holstered = Boolean(p.holstered);
      rp.holsterProgress = typeof p.holsterProgress === 'number' ? p.holsterProgress : rp.holstered ? 1 : 0;
      rp.health = p.health;
      rp.armor = p.armor;
      rp.alive = p.alive;
      rp.connected = true;
      rp.lastPacketAt = now;

      if (rp.activeWeapon !== p.activeWeapon) {
        rp.activeWeapon = p.activeWeapon;
        setActiveWeaponMesh(rp.rig, rp.activeWeapon);
      }
    }
  }

  public applyRemotePlayerFired(ev: RemoteFireBroadcast) {
    if (!this.isMultiplayer || this.phase !== 'playing') return;
    if (ev.playerId === this.mpLocalPlayerId) return;
    if (ev.fireId && !this.recordRemoteEventDedup(`fire:${ev.playerId}:${ev.fireId}`)) return;
    const rp = this.remotePlayers.get(ev.playerId);
    if (rp) {
      rp.muzzleFlashTimer = ev.suppressed ? 0.03 : 0.05;
      rp.rig.muzzleFlash.visible = true;
      rp.rig.muzzleFlash.rotation.z = Math.random() * Math.PI * 2;
    }
    _vecA.set(ev.muzzle.x, ev.muzzle.y, ev.muzzle.z);
    _vecB.set(ev.endPoint.x, ev.endPoint.y, ev.endPoint.z);
    this.spawnTracer(_vecA, _vecB, 0xd8ccb4);
    const dist = _vecA.distanceTo(this.playerPos);
    if (dist <= 26 && rp) {
      this.spawnShellCasing(_vecA, rp.yaw, ev.weaponId === 'shotgun');
    }
    this.audio.playGunshot(ev.weaponId, Math.max(2, dist * 0.8), ev.suppressed);
    if (this.mpClient?.isHost) {
      const wSpec = WEAPONS[ev.weaponId] ?? WEAPONS.carbine;
      const effRadius = ev.suppressed
        ? Math.max(STEALTH_SOUND_CONFIG.silencedMinRadius, wSpec.soundRadius * 0.25)
        : wSpec.soundRadius;
      alertEnemiesBySound(this.enemies, _vecA, effRadius, ev.playerId, {
        kind: ev.suppressed ? 'silenced_shot' : 'gunshot',
      });
    }
  }

  public applyRemoteEnemyDamaged(data: {
    enemyId: string;
    attackerId: string;
    damage?: number;
    health: number;
    maxHealth: number;
    isHeadshot: boolean;
    hitPart?: 'head' | 'body' | 'limb' | 'heavy' | 'explosion';
    hitDirX: number;
    enemiesRemaining?: number;
    enemiesTotal?: number;
  }) {
    if (typeof data.enemiesTotal === 'number' && data.enemiesTotal > 0) {
      this.mpEnemiesTotal = data.enemiesTotal;
    }
    if (typeof data.enemiesRemaining === 'number') {
      this.mpEnemiesRemaining = Math.max(0, data.enemiesRemaining);
    }
    if (data.attackerId === this.mpLocalPlayerId && data.damage && data.damage > 0) {
      this.localDamageDealt += Math.round(data.damage);
    } else if (data.damage && data.damage > 0) {
      const rp = this.remotePlayers.get(data.attackerId);
      if (rp) rp.damageDealt += Math.round(data.damage);
    }

    const unit = this.enemyMap.get(data.enemyId);
    if (!unit || unit.state === 'DEAD') return;
    const prevHp = unit.health;
    unit.health = Math.max(0, data.health);
    if (unit.health < prevHp) {
      unit.hitPart =
        data.hitPart ??
        (data.isHeadshot ? 'head' : (data.damage ?? 0) >= 35 ? 'heavy' : 'body');
      unit.hitDirX = data.hitDirX;
      unit.hitStagger = data.isHeadshot || (data.damage ?? 0) >= 35 ? 1.0 : 0.65;
      const rp = this.remotePlayers.get(data.attackerId);
      const attackerPos = rp ? rp.pos : this.playerPos;
      notifyEnemyDamaged(
        unit,
        data.attackerId,
        prevHp - unit.health,
        attackerPos,
        data.isHeadshot || (data.damage ?? 0) >= 35
      );
    }
  }

  public applyRemoteEnemyKilled(data: {
    enemyId: string;
    enemyArchetype?: EnemyUnit['archetype'];
    killerId: string;
    killerName?: string;
    isHeadshot: boolean;
    scoreAwarded?: number;
    killTags?: KillTag[];
    killerScore?: number;
    killerKills: number;
    killerHeadshots: number;
    killerStealthKills?: number;
    assists?: {
      playerId: string;
      displayName: string;
      assistScore: number;
      totalAssists: number;
      totalScore: number;
    }[];
    teamScore?: number;
    enemiesRemaining?: number;
    enemiesTotal?: number;
    droppedLoot?: PickupDropSpec[];
  }) {
    if (typeof data.enemiesTotal === 'number' && data.enemiesTotal > 0) {
      this.mpEnemiesTotal = data.enemiesTotal;
    }
    if (typeof data.enemiesRemaining === 'number') {
      this.mpEnemiesRemaining = Math.max(0, data.enemiesRemaining);
    }
    if (typeof data.teamScore === 'number') {
      this.mpTeamScore = data.teamScore;
    }

    const unit = this.enemyMap.get(data.enemyId);
    if (data.killerId === this.mpLocalPlayerId) {
      this.kills = data.killerKills;
      this.headshots = data.killerHeadshots;
      if (typeof data.killerScore === 'number') {
        this.localScore = data.killerScore;
      }
      if (typeof data.killerStealthKills === 'number') {
        this.localStealthKills = data.killerStealthKills;
      }
      this.weaponKillsThisMatch[this.activeWeapon] =
        (this.weaponKillsThisMatch[this.activeWeapon] ?? 0) + 1;
      if (data.scoreAwarded && data.scoreAwarded > 0) {
        this.pushScorePopup(data.scoreAwarded, 'KILL', data.killTags ?? []);
      }
    } else {
      const rp = this.remotePlayers.get(data.killerId);
      if (rp) {
        rp.kills = data.killerKills;
        if (typeof data.killerScore === 'number') rp.score = data.killerScore;
        if (typeof data.killerStealthKills === 'number') rp.stealthKills = data.killerStealthKills;
      }
    }

    if (Array.isArray(data.assists)) {
      for (const a of data.assists) {
        if (a.playerId === this.mpLocalPlayerId) {
          this.localAssists = a.totalAssists;
          this.localScore = a.totalScore;
          if (a.assistScore > 0) {
            this.pushScorePopup(a.assistScore, 'ASSIST', []);
          }
        } else {
          const rp = this.remotePlayers.get(a.playerId);
          if (rp) {
            rp.assists = a.totalAssists;
            rp.score = a.totalScore;
          }
        }
      }
    }

    const killerName =
      data.killerName ||
      (data.killerId === this.mpLocalPlayerId
        ? this.localAppearance.displayName
        : this.remotePlayers.get(data.killerId)?.displayName || 'OPERATOR');
    const archLabel = (data.enemyArchetype || unit?.archetype || 'soldier').toUpperCase();
    this.pushKillFeed(
      data.killerId,
      killerName,
      archLabel,
      this.activeWeapon,
      data.scoreAwarded ?? 100,
      data.killTags ?? []
    );

    if (Array.isArray(data.droppedLoot) && data.droppedLoot.length > 0) {
      for (const spec of data.droppedLoot) {
        this.applyRemotePickupSpawned(spec);
      }
    }

    if (!unit || unit.state === 'DEAD') return;
    unit.health = 0;
    this.handleEnemyKilled(unit, data.isHeadshot, false, undefined, Array.isArray(data.droppedLoot));
  }

  public applyRemoteEnemyBatch(items: EnemyBatchItem[]) {
    if (!this.isMultiplayer || this.mpClient?.isHost) return;
    for (const item of items) {
      const prevTgt = this.enemyRemoteTargets.get(item.id);
      this.enemyRemoteTargets.set(item.id, {
        x: item.x,
        y: item.y,
        z: item.z,
        yaw: item.yaw,
        pitchAim: item.pitchAim,
        headYaw: item.headYaw,
        crouching: item.crouching,
        inCover: item.inCover,
        reloading: item.reloading,
        reloadProgress: item.reloadProgress,
        state: item.state,
        tacticalState: item.tacticalState,
        attackState: item.attackState,
        targetPlayerId: item.targetPlayerId,
        weaponId: item.weaponId,
        sprinting: Boolean(item.sprinting),
        walking: Boolean(item.walking),
        switching: Boolean(item.switching),
        switchProgress: item.switchProgress ?? 0,
        airborne: Boolean(item.airborne),
        verticalVel: item.verticalVel ?? 0,
        hitStagger: item.hitStagger ?? prevTgt?.hitStagger ?? 0,
        hitPart: item.hitPart ?? prevTgt?.hitPart ?? 'body',
        hitDirX: item.hitDirX ?? prevTgt?.hitDirX ?? 0,
      });
      const unit = this.enemyMap.get(item.id);
      if (unit && unit.state !== 'DEAD') {
        if (item.state === 'DEAD' || item.health <= 0) {
          unit.health = 0;
          this.handleEnemyKilled(unit, false, false, undefined, true);
          continue;
        }
        unit.state = item.state;
        if (item.tacticalState) {
          unit.tacticalState = item.tacticalState;
        }
        unit.tacticalRole = item.tacticalRole;
        unit.targetPlayerId = item.targetPlayerId;
        unit.health = item.health;
        if (item.weaponId && unit.weaponId !== item.weaponId) {
          unit.weaponId = item.weaponId;
          setActiveWeaponMesh(unit.rig, item.weaponId);
        }
        if (typeof item.hitStagger === 'number' && item.hitStagger > unit.hitStagger) {
          unit.hitStagger = item.hitStagger;
          if (item.hitPart) unit.hitPart = item.hitPart;
          if (typeof item.hitDirX === 'number') unit.hitDirX = item.hitDirX;
        }
      }
    }
  }

  public applyRemoteEnemyFireEvents(events: EnemyFireBroadcast[]) {
    if (!this.isMultiplayer || this.mpClient?.isHost) return;
    for (const ev of events) {
      if (ev.eventId && !this.recordRemoteEventDedup(`efire:${ev.eventId}`)) continue;
      _vecA.set(ev.muzzlePos.x, ev.muzzlePos.y, ev.muzzlePos.z);
      _vecB.set(ev.targetPos.x, ev.targetPos.y, ev.targetPos.z);
      this.spawnTracer(_vecA, _vecB, 0xff8a65);
      const dist = _vecA.distanceTo(this.playerPos);
      this.audio.playGunshot(ev.weaponId, Math.max(2, dist * 0.85));
      if (
        ev.hitPlayer &&
        ev.targetPlayerId === this.mpLocalPlayerId &&
        this.phase === 'playing' &&
        !this.resultTransitionOutcome &&
        !this.mpLocalDead
      ) {
        this.damageFlashAlpha = 0.68;
        this.applyLocalHitFlinch(ev.muzzlePos.x, ev.muzzlePos.z, 0.55);
        this.audio.playBulletImpact('flesh', 1);
        this.triggerHaptic(28);
        this.damageIndicatorSeq++;
        this.damageIndicators.push({
          id: this.damageIndicatorSeq,
          attackerX: ev.muzzlePos.x,
          attackerZ: ev.muzzlePos.z,
          alpha: 1.0,
        });
        if (this.damageIndicators.length > 6) {
          this.damageIndicators.shift();
        }
      }
    }
  }

  public applyRemoteGrenadeThrown(ev: GrenadeThrowNetEvent) {
    if (!this.isMultiplayer || this.phase !== 'playing') return;
    if (ev.ownerId === this.mpLocalPlayerId) return;
    if (ev.id && !this.recordRemoteEventDedup(`grenade:${ev.id}`)) return;
    _vecA.set(ev.origin.x, ev.origin.y, ev.origin.z);
    _vecB.set(ev.velocity.x, ev.velocity.y, ev.velocity.z);
    this.grenades.throwGrenade(ev.ownerId, ev.type, _vecA, _vecB, undefined, ev.id);
    this.audio.playGrenadeThrow();
    alertEnemiesBySound(this.enemies, _vecA, STEALTH_SOUND_CONFIG.grenadeBounceRadius, ev.ownerId, {
      kind: 'grenade',
    });
  }

  public applyRemotePickupSpawned(spec: PickupDropSpec) {
    if (!spec || typeof spec.id !== 'string') return;
    if (this.worldPickups.some((p) => p.id === spec.id)) return;
    const floorY = Number.isFinite(spec.y)
      ? spec.y
      : this.floorHeightAt(spec.x, spec.z, 0);
    const created = createWorldPickupFromSpec(this.scene, { ...spec, y: floorY });
    this.worldPickups.push(created);
    this.thermal.syncPickupThermal(created);
    enforcePickupPoolBudget(this.scene, this.worldPickups, this.playerPos);
  }

  private queuePendingPickupClaim(pickupId: string, cb: () => void) {
    if (this.pendingPickupClaims.has(pickupId)) return;
    this.pendingPickupClaims.set(pickupId, { cb, createdAt: performance.now() });
    this.mpClient?.sendClaimPickup(pickupId);
  }

  public applyPickupClaimResult(pickupId: string, granted: boolean) {
    const entry = this.pendingPickupClaims.get(pickupId);
    this.pendingPickupClaims.delete(pickupId);
    if (granted) {
      entry?.cb?.();
    } else {
      const target = this.worldPickups.find((p) => p.id === pickupId);
      if (target?.kind === 'health_plus' && this.health >= this.maxHealth) {
        this.showPickupToast('Health Already Full (+)', 'medkit');
        this.emitHud();
        return;
      }
      this.applyRemotePickupRemoved(pickupId);
      this.showPickupToast('Item Already Claimed', 'ammo');
      this.emitHud();
    }
  }

  public applyRemotePickupRemoved(pickupId: string) {
    this.pendingPickupClaims.delete(pickupId);
    for (const p of this.worldPickups) {
      if (p.id === pickupId && !p.collected) {
        p.collected = true;
        p.root.visible = false;
        if (this.nearbyWeaponPickup?.id === pickupId) this.nearbyWeaponPickup = null;
        if (this.nearbySupplyPickup?.id === pickupId) this.nearbySupplyPickup = null;
        break;
      }
    }
    this.emitHud();
  }

  public applyRemotePlayerVitals(data: {
    playerId: string;
    health: number;
    armor: number;
    alive: boolean;
    damage?: number;
    reason?: string;
    deaths?: number;
    survivalSeconds?: number;
  }) {
    if (!this.isMultiplayer) return;
    if (data.playerId === this.mpLocalPlayerId) {
      this.health = data.health;
      this.armor = data.armor;
      if (data.damage && data.damage > 0) {
        this.damageTaken += data.damage;
        if (this.playerHitStagger < 0.25) {
          this.playerHitStagger = Math.min(1, 0.42 + data.damage / 55);
          this.playerHitPart = data.reason?.toLowerCase().includes('blast')
            ? 'explosion'
            : data.damage >= 35
              ? 'heavy'
              : 'body';
          this.playerHitDirX = (Math.random() - 0.5) * 1.4;
        }
      }
      if (typeof data.deaths === 'number') {
        this.localDeaths = data.deaths;
      }
      if (!data.alive && !this.mpLocalDead) {
        this.mpLocalDead = true;
        if (typeof data.deaths !== 'number') {
          this.localDeaths += 1;
        }
        this.localSurvivalFrozenAt = data.survivalSeconds ?? this.elapsed;
        this.playerDeathProgress = 0;
        this.clearAllInputState();
        if (this.reloading) {
          this.audio.cancelReload();
        }
        this.reloading = false;
        this.reloadTimer = 0;
        this.healing = false;
        this.healTimer = 0;
        this.switching = false;
        this.switchTimer = 0;
        this.muzzleFlashTimer = 0;
        this.playerRig.muzzleFlash.visible = false;
        this.muzzlePointLight.intensity = 0;
        this.grenadeThrowMode = false;
        this.grenades?.hideTrajectoryPreview();
        const firstAlive = Array.from(this.remotePlayers.values()).find(
          (rp) => rp.alive && rp.connected
        );
        this.mpSpectatePlayerId = firstAlive?.playerId ?? null;
        if (firstAlive) {
          this.showPickupToast('Operator Down — Spectating Squad', 'medkit');
        }
      }
      this.emitHud();
      return;
    }

    const rp = this.remotePlayers.get(data.playerId);
    if (rp) {
      const wasAlive = rp.alive;
      rp.health = data.health;
      rp.armor = data.armor;
      rp.alive = data.alive;
      if (data.damage && data.damage > 0) {
        rp.damageReceived += data.damage;
        rp.hitStagger = Math.min(1, 0.48 + data.damage / 50);
        rp.hitPart = data.reason?.toLowerCase().includes('blast')
          ? 'explosion'
          : data.damage >= 35
            ? 'heavy'
            : 'body';
        rp.hitDirX = (Math.random() - 0.5) * 1.5;
      }
      if (typeof data.deaths === 'number') {
        rp.deaths = data.deaths;
      } else if (wasAlive && !data.alive) {
        rp.deaths += 1;
      }
      if (!data.alive && typeof data.survivalSeconds === 'number') {
        rp.survivalSeconds = data.survivalSeconds;
      }
      if (data.playerId === this.mpSpectatePlayerId && !data.alive) {
        this.cycleSpectateTarget();
      }
    }
    this.emitHud();
  }

  private applyLocalHitFlinch(
    srcX: number,
    srcZ: number,
    strength = 0.6,
    hitPart?: 'head' | 'body' | 'limb' | 'heavy' | 'explosion'
  ) {
    const dx = srcX - this.playerPos.x;
    const dz = srcZ - this.playerPos.z;
    const len = Math.hypot(dx, dz) || 1;
    const rightX = -Math.cos(this.playerYaw);
    const rightZ = Math.sin(this.playerYaw);
    const sideDot = (dx / len) * rightX + (dz / len) * rightZ;
    this.playerHitStagger = Math.max(this.playerHitStagger, THREE.MathUtils.clamp(strength, 0.3, 1.0));
    this.playerHitPart = hitPart ?? (strength >= 0.78 ? 'heavy' : 'body');
    this.playerHitDirX = THREE.MathUtils.clamp(sideDot * 1.4, -1, 1);
  }

  public applyRemoteObjectiveCompleted(data: {
    objectiveId: string;
    objectiveTitle?: string;
    completedBy?: string;
    completedByName?: string;
    scoreAwarded?: number;
    playerScore?: number;
    playerContribution?: number;
    teamScore?: number;
  }) {
    if (typeof data.teamScore === 'number' && data.teamScore > 0) {
      this.mpTeamScore = data.teamScore;
    }
    if (data.completedBy && data.scoreAwarded && data.scoreAwarded > 0) {
      if (data.completedBy === this.mpLocalPlayerId) {
        this.localScore = data.playerScore ?? this.localScore + data.scoreAwarded;
        this.localObjectiveContribution =
          data.playerContribution ?? this.localObjectiveContribution + 1;
        this.pushScorePopup(data.scoreAwarded, 'OBJECTIVE', []);
      } else {
        const rp = this.remotePlayers.get(data.completedBy);
        if (rp) {
          rp.score = data.playerScore ?? rp.score + data.scoreAwarded;
          rp.objectiveContribution = data.playerContribution ?? rp.objectiveContribution + 1;
        }
      }
    }
    const obj = this.compound.objectives.find((o) => o.id === data.objectiveId);
    if (!obj || obj.completed) {
      this.emitHud();
      return;
    }
    obj.completed = true;
    this.audio.playRadioCue();
    this.triggerHaptic(18);
    this.syncObjectiveMarkerVisibility();
    this.emitHud();
  }

  public applyMultiplayerMatchEnded(
    outcome: 'victory' | 'defeat',
    reason: string,
    result?: MatchResultSummary
  ) {
    if (!this.isMultiplayer) return;
    if (result) {
      this.elapsed = result.durationSeconds;
      this.mpMatchElapsed = result.durationSeconds;
      this.mpEnemiesRemaining = Math.max(0, result.enemiesTotal - result.enemiesEliminated);
      this.mpEnemiesTotal = result.enemiesTotal;
      this.mpTeamScore = result.teamScore;
    }
    this.beginMatchResultTransition(outcome, reason, result);
  }

  private buildLocalMatchResult(outcome: 'victory' | 'defeat', reason: string): MatchResultSummary {
    const enemiesTotal = this.enemies.length;
    const enemiesRemaining = this.enemies.filter((u) => u.state !== 'DEAD').length;
    const localId = this.mpLocalPlayerId || 'player_1';
    this.scoreManager.upsertPlayer({
      playerId: localId,
      slotIndex: 0,
      displayName: this.localAppearance.displayName,
      isHost: true,
      connected: true,
      alive: outcome === 'victory' ? !this.mpLocalDead : false,
    });
    const stats = this.scoreManager.buildMatchStatistics({
      outcome,
      reason,
      missionNumber: this.missionNumber,
      durationSeconds: Math.max(0, Math.round(this.elapsed * 10) / 10),
      enemiesEliminated: Math.max(0, enemiesTotal - enemiesRemaining),
      enemiesTotal,
    });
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
      players: stats.players.map((p) => ({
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
      })),
    };
  }

  private pushScorePopup(points: number, label: string, tags: KillTag[]) {
    if (points <= 0) return;
    this.scorePopupSeq += 1;
    this.scorePopups.push({
      id: this.scorePopupSeq,
      points: Math.round(points),
      label,
      tags,
      alpha: 1.0,
    });
    if (this.scorePopups.length > 4) {
      this.scorePopups.shift();
    }
  }

  private pushKillFeed(
    killerId: string,
    killerName: string,
    victimLabel: string,
    weaponId: WeaponId,
    points: number,
    tags: KillTag[]
  ) {
    this.killFeedSeq += 1;
    this.killFeed.push({
      id: this.killFeedSeq,
      killerId,
      killerName,
      victimLabel,
      weaponId,
      points: Math.round(points),
      tags,
      createdAt: performance.now(),
    });
    if (this.killFeed.length > 4) {
      this.killFeed.shift();
    }
  }

  private beginMatchResultTransition(
    outcome: 'victory' | 'defeat',
    reason: string,
    mpResult?: MatchResultSummary
  ) {
    if (this.resultTransitionOutcome || this.phase === 'victory' || this.phase === 'defeat') {
      if (mpResult) {
        this.matchResult = mpResult;
        this.emitHud();
      }
      return;
    }

    this.resultTransitionOutcome = outcome;
    this.resultTransitionTimer = outcome === 'victory' ? 2.1 : 1.9;
    this.matchResult = mpResult ?? this.buildLocalMatchResult(outcome, reason);
    this.goBannerTimer = 0;
    this.countdownSeconds = 0;

    if (outcome === 'victory') {
      this.bonusScore = this.computeBonusScore();
      this.audio.playRadioCue();
    } else {
      this.failureReason = reason;
    }

    this.inventoryPaused = false;
    this.clearAllInputState();
    this.fireTimer = 0;
    this.reloading = false;
    this.reloadTimer = 0;
    this.healing = false;
    this.healTimer = 0;
    this.emptyClickPromptTimer = 0;
    this.dryFireCooldown = 0;
    this.audio.cancelReload();
    this.grenadeThrowMode = false;
    this.grenadeCharge = 0;
    this.grenades?.hideTrajectoryPreview();
    this.sprinting = false;
    this.sprintLocked = false;
    this.aiming = false;
    this.inCover = false;
    this.coverLock = false;
    this.coverLabel = null;
    this.interactProgress = 0;
    this.muzzleFlashTimer = 0;
    if (this.playerRig?.muzzleFlash) {
      this.playerRig.muzzleFlash.visible = false;
    }
    if (this.muzzlePointLight) {
      this.muzzlePointLight.intensity = 0;
    }

    this.thermal.forceReset(this.scene, this.sunLight, this.hemiLight, this.skyMat);
    try {
      document.exitPointerLock?.();
    } catch {
      // ignore pointer lock exit failures
    }
    this.hudThrottle = 0;
    this.emitHud();
  }

  private initFxPools() {
    // Pre-allocate Tracer Pool (22 reusable lines)
    for (let i = 0; i < 22; i++) {
      const positions = new Float32Array(6);
      const posAttr = new THREE.BufferAttribute(positions, 3);
      posAttr.setUsage(THREE.DynamicDrawUsage);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', posAttr);
      const mat = new THREE.LineBasicMaterial({
        color: 0xd8ccb4,
        transparent: true,
        opacity: 0.25,
      });
      const mesh = new THREE.Line(geo, mat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      this.scene.add(mesh);
      this.tracers.push({
        mesh,
        positions,
        posAttr,
        mat,
        active: false,
        life: 0,
        maxLife: 0.042,
        baseOpacity: 0.25,
      });
    }

    // Pre-allocate Particle Pools (sparks/flesh/chips, wood splinters, smoke/dust)
    const addImpactSlots = (kind: ImpactKind, count: number, geo: THREE.BufferGeometry) => {
      for (let i = 0; i < count; i++) {
        const mat = new THREE.MeshBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.8,
          depthWrite: false,
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.visible = false;
        mesh.frustumCulled = false;
        this.scene.add(mesh);
        this.impacts.push({
          mesh,
          mat,
          vel: new THREE.Vector3(),
          active: false,
          life: 0,
          maxLife: 0.2,
          gravity: 9.8,
          growSpeed: 0,
          baseScale: 1,
          baseOpacity: 0.8,
          kind,
        });
      }
    };

    addImpactSlots('box', 44, this.fxBoxGeo);
    addImpactSlots('splinter', 18, this.fxSplinterGeo);
    addImpactSlots('smoke', 28, this.fxSmokeGeo);

    // Pre-allocate Crater / Bullet Mark Decals (48 reusable circles)
    for (let i = 0; i < 48; i++) {
      const mark = new THREE.Mesh(this.fxMarkGeo, this.fxMarkMat);
      mark.visible = false;
      this.scene.add(mark);
      this.impactMarks.push(mark);
    }

    // Pre-allocate Shell Casing Pool (28 reusable ejected brass/shells)
    for (let i = 0; i < 28; i++) {
      const mesh = new THREE.Mesh(this.fxCasingGeo, this.fxCasingBrassMat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.casings.push({
        mesh,
        vel: new THREE.Vector3(),
        rotVel: new THREE.Vector3(),
        floorY: 0,
        active: false,
        life: 0,
      });
    }

    // Pre-allocate Loot Pickup / Drop Burst Pool (8 reusable horizontal shock rings)
    for (let i = 0; i < 8; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.fxBurstRingGeo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      mesh.userData.ignoreThermal = true;
      this.scene.add(mesh);
      this.pickupBursts.push({
        mesh,
        mat,
        active: false,
        life: 0,
        maxLife: 0.36,
        baseY: 0,
      });
    }

    // Pre-allocate Enemy Alert Pulse Pool (6 reusable tactical warning rings)
    for (let i = 0; i < 6; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xf59e0b,
        transparent: true,
        opacity: 0.8,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.fxBurstRingGeo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      mesh.userData.ignoreThermal = true;
      this.scene.add(mesh);
      this.alertPulses.push({
        mesh,
        mat,
        active: false,
        life: 0,
        maxLife: 0.45,
      });
    }
  }

  /**
   * Warms up all pooled WebGL shader programs (tracers, particles, marks, casings,
   * loot bursts, alert rings, and grenade blasts/smoke) once at init so first shots,
   * explosions, or drops never stutter due to lazy GLSL shader compilation.
   */
  private warmupPooledShaders() {
    const toggled: Array<{ obj: THREE.Object3D; prev: boolean }> = [];
    const showSlot = (obj?: THREE.Object3D | null) => {
      if (obj && !obj.visible) {
        toggled.push({ obj, prev: obj.visible });
        obj.visible = true;
      }
    };
    showSlot(this.tracers[0]?.mesh);
    showSlot(this.impactMarks[0]);
    showSlot(this.casings[0]?.mesh);
    showSlot(this.pickupBursts[0]?.mesh);
    showSlot(this.alertPulses[0]?.mesh);
    for (const kind of ['box', 'splinter', 'smoke'] as ImpactKind[]) {
      const slot = this.impacts.find((imp) => imp.kind === kind);
      showSlot(slot?.mesh);
    }

    // Warm all 5 weapon slots, muzzle flash, LOD mesh, and enemy alert badge upfront to avoid mid-move GLSL stalls
    if (this.playerRig) {
      for (const wId of ['carbine', 'dmr', 'pistol', 'smg', 'shotgun'] as WeaponId[]) {
        showSlot(this.playerRig.weaponMeshes[wId]);
      }
      showSlot(this.playerRig.muzzleFlash);
      for (const m of this.playerRig.lodMeshes) {
        showSlot(m);
      }
    }
    if (this.enemies.length > 0) {
      showSlot(this.enemies[0].rig.alertIndicator);
      for (const m of this.enemies[0].rig.lodMeshes) {
        showSlot(m);
      }
    }

    try {
      this.grenades.warmup(() => {
        this.renderer.compile(this.scene, this.camera);
      });
    } catch {
      // Non-fatal on restricted drivers
    } finally {
      for (const item of toggled) {
        item.obj.visible = item.prev;
      }
    }
  }

  private addSkyDome() {
    const skyGeo = new THREE.SphereGeometry(280, 24, 16);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: new THREE.Color(0x4c6f8c) },
        midColor: { value: new THREE.Color(0x8ea1b0) },
        bottomColor: { value: new THREE.Color(0x6b746a) },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        varying vec3 vWorldPos;
        uniform vec3 topColor;
        uniform vec3 midColor;
        uniform vec3 bottomColor;
        void main() {
          float h = normalize(vWorldPos).y;
          vec3 col = mix(midColor, topColor, pow(max(h, 0.0), 0.65));
          col = mix(col, bottomColor, smoothstep(0.0, -0.2, h));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.skyMat = skyMat;
    const sky = new THREE.Mesh(skyGeo, skyMat);
    this.scene.add(sky);
  }

  private resetPlayerToSpawn() {
    const { x: sx, z: sz, yaw } = MAP1_FOUNDATION.safeStartZone.spSpawn;
    const sy = this.floorHeightAt(sx, sz, 6);
    this.playerPos.set(sx, sy, sz);
    this.playerYaw = yaw;
    this.prevPlayerYaw = this.playerYaw;
    this.cameraYaw = yaw;
    this.cameraPitch = -0.11;
    this.targetCameraYaw = this.cameraYaw;
    this.targetCameraPitch = this.cameraPitch;
    this.verticalVel = 0;
    this.grounded = true;
    this.landingImpact = 0;
    this.crouchBlend = 0;
    this.proneBlend = 0;
    this.vaulting = false;
    this.vaultProgress = 0;
    this.vaultColliderRef = null;
    this.vaultCandidate = null;
    this.smoothInputX = 0;
    this.smoothInputY = 0;
    this.sprintHeld = false;
    this.sprintLocked = false;
    this.jumpPreservedSprint = false;
    this.camDistCurrent = 2.75;
    this.camFollowPos.copy(this.playerPos);
    this.safeShoulderSmooth = 0.60;
    this.targetOnEnemy = false;
    this.prevTargetOnEnemy = false;
    this.playerRig.root.position.copy(this.playerPos);
    this.playerRig.root.rotation.y = this.playerYaw;

    // Initialize OTS camera right behind shoulder so opening frame is razor-sharp
    this.computeDesiredCamera(_camDesired, _camTarget, true);
    this.camera.position.copy(_camDesired);
    this.camera.lookAt(_camTarget);
    this.camera.updateMatrixWorld(true);
  }

  private clearAllInputState(fullEmergency = false) {
    for (const k in this.keys) {
      this.keys[k] = false;
    }
    this.mouseDownLeft = false;
    this.mouseDownRight = false;
    this.mobileInput.moveX = 0;
    this.mobileInput.moveY = 0;
    this.mobileInput.sprint = false;
    this.mobileInput.firing = false;
    this.sprintHeld = false;
    this.mobileAimActive = false;
    this.interacting = false;
    if (fullEmergency) {
      this.sprintLocked = false;
      this.sprinting = false;
      this.smoothInputX = 0;
      this.smoothInputY = 0;
      this.currentMoveSpeed = 0;
      if (this.grenadeThrowMode) {
        this.cancelGrenadeThrow(false);
      }
      if (this.playerRig?.muzzleFlash) {
        this.playerRig.muzzleFlash.visible = false;
      }
    }
  }

  private clearActiveFX() {
    for (const t of this.tracers) {
      t.active = false;
      t.life = 0;
      t.mesh.visible = false;
    }
    this.tracerCursor = 0;

    for (const imp of this.impacts) {
      imp.active = false;
      imp.life = 0;
      imp.mesh.visible = false;
    }
    this.impactCursor.box = 0;
    this.impactCursor.splinter = 0;
    this.impactCursor.smoke = 0;

    for (const mark of this.impactMarks) {
      mark.visible = false;
    }
    this.impactMarkCursor = 0;

    for (const c of this.casings) {
      c.active = false;
      c.life = 0;
      c.mesh.visible = false;
    }
    this.casingCursor = 0;

    for (const b of this.pickupBursts) {
      b.active = false;
      b.life = 0;
      b.mesh.visible = false;
    }
    this.pickupBurstCursor = 0;

    for (const a of this.alertPulses) {
      a.active = false;
      a.life = 0;
      a.mesh.visible = false;
    }
    this.alertPulseCursor = 0;

    this.muzzleFlashTimer = 0;
    if (this.playerRig?.muzzleFlash) {
      this.playerRig.muzzleFlash.visible = false;
    }
    if (this.muzzlePointLight) {
      this.muzzlePointLight.intensity = 0;
    }
    this.grenades?.clearAll();
  }

  private clearDynamicMarkers() {
    for (const m of this.dynamicMarkers) {
      this.compound.root.remove(m);
      try {
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      } catch {
        // ignore
      }
    }
    this.dynamicMarkers = [];
  }

  private configureMissionObjectives(missionNum: number) {
    this.missionNumber = missionNum;
    const isMissionTwo = missionNum >= 2;
    this.missionTitle = isMissionTwo
      ? `MISSION ${String(missionNum).padStart(2, '0')} — BLACKOUT PROTOCOL`
      : 'MISSION 01 — INFILTRATION';

    // Remove previous default/old marker meshes so only current mission markers exist
    for (const oldObj of this.compound.objectives) {
      const existing = this.compound.root.getObjectByName(`marker_${oldObj.id}`);
      if (existing) existing.visible = false;
    }
    this.clearDynamicMarkers();

    const list: MissionObjective[] = isMissionTwo
      ? [
          {
            id: 'm2_comms_zone',
            title: 'Infiltrate NE comms perimeter',
            locationLabel: 'NE Comms Sector',
            x: 34.0,
            y: 0.0,
            z: -62.0,
            completed: false,
            type: 'reach',
            radius: 14.0,
          },
          {
            id: 'm2_comms',
            title: 'Sabotage the comms tower',
            locationLabel: 'NE Comms Relay',
            x: 36.5,
            y: 0.0,
            z: -72.0,
            completed: false,
            type: 'interact',
            radius: 4.8,
          },
          {
            id: 'm2_radar',
            title: 'Purge radar backup array',
            locationLabel: 'NW Radar Station',
            x: -39.0,
            y: 0.0,
            z: -76.0,
            completed: false,
            type: 'interact',
            radius: 4.8,
          },
          {
            id: 'm2_intel',
            title: 'Collect bunker cipher logs',
            locationLabel: 'Main HQ Sub-Level',
            x: 2.0,
            y: -4.2,
            z: -63.0,
            completed: false,
            type: 'interact',
            radius: 4.8,
          },
          {
            id: 'm2_extract',
            title: 'Reach the extraction point',
            locationLabel: 'Central Helipad',
            x: 2.0,
            y: 0.25,
            z: -14.0,
            completed: false,
            requiresPrior: true,
            type: 'reach',
            radius: 5.5,
          },
        ]
      : [
          {
            id: 'm1_base',
            title: 'Reach the enemy military base',
            locationLabel: 'South Gate Approach',
            x: 0.0,
            y: 0.0,
            z: 42.0,
            completed: false,
            type: 'reach',
            radius: 13.5,
          },
          {
            id: 'm1_restricted',
            title: 'Enter the restricted area',
            locationLabel: 'Compound Inner Yard',
            x: 0.0,
            y: 0.0,
            z: -18.0,
            completed: false,
            type: 'reach',
            radius: 16.0,
          },
          {
            id: 'm1_radar',
            title: 'Disable the radar station',
            locationLabel: 'NW Radar Station',
            x: -39.0,
            y: 0.0,
            z: -76.0,
            completed: false,
            type: 'interact',
            radius: 4.8,
          },
          {
            id: 'm1_intel',
            title: 'Collect intelligence from command building',
            locationLabel: 'Main HQ Sub-Level',
            x: 2.0,
            y: -4.2,
            z: -63.0,
            completed: false,
            type: 'interact',
            radius: 4.8,
          },
          {
            id: 'm1_extract',
            title: 'Reach the extraction point',
            locationLabel: 'Central Helipad',
            x: 2.0,
            y: 0.25,
            z: -14.0,
            completed: false,
            requiresPrior: true,
            type: 'reach',
            radius: 5.5,
          },
        ];

    this.compound.objectives = list;

    for (let i = 0; i < list.length; i++) {
      const obj = list[i];
      const marker = new THREE.Mesh(
        new THREE.RingGeometry(obj.type === 'reach' ? 1.15 : 0.72, obj.type === 'reach' ? 1.38 : 0.92, 24),
        new THREE.MeshBasicMaterial({
          color: obj.requiresPrior ? 0x38bdf8 : 0xf59e0b,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.72,
        })
      );
      marker.rotation.x = -Math.PI / 2;
      marker.position.set(obj.x, obj.y + 0.1, obj.z);
      marker.name = `marker_${obj.id}`;
      marker.visible = i === 0;
      marker.updateMatrix();
      this.compound.root.add(marker);
      marker.updateMatrixWorld(true);
      this.dynamicMarkers.push(marker);
    }
  }

  private freezeStaticCompoundMatrices() {
    const keepDynamic = new Set<THREE.Object3D>();
    const markSubtreeDynamic = (node: THREE.Object3D | null | undefined) => {
      if (!node) return;
      node.traverse((child) => {
        child.matrixAutoUpdate = true;
        keepDynamic.add(child);
      });
      let p = node.parent;
      while (p) {
        p.matrixAutoUpdate = true;
        keepDynamic.add(p);
        if (p === this.compound.root) break;
        p = p.parent;
      }
    };

    keepDynamic.add(this.compound.root);
    markSubtreeDynamic(this.compound.radarRotor);
    markSubtreeDynamic(this.compound.heliRotor);
    markSubtreeDynamic(this.compound.beaconLightMesh);
    for (const door of this.doors) {
      markSubtreeDynamic(door.pivot);
      markSubtreeDynamic(door.mesh);
    }
    for (const marker of this.dynamicMarkers) {
      markSubtreeDynamic(marker);
    }

    this.compound.root.updateMatrixWorld(true);
    this.compound.root.traverse((obj) => {
      if (!keepDynamic.has(obj)) {
        obj.matrixAutoUpdate = false;
      }
    });
  }

  private getActiveObjectiveIndex(): number {
    return this.compound.objectives.findIndex((o) => !o.completed);
  }

  private syncObjectiveMarkerVisibility() {
    const activeIdx = this.getActiveObjectiveIndex();
    for (let i = 0; i < this.compound.objectives.length; i++) {
      const obj = this.compound.objectives[i];
      const m = this.compound.root.getObjectByName(`marker_${obj.id}`);
      if (m) {
        m.visible = !obj.completed && i === activeIdx;
      }
    }
  }

  private computeBonusScore(): number {
    const accuracy = this.shotsFired > 0 ? this.shotsHit / this.shotsFired : 0;
    const speedBonus = Math.max(0, Math.round((420 - this.elapsed) * 4));
    const survivalBonus = Math.round(this.health * 6 + this.armor * 3);
    const combatBonus = this.kills * 120 + this.headshots * 90 + Math.round(accuracy * 500);
    return Math.max(250, speedBonus + survivalBonus + combatBonus);
  }

  public setAIDifficulty(difficulty: AIDifficulty) {
    this.aiDifficulty = difficulty;
  }

  public getEnemySyncStates(): EnemySyncState[] {
    return getEnemySyncStates(this.enemies);
  }

  private handlePlayerDeath(reason = 'Operator neutralized in combat') {
    if (this.phase === 'defeat' || this.resultTransitionOutcome) return;
    this.health = 0;
    this.localDeaths += 1;
    this.mpLocalDead = true;
    this.localSurvivalFrozenAt = this.elapsed;
    this.scoreManager.recordPlayerDeath('player_1', this.elapsed);
    this.playerDeathProgress = 0;
    this.clearAllInputState();
    if (this.reloading) {
      this.audio.cancelReload();
    }
    this.reloading = false;
    this.reloadTimer = 0;
    this.healing = false;
    this.healTimer = 0;
    this.switching = false;
    this.switchTimer = 0;
    this.muzzleFlashTimer = 0;
    this.playerRig.muzzleFlash.visible = false;
    this.muzzlePointLight.intensity = 0;
    this.grenadeThrowMode = false;
    this.grenades?.hideTrajectoryPreview();
    this.beginMatchResultTransition('defeat', reason);
  }

  public startMission() {
    if (this.disposed || this.isRestarting) return;
    this.audio.unlock();
    this.clearAllInputState();
    this.lastTime = performance.now();
    this.elapsed = 0;
    this.phase = 'playing';
    this.emitHud();
  }

  public restartMission() {
    this.resetSession('playing', this.missionNumber);
  }

  public nextMission() {
    this.resetSession('playing', this.missionNumber + 1);
  }

  public returnToMainMenu() {
    this.resetSession('briefing', 1);
  }

  private resetSession(targetPhase: 'briefing' | 'playing' | 'countdown', missionNum: number) {
    if (this.disposed || this.isRestarting) return;
    this.isRestarting = true;

    try {
      this.audio.unlock();
      this.inventoryPaused = false;
      this.clearAllInputState();
      this.clearActiveFX();

      // 1. Cleanly restore & reset Thermal Vision before tearing down rigs
      this.thermal.forceReset(this.scene, this.sunLight, this.hemiLight, this.skyMat);
      this.thermalBattery = 100;

      // 2. Reset Player Stats, Combat & Weapon Timers
      this.health = 100;
      this.visualHealth = 100;
      this.armor = 75;
      this.visualArmor = 75;
      this.medkits = 2;
      this.stamina = 100;
      this.crouching = false;
      this.crouchBlend = 0;
      this.prone = false;
      this.proneBlend = 0;
      this.vaulting = false;
      this.vaultProgress = 0;
      this.vaultColliderRef = null;
      this.vaultCandidate = null;
      this.onZipline = false;
      this.ziplineDef = null;
      this.ziplineProgress = 0;
      this.nearbyZipline = null;
      this.nearbyZiplineLabel = null;
      this.nearbyDoor = null;
      for (const d of this.doors) {
        setDoorOpenState(d, d.openByDefault, true);
      }
      this.walking = false;
      this.walkToggle = false;
      this.sprinting = false;
      this.sprintHeld = false;
      this.sprintLocked = false;
      this.jumpPreservedSprint = false;
      this.currentMoveSpeed = 0;
      this.sprintBlockedTimer = 0;
      this.aiming = false;
      this.prevAiming = false;
      this.inCover = false;
      this.coverLock = false;
      this.coverLabel = null;
      this.reloading = false;
      this.reloadTimer = 0;
      this.healing = false;
      this.healTimer = 0;
      this.emptyClickPromptTimer = 0;
      this.dryFireCooldown = 0;
      this.audio.cancelReload();
      this.switching = false;
      this.switchTimer = 0;
      this.holstered = false;
      this.holsterBlend = 0;
      this.holsterCooldown = 0;
      this.fireTimer = 0;
      this.interactProgress = 0;
      this.targetOnEnemy = false;
      this.prevTargetOnEnemy = false;
      this.crosshairEnemyId = null;
      this.lastDamagedEnemyId = null;
      this.lastDamagedTimer = 0;
      this.nearbyWeaponPickup = null;
      this.nearbySupplyPickup = null;
      this.replacePromptTick = 0;
      this.pickupToast = null;
      this.pickupToastTimer = 0;
      this.hitMarkerAlpha = 0;
      this.hitHeadshot = false;
      this.damageFlashAlpha = 0;
      this.playerHeadYaw = 0;
      this.playerHitStagger = 0;
      this.playerHitPart = 'body';
      this.playerHitDirX = 0;
      this.damageIndicators = [];
      this.alertLevel = 'CLEAR';
      this.kills = 0;
      this.headshots = 0;
      this.shotsFired = 0;
      this.shotsHit = 0;
      this.damageTaken = 0;
      this.localDeaths = 0;
      this.localDamageDealt = 0;
      this.enemiesAlerted = 0;
      this.alertedEnemyIds.clear();
      this.playerRecentDamageDealt = 0;
      this.bonusScore = 0;
      this.localScore = 0;
      this.localAssists = 0;
      this.localStealthKills = 0;
      this.localObjectiveContribution = 0;
      this.localSurvivalFrozenAt = null;
      this.mpTeamScore = 0;
      this.killFeed = [];
      this.scorePopups = [];
      this.reportedMatchFinished = false;
      this.weaponKillsThisMatch = {
        pistol: 0,
        smg: 0,
        carbine: 0,
        shotgun: 0,
        dmr: 0,
      };
      this.scoreManager.reset();
      if (!this.isMultiplayer) {
        this.scoreManager.upsertPlayer({
          playerId: 'player_1',
          slotIndex: 0,
          displayName: this.localAppearance.displayName,
          isHost: true,
          connected: true,
          alive: true,
        });
      }
      this.failureReason = null;
      this.elapsed = 0;
      this.mpMatchElapsed = 0;
      this.mpClockStartedAt = performance.now();
      this.countdownSeconds = 0;
      this.goBannerTimer = 0;
      this.resultTransitionOutcome = null;
      this.resultTransitionTimer = 0;
      this.matchResult = null;
      this.mpEnemiesRegistered = false;
      this.mpLastEnemySent.clear();
      this.mpLastSentPlayerState = null;
      this.mpSeenEventIds.clear();
      this.mpSeenEventQueue.length = 0;
      this.mpEnemyHeartbeatTimer = 0;
      this.playerDeathProgress = 0;
      this.alertCueCooldown = 0;
      this.hudThrottle = 0;
      this.lastTime = performance.now();
      this.weaponSlots = ['carbine', 'pistol', null];
      this.activeSlotIndex = 0;
      this.activeWeapon = 'carbine';
      this.weaponAttachments = {
        pistol: [...this.persistentAttachments.pistol],
        smg: [...this.persistentAttachments.smg],
        carbine: this.persistentAttachments.carbine.includes('suppressor')
          ? [...this.persistentAttachments.carbine]
          : ['suppressor', ...this.persistentAttachments.carbine],
        shotgun: [...this.persistentAttachments.shotgun],
        dmr: [...this.persistentAttachments.dmr],
      };
      this.refreshAllEffectiveStats();
      this.ammo = {
        pistol: { mag: this.getEffectiveStats('pistol').magSize, reserve: 75 },
        smg: { mag: this.getEffectiveStats('smg').magSize, reserve: 96 },
        carbine: { mag: this.getEffectiveStats('carbine').magSize, reserve: 120 },
        shotgun: { mag: this.getEffectiveStats('shotgun').magSize, reserve: 24 },
        dmr: { mag: this.getEffectiveStats('dmr').magSize, reserve: 24 },
      };
      this.throwables = createInitialThrowableInventory();
      this.activeGrenade = this.preferredStartGrenade;
      this.grenadeThrowMode = false;
      this.grenadeCharge = 0;
      this.flashBlindAlpha = 0;
      this.inSmokeEffect = false;
      this.grenadeDangerZones.length = 0;
      this.cameraRecoilPitch = 0;
      this.cameraRecoilYaw = 0;
      this.cameraShake = 0;
      this.recoil = 0;
      this.recoilPitchOffset = 0;
      this.adsBlend = 0;
      this.hasSmoothAim = false;
      this.aimYawOffset = 0;
      this.aimTargetPitch = 0;
      this.turnRate = 0;
      this.currentFov = 56;
      this.camera.fov = 56;
      this.camera.updateProjectionMatrix();

      // 3. Destroy & recreate Player Soldier instance cleanly (zero stale rig/mag/pose)
      this.disposeRemotePlayers();
      this.enemyRemoteTargets.clear();
      this.pendingPickupClaims.clear();
      this.mpLocalDead = false;
      this.mpSpectatePlayerId = null;

      if (this.playerRig) {
        this.scene.remove(this.playerRig.root);
        disposeSoldierRig(this.playerRig);
      }
      this.playerRig = buildSoldierModel(this.textures, false, 'operator', this.localAppearance);
      setActiveWeaponMesh(this.playerRig, 'carbine');
      this.playerRig.root.visible = true;
      this.scene.add(this.playerRig.root);

      // 4. Destroy & dispose all old Enemy instances cleanly, then spawn fresh garrison
      for (const u of this.enemies) {
        if (!u.removedFromScene) {
          this.scene.remove(u.rig.root);
          disposeSoldierRig(u.rig);
        }
      }
      this.enemies = [];
      this.enemyHitMeshes = [];

      const garrison = spawnEnemyGarrison(this.scene, this.textures, this.compound.groundHeightAt);
      this.enemies = garrison.units;
      this.enemyHitMeshes = garrison.hitMeshes;
      this.mpEnemiesTotal = this.enemies.length;
      this.mpEnemiesRemaining = this.enemies.length;
      this.rebuildEnemyMap();
      this.rebuildAimRayTargets();

      // 4b. Cleanly restore all world weapon & ammo pickups (zero duplicates)
      disposeWorldPickups(this.scene, this.worldPickups);
      this.worldPickups = spawnWorldPickups(this.scene, this.compound.groundHeightAt);

      // 5. Configure Mission Objectives & Markers cleanly
      this.configureMissionObjectives(missionNum);
      this.syncObjectiveMarkerVisibility();

      // 6. Reset Player Position & Camera, Set Phase
      this.resetPlayerToSpawn();

      try {
        document.exitPointerLock?.();
      } catch {
        // ignore
      }

      this.phase = targetPhase;
      this.emitHud();
    } catch (err) {
      console.error('Failed during mission reset:', err);
      this.phase = targetPhase;
      this.emitHud();
    } finally {
      this.isRestarting = false;
    }
  }

  public setHolstered(active: boolean, playAudio = true) {
    if (this.phase !== 'playing' || this.isRestarting || this.mpLocalDead || this.resultTransitionOutcome !== null) return;
    if (active && (this.vaulting || this.onZipline || this.healing || this.grenadeThrowMode)) {
      return;
    }
    if (this.holstered === active) return;
    this.holstered = active;
    this.holsterCooldown = 0.24;
    if (active) {
      if (this.reloading) {
        this.audio.cancelReload();
        this.reloading = false;
        this.reloadTimer = 0;
      }
      this.mobileAimActive = false;
      this.aiming = false;
      this.emptyClickPromptTimer = 0;
      this.playerRig.muzzleFlash.visible = false;
    }
    if (playAudio && !this.inventoryPaused) {
      this.audio.playWeaponSwitch();
    }
    this.hudThrottle = 0;
    this.emitHud();
  }

  public toggleHolster() {
    if (this.phase !== 'playing' || this.isRestarting || this.mpLocalDead || this.resultTransitionOutcome !== null) return;
    this.setHolstered(!this.holstered);
  }

  private equipSlotInternal(slotIndex: number, playAudio = true) {
    const weaponId = this.weaponSlots[slotIndex];
    if (!weaponId) return;
    const wasHolstered = this.holstered;
    if (this.activeSlotIndex === slotIndex && this.activeWeapon === weaponId) {
      if (wasHolstered) {
        this.setHolstered(false, playAudio);
      }
      return;
    }

    if (wasHolstered) {
      this.holstered = false;
      this.holsterCooldown = 0.24;
    }
    this.activeSlotIndex = slotIndex;
    this.activeWeapon = weaponId;
    // Switching cancels any active reload or healing cleanly without losing items or duplicating ammo
    if (this.reloading) {
      this.audio.cancelReload();
    }
    this.reloading = false;
    this.reloadTimer = 0;
    if (this.healing) {
      this.cancelHealing(false);
    }
    if (this.grenadeThrowMode) {
      this.cancelGrenadeThrow(false);
    }
    this.emptyClickPromptTimer = 0;
    if (this.inventoryPaused) {
      this.switching = false;
      this.switchTimer = 0;
    } else {
      this.switching = true;
      this.switchTimer = 0;
      this.switchDuration = WEAPONS[weaponId].switchTime;
    }
    setActiveWeaponMesh(this.playerRig, weaponId);
    if (playAudio) {
      this.audio.playWeaponSwitch();
    }
    this.hudThrottle = 0;
    this.emitHud();
  }

  public selectWeaponSlot(slotIndex: number) {
    if (this.phase !== 'playing' || this.isRestarting || this.mpLocalDead || this.resultTransitionOutcome !== null) return;
    if (slotIndex < 0 || slotIndex >= MAX_WEAPON_SLOTS) return;
    if (!this.weaponSlots[slotIndex]) return;
    this.equipSlotInternal(slotIndex);
  }

  public setWeapon(id: WeaponId) {
    if (this.phase !== 'playing' || this.isRestarting || this.mpLocalDead || this.resultTransitionOutcome !== null) return;
    const slotIdx = this.weaponSlots.indexOf(id);
    if (slotIdx >= 0) {
      this.equipSlotInternal(slotIdx);
    }
  }

  public cycleWeapon() {
    if (this.phase !== 'playing' || this.isRestarting || this.mpLocalDead || this.resultTransitionOutcome !== null) return;
    if (this.holstered) {
      this.setHolstered(false);
      return;
    }
    for (let offset = 1; offset <= MAX_WEAPON_SLOTS; offset++) {
      const nextIdx = (this.activeSlotIndex + offset) % MAX_WEAPON_SLOTS;
      if (this.weaponSlots[nextIdx]) {
        this.equipSlotInternal(nextIdx);
        return;
      }
    }
  }

  public setInventoryPaused(paused: boolean) {
    if (this.inventoryPaused === paused) return;
    this.inventoryPaused = paused;
    this.lastTime = performance.now();
    if (paused) {
      this.cancelGrenadeThrow(false);
      this.clearAllInputState();
      this.sprinting = false;
      this.sprintLocked = false;
      try {
        document.exitPointerLock?.();
      } catch {
        // ignore
      }
    }
    this.hudThrottle = 0;
    this.emitHud();
  }

  public swapWeaponSlots(slotA: number, slotB: number) {
    if (this.phase !== 'playing' || this.isRestarting) return;
    if (slotA < 0 || slotA >= MAX_WEAPON_SLOTS || slotB < 0 || slotB >= MAX_WEAPON_SLOTS || slotA === slotB) {
      return;
    }
    const wA = this.weaponSlots[slotA];
    const wB = this.weaponSlots[slotB];
    if (!wA && !wB) return;

    this.weaponSlots[slotA] = wB;
    this.weaponSlots[slotB] = wA;

    if (this.activeSlotIndex === slotA) {
      if (this.weaponSlots[slotB]) {
        this.activeSlotIndex = slotB;
      } else if (this.weaponSlots[slotA]) {
        this.activeSlotIndex = slotA;
        this.activeWeapon = this.weaponSlots[slotA]!;
        setActiveWeaponMesh(this.playerRig, this.activeWeapon);
      }
    } else if (this.activeSlotIndex === slotB) {
      if (this.weaponSlots[slotA]) {
        this.activeSlotIndex = slotA;
      } else if (this.weaponSlots[slotB]) {
        this.activeSlotIndex = slotB;
        this.activeWeapon = this.weaponSlots[slotB]!;
        setActiveWeaponMesh(this.playerRig, this.activeWeapon);
      }
    }

    this.audio.playWeaponSwitch();
    this.showPickupToast('Swapped Weapon Slots', 'weapon');
    this.hudThrottle = 0;
    this.emitHud();
  }

  private refreshEffectiveStats(weaponId: WeaponId) {
    this.effectiveStatsCache[weaponId] = computeEffectiveWeaponStats(
      weaponId,
      this.weaponAttachments[weaponId]
    );
  }

  private refreshAllEffectiveStats() {
    const ids: WeaponId[] = ['pistol', 'smg', 'carbine', 'shotgun', 'dmr'];
    for (const id of ids) {
      this.refreshEffectiveStats(id);
    }
  }

  public getEffectiveStats(weaponId: WeaponId): EffectiveWeaponStats {
    return this.effectiveStatsCache[weaponId];
  }

  public attachToWeapon(weaponId: WeaponId, attachmentId: AttachmentId): boolean {
    if (this.phase !== 'playing' || this.isRestarting) return false;
    if (!isAttachmentCompatible(weaponId, attachmentId)) {
      this.showPickupToast('Incompatible attachment', 'weapon');
      this.emitHud();
      return false;
    }

    const attSpec = ATTACHMENTS[attachmentId];
    const currentList = this.weaponAttachments[weaponId];
    if (currentList.includes(attachmentId)) return true;

    const filtered = currentList.filter((id) => ATTACHMENTS[id].slot !== attSpec.slot);
    filtered.push(attachmentId);
    this.weaponAttachments[weaponId] = filtered;
    this.refreshEffectiveStats(weaponId);

    if (weaponId === this.activeWeapon && this.reloading) {
      this.reloading = false;
      this.reloadTimer = 0;
      this.audio.cancelReload();
    }

    this.audio.playWeaponSwitch();
    this.showPickupToast(`Attached ${attSpec.name}`, 'weapon');
    this.hudThrottle = 0;
    this.emitHud();
    return true;
  }

  public detachFromWeapon(weaponId: WeaponId, attachmentId: AttachmentId): boolean {
    if (this.phase !== 'playing' || this.isRestarting) return false;
    const currentList = this.weaponAttachments[weaponId];
    if (!currentList.includes(attachmentId)) return false;

    this.weaponAttachments[weaponId] = currentList.filter((id) => id !== attachmentId);
    this.refreshEffectiveStats(weaponId);

    const effective = this.getEffectiveStats(weaponId);
    const rt = this.ammo[weaponId];
    if (rt.mag > effective.magSize) {
      const excess = rt.mag - effective.magSize;
      rt.mag = effective.magSize;
      rt.reserve += excess;
    }

    if (weaponId === this.activeWeapon && this.reloading) {
      this.reloading = false;
      this.reloadTimer = 0;
      this.audio.cancelReload();
    }

    this.audio.playWeaponSwitch();
    this.showPickupToast(`Removed ${ATTACHMENTS[attachmentId].shortLabel}`, 'weapon');
    this.hudThrottle = 0;
    this.emitHud();
    return true;
  }

  private spawnAndSyncDroppedWeapon(
    weaponId: WeaponId,
    attachments: AttachmentId[],
    x: number,
    y: number,
    z: number
  ) {
    this.droppedPickupSeq++;
    const ownerTag = this.mpLocalPlayerId ? this.mpLocalPlayerId.slice(-5) : 'sp';
    const uniqueId = `wp_drop_${ownerTag}_${this.droppedPickupSeq}_${weaponId}`;
    const dropped = spawnDroppedWeaponPickup(
      this.scene,
      weaponId,
      x,
      y,
      z,
      uniqueId,
      attachments
    );
    this.worldPickups.push(dropped);
    this.thermal.syncPickupThermal(dropped);
    enforcePickupPoolBudget(this.scene, this.worldPickups, this.playerPos);

    if (this.isMultiplayer) {
      this.mpClient?.sendSpawnDroppedPickup({
        id: uniqueId,
        kind: 'weapon',
        category: 'weapons',
        weaponId,
        attachments: [...attachments],
        x,
        y,
        z,
        amount: 1,
      });
    }
    return dropped;
  }

  public dropWeaponSlot(slotIndex: number) {
    if (this.phase !== 'playing' || this.isRestarting) return;
    if (slotIndex < 0 || slotIndex >= MAX_WEAPON_SLOTS) return;
    const weaponId = this.weaponSlots[slotIndex];
    if (!weaponId) return;

    const carriedCount = this.weaponSlots.filter(Boolean).length;
    if (carriedCount <= 1) {
      this.showPickupToast('Keep at least 1 weapon', 'weapon');
      this.emitHud();
      return;
    }

    const dropDist = 1.45;
    const dropX = THREE.MathUtils.clamp(
      this.playerPos.x + Math.sin(this.playerYaw) * dropDist,
      -152,
      152
    );
    const dropZ = THREE.MathUtils.clamp(
      this.playerPos.z + Math.cos(this.playerYaw) * dropDist,
      -152,
      152
    );
    const dropY = this.floorHeightAt(dropX, dropZ, this.playerPos.y);
    const droppedAttachments = [...this.weaponAttachments[weaponId]];
    this.spawnAndSyncDroppedWeapon(weaponId, droppedAttachments, dropX, dropY, dropZ);

    this.weaponAttachments[weaponId] = [];
    this.refreshEffectiveStats(weaponId);
    const baseSpec = WEAPONS[weaponId];
    if (this.ammo[weaponId].mag > baseSpec.magSize) {
      const excess = this.ammo[weaponId].mag - baseSpec.magSize;
      this.ammo[weaponId].mag = baseSpec.magSize;
      this.ammo[weaponId].reserve += excess;
    }

    this.weaponSlots[slotIndex] = null;
    if (this.activeSlotIndex === slotIndex) {
      const nextIdx = this.weaponSlots.findIndex((w) => w !== null);
      if (nextIdx >= 0) {
        this.equipSlotInternal(nextIdx, true);
      }
    } else {
      this.audio.playWeaponSwitch();
    }

    this.showPickupToast(`Dropped ${WEAPONS[weaponId].shortLabel}`, 'weapon');
    this.hudThrottle = 0;
    this.emitHud();
  }

  private showPickupToast(text: string, kind: PickupToast['kind']) {
    this.pickupToastSeq++;
    this.pickupToast = { id: this.pickupToastSeq, text, kind };
    this.pickupToastTimer = 2.4;
  }

  private applyPickupAttachments(weaponId: WeaponId, pickupAttachments?: AttachmentId[]) {
    if (!pickupAttachments || pickupAttachments.length === 0) return;
    const merged: AttachmentId[] = [...this.weaponAttachments[weaponId]];
    for (const attId of pickupAttachments) {
      if (!isAttachmentCompatible(weaponId, attId)) continue;
      const slot = ATTACHMENTS[attId].slot;
      const idx = merged.findIndex((id) => ATTACHMENTS[id].slot === slot);
      if (idx >= 0) {
        merged[idx] = attId;
      } else {
        merged.push(attId);
      }
    }
    this.weaponAttachments[weaponId] = merged;
    this.refreshEffectiveStats(weaponId);
  }

  public pickupNearbyWeapon() {
    if (this.phase !== 'playing' || this.isRestarting || this.mpLocalDead || !this.nearbyWeaponPickup) return;
    const p = this.nearbyWeaponPickup;
    if (p.collected || p.kind !== 'weapon') return;

    const spec = WEAPONS[p.weaponId];
    const existingSlot = this.weaponSlots.indexOf(p.weaponId);

    if (existingSlot >= 0) {
      const applyAmmo = () => {
        if (p.collected) return;
        const eff = this.getEffectiveStats(p.weaponId);
        const rt = this.ammo[p.weaponId];
        const added = Math.min(eff.magSize, spec.reserveMax - rt.reserve);
        if (added > 0) {
          rt.reserve += added;
          this.showPickupToast(`+${added} ${spec.ammoLabel}`, 'ammo');
        } else {
          this.showPickupToast(`${spec.shortLabel} Reserve Full`, 'ammo');
        }
        p.collected = true;
        p.root.visible = false;
        this.spawnLootPickupEffect(p.position, 0xfbbf24);
        this.nearbyWeaponPickup = null;
        this.audio.playPickup('ammo');
        this.emitHud();
      };
      if (this.isMultiplayer) {
        this.queuePendingPickupClaim(p.id, applyAmmo);
      } else {
        applyAmmo();
      }
      return;
    }

    const emptyIdx = this.weaponSlots.indexOf(null);
    if (emptyIdx >= 0) {
      const applyWeapon = () => {
        if (p.collected) return;
        const targetIdx = this.weaponSlots.indexOf(null);
        if (targetIdx < 0) return;
        this.weaponSlots[targetIdx] = p.weaponId;
        this.unlockedWeaponsSet.add(p.weaponId);
        this.applyPickupAttachments(p.weaponId, p.attachments);
        const eff = this.getEffectiveStats(p.weaponId);
        if (this.ammo[p.weaponId].mag === 0) {
          this.ammo[p.weaponId].mag = eff.magSize;
        }
        p.collected = true;
        p.root.visible = false;
        this.spawnLootPickupEffect(p.position, 0x38bdf8);
        this.nearbyWeaponPickup = null;
        this.audio.playPickup('weapon');
        this.showPickupToast(`Equipped ${spec.name}`, 'weapon');
        this.equipSlotInternal(targetIdx, false);
        this.emitHud();
      };
      if (this.isMultiplayer) {
        this.queuePendingPickupClaim(p.id, applyWeapon);
      } else {
        applyWeapon();
      }
      return;
    }

    // Inventory is full (3/3): trigger compact PICK UP / DROP CURRENT choice modal cleanly
    this.replacePromptTick += 1;
    this.hudThrottle = 0;
    this.emitHud();
  }

  public replaceCurrentWeapon() {
    this.replaceWeaponSlot(this.activeSlotIndex);
  }

  public replaceWeaponSlot(slotIndex: number) {
    if (this.phase !== 'playing' || this.isRestarting || this.mpLocalDead || !this.nearbyWeaponPickup) return;
    if (slotIndex < 0 || slotIndex >= MAX_WEAPON_SLOTS) return;
    const p = this.nearbyWeaponPickup;
    if (p.collected || p.kind !== 'weapon') return;

    const spec = WEAPONS[p.weaponId];
    const applyReplace = () => {
      if (p.collected) return;
      const oldWeaponId = this.weaponSlots[slotIndex];
      if (oldWeaponId && oldWeaponId !== p.weaponId) {
        const oldAttachments = [...this.weaponAttachments[oldWeaponId]];
        const dropX = THREE.MathUtils.clamp(p.position.x + 0.25, -152, 152);
        const dropZ = THREE.MathUtils.clamp(p.position.z - 0.22, -152, 152);
        const dropY = this.floorHeightAt(dropX, dropZ, p.position.y);
        this.spawnAndSyncDroppedWeapon(oldWeaponId, oldAttachments, dropX, dropY, dropZ);

        this.weaponAttachments[oldWeaponId] = [];
        this.refreshEffectiveStats(oldWeaponId);
        const oldBase = WEAPONS[oldWeaponId];
        if (this.ammo[oldWeaponId].mag > oldBase.magSize) {
          const excess = this.ammo[oldWeaponId].mag - oldBase.magSize;
          this.ammo[oldWeaponId].mag = oldBase.magSize;
          this.ammo[oldWeaponId].reserve += excess;
        }
      }

      this.weaponSlots[slotIndex] = p.weaponId;
      this.unlockedWeaponsSet.add(p.weaponId);
      this.applyPickupAttachments(p.weaponId, p.attachments);
      const eff = this.getEffectiveStats(p.weaponId);
      if (this.ammo[p.weaponId].mag === 0) {
        this.ammo[p.weaponId].mag = eff.magSize;
      }
      p.collected = true;
      p.root.visible = false;
      this.spawnLootPickupEffect(p.position, 0x38bdf8);
      this.nearbyWeaponPickup = null;
      this.audio.playPickup('weapon');
      const swapMsg =
        oldWeaponId && oldWeaponId !== p.weaponId
          ? `Swapped ${WEAPONS[oldWeaponId].shortLabel} → ${spec.shortLabel}`
          : `Equipped ${spec.name}`;
      this.showPickupToast(swapMsg, 'weapon');
      this.equipSlotInternal(slotIndex, false);
      this.emitHud();
    };
    if (this.isMultiplayer) {
      this.queuePendingPickupClaim(p.id, applyReplace);
    } else {
      applyReplace();
    }
  }

  public getPlayerSurvivalState(): PlayerSurvivalState {
    return {
      health: Math.max(0, Math.min(this.maxHealth, Math.round(this.health))),
      maxHealth: this.maxHealth,
      armor: Math.max(0, Math.min(this.maxArmor, Math.round(this.armor))),
      maxArmor: this.maxArmor,
      medkits: Math.max(0, Math.min(this.maxMedkits, Math.round(this.medkits))),
      maxMedkits: this.maxMedkits,
    };
  }

  public applyPlayerSurvivalState(state: Partial<PlayerSurvivalState>) {
    if (typeof state.maxHealth === 'number' && Number.isFinite(state.maxHealth) && state.maxHealth > 0) {
      this.maxHealth = state.maxHealth;
    }
    if (typeof state.maxArmor === 'number' && Number.isFinite(state.maxArmor) && state.maxArmor > 0) {
      this.maxArmor = state.maxArmor;
    }
    if (typeof state.maxMedkits === 'number' && Number.isFinite(state.maxMedkits) && state.maxMedkits >= 1) {
      this.maxMedkits = Math.floor(state.maxMedkits);
    }
    if (typeof state.health === 'number' && Number.isFinite(state.health)) {
      this.health = THREE.MathUtils.clamp(state.health, 0, this.maxHealth);
      this.visualHealth = this.health;
    }
    if (typeof state.armor === 'number' && Number.isFinite(state.armor)) {
      this.armor = THREE.MathUtils.clamp(state.armor, 0, this.maxArmor);
      this.visualArmor = this.armor;
    }
    if (typeof state.medkits === 'number' && Number.isFinite(state.medkits)) {
      this.medkits = THREE.MathUtils.clamp(Math.floor(state.medkits), 0, this.maxMedkits);
    }
    this.healing = false;
    this.healTimer = 0;
    this.emitHud();
  }

  private findBestAttachmentTarget(preferred?: AttachmentId): {
    weaponId: WeaponId;
    attachmentId: AttachmentId;
  } | null {
    const carried = this.weaponSlots.filter((w): w is WeaponId => w !== null);
    const orderedWeapons: WeaponId[] = [
      this.activeWeapon,
      ...carried.filter((w) => w !== this.activeWeapon),
    ];

    if (preferred) {
      for (const wId of orderedWeapons) {
        if (
          isAttachmentCompatible(wId, preferred) &&
          !this.weaponAttachments[wId].includes(preferred)
        ) {
          return { weaponId: wId, attachmentId: preferred };
        }
      }
    }
    for (const wId of orderedWeapons) {
      for (const att of getCompatibleAttachments(wId)) {
        if (!this.weaponAttachments[wId].includes(att.id)) {
          return { weaponId: wId, attachmentId: att.id };
        }
      }
    }
    return null;
  }

  public pickupNearbySupply() {
    if (this.phase !== 'playing' || this.isRestarting || this.mpLocalDead || !this.nearbySupplyPickup) return;
    const p = this.nearbySupplyPickup;
    if (p.collected) return;

    if (p.kind === 'health_plus') {
      if (this.health >= this.maxHealth) {
        this.showPickupToast('Health Already Full (+)', 'medkit');
        this.emitHud();
        return;
      }
      const applyHealthPlus = () => {
        if (p.collected) return;
        const before = this.health;
        this.health = Math.min(this.maxHealth, this.health + p.amount);
        this.visualHealth = this.health;
        const gained = Math.max(0, Math.round(this.health - before));
        p.collected = true;
        p.root.visible = false;
        this.spawnLootPickupEffect(p.position, 0x22c55e);
        this.nearbySupplyPickup = null;
        this.audio.playHealUse();
        this.audio.playPickup('medkit');
        this.showPickupToast(`+${gained} HP · Medical Station (+)`, 'medkit');
        this.emitHud();
      };
      if (this.isMultiplayer) {
        this.queuePendingPickupClaim(p.id, applyHealthPlus);
      } else {
        applyHealthPlus();
      }
    } else if (p.kind === 'armor') {
      if (this.armor >= this.maxArmor) {
        this.showPickupToast('Armor Full', 'armor');
        this.emitHud();
        return;
      }
      const applyArmor = () => {
        if (p.collected) return;
        const before = this.armor;
        this.armor = Math.min(this.maxArmor, this.armor + p.amount);
        const gained = Math.round(this.armor - before);
        p.collected = true;
        p.root.visible = false;
        this.spawnLootPickupEffect(p.position, 0x38bdf8);
        this.nearbySupplyPickup = null;
        this.audio.playPickup('armor');
        this.showPickupToast(`+${gained} Armor`, 'armor');
        this.emitHud();
      };
      if (this.isMultiplayer) {
        this.queuePendingPickupClaim(p.id, applyArmor);
      } else {
        applyArmor();
      }
    } else if (p.kind === 'medkit') {
      if (this.medkits >= this.maxMedkits) {
        this.showPickupToast('Medkits Full', 'medkit');
        this.emitHud();
        return;
      }
      const applyMedkit = () => {
        if (p.collected) return;
        this.medkits = Math.min(this.maxMedkits, this.medkits + p.amount);
        p.collected = true;
        p.root.visible = false;
        this.spawnLootPickupEffect(p.position, 0x22c55e);
        this.nearbySupplyPickup = null;
        this.audio.playPickup('medkit');
        this.showPickupToast(`+${p.amount} Medkit`, 'medkit');
        this.emitHud();
      };
      if (this.isMultiplayer) {
        this.queuePendingPickupClaim(p.id, applyMedkit);
      } else {
        applyMedkit();
      }
    } else if (p.kind === 'grenade') {
      const gType = p.grenadeType || 'frag';
      const spec = GRENADES[gType];
      if (this.throwables[gType] >= MAX_THROWABLES[gType]) {
        this.showPickupToast(`${spec.shortLabel} Pouch Full`, 'grenade');
        this.emitHud();
        return;
      }
      const applyGrenade = () => {
        if (p.collected) return;
        const gained = addThrowableToInventory(this.throwables, gType, p.amount);
        if (this.throwables[this.activeGrenade] <= 0 && gained > 0) {
          this.activeGrenade = gType;
        }
        p.collected = true;
        p.root.visible = false;
        this.spawnLootPickupEffect(p.position, spec.accentColor);
        this.nearbySupplyPickup = null;
        this.audio.playPickup('grenade');
        this.showPickupToast(`+${gained} ${spec.name}`, 'grenade');
        this.emitHud();
      };
      if (this.isMultiplayer) {
        this.queuePendingPickupClaim(p.id, applyGrenade);
      } else {
        applyGrenade();
      }
    } else if (p.kind === 'special') {
      if (p.specialId === 'thermal_cell') {
        if (this.thermalBattery >= 99) {
          this.showPickupToast('Thermal Battery Full', 'special');
          this.emitHud();
          return;
        }
        const applyThermalCell = () => {
          if (p.collected) return;
          const before = this.thermalBattery;
          this.thermalBattery = Math.min(100, this.thermalBattery + p.amount);
          const gained = Math.round(this.thermalBattery - before);
          p.collected = true;
          p.root.visible = false;
          this.spawnLootPickupEffect(p.position, 0x22d3ee);
          this.nearbySupplyPickup = null;
          this.audio.playPickup('armor');
          this.showPickupToast(`+${gained}% Thermal Cell`, 'special');
          this.emitHud();
        };
        if (this.isMultiplayer) {
          this.queuePendingPickupClaim(p.id, applyThermalCell);
        } else {
          applyThermalCell();
        }
      } else {
        const target = this.findBestAttachmentTarget(p.attachmentId);
        if (!target) {
          this.showPickupToast('All Mods Equipped', 'special');
          this.emitHud();
          return;
        }
        const applyAttachmentKit = () => {
          if (p.collected) return;
          this.attachToWeapon(target.weaponId, target.attachmentId);
          p.collected = true;
          p.root.visible = false;
          this.spawnLootPickupEffect(p.position, 0x22d3ee);
          this.nearbySupplyPickup = null;
          this.audio.playPickup('weapon');
          this.showPickupToast(
            `Mounted ${ATTACHMENTS[target.attachmentId].shortLabel} (${WEAPONS[target.weaponId].shortLabel})`,
            'special'
          );
          this.emitHud();
        };
        if (this.isMultiplayer) {
          this.queuePendingPickupClaim(p.id, applyAttachmentKit);
        } else {
          applyAttachmentKit();
        }
      }
    }
  }

  public getThrowableInventory(): ThrowableInventory {
    return { ...this.throwables };
  }

  public getGrenadeSyncStates(): GrenadeSyncState[] {
    return this.grenades ? this.grenades.getGrenadeSyncStates() : [];
  }

  public selectGrenade(type: GrenadeType) {
    if (this.phase !== 'playing' || this.isRestarting) return;
    if (this.activeGrenade === type) return;
    if (this.grenadeThrowMode) {
      this.cancelGrenadeThrow(false);
    }
    this.activeGrenade = type;
    this.audio.playWeaponSwitch();
    this.hudThrottle = 0;
    this.emitHud();
  }

  public cycleGrenade() {
    if (this.phase !== 'playing' || this.isRestarting) return;
    if (this.grenadeThrowMode) {
      this.cancelGrenadeThrow(false);
    }
    const curIdx = GRENADE_TYPES.indexOf(this.activeGrenade);
    let chosen: GrenadeType | null = null;
    for (let offset = 1; offset <= GRENADE_TYPES.length; offset++) {
      const cand = GRENADE_TYPES[(curIdx + offset) % GRENADE_TYPES.length];
      if (this.throwables[cand] > 0) {
        chosen = cand;
        break;
      }
    }
    if (!chosen) {
      chosen = GRENADE_TYPES[(curIdx + 1) % GRENADE_TYPES.length];
    }
    this.activeGrenade = chosen;
    this.audio.playWeaponSwitch();
    this.showPickupToast(`${GRENADES[chosen].name} (${this.throwables[chosen]})`, 'grenade');
    this.hudThrottle = 0;
    this.emitHud();
  }

  public startGrenadeAim() {
    if (
      this.phase !== 'playing' ||
      this.isRestarting ||
      this.mpLocalDead ||
      this.resultTransitionOutcome !== null ||
      this.inventoryPaused ||
      this.vaulting
    ) {
      return;
    }
    if (this.grenadeThrowMode) return;
    this.audio.unlock();

    if (this.throwables[this.activeGrenade] <= 0) {
      const available = GRENADE_TYPES.find((t) => this.throwables[t] > 0);
      if (!available) {
        this.showPickupToast('No Grenades Remaining', 'grenade');
        this.emitHud();
        return;
      }
      this.activeGrenade = available;
    }

    if (this.reloading) {
      this.audio.cancelReload();
      this.reloading = false;
      this.reloadTimer = 0;
    }
    if (this.healing) {
      this.cancelHealing(false);
    }
    this.grenadeThrowMode = true;
    this.grenadeCharge = 0.25;
    this.audio.playGrenadePinPull();
    this.hudThrottle = 0;
    this.emitHud();
  }

  public cancelGrenadeThrow(emit = true) {
    if (!this.grenadeThrowMode) return;
    this.grenadeThrowMode = false;
    this.grenadeCharge = 0;
    this.grenades?.hideTrajectoryPreview();
    if (emit) {
      this.hudThrottle = 0;
      this.emitHud();
    }
  }

  public releaseGrenadeThrow() {
    if (!this.grenadeThrowMode) return;
    const type = this.activeGrenade;
    const charge = this.grenadeCharge;
    this.grenadeThrowMode = false;
    this.grenadeCharge = 0;
    this.grenades?.hideTrajectoryPreview();

    if (this.phase !== 'playing' || this.isRestarting || this.vaulting || this.mpLocalDead) {
      this.emitHud();
      return;
    }

    if (!consumeThrowableFromInventory(this.throwables, type)) {
      this.emitHud();
      return;
    }

    const eyeH = this.prone ? 0.36 : this.crouching ? 0.96 : 1.52;
    const targets =
      this.worldObstacleTargets.length > 0 ? this.worldObstacleTargets : this.compound.raycastTargets;

    this.grenades.computeSafeThrowOriginAndVelocity(
      this.playerPos,
      eyeH,
      this.cameraYaw,
      this.cameraPitch,
      type,
      charge,
      this.raycaster,
      targets,
      this.grenadeThrowOrigin,
      this.grenadeThrowVel
    );

    const ownerId = this.isMultiplayer && this.mpLocalPlayerId ? this.mpLocalPlayerId : 'player_1';
    const explicitId = this.isMultiplayer
      ? `gr_${ownerId}_${Date.now().toString(36)}_${Math.floor(Math.random() * 9999)}`
      : undefined;
    const thrown = this.grenades.throwGrenade(
      ownerId,
      type,
      this.grenadeThrowOrigin,
      this.grenadeThrowVel,
      undefined,
      explicitId
    );
    if (this.isMultiplayer && thrown) {
      this.mpClient?.sendGrenadeThrow({
        id: thrown.id,
        ownerId,
        type,
        origin: {
          x: this.grenadeThrowOrigin.x,
          y: this.grenadeThrowOrigin.y,
          z: this.grenadeThrowOrigin.z,
        },
        velocity: {
          x: this.grenadeThrowVel.x,
          y: this.grenadeThrowVel.y,
          z: this.grenadeThrowVel.z,
        },
        fuseSeconds: GRENADES[type].fuseSeconds,
      });
    }
    this.audio.playGrenadeThrow();
    alertEnemiesBySound(this.enemies, this.playerPos, STEALTH_SOUND_CONFIG.grenadeBounceRadius, ownerId, {
      kind: 'grenade',
    });
    this.triggerHaptic(14);

    if (this.throwables[type] <= 0) {
      const nextAvail = GRENADE_TYPES.find((t) => this.throwables[t] > 0);
      if (nextAvail) {
        this.activeGrenade = nextAvail;
      }
    }

    this.hudThrottle = 0;
    this.emitHud();
  }

  public cancelHealing(emit = true) {
    if (!this.healing) return;
    this.healing = false;
    this.healTimer = 0;
    if (emit) {
      this.emitHud();
    }
  }

  public triggerHeal() {
    if (
      this.phase !== 'playing' ||
      this.isRestarting ||
      this.mpLocalDead ||
      this.resultTransitionOutcome !== null ||
      this.healing ||
      this.vaulting ||
      this.medkits <= 0 ||
      this.health >= this.maxHealth
    ) {
      return;
    }
    this.audio.unlock();
    this.sprintLocked = false;
    this.sprinting = false;
    if (this.reloading) {
      this.audio.cancelReload();
      this.reloading = false;
      this.reloadTimer = 0;
    }
    if (this.grenadeThrowMode) {
      this.cancelGrenadeThrow(false);
    }
    this.healing = true;
    this.healTimer = 0;
    this.hudThrottle = 0;
    this.emitHud();
  }

  public toggleCrouch() {
    if (
      this.phase !== 'playing' ||
      this.isRestarting ||
      this.mpLocalDead ||
      this.resultTransitionOutcome !== null ||
      this.vaulting ||
      this.onZipline
    ) {
      return;
    }
    this.crouching = !this.crouching;
    if (!this.crouching) this.coverLock = false;
    if (this.crouching) {
      this.prone = false;
      this.sprinting = false;
    }
    this.emitHud();
  }

  public toggleProne() {
    if (
      this.phase !== 'playing' ||
      this.isRestarting ||
      this.mpLocalDead ||
      this.resultTransitionOutcome !== null ||
      this.vaulting ||
      this.onZipline ||
      !this.grounded
    ) {
      return;
    }
    this.prone = !this.prone;
    if (this.prone) {
      this.crouching = false;
      this.coverLock = false;
      this.inCover = false;
      this.coverLabel = null;
      this.sprinting = false;
      this.sprintLocked = false;
    }
    this.emitHud();
  }

  public setSprintHeld(active: boolean) {
    if (!active) {
      this.sprintHeld = false;
      if (
        !this.sprintLocked &&
        !this.keys['ShiftLeft'] &&
        !this.keys['ShiftRight'] &&
        !this.mobileInput.sprint
      ) {
        if (this.grounded) {
          this.jumpPreservedSprint = false;
          this.sprinting = false;
        }
      }
      this.emitHud();
      return;
    }
    if (
      this.phase !== 'playing' ||
      this.isRestarting ||
      this.mpLocalDead ||
      this.resultTransitionOutcome !== null ||
      this.vaulting ||
      this.onZipline
    ) {
      return;
    }
    if (this.stamina < 4) return;
    this.sprintHeld = true;
    this.sprintBlockedTimer = 0;
    if (!this.crouching && !this.prone) {
      this.cancelHealing(false);
      this.coverLock = false;
      this.inCover = false;
      this.walking = false;
      this.walkToggle = false;
    }
    this.emitHud();
  }

  public setSprintLocked(locked: boolean) {
    if (!locked) {
      this.sprintLocked = false;
      this.sprintBlockedTimer = 0;
      if (
        !this.sprintHeld &&
        !this.keys['ShiftLeft'] &&
        !this.keys['ShiftRight'] &&
        !this.mobileInput.sprint
      ) {
        if (this.grounded) {
          this.jumpPreservedSprint = false;
          this.sprinting = false;
        }
      }
      this.emitHud();
      return;
    }
    if (
      this.phase !== 'playing' ||
      this.isRestarting ||
      this.mpLocalDead ||
      this.resultTransitionOutcome !== null ||
      this.vaulting ||
      this.onZipline
    ) {
      return;
    }
    if (this.stamina < 8 || this.crouching || this.prone) return;
    this.sprintLocked = true;
    this.sprintBlockedTimer = 0;
    this.cancelHealing(false);
    this.coverLock = false;
    this.inCover = false;
    this.walking = false;
    this.walkToggle = false;
    this.emitHud();
  }

  public toggleSprint() {
    this.setSprintLocked(!this.sprintLocked);
  }

  public triggerJump() {
    if (
      this.phase !== 'playing' ||
      this.isRestarting ||
      this.mpLocalDead ||
      this.resultTransitionOutcome !== null ||
      !this.grounded ||
      this.prone ||
      this.vaulting ||
      this.onZipline
    ) {
      return;
    }
    this.audio.unlock();
    this.cancelHealing(false);
    this.crouching = false;
    this.coverLock = false;
    this.inCover = false;

    const sprintActiveOnTakeoff =
      this.sprinting ||
      this.sprintLocked ||
      this.sprintHeld ||
      this.mobileInput.sprint ||
      Boolean(this.keys['ShiftLeft'] || this.keys['ShiftRight']);
    this.jumpPreservedSprint = sprintActiveOnTakeoff && this.stamina > 0;
    if (this.jumpPreservedSprint) {
      this.sprinting = true;
      this.currentMoveSpeed = Math.max(this.currentMoveSpeed, 8.85);
    }

    this.verticalVel = 5.65;
    this.grounded = false;
    this.stamina = Math.max(0, this.stamina - 8);
    const takeoffSurface = detectCharacterGroundSurface(
      this.playerPos.x,
      this.playerPos.y,
      this.playerPos.z,
      this.queryNearbySurfaces(this.playerPos.x, this.playerPos.z, 0.35)
    );
    this.audio.playFootstep({
      surface: takeoffSurface,
      stance: this.jumpPreservedSprint ? 'sprint' : 'run',
      volume: this.jumpPreservedSprint ? 0.08 : 0.055,
    });
    this.emitHud();
  }

  public triggerVault() {
    if (
      this.phase !== 'playing' ||
      this.isRestarting ||
      this.mpLocalDead ||
      this.resultTransitionOutcome !== null ||
      !this.grounded ||
      this.vaulting ||
      this.onZipline ||
      this.prone
    ) {
      return;
    }
    const cand = this.vaultCandidate || this.detectVaultCandidate();
    if (!cand) return;
    this.audio.unlock();
    this.vaulting = true;
    this.vaultProgress = 0;
    this.vaultDuration = cand.duration;
    this.vaultStartPos.copy(cand.start);
    this.vaultPeakPos.copy(cand.peak);
    this.vaultEndPos.copy(cand.end);
    this.vaultYaw = cand.yaw;
    this.vaultColliderRef = cand.box;
    this.vaultCandidate = null;
    this.crouching = false;
    this.prone = false;
    this.sprinting = false;
    this.sprintLocked = false;
    this.coverLock = false;
    this.inCover = false;
    this.coverLabel = null;
    if (this.reloading) {
      this.audio.cancelReload();
    }
    this.cancelHealing(false);
    this.cancelGrenadeThrow(false);
    this.reloading = false;
    this.reloadTimer = 0;
    this.verticalVel = 0;
    this.stamina = Math.max(0, this.stamina - 6);
    this.audio.playFootstep(false, true);
    const actorSoundId =
      this.isMultiplayer && this.mpLocalPlayerId ? this.mpLocalPlayerId : 'player_1';
    alertEnemiesBySound(this.enemies, this.playerPos, STEALTH_SOUND_CONFIG.vaultRadius, actorSoundId, {
      kind: 'vault',
    });
    this.emitHud();
  }

  public toggleCover() {
    if (
      this.phase !== 'playing' ||
      this.isRestarting ||
      this.mpLocalDead ||
      this.resultTransitionOutcome !== null ||
      this.vaulting ||
      this.onZipline
    ) {
      return;
    }
    if (this.coverLock || this.inCover) {
      this.coverLock = false;
      this.crouching = false;
      this.inCover = false;
    } else {
      const cover = this.findNearestCover();
      if (cover) {
        this.prone = false;
        this.crouching = true;
        this.sprinting = false;
        this.sprintLocked = false;
        this.coverLock = true;
        this.inCover = true;
        this.coverLabel = cover;
      } else {
        this.prone = false;
        this.crouching = true;
        this.sprinting = false;
        this.sprintLocked = false;
      }
    }
    this.emitHud();
  }

  public setMobileAim(active: boolean) {
    if ((this.phase !== 'playing' || this.mpLocalDead || this.resultTransitionOutcome !== null) && active) {
      return;
    }
    if (active && this.holstered) {
      this.setHolstered(false);
    }
    if (this.mobileAimActive === active) return;
    this.mobileAimActive = active;
    this.emitHud();
  }

  public toggleThermal() {
    if (this.phase !== 'playing' || this.isRestarting || this.mpLocalDead || this.resultTransitionOutcome !== null) {
      return;
    }
    this.audio.unlock();
    if (!this.thermal.isActive()) {
      if (this.thermalBattery < 6) return;
      this.thermal.setEnabled(
        true,
        this.scene,
        this.compound.root,
        this.playerRig,
        this.enemies,
        this.sunLight,
        this.hemiLight,
        this.skyMat,
        this.worldPickups
      );
      this.audio.playRadioCue();
    } else {
      this.thermal.setEnabled(
        false,
        this.scene,
        this.compound.root,
        this.playerRig,
        this.enemies,
        this.sunLight,
        this.hemiLight,
        this.skyMat,
        this.worldPickups
      );
    }
    this.emitHud();
  }

  public triggerFire(active: boolean) {
    if (this.phase !== 'playing' || this.isRestarting || this.mpLocalDead || this.resultTransitionOutcome !== null) {
      this.mobileInput.firing = false;
      return;
    }
    this.audio.unlock();
    if (active && this.healing) {
      // Pressing fire while healing cancels healing cleanly without discharging a shot
      this.cancelHealing();
      this.mobileInput.firing = false;
      return;
    }
    if (active && this.grenadeThrowMode) {
      this.mobileInput.firing = false;
      return;
    }
    if (active && this.holstered) {
      this.setHolstered(false);
    }
    this.mobileInput.firing = active;
    if (active) {
      this.tryFire(true);
    }
  }

  public triggerReload() {
    if (
      this.phase !== 'playing' ||
      this.isRestarting ||
      this.mpLocalDead ||
      this.resultTransitionOutcome !== null ||
      this.switching ||
      this.vaulting ||
      this.onZipline
    ) {
      return;
    }
    if (this.holstered) {
      this.setHolstered(false);
    }
    const eff = this.getEffectiveStats(this.activeWeapon);
    const rt = this.ammo[this.activeWeapon];
    if (this.reloading || rt.mag >= eff.magSize || rt.reserve <= 0) return;
    if (this.healing) {
      this.cancelHealing(false);
    }
    if (this.grenadeThrowMode) {
      this.cancelGrenadeThrow(false);
    }
    this.reloading = true;
    this.reloadTimer = 0;
    this.emptyClickPromptTimer = 0;
    this.audio.playReload(this.activeWeapon);
    this.hudThrottle = 0;
    this.emitHud();
  }

  public triggerInteract(active: boolean) {
    if ((this.phase !== 'playing' || this.mpLocalDead || this.resultTransitionOutcome !== null) && active) {
      return;
    }
    if (active && !this.getNearbyObjective() && !this.onZipline && !this.vaulting) {
      if (this.nearbyZipline) {
        this.startZiplineTraversal();
        return;
      }
      if (this.nearbyDoor) {
        this.toggleDoor(this.nearbyDoor.id);
        return;
      }
    }
    this.interacting = active;
  }

  public setMobileMove(input: Partial<MobileInputState>) {
    if (this.phase !== 'playing' || this.mpLocalDead || this.resultTransitionOutcome !== null) {
      this.mobileInput.moveX = 0;
      this.mobileInput.moveY = 0;
      this.mobileInput.sprint = false;
      this.mobileInput.firing = false;
      return;
    }
    let hasGestureActivity = false;
    if (input.moveX !== undefined) {
      const mx = Number.isFinite(input.moveX) ? THREE.MathUtils.clamp(input.moveX, -1.5, 1.5) : 0;
      this.mobileInput.moveX = mx;
      if (Math.abs(mx) > 0.01) hasGestureActivity = true;
    }
    if (input.moveY !== undefined) {
      const my = Number.isFinite(input.moveY) ? THREE.MathUtils.clamp(input.moveY, -1.5, 1.5) : 0;
      this.mobileInput.moveY = my;
      if (Math.abs(my) > 0.01) hasGestureActivity = true;
    }
    if (input.sprint !== undefined) {
      this.mobileInput.sprint = Boolean(input.sprint);
    }
    if (input.firing !== undefined) {
      this.mobileInput.firing = Boolean(input.firing);
      if (this.mobileInput.firing) hasGestureActivity = true;
    }
    if (hasGestureActivity) {
      try {
        this.audio.unlock();
      } catch {
        // Ignore audio unlock failures during mobile movement
      }
    }
  }

  public applySettings(next: GameSettings) {
    this.settings = next;
    this.audio.setVolumes(
      next.gameplay.sfxVolume,
      next.gameplay.musicVolume,
      next.gameplay.masterVolume ?? 100,
      next.gameplay.voiceVolume ?? 85
    );

    if (!this.isSoftwareGl && this.renderer) {
      const q = next.gameplay.graphics;
      const baseRatio =
        q === 'low'
          ? 1.0
          : q === 'medium'
            ? Math.min(window.devicePixelRatio || 1, 1.3)
            : Math.min(window.devicePixelRatio || 1, 1.6);
      const renderScale = Math.max(0.65, Math.min(1.0, next.gameplay.renderScale ?? 1.0));
      const targetRatio = Math.max(0.55, baseRatio * renderScale);
      if (Math.abs(this.renderer.getPixelRatio() - targetRatio) > 0.04) {
        this.renderer.setPixelRatio(targetRatio);
        this.resize();
      }
      const wantShadows = q !== 'low' && next.gameplay.shadowQuality !== 'off';
      if (this.renderer.shadowMap.enabled !== wantShadows) {
        this.renderer.shadowMap.enabled = wantShadows;
        this.sunLight.castShadow = wantShadows;
        this.renderer.shadowMap.needsUpdate = true;
      }
      const desiredShadowSize =
        next.gameplay.shadowQuality === 'high' && q === 'high' ? 2048 : 1024;
      if (this.sunLight.shadow.mapSize.width !== desiredShadowSize) {
        this.sunLight.shadow.mapSize.width = desiredShadowSize;
        this.sunLight.shadow.mapSize.height = desiredShadowSize;
        this.sunLight.shadow.map?.dispose();
        (this.sunLight.shadow as { map: THREE.WebGLRenderTarget | null }).map = null;
        this.renderer.shadowMap.needsUpdate = true;
      }
    }
  }

  private triggerHaptic(durationMs: number) {
    if (!this.settings.gameplay.vibration) return;
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(durationMs);
      }
    } catch {
      // ignore unsupported vibration errors
    }
  }

  public applyLookDelta(dx: number, dy: number) {
    if (
      this.phase !== 'playing' ||
      this.isRestarting ||
      this.mpLocalDead ||
      this.resultTransitionOutcome !== null ||
      this.inventoryPaused ||
      !Number.isFinite(dx) ||
      !Number.isFinite(dy)
    ) {
      return;
    }
    const clampedDx = THREE.MathUtils.clamp(dx, -1200, 1200);
    const clampedDy = THREE.MathUtils.clamp(dy, -1200, 1200);
    if (!Number.isFinite(this.targetCameraYaw)) this.targetCameraYaw = 0;
    if (!Number.isFinite(this.targetCameraPitch)) this.targetCameraPitch = 0;
    const cam = this.settings.camera;
    const scope = this.getEffectiveStats(this.activeWeapon).scopeType;
    const isScoped = this.aiming && (scope === '2x' || scope === '4x' || scope === 'sniper');
    const adsScale = cam.adsSens ?? cam.aimSens;
    const modeSens = isScoped
      ? 0.00145 * cam.scopeSens
      : this.aiming
        ? 0.0023 * adsScale
        : 0.0036 * cam.cameraSens;
    this.targetCameraYaw -= clampedDx * modeSens * cam.horizontalSens;
    this.targetCameraPitch = THREE.MathUtils.clamp(
      this.targetCameraPitch - clampedDy * modeSens * cam.verticalSens,
      -0.75,
      0.72
    );
  }

  public applyGyroDelta(dYawDeg: number, dPitchDeg: number) {
    if (
      this.phase !== 'playing' ||
      this.isRestarting ||
      this.mpLocalDead ||
      this.resultTransitionOutcome !== null ||
      this.inventoryPaused ||
      !this.settings.gameplay.gyroscope ||
      !Number.isFinite(dYawDeg) ||
      !Number.isFinite(dPitchDeg)
    ) {
      return;
    }
    const clampedYaw = THREE.MathUtils.clamp(dYawDeg, -180, 180);
    const clampedPitch = THREE.MathUtils.clamp(dPitchDeg, -180, 180);
    if (!Number.isFinite(this.targetCameraYaw)) this.targetCameraYaw = 0;
    if (!Number.isFinite(this.targetCameraPitch)) this.targetCameraPitch = 0;
    const cam = this.settings.camera;
    const scope = this.getEffectiveStats(this.activeWeapon).scopeType;
    const isScoped = scope === '2x' || scope === '4x' || scope === 'sniper';
    const adsScale = cam.adsSens ?? cam.aimSens;
    const scale = this.aiming
      ? isScoped
        ? 0.0065 * cam.scopeSens
        : 0.0095 * adsScale
      : 0.007 * cam.cameraSens;
    this.targetCameraYaw += clampedYaw * scale * cam.horizontalSens;
    this.targetCameraPitch = THREE.MathUtils.clamp(
      this.targetCameraPitch + clampedPitch * scale * cam.verticalSens,
      -0.75,
      0.72
    );
  }

  public captureScreenshot(): string {
    this.renderer.render(this.scene, this.camera);
    return this.renderer.domElement.toDataURL('image/png');
  }

  public requestPointerLock() {
    if (this.phase === 'playing' && !this.pointerLocked) {
      this.renderer.domElement.requestPointerLock?.();
    }
  }

  public resize(explicitW?: number, explicitH?: number) {
    if (this.disposed) return;
    const w = explicitW || this.container.clientWidth || window.innerWidth;
    const h = explicitH || this.container.clientHeight || window.innerHeight;
    if (w <= 0 || h <= 0) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private bindEvents() {
    const onKeyDown = (e: KeyboardEvent) => {
      this.keys[e.code] = true;
      this.audio.unlock();
      if (this.phase !== 'playing' || this.inventoryPaused) return;
      if ((e.code === 'KeyC' || e.code === 'ControlLeft') && !e.repeat) {
        this.toggleCrouch();
      } else if (e.code === 'KeyZ' && !e.repeat) {
        this.toggleProne();
      } else if (e.code === 'KeyV' && !e.repeat) {
        this.triggerVault();
      } else if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        this.triggerJump();
      } else if (e.code === 'KeyQ' && !e.repeat) {
        this.toggleCover();
      } else if (e.code === 'CapsLock' && !e.repeat) {
        this.walkToggle = !this.walkToggle;
      } else if (e.code === 'KeyR' && !e.repeat) {
        this.triggerReload();
      } else if (e.code === 'Digit1' && !e.repeat) {
        this.selectWeaponSlot(0);
      } else if (e.code === 'Digit2' && !e.repeat) {
        this.selectWeaponSlot(1);
      } else if (e.code === 'Digit3' && !e.repeat) {
        this.selectWeaponSlot(2);
      } else if ((e.code === 'Digit4' || e.code === 'KeyG') && !e.repeat) {
        this.triggerHeal();
      } else if (e.code === 'KeyF') {
        if (
          this.nearbySupplyPickup &&
          (!this.nearbyWeaponPickup ||
            this.playerPos.distanceTo(this.nearbySupplyPickup.position) <=
              this.playerPos.distanceTo(this.nearbyWeaponPickup.position))
        ) {
          this.pickupNearbySupply();
        } else {
          this.pickupNearbyWeapon();
        }
      } else if (e.code === 'KeyE') {
        if (!e.repeat && !this.getNearbyObjective() && !this.onZipline && !this.vaulting) {
          if (this.nearbyZipline) {
            this.startZiplineTraversal();
          } else if (this.nearbyDoor) {
            this.toggleDoor(this.nearbyDoor.id);
          } else if (this.nearbySupplyPickup?.kind === 'health_plus') {
            this.pickupNearbySupply();
          } else {
            this.interacting = true;
          }
        } else {
          this.interacting = true;
        }
      } else if (e.code === 'KeyT' && !e.repeat) {
        this.toggleThermal();
      } else if (e.code === 'KeyX' && !e.repeat) {
        this.toggleHolster();
      } else if (e.code === 'Digit5' && !e.repeat) {
        this.cycleGrenade();
      } else if (e.code === 'KeyN' && !e.repeat) {
        this.startGrenadeAim();
      } else if (e.code === 'Escape' && this.grenadeThrowMode) {
        e.preventDefault();
        this.cancelGrenadeThrow();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      this.keys[e.code] = false;
      if (e.code === 'KeyE') this.interacting = false;
      if (e.code === 'KeyN') this.releaseGrenadeThrow();
    };

    const onTouchActivity = () => {
      this.lastTouchInputAt = performance.now();
    };

    const onMouseMove = (e: MouseEvent) => {
      if (this.phase !== 'playing' || this.inventoryPaused) return;
      if (performance.now() - this.lastTouchInputAt < 750) return;
      if (document.pointerLockElement === this.renderer.domElement || this.mouseDownRight) {
        this.applyLookDelta(e.movementX, e.movementY);
      }
    };

    const onMouseDown = (e: MouseEvent) => {
      this.audio.unlock();
      if (e.target !== this.renderer.domElement) return;
      if (performance.now() - this.lastTouchInputAt < 750) return;
      if (this.phase !== 'playing' || this.inventoryPaused) return;
      if (!this.pointerLocked && !('ontouchstart' in window)) {
        this.requestPointerLock();
      }
      if (e.button === 0) {
        if (this.grenadeThrowMode) {
          this.releaseGrenadeThrow();
          return;
        }
        if (this.healing) {
          // Clicking Fire cancels active healing cleanly without shooting
          this.cancelHealing();
          return;
        }
        if (this.holstered) {
          this.setHolstered(false);
        }
        this.mouseDownLeft = true;
        this.tryFire(true);
      } else if (e.button === 2) {
        if (this.grenadeThrowMode) {
          this.cancelGrenadeThrow();
          return;
        }
        if (this.holstered) {
          this.setHolstered(false);
        }
        this.mouseDownRight = true;
      }
    };

    const onMouseUp = (e: MouseEvent) => {
      if (e.button === 0) this.mouseDownLeft = false;
      if (e.button === 2) this.mouseDownRight = false;
    };

    const onWheel = (e: WheelEvent) => {
      if (this.phase !== 'playing' || this.inventoryPaused || this.grenadeThrowMode) return;
      if (Math.abs(e.deltaY) < 4) return;
      const now = performance.now();
      if (now - this.lastWheelSwitchAt < 130) return;
      this.lastWheelSwitchAt = now;
      this.cycleWeapon();
    };

    const onContextMenu = (e: MouseEvent) => e.preventDefault();

    const onPointerLockChange = () => {
      this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
      this.emitHud();
    };

    const onResize = () => this.resize();

    const onEmergencyReset = () => {
      this.clearAllInputState(true);
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        this.clearAllInputState(true);
      } else {
        this.lastTime = performance.now();
      }
    };

    const onContextLost = (e: Event) => {
      e.preventDefault();
      this.clearAllInputState(true);
    };

    const onContextRestored = () => {
      if (this.disposed) return;
      cancelAnimationFrame(this.frameId);
      clearTimeout(this.frameId);
      this.lastTime = performance.now();
      this.tick();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('touchstart', onTouchActivity, { passive: true });
    window.addEventListener('touchend', onTouchActivity, { passive: true });
    window.addEventListener('touchcancel', onTouchActivity, { passive: true });
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('wheel', onWheel, { passive: true });
    window.addEventListener('blur', onEmergencyReset);
    window.addEventListener('pagehide', onEmergencyReset);
    document.addEventListener('visibilitychange', onVisibilityChange);
    document.addEventListener('freeze', onEmergencyReset);
    this.renderer.domElement.addEventListener('contextmenu', onContextMenu);
    document.addEventListener('pointerlockchange', onPointerLockChange);
    window.addEventListener('resize', onResize);
    this.renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    this.cleanupListeners = () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('touchstart', onTouchActivity);
      window.removeEventListener('touchend', onTouchActivity);
      window.removeEventListener('touchcancel', onTouchActivity);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('blur', onEmergencyReset);
      window.removeEventListener('pagehide', onEmergencyReset);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      document.removeEventListener('freeze', onEmergencyReset);
      this.renderer.domElement.removeEventListener('contextmenu', onContextMenu);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      window.removeEventListener('resize', onResize);
      this.renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      this.renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
    };
  }

  private cleanupListeners: () => void = () => {};

  private spatialKey(cx: number, cz: number): number {
    return ((cx + 512) << 16) ^ (cz + 512);
  }

  private buildSpatialHashes() {
    const CELL = 12;
    this.colliderGrid.clear();
    this.doorColliders = [];
    for (const box of this.compound.colliders) {
      if (box.tag === 'door') {
        this.doorColliders.push(box);
        continue;
      }
      const cMinX = Math.floor(box.minX / CELL);
      const cMaxX = Math.floor(box.maxX / CELL);
      const cMinZ = Math.floor(box.minZ / CELL);
      const cMaxZ = Math.floor(box.maxZ / CELL);
      for (let cx = cMinX; cx <= cMaxX; cx++) {
        for (let cz = cMinZ; cz <= cMaxZ; cz++) {
          const k = this.spatialKey(cx, cz);
          let list = this.colliderGrid.get(k);
          if (!list) {
            list = [];
            this.colliderGrid.set(k, list);
          }
          list.push(box);
        }
      }
    }

    this.surfaceGrid.clear();
    for (const surf of this.compound.walkableSurfaces) {
      const cMinX = Math.floor(surf.minX / CELL);
      const cMaxX = Math.floor(surf.maxX / CELL);
      const cMinZ = Math.floor(surf.minZ / CELL);
      const cMaxZ = Math.floor(surf.maxZ / CELL);
      for (let cx = cMinX; cx <= cMaxX; cx++) {
        for (let cz = cMinZ; cz <= cMaxZ; cz++) {
          const k = this.spatialKey(cx, cz);
          let list = this.surfaceGrid.get(k);
          if (!list) {
            list = [];
            this.surfaceGrid.set(k, list);
          }
          list.push(surf);
        }
      }
    }
  }

  private queryNearbyColliders(x: number, z: number, radius: number): Set<CompoundData['colliders'][number]> {
    const CELL = 12;
    this.colliderScratch.clear();
    const cMinX = Math.floor((x - radius) / CELL);
    const cMaxX = Math.floor((x + radius) / CELL);
    const cMinZ = Math.floor((z - radius) / CELL);
    const cMaxZ = Math.floor((z + radius) / CELL);
    for (let cx = cMinX; cx <= cMaxX; cx++) {
      for (let cz = cMinZ; cz <= cMaxZ; cz++) {
        const list = this.colliderGrid.get(this.spatialKey(cx, cz));
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          this.colliderScratch.add(list[i]);
        }
      }
    }
    return this.colliderScratch;
  }

  private raycastNearbyStaticColliders(
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    maxDist: number
  ): number | null {
    const half = maxDist * 0.5;
    const nearbyCols = this.queryNearbyColliders(ox + dx * half, oz + dz * half, half + 1.5);
    const invDx = Math.abs(dx) > 1e-6 ? 1 / dx : 0;
    const invDy = Math.abs(dy) > 1e-6 ? 1 / dy : 0;
    const invDz = Math.abs(dz) > 1e-6 ? 1 / dz : 0;
    let bestT = maxDist;
    let hit = false;

    const testBox = (box: CompoundData['colliders'][number]) => {
      if (box.tag === 'fence') return;
      let tMin = 0;
      let tMax = bestT;

      if (invDx === 0) {
        if (ox < box.minX || ox > box.maxX) return;
      } else {
        const tx1 = (box.minX - ox) * invDx;
        const tx2 = (box.maxX - ox) * invDx;
        tMin = Math.max(tMin, Math.min(tx1, tx2));
        tMax = Math.min(tMax, Math.max(tx1, tx2));
        if (tMax < tMin) return;
      }

      if (invDy === 0) {
        if (oy < box.minY || oy > box.maxY) return;
      } else {
        const ty1 = (box.minY - oy) * invDy;
        const ty2 = (box.maxY - oy) * invDy;
        tMin = Math.max(tMin, Math.min(ty1, ty2));
        tMax = Math.min(tMax, Math.max(ty1, ty2));
        if (tMax < tMin) return;
      }

      if (invDz === 0) {
        if (oz < box.minZ || oz > box.maxZ) return;
      } else {
        const tz1 = (box.minZ - oz) * invDz;
        const tz2 = (box.maxZ - oz) * invDz;
        tMin = Math.max(tMin, Math.min(tz1, tz2));
        tMax = Math.min(tMax, Math.max(tz1, tz2));
        if (tMax < tMin) return;
      }

      if (tMin > 0.02 && tMin < bestT) {
        bestT = tMin;
        hit = true;
      }
    };

    for (const box of nearbyCols) {
      testBox(box);
    }
    for (let i = 0; i < this.doorColliders.length; i++) {
      testBox(this.doorColliders[i]);
    }
    return hit ? bestT : null;
  }

  private queryNearbySurfaces(x: number, z: number, radius: number): Set<WalkableSurface> {
    const CELL = 12;
    this.surfaceScratch.clear();
    const cMinX = Math.floor((x - radius) / CELL);
    const cMaxX = Math.floor((x + radius) / CELL);
    const cMinZ = Math.floor((z - radius) / CELL);
    const cMaxZ = Math.floor((z + radius) / CELL);
    for (let cx = cMinX; cx <= cMaxX; cx++) {
      for (let cz = cMinZ; cz <= cMaxZ; cz++) {
        const list = this.surfaceGrid.get(this.spatialKey(cx, cz));
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          this.surfaceScratch.add(list[i]);
        }
      }
    }
    return this.surfaceScratch;
  }

  private floorHeightAt(x: number, z: number, playerY = this.playerPos.y): number {
    const { undergroundZone, rampZone } = this.compound;
    let baseY = this.compound.groundHeightAt(x, z);

    // Underground bunker chamber
    if (
      x >= undergroundZone.minX &&
      x <= undergroundZone.maxX &&
      z >= undergroundZone.minZ &&
      z <= undergroundZone.maxZ &&
      playerY < -0.5
    ) {
      baseY = undergroundZone.floorY;
    } else if (playerY < 1.5 && x >= rampZone.minX && x <= rampZone.maxX && z >= rampZone.minZ && z <= rampZone.maxZ) {
      // Stairwell ramp descending from z=-43 (y=0) to z=-55 (y=-4.2) — never pulls down 2F/Roof entities above
      const t = THREE.MathUtils.clamp((-43 - z) / 12, 0, 1);
      baseY = -4.2 * t;
    }

    // Walkable elevated platforms, tower stairs, landings & clinic slab (O(1) spatial lookup)
    const nearbySurfaces = this.queryNearbySurfaces(x, z, 0.25);
    for (const surf of nearbySurfaces) {
      if (
        x >= surf.minX - 0.14 &&
        x <= surf.maxX + 0.14 &&
        z >= surf.minZ - 0.14 &&
        z <= surf.maxZ + 0.14
      ) {
        const sy = surf.getY(x, z);
        const maxStepUp = surf.maxStepUp ?? 0.65;
        if (sy <= playerY + maxStepUp && sy > baseY) {
          baseY = sy;
        }
      }
    }

    // Allow jumping/climbing/stepping onto low cover objects (crates, sandbags, barriers, tables, consoles, bunks)
    const nearbyCols = this.queryNearbyColliders(x, z, 0.25);
    for (const box of nearbyCols) {
      if (
        box.tag !== 'crate' &&
        box.tag !== 'sandbag' &&
        box.tag !== 'cover' &&
        box.tag !== 'hq_table' &&
        box.tag !== 'bunk' &&
        box.tag !== 'radar_terminal' &&
        box.tag !== 'bunker_console'
      ) {
        continue;
      }
      if (
        x >= box.minX - 0.18 &&
        x <= box.maxX + 0.18 &&
        z >= box.minZ - 0.18 &&
        z <= box.maxZ + 0.18 &&
        playerY >= box.maxY - 0.24 &&
        box.maxY > baseY
      ) {
        baseY = box.maxY;
      }
    }

    return baseY;
  }

  private resolveHorizontalCollisions(pos: THREE.Vector3, radius = 0.42) {
    // Clamp world perimeter bounds
    pos.x = THREE.MathUtils.clamp(pos.x, -185, 185);
    pos.z = THREE.MathUtils.clamp(pos.z, -185, 185);

    const playerHeight = this.prone ? 0.56 : this.crouching ? 1.08 : 1.62;
    const nearbyCols = this.queryNearbyColliders(pos.x, pos.z, radius + 0.1);
    const resolveBox = (box: CompoundData['colliders'][number]) => {
      if (this.vaulting && box === this.vaultColliderRef) return;
      if (pos.y + playerHeight < box.minY || pos.y >= box.maxY - 0.14) return;

      const closestX = THREE.MathUtils.clamp(pos.x, box.minX, box.maxX);
      const closestZ = THREE.MathUtils.clamp(pos.z, box.minZ, box.maxZ);
      const dx = pos.x - closestX;
      const dz = pos.z - closestZ;
      const distSq = dx * dx + dz * dz;

      if (distSq < radius * radius) {
        const dist = Math.sqrt(distSq);
        if (dist > 0.0001) {
          const push = radius - dist;
          pos.x += (dx / dist) * push;
          pos.z += (dz / dist) * push;
        } else {
          const left = Math.abs(pos.x - box.minX);
          const right = Math.abs(box.maxX - pos.x);
          const front = Math.abs(box.maxZ - pos.z);
          const back = Math.abs(pos.z - box.minZ);
          const m = Math.min(left, right, front, back);
          if (m === left) pos.x = box.minX - radius;
          else if (m === right) pos.x = box.maxX + radius;
          else if (m === back) pos.z = box.minZ - radius;
          else pos.z = box.maxZ + radius;
        }
      }
    };

    for (const box of nearbyCols) {
      resolveBox(box);
    }
    for (let i = 0; i < this.doorColliders.length; i++) {
      resolveBox(this.doorColliders[i]);
    }
  }

  private isSpaceClear(x: number, baseY: number, z: number, radius = 0.34, height = 1.62, ignoreBox?: CompoundData['colliders'][number]): boolean {
    if (x < -184 || x > 184 || z < -184 || z > 184) return false;
    const nearbyCols = this.queryNearbyColliders(x, z, radius + 0.1);
    for (const box of nearbyCols) {
      if (box === ignoreBox) continue;
      if (baseY + height <= box.minY + 0.05 || baseY >= box.maxY - 0.12) continue;
      const cx = THREE.MathUtils.clamp(x, box.minX, box.maxX);
      const cz = THREE.MathUtils.clamp(z, box.minZ, box.maxZ);
      if (Math.hypot(x - cx, z - cz) < radius) {
        return false;
      }
    }
    for (let i = 0; i < this.doorColliders.length; i++) {
      const box = this.doorColliders[i];
      if (box === ignoreBox) continue;
      if (baseY + height <= box.minY + 0.05 || baseY >= box.maxY - 0.12) continue;
      const cx = THREE.MathUtils.clamp(x, box.minX, box.maxX);
      const cz = THREE.MathUtils.clamp(z, box.minZ, box.maxZ);
      if (Math.hypot(x - cx, z - cz) < radius) {
        return false;
      }
    }
    return true;
  }

  private detectVaultCandidate(): TacticalEngine['vaultCandidate'] {
    if (this.phase !== 'playing' || !this.grounded || this.vaulting || this.prone) return null;

    const dirX = Math.sin(this.cameraYaw);
    const dirZ = Math.cos(this.cameraYaw);
    const pad = 0.24;
    const minObsH = 0.52;
    const maxObsH = 1.85;

    let best: TacticalEngine['vaultCandidate'] = null;
    let bestDist = Infinity;

    const nearbyCols = this.queryNearbyColliders(
      this.playerPos.x + dirX * 1.4,
      this.playerPos.z + dirZ * 1.4,
      2.3
    );
    for (const box of nearbyCols) {
      // Never vault/climb chain-link fences, buildings/watchtowers, tower parapets/rails, or tall vehicles
      if (
        box.tag === 'fence' ||
        box.tag === 'truck' ||
        box.tag === 'vehicle_4x4' ||
        box.tag === 'helicopter' ||
        box.tag === 'watchtower' ||
        box.tag === 'tower_wall' ||
        box.tag === 'tower_rail' ||
        box.tag === 'sealed_building' ||
        box.tag === 'door' ||
        box.tag === 'container' ||
        box.tag === 'fuel_tank'
      ) {
        continue;
      }
      const obsH = box.maxY - this.playerPos.y;
      if (obsH < minObsH || obsH > maxObsH) continue;
      if (box.minY > this.playerPos.y + 0.65) continue;

      // Horizontal Ray-Slab intersection from playerPos along camera forward
      const minX = box.minX - pad;
      const maxX = box.maxX + pad;
      const minZ = box.minZ - pad;
      const maxZ = box.maxZ + pad;

      let tMin = -Infinity;
      let tMax = Infinity;

      if (Math.abs(dirX) < 1e-5) {
        if (this.playerPos.x < minX || this.playerPos.x > maxX) continue;
      } else {
        const tx1 = (minX - this.playerPos.x) / dirX;
        const tx2 = (maxX - this.playerPos.x) / dirX;
        tMin = Math.max(tMin, Math.min(tx1, tx2));
        tMax = Math.min(tMax, Math.max(tx1, tx2));
      }

      if (Math.abs(dirZ) < 1e-5) {
        if (this.playerPos.z < minZ || this.playerPos.z > maxZ) continue;
      } else {
        const tz1 = (minZ - this.playerPos.z) / dirZ;
        const tz2 = (maxZ - this.playerPos.z) / dirZ;
        tMin = Math.max(tMin, Math.min(tz1, tz2));
        tMax = Math.min(tMax, Math.max(tz1, tz2));
      }

      if (tMax < tMin || tMax <= 0.1) continue;
      const entryDist = Math.max(0, tMin);
      if (entryDist > 1.45) continue;

      // Approximate raw box span along ray (subtract padding added on entry/exit)
      const slabSpan = tMax - entryDist;
      const isThinObstacle = slabSpan <= 1.95;
      const peakY = box.maxY + 0.28;

      if (isThinObstacle) {
        // Vault cleanly over low barrier / sandbag / rail / crate
        const exitDist = tMax + 0.56;
        const endX = this.playerPos.x + dirX * exitDist;
        const endZ = this.playerPos.z + dirZ * exitDist;
        const endY = this.floorHeightAt(endX, endZ, box.maxY - 0.15);
        if (Math.abs(endY - this.playerPos.y) > 1.5) continue;

        const midDist = (entryDist + exitDist) * 0.5;
        const midX = this.playerPos.x + dirX * midDist;
        const midZ = this.playerPos.z + dirZ * midDist;

        // Ensure peak arc & landing spot aren't blocked by high walls/ceilings/stacked boxes
        if (!this.isSpaceClear(midX, peakY - 0.1, midZ, 0.3, 1.35, box)) continue;
        if (!this.isSpaceClear(endX, endY, endZ, 0.34, 1.62, box)) continue;

        if (entryDist < bestDist) {
          bestDist = entryDist;
          this.vaultCandidateScratch.start.copy(this.playerPos);
          this.vaultCandidateScratch.peak.set(midX, peakY, midZ);
          this.vaultCandidateScratch.end.set(endX, endY, endZ);
          this.vaultCandidateScratch.yaw = this.cameraYaw;
          this.vaultCandidateScratch.duration = obsH > 1.3 ? 0.52 : 0.44;
          this.vaultCandidateScratch.mode = 'vault';
          this.vaultCandidateScratch.box = box;
          best = this.vaultCandidateScratch;
        }
      } else {
        // Deeper obstacle (wide crate / platform) -> Climb smoothly onto top surface
        const topDist = entryDist + 0.65;
        const endX = this.playerPos.x + dirX * topDist;
        const endZ = this.playerPos.z + dirZ * topDist;
        if (endX < box.minX + 0.12 || endX > box.maxX - 0.12 || endZ < box.minZ + 0.12 || endZ > box.maxZ - 0.12) {
          continue;
        }
        if (!this.isSpaceClear(endX, box.maxY, endZ, 0.32, 1.6, box)) continue;
        if (entryDist < bestDist) {
          bestDist = entryDist;
          const midX = THREE.MathUtils.lerp(this.playerPos.x, endX, 0.55);
          const midZ = THREE.MathUtils.lerp(this.playerPos.z, endZ, 0.55);
          this.vaultCandidateScratch.start.copy(this.playerPos);
          this.vaultCandidateScratch.peak.set(midX, box.maxY + 0.24, midZ);
          this.vaultCandidateScratch.end.set(endX, box.maxY, endZ);
          this.vaultCandidateScratch.yaw = this.cameraYaw;
          this.vaultCandidateScratch.duration = 0.42;
          this.vaultCandidateScratch.mode = 'climb';
          this.vaultCandidateScratch.box = box;
          best = this.vaultCandidateScratch;
        }
      }
    }

    return best;
  }

  private tagCompoundSurfaces() {
    this.compound.root.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const mesh = obj as THREE.Mesh;
      const mat = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.MeshStandardMaterial;
      if (!mat) return;
      const hex = mat.color?.getHex() ?? 0xffffff;
      let surface: SurfaceType = 'concrete';
      if (mat.map === this.textures.crateWood || hex === 0x3b2c20) {
        surface = 'wood';
      } else if (
        mat.map === this.textures.terrain ||
        mat.map === this.textures.sandbag ||
        mesh.geometry instanceof THREE.PlaneGeometry
      ) {
        surface = 'ground';
      } else if (
        mat.map === this.textures.corrugatedSteel ||
        mat.map === this.textures.chainLink ||
        (mat.metalness ?? 0) >= 0.22 ||
        hex === 0x2a2f30 ||
        hex === 0x454d38 ||
        hex === 0x525742 ||
        hex === 0x363d34 ||
        hex === 0x3b4236
      ) {
        surface = 'metal';
      }
      mesh.userData.surfaceType = surface;
    });
  }

  private isTreelessZone(x: number, z: number): boolean {
    return (
      (Math.abs(x) < 90 && z > -94 && z < 52) ||
      (Math.abs(x) < 16 && z >= 46 && z <= 88)
    );
  }

  private rebuildAimRayTargets() {
    if (this.worldObstacleTargets.length === 0) {
      const extraTrunks: THREE.Object3D[] = [];
      this.compound.root.traverse((obj) => {
        if (obj instanceof THREE.InstancedMesh && obj.userData?.surfaceType === 'wood') {
          extraTrunks.push(obj);
        }
      });
      this.worldObstacleTargets = [...this.compound.raycastTargets, ...extraTrunks];
      this.compoundObstacleTargets = this.worldObstacleTargets.filter(
        (o) =>
          !o.userData?.isOuterForest &&
          !((o as THREE.InstancedMesh).isInstancedMesh && (o as THREE.InstancedMesh).count > 100)
      );
    }
    this.aimRayTargets = [...this.enemyHitMeshes, ...this.worldObstacleTargets];
  }

  private removeDeadEnemyHitboxes(unit: EnemyUnit) {
    unit.rig.headHitbox.visible = false;
    unit.rig.bodyHitbox.visible = false;
    for (const lm of unit.rig.limbHitboxes) {
      lm.visible = false;
    }
    this.enemyHitMeshes = this.enemyHitMeshes.filter(
      (m) =>
        m !== unit.rig.headHitbox &&
        m !== unit.rig.bodyHitbox &&
        !unit.rig.limbHitboxes.includes(m as THREE.Mesh)
    );
    this.rebuildAimRayTargets();
  }

  private handleEnemyKilled(
    unit: EnemyUnit,
    isHeadshot: boolean,
    creditLocalStats = true,
    killContext?: {
      isSilent: boolean;
      isUndetected: boolean;
      distance: number;
      weaponId: WeaponId;
    },
    skipLocalLootSpawn = false
  ) {
    if (unit.state === 'DEAD') return;
    unit.state = 'DEAD';
    unit.reloading = false;
    unit.switching = false;
    unit.muzzleFlashTimer = 0;
    unit.rig.muzzleFlash.visible = false;
    if (unit.rig.alertIndicator) {
      unit.rig.alertIndicator.visible = false;
    }
    this.removeDeadEnemyHitboxes(unit);
    if (creditLocalStats) {
      this.kills++;
      if (isHeadshot) this.headshots++;
      this.triggerHaptic(isHeadshot ? 20 : 22);
      const wId = killContext?.weaponId ?? this.activeWeapon;
      this.weaponKillsThisMatch[wId] = (this.weaponKillsThisMatch[wId] ?? 0) + 1;

      if (!this.isMultiplayer) {
        const res = this.scoreManager.recordEnemyKill({
          enemyId: unit.id,
          enemyMaxHealth: unit.maxHealth,
          killerId: 'player_1',
          archetype: unit.archetype,
          weaponId: wId,
          distance: killContext?.distance ?? 20,
          isHeadshot,
          isSilent: Boolean(killContext?.isSilent),
          isUndetected: Boolean(killContext?.isUndetected),
          fullAlertTriggered: this.alertedEnemyIds.size >= 3,
          matchTimeSeconds: this.elapsed,
        });
        const spPlayer = this.scoreManager.getPlayer('player_1');
        if (spPlayer) {
          this.localScore = spPlayer.totalScore;
          this.localStealthKills = spPlayer.stealthKills;
          this.localAssists = spPlayer.assists;
        }
        if (res.kill.totalPoints > 0) {
          this.pushScorePopup(res.kill.totalPoints, 'KILL', res.kill.tags);
          this.pushKillFeed(
            'player_1',
            this.localAppearance.displayName,
            unit.archetype.toUpperCase(),
            wId,
            res.kill.totalPoints,
            res.kill.tags
          );
        }
      }
    }
    if (this.crosshairEnemyId === unit.id) {
      this.crosshairEnemyId = null;
      this.targetOnEnemy = false;
      this.prevTargetOnEnemy = false;
    }

    // Drop weapon, ammo, equipment, and special loot at death site (never health/medkits)
    if (!skipLocalLootSpawn && (!this.isMultiplayer || !creditLocalStats)) {
      const dropY =
        unit.role === 'tower'
          ? unit.position.y
          : this.floorHeightAt(unit.position.x, unit.position.z, unit.position.y);
      const lootSeed = this.isMultiplayer ? hashUnitId(unit.id) : this.kills;
      const lootItems = spawnEnemyDeathLoot(
        this.scene,
        unit.id,
        unit.archetype,
        unit.weaponId,
        unit.position.x,
        dropY,
        unit.position.z,
        lootSeed
      );
      for (const item of lootItems) {
        this.worldPickups.push(item);
        this.thermal.syncPickupThermal(item);
      }
      if (lootItems.length > 0) {
        this.spawnLootPickupEffect(lootItems[0].position, 0xfbbf24);
      }
      enforcePickupPoolBudget(this.scene, this.worldPickups, this.playerPos);
    }

    if (!this.isMultiplayer && this.phase === 'playing' && !this.resultTransitionOutcome) {
      const aliveRemaining = this.enemies.filter((e) => e.state !== 'DEAD').length;
      if (aliveRemaining === 0) {
        this.beginMatchResultTransition('victory', 'All hostile forces eliminated');
      }
    }
  }

  private applyAimAssistPull(strength: number) {
    if (strength <= 0 || this.enemies.length === 0) return;
    const cosP = Math.cos(this.cameraPitch);
    const fwdX = Math.sin(this.cameraYaw) * cosP;
    const fwdY = Math.sin(this.cameraPitch);
    const fwdZ = Math.cos(this.cameraYaw) * cosP;
    const eyeY = this.playerPos.y + (this.prone ? 0.36 : this.crouching ? 0.96 : 1.52);

    let bestScore = -Infinity;
    let bestYawDiff = 0;
    let bestPitchDiff = 0;
    const maxCosAngle = Math.cos((7.5 * Math.PI) / 180);

    for (const u of this.enemies) {
      if (u.state === 'DEAD') continue;
      const ty = u.position.y + 1.25;
      const dx = u.position.x - this.playerPos.x;
      const dy = ty - eyeY;
      const dz = u.position.z - this.playerPos.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist < 1.8 || dist > 68) continue;
      const dot = (dx * fwdX + dy * fwdY + dz * fwdZ) / dist;
      if (dot < maxCosAngle) continue;

      const score = dot * 100 - dist * 0.15;
      if (score > bestScore) {
        bestScore = score;
        const desiredYaw = Math.atan2(dx, dz);
        let yDiff = ((desiredYaw - this.targetCameraYaw + Math.PI) % (Math.PI * 2)) - Math.PI;
        if (yDiff < -Math.PI) yDiff += Math.PI * 2;
        const desiredPitch = Math.asin(THREE.MathUtils.clamp(dy / dist, -0.95, 0.95));
        bestYawDiff = yDiff;
        bestPitchDiff = desiredPitch - this.targetCameraPitch;
      }
    }

    if (bestScore > -Infinity) {
      this.targetCameraYaw += bestYawDiff * strength;
      this.targetCameraPitch = THREE.MathUtils.clamp(
        this.targetCameraPitch + bestPitchDiff * strength,
        -0.75,
        0.72
      );
    }
  }

  private tryFire(isInitialClick: boolean) {
    if (
      this.phase !== 'playing' ||
      this.resultTransitionOutcome !== null ||
      this.isRestarting ||
      this.mpLocalDead ||
      this.reloading ||
      this.healing ||
      this.switching ||
      this.vaulting ||
      this.onZipline ||
      this.grenadeThrowMode
    ) {
      return;
    }
    if (this.holstered) {
      if (isInitialClick) {
        this.setHolstered(false);
      }
      return;
    }
    if (this.holsterBlend > 0.35 || this.holsterCooldown > 0) {
      return;
    }
    const spec = WEAPONS[this.activeWeapon];
    if (!spec.automatic && !isInitialClick) return;
    if (this.fireTimer > 0) return;

    const rt = this.ammo[this.activeWeapon];
    if (rt.mag <= 0) {
      if (isInitialClick) {
        if (this.dryFireCooldown <= 0) {
          this.audio.playDryFire();
          this.dryFireCooldown = 0.22;
        }
        this.emptyClickPromptTimer = 1.5;
        if (this.settings.gameplay.autoReload && rt.reserve > 0) {
          this.triggerReload();
        } else {
          this.hudThrottle = 0;
          this.emitHud();
        }
      }
      return;
    }

    if (this.settings.gameplay.aimAssist !== 'off') {
      const pull = this.settings.gameplay.aimAssist === 'high' ? 0.32 : 0.16;
      this.applyAimAssistPull(pull);
      this.cameraYaw = THREE.MathUtils.lerp(this.cameraYaw, this.targetCameraYaw, 0.55);
      this.cameraPitch = THREE.MathUtils.lerp(this.cameraPitch, this.targetCameraPitch, 0.55);
    }

    const eff = this.getEffectiveStats(this.activeWeapon);
    rt.mag--;
    this.shotsFired++;
    this.fireTimer = 1 / spec.fireRate;
    this.recoil = 1.0;
    this.recoilPitchOffset = Math.min(0.14, this.recoilPitchOffset + eff.recoilKick);
    this.cameraRecoilPitch = Math.min(0.042, this.cameraRecoilPitch + eff.recoilKick * 0.42);
    const yawKickScale = this.aiming ? 0.24 : 0.55;
    this.cameraRecoilYaw = THREE.MathUtils.clamp(
      this.cameraRecoilYaw + (Math.random() - 0.5) * 2 * eff.recoilYawKick * yawKickScale,
      -0.0065,
      0.0065
    );
    this.cameraShake = Math.max(this.cameraShake, spec.cameraShake);
    this.triggerHaptic(spec.id === 'dmr' || spec.id === 'shotgun' ? 24 : 10);

    let emitImmediate = true;

    try {
      this.muzzleFlashTimer = eff.suppressed ? 0.028 : 0.048;
      this.playerRig.muzzleFlash.visible = true;
      this.playerRig.muzzleFlash.rotation.z = Math.random() * Math.PI * 2;
      this.playerRig.muzzleFlash.scale.setScalar(eff.muzzleScale * (0.9 + Math.random() * 0.25));

      this.playerRig.root.updateMatrixWorld(true);
      this.playerRig.muzzlePoint.getWorldPosition(_muzzleWorld);
      this.muzzlePointLight.position.copy(_muzzleWorld);
      this.muzzlePointLight.intensity =
        this.settings.gameplay.graphics === 'low'
          ? 0
          : eff.suppressed
            ? 0.9
            : spec.id === 'shotgun'
              ? 4.4
              : 3.6;

      this.audio.playGunshot(this.activeWeapon, 0, eff.suppressed);
      const shooterSoundId =
        this.isMultiplayer && this.mpLocalPlayerId ? this.mpLocalPlayerId : 'player_1';
      const effectiveSoundRadius = eff.suppressed
        ? Math.max(STEALTH_SOUND_CONFIG.silencedMinRadius, eff.soundRadius)
        : eff.soundRadius;
      const soundKind: SoundAlertKind = eff.suppressed ? 'silenced_shot' : 'gunshot';
      alertEnemiesBySound(this.enemies, this.playerPos, effectiveSoundRadius, shooterSoundId, {
        kind: soundKind,
      });

      // 1. Primary raycast strictly from exact center of crosshair (_vec2Zero)
      this.camera.updateMatrixWorld(true);
      this.raycaster.setFromCamera(_vec2Zero, this.camera);
      this.raycaster.far = 220;
      const centerHits = this.raycaster.intersectObjects(this.aimRayTargets, false);

      let centerHit: THREE.Intersection | null = null;
      for (const h of centerHits) {
        if (h.distance >= 1.0) {
          centerHit = h;
          break;
        }
      }

      if (centerHit) {
        _aimEndPoint.copy(centerHit.point);
      } else {
        _aimEndPoint.copy(this.raycaster.ray.origin).addScaledVector(this.raycaster.ray.direction, 140);
      }

      const centerEnemyId = centerHit?.object.userData?.enemyId as string | undefined;
      const centerEnemyUnit = centerEnemyId ? this.enemyMap.get(centerEnemyId) : undefined;
      const centerHitPart = centerHit?.object.userData?.hitPart as 'head' | 'body' | 'limb' | undefined;

      // Base shot vector from muzzle toward aimed crosshair point
      _vecB.subVectors(_aimEndPoint, _muzzleWorld);
      const baseAimDist = _vecB.length();
      if (baseAimDist > 0.05) {
        _vecB.divideScalar(baseAimDist);
      } else {
        _vecB.copy(this.raycaster.ray.direction);
      }

      this.spawnMuzzleSmoke(_muzzleWorld, _vecB);
      this.spawnShellCasing(_muzzleWorld, this.playerYaw, this.activeWeapon === 'shotgun');

      let anyEnemyHit = false;
      let anyHeadshot = false;
      let lastHitDist = baseAimDist;
      let lastTracerEndX = _aimEndPoint.x;
      let lastTracerEndY = _aimEndPoint.y;
      let lastTracerEndZ = _aimEndPoint.z;
      const mpShotHitMap = this.isMultiplayer
        ? new Map<
            string,
            {
              isHeadshot: boolean;
              hitPart: 'head' | 'body' | 'limb' | 'heavy' | 'explosion';
              distance: number;
              hitDirX: number;
              wasUndetected: boolean;
            }
          >()
        : null;

      // Loop 1..pellets (1 for standard guns, 8 for Shotgun with realistic buckshot cone)
      const pelletCount = Math.max(1, spec.pellets);
      const rightBasis = _vecC.crossVectors(_vecB, THREE.Object3D.DEFAULT_UP).normalize();
      const upBasis = _vecD.crossVectors(rightBasis, _vecB).normalize();
      const dynamicSpread = this.aiming
        ? eff.spreadAds * 0.25
        : eff.spreadBase * (this.sprinting ? 1.5 : this.crouching ? 0.72 : this.prone ? 0.55 : 1.0);

      for (let pIdx = 0; pIdx < pelletCount; pIdx++) {
        _shotDir.copy(_vecB);
        if (pIdx === 0 && dynamicSpread > 0.001) {
          const ang = Math.random() * Math.PI * 2;
          const rad = Math.random() * dynamicSpread * 0.45;
          _shotDir
            .addScaledVector(rightBasis, Math.cos(ang) * rad)
            .addScaledVector(upBasis, Math.sin(ang) * rad)
            .normalize();
        } else if (pIdx > 0 && spec.pelletSpread > 0) {
          const ang = Math.random() * Math.PI * 2;
          const rad = (0.25 + Math.random() * 0.75) * spec.pelletSpread;
          _shotDir
            .addScaledVector(rightBasis, Math.cos(ang) * rad)
            .addScaledVector(upBasis, Math.sin(ang) * rad)
            .normalize();
        }

        this.raycaster.set(_muzzleWorld, _shotDir);
        this.raycaster.far = 220;
        const muzzleHits = this.raycaster.intersectObjects(this.aimRayTargets, false);
        const muzzleHit = muzzleHits.length > 0 ? muzzleHits[0] : null;
        const muzzleEnemyId = muzzleHit?.object.userData?.enemyId as string | undefined;

        const barrelBlockedByObstacle = Boolean(
          muzzleHit &&
            !muzzleEnemyId &&
            muzzleHit.distance < 1.35 &&
            muzzleHit.distance < Math.max(0.2, baseAimDist - 0.18)
        );

        let pelletEndX = _muzzleWorld.x + _shotDir.x * 110;
        let pelletEndY = _muzzleWorld.y + _shotDir.y * 110;
        let pelletEndZ = _muzzleWorld.z + _shotDir.z * 110;

        let resolvedEnemy: EnemyUnit | undefined;
        let resolvedHead = false;
        let resolvedHitPart: 'head' | 'body' | 'limb' = 'body';
        let resolvedHitDist = baseAimDist;

        if (pIdx === 0 && barrelBlockedByObstacle && muzzleHit) {
          pelletEndX = muzzleHit.point.x;
          pelletEndY = muzzleHit.point.y;
          pelletEndZ = muzzleHit.point.z;
          if (muzzleHit.face) {
            _hitNormal.copy(muzzleHit.face.normal).transformDirection(muzzleHit.object.matrixWorld).normalize();
          } else {
            _hitNormal.set(0, 1, 0);
          }
          const surface = (muzzleHit.object.userData?.surfaceType as SurfaceType) || 'concrete';
          this.spawnSurfaceImpact(muzzleHit.point, _hitNormal, surface, muzzleHit.distance);
        } else if (pIdx === 0 && centerEnemyUnit && centerEnemyUnit.state !== 'DEAD') {
          resolvedEnemy = centerEnemyUnit;
          resolvedHitPart = centerHitPart ?? 'body';
          resolvedHead = resolvedHitPart === 'head';
          resolvedHitDist = centerHit ? centerHit.distance : baseAimDist;
          pelletEndX = _aimEndPoint.x;
          pelletEndY = _aimEndPoint.y;
          pelletEndZ = _aimEndPoint.z;
        } else if (muzzleHit && muzzleEnemyId) {
          const unit = this.enemyMap.get(muzzleEnemyId);
          if (unit && unit.state !== 'DEAD') {
            resolvedEnemy = unit;
            const mPart = muzzleHit.object.userData?.hitPart as 'head' | 'body' | 'limb' | undefined;
            resolvedHitPart = mPart ?? 'body';
            resolvedHead = resolvedHitPart === 'head';
            resolvedHitDist = muzzleHit.distance;
            pelletEndX = muzzleHit.point.x;
            pelletEndY = muzzleHit.point.y;
            pelletEndZ = muzzleHit.point.z;
          }
        } else if (muzzleHit) {
          pelletEndX = muzzleHit.point.x;
          pelletEndY = muzzleHit.point.y;
          pelletEndZ = muzzleHit.point.z;
          if (pIdx % 2 === 0) {
            if (muzzleHit.face) {
              _hitNormal.copy(muzzleHit.face.normal).transformDirection(muzzleHit.object.matrixWorld).normalize();
            } else {
              _hitNormal.set(0, 1, 0);
            }
            const surface = (muzzleHit.object.userData?.surfaceType as SurfaceType) || 'concrete';
            this.spawnSurfaceImpact(muzzleHit.point, _hitNormal, surface, muzzleHit.distance);
          }
        } else if (pIdx === 0 && centerHit && !centerEnemyId) {
          pelletEndX = centerHit.point.x;
          pelletEndY = centerHit.point.y;
          pelletEndZ = centerHit.point.z;
        }

        if (resolvedEnemy) {
          anyEnemyHit = true;
          if (resolvedHead) anyHeadshot = true;
          lastHitDist = resolvedHitDist;

          const enemyRightX = -Math.cos(resolvedEnemy.yaw);
          const enemyRightZ = Math.sin(resolvedEnemy.yaw);
          const offsetX = pelletEndX - resolvedEnemy.position.x;
          const offsetZ = pelletEndZ - resolvedEnemy.position.z;
          const lateralDot = offsetX * enemyRightX + offsetZ * enemyRightZ;
          const hitDirX = THREE.MathUtils.clamp(lateralDot * 3.8, -1, 1);

          if (!this.isMultiplayer) {
            const wasUndetected =
              (resolvedEnemy.state === 'IDLE' || resolvedEnemy.state === 'PATROL') &&
              !resolvedEnemy.detectedPlayer &&
              !this.alertedEnemyIds.has(resolvedEnemy.id);
            // Distance damage falloff
            let falloff = 1.0;
            if (resolvedHitDist > spec.falloffStart) {
              const tFalloff = THREE.MathUtils.clamp(
                (resolvedHitDist - spec.falloffStart) / Math.max(1, spec.falloffEnd - spec.falloffStart),
                0,
                1
              );
              falloff = THREE.MathUtils.lerp(1.0, spec.minDamageRatio, tFalloff);
            }

            const partMult =
              resolvedHitPart === 'head'
                ? spec.headshotMultiplier
                : resolvedHitPart === 'limb'
                  ? 0.78
                  : 1.0;
            const dmg = spec.damage * falloff * partMult;
            const prevHp = resolvedEnemy.health;
            resolvedEnemy.health = Math.max(0, resolvedEnemy.health - dmg);
            const actualDealt = Math.max(0, prevHp - resolvedEnemy.health);
            this.localDamageDealt += Math.round(actualDealt);
            this.scoreManager.recordEnemyDamage(resolvedEnemy.id, 'player_1', actualDealt);
            this.playerRecentDamageDealt = Math.min(100, this.playerRecentDamageDealt + dmg * 0.6);
            if (resolvedEnemy.state !== 'DEAD') {
              const isHeavyHit = resolvedHead || spec.id === 'dmr' || spec.id === 'shotgun';
              notifyEnemyDamaged(resolvedEnemy, 'player_1', dmg, this.playerPos, isHeavyHit);
            }
            if (resolvedEnemy.health <= 0 && resolvedEnemy.state !== 'DEAD') {
              this.handleEnemyKilled(resolvedEnemy, resolvedHead, true, {
                isSilent: eff.suppressed,
                isUndetected: wasUndetected,
                distance: resolvedHitDist,
                weaponId: this.activeWeapon,
              });
            }
          } else if (mpShotHitMap) {
            const wasUndetected =
              (resolvedEnemy.state === 'IDLE' || resolvedEnemy.state === 'PATROL') &&
              !resolvedEnemy.detectedPlayer &&
              !this.alertedEnemyIds.has(resolvedEnemy.id);
            const prev = mpShotHitMap.get(resolvedEnemy.id);
            const hitReactionPart: 'head' | 'body' | 'limb' | 'heavy' =
              resolvedHead || resolvedHitPart === 'head'
                ? 'head'
                : resolvedHitPart === 'limb'
                  ? 'limb'
                  : spec.id === 'dmr' || spec.id === 'shotgun'
                    ? 'heavy'
                    : 'body';
            const nextPart: 'head' | 'body' | 'limb' | 'heavy' | 'explosion' =
              prev?.hitPart === 'head' || hitReactionPart === 'head'
                ? 'head'
                : prev?.hitPart === 'heavy' || hitReactionPart === 'heavy'
                  ? 'heavy'
                  : prev?.hitPart === 'body' || hitReactionPart === 'body'
                    ? 'body'
                    : 'limb';
            mpShotHitMap.set(resolvedEnemy.id, {
              isHeadshot: Boolean(prev?.isHeadshot || resolvedHead),
              hitPart: nextPart,
              distance: prev ? Math.min(prev.distance, resolvedHitDist) : resolvedHitDist,
              hitDirX,
              wasUndetected: prev ? prev.wasUndetected : wasUndetected,
            });
          }

          resolvedEnemy.hitPart = resolvedHead
            ? 'head'
            : resolvedHitPart === 'limb'
              ? 'limb'
              : spec.id === 'dmr' || spec.id === 'shotgun'
                ? 'heavy'
                : 'body';
          resolvedEnemy.hitDirX = hitDirX;
          resolvedEnemy.hitStagger = resolvedHead
            ? 1.0
            : spec.id === 'dmr' || spec.id === 'shotgun'
              ? 0.92
              : resolvedHitPart === 'limb'
                ? 0.54
                : 0.65;

          this.lastDamagedEnemyId = resolvedEnemy.id;
          this.lastDamagedTimer = 1.6;
          if (pIdx === 0 || pIdx === pelletCount - 1) {
            this.spawnFleshHit(_vecA.set(pelletEndX, pelletEndY, pelletEndZ), _shotDir);
          }

          emitImmediate = true;
        }

        if (pIdx === 0) {
          lastTracerEndX = pelletEndX;
          lastTracerEndY = pelletEndY;
          lastTracerEndZ = pelletEndZ;
        }
        if (pIdx < 3) {
          this.spawnTracer(_muzzleWorld, _vecA.set(pelletEndX, pelletEndY, pelletEndZ), 0xd8ccb4);
        }
      }

      if (this.isMultiplayer) {
        const fireId = this.mpClient?.nextOperationId('fire');
        this.mpClient?.sendPlayerFire(
          this.activeWeapon,
          eff.suppressed,
          { x: _muzzleWorld.x, y: _muzzleWorld.y, z: _muzzleWorld.z },
          { x: lastTracerEndX, y: lastTracerEndY, z: lastTracerEndZ },
          fireId
        );
        if (mpShotHitMap && mpShotHitMap.size > 0) {
          const shotId = this.mpClient?.nextOperationId('shot');
          for (const [eid, info] of mpShotHitMap.entries()) {
            this.mpClient?.sendEnemyHit(
              eid,
              this.activeWeapon,
              info.isHeadshot,
              info.distance,
              info.hitDirX,
              eff.suppressed,
              info.wasUndetected,
              info.hitPart,
              shotId
            );
          }
        }
      }

      if (anyEnemyHit) {
        this.shotsHit++;
        this.hitMarkerAlpha = 1.0;
        this.hitHeadshot = anyHeadshot;
        this.audio.playHitMarker(anyHeadshot);
        this.audio.playBulletImpact('flesh', lastHitDist);
      }
    } catch {
      // Isolate isolated bullet/FX error so gameplay never freezes
    }

    if (this.settings.gameplay.autoReload && rt.mag === 0 && rt.reserve > 0) {
      this.triggerReload();
    }
    if (emitImmediate) {
      this.hudThrottle = 0;
      this.emitHud();
    }
  }

  private spawnTracer(start: THREE.Vector3, end: THREE.Vector3, colorHex: number) {
    if (this.tracers.length === 0) return;
    let slot: TracerFX | undefined;
    for (let i = 0; i < this.tracers.length; i++) {
      if (!this.tracers[i].active) {
        slot = this.tracers[i];
        break;
      }
    }
    if (!slot) {
      slot = this.tracers[this.tracerCursor % this.tracers.length];
      this.tracerCursor++;
    }
    slot.positions[0] = start.x;
    slot.positions[1] = start.y;
    slot.positions[2] = start.z;
    slot.positions[3] = end.x;
    slot.positions[4] = end.y;
    slot.positions[5] = end.z;
    slot.posAttr.needsUpdate = true;
    slot.mesh.geometry.computeBoundingSphere();

    const baseOpacity = colorHex === 0xff8a65 ? 0.42 : 0.25;
    slot.mat.color.setHex(colorHex);
    slot.mat.opacity = baseOpacity;
    slot.baseOpacity = baseOpacity;
    slot.life = 0.045;
    slot.maxLife = 0.045;
    slot.active = true;
    slot.mesh.visible = true;
  }

  private allocParticle(kind: ImpactKind): ImpactFX | null {
    let fallback: ImpactFX | null = null;
    let minLife = Infinity;
    for (let i = 0; i < this.impacts.length; i++) {
      const imp = this.impacts[i];
      if (imp.kind !== kind) continue;
      if (!imp.active) return imp;
      if (imp.life < minLife) {
        minLife = imp.life;
        fallback = imp;
      }
    }
    return fallback;
  }

  private getFxCountFactor(): number {
    const fx = this.settings.gameplay.effectsQuality;
    if (fx === 'low') return 0.35;
    if (fx === 'medium') return 0.65;
    return 1.0;
  }

  private spawnMuzzleSmoke(muzzlePos: THREE.Vector3, shotDir: THREE.Vector3) {
    const count = this.settings.gameplay.effectsQuality === 'low' ? 1 : 2;
    for (let i = 0; i < count; i++) {
      const imp = this.allocParticle('smoke');
      if (!imp) return;
      const scale = 0.65 + i * 0.28;
      imp.mat.color.setHex(0xa4aab0);
      imp.mat.opacity = 0.24;
      imp.mesh.position.copy(muzzlePos).addScaledVector(shotDir, 0.06 + i * 0.05);
      imp.mesh.rotation.set(0, 0, 0);
      imp.mesh.scale.setScalar(scale);
      imp.vel
        .copy(shotDir)
        .multiplyScalar(1.35 + i * 0.5)
        .add(_vecD.set((Math.random() - 0.5) * 0.35, 0.42 + Math.random() * 0.28, (Math.random() - 0.5) * 0.35));
      imp.life = 0.42;
      imp.maxLife = 0.42;
      imp.gravity = -0.35;
      imp.growSpeed = 2.2;
      imp.baseScale = scale;
      imp.baseOpacity = 0.24;
      imp.active = true;
      imp.mesh.visible = true;
    }
  }

  private spawnFleshHit(point: THREE.Vector3, rayDir: THREE.Vector3) {
    const count = Math.max(1, Math.round(3 * this.getFxCountFactor()));
    for (let i = 0; i < count; i++) {
      const imp = this.allocParticle('box');
      if (!imp) return;
      imp.mat.color.setHex(0x6e1515);
      imp.mat.opacity = 0.84;
      imp.mesh.position.copy(point);
      imp.mesh.rotation.set(0, 0, 0);
      imp.mesh.scale.setScalar(0.62);
      imp.vel
        .copy(rayDir)
        .multiplyScalar(-0.8 - Math.random() * 0.8)
        .add(_vecD.set((Math.random() - 0.5) * 1.4, 0.5 + Math.random() * 1.0, (Math.random() - 0.5) * 1.4));
      imp.life = 0.22;
      imp.maxLife = 0.22;
      imp.gravity = 9.8;
      imp.growSpeed = 0;
      imp.baseScale = 0.62;
      imp.baseOpacity = 0.84;
      imp.active = true;
      imp.mesh.visible = true;
    }
  }

  private spawnImpactMark(point: THREE.Vector3, normal: THREE.Vector3, scale: number) {
    if (this.impactMarks.length === 0) return;
    const mark = this.impactMarks[this.impactMarkCursor % this.impactMarks.length];
    this.impactMarkCursor++;
    mark.visible = true;
    mark.position.copy(point).addScaledVector(normal, 0.012);
    _quatTmp.setFromUnitVectors(_upZ, normal);
    mark.quaternion.copy(_quatTmp);
    mark.scale.setScalar(scale * (0.85 + Math.random() * 0.3));
  }

  private spawnShellCasing(muzzlePos: THREE.Vector3, shooterYaw: number, isShotgun: boolean) {
    if (this.casings.length === 0 || this.settings.gameplay.effectsQuality === 'low') return;
    let slot: ShellCasingFX | undefined;
    for (let i = 0; i < this.casings.length; i++) {
      if (!this.casings[i].active) {
        slot = this.casings[i];
        break;
      }
    }
    if (!slot) {
      slot = this.casings[this.casingCursor % this.casings.length];
      this.casingCursor++;
    }
    const rightX = -Math.cos(shooterYaw);
    const rightZ = Math.sin(shooterYaw);
    const backX = -Math.sin(shooterYaw);
    const backZ = -Math.cos(shooterYaw);

    slot.mesh.material = isShotgun ? this.fxCasingShellMat : this.fxCasingBrassMat;
    slot.mesh.position.set(
      muzzlePos.x + backX * 0.35 + rightX * 0.06,
      muzzlePos.y - 0.04,
      muzzlePos.z + backZ * 0.35 + rightZ * 0.06
    );
    slot.mesh.rotation.set(Math.random() * Math.PI, shooterYaw, Math.random() * Math.PI);
    slot.mesh.scale.setScalar(isShotgun ? 1.45 : 1.0);
    slot.vel.set(
      rightX * (1.8 + Math.random() * 0.9) + (Math.random() - 0.5) * 0.4,
      1.6 + Math.random() * 0.7,
      rightZ * (1.8 + Math.random() * 0.9) + (Math.random() - 0.5) * 0.4
    );
    slot.rotVel.set(12 + Math.random() * 14, 10 + Math.random() * 10, 14 + Math.random() * 12);
    slot.floorY = this.floorHeightAt(slot.mesh.position.x, slot.mesh.position.z, slot.mesh.position.y) + 0.015;
    slot.life = 0.72;
    slot.active = true;
    slot.mesh.visible = true;
  }

  private spawnLootPickupEffect(pos: THREE.Vector3, colorHex = 0x38bdf8) {
    if (this.pickupBursts.length === 0) return;
    let slot: PickupBurstFX | undefined;
    for (let i = 0; i < this.pickupBursts.length; i++) {
      if (!this.pickupBursts[i].active) {
        slot = this.pickupBursts[i];
        break;
      }
    }
    if (!slot) {
      slot = this.pickupBursts[this.pickupBurstCursor % this.pickupBursts.length];
      this.pickupBurstCursor++;
    }
    slot.mat.color.setHex(colorHex);
    slot.mat.opacity = 0.85;
    slot.baseY = pos.y + 0.08;
    slot.mesh.position.set(pos.x, slot.baseY, pos.z);
    slot.mesh.scale.setScalar(0.5);
    slot.life = 0.36;
    slot.maxLife = 0.36;
    slot.active = true;
    slot.mesh.visible = true;
  }

  private spawnAlertPulse(pos: THREE.Vector3, hostile: boolean) {
    if (this.alertPulses.length === 0) return;
    let slot: AlertPulseFX | undefined;
    for (let i = 0; i < this.alertPulses.length; i++) {
      if (!this.alertPulses[i].active) {
        slot = this.alertPulses[i];
        break;
      }
    }
    if (!slot) {
      slot = this.alertPulses[this.alertPulseCursor % this.alertPulses.length];
      this.alertPulseCursor++;
    }
    slot.mat.color.setHex(hostile ? 0xef4444 : 0xf59e0b);
    slot.mat.opacity = 0.82;
    slot.mesh.position.set(pos.x, pos.y + 2.08, pos.z);
    slot.mesh.scale.setScalar(0.45);
    slot.life = 0.45;
    slot.maxLife = 0.45;
    slot.active = true;
    slot.mesh.visible = true;
  }

  private spawnSurfaceImpact(point: THREE.Vector3, normal: THREE.Vector3, surface: SurfaceType, distance: number) {
    this.audio.playBulletImpact(surface, distance);
    const fxScale = this.getFxCountFactor();

    if (surface === 'metal') {
      this.spawnImpactMark(point, normal, 0.72);
      const count = Math.max(1, Math.round(4 * fxScale));
      for (let i = 0; i < count; i++) {
        const imp = this.allocParticle('box');
        if (!imp) break;
        imp.mat.color.setHex(i % 2 === 0 ? 0xffd078 : 0xff9a3c);
        imp.mat.opacity = 0.92;
        imp.mesh.position.copy(point);
        imp.mesh.rotation.set(0, 0, 0);
        imp.mesh.scale.set(0.32, 0.32, 0.85);
        imp.vel
          .copy(normal)
          .multiplyScalar(3.4 + Math.random() * 3.8)
          .add(_vecD.set((Math.random() - 0.5) * 4.2, Math.random() * 2.8, (Math.random() - 0.5) * 4.2));
        imp.life = 0.17;
        imp.maxLife = 0.17;
        imp.gravity = 11.0;
        imp.growSpeed = -1.5;
        imp.baseScale = 0.42;
        imp.baseOpacity = 0.92;
        imp.active = true;
        imp.mesh.visible = true;
      }
    } else if (surface === 'wood') {
      this.spawnImpactMark(point, normal, 0.9);
      const count = Math.max(1, Math.round(4 * fxScale));
      for (let i = 0; i < count; i++) {
        const imp = this.allocParticle('splinter');
        if (!imp) break;
        imp.mat.color.setHex(i % 2 === 0 ? 0x8f663e : 0x6b4a2b);
        imp.mat.opacity = 0.88;
        imp.mesh.position.copy(point);
        imp.mesh.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
        imp.mesh.scale.setScalar(0.8);
        imp.vel
          .copy(normal)
          .multiplyScalar(1.6 + Math.random() * 2.1)
          .add(_vecD.set((Math.random() - 0.5) * 2.4, 0.8 + Math.random() * 1.4, (Math.random() - 0.5) * 2.4));
        imp.life = 0.28;
        imp.maxLife = 0.28;
        imp.gravity = 9.8;
        imp.growSpeed = 0;
        imp.baseScale = 0.8;
        imp.baseOpacity = 0.88;
        imp.active = true;
        imp.mesh.visible = true;
      }
    } else if (surface === 'ground') {
      const count = Math.max(1, Math.round(3 * fxScale));
      for (let i = 0; i < count; i++) {
        const imp = this.allocParticle('smoke');
        if (!imp) break;
        imp.mat.color.setHex(0x857860);
        imp.mat.opacity = 0.44;
        imp.mesh.position.copy(point);
        imp.mesh.rotation.set(0, 0, 0);
        imp.mesh.scale.setScalar(0.8);
        imp.vel
          .copy(normal)
          .multiplyScalar(0.9 + Math.random() * 0.9)
          .add(_vecD.set((Math.random() - 0.5) * 1.1, 0.65 + Math.random() * 0.8, (Math.random() - 0.5) * 1.1));
        imp.life = 0.40;
        imp.maxLife = 0.40;
        imp.gravity = 0.6;
        imp.growSpeed = 2.6;
        imp.baseScale = 0.8;
        imp.baseOpacity = 0.44;
        imp.active = true;
        imp.mesh.visible = true;
      }
    } else {
      // Concrete: crisp crater mark + pale dust puff + grit chips
      this.spawnImpactMark(point, normal, 1.0);
      const count = Math.max(1, Math.round(3 * fxScale));
      for (let i = 0; i < count; i++) {
        const imp = this.allocParticle('smoke');
        if (!imp) break;
        imp.mat.color.setHex(0xc2bcb0);
        imp.mat.opacity = 0.42;
        imp.mesh.position.copy(point);
        imp.mesh.rotation.set(0, 0, 0);
        imp.mesh.scale.setScalar(0.7);
        imp.vel
          .copy(normal)
          .multiplyScalar(0.75 + Math.random() * 0.8)
          .add(_vecD.set((Math.random() - 0.5) * 1.0, 0.35 + Math.random() * 0.5, (Math.random() - 0.5) * 1.0));
        imp.life = 0.36;
        imp.maxLife = 0.36;
        imp.gravity = 0.4;
        imp.growSpeed = 2.4;
        imp.baseScale = 0.7;
        imp.baseOpacity = 0.42;
        imp.active = true;
        imp.mesh.visible = true;
      }
      for (let i = 0; i < count; i++) {
        const imp = this.allocParticle('box');
        if (!imp) break;
        imp.mat.color.setHex(0x868178);
        imp.mat.opacity = 0.88;
        imp.mesh.position.copy(point);
        imp.mesh.rotation.set(0, 0, 0);
        imp.mesh.scale.setScalar(0.55);
        imp.vel
          .copy(normal)
          .multiplyScalar(1.8 + Math.random() * 2.0)
          .add(_vecD.set((Math.random() - 0.5) * 2.2, Math.random() * 1.8, (Math.random() - 0.5) * 2.2));
        imp.life = 0.24;
        imp.maxLife = 0.24;
        imp.gravity = 9.8;
        imp.growSpeed = 0;
        imp.baseScale = 0.55;
        imp.baseOpacity = 0.88;
        imp.active = true;
        imp.mesh.visible = true;
      }
    }
  }

  private computeDesiredCamera(outPos: THREE.Vector3, outLook: THREE.Vector3, snapDistance = false, delta = 0.016) {
    const crouchVal = snapDistance ? (this.crouching ? 1 : 0) : this.crouchBlend;
    const proneVal = snapDistance ? (this.prone ? 1 : 0) : this.proneBlend;
    const stanceDrop = crouchVal * 0.40 + proneVal * 0.94;
    const ads = snapDistance ? (this.aiming ? 1 : 0) : this.adsBlend;
    // Smooth transition from standard over-the-shoulder view to tight shoulder precision aim
    const maxDist = THREE.MathUtils.lerp(2.75, 1.48, ads);
    const shoulderRight = THREE.MathUtils.lerp(0.56, 0.36, ads);
    const camHeight = THREE.MathUtils.lerp(1.64, 1.54, ads) - stanceDrop;

    // Forward vector from camera yaw & pitch
    const cosP = Math.cos(this.cameraPitch);
    const sinP = Math.sin(this.cameraPitch);
    const fx = Math.sin(this.cameraYaw) * cosP;
    const fy = sinP;
    const fz = Math.cos(this.cameraYaw) * cosP;

    // Right vector in XZ plane
    const rx = -Math.cos(this.cameraYaw);
    const rz = Math.sin(this.cameraYaw);

    const basePos = snapDistance ? this.playerPos : this.camFollowPos;
    const pivotY = basePos.y + camHeight;

    // Verify shoulder offset doesn't poke into solid walls on the player's right
    let safeShoulder = shoulderRight;
    const shoulderHitDist = this.raycastNearbyStaticColliders(
      basePos.x,
      pivotY,
      basePos.z,
      rx,
      0,
      rz,
      shoulderRight + 0.25
    );
    if (shoulderHitDist !== null) {
      safeShoulder = Math.max(0.18, shoulderHitDist - 0.24);
    }

    if (snapDistance) {
      this.safeShoulderSmooth = safeShoulder;
    } else {
      this.safeShoulderSmooth = THREE.MathUtils.damp(this.safeShoulderSmooth, safeShoulder, 20, delta);
    }

    const anchorX = basePos.x + rx * this.safeShoulderSmooth;
    const anchorY = pivotY;
    const anchorZ = basePos.z + rz * this.safeShoulderSmooth;

    // Spatial AABB raycast from safe shoulder anchor toward desired camera boom (zero full-world mesh traversal)
    _vecA.set(anchorX, anchorY, anchorZ);
    _vecB.set(-fx, -fy, -fz).normalize();
    const wallHitDist = this.raycastNearbyStaticColliders(
      anchorX,
      anchorY,
      anchorZ,
      _vecB.x,
      _vecB.y,
      _vecB.z,
      maxDist + 0.28
    );

    let targetDist = maxDist;
    if (wallHitDist !== null) {
      targetDist = Math.min(targetDist, Math.max(0.45, wallHitDist - 0.24));
    }

    // Fast pull-in when blocked by a wall; smooth glide-out when clear
    if (snapDistance) {
      this.camDistCurrent = targetDist;
    } else {
      const distLambda = targetDist < this.camDistCurrent ? 34 : 10;
      this.camDistCurrent = THREE.MathUtils.damp(this.camDistCurrent, targetDist, distLambda, delta);
    }

    outPos.set(
      anchorX - fx * this.camDistCurrent,
      anchorY - fy * this.camDistCurrent,
      anchorZ - fz * this.camDistCurrent
    );

    // Prevent camera from sinking beneath terrain or bunker floor (slope-aware clearance when prone)
    const minCamClearance = proneVal > 0.4 ? 0.34 : 0.38;
    const groundAtCam = this.floorHeightAt(outPos.x, outPos.z, basePos.y);
    if (outPos.y < groundAtCam + minCamClearance && Math.abs(groundAtCam - basePos.y) < 3.5) {
      outPos.y = groundAtCam + minCamClearance;
      if (proneVal > 0.3 && outPos.y > anchorY + 0.08) {
        const hx = outPos.x - anchorX;
        const hz = outPos.z - anchorZ;
        if (Math.hypot(hx, hz) > 0.75) {
          const pullScale = Math.max(0.55, 1 - (outPos.y - (anchorY + 0.08)) * 0.45);
          outPos.x = anchorX + hx * pullScale;
          outPos.z = anchorZ + hz * pullScale;
        }
      }
    }

    // Extra safety push-out against solid AABB colliders (spatial grid lookup)
    const camPad = 0.28;
    const nearbyCamCols = this.queryNearbyColliders(outPos.x, outPos.z, 0.55);
    for (const box of nearbyCamCols) {
      if (box.tag === 'fence') continue;
      if (outPos.y < box.minY - camPad || outPos.y > box.maxY + camPad) continue;
      if (
        outPos.x > box.minX - camPad &&
        outPos.x < box.maxX + camPad &&
        outPos.z > box.minZ - camPad &&
        outPos.z < box.maxZ + camPad
      ) {
        // Pull camera slightly closer along boom until outside collider
        _vecC.subVectors(outPos, _vecA);
        const curLen = _vecC.length();
        if (curLen > 0.5) {
          outPos.copy(_vecA).addScaledVector(_vecC.normalize(), Math.max(0.45, curLen - 0.32));
        }
      }
    }

    outLook.set(anchorX + fx * 22, anchorY + fy * 22, anchorZ + fz * 22);
  }

  private logSubsystemError(name: string, err: unknown) {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const last = this.subsystemErrorLogAt.get(name) ?? -Infinity;
    if (now - last >= 2500) {
      this.subsystemErrorLogAt.set(name, now);
      console.error(`TacticalEngine [${name}] recovered from error:`, err);
    }
  }

  private runSubsystem(name: string, fn: () => void) {
    try {
      fn();
    } catch (err) {
      this.logSubsystemError(name, err);
    }
  }

  private ensureFinitePlayerState() {
    if (
      Number.isFinite(this.playerPos.x) &&
      Number.isFinite(this.playerPos.y) &&
      Number.isFinite(this.playerPos.z)
    ) {
      this.lastValidPlayerPos.copy(this.playerPos);
    } else {
      this.playerPos.copy(this.lastValidPlayerPos);
      this.verticalVel = 0;
      this.currentMoveSpeed = 0;
      this.smoothInputX = 0;
      this.smoothInputY = 0;
    }

    if (!Number.isFinite(this.playerYaw)) this.playerYaw = 0;
    if (!Number.isFinite(this.prevPlayerYaw)) this.prevPlayerYaw = this.playerYaw;
    if (!Number.isFinite(this.targetCameraYaw)) {
      this.targetCameraYaw = Number.isFinite(this.cameraYaw) ? this.cameraYaw : Math.PI;
    }
    if (!Number.isFinite(this.targetCameraPitch)) {
      this.targetCameraPitch = Number.isFinite(this.cameraPitch) ? this.cameraPitch : -0.1;
    }
    if (!Number.isFinite(this.cameraYaw)) this.cameraYaw = this.targetCameraYaw;
    if (!Number.isFinite(this.cameraPitch)) this.cameraPitch = this.targetCameraPitch;
    if (!Number.isFinite(this.smoothInputX)) this.smoothInputX = 0;
    if (!Number.isFinite(this.smoothInputY)) this.smoothInputY = 0;
    if (!Number.isFinite(this.currentMoveSpeed)) this.currentMoveSpeed = 0;
    if (!Number.isFinite(this.verticalVel)) this.verticalVel = 0;
    if (!Number.isFinite(this.stepTimer)) this.stepTimer = 0;
    if (!Number.isFinite(this.adsBlend)) this.adsBlend = 0;
    if (!Number.isFinite(this.crouchBlend)) this.crouchBlend = 0;
    if (!Number.isFinite(this.proneBlend)) this.proneBlend = 0;
    if (!Number.isFinite(this.holsterBlend)) this.holsterBlend = 0;
    if (!Number.isFinite(this.currentFov) || this.currentFov < 20 || this.currentFov > 120) {
      this.currentFov = 56;
    }
    if (!Number.isFinite(this.elapsed)) this.elapsed = 0;
    if (!Number.isFinite(this.safeShoulderSmooth)) this.safeShoulderSmooth = 0.6;
    if (!Number.isFinite(this.camDistCurrent)) this.camDistCurrent = 2.75;
    if (!Number.isFinite(this.aimTargetPitch)) this.aimTargetPitch = 0;
    if (!Number.isFinite(this.aimYawOffset)) this.aimYawOffset = 0;
    if (!Number.isFinite(this.playerHeadYaw)) this.playerHeadYaw = 0;
    if (!Number.isFinite(this.turnRate)) this.turnRate = 0;

    if (
      !Number.isFinite(this.camFollowPos.x) ||
      !Number.isFinite(this.camFollowPos.y) ||
      !Number.isFinite(this.camFollowPos.z)
    ) {
      this.camFollowPos.copy(this.playerPos);
    }
    if (
      !Number.isFinite(this.smoothAimPoint.x) ||
      !Number.isFinite(this.smoothAimPoint.y) ||
      !Number.isFinite(this.smoothAimPoint.z)
    ) {
      this.hasSmoothAim = false;
      this.smoothAimPoint.set(this.playerPos.x, this.playerPos.y + 1.4, this.playerPos.z - 25);
    }
    if (
      !Number.isFinite(this.lastAimTarget.x) ||
      !Number.isFinite(this.lastAimTarget.y) ||
      !Number.isFinite(this.lastAimTarget.z)
    ) {
      this.lastAimTarget.copy(this.smoothAimPoint);
    }
  }

  private tick = () => {
    if (this.disposed) return;

    const rawNow = performance.now();
    const frameStartMs = Number.isFinite(rawNow) ? rawNow : Date.now();
    // Respect user 30 FPS / 60 FPS frame pacing setting cleanly on GPU devices
    if (!this.isSoftwareGl && this.settings.gameplay.targetFps === 30) {
      if (frameStartMs - this.lastRenderTime < 31.5) {
        this.frameId = requestAnimationFrame(this.tick);
        return;
      }
      this.lastRenderTime = frameStartMs;
    }

    const rawDelta = (frameStartMs - this.lastTime) / 1000;
    const delta = Number.isFinite(rawDelta) ? Math.min(0.05, Math.max(0.001, rawDelta)) : 0.016;
    this.lastTime = frameStartMs;
    this.frameCounter++;
    if (this.phase === 'playing' && !this.inventoryPaused && !this.resultTransitionOutcome) {
      if (this.isMultiplayer && this.mpClockStartedAt > 0) {
        this.elapsed = Math.max(this.elapsed, (frameStartMs - this.mpClockStartedAt) / 1000);
      } else {
        this.elapsed += delta;
      }
    }

    let updateMs = 0;
    let renderMs = 0;
    if (!this.isRestarting) {
      if (!this.inventoryPaused) {
        const u0 = performance.now();
        try {
          this.update(delta);
        } catch (err) {
          this.logSubsystemError('update', err);
          this.ensureFinitePlayerState();
        }
        updateMs = Math.max(0, performance.now() - u0);
      }

      const r0 = performance.now();
      try {
        const gl = this.renderer.getContext?.();
        if (!gl || !gl.isContextLost()) {
          this.renderer.render(this.scene, this.camera);
        }
      } catch (err) {
        this.logSubsystemError('render', err);
      }
      renderMs = Math.max(0, performance.now() - r0);
    }

    try {
      const frameMs = Math.max(0.1, performance.now() - frameStartMs);
      const renderInfo = this.renderer.info.render;
      let activeProjCount = 0;
      for (let i = 0; i < this.tracers.length; i++) {
        if (this.tracers[i].active) activeProjCount++;
      }
      let pooledActive = activeProjCount;
      for (let i = 0; i < this.impacts.length; i++) {
        if (this.impacts[i].active) pooledActive++;
      }
      for (let i = 0; i < this.impactMarks.length; i++) {
        if (this.impactMarks[i].visible) pooledActive++;
      }
      for (let i = 0; i < this.casings.length; i++) {
        if (this.casings[i].active) pooledActive++;
      }
      for (let i = 0; i < this.pickupBursts.length; i++) {
        if (this.pickupBursts[i].active) pooledActive++;
      }
      for (let i = 0; i < this.alertPulses.length; i++) {
        if (this.alertPulses[i].active) pooledActive++;
      }
      const pooledTotal =
        this.tracers.length +
        this.impacts.length +
        this.impactMarks.length +
        this.casings.length +
        this.pickupBursts.length +
        this.alertPulses.length;

      const aiMs = this.inventoryPaused ? 0 : this.lastAiMs;
      const fxMs = this.inventoryPaused ? 0 : this.lastFxAndPhysicsMs;
      const physicsMs = Math.max(0, updateMs - aiMs - fxMs);

      this.perfMonitor.recordFrame({
        frameMs,
        aiMs,
        physicsMs,
        fxMs,
        thermalMs: 0,
        hudMs: 0,
        renderMs,
        activeEnemies: this.enemies.length,
        activeProjectiles: activeProjCount,
        pooledTotal,
        pooledActive,
        drawCalls: renderInfo.calls,
        triangles: renderInfo.triangles,
        isSoftwareGl: this.isSoftwareGl,
      });
    } catch {
      // Never allow telemetry errors to break frame scheduling
    }

    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private afterDraw(cb: () => void) {
    if (this.disposed) return;
    let gl: WebGL2RenderingContext | null = null;
    try {
      gl = this.renderer.getContext() as WebGL2RenderingContext;
    } catch {
      gl = null;
    }
    if (!gl || gl.isContextLost()) {
      this.frameId = window.setTimeout(cb, 120);
      return;
    }
    let sync: WebGLSync | null = null;
    try {
      sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
    } catch {
      this.frameId = window.setTimeout(cb, 32);
      return;
    }
    let attempts = 0;
    const poll = () => {
      if (this.disposed) {
        if (sync) try { gl?.deleteSync(sync); } catch {}
        return;
      }
      attempts++;
      let state: number | null = null;
      try {
        state = sync ? gl!.getSyncParameter(sync, gl!.SYNC_STATUS) : null;
      } catch {
        state = null;
      }
      if (state === gl!.UNSIGNALED && attempts < 60) {
        this.frameId = window.setTimeout(poll, 16);
      } else {
        if (sync) try { gl?.deleteSync(sync); } catch {}
        this.frameId = window.setTimeout(cb, 16);
      }
    };
    this.frameId = window.setTimeout(poll, 16);
  }

  private detectCrosshairEnemy(): EnemyUnit | null {
    if (this.phase !== 'playing') return null;

    this.camera.getWorldPosition(_vecA);
    this.camera.getWorldDirection(_vecB);
    this.crosshairCandidateMeshes.length = 0;

    const maxRangeSq = 205 * 205;
    for (const u of this.enemies) {
      if (u.state === 'DEAD' || u.removedFromScene) continue;
      _vecC.set(u.position.x - _vecA.x, u.position.y + 1.0 - _vecA.y, u.position.z - _vecA.z);
      const distSq = _vecC.lengthSq();
      if (distSq > maxRangeSq) continue;

      const proj = _vecC.x * _vecB.x + _vecC.y * _vecB.y + _vecC.z * _vecB.z;
      if (proj < 0.5 || proj > 205) continue;

      // Exact ray-to-soldier perpendicular distance check (1.55m cylinder radius around center reticle ray)
      const perpDistSq = distSq - proj * proj;
      if (perpDistSq > 2.4) continue;

      u.rig.root.updateMatrixWorld(true);
      this.crosshairCandidateMeshes.push(u.rig.headHitbox, u.rig.bodyHitbox, ...u.rig.limbHitboxes);
    }

    if (this.crosshairCandidateMeshes.length === 0) {
      return null;
    }

    this.raycaster.setFromCamera(_vec2Zero, this.camera);
    this.raycaster.far = 200;
    const enemyHits = this.raycaster.intersectObjects(this.crosshairCandidateMeshes, false);
    for (const hit of enemyHits) {
      if (hit.distance < 1.0) continue;
      const enemyId = hit.object.userData?.enemyId as string | undefined;
      if (!enemyId) continue;
      const unit = this.enemyMap.get(enemyId);
      if (!unit || unit.state === 'DEAD') continue;

      // Second-stage occlusion check only up to this hit distance (skip forest InstancedMesh if both in treeless zone)
      this.raycaster.far = hit.distance - 0.05;
      const bothInsideTreeless =
        this.isTreelessZone(_vecA.x, _vecA.z) &&
        this.isTreelessZone(unit.position.x, unit.position.z) &&
        this.compoundObstacleTargets.length > 0;
      const obsTargets = bothInsideTreeless
        ? this.compoundObstacleTargets
        : this.worldObstacleTargets;
      const obsHits = this.raycaster.intersectObjects(obsTargets, false);
      if (obsHits.length > 0) {
        return null;
      }
      return unit;
    }
    return null;
  }

  private updateEnemyVisibilityAndLod() {
    const eff = this.getEffectiveStats(this.activeWeapon);
    const isLongScope =
      this.aiming && (this.activeWeapon === 'dmr' || eff.scopeType === '4x' || eff.scopeType === 'sniper');
    const lodDist = isLongScope ? 110 : this.isSoftwareGl ? 28 : 36;
    const lodDistSq = lodDist * lodDist;
    const behindCullDistSq = this.isSoftwareGl ? 24 * 24 : 54 * 54;
    const thermalActive = this.thermal.isActive();

    for (let i = 0; i < this.enemies.length; i++) {
      const u = this.enemies[i];
      if (u.removedFromScene) continue;

      const camDx = u.position.x - this.aiCamPos.x;
      const camDy = u.position.y - this.aiCamPos.y;
      const camDz = u.position.z - this.aiCamPos.z;
      const camDistSq = camDx * camDx + camDy * camDy + camDz * camDz;

      // Frustum cull behind camera beyond shadow caster range
      let vis = true;
      if (camDistSq > behindCullDistSq) {
        const invDist = 1 / Math.sqrt(camDistSq);
        const fwdDot =
          (camDx * this.aiCamFwd.x + camDy * this.aiCamFwd.y + camDz * this.aiCamFwd.z) * invDist;
        if (fwdDot < -0.35) {
          vis = false;
        }
      }
      if (u.rig.root.visible !== vis) {
        u.rig.root.visible = vis;
      }

      const useLod = u.state !== 'DEAD' && !thermalActive && camDistSq > lodDistSq;
      setSoldierLod(u.rig, useLod);
    }
  }

  private update(delta: number) {
    this.ensureFinitePlayerState();

    this.runSubsystem('mission_transition', () => {
      if (this.goBannerTimer > 0) {
        this.goBannerTimer = Math.max(0, this.goBannerTimer - delta);
      }

      if (this.resultTransitionOutcome !== null) {
        this.resultTransitionTimer -= delta;
        if (this.resultTransitionTimer <= 0) {
          const finalOutcome = this.resultTransitionOutcome;
          this.resultTransitionOutcome = null;
          this.resultTransitionTimer = 0;
          if (!this.matchResult) {
            this.matchResult = this.buildLocalMatchResult(
              finalOutcome,
              finalOutcome === 'victory'
                ? 'All hostile forces eliminated'
                : this.failureReason || 'Operator neutralized in combat'
            );
          }
          this.phase = finalOutcome;
          if (!this.reportedMatchFinished && this.matchResult) {
            this.reportedMatchFinished = true;
            this.onMatchFinishedCallback?.({
              result: this.matchResult,
              localPlayerId: this.mpLocalPlayerId || 'player_1',
              weaponKills: { ...this.weaponKillsThisMatch },
              unlockedWeapons: Array.from(this.unlockedWeaponsSet),
              weaponAttachments: {
                pistol: [...this.weaponAttachments.pistol],
                smg: [...this.weaponAttachments.smg],
                carbine: [...this.weaponAttachments.carbine],
                shotgun: [...this.weaponAttachments.shotgun],
                dmr: [...this.weaponAttachments.dmr],
              },
              activeWeapon: this.activeWeapon,
              defaultLoadout: [...this.weaponSlots],
              preferredGrenade: this.activeGrenade,
            });
          }
          this.hudThrottle = 0;
          this.emitHud();
        }
      }

      // Fade +SCORE popups and auto-expire kill feed entries cleanly (4.5s)
      for (let i = this.scorePopups.length - 1; i >= 0; i--) {
        this.scorePopups[i].alpha -= delta * 0.52;
        if (this.scorePopups[i].alpha <= 0.02) {
          this.scorePopups.splice(i, 1);
        }
      }
      if (this.killFeed.length > 0) {
        const nowMs = performance.now();
        for (let i = this.killFeed.length - 1; i >= 0; i--) {
          if (nowMs - this.killFeed[i].createdAt > 4500) {
            this.killFeed.splice(i, 1);
          }
        }
      }
    });

    this.runSubsystem('ambient', () => {
      // Animate Compound Ambient Mechanisms (Radar dish + comms beacon + active objective ring pulse)
      this.compound.radarRotor.rotation.y += delta * 0.65;
      const beaconMat = this.compound.beaconLightMesh.material as THREE.MeshBasicMaterial;
      beaconMat.color.setHex(Math.sin(this.elapsed * 3.8) > 0.2 ? 0xff3b30 : 0x451212);

      const activeIdx = this.getActiveObjectiveIndex();
      if (activeIdx >= 0) {
        const activeObj = this.compound.objectives[activeIdx];
        const marker = this.compound.root.getObjectByName(`marker_${activeObj.id}`) as THREE.Mesh | undefined;
        if (marker && marker.visible) {
          const pulse = 0.94 + Math.sin(this.elapsed * 4.5) * 0.08;
          marker.scale.setScalar(pulse);
          (marker.material as THREE.MeshBasicMaterial).opacity = 0.52 + Math.sin(this.elapsed * 4.5) * 0.22;
        }
      }
    });

    this.runSubsystem('fx_timers', () => {
      // Cooldowns & FX fade
    this.fireTimer = Math.max(0, this.fireTimer - delta);
    this.holsterCooldown = Math.max(0, this.holsterCooldown - delta);
    this.holsterBlend = THREE.MathUtils.damp(this.holsterBlend, this.holstered ? 1 : 0, 15, delta);
    this.playerRecentDamageDealt = Math.max(0, this.playerRecentDamageDealt - delta * 8.5);
    this.dryFireCooldown = Math.max(0, this.dryFireCooldown - delta);
    this.emptyClickPromptTimer = Math.max(0, this.emptyClickPromptTimer - delta);
    this.recoil = Math.max(0, this.recoil - delta * 9.0);
    this.recoilPitchOffset = THREE.MathUtils.damp(this.recoilPitchOffset, 0, 14, delta);
    this.cameraRecoilPitch = THREE.MathUtils.damp(this.cameraRecoilPitch, 0, 16, delta);
    this.cameraRecoilYaw = THREE.MathUtils.damp(this.cameraRecoilYaw, 0, 22, delta);
    this.cameraShake = THREE.MathUtils.damp(this.cameraShake, 0, 18, delta);
    this.hitMarkerAlpha = Math.max(0, this.hitMarkerAlpha - delta * 5.0);
    this.damageFlashAlpha = Math.max(0, this.damageFlashAlpha - delta * 2.2);
    this.playerHitStagger = Math.max(0, this.playerHitStagger - delta * 3.8);
    this.flashBlindAlpha = Math.max(0, this.flashBlindAlpha - delta * 0.42);
    this.visualHealth = THREE.MathUtils.damp(this.visualHealth, this.health, 9, delta);
    if (Math.abs(this.visualHealth - this.health) < 0.08) this.visualHealth = this.health;
    this.visualArmor = THREE.MathUtils.damp(this.visualArmor, this.armor, 10, delta);
    if (Math.abs(this.visualArmor - this.armor) < 0.08) this.visualArmor = this.armor;
    for (let i = this.damageIndicators.length - 1; i >= 0; i--) {
      this.damageIndicators[i].alpha -= delta * 1.15;
      if (this.damageIndicators[i].alpha <= 0.01) {
        this.damageIndicators.splice(i, 1);
      }
    }
    if (this.pickupToastTimer > 0) {
      this.pickupToastTimer = Math.max(0, this.pickupToastTimer - delta);
      if (this.pickupToastTimer === 0) {
        this.pickupToast = null;
      }
    }
    if (this.lastDamagedTimer > 0) {
      this.lastDamagedTimer = Math.max(0, this.lastDamagedTimer - delta);
      if (this.lastDamagedTimer === 0) {
        this.lastDamagedEnemyId = null;
      }
    }

    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer -= delta;
      if (this.muzzleFlashTimer <= 0) {
        this.playerRig.muzzleFlash.visible = false;
        this.muzzlePointLight.intensity = 0;
      }
    }

    // Update Pooled Tracers, Impacts, Shell Casings, Loot Bursts & Alert Pulses (zero heap churn)
    const fxT0 = performance.now();
    for (let i = 0; i < this.tracers.length; i++) {
      const t = this.tracers[i];
      if (!t.active) continue;
      t.life -= delta;
      if (t.life <= 0) {
        t.active = false;
        t.mesh.visible = false;
      } else {
        t.mat.opacity = (t.life / t.maxLife) * t.baseOpacity;
      }
    }
    for (let i = 0; i < this.impacts.length; i++) {
      const imp = this.impacts[i];
      if (!imp.active) continue;
      imp.life -= delta;
      if (imp.life <= 0) {
        imp.active = false;
        imp.mesh.visible = false;
        continue;
      }
      imp.mesh.position.addScaledVector(imp.vel, delta);
      imp.vel.y -= imp.gravity * delta;
      const frac = imp.life / imp.maxLife;
      if (imp.growSpeed !== 0) {
        const s = Math.max(0.1, imp.baseScale + (1 - frac) * imp.growSpeed * imp.maxLife);
        imp.mesh.scale.setScalar(s);
      }
      imp.mat.opacity = frac * imp.baseOpacity;
    }
    for (let i = 0; i < this.casings.length; i++) {
      const c = this.casings[i];
      if (!c.active) continue;
      c.life -= delta;
      if (c.life <= 0) {
        c.active = false;
        c.mesh.visible = false;
        continue;
      }
      c.vel.y -= 12.8 * delta;
      c.mesh.position.addScaledVector(c.vel, delta);
      if (c.mesh.position.y <= c.floorY) {
        c.mesh.position.y = c.floorY;
        if (c.vel.y < -0.5) {
          c.vel.y = -c.vel.y * 0.42;
          c.vel.x *= 0.65;
          c.vel.z *= 0.65;
        } else {
          c.vel.set(0, 0, 0);
        }
      } else {
        c.mesh.rotation.x += c.rotVel.x * delta;
        c.mesh.rotation.z += c.rotVel.z * delta;
      }
    }
    for (let i = 0; i < this.pickupBursts.length; i++) {
      const b = this.pickupBursts[i];
      if (!b.active) continue;
      b.life -= delta;
      if (b.life <= 0) {
        b.active = false;
        b.mesh.visible = false;
        continue;
      }
      const prog = 1 - b.life / b.maxLife;
      b.mesh.scale.setScalar(0.5 + prog * 2.6);
      b.mesh.position.y = b.baseY + prog * 0.55;
      b.mat.opacity = (1 - prog) * 0.85;
    }
    for (let i = 0; i < this.alertPulses.length; i++) {
      const a = this.alertPulses[i];
      if (!a.active) continue;
      a.life -= delta;
      if (a.life <= 0) {
        a.active = false;
        a.mesh.visible = false;
        continue;
      }
      const prog = 1 - a.life / a.maxLife;
      a.mesh.scale.setScalar(0.45 + prog * 2.1);
      a.mat.opacity = (1 - prog) * 0.82;
    }
    this.lastFxAndPhysicsMs = performance.now() - fxT0;

    // Sweep stale unacknowledged multiplayer pickup claims (> 2.5s TTL) so dropped packets never soft-lock items
    if (this.pendingPickupClaims.size > 0) {
      const claimNow = performance.now();
      for (const [pid, entry] of this.pendingPickupClaims.entries()) {
        if (claimNow - entry.createdAt > 2500) {
          this.pendingPickupClaims.delete(pid);
        }
      }
    }

    // Defensive finite guards on weapon/heal state timers to prevent NaN soft-locks
    if (!Number.isFinite(this.fireTimer)) this.fireTimer = 0;
    if (!Number.isFinite(this.reloadTimer)) {
      this.reloading = false;
      this.reloadTimer = 0;
    }
    if (!Number.isFinite(this.switchTimer)) {
      this.switching = false;
      this.switchTimer = 0;
    }
      if (!Number.isFinite(this.healTimer)) {
        this.healing = false;
        this.healTimer = 0;
      }
    });

    let speedRatio = 0;
    let hasMoveVec = false;
    let moveVecX = 0;
    let moveVecZ = 0;
    let adsJustChanged = false;

    if (this.phase === 'playing' && !this.mpLocalDead && !this.resultTransitionOutcome) {
      this.runSubsystem('playing_movement', () => {
        // Weapon switch timer
      if (this.switching) {
        this.switchTimer += delta;
        if (this.switchTimer >= this.switchDuration) {
          this.switching = false;
          this.switchTimer = 0;
        }
      }

      // Reload timer
      if (this.reloading) {
        const spec = WEAPONS[this.activeWeapon];
        const eff = this.getEffectiveStats(this.activeWeapon);
        this.reloadTimer += delta;
        if (this.reloadTimer >= spec.reloadTime) {
          const rt = this.ammo[this.activeWeapon];
          const needed = eff.magSize - rt.mag;
          const transfer = Math.min(needed, rt.reserve);
          rt.mag += transfer;
          rt.reserve -= transfer;
          this.reloading = false;
          this.reloadTimer = 0;
          this.emptyClickPromptTimer = 0;
          this.hudThrottle = 0;
          this.emitHud();
        }
      }

      // Medkit healing timer
      if (this.healing) {
        this.healTimer += delta;
        if (this.healTimer >= this.healDuration) {
          this.health = Math.min(this.maxHealth, this.health + MEDKIT_HEAL_AMOUNT);
          this.medkits = Math.max(0, this.medkits - 1);
          this.healing = false;
          this.healTimer = 0;
          if (this.isMultiplayer) {
            this.mpClient?.sendHeal(MEDKIT_HEAL_AMOUNT);
          }
          this.audio.playHealUse();
          this.showPickupToast(`+${MEDKIT_HEAL_AMOUNT} HP Restored`, 'medkit');
          this.hudThrottle = 0;
          this.emitHud();
        }
      }

      // Direct 1:1 responsive look tracking (no aim assist, no floaty angular drift)
      this.cameraYaw = this.targetCameraYaw;
      this.cameraPitch = this.targetCameraPitch;

      // Aiming state, smooth ADS camera blend, & smooth crouch/prone posture blends
      const aimRequested = (this.mouseDownRight || this.mobileAimActive) && !this.vaulting && !this.onZipline;
      if (aimRequested && this.holstered) {
        this.setHolstered(false);
      }
      this.aiming = aimRequested && !this.holstered && this.holsterBlend < 0.45;
      adsJustChanged = this.aiming !== this.prevAiming;
      this.prevAiming = this.aiming;
      this.adsBlend = THREE.MathUtils.damp(this.adsBlend, this.aiming ? 1 : 0, 12, delta);
      this.crouchBlend = THREE.MathUtils.damp(
        this.crouchBlend,
        this.crouching && this.grounded && !this.vaulting ? 1 : 0,
        12,
        delta
      );
      this.proneBlend = THREE.MathUtils.damp(
        this.proneBlend,
        this.prone && this.grounded && !this.vaulting ? 1 : 0,
        10,
        delta
      );

      // Thermal Vision Battery System (drains while active, auto-shutoff at 0, recharges when off)
      if (this.thermal.isActive()) {
        this.thermalBattery = Math.max(0, this.thermalBattery - delta * 6.5);
        if (this.thermalBattery <= 0) {
          this.thermal.setEnabled(
            false,
            this.scene,
            this.compound.root,
            this.playerRig,
            this.enemies,
            this.sunLight,
            this.hemiLight,
            this.skyMat,
            this.worldPickups
          );
        }
      } else {
        this.thermalBattery = Math.min(100, this.thermalBattery + delta * 4.5);
      }

      if (this.onZipline) {
        // Smooth cable traversal between towers/rooftops with realistic slight sag & safe platform landing
        this.vaultCandidate = null;
        this.nearbyZipline = null;
        this.nearbyZiplineLabel = null;
        this.nearbyDoor = null;
        this.sprinting = false;
        this.sprintLocked = false;
        this.walking = false;
        this.crouching = false;
        this.prone = false;
        this.smoothInputX = 0;
        this.smoothInputY = 0;
        this.currentMoveSpeed = 0;

        this.ziplineProgress = Math.min(
          1,
          this.ziplineProgress + delta / Math.max(0.25, this.ziplineDuration)
        );
        const t = this.ziplineProgress;
        const ease = t < 0.12 ? (t / 0.12) * (t / 0.12) * (3 - 2 * (t / 0.12)) : 1;
        const sag = Math.sin(t * Math.PI) * 0.42;

        const cableX = THREE.MathUtils.lerp(this.ziplineStart.x, this.ziplineEnd.x, t);
        const cableY = THREE.MathUtils.lerp(this.ziplineStart.y, this.ziplineEnd.y, t) - 1.05 - sag;
        const cableZ = THREE.MathUtils.lerp(this.ziplineStart.z, this.ziplineEnd.z, t);

        if (t < 0.12) {
          this.playerPos.x = THREE.MathUtils.lerp(this.ziplineMountPos.x, cableX, ease);
          this.playerPos.y = THREE.MathUtils.lerp(this.ziplineMountPos.y, cableY, ease);
          this.playerPos.z = THREE.MathUtils.lerp(this.ziplineMountPos.z, cableZ, ease);
        } else if (t > 0.9) {
          const dEase = (t - 0.9) / 0.1;
          const s = dEase * dEase * (3 - 2 * dEase);
          this.playerPos.x = THREE.MathUtils.lerp(cableX, this.ziplineLand.x, s);
          this.playerPos.y = THREE.MathUtils.lerp(cableY, this.ziplineLand.y, s);
          this.playerPos.z = THREE.MathUtils.lerp(cableZ, this.ziplineLand.z, s);
        } else {
          this.playerPos.set(cableX, cableY, cableZ);
        }

        this.playerYaw = lerpAngle(this.playerYaw, this.ziplineYaw, 1 - Math.exp(-14 * delta));
        this.grounded = false;
        this.verticalVel = 0;
        speedRatio = 0.55;

        if (this.ziplineProgress >= 1) {
          const safeY = this.floorHeightAt(
            this.ziplineLand.x,
            this.ziplineLand.z,
            this.ziplineLand.y + 0.65
          );
          this.playerPos.set(this.ziplineLand.x, safeY, this.ziplineLand.z);
          this.resolveHorizontalCollisions(this.playerPos);
          this.onZipline = false;
          this.ziplineDef = null;
          this.ziplineProgress = 0;
          this.grounded = true;
          this.verticalVel = 0;
          this.landingImpact = 0.42;
          this.audio.playFootstep(false, true);
          this.hudThrottle = 0;
          this.emitHud();
        }
      } else if (this.vaulting) {
        // Smooth continuous Quadratic Bezier Vault/Climb transition (zero teleporting)
        this.vaultCandidate = null;
        this.nearbyZipline = null;
        this.nearbyZiplineLabel = null;
        this.nearbyDoor = null;
        this.sprinting = false;
        this.sprintLocked = false;
        this.walking = false;
        this.crouching = false;
        this.prone = false;
        this.smoothInputX = 0;
        this.smoothInputY = 0;
        this.currentMoveSpeed = 0;

        this.vaultProgress = Math.min(1, this.vaultProgress + delta / Math.max(0.15, this.vaultDuration));
        const p = this.vaultProgress;
        const t = p * p * (3 - 2 * p);
        const invT = 1 - t;

        // Control point chosen so midpoint passes smoothly through vaultPeakPos
        const ctrlX = 2 * this.vaultPeakPos.x - 0.5 * (this.vaultStartPos.x + this.vaultEndPos.x);
        const ctrlY = 2 * this.vaultPeakPos.y - 0.5 * (this.vaultStartPos.y + this.vaultEndPos.y);
        const ctrlZ = 2 * this.vaultPeakPos.z - 0.5 * (this.vaultStartPos.z + this.vaultEndPos.z);

        this.playerPos.x = invT * invT * this.vaultStartPos.x + 2 * invT * t * ctrlX + t * t * this.vaultEndPos.x;
        this.playerPos.y = invT * invT * this.vaultStartPos.y + 2 * invT * t * ctrlY + t * t * this.vaultEndPos.y;
        this.playerPos.z = invT * invT * this.vaultStartPos.z + 2 * invT * t * ctrlZ + t * t * this.vaultEndPos.z;
        this.playerYaw = lerpAngle(this.playerYaw, this.vaultYaw, 1 - Math.exp(-16 * delta));
        this.grounded = false;
        this.verticalVel = 0;
        speedRatio = 0.65;

        if (this.vaultProgress >= 1) {
          this.playerPos.copy(this.vaultEndPos);
          this.vaulting = false;
          this.vaultProgress = 0;
          this.vaultColliderRef = null;
          this.grounded = true;
          this.verticalVel = 0;
          this.landingImpact = 0.35;
          const vaultSurface = detectCharacterGroundSurface(
            this.playerPos.x,
            this.playerPos.y,
            this.playerPos.z,
            this.queryNearbySurfaces(this.playerPos.x, this.playerPos.z, 0.35)
          );
          this.audio.playFootstep({ surface: vaultSurface, stance: 'run', volume: 0.065 });
        }
      } else {
        // Raw Movement Input (Keyboard + Mobile Virtual Stick)
        let rawInX =
          (this.keys['KeyD'] || this.keys['ArrowRight'] ? 1 : 0) -
          (this.keys['KeyA'] || this.keys['ArrowLeft'] ? 1 : 0);
        let rawInY =
          (this.keys['KeyW'] || this.keys['ArrowUp'] ? 1 : 0) -
          (this.keys['KeyS'] || this.keys['ArrowDown'] ? 1 : 0);

        rawInX += this.mobileInput.moveX;
        rawInY += this.mobileInput.moveY;

        // Dedicated Auto-Run & Hold Sprint:
        // Pulling sharply backward unlocks auto-sprint; when actively steering joystick, follow exact joystick angle.
        // Only auto-advance forward when Sprint is held/locked with no manual directional stick input.
        const manualMag = Math.hypot(rawInX, rawInY);
        if (this.sprintLocked && (rawInY < -0.35 || this.prone || this.stamina <= 0)) {
          this.sprintLocked = false;
        }
        if (
          (this.sprintLocked || this.sprintHeld) &&
          !this.aiming &&
          !this.crouching &&
          !this.prone &&
          !this.healing &&
          this.stamina > 0 &&
          manualMag < 0.18
        ) {
          rawInY = 1.0;
        }

        const rawMag = Math.hypot(rawInX, rawInY);
        if (this.healing && rawMag > 0.18) {
          // Moving cancels active healing cleanly without consuming the medkit
          this.cancelHealing(false);
        }
        if (rawMag > 1) {
          rawInX /= rawMag;
          rawInY /= rawMag;
        }

        // Snappy yet smooth exponential acceleration/deceleration damping for modern shooter responsiveness
        const inputDamp = rawMag > 0.05 ? 21 : 28;
        this.smoothInputX = THREE.MathUtils.damp(this.smoothInputX, rawInX, inputDamp, delta);
        this.smoothInputY = THREE.MathUtils.damp(this.smoothInputY, rawInY, inputDamp, delta);
        if (rawMag < 0.01 && Math.hypot(this.smoothInputX, this.smoothInputY) < 0.025) {
          this.smoothInputX = 0;
          this.smoothInputY = 0;
        }

        const inX = this.smoothInputX;
        const inY = this.smoothInputY;
        const mag = Math.hypot(inX, inY);

        const autoSprintActive = this.settings.gameplay.autoSprint && inY > 0.62;
        const sprintInputPressed = Boolean(
          this.keys['ShiftLeft'] ||
            this.keys['ShiftRight'] ||
            this.mobileInput.sprint ||
            this.sprintHeld ||
            this.sprintLocked ||
            autoSprintActive
        );

        const wantsWalk =
          this.keys['AltLeft'] ||
          this.keys['AltRight'] ||
          this.walkToggle ||
          (mag > 0.04 && mag < 0.44 && !sprintInputPressed);

        const sprintDirOk = this.sprintHeld || this.sprintLocked ? inY >= -0.25 : inY > 0.16;
        const wantsSprint =
          (sprintInputPressed || (!this.grounded && this.jumpPreservedSprint)) &&
          (sprintDirOk || (!this.grounded && this.jumpPreservedSprint)) &&
          !this.aiming &&
          !this.crouching &&
          !this.prone &&
          !wantsWalk &&
          this.stamina > 0;

        if (!this.grounded && (rawInY < -0.25 || this.aiming || this.crouching || this.prone || this.stamina <= 0)) {
          this.jumpPreservedSprint = false;
        }

        this.walking = wantsWalk && mag > 0.04 && !this.crouching && !this.prone;
        this.sprinting = wantsSprint && (mag > 0.1 || (!this.grounded && this.jumpPreservedSprint));

        if (this.sprinting) {
          // Not overly restrictive (~10 seconds continuous sprinting)
          this.stamina = Math.max(0, this.stamina - delta * 10);
          if (this.stamina <= 0) {
            this.sprinting = false;
            this.sprintLocked = false;
            this.jumpPreservedSprint = false;
          }
        } else {
          this.stamina = Math.min(100, this.stamina + delta * 15);
        }

        // Smooth speed transitions (Prone < Crouch < Walk < Run < Sprint) preserving takeoff sprint momentum & unarmed holster agility
        const holsterSpeedMult = this.holstered && !this.crouching && !this.prone && !this.aiming ? 1.1 : 1.0;
        const targetMoveSpeed =
          (mag <= 0.03
            ? 0
            : this.prone
              ? this.aiming
                ? 1.35
                : 1.75
              : this.crouching
                ? this.aiming
                  ? 2.85
                  : 3.35
                : this.aiming
                  ? 3.85
                  : this.walking
                    ? 3.25
                    : this.sprinting || (!this.grounded && this.jumpPreservedSprint)
                      ? 8.85
                      : 5.95) * holsterSpeedMult;
        const speedDampRate = !this.grounded
          ? targetMoveSpeed >= this.currentMoveSpeed
            ? 14
            : 6.5
          : targetMoveSpeed > this.currentMoveSpeed
            ? 12
            : 15;
        this.currentMoveSpeed = THREE.MathUtils.damp(
          this.currentMoveSpeed,
          targetMoveSpeed,
          speedDampRate,
          delta
        );

        if (mag > 0.03 || this.currentMoveSpeed > 0.12) {
          const forwardX = Math.sin(this.cameraYaw);
          const forwardZ = Math.cos(this.cameraYaw);
          const rightX = -Math.cos(this.cameraYaw);
          const rightZ = Math.sin(this.cameraYaw);

          const moveDirX = mag > 0.03 ? inX / mag : 0;
          const moveDirY = mag > 0.03 ? inY / mag : 1;
          const worldMoveX = forwardX * moveDirY + rightX * moveDirX;
          const worldMoveZ = forwardZ * moveDirY + rightZ * moveDirX;
          const moveLen = Math.hypot(worldMoveX, worldMoveZ) || 1;

          const airControl = this.grounded ? 1.0 : this.sprinting || this.jumpPreservedSprint ? 1.0 : 0.88;
          const stepDist = this.currentMoveSpeed * Math.min(1, mag || 1) * airControl * delta;
          const prevX = this.playerPos.x;
          const prevZ = this.playerPos.z;
          this.playerPos.x += (worldMoveX / moveLen) * stepDist;
          this.playerPos.z += (worldMoveZ / moveLen) * stepDist;

          this.resolveHorizontalCollisions(this.playerPos);

          // Stop auto-run sprint only on solid head-on collision (avoid wall/doorway grazing cancel)
          if (this.grounded && this.sprintLocked && this.sprinting) {
            const actualMoved = Math.hypot(this.playerPos.x - prevX, this.playerPos.z - prevZ);
            if (stepDist > 0.025 && actualMoved < stepDist * 0.10) {
              this.sprintBlockedTimer += delta;
              if (this.sprintBlockedTimer > 0.45) {
                this.sprintLocked = false;
                this.sprinting = false;
                this.sprintBlockedTimer = 0;
              }
            } else {
              this.sprintBlockedTimer = 0;
            }
          } else {
            this.sprintBlockedTimer = 0;
          }

          hasMoveVec = true;
          moveVecX = worldMoveX;
          moveVecZ = worldMoveZ;
          speedRatio = THREE.MathUtils.clamp(this.currentMoveSpeed / 8.85, 0, 1);

          if (this.grounded && this.currentMoveSpeed > 0.45) {
            const localSurface = detectCharacterGroundSurface(
              this.playerPos.x,
              this.playerPos.y,
              this.playerPos.z,
              this.queryNearbySurfaces(this.playerPos.x, this.playerPos.z, 0.35)
            );
            const charSt = resolveCharacterState({
              dead: false,
              grounded: this.grounded,
              verticalVel: this.verticalVel,
              speedRatio,
              sprinting: this.sprinting,
              walking: this.walking,
              crouching: this.crouching,
              prone: this.prone,
              vaulting: this.vaulting,
              aiming: this.aiming,
              firing: this.mouseDownLeft || this.mobileInput.firing,
              reloading: this.reloading,
              switching: this.switching,
              healing: this.healing,
              hitStagger: this.playerHitStagger,
              weaponId: this.activeWeapon,
            });
            const fp = computeFootstepProfile(charSt, localSurface);
            this.stepTimer -= delta * fp.cadenceRate;
            if (this.stepTimer <= 0) {
              this.stepTimer = 0.42;
              this.audio.playFootstep({
                surface: localSurface,
                stance: fp.stanceTag,
                volume: fp.audioVolume,
              });
              if (fp.stealthRadius > 0) {
                const actorSoundId =
                  this.isMultiplayer && this.mpLocalPlayerId ? this.mpLocalPlayerId : 'player_1';
                alertEnemiesBySound(this.enemies, this.playerPos, fp.stealthRadius, actorSoundId, {
                  kind: 'footstep',
                  suspicionScale: fp.suspicionScale,
                });
              }
            }
          }
        }

        // Vertical Jump, Stair Slope Tracking & Terrain Grounding Physics
        this.landingImpact = THREE.MathUtils.damp(this.landingImpact, 0, 12, delta);
        const groundY = this.floorHeightAt(this.playerPos.x, this.playerPos.z, this.playerPos.y);
        const stairFollowDrop =
          this.grounded && this.verticalVel <= 0 && this.playerPos.y >= groundY
            ? this.playerPos.y - groundY
            : Infinity;
        if (
          !this.grounded ||
          this.verticalVel > 0 ||
          (this.playerPos.y > groundY + 0.05 && stairFollowDrop > 0.22)
        ) {
          this.verticalVel = Math.max(-24, this.verticalVel - 15.8 * delta);
          this.playerPos.y += this.verticalVel * delta;
          if (this.playerPos.y <= groundY) {
            if (!this.grounded && this.verticalVel < -1.2) {
              this.landingImpact = THREE.MathUtils.clamp(Math.abs(this.verticalVel) / 7.2, 0.25, 1);
              const landSurface = detectCharacterGroundSurface(
                this.playerPos.x,
                groundY,
                this.playerPos.z,
                this.queryNearbySurfaces(this.playerPos.x, this.playerPos.z, 0.35)
              );
              const landAsSprint =
                this.jumpPreservedSprint ||
                this.sprintLocked ||
                this.sprintHeld ||
                this.mobileInput.sprint;
              this.audio.playFootstep({
                surface: landSurface,
                stance: landAsSprint ? 'sprint' : 'run',
                volume: landAsSprint ? 0.092 : 0.072,
              });
              if (!this.crouching && !this.prone) {
                const actorSoundId =
                  this.isMultiplayer && this.mpLocalPlayerId ? this.mpLocalPlayerId : 'player_1';
                alertEnemiesBySound(
                  this.enemies,
                  this.playerPos,
                  landAsSprint
                    ? STEALTH_SOUND_CONFIG.jumpLandRadius * 1.15
                    : STEALTH_SOUND_CONFIG.jumpLandRadius,
                  actorSoundId,
                  { kind: 'jump' }
                );
              }
            }
            this.playerPos.y = groundY;
            this.verticalVel = 0;
            this.grounded = true;
            const keepSprintOnLand =
              (this.jumpPreservedSprint ||
                this.sprintLocked ||
                this.sprintHeld ||
                this.mobileInput.sprint ||
                Boolean(this.keys['ShiftLeft'] || this.keys['ShiftRight']) ||
                autoSprintActive) &&
              rawInY >= (this.sprintLocked || this.sprintHeld ? -0.25 : -0.1) &&
              !this.crouching &&
              !this.prone &&
              !this.aiming &&
              this.stamina > 0;
            this.jumpPreservedSprint = false;
            if (keepSprintOnLand) {
              this.sprinting = true;
              this.currentMoveSpeed = Math.max(this.currentMoveSpeed, 8.2);
            }
          } else {
            this.grounded = false;
          }
        } else {
          this.playerPos.y = groundY;
          this.grounded = true;
          this.jumpPreservedSprint = false;
        }

        // Detect nearby vaultable / climbable low obstacle, zipline anchors & interactive doors while grounded
        this.vaultCandidate = this.detectVaultCandidate();
        this.detectNearbyZipline();
        this.detectNearbyDoor();
      }
      this.ensureFinitePlayerState();
      });

      this.runSubsystem('playing_camera_rig', () => {
      // Sync Third-Person Camera immediately with finalized playerPos (eliminates 1-frame camera/reticle/muzzle lag)
      const activeEff = this.getEffectiveStats(this.activeWeapon);
      const targetFov = this.aiming ? activeEff.adsFov : this.onZipline ? 61 : this.sprinting ? 63 : 56;
      const fovDampLambda = this.aiming ? 12 * activeEff.adsSpeedMult : 12;
      if (Math.abs(this.currentFov - targetFov) > 0.05) {
        this.currentFov = THREE.MathUtils.damp(this.currentFov, targetFov, fovDampLambda, delta);
        this.camera.fov = this.currentFov;
        this.camera.updateProjectionMatrix();
      }

      this.camFollowPos.x = THREE.MathUtils.damp(this.camFollowPos.x, this.playerPos.x, 55, delta);
      this.camFollowPos.z = THREE.MathUtils.damp(this.camFollowPos.z, this.playerPos.z, 55, delta);
      this.camFollowPos.y = THREE.MathUtils.damp(this.camFollowPos.y, this.playerPos.y, 24, delta);
      if (Math.hypot(this.playerPos.x - this.camFollowPos.x, this.playerPos.z - this.camFollowPos.z) < 0.002) {
        this.camFollowPos.x = this.playerPos.x;
        this.camFollowPos.z = this.playerPos.z;
      }

      this.computeDesiredCamera(_camDesired, _camTarget, false, delta);
      const shakePitchHarmonic =
        this.cameraShake > 0.0005
          ? Math.sin(this.elapsed * 46) * this.cameraShake * (this.aiming ? 0.25 : 0.55)
          : 0;
      const shakeYawHarmonic =
        this.cameraShake > 0.0005
          ? Math.cos(this.elapsed * 37) * this.cameraShake * (this.aiming ? 0.06 : 0.22)
          : 0;
      const totalPitchKick = this.cameraRecoilPitch + shakePitchHarmonic;
      const totalYawKick = this.cameraRecoilYaw + shakeYawHarmonic;
      if (Math.abs(totalPitchKick) > 0.0001 || Math.abs(totalYawKick) > 0.0001) {
        const kickedPitch = THREE.MathUtils.clamp(this.cameraPitch + totalPitchKick, -0.78, 0.78);
        const kickedYaw = this.cameraYaw + totalYawKick;
        const kCosP = Math.cos(kickedPitch);
        _camTarget.set(
          _camDesired.x + Math.sin(kickedYaw) * kCosP * 24,
          _camDesired.y + Math.sin(kickedPitch) * 24,
          _camDesired.z + Math.cos(kickedYaw) * kCosP * 24
        );
      }
      this.camera.position.copy(_camDesired);
      this.camera.lookAt(_camTarget);
      this.camera.updateMatrixWorld(true);

      // Center-screen aim target raycast using THIS frame's exact camera (immediate on ADS transitions)
      const isAimOrFire = this.aiming || this.mouseDownLeft || this.mobileInput.firing;
      if (!this.hasSmoothAim || adsJustChanged || isAimOrFire || this.frameCounter % 3 === 0) {
        try {
          this.raycaster.setFromCamera(_vec2Zero, this.camera);
          this.raycaster.far = 180;
          const baseObs =
            this.isTreelessZone(this.playerPos.x, this.playerPos.z) &&
            this.compoundObstacleTargets.length > 0
              ? this.compoundObstacleTargets
              : this.worldObstacleTargets;
          let aimTargetPointSet = false;
          if (isAimOrFire && this.crosshairCandidateMeshes.length > 0) {
            const eHits = this.raycaster.intersectObjects(this.crosshairCandidateMeshes, false);
            if (eHits.length > 0 && eHits[0].distance > 2.2) {
              this.lastAimTarget.copy(eHits[0].point);
              this.raycaster.far = eHits[0].distance;
              const wHits = this.raycaster.intersectObjects(baseObs, false);
              if (wHits.length > 0 && wHits[0].distance > 2.2) {
                this.lastAimTarget.copy(wHits[0].point);
              }
              aimTargetPointSet = true;
            }
          }
          if (!aimTargetPointSet) {
            const aimHits = this.raycaster.intersectObjects(baseObs, false);
            if (aimHits.length > 0 && aimHits[0].distance > 2.2) {
              this.lastAimTarget.copy(aimHits[0].point);
            } else {
              this.lastAimTarget
                .copy(this.raycaster.ray.origin)
                .addScaledVector(this.raycaster.ray.direction, 75);
            }
          }
        } catch {
          this.lastAimTarget.copy(_camTarget);
        }
        if (!this.hasSmoothAim || adsJustChanged) {
          this.smoothAimPoint.copy(this.lastAimTarget);
          this.hasSmoothAim = true;
        }
      }
      const aimSmoothRate = isAimOrFire ? 34 : 24;
      this.smoothAimPoint.x = THREE.MathUtils.damp(this.smoothAimPoint.x, this.lastAimTarget.x, aimSmoothRate, delta);
      this.smoothAimPoint.y = THREE.MathUtils.damp(this.smoothAimPoint.y, this.lastAimTarget.y, aimSmoothRate, delta);
      this.smoothAimPoint.z = THREE.MathUtils.damp(this.smoothAimPoint.z, this.lastAimTarget.z, aimSmoothRate, delta);

      const shoulderRx = -Math.cos(this.playerYaw);
      const shoulderRz = Math.sin(this.playerYaw);
      const shoulderX = this.playerPos.x + shoulderRx * 0.16;
      const shoulderY =
        this.playerPos.y +
        THREE.MathUtils.lerp(
          THREE.MathUtils.lerp(1.38, 1.02, this.crouchBlend),
          0.36,
          this.proneBlend
        );
      const shoulderZ = this.playerPos.z + shoulderRz * 0.16;
      const aimDx = this.smoothAimPoint.x - shoulderX;
      const aimDy = this.smoothAimPoint.y - shoulderY;
      const aimDz = this.smoothAimPoint.z - shoulderZ;
      const aimHoriz = Math.max(0.6, Math.hypot(aimDx, aimDz));
      const targetAimYaw = Math.atan2(aimDx, aimDz);
      this.aimTargetPitch = THREE.MathUtils.clamp(Math.atan2(aimDy, aimHoriz), -0.62, 0.62);

      if (!this.onZipline && !this.vaulting) {
        if (hasMoveVec) {
          const targetBodyYaw =
            this.aiming || this.mouseDownLeft || this.mobileInput.firing || this.prone
              ? targetAimYaw
              : Math.atan2(moveVecX, moveVecZ);
          const turnFactor = 1 - Math.exp(-15 * delta);
          this.playerYaw = lerpAngle(this.playerYaw, targetBodyYaw, turnFactor);
        } else if (this.aiming || this.mouseDownLeft || this.mobileInput.firing || this.prone) {
          const aimTurnFactor = 1 - Math.exp(-16 * delta);
          this.playerYaw = lerpAngle(this.playerYaw, targetAimYaw, aimTurnFactor);
        } else {
          let idleYawDiff = ((targetAimYaw - this.playerYaw + Math.PI) % (Math.PI * 2)) - Math.PI;
          if (idleYawDiff < -Math.PI) idleYawDiff += Math.PI * 2;
          if (Math.abs(idleYawDiff) > 0.55) {
            this.playerYaw = lerpAngle(this.playerYaw, targetAimYaw, 1 - Math.exp(-7.5 * delta));
          }
        }

        let rawAimYawDiff = ((targetAimYaw - this.playerYaw + Math.PI) % (Math.PI * 2)) - Math.PI;
        if (rawAimYawDiff < -Math.PI) rawAimYawDiff += Math.PI * 2;
        this.aimYawOffset =
          this.aiming || this.mouseDownLeft || this.mobileInput.firing
            ? THREE.MathUtils.clamp(rawAimYawDiff, -0.45, 0.45)
            : 0;
        const targetHeadYaw =
          this.aiming || this.mouseDownLeft || this.mobileInput.firing
            ? 0
            : THREE.MathUtils.clamp(rawAimYawDiff, -0.45, 0.45);
        this.playerHeadYaw = THREE.MathUtils.damp(this.playerHeadYaw, targetHeadYaw, 11, delta);
      }

      // Compute smooth angular turn velocity for upper-body banking & turn-in-place stepping
      let yawDiff = ((this.playerYaw - this.prevPlayerYaw + Math.PI) % (Math.PI * 2)) - Math.PI;
      if (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
      this.turnRate = yawDiff / Math.max(0.001, delta);
      this.prevPlayerYaw = this.playerYaw;

      // Sync player rig pose BEFORE automatic fire so muzzlePoint matches exact current frame position & aim
      this.playerRig.root.visible = true;
      this.playerRig.root.position.copy(this.playerPos);
      this.playerRig.root.rotation.y = this.playerYaw;
      const playingPitchAim =
        this.aiming || this.mouseDownLeft || this.mobileInput.firing
          ? this.aimTargetPitch + this.recoilPitchOffset
          : this.cameraPitch * 0.55 + this.recoilPitchOffset;
      updateSoldierPose(this.playerRig, {
        time: this.elapsed,
        delta,
        speedRatio,
        sprinting: this.sprinting,
        walking: this.walking,
        crouching: this.crouching,
        prone: this.prone,
        aiming: this.aiming,
        firing: this.mouseDownLeft || this.mobileInput.firing,
        inCover: this.inCover,
        airborne: !this.grounded,
        verticalVel: this.verticalVel,
        vaulting: this.vaulting || this.onZipline,
        vaultProgress: this.onZipline ? this.ziplineProgress : this.vaultProgress,
        landingImpact: this.landingImpact,
        recoil: this.recoil,
        reloading: this.reloading,
        reloadProgress: this.reloading ? this.reloadTimer / WEAPONS[this.activeWeapon].reloadTime : 0,
        healing: this.healing,
        healProgress: this.healing ? this.healTimer / Math.max(0.1, this.healDuration) : 0,
        switching: this.switching,
        switchProgress: this.switching ? this.switchTimer / Math.max(0.05, this.switchDuration) : 0,
        holstered: this.holstered,
        holsterProgress: this.holsterBlend,
        pitchAim: playingPitchAim,
        aimYawOffset: this.aimYawOffset,
        headYaw: this.playerHeadYaw,
        hitStagger: this.playerHitStagger,
        hitPart: this.playerHitPart,
        hitDirX: this.playerHitDirX,
        turnRate: this.turnRate,
        weaponId: this.activeWeapon,
        dead: false,
        deathProgress: 0,
        culled: false,
      });

      // Automatic Fire check (uses synchronized this-frame camera & muzzlePoint)
      if (!this.vaulting && !this.onZipline && (this.mouseDownLeft || this.mobileInput.firing)) {
        this.tryFire(false);
      }
      });

      this.runSubsystem('playing_world_interact', () => {
      // World Pickups: animate, auto-collect ammo/supplies when enabled, keep Health Room PLUS (+) strictly interactive
      updateWorldPickups(this.worldPickups, this.elapsed, this.playerPos);
      let closestWeaponPickup: WorldPickup | null = null;
      let closestWeaponDist = 2.75;
      let closestSupplyPickup: WorldPickup | null = null;
      let closestSupplyDist = 2.75;
      for (const p of this.worldPickups) {
        if (p.collected) continue;
        const d = Math.hypot(
          this.playerPos.x - p.position.x,
          (this.playerPos.y - p.position.y) * 0.75,
          this.playerPos.z - p.position.z
        );
        if (p.kind === 'ammo') {
          if (d <= 2.25) {
            const carried = this.weaponSlots.includes(p.weaponId);
            const spec = WEAPONS[p.weaponId];
            const rt = this.ammo[p.weaponId];
            if (carried && rt.reserve < spec.reserveMax) {
              const applyAutoAmmo = () => {
                if (p.collected) return;
                const added = Math.min(p.amount, spec.reserveMax - rt.reserve);
                rt.reserve += added;
                p.collected = true;
                p.root.visible = false;
                this.spawnLootPickupEffect(p.position, 0xfbbf24);
                this.audio.playPickup('ammo');
                this.showPickupToast(`+${added} ${spec.ammoLabel}`, 'ammo');
                this.emitHud();
              };
              if (this.isMultiplayer) {
                this.queuePendingPickupClaim(p.id, applyAutoAmmo);
              } else {
                applyAutoAmmo();
              }
            }
          }
        } else if (
          p.kind === 'health_plus' ||
          p.kind === 'armor' ||
          p.kind === 'medkit' ||
          p.kind === 'grenade' ||
          p.kind === 'special'
        ) {
          let autoCollected = false;
          // Health Room PLUS (+) station NEVER auto-collects; requires manual enter + interact
          if (p.kind !== 'health_plus' && this.settings.gameplay.autoPickup && d <= 2.05) {
            if (p.kind === 'armor' && this.armor < this.maxArmor) {
              const applyAutoArmor = () => {
                if (p.collected) return;
                const before = this.armor;
                this.armor = Math.min(this.maxArmor, this.armor + p.amount);
                const gained = Math.round(this.armor - before);
                p.collected = true;
                p.root.visible = false;
                this.spawnLootPickupEffect(p.position, 0x38bdf8);
                this.audio.playPickup('armor');
                this.showPickupToast(`+${gained} Armor`, 'armor');
                this.emitHud();
              };
              if (this.isMultiplayer) {
                this.queuePendingPickupClaim(p.id, applyAutoArmor);
              } else {
                applyAutoArmor();
              }
              autoCollected = true;
            } else if (p.kind === 'medkit' && this.medkits < this.maxMedkits) {
              const applyAutoMedkit = () => {
                if (p.collected) return;
                this.medkits = Math.min(this.maxMedkits, this.medkits + p.amount);
                p.collected = true;
                p.root.visible = false;
                this.spawnLootPickupEffect(p.position, 0x22c55e);
                this.audio.playPickup('medkit');
                this.showPickupToast(`+${p.amount} Medkit`, 'medkit');
                this.emitHud();
              };
              if (this.isMultiplayer) {
                this.queuePendingPickupClaim(p.id, applyAutoMedkit);
              } else {
                applyAutoMedkit();
              }
              autoCollected = true;
            } else if (p.kind === 'grenade') {
              const gType = p.grenadeType || 'frag';
              if (this.throwables[gType] < MAX_THROWABLES[gType]) {
                const applyAutoGrenade = () => {
                  if (p.collected) return;
                  const gained = addThrowableToInventory(this.throwables, gType, p.amount);
                  if (this.throwables[this.activeGrenade] <= 0 && gained > 0) {
                    this.activeGrenade = gType;
                  }
                  p.collected = true;
                  p.root.visible = false;
                  this.spawnLootPickupEffect(p.position, GRENADES[gType].accentColor);
                  this.audio.playPickup('grenade');
                  this.showPickupToast(`+${gained} ${GRENADES[gType].name}`, 'grenade');
                  this.emitHud();
                };
                if (this.isMultiplayer) {
                  this.queuePendingPickupClaim(p.id, applyAutoGrenade);
                } else {
                  applyAutoGrenade();
                }
                autoCollected = true;
              }
            }
          }
          if (!autoCollected && d <= closestSupplyDist) {
            closestSupplyDist = d;
            closestSupplyPickup = p;
          }
        } else if (d <= closestWeaponDist) {
          closestWeaponDist = d;
          closestWeaponPickup = p;
        }
      }
      this.nearbyWeaponPickup = closestWeaponPickup;
      this.nearbySupplyPickup = closestSupplyPickup;

      // Check Tactical Cover Proximity (crouching near sandbags, concrete barriers, vehicles, or walls)
      this.inCover = false;
      this.coverLabel = null;
      if (this.crouching && this.grounded) {
        const nearestCover = this.findNearestCover();
        if (nearestCover) {
          this.inCover = true;
          this.coverLabel = nearestCover;
        }
      }

      // Sequential Mission Objective Progression (Proximity Reach + Hold Interact)
      const currentActiveIdx = this.getActiveObjectiveIndex();
      if (currentActiveIdx >= 0) {
        const activeObj = this.compound.objectives[currentActiveIdx];
        const distToObj = Math.hypot(
          this.playerPos.x - activeObj.x,
          (this.playerPos.y - activeObj.y) * 0.65,
          this.playerPos.z - activeObj.z
        );
        const triggerRadius = activeObj.radius ?? 4.8;

        if (activeObj.type === 'reach') {
          this.interactProgress = 0;
          if (distToObj <= triggerRadius) {
            this.completeMissionObjective(activeObj);
          }
        } else {
          if (distToObj <= triggerRadius && this.interacting) {
            this.interactProgress += delta * 0.72; // ~1.4s hold to hack/sabotage/collect
            if (this.interactProgress >= 1) {
              this.interactProgress = 0;
              this.interacting = false;
              this.completeMissionObjective(activeObj);
            }
          } else {
            this.interactProgress = Math.max(0, this.interactProgress - delta * 1.5);
          }
        }
      }
      });
    } else if (this.phase === 'lobby') {
      this.runSubsystem('lobby_idle_pose', () => {
      speedRatio = 0;
      this.turnRate = 0;
      this.aimYawOffset = 0;
      this.adsBlend = THREE.MathUtils.damp(this.adsBlend, 0, 10, delta);
      for (const slot of this.mpLobbySlots) {
        if (!slot.rig || !slot.playerId) continue;
        slot.rig.root.position.copy(slot.position);
        slot.rig.root.rotation.y = slot.baseYaw;
        updateSoldierPose(slot.rig, {
          time: this.elapsed + slot.slotIndex * 0.7,
          delta,
          speedRatio: 0,
          sprinting: false,
          crouching: false,
          prone: false,
          aiming: slot.ready,
          firing: false,
          inCover: false,
          airborne: false,
          verticalVel: 0,
          vaulting: false,
          vaultProgress: 0,
          landingImpact: 0,
          recoil: 0,
          reloading: false,
          reloadProgress: 0,
          healing: false,
          healProgress: 0,
          switching: false,
          switchProgress: 0,
          pitchAim: 0,
          aimYawOffset: 0,
          turnRate: 0,
          weaponId: slot.activeWeapon,
          dead: false,
          deathProgress: 0,
        });
      }
      });
    } else {
      this.runSubsystem('lobby_idle_pose', () => {
      // Briefing / Countdown / Victory / Defeat / Transition / Downed Spectate idle & death collapse
      speedRatio = 0;
      this.turnRate = 0;
      this.aimYawOffset = 0;
      this.adsBlend = THREE.MathUtils.damp(this.adsBlend, 0, 10, delta);
      if (
        this.phase === 'defeat' ||
        this.resultTransitionOutcome === 'defeat' ||
        (this.phase === 'playing' && this.mpLocalDead)
      ) {
        this.playerDeathProgress = Math.min(1, this.playerDeathProgress + delta * 2.2);
      } else {
        this.cameraYaw = THREE.MathUtils.damp(this.cameraYaw, this.targetCameraYaw, 18, delta);
        this.cameraPitch = THREE.MathUtils.damp(this.cameraPitch, this.targetCameraPitch, 18, delta);
      }
      });
    }

    // Update Remote Teammate Interpolations & Animations (Multiplayer)
    if (this.isMultiplayer && (this.phase === 'playing' || this.phase === 'countdown')) {
      this.runSubsystem('multiplayer_remote', () => {
      const nowPerf = performance.now();
      for (const rp of this.remotePlayers.values()) {
        if (rp.muzzleFlashTimer > 0) {
          rp.muzzleFlashTimer = Math.max(0, rp.muzzleFlashTimer - delta);
          if (rp.muzzleFlashTimer === 0) {
            rp.rig.muzzleFlash.visible = false;
          }
        }
        const sincePacket = Math.max(0, (nowPerf - rp.lastPacketAt) / 1000);
        if (!rp.connected || sincePacket > 0.35) {
          rp.vel.multiplyScalar(Math.max(0, 1 - delta * 12));
          if (!rp.connected) {
            rp.speedRatio = 0;
            rp.walking = false;
            rp.sprinting = false;
            rp.firing = false;
          }
        }
        const lead = rp.connected && sincePacket <= 0.25 ? Math.min(0.065, sincePacket * 0.5) : 0;
        _vecA.set(
          rp.targetPos.x + rp.vel.x * lead,
          rp.targetPos.y + rp.vel.y * lead,
          rp.targetPos.z + rp.vel.z * lead
        );
        const posLerp = 1 - Math.exp(-16 * delta);
        rp.pos.lerp(_vecA, posLerp);
        rp.prevYaw = rp.yaw;
        rp.yaw = lerpAngle(rp.yaw, rp.targetYaw, 1 - Math.exp(-16 * delta));
        let rpYawDiff = ((rp.yaw - rp.prevYaw + Math.PI) % (Math.PI * 2)) - Math.PI;
        if (rpYawDiff < -Math.PI) rpYawDiff += Math.PI * 2;
        rp.turnRate = rpYawDiff / Math.max(0.001, delta);
        rp.aimPitch = THREE.MathUtils.lerp(rp.aimPitch, rp.targetAimPitch, 1 - Math.exp(-14 * delta));
        rp.hitStagger = Math.max(0, rp.hitStagger - delta * 3.8);
        rp.landingImpact = Math.max(0, rp.landingImpact - delta * 4.5);
        if (!rp.alive) {
          rp.deathProgress = Math.min(1, rp.deathProgress + delta * 2.2);
        } else {
          rp.deathProgress = 0;
        }

        // Spatialized contextual footsteps for nearby connected multiplayer teammates
        const distToLocalSq = rp.pos.distanceToSquared(this.playerPos);
        if (rp.connected && rp.alive && rp.grounded && rp.speedRatio > 0.08 && distToLocalSq < 24 * 24) {
          const rpSurf = detectCharacterGroundSurface(
            rp.pos.x,
            rp.pos.y,
            rp.pos.z,
            this.queryNearbySurfaces(rp.pos.x, rp.pos.z, 0.3)
          );
          const rpState = resolveCharacterState({
            dead: false,
            grounded: rp.grounded,
            verticalVel: rp.verticalVel,
            speedRatio: rp.speedRatio,
            sprinting: rp.sprinting,
            walking: rp.walking,
            crouching: rp.crouching,
            prone: rp.prone,
            vaulting: rp.vaulting,
            aiming: rp.aiming,
            firing: rp.firing,
            reloading: rp.reloading,
            switching: rp.switching,
            healing: rp.healing,
            hitStagger: rp.hitStagger,
            weaponId: rp.activeWeapon,
          });
          const rpFp = computeFootstepProfile(rpState, rpSurf);
          rp.stepTimer -= delta * rpFp.cadenceRate;
          if (rp.stepTimer <= 0) {
            rp.stepTimer = 0.42;
            this.audio.playFootstep({
              surface: rpSurf,
              stance: rpFp.stanceTag,
              volume: rpFp.audioVolume,
              distance: Math.sqrt(distToLocalSq),
            });
          }
        }

        rp.rig.root.position.copy(rp.pos);
        rp.rig.root.rotation.y = rp.yaw;
        updateSoldierPose(rp.rig, {
          time: this.elapsed + rp.slotIndex * 0.4,
          delta,
          speedRatio: rp.alive && rp.connected ? rp.speedRatio : 0,
          sprinting: rp.alive && rp.connected && rp.sprinting,
          walking: rp.alive && rp.connected && rp.walking,
          crouching: rp.crouching,
          prone: rp.prone,
          aiming: rp.alive && rp.connected && rp.aiming,
          firing: rp.alive && rp.connected && rp.firing,
          inCover: rp.inCover,
          airborne: !rp.grounded,
          verticalVel: rp.verticalVel,
          vaulting: rp.vaulting || rp.onZipline,
          vaultProgress: 0.5,
          landingImpact: rp.landingImpact,
          recoil: rp.firing ? 0.55 : 0,
          reloading: rp.reloading,
          reloadProgress: rp.reloadProgress,
          healing: rp.healing,
          healProgress: rp.healProgress,
          switching: rp.switching,
          switchProgress: rp.switchProgress,
          holstered: rp.holstered,
          holsterProgress: rp.holsterProgress,
          hitStagger: rp.hitStagger,
          hitPart: rp.hitPart,
          hitDirX: rp.hitDirX,
          pitchAim: rp.aimPitch,
          aimYawOffset: 0,
          turnRate: rp.turnRate,
          weaponId: rp.activeWeapon,
          dead: !rp.alive,
          deathProgress: rp.deathProgress,
          culled: distToLocalSq > 48 * 48,
        });
      }

      // Broadcast Local Transform/Animation at 20Hz while active, immediate on state flips, and 4Hz idle heartbeat
      this.mpSendTimer += delta;
      if (
        Number.isFinite(this.playerPos.x) &&
        Number.isFinite(this.playerPos.y) &&
        Number.isFinite(this.playerPos.z)
      ) {
        const spec = WEAPONS[this.activeWeapon];
        const activePitchAim =
          this.aiming || this.mouseDownLeft || this.mobileInput.firing
            ? this.aimTargetPitch + this.recoilPitchOffset
            : this.cameraPitch * 0.55 + this.recoilPitchOffset;
        const mpFiring = !this.mpLocalDead && (this.mouseDownLeft || this.mobileInput.firing);
        const mpHealth = Math.max(0, Math.round(this.health));
        const mpArmor = Math.max(0, Math.round(this.armor));
        const mpAlive = !this.mpLocalDead;
        const prevSent = this.mpLastSentPlayerState;
        const discreteChanged =
          !prevSent ||
          prevSent.walking !== this.walking ||
          prevSent.sprinting !== this.sprinting ||
          prevSent.crouching !== this.crouching ||
          prevSent.prone !== this.prone ||
          prevSent.aiming !== this.aiming ||
          prevSent.firing !== mpFiring ||
          prevSent.inCover !== this.inCover ||
          prevSent.grounded !== this.grounded ||
          prevSent.vaulting !== this.vaulting ||
          prevSent.onZipline !== this.onZipline ||
          prevSent.reloading !== this.reloading ||
          prevSent.switching !== this.switching ||
          prevSent.healing !== this.healing ||
          prevSent.holstered !== this.holstered ||
          prevSent.activeWeapon !== this.activeWeapon ||
          prevSent.alive !== mpAlive;
        const motionChanged =
          discreteChanged ||
          Math.abs(this.playerPos.x - prevSent.x) > 0.015 ||
          Math.abs(this.playerPos.y - prevSent.y) > 0.015 ||
          Math.abs(this.playerPos.z - prevSent.z) > 0.015 ||
          Math.abs(this.playerYaw - prevSent.yaw) > 0.015 ||
          Math.abs(activePitchAim - prevSent.aimPitch) > 0.02 ||
          Math.abs(speedRatio - prevSent.speedRatio) > 0.03 ||
          Math.abs(this.holsterBlend - prevSent.holsterProgress) > 0.04 ||
          prevSent.health !== mpHealth ||
          prevSent.armor !== mpArmor ||
          this.reloading ||
          this.switching ||
          this.healing;
        const sendInterval = discreteChanged ? 0 : motionChanged ? 0.05 : 0.25;
        if (this.mpSendTimer >= sendInterval) {
          this.mpSendTimer = 0;
          if (prevSent) {
            prevSent.x = this.playerPos.x;
            prevSent.y = this.playerPos.y;
            prevSent.z = this.playerPos.z;
            prevSent.yaw = this.playerYaw;
            prevSent.aimPitch = activePitchAim;
            prevSent.speedRatio = speedRatio;
            prevSent.walking = this.walking;
            prevSent.sprinting = this.sprinting;
            prevSent.crouching = this.crouching;
            prevSent.prone = this.prone;
            prevSent.aiming = this.aiming;
            prevSent.firing = mpFiring;
            prevSent.inCover = this.inCover;
            prevSent.grounded = this.grounded;
            prevSent.vaulting = this.vaulting;
            prevSent.onZipline = this.onZipline;
            prevSent.reloading = this.reloading;
            prevSent.switching = this.switching;
            prevSent.healing = this.healing;
            prevSent.holstered = this.holstered;
            prevSent.holsterProgress = this.holsterBlend;
            prevSent.activeWeapon = this.activeWeapon;
            prevSent.health = mpHealth;
            prevSent.armor = mpArmor;
            prevSent.alive = mpAlive;
          } else {
            this.mpLastSentPlayerState = {
              x: this.playerPos.x,
              y: this.playerPos.y,
              z: this.playerPos.z,
              yaw: this.playerYaw,
              aimPitch: activePitchAim,
              speedRatio,
              walking: this.walking,
              sprinting: this.sprinting,
              crouching: this.crouching,
              prone: this.prone,
              aiming: this.aiming,
              firing: mpFiring,
              inCover: this.inCover,
              grounded: this.grounded,
              vaulting: this.vaulting,
              onZipline: this.onZipline,
              reloading: this.reloading,
              switching: this.switching,
              healing: this.healing,
              holstered: this.holstered,
              holsterProgress: this.holsterBlend,
              activeWeapon: this.activeWeapon,
              health: mpHealth,
              armor: mpArmor,
              alive: mpAlive,
            };
          }
          this.mpClient?.sendPlayerState({
            x: Math.round(this.playerPos.x * 1000) / 1000,
            y: Math.round(this.playerPos.y * 1000) / 1000,
            z: Math.round(this.playerPos.z * 1000) / 1000,
            yaw: Math.round(this.playerYaw * 1000) / 1000,
            aimPitch: Math.round(activePitchAim * 1000) / 1000,
            speedRatio: Math.round(speedRatio * 1000) / 1000,
            walking: this.walking,
            sprinting: this.sprinting,
            crouching: this.crouching,
            prone: this.prone,
            aiming: this.aiming,
            firing: mpFiring,
            inCover: this.inCover,
            grounded: this.grounded,
            verticalVel: Math.round(this.verticalVel * 100) / 100,
            vaulting: this.vaulting,
            onZipline: this.onZipline,
            reloading: this.reloading,
            reloadProgress: this.reloading ? this.reloadTimer / spec.reloadTime : 0,
            switching: this.switching,
            switchProgress: this.switching ? this.switchTimer / Math.max(0.05, this.switchDuration) : 0,
            healing: this.healing,
            healProgress: this.healing ? this.healTimer / Math.max(0.1, this.healDuration) : 0,
            holstered: this.holstered,
            holsterProgress: this.holsterBlend,
            activeWeapon: this.activeWeapon,
            health: mpHealth,
            armor: mpArmor,
            alive: mpAlive,
          });
        }
      }
      });
    }

    // Update FLIR cooling shaders & distance-capped X-Ray silhouettes
    this.runSubsystem('thermal_update', () => {
      this.thermal.update(delta, this.enemies, this.playerPos);
    });

    // Update Player Soldier Rig when not already updated in live playing block above
    if (
      this.phase !== 'lobby' &&
      !(this.phase === 'playing' && !this.mpLocalDead && !this.resultTransitionOutcome)
    ) {
      this.runSubsystem('fallback_player_rig', () => {
      this.playerRig.root.visible = true;
      this.playerRig.root.position.copy(this.playerPos);
      this.playerRig.root.rotation.y = this.playerYaw;
      const isPlayerDead =
        this.phase === 'defeat' ||
        this.resultTransitionOutcome === 'defeat' ||
        (this.isMultiplayer && this.mpLocalDead);
      const activePitchAim =
        this.aiming || this.mouseDownLeft || this.mobileInput.firing
          ? this.aimTargetPitch + this.recoilPitchOffset
          : this.cameraPitch * 0.55 + this.recoilPitchOffset;
      updateSoldierPose(this.playerRig, {
        time: this.elapsed,
        delta,
        speedRatio: isPlayerDead ? 0 : speedRatio,
        sprinting: !isPlayerDead && this.phase === 'playing' && this.sprinting,
        walking: this.walking,
        crouching: this.crouching,
        prone: this.prone,
        aiming: !isPlayerDead && (this.phase === 'playing' ? this.aiming : this.phase === 'briefing'),
        firing: !isPlayerDead && this.phase === 'playing' && (this.mouseDownLeft || this.mobileInput.firing),
        inCover: this.inCover,
        airborne: !this.grounded,
        verticalVel: this.verticalVel,
        vaulting: this.vaulting || this.onZipline,
        vaultProgress: this.onZipline ? this.ziplineProgress : this.vaultProgress,
        landingImpact: this.landingImpact,
        recoil: !isPlayerDead && this.phase === 'playing' ? this.recoil : 0,
        reloading: !isPlayerDead && this.phase === 'playing' && this.reloading,
        reloadProgress: this.reloading ? this.reloadTimer / WEAPONS[this.activeWeapon].reloadTime : 0,
        healing: !isPlayerDead && this.phase === 'playing' && this.healing,
        healProgress: this.healing ? this.healTimer / Math.max(0.1, this.healDuration) : 0,
        switching: !isPlayerDead && this.phase === 'playing' && this.switching,
        switchProgress: this.switching ? this.switchTimer / Math.max(0.05, this.switchDuration) : 0,
        holstered: this.holstered,
        holsterProgress: this.holsterBlend,
        pitchAim: activePitchAim,
        aimYawOffset: this.aimYawOffset,
        headYaw: this.playerHeadYaw,
        hitStagger: isPlayerDead ? 0 : this.playerHitStagger,
        hitPart: this.playerHitPart,
        hitDirX: this.playerHitDirX,
        turnRate: this.turnRate,
        weaponId: this.activeWeapon,
        dead: isPlayerDead,
        deathProgress: isPlayerDead ? this.playerDeathProgress : 0,
        culled: false,
      });
      });
    }

    // Step Grenades, Trajectory Preview & Smoke/Blast Zones
    const worldTargets =
      this.worldObstacleTargets.length > 0 ? this.worldObstacleTargets : this.compound.raycastTargets;
    const playerEyeHeight = this.prone ? 0.36 : this.crouching ? 0.96 : 1.52;

    this.runSubsystem('grenades', () => {
    if (
      this.phase === 'playing' &&
      !this.resultTransitionOutcome &&
      !this.mpLocalDead &&
      this.grenadeThrowMode &&
      !this.vaulting
    ) {
      this.grenadeCharge = Math.min(1, this.grenadeCharge + delta * 1.15);
      this.grenades.updateTrajectoryPreview(
        true,
        this.playerPos,
        playerEyeHeight,
        this.cameraYaw,
        this.cameraPitch,
        this.activeGrenade,
        this.grenadeCharge,
        this.elapsed,
        this.raycaster,
        worldTargets,
        this.groundHeightPlayerCb
      );
    } else {
      this.grenades.hideTrajectoryPreview();
    }

    this.grenades.step(
      delta,
      this.elapsed,
      this.raycaster,
      worldTargets,
      this.compound.colliders,
      this.groundHeightPlayerCb,
      {
        onBounce: (_type, pos, impactSpeed) => {
          this.audio.playGrenadeBounce(impactSpeed, pos.distanceTo(this.playerPos));
          if (impactSpeed > 1.8 && (!this.isMultiplayer || this.mpClient?.isHost)) {
            alertEnemiesBySound(
              this.enemies,
              pos,
              STEALTH_SOUND_CONFIG.grenadeBounceRadius,
              this.mpLocalPlayerId || 'player_1',
              { kind: 'grenade' }
            );
          }
        },
        onFragDetonate: (origin, radius, maxDamage, ownerId, grenadeId) => {
          this.handleFragDetonation(origin, radius, maxDamage, ownerId, grenadeId);
        },
        onSmokeDetonate: (origin, _radius, ownerId) => {
          this.audio.playSmokeDeploy(origin.distanceTo(this.playerPos));
          alertEnemiesBySound(
            this.enemies,
            origin,
            STEALTH_SOUND_CONFIG.smokeDeployRadius,
            ownerId || 'player_1',
            { kind: 'explosion' }
          );
        },
        onFlashDetonate: (origin, radius) => {
          this.handleFlashDetonation(origin, radius);
        },
      }
    );

    this.inSmokeEffect =
      this.phase === 'playing' &&
      this.grenades.isPointInSmoke(
        _vecA.set(this.playerPos.x, this.playerPos.y + playerEyeHeight, this.playerPos.z)
      );
    });

    // Update Enemy Tactical AI (Single-player or Host-authoritative in Multiplayer; clients interpolate synced batches)
    const aiT0 = performance.now();
    let aiRes: {
      fireEvents: ReturnType<typeof updateEnemiesAI>['fireEvents'];
      alertLevel: 'CLEAR' | 'SUSPICIOUS' | 'ESCALATED' | 'HOSTILE';
      alertTriggered: 'combat' | 'escalated' | 'suspicious' | null;
      snapshots: HudSnapshot['enemies'];
    } = {
      fireEvents: [],
      alertLevel: this.alertLevel,
      alertTriggered: null,
      snapshots: [],
    };

    const combatActive = this.phase === 'playing' && !this.resultTransitionOutcome;
    this.runSubsystem('enemy_ai', () => {
    this.alertCueCooldown = Math.max(0, this.alertCueCooldown - delta);
    const playerThreatLevel = Math.min(
      1,
      0.22 +
        this.playerRecentDamageDealt * 0.008 +
        (this.inCover ? 0 : 0.16) +
        (this.muzzleFlashTimer > 0 ? 0.25 : 0) +
        speedRatio * 0.14
    );
    this.grenades.getActiveDangerZones(this.grenadeDangerZones);
    this.camera.getWorldPosition(this.aiCamPos);
    this.camera.getWorldDirection(this.aiCamFwd);

    if (!this.isMultiplayer) {
      aiRes = updateEnemiesAI(
        this.enemies,
        delta,
        this.elapsed,
        this.playerPos,
        this.crouching,
        this.inCover,
        speedRatio,
        this.raycaster,
        worldTargets,
        this.compound.colliders,
        this.compound.coverSpots,
        this.groundHeightAiCb,
        combatActive,
        this.prone,
        this.cameraYaw,
        playerEyeHeight,
        this.aiDifficulty,
        this.playerRecentDamageDealt,
        playerThreatLevel,
        this.smokeBlockerCb,
        this.grenadeDangerZones,
        this.navGrid,
        this.towerNavMap,
        this.aiCamPos,
        this.aiCamFwd
      );
    } else if (this.mpClient?.isHost) {
      this.mpAiTargets.length = 0;
      const localId = this.mpLocalPlayerId || 'player_1';
      this.mpAiTargets.push({
        id: localId,
        position: this.playerPos,
        alive: combatActive && !this.mpLocalDead,
        crouching: this.crouching,
        prone: this.prone,
        inCover: this.inCover,
        speedRatio,
        recentDamageDealt: this.playerRecentDamageDealt,
        threatLevel: playerThreatLevel,
      });
      for (const rp of this.remotePlayers.values()) {
        this.mpAiTargets.push({
          id: rp.playerId,
          position: rp.pos,
          alive: combatActive && rp.alive && rp.connected,
          crouching: rp.crouching,
          prone: rp.prone,
          inCover: rp.inCover,
          speedRatio: rp.speedRatio,
          recentDamageDealt: 10,
          threatLevel: 0.32 + (rp.firing ? 0.28 : 0) + (rp.inCover ? 0 : 0.14),
        });
      }

      aiRes = stepEnemiesAI(this.enemies, {
        delta,
        elapsed: this.elapsed,
        players: this.mpAiTargets,
        difficulty: this.aiDifficulty,
        raycaster: this.raycaster,
        obstacles: worldTargets,
        colliders: this.compound.colliders,
        coverSpots: this.compound.coverSpots,
        groundHeightAt: this.groundHeightAiCb,
        isPlaying: combatActive,
        smokeVisionBlocked: this.smokeBlockerCb,
        grenadeDangers: this.grenadeDangerZones,
        navGrid: this.navGrid,
        towerNavMap: this.towerNavMap,
        cameraPosition: this.aiCamPos,
        cameraForward: this.aiCamFwd,
      });

      this.mpEnemySendTimer += delta;
      this.mpEnemyHeartbeatTimer += delta;
      if (combatActive && this.mpEnemySendTimer >= 0.08) {
        this.mpEnemySendTimer = 0;
        const fullSweep = this.mpEnemyHeartbeatTimer >= 0.48;
        if (fullSweep) {
          this.mpEnemyHeartbeatTimer = 0;
        }
        const batch: EnemyBatchItem[] = [];
        for (const u of this.enemies) {
          if (u.removedFromScene) continue;
          const prev = this.mpLastEnemySent.get(u.id);
          if (u.state === 'DEAD' && prev?.state === 'DEAD') continue;
          const attackState: EnemyBatchItem['attackState'] =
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
                          : 'idle';
          const changed =
            fullSweep ||
            !prev ||
            Math.abs(u.position.x - prev.x) > 0.03 ||
            Math.abs(u.position.y - prev.y) > 0.03 ||
            Math.abs(u.position.z - prev.z) > 0.03 ||
            Math.abs(u.yaw - prev.yaw) > 0.03 ||
            u.health !== prev.hp ||
            u.state !== prev.state ||
            u.tacticalState !== prev.tacticalState ||
            attackState !== prev.atk ||
            u.weaponId !== prev.weaponId ||
            u.switching !== prev.switching ||
            u.crouching !== prev.crouch ||
            u.inCover !== prev.cover ||
            u.reloading !== prev.reload ||
            u.hitStagger > 0.2;
          if (!changed) continue;
          if (prev) {
            prev.x = u.position.x;
            prev.y = u.position.y;
            prev.z = u.position.z;
            prev.yaw = u.yaw;
            prev.hp = u.health;
            prev.state = u.state;
            prev.tacticalState = u.tacticalState;
            prev.atk = attackState;
            prev.weaponId = u.weaponId;
            prev.switching = u.switching;
            prev.crouch = u.crouching;
            prev.cover = u.inCover;
            prev.reload = u.reloading;
          } else {
            this.mpLastEnemySent.set(u.id, {
              x: u.position.x,
              y: u.position.y,
              z: u.position.z,
              yaw: u.yaw,
              hp: u.health,
              state: u.state,
              tacticalState: u.tacticalState,
              atk: attackState,
              weaponId: u.weaponId,
              switching: u.switching,
              crouch: u.crouching,
              cover: u.inCover,
              reload: u.reloading,
            });
          }
          batch.push({
            id: u.id,
            x: Math.round(u.position.x * 1000) / 1000,
            y: Math.round(u.position.y * 1000) / 1000,
            z: Math.round(u.position.z * 1000) / 1000,
            yaw: Math.round(u.yaw * 1000) / 1000,
            pitchAim: Math.round(u.pitchAim * 1000) / 1000,
            headYaw: Math.round(u.headYaw * 1000) / 1000,
            state: u.state,
            tacticalState: u.tacticalState,
            attackState,
            tacticalRole: u.tacticalRole,
            targetPlayerId: u.targetPlayerId,
            weaponId: u.weaponId,
            sprinting: u.lastSprinting,
            walking: u.lastWalking,
            crouching: u.crouching,
            inCover: u.inCover,
            reloading: u.reloading,
            reloadProgress: u.reloading ? u.reloadTimer / Math.max(0.1, u.reloadDuration) : 0,
            switching: u.switching,
            switchProgress: u.switching ? u.switchTimer / Math.max(0.01, u.switchDuration) : 0,
            airborne: !u.grounded,
            verticalVel: Math.round(u.verticalVel * 100) / 100,
            hitStagger: u.hitStagger,
            hitPart: u.hitPart,
            hitDirX: u.hitDirX,
            health: u.health,
            maxHealth: u.maxHealth,
          });
        }
        if (batch.length > 0) {
          this.mpClient.sendEnemyBatch(batch);
        }
      }

      if (combatActive && aiRes.fireEvents.length > 0) {
        this.mpClient.sendEnemyFireEvents(
          aiRes.fireEvents.map((ev) => ({
            weaponId: ev.weaponId,
            targetPlayerId: ev.targetPlayerId,
            muzzlePos: { x: ev.muzzlePos.x, y: ev.muzzlePos.y, z: ev.muzzlePos.z },
            targetPos: { x: ev.targetPos.x, y: ev.targetPos.y, z: ev.targetPos.z },
            hitPlayer: ev.hitPlayer,
            damage: ev.damage,
          }))
        );
      }
    } else {
      // Non-Host Multiplayer Client: smoothly interpolate enemy rigs toward Host state
      let anyCombat = false;
      let anyEscalated = false;
      let anyAlert = false;
      const obstacles =
        this.worldObstacleTargets.length > 0
          ? this.worldObstacleTargets
          : this.compound.raycastTargets;
      const eyeY = this.playerPos.y + playerEyeHeight;
      updateMinimapEnemyDetection(
        this.enemies,
        this.playerPos,
        eyeY,
        this.cameraYaw,
        this.raycaster,
        obstacles,
        combatActive,
        MINIMAP_DETECTION_RADIUS,
        this.smokeBlockerCb,
        this.compound.colliders,
        this.groundHeightAiCb
      );

      for (const u of this.enemies) {
        if (u.removedFromScene) continue;
        if (u.state === 'DEAD') {
          u.deathTimer = Math.min(1, u.deathTimer + delta * 2.5);
          u.corpseTimer += delta;
          if (u.corpseTimer > 6.5) {
            u.removedFromScene = true;
            this.scene.remove(u.rig.root);
            disposeSoldierRig(u.rig);
          } else {
            updateSoldierPose(u.rig, {
              time: this.elapsed,
              delta,
              speedRatio: 0,
              sprinting: false,
              crouching: false,
              prone: false,
              aiming: false,
              firing: false,
              inCover: false,
              airborne: false,
              verticalVel: 0,
              vaulting: false,
              vaultProgress: 0,
              landingImpact: 0,
              recoil: 0,
              reloading: false,
              reloadProgress: 0,
              healing: false,
              healProgress: 0,
              switching: false,
              switchProgress: 0,
              pitchAim: 0,
              aimYawOffset: 0,
              turnRate: 0,
              hitDirX: u.hitDirX,
              weaponId: u.weaponId,
              dead: true,
              deathProgress: u.deathTimer,
            });
          }
          continue;
        }

        u.hitStagger = Math.max(0, u.hitStagger - delta * 3.4);
        const tgt = this.enemyRemoteTargets.get(u.id);
        let enemySpeedRatio = 0;
        if (tgt) {
          tgt.hitStagger = Math.max(0, tgt.hitStagger - delta * 3.4);
          const dMove = Math.hypot(tgt.x - u.position.x, tgt.z - u.position.z);
          enemySpeedRatio = THREE.MathUtils.clamp(dMove * 4.5, 0, 1);
          const f = 1 - Math.exp(-12 * delta);
          u.position.x = THREE.MathUtils.lerp(u.position.x, tgt.x, f);
          u.position.y = THREE.MathUtils.lerp(u.position.y, tgt.y, f);
          u.position.z = THREE.MathUtils.lerp(u.position.z, tgt.z, f);
          u.yaw = lerpAngle(u.yaw, tgt.yaw, f);
          u.pitchAim = THREE.MathUtils.lerp(u.pitchAim, tgt.pitchAim, f);
          u.headYaw = lerpAngle(u.headYaw, tgt.headYaw, f);
          u.crouching = tgt.crouching;
          u.inCover = tgt.inCover;
          u.reloading = tgt.reloading;
          u.switching = tgt.switching;
          u.verticalVel = tgt.verticalVel;
          u.grounded = !tgt.airborne;
        }
        const isFiring = tgt?.attackState === 'firing';
        const tacticalState = tgt?.tacticalState ?? u.tacticalState;
        const isInvestigating =
          tacticalState === 'SUSPICIOUS' ||
          tacticalState === 'INVESTIGATING' ||
          tacticalState === 'SEARCHING';
        const camDx = u.position.x - this.aiCamPos.x;
        const camDy = u.position.y - this.aiCamPos.y;
        const camDz = u.position.z - this.aiCamPos.z;
        const camDistSq = camDx * camDx + camDy * camDy + camDz * camDz;
        let isRemoteCulled = false;
        if (camDistSq > 95 * 95) {
          isRemoteCulled = true;
        } else if (camDistSq > 20 * 20) {
          const invCamDist = 1 / Math.sqrt(camDistSq);
          const fwdDot =
            (camDx * this.aiCamFwd.x + camDy * this.aiCamFwd.y + camDz * this.aiCamFwd.z) * invCamDist;
          if (fwdDot < -0.24) {
            isRemoteCulled = true;
          }
        }
        u.rig.root.position.copy(u.position);
        u.rig.root.rotation.y = u.yaw;
        updateSoldierPose(u.rig, {
          time: this.elapsed + u.position.x * 0.3,
          delta,
          speedRatio: enemySpeedRatio,
          sprinting: tgt?.sprinting ?? false,
          walking: tgt?.walking ?? false,
          crouching: u.crouching,
          prone: false,
          aiming:
            (u.state === 'COMBAT' || u.state === 'TAKE_COVER' || u.state === 'ALERT') &&
            !u.reloading &&
            !u.switching,
          firing: isFiring,
          investigating: isInvestigating,
          alertReacting: tgt?.attackState === 'alerting',
          inCover: u.inCover,
          airborne: Boolean(tgt?.airborne),
          verticalVel: tgt?.verticalVel ?? 0,
          vaulting: false,
          vaultProgress: 0,
          landingImpact: 0,
          recoil: isFiring ? 0.45 : 0,
          reloading: u.reloading,
          reloadProgress: tgt?.reloadProgress ?? 0,
          healing: false,
          healProgress: 0,
          switching: Boolean(tgt?.switching),
          switchProgress: tgt?.switchProgress ?? 0,
          pitchAim: u.pitchAim,
          headYaw: u.headYaw,
          aimYawOffset: u.headYaw,
          turnRate: 0,
          hitStagger: Math.max(u.hitStagger, tgt?.hitStagger ?? 0),
          hitPart: u.hitStagger >= (tgt?.hitStagger ?? 0) ? u.hitPart : (tgt?.hitPart ?? 'body'),
          hitDirX: u.hitStagger >= (tgt?.hitStagger ?? 0) ? u.hitDirX : (tgt?.hitDirX ?? 0),
          wounded: u.health < u.maxHealth * 0.45,
          weaponId: u.weaponId,
          dead: false,
          deathProgress: 0,
          culled: isRemoteCulled,
        });
        if (u.state === 'COMBAT' || u.state === 'CHASE' || u.state === 'TAKE_COVER') {
          anyCombat = true;
          if (u.rig.alertIndicator) u.rig.alertIndicator.visible = true;
          u.rig.alertMaterial?.color.setHex(0xef4444);
        } else if (u.state === 'ALERT' || isInvestigating) {
          anyAlert = true;
          if (tacticalState === 'ALERT' || tacticalState === 'SEARCHING') {
            anyEscalated = true;
          }
          if (u.rig.alertIndicator) u.rig.alertIndicator.visible = true;
          u.rig.alertMaterial?.color.setHex(
            tacticalState === 'SEARCHING' ? 0xfb923c : 0xf59e0b
          );
        } else {
          if (u.rig.alertIndicator) u.rig.alertIndicator.visible = false;
        }
      }

      aiRes = {
        fireEvents: [],
        alertLevel: anyCombat
          ? 'HOSTILE'
          : anyEscalated
            ? 'ESCALATED'
            : anyAlert
              ? 'SUSPICIOUS'
              : 'CLEAR',
        alertTriggered: null,
        snapshots: this.enemies.map((u) => ({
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
        })),
      };
    }

    this.updateEnemyVisibilityAndLod();

    // Smoothly animate swinging doors & allow moving AI units to push through closed doorways cleanly
    if (combatActive && (!this.isMultiplayer || this.mpClient?.isHost)) {
      for (let dIdx = 0; dIdx < this.doors.length; dIdx++) {
        const door = this.doors[dIdx];
        if (!door.isOpen) {
          for (let eIdx = 0; eIdx < this.enemies.length; eIdx++) {
            const u = this.enemies[eIdx];
            if (u.state === 'DEAD' || u.removedFromScene) continue;
            if (u.state !== 'PATROL' && u.state !== 'CHASE' && u.state !== 'TAKE_COVER') continue;
            if (Math.abs(u.position.y - door.hingeY) > 1.8) continue;
            const dHoriz = Math.hypot(u.position.x - door.triggerPos.x, u.position.z - door.triggerPos.z);
            if (dHoriz <= 1.55) {
              setDoorOpenState(door, true, false);
              if (this.isMultiplayer) {
                this.mpClient?.sendDoorToggle(door.id, true);
              }
              break;
            }
          }
        }
      }
    }
    for (let i = 0; i < this.doors.length; i++) {
      updateDoorAnimation(this.doors[i], delta);
    }

    this.lastAiMs = performance.now() - aiT0;

    // Track newly alerted enemies authoritatively (Single Player or Multiplayer Host)
    if (combatActive && (!this.isMultiplayer || this.mpClient?.isHost)) {
      for (const u of this.enemies) {
        if (u.state === 'DEAD') continue;
        if (
          (u.state === 'ALERT' ||
            u.state === 'CHASE' ||
            u.state === 'COMBAT' ||
            u.state === 'TAKE_COVER' ||
            u.detectedPlayer) &&
          !this.alertedEnemyIds.has(u.id)
        ) {
          this.alertedEnemyIds.add(u.id);
          this.enemiesAlerted += 1;
          this.spawnAlertPulse(
            u.position,
            u.state === 'COMBAT' || u.state === 'CHASE'
          );
          if (!this.isMultiplayer) {
            this.scoreManager.recordEnemyAlerted('player_1');
          } else if (this.isMultiplayer && this.mpClient?.isHost) {
            this.mpClient.sendEnemyAlerted(u.id, u.targetPlayerId || this.mpLocalPlayerId || '');
          }
        }
      }
    }

    this.alertLevel = aiRes.alertLevel;
    if (aiRes.alertTriggered && combatActive && this.alertCueCooldown <= 0) {
      this.audio.playEnemyAlertCue(aiRes.alertTriggered);
      this.alertCueCooldown =
        aiRes.alertTriggered === 'combat'
          ? 2.2
          : aiRes.alertTriggered === 'escalated'
            ? 2.8
            : 3.6;
    }

    for (const ev of aiRes.fireEvents) {
      try {
        this.spawnTracer(ev.muzzlePos, ev.targetPos, 0xff8a65);
        this.audio.playGunshot(ev.weaponId, Math.max(2, ev.distance * 0.85));
        if (!ev.hitPlayer && ev.hitSurface && ev.hitNormal) {
          this.spawnSurfaceImpact(ev.targetPos, ev.hitNormal, ev.hitSurface, ev.hitDistance ?? ev.distance);
        }
      } catch {
        // ignore isolated tracer/audio error
      }
      const isLocalTarget =
        !this.isMultiplayer || !ev.targetPlayerId || ev.targetPlayerId === this.mpLocalPlayerId;
      if (ev.hitPlayer && combatActive && isLocalTarget && !this.mpLocalDead) {
        this.damageFlashAlpha = 0.68;
        this.applyLocalHitFlinch(ev.muzzlePos.x, ev.muzzlePos.z, ev.damage >= 35 ? 0.8 : 0.55);
        this.audio.playBulletImpact('flesh', 1);
        this.triggerHaptic(28);

        if (!this.isMultiplayer) {
          this.damageTaken += ev.damage;
          // Armor absorbs incoming damage first; remaining overflow reduces HP cleanly
          const absorbed = Math.min(this.armor, ev.damage);
          this.armor = Math.max(0, this.armor - absorbed);
          const remainingDamage = Math.max(0, ev.damage - absorbed);
          this.health = Math.max(0, this.health - remainingDamage);
        }

        // Record attacker directional hit indicator (subtle peripheral chevron pointing toward shooter)
        this.damageIndicatorSeq++;
        this.damageIndicators.push({
          id: this.damageIndicatorSeq,
          attackerX: ev.muzzlePos.x,
          attackerZ: ev.muzzlePos.z,
          alpha: 1.0,
        });
        if (this.damageIndicators.length > 6) {
          this.damageIndicators.shift();
        }

        if (!this.isMultiplayer && this.health <= 0) {
          this.handlePlayerDeath('Eliminated by hostile forces');
          break;
        }
      }
    }
    });

    // Stabilized Over-the-Shoulder Camera Orbit & FOV Damping (or Lobby / Spectate Camera)
    this.runSubsystem('nonplaying_camera', () => {
    if (this.phase === 'lobby') {
      const lobbyAspect = Math.max(0.85, this.camera.aspect || 1.77);
      const camZ = lobbyAspect < 1.35 ? 80.6 : 79.1;
      const targetLobbyFov = lobbyAspect < 1.35 ? 62 : 52;
      if (Math.abs(this.currentFov - targetLobbyFov) > 0.05) {
        this.currentFov = THREE.MathUtils.damp(this.currentFov, targetLobbyFov, 10, delta);
        this.camera.fov = this.currentFov;
        this.camera.updateProjectionMatrix();
      }
      const padY = this.floorHeightAt(-7.5, 73.8, 5);
      _camDesired.set(-7.5, padY + 1.62, camZ);
      _camTarget.set(-7.5, padY + 1.18, 73.8);
      this.camera.position.lerp(_camDesired, 1 - Math.exp(-10 * delta));
      this.camera.lookAt(_camTarget);
      this.camera.updateMatrixWorld(true);
    } else if (this.isMultiplayer && this.mpLocalDead && this.mpSpectatePlayerId) {
      const specRp = this.remotePlayers.get(this.mpSpectatePlayerId);
      if (specRp && specRp.alive) {
        const backX = -Math.sin(specRp.yaw);
        const backZ = -Math.cos(specRp.yaw);
        _camDesired.set(
          specRp.pos.x + backX * 3.1,
          specRp.pos.y + 2.05,
          specRp.pos.z + backZ * 3.1
        );
        _camTarget.set(
          specRp.pos.x + Math.sin(specRp.yaw) * 14,
          specRp.pos.y + 1.35,
          specRp.pos.z + Math.cos(specRp.yaw) * 14
        );
        this.camera.position.lerp(_camDesired, 1 - Math.exp(-8 * delta));
        this.camera.lookAt(_camTarget);
        this.camera.updateMatrixWorld(true);
      }
    } else if (!(this.phase === 'playing' && !this.mpLocalDead && !this.resultTransitionOutcome)) {
      const activeEff = this.getEffectiveStats(this.activeWeapon);
      const targetFov = this.aiming ? activeEff.adsFov : this.onZipline ? 61 : this.sprinting ? 63 : 56;
      const fovDampLambda = this.aiming ? 12 * activeEff.adsSpeedMult : 12;
      if (Math.abs(this.currentFov - targetFov) > 0.05) {
        this.currentFov = THREE.MathUtils.damp(this.currentFov, targetFov, fovDampLambda, delta);
        this.camera.fov = this.currentFov;
        this.camera.updateProjectionMatrix();
      }

      this.camFollowPos.x = THREE.MathUtils.damp(this.camFollowPos.x, this.playerPos.x, 55, delta);
      this.camFollowPos.z = THREE.MathUtils.damp(this.camFollowPos.z, this.playerPos.z, 55, delta);
      this.camFollowPos.y = THREE.MathUtils.damp(this.camFollowPos.y, this.playerPos.y, 24, delta);
      if (Math.hypot(this.playerPos.x - this.camFollowPos.x, this.playerPos.z - this.camFollowPos.z) < 0.002) {
        this.camFollowPos.x = this.playerPos.x;
        this.camFollowPos.z = this.playerPos.z;
      }

      this.computeDesiredCamera(_camDesired, _camTarget, false, delta);
      this.camera.position.copy(_camDesired);
      this.camera.lookAt(_camTarget);
      this.camera.updateMatrixWorld(true);
    }
    });

    // Frame-accurate enemy crosshair detection & shadow frustum anchor
    this.runSubsystem('crosshair_shadows', () => {
    if (
      this.aiming ||
      this.mouseDownLeft ||
      this.mobileInput.firing ||
      (this.frameCounter & 1) === 0
    ) {
      const hitUnit = this.detectCrosshairEnemy();
      this.crosshairEnemyId = hitUnit ? hitUnit.id : null;
      this.targetOnEnemy = hitUnit !== null;
    }

    // Keep Directional Sun Shadow Frustum snapped near player only on >= 1.0m movement deltas
    const sunAnchorX = Math.round(this.playerPos.x);
    const sunAnchorZ = Math.round(this.playerPos.z);
    let sunMoved = false;
    if (
      Math.abs(sunAnchorX - this.lastSunAnchorX) >= 1 ||
      Math.abs(sunAnchorZ - this.lastSunAnchorZ) >= 1
    ) {
      this.lastSunAnchorX = sunAnchorX;
      this.lastSunAnchorZ = sunAnchorZ;
      this.sunLight.position.set(sunAnchorX + 58, 72, sunAnchorZ + 44);
      this.sunLight.target.position.set(sunAnchorX, 0, sunAnchorZ);
      this.sunLight.target.updateMatrixWorld();
      sunMoved = true;
    }
    if (
      !this.isSoftwareGl &&
      this.renderer.shadowMap.enabled &&
      (sunMoved || (this.frameCounter & 1) === 0)
    ) {
      this.renderer.shadowMap.needsUpdate = true;
    }
    });

    // Emit immediately when enemy crosshair state flips; otherwise throttle HUD sync (~13Hz active, ~6Hz menus)
    this.runSubsystem('hud_emit', () => {
      this.hudThrottle += delta;
      const hudInterval = this.phase === 'playing' ? 0.075 : 0.16;
      if (this.targetOnEnemy !== this.prevTargetOnEnemy || this.hudThrottle >= hudInterval) {
        this.prevTargetOnEnemy = this.targetOnEnemy;
        this.hudThrottle = 0;
        this.emitHud(aiRes.snapshots);
      }
    });

    this.ensureFinitePlayerState();
  }

  private findNearestCover(): string | null {
    for (const spot of this.compound.coverSpots) {
      if (this.playerPos.distanceTo(spot.position) < 2.2) {
        return spot.label;
      }
    }
    const nearbyCols = this.queryNearbyColliders(this.playerPos.x, this.playerPos.z, 1.5);
    for (const box of nearbyCols) {
      if (box.tag === 'fence') continue;
      if (this.playerPos.y + 1.4 < box.minY || this.playerPos.y > box.maxY) continue;
      const cx = THREE.MathUtils.clamp(this.playerPos.x, box.minX, box.maxX);
      const cz = THREE.MathUtils.clamp(this.playerPos.z, box.minZ, box.maxZ);
      const dist = Math.hypot(this.playerPos.x - cx, this.playerPos.z - cz);
      if (dist < 1.35) {
        if (box.tag === 'sandbag') return 'Sandbags';
        if (box.tag === 'cover') return 'Concrete Barrier';
        if (box.tag === 'truck' || box.tag === 'vehicle_4x4') return 'Armored Vehicle';
        if (box.tag === 'crate') return 'Supply Crates';
        return 'Structure Wall';
      }
    }
    return null;
  }

  private completeMissionObjective(obj: MissionObjective) {
    if (obj.completed) return;
    obj.completed = true;
    this.audio.playRadioCue();
    this.triggerHaptic(18);
    this.syncObjectiveMarkerVisibility();

    if (this.isMultiplayer) {
      this.mpClient?.sendCompleteObjective(obj.id, obj.title);
    } else {
      const contrib = this.scoreManager.recordObjectiveContribution('player_1', obj.id);
      if (contrib.awarded) {
        const spPlayer = this.scoreManager.getPlayer('player_1');
        if (spPlayer) {
          this.localScore = spPlayer.totalScore;
          this.localObjectiveContribution = spPlayer.objectiveContribution;
        }
        this.pushScorePopup(contrib.points, 'OBJECTIVE', []);
      }
    }
    this.emitHud();
  }

  private detectNearbyZipline() {
    this.nearbyZipline = null;
    this.nearbyZiplineLabel = null;
    if (this.phase !== 'playing' || this.onZipline || this.vaulting || this.prone) return;

    let bestDist = Infinity;
    for (const zDef of this.compound.ziplines) {
      const dA = Math.hypot(this.playerPos.x - zDef.endA.x, this.playerPos.z - zDef.endA.z);
      const dyA = Math.abs(this.playerPos.y - (zDef.endA.y - 1.1));
      if (dA <= 3.35 && dyA <= 2.4 && dA < bestDist) {
        bestDist = dA;
        this.nearbyZipline = zDef;
        this.nearbyZiplineToB = true;
        this.nearbyZiplineLabel = zDef.labelToB;
      }

      const dB = Math.hypot(this.playerPos.x - zDef.endB.x, this.playerPos.z - zDef.endB.z);
      const dyB = Math.abs(this.playerPos.y - (zDef.endB.y - 1.1));
      if (dB <= 3.35 && dyB <= 2.4 && dB < bestDist) {
        bestDist = dB;
        this.nearbyZipline = zDef;
        this.nearbyZiplineToB = false;
        this.nearbyZiplineLabel = zDef.labelToA;
      }
    }
  }

  private detectNearbyDoor() {
    this.nearbyDoor = null;
    if (
      this.phase !== 'playing' ||
      this.onZipline ||
      this.vaulting ||
      this.mpLocalDead ||
      this.resultTransitionOutcome !== null
    ) {
      return;
    }

    let bestDist = 2.65;
    for (const door of this.doors) {
      const dy = Math.abs(this.playerPos.y - door.hingeY);
      if (dy > 1.8) continue;
      const dist = Math.hypot(this.playerPos.x - door.triggerPos.x, this.playerPos.z - door.triggerPos.z);
      if (dist <= bestDist) {
        bestDist = dist;
        this.nearbyDoor = door;
      }
    }
  }

  public toggleDoor(doorId: string) {
    if (this.phase !== 'playing' || this.mpLocalDead || this.resultTransitionOutcome !== null) return;
    const door = this.doorMap.get(doorId);
    if (!door) return;
    this.audio.unlock();
    const nextOpen = !door.isOpen;
    setDoorOpenState(door, nextOpen, false);
    if (!nextOpen) {
      this.resolveHorizontalCollisions(this.playerPos);
    }
    this.audio.playDoorToggle(nextOpen);
    this.triggerHaptic(10);
    const actorSoundId =
      this.isMultiplayer && this.mpLocalPlayerId ? this.mpLocalPlayerId : 'player_1';
    const quietDoor = this.crouching || this.prone;
    _vecA.set(door.triggerPos.x, door.triggerPos.y, door.triggerPos.z);
    alertEnemiesBySound(
      this.enemies,
      _vecA,
      quietDoor ? STEALTH_SOUND_CONFIG.doorToggleRadius * 0.45 : STEALTH_SOUND_CONFIG.doorToggleRadius,
      actorSoundId,
      { kind: 'door', suspicionScale: quietDoor ? 0.55 : 1.0 }
    );
    if (this.isMultiplayer) {
      this.mpClient?.sendDoorToggle(door.id, nextOpen);
    }
    this.hudThrottle = 0;
    this.emitHud();
  }

  public applyRemoteDoorState(doorId: string, open: boolean) {
    const door = this.doorMap.get(doorId);
    if (!door || door.isOpen === open) return;
    setDoorOpenState(door, open, false);
    if (!open && this.phase === 'playing') {
      this.resolveHorizontalCollisions(this.playerPos);
    }
    const dist = Math.hypot(this.playerPos.x - door.triggerPos.x, this.playerPos.z - door.triggerPos.z);
    if (dist <= 24) {
      this.audio.playDoorToggle(open);
    }
    if (this.mpClient?.isHost && this.phase === 'playing') {
      _vecA.set(door.triggerPos.x, door.triggerPos.y, door.triggerPos.z);
      alertEnemiesBySound(
        this.enemies,
        _vecA,
        STEALTH_SOUND_CONFIG.doorToggleRadius,
        'remote_teammate',
        { kind: 'door', suspicionScale: 0.9 }
      );
    }
    this.hudThrottle = 0;
    this.emitHud();
  }

  private startZiplineTraversal() {
    if (!this.nearbyZipline || this.onZipline || this.vaulting || this.phase !== 'playing') return;
    this.audio.unlock();
    const zDef = this.nearbyZipline;
    const startAnchor = this.nearbyZiplineToB ? zDef.endA : zDef.endB;
    const endAnchor = this.nearbyZiplineToB ? zDef.endB : zDef.endA;
    const landAnchor = this.nearbyZiplineToB ? zDef.landB : zDef.landA;

    this.ziplineDef = zDef;
    this.ziplineMountPos.copy(this.playerPos);
    this.ziplineStart.set(startAnchor.x, startAnchor.y, startAnchor.z);
    this.ziplineEnd.set(endAnchor.x, endAnchor.y, endAnchor.z);
    this.ziplineLand.set(landAnchor.x, landAnchor.y, landAnchor.z);

    const dx = this.ziplineEnd.x - this.ziplineStart.x;
    const dy = this.ziplineEnd.y - this.ziplineStart.y;
    const dz = this.ziplineEnd.z - this.ziplineStart.z;
    const dist = Math.hypot(dx, dy, dz);
    this.ziplineDuration = Math.max(0.85, dist / 13.5);
    this.ziplineYaw = Math.atan2(dx, dz);
    this.ziplineProgress = 0;
    this.onZipline = true;

    this.nearbyZipline = null;
    this.nearbyZiplineLabel = null;
    this.crouching = false;
    this.prone = false;
    this.sprinting = false;
    this.sprintLocked = false;
    this.coverLock = false;
    this.inCover = false;
    this.coverLabel = null;
    this.mobileAimActive = false;
    this.aiming = false;
    if (this.reloading) {
      this.audio.cancelReload();
    }
    this.reloading = false;
    this.reloadTimer = 0;
    this.cancelHealing(false);
    this.cancelGrenadeThrow(false);
    this.grounded = false;
    this.verticalVel = 0;
    this.audio.playWeaponSwitch();
    this.audio.playFootstep(false, true);
    this.triggerHaptic(12);
    this.hudThrottle = 0;
    this.emitHud();
  }

  private getNearbyObjective(): MissionObjective | null {
    const activeIdx = this.getActiveObjectiveIndex();
    if (activeIdx < 0) return null;
    const obj = this.compound.objectives[activeIdx];
    if (obj.type === 'reach') return null;
    const dist = Math.hypot(
      this.playerPos.x - obj.x,
      (this.playerPos.y - obj.y) * 0.65,
      this.playerPos.z - obj.z
    );
    return dist <= (obj.radius ?? 4.8) ? obj : null;
  }

  private getInsideAreaLabel(): string | null {
    if (this.playerPos.y < -0.6) return 'Underground Command Bunker';
    for (const z of this.compound.buildingsZones) {
      if (z.minY !== undefined && this.playerPos.y < z.minY) continue;
      if (
        this.playerPos.x >= z.minX &&
        this.playerPos.x <= z.maxX &&
        this.playerPos.z >= z.minZ &&
        this.playerPos.z <= z.maxZ
      ) {
        return z.label;
      }
    }
    for (const sec of MAP1_FOUNDATION.sectors) {
      if (
        this.playerPos.x >= sec.bounds.minX &&
        this.playerPos.x <= sec.bounds.maxX &&
        this.playerPos.z >= sec.bounds.minZ &&
        this.playerPos.z <= sec.bounds.maxZ
      ) {
        return sec.name;
      }
    }
    if (Math.abs(this.playerPos.x) < 88 && this.playerPos.z > -92 && this.playerPos.z < 48) {
      return 'Iron Ridge Compound';
    }
    return 'South Overlook Ridge';
  }

  private emitHud(enemySnaps?: HudSnapshot['enemies']) {
    const spec = WEAPONS[this.activeWeapon];
    const eff = this.getEffectiveStats(this.activeWeapon);
    const stanceSpreadMult = this.aiming
      ? 1.0
      : this.sprinting
        ? 1.45
        : this.prone
          ? 0.58
          : this.crouching
            ? 0.72
            : 1.0;
    const spread =
      (this.aiming ? eff.spreadAds : eff.spreadBase * stanceSpreadMult) + this.recoil * 0.018;
    const alive = this.enemies.filter((u) => u.state !== 'DEAD').length;

    let snaps = enemySnaps;
    if (!snaps) {
      this.hudFallbackSnaps.length = this.enemies.length;
      for (let i = 0; i < this.enemies.length; i++) {
        const u = this.enemies[i];
        let slot = this.hudFallbackSnaps[i];
        if (!slot) {
          slot = {
            id: u.id,
            x: u.position.x,
            z: u.position.z,
            yaw: u.yaw,
            state: u.state,
            role: u.role,
            detected: u.minimapDetected,
          };
          this.hudFallbackSnaps[i] = slot;
        } else {
          slot.id = u.id;
          slot.x = u.position.x;
          slot.z = u.position.z;
          slot.yaw = u.yaw;
          slot.state = u.state;
          slot.role = u.role;
          slot.detected = u.minimapDetected;
        }
      }
      snaps = this.hudFallbackSnaps;
    }

    const activeObjectiveIdx = this.getActiveObjectiveIndex();
    const activeObj = activeObjectiveIdx >= 0 ? this.compound.objectives[activeObjectiveIdx] : null;
    const minimapMarkers: MinimapMarker[] = [];
    if (activeObj && !activeObj.completed) {
      minimapMarkers.push({
        id: `obj_${activeObj.id}`,
        type: 'objective',
        x: activeObj.x,
        z: activeObj.z,
        label: activeObj.title,
        active: true,
        color: activeObj.requiresPrior ? '#38bdf8' : '#f59e0b',
      });
    }
    const healthPlusPickup = this.worldPickups.find(
      (p) => p.kind === 'health_plus' && !p.collected
    );
    if (healthPlusPickup) {
      minimapMarkers.push({
        id: healthPlusPickup.id,
        type: 'medkit',
        x: healthPlusPickup.position.x,
        z: healthPlusPickup.position.z,
        label: 'Medical Aid (+)',
        color: '#22c55e',
      });
    }

    const displayedEnemyUnit =
      (this.crosshairEnemyId ? this.enemyMap.get(this.crosshairEnemyId) : undefined) ||
      (this.lastDamagedTimer > 0 && this.lastDamagedEnemyId
        ? this.enemyMap.get(this.lastDamagedEnemyId)
        : undefined);
    const targetEnemy =
      displayedEnemyUnit && (displayedEnemyUnit.state !== 'DEAD' || displayedEnemyUnit.visualHealth > 0.5)
        ? {
            id: displayedEnemyUnit.id,
            health: Math.max(0, Math.ceil(displayedEnemyUnit.health)),
            maxHealth: displayedEnemyUnit.maxHealth,
            visualHealth: Math.max(0, displayedEnemyUnit.visualHealth),
            role: displayedEnemyUnit.role,
          }
        : null;

    let nearbyWeaponPickup: NearbyWeaponPickup | null = null;
    if (this.nearbyWeaponPickup && !this.nearbyWeaponPickup.collected) {
      const wp = this.nearbyWeaponPickup;
      const specWp = WEAPONS[wp.weaponId];
      nearbyWeaponPickup = {
        id: wp.id,
        weaponId: wp.weaponId,
        name: specWp.name,
        shortLabel: specWp.shortLabel,
        category: specWp.category,
        slotsFull: !this.weaponSlots.includes(null),
        alreadyEquipped: this.weaponSlots.includes(wp.weaponId),
        attachments: [...wp.attachments],
      };
    }

    let nearbySupplyPickup: NearbySupplyPickup | null = null;
    if (this.nearbySupplyPickup && !this.nearbySupplyPickup.collected) {
      const sp = this.nearbySupplyPickup;
      if (sp.kind === 'health_plus') {
        const canPickup = this.health < this.maxHealth;
        nearbySupplyPickup = {
          id: sp.id,
          kind: 'health_plus',
          name: `PLUS (+) Health (+${sp.amount})`,
          sublabel: canPickup ? 'Health Room · F / Tap' : 'Health Full',
          amount: sp.amount,
          canPickup,
        };
      } else if (sp.kind === 'armor') {
        const canPickup = this.armor < this.maxArmor;
        nearbySupplyPickup = {
          id: sp.id,
          kind: 'armor',
          name: `Armor Plate (+${sp.amount})`,
          sublabel: canPickup ? 'Tap or Press F' : 'Armor Full',
          amount: sp.amount,
          canPickup,
        };
      } else if (sp.kind === 'medkit') {
        const canPickup = this.medkits < this.maxMedkits;
        nearbySupplyPickup = {
          id: sp.id,
          kind: 'medkit',
          name: `Field Medkit (+${sp.amount})`,
          sublabel: canPickup ? 'Tap or Press F' : 'Medkits Full',
          amount: sp.amount,
          canPickup,
        };
      } else if (sp.kind === 'grenade') {
        const gType = sp.grenadeType || 'frag';
        const spec = GRENADES[gType];
        const canPickup = this.throwables[gType] < MAX_THROWABLES[gType];
        nearbySupplyPickup = {
          id: sp.id,
          kind: 'grenade',
          grenadeType: gType,
          name: `${spec.name} (+${sp.amount})`,
          sublabel: canPickup ? 'Tap or Press F' : 'Pouch Full',
          amount: sp.amount,
          canPickup,
        };
      } else if (sp.kind === 'special') {
        if (sp.specialId === 'thermal_cell') {
          const canPickup = this.thermalBattery < 99;
          nearbySupplyPickup = {
            id: sp.id,
            kind: 'special',
            specialId: 'thermal_cell',
            name: `Thermal Cell (+${sp.amount}%)`,
            sublabel: canPickup ? 'Special · F / Tap' : 'Battery Full',
            amount: sp.amount,
            canPickup,
          };
        } else {
          const target = this.findBestAttachmentTarget(sp.attachmentId);
          nearbySupplyPickup = {
            id: sp.id,
            kind: 'special',
            specialId: 'attachment_kit',
            attachmentId: target?.attachmentId ?? sp.attachmentId,
            name: target
              ? `${ATTACHMENTS[target.attachmentId].shortLabel} Kit`
              : 'Field Mod Kit',
            sublabel: target ? 'Special · F / Tap' : 'Mods Equipped',
            amount: 1,
            canPickup: Boolean(target),
          };
        }
      }
    }

    const fwdX = Math.sin(this.cameraYaw);
    const fwdZ = Math.cos(this.cameraYaw);
    const rightX = -Math.cos(this.cameraYaw);
    const rightZ = Math.sin(this.cameraYaw);
    const damageIndicators: DamageIndicatorHud[] = this.damageIndicators.map((d) => {
      const dx = d.attackerX - this.playerPos.x;
      const dz = d.attackerZ - this.playerPos.z;
      const localRight = dx * rightX + dz * rightZ;
      const localFwd = dx * fwdX + dz * fwdZ;
      const angleDeg = (Math.atan2(localRight, localFwd) * 180) / Math.PI;
      return {
        id: d.id,
        angleDeg,
        alpha: Math.min(1, Math.max(0, d.alpha)),
      };
    });

      const lobbyBadges: LobbyPlayerBadge[] = [];
      if (this.phase === 'lobby') {
        this.camera.updateMatrixWorld(true);
        for (const slot of this.mpLobbySlots) {
          if (!slot.playerId) continue;
          this.projScratch.set(slot.position.x, slot.position.y + 2.08, slot.position.z);
          this.projScratch.project(this.camera);
          const visible =
            this.projScratch.z < 1 &&
            this.projScratch.x >= -1.05 &&
            this.projScratch.x <= 1.05 &&
            this.projScratch.y >= -1.05 &&
            this.projScratch.y <= 1.05;
          lobbyBadges.push({
            slotIndex: slot.slotIndex,
            playerId: slot.playerId,
            displayName: slot.displayName || `OPERATOR ${slot.slotIndex + 1}`,
            isHost: slot.isHost,
            ready: slot.ready,
            connected: slot.connected,
            isLocal: slot.playerId === this.mpLocalPlayerId,
            screenX: (this.projScratch.x + 1) * 0.5,
            screenY: (1 - this.projScratch.y) * 0.5,
            visible,
          });
        }
      }

      const teammates: TeammateHudInfo[] = [];
      if (this.isMultiplayer && (this.phase === 'playing' || this.phase === 'countdown')) {
        this.camera.updateMatrixWorld(true);
        const localSlotIdx =
          this.mpMeeting?.slots.find((s) => s.playerId === this.mpLocalPlayerId)?.slotIndex ?? 0;
        const localSurv = this.localSurvivalFrozenAt ?? this.elapsed;
        teammates.push({
          playerId: this.mpLocalPlayerId || 'local',
          slotIndex: localSlotIdx,
          isLocal: true,
          displayName: this.localAppearance.displayName,
          isHost: Boolean(this.mpClient?.isHost),
          connected: true,
          alive: !this.mpLocalDead,
          health: Math.max(0, Math.ceil(this.health)),
          maxHealth: this.maxHealth,
          armor: Math.max(0, Math.ceil(this.armor)),
          score: this.localScore,
          kills: this.kills,
          assists: this.localAssists,
          stealthKills: this.localStealthKills,
          deaths: this.localDeaths,
          damageDealt: Math.round(this.localDamageDealt),
          damageReceived: Math.round(this.damageTaken),
          objectiveContribution: this.localObjectiveContribution,
          survivalSeconds: localSurv,
          activeWeapon: this.activeWeapon,
          x: this.playerPos.x,
          z: this.playerPos.z,
          yaw: this.playerYaw,
          screenX: 0.5,
          screenY: 0.5,
          visible: false,
        });

        for (const rp of this.remotePlayers.values()) {
          this.projScratch.set(rp.pos.x, rp.pos.y + 2.02, rp.pos.z);
          this.projScratch.project(this.camera);
          const visible =
            this.projScratch.z < 1 &&
            this.projScratch.x >= -0.98 &&
            this.projScratch.x <= 0.98 &&
            this.projScratch.y >= -0.98 &&
            this.projScratch.y <= 0.98;
          teammates.push({
            playerId: rp.playerId,
            slotIndex: rp.slotIndex,
            isLocal: false,
            displayName: rp.displayName,
            isHost: rp.isHost,
            connected: rp.connected,
            alive: rp.alive,
            health: rp.health,
            maxHealth: rp.maxHealth,
            armor: rp.armor,
            score: rp.score,
            kills: rp.kills,
            assists: rp.assists,
            stealthKills: rp.stealthKills,
            deaths: rp.deaths,
            damageDealt: rp.damageDealt,
            damageReceived: rp.damageReceived,
            objectiveContribution: rp.objectiveContribution,
            survivalSeconds: rp.alive ? this.elapsed : rp.survivalSeconds,
            activeWeapon: rp.activeWeapon,
            x: rp.pos.x,
            z: rp.pos.z,
            yaw: rp.yaw,
            screenX: (this.projScratch.x + 1) * 0.5,
            screenY: (1 - this.projScratch.y) * 0.5,
            visible,
          });
        }
        teammates.sort((a, b) => a.slotIndex - b.slotIndex);
      }

      const scoreboardPlayers: PlayerScoreData[] = this.isMultiplayer
        ? teammates
            .map((tm) => {
              const p = createPlayerScoreData({
                playerId: tm.playerId,
                slotIndex: (Math.max(0, Math.min(3, tm.slotIndex)) as 0 | 1 | 2 | 3),
                displayName: tm.displayName,
                isHost: tm.isHost,
                connected: tm.connected,
                alive: tm.alive,
              });
              p.totalScore = tm.score;
              p.kills = tm.kills;
              p.assists = tm.assists;
              p.stealthKills = tm.stealthKills;
              p.deaths = tm.deaths;
              p.damageDealt = tm.damageDealt;
              p.damageReceived = tm.damageReceived;
              p.objectiveContribution = tm.objectiveContribution;
              p.survivalSeconds = tm.survivalSeconds;
              p.rewards = createEmptyRewards();
              return p;
            })
            .sort((a, b) => {
              if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
              if (b.kills !== a.kills) return b.kills - a.kills;
              return a.slotIndex - b.slotIndex;
            })
        : (() => {
            this.scoreManager.syncSurvivalTimes(this.elapsed);
            return this.scoreManager.getSortedScoreboard();
          })();

      const resolvedTeamScore = this.isMultiplayer
        ? this.mpTeamScore
        : this.scoreManager.teamScore;

      const downedSpectatingName =
        this.isMultiplayer && this.mpLocalDead && this.phase === 'playing' && !this.resultTransitionOutcome
          ? this.remotePlayers.get(this.mpSpectatePlayerId || '')?.displayName || 'SQUAD'
          : null;

      const resolvedEnemiesTotal = this.isMultiplayer && this.mpEnemiesTotal > 0 ? this.mpEnemiesTotal : this.enemies.length;
      const resolvedEnemiesRemaining = this.isMultiplayer && this.mpEnemiesTotal > 0 ? this.mpEnemiesRemaining : alive;

      this.onHudUpdate({
      phase: this.phase,
      countdownSeconds: this.countdownSeconds,
      goBannerVisible: this.goBannerTimer > 0,
      missionNumber: this.missionNumber,
      missionTitle: this.missionTitle,
      health: Math.max(0, Math.ceil(this.health)),
      visualHealth: Math.max(0, Math.min(this.maxHealth, this.visualHealth)),
      maxHealth: this.maxHealth,
      armor: Math.max(0, Math.ceil(this.armor)),
      visualArmor: Math.max(0, Math.min(this.maxArmor, this.visualArmor)),
      maxArmor: this.maxArmor,
      medkits: this.medkits,
      maxMedkits: this.maxMedkits,
      healing: this.healing,
      healProgress: this.healing ? Math.min(1, this.healTimer / Math.max(0.1, this.healDuration)) : 0,
      stamina: Math.round(this.stamina),
      crouching: this.crouching,
      prone: this.prone,
      sprinting: this.sprinting,
      sprintLocked: this.sprintLocked,
      grounded: this.grounded,
      vaulting: this.vaulting,
      canVault: Boolean(
        this.phase === 'playing' &&
          !this.resultTransitionOutcome &&
          this.vaultCandidate &&
          !this.vaulting &&
          this.grounded &&
          !this.prone
      ),
      vaultActionLabel: this.vaultCandidate?.mode === 'climb' ? 'CLIMB' : 'VAULT',
      aiming: this.aiming,
      inCover: this.inCover,
      coverLabel: this.coverLabel,
      reloading: this.reloading,
      reloadProgress: this.reloading ? this.reloadTimer / spec.reloadTime : 0,
      emptyClickPrompt: this.emptyClickPromptTimer > 0,
      switching: this.switching,
      switchProgress: this.switching ? this.switchTimer / Math.max(0.05, this.switchDuration) : 0,
      holstered: this.holstered,
      holsterProgress: this.holsterBlend,
      activeWeapon: this.activeWeapon,
      weaponSlots: [...this.weaponSlots],
      activeSlotIndex: this.activeSlotIndex,
      weaponAttachments: {
        pistol: [...this.weaponAttachments.pistol],
        smg: [...this.weaponAttachments.smg],
        carbine: [...this.weaponAttachments.carbine],
        shotgun: [...this.weaponAttachments.shotgun],
        dmr: [...this.weaponAttachments.dmr],
      },
      activeScopeType: eff.scopeType,
      activeEffectiveMagSize: eff.magSize,
      ammo: {
        pistol: { ...this.ammo.pistol },
        smg: { ...this.ammo.smg },
        carbine: { ...this.ammo.carbine },
        shotgun: { ...this.ammo.shotgun },
        dmr: { ...this.ammo.dmr },
      },
      playerX: this.playerPos.x,
      playerY: this.playerPos.y,
      playerZ: this.playerPos.z,
      playerYaw: this.playerYaw,
      cameraYaw: this.cameraYaw,
      crosshairSpread: spread,
      targetOnEnemy: this.targetOnEnemy,
      targetEnemy,
      hitMarkerAlpha: this.hitMarkerAlpha,
      hitHeadshot: this.hitHeadshot,
      damageFlashAlpha: this.damageFlashAlpha,
      damageIndicators,
      alertLevel: this.alertLevel,
      enemiesAlive: resolvedEnemiesRemaining,
      enemiesRemaining: resolvedEnemiesRemaining,
      enemiesTotal: resolvedEnemiesTotal,
      kills: this.kills,
      assists: this.localAssists,
      stealthKills: this.localStealthKills,
      headshots: this.headshots,
      deaths: this.localDeaths,
      damageDealt: Math.round(this.localDamageDealt),
      enemiesAlerted: this.enemiesAlerted,
      objectiveContribution: this.localObjectiveContribution,
      shotsFired: this.shotsFired,
      shotsHit: this.shotsHit,
      damageTaken: Math.round(this.damageTaken),
      bonusScore: this.bonusScore,
      score: this.localScore,
      teamScore: resolvedTeamScore,
      killFeed: [...this.killFeed],
      scorePopups: this.scorePopups.map((p) => ({ ...p })),
      scoreboardPlayers,
      failureReason: this.failureReason,
      resultTransitionOutcome: this.resultTransitionOutcome,
      matchResult: this.matchResult,
      objectives: this.compound.objectives.map((o) => ({ ...o })),
      activeObjectiveIndex: this.getActiveObjectiveIndex(),
      nearbyObjective: this.getNearbyObjective(),
      interactProgress: this.interactProgress,
      nearbyWeaponPickup,
      nearbySupplyPickup,
      replacePromptTick: this.replacePromptTick,
      nearbyZiplineLabel: this.nearbyZiplineLabel,
      nearbyDoor: this.nearbyDoor
        ? { id: this.nearbyDoor.id, label: this.nearbyDoor.label, isOpen: this.nearbyDoor.isOpen }
        : null,
      onZipline: this.onZipline,
      pickupToast: this.pickupToast ? { ...this.pickupToast } : null,
      insideAreaLabel: this.getInsideAreaLabel(),
      enemies: snaps,
      minimapMarkers,
      minimapDetectionRadius: MINIMAP_DETECTION_RADIUS,
      elapsedSeconds: this.elapsed,
      pointerLocked: this.pointerLocked,
      thermalActive: this.thermal.isActive(),
      thermalBattery: Math.round(this.thermalBattery),
      throwables: { ...this.throwables },
      activeGrenade: this.activeGrenade,
      grenadeThrowMode: this.grenadeThrowMode,
      grenadeCharge: this.grenadeCharge,
      flashBlindAlpha: this.flashBlindAlpha,
      inSmokeEffect: this.inSmokeEffect,
      isMultiplayer: this.isMultiplayer,
      lobbyBadges,
      teammates,
      downedSpectatingName,
    });
  }

  private hasExplosionLineOfSight(origin: THREE.Vector3, target: THREE.Vector3): boolean {
    _vecA.set(origin.x, origin.y + 0.16, origin.z);
    _vecB.subVectors(target, _vecA);
    const dist = _vecB.length();
    if (dist <= 0.4) return true;
    _vecB.divideScalar(dist);
    const targets =
      this.worldObstacleTargets.length > 0 ? this.worldObstacleTargets : this.compound.raycastTargets;
    this.raycaster.set(_vecA, _vecB);
    this.raycaster.far = dist - 0.25;
    const hits = this.raycaster.intersectObjects(targets, false);
    return hits.length === 0;
  }

  private handleFragDetonation(
    origin: THREE.Vector3,
    radius: number,
    maxDamage: number,
    ownerId = 'player_1',
    grenadeId?: string
  ) {
    const distToPlayer = origin.distanceTo(this.playerPos);
    this.audio.playFragExplosion(distToPlayer);
    const shakeStrength = THREE.MathUtils.clamp(1 - distToPlayer / 26, 0, 1);
    if (shakeStrength > 0.01) {
      this.cameraShake = Math.max(this.cameraShake, shakeStrength * 0.085);
    }
    alertEnemiesBySound(
      this.enemies,
      origin,
      STEALTH_SOUND_CONFIG.fragExplosionRadius,
      ownerId,
      { kind: 'explosion' }
    );

    let hitAnyEnemy = false;
    const mpFragHits: { enemyId: string; distance: number }[] = [];
    for (const u of this.enemies) {
      if (u.state === 'DEAD') continue;
      _vecC.set(u.position.x, u.position.y + 1.0, u.position.z);
      const d = origin.distanceTo(_vecC);
      if (d > radius) continue;
      if (d > 1.35 && !this.hasExplosionLineOfSight(origin, _vecC)) continue;

      const falloff = Math.pow(Math.max(0, 1 - d / radius), 1.25);
      const dmg = maxDamage * falloff;
      if (dmg < 4) continue;

      hitAnyEnemy = true;
      if (!this.isMultiplayer) {
        const wasUndetected =
          (u.state === 'IDLE' || u.state === 'PATROL') &&
          !u.detectedPlayer &&
          !this.alertedEnemyIds.has(u.id);
        const prevHp = u.health;
        u.health = Math.max(0, u.health - dmg);
        const actualDealt = Math.max(0, prevHp - u.health);
        this.localDamageDealt += Math.round(actualDealt);
        this.scoreManager.recordEnemyDamage(u.id, ownerId, actualDealt);
        this.playerRecentDamageDealt = Math.min(100, this.playerRecentDamageDealt + dmg * 0.55);
        notifyEnemyDamaged(u, ownerId, dmg, origin, true);
        if (u.health <= 0) {
          this.handleEnemyKilled(u, false, true, {
            isSilent: false,
            isUndetected: wasUndetected,
            distance: d,
            weaponId: this.activeWeapon,
          });
        }
      } else if (ownerId === this.mpLocalPlayerId) {
        mpFragHits.push({ enemyId: u.id, distance: d });
      }
      u.hitPart = 'explosion';
      u.hitDirX = (Math.random() - 0.5) * 1.4;
      u.hitStagger = 1.0;
    }

    if (this.isMultiplayer && ownerId === this.mpLocalPlayerId && mpFragHits.length > 0) {
      this.mpClient?.sendFragEnemyHits(mpFragHits, grenadeId);
    }

    if (hitAnyEnemy && (!this.isMultiplayer || ownerId === this.mpLocalPlayerId)) {
      this.hitMarkerAlpha = 1.0;
      this.hitHeadshot = false;
      this.audio.playHitMarker(false);
    }

    // Check fair self-damage to player with wall occlusion + armor absorption
    if (this.phase === 'playing' && !this.mpLocalDead) {
      _vecC.set(this.playerPos.x, this.playerPos.y + 0.85, this.playerPos.z);
      const dPlayer = origin.distanceTo(_vecC);
      if (dPlayer <= radius && (dPlayer <= 1.25 || this.hasExplosionLineOfSight(origin, _vecC))) {
        const falloff = Math.pow(Math.max(0, 1 - dPlayer / radius), 1.3);
        const selfDamage = maxDamage * 0.78 * falloff;
        if (selfDamage >= 2) {
          this.damageFlashAlpha = Math.max(this.damageFlashAlpha, 0.72);
          this.applyLocalHitFlinch(origin.x, origin.z, 0.85, 'explosion');
          this.triggerHaptic(32);

          if (!this.isMultiplayer) {
            this.damageTaken += selfDamage;
            const absorbed = Math.min(this.armor, selfDamage);
            this.armor = Math.max(0, this.armor - absorbed);
            const remaining = Math.max(0, selfDamage - absorbed);
            this.health = Math.max(0, this.health - remaining);
            if (this.health <= 0) {
              this.handlePlayerDeath('Eliminated by fragmentation blast');
            }
          } else {
            this.mpClient?.sendSelfDamage(selfDamage, 'Eliminated by fragmentation blast');
          }

          this.damageIndicatorSeq++;
          this.damageIndicators.push({
            id: this.damageIndicatorSeq,
            attackerX: origin.x,
            attackerZ: origin.z,
            alpha: 1.0,
          });
          if (this.damageIndicators.length > 6) {
            this.damageIndicators.shift();
          }
        }
      }
    }

    this.hudThrottle = 0;
    this.emitHud();
  }

  private handleFlashDetonation(origin: THREE.Vector3, radius: number) {
    const worldTargets =
      this.worldObstacleTargets.length > 0 ? this.worldObstacleTargets : this.compound.raycastTargets;
    applyFlashToEnemies(this.enemies, origin, radius, this.raycaster, worldTargets);
    alertEnemiesBySound(
      this.enemies,
      origin,
      STEALTH_SOUND_CONFIG.flashExplosionRadius,
      this.mpLocalPlayerId || 'player_1',
      { kind: 'explosion' }
    );

    const eyeH = this.prone ? 0.36 : this.crouching ? 0.96 : 1.52;
    _vecC.set(this.playerPos.x, this.playerPos.y + eyeH, this.playerPos.z);
    const dPlayer = origin.distanceTo(_vecC);

    let earRing = 0;
    if (
      this.phase === 'playing' &&
      !this.mpLocalDead &&
      dPlayer <= radius &&
      (dPlayer <= 1.4 || this.hasExplosionLineOfSight(origin, _vecC))
    ) {
      const cosP = Math.cos(this.cameraPitch);
      _vecD
        .set(Math.sin(this.cameraYaw) * cosP, Math.sin(this.cameraPitch), Math.cos(this.cameraYaw) * cosP)
        .normalize();
      _shotDir.subVectors(origin, _vecC).normalize();
      const facingDot = _vecD.dot(_shotDir);
      const facingFactor = facingDot > 0.25 ? 1.0 : facingDot > -0.25 ? 0.58 : 0.28;
      const distFactor = THREE.MathUtils.clamp(1 - dPlayer / (radius * 1.08), 0.15, 1);
      const blind = THREE.MathUtils.clamp(facingFactor * distFactor * 1.15, 0, 0.95);
      this.flashBlindAlpha = Math.max(this.flashBlindAlpha, blind);
      earRing = blind;
    }

    this.audio.playFlashbang(dPlayer, earRing);
    this.hudThrottle = 0;
    this.emitHud();
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.cleanupListeners();
    this.clearAllInputState();
    this.clearActiveFX();
    this.disposeLobbySlotRigs();
    this.disposeRemotePlayers();
    for (const slot of this.mpLobbySlots) {
      this.scene.remove(slot.padRing);
      slot.padRing.geometry.dispose();
      slot.padMat.dispose();
    }
    this.mpLobbySlots = [];
    this.grenades?.dispose();
    disposeWorldPickups(this.scene, this.worldPickups);
    this.worldPickups = [];
    for (const t of this.tracers) {
      this.scene.remove(t.mesh);
      try {
        t.mesh.geometry.dispose();
        t.mat.dispose();
      } catch {
        // ignore
      }
    }
    this.tracers = [];
    for (const imp of this.impacts) {
      this.scene.remove(imp.mesh);
      try {
        imp.mat.dispose();
      } catch {
        // ignore
      }
    }
    this.impacts = [];
    for (const mark of this.impactMarks) {
      this.scene.remove(mark);
    }
    this.impactMarks = [];
    for (const c of this.casings) {
      this.scene.remove(c.mesh);
    }
    this.casings = [];
    for (const b of this.pickupBursts) {
      this.scene.remove(b.mesh);
      try {
        b.mat.dispose();
      } catch {
        // ignore
      }
    }
    this.pickupBursts = [];
    for (const a of this.alertPulses) {
      this.scene.remove(a.mesh);
      try {
        a.mat.dispose();
      } catch {
        // ignore
      }
    }
    this.alertPulses = [];
    this.thermal.forceReset(this.scene, this.sunLight, this.hemiLight, this.skyMat);
    this.thermal.dispose();
    if (this.playerRig) {
      this.scene.remove(this.playerRig.root);
      disposeSoldierRig(this.playerRig);
    }
    for (const u of this.enemies) {
      if (!u.removedFromScene) {
        this.scene.remove(u.rig.root);
        disposeSoldierRig(u.rig);
      }
    }
    this.enemies = [];
    this.enemyMap.clear();
    this.enemyHitMeshes = [];
    this.aimRayTargets = [];
    this.textures.dispose();
    this.audio.dispose();
    this.fxBoxGeo.dispose();
    this.fxSplinterGeo.dispose();
    this.fxSmokeGeo.dispose();
    this.fxMarkGeo.dispose();
    this.fxMarkMat.dispose();
    this.fxCasingGeo.dispose();
    this.fxBurstRingGeo.dispose();
    this.fxCasingBrassMat.dispose();
    this.fxCasingShellMat.dispose();

    this.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        try {
          m.geometry?.dispose();
          if (Array.isArray(m.material)) m.material.forEach((mt) => mt.dispose());
          else m.material?.dispose();
        } catch {
          // ignore
        }
      }
    });

    this.renderer.dispose();
    if (this.renderer.domElement.parentNode) {
      this.renderer.domElement.parentNode.removeChild(this.renderer.domElement);
    }
  }
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * Math.min(1, t);
}

function hashUnitId(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.max(1, h >>> 0);
}
