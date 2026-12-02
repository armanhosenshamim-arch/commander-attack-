import { useEffect, useRef, useState } from 'react';
import { BackpackModal } from './components/BackpackModal';
import { CustomizeHudOverlay } from './components/CustomizeHudOverlay';
import { MultiplayerMenuView, MultiplayerOverlay } from './components/MultiplayerOverlay';
import { SettingsModal } from './components/SettingsModal';
import { TacticalHUD } from './components/TacticalHUD';
import { PlayerAppearance } from './game/characterPresets';
import { MultiplayerClient, SavedMeetingSession } from './game/MultiplayerClient';
import type { MeetingSnapshot, MpWeaponId } from './game/multiplayerTypes';
import {
  loadSaveData,
  PersistentSaveData,
  recordMatchCompletion,
  resetAllLocalData,
  resetControlsInSave,
  resetSettingsInSave,
  saveGameData,
} from './game/saveSystem';
import { cloneGameSettings, GameSettings, HudLayoutMap } from './game/settings';
import { TacticalEngine } from './game/TacticalEngine';
import {
  HudSnapshot,
  MINIMAP_DETECTION_RADIUS,
  MobileInputState,
  WeaponId,
  WEAPONS,
} from './game/types';
import { useLandscapeOrientation } from './game/useLandscapeOrientation';
import { getUiPanelScale } from './game/uiScale';

const INITIAL_HUD: HudSnapshot = {
  phase: 'briefing',
  missionNumber: 1,
  missionTitle: 'MISSION 01 — INFILTRATION',
  health: 100,
  visualHealth: 100,
  maxHealth: 100,
  armor: 75,
  visualArmor: 75,
  maxArmor: 100,
  medkits: 2,
  maxMedkits: 5,
  healing: false,
  healProgress: 0,
  stamina: 100,
  crouching: false,
  prone: false,
  sprinting: false,
  sprintLocked: false,
  grounded: true,
  vaulting: false,
  canVault: false,
  vaultActionLabel: 'VAULT',
  aiming: false,
  inCover: false,
  coverLabel: null,
  reloading: false,
  reloadProgress: 0,
  emptyClickPrompt: false,
  switching: false,
  switchProgress: 0,
  holstered: false,
  holsterProgress: 0,
  activeWeapon: 'carbine',
  weaponSlots: ['carbine', 'pistol', null],
  activeSlotIndex: 0,
  weaponAttachments: {
    pistol: [],
    smg: [],
    carbine: ['suppressor'],
    shotgun: [],
    dmr: [],
  },
  activeScopeType: 'none',
  activeEffectiveMagSize: WEAPONS.carbine.magSize,
  ammo: {
    pistol: { mag: WEAPONS.pistol.magSize, reserve: 75 },
    smg: { mag: WEAPONS.smg.magSize, reserve: 96 },
    carbine: { mag: WEAPONS.carbine.magSize, reserve: 120 },
    shotgun: { mag: WEAPONS.shotgun.magSize, reserve: 24 },
    dmr: { mag: WEAPONS.dmr.magSize, reserve: 24 },
  },
  playerX: -7.5,
  playerY: 5,
  playerZ: 74,
  playerYaw: Math.PI,
  cameraYaw: Math.PI,
  crosshairSpread: 0.018,
  targetOnEnemy: false,
  targetEnemy: null,
  hitMarkerAlpha: 0,
  hitHeadshot: false,
  damageFlashAlpha: 0,
  damageIndicators: [],
  alertLevel: 'CLEAR',
  countdownSeconds: 0,
  goBannerVisible: false,
  enemiesAlive: 56,
  enemiesRemaining: 56,
  enemiesTotal: 56,
  kills: 0,
  assists: 0,
  stealthKills: 0,
  headshots: 0,
  deaths: 0,
  damageDealt: 0,
  enemiesAlerted: 0,
  shotsFired: 0,
  shotsHit: 0,
  damageTaken: 0,
  objectiveContribution: 0,
  bonusScore: 0,
  score: 0,
  teamScore: 0,
  killFeed: [],
  scorePopups: [],
  scoreboardPlayers: [],
  failureReason: null,
  resultTransitionOutcome: null,
  matchResult: null,
  objectives: [],
  activeObjectiveIndex: 0,
  nearbyObjective: null,
  interactProgress: 0,
  nearbyWeaponPickup: null,
  nearbySupplyPickup: null,
  replacePromptTick: 0,
  nearbyZiplineLabel: null,
  nearbyDoor: null,
  onZipline: false,
  pickupToast: null,
  insideAreaLabel: 'South Overlook Ridge',
  enemies: [],
  minimapMarkers: [],
  minimapDetectionRadius: MINIMAP_DETECTION_RADIUS,
  elapsedSeconds: 0,
  pointerLocked: false,
  thermalActive: false,
  thermalBattery: 100,
  throwables: { frag: 2, smoke: 2, flash: 1 },
  activeGrenade: 'frag',
  grenadeThrowMode: false,
  grenadeCharge: 0,
  flashBlindAlpha: 0,
  inSmokeEffect: false,
  isMultiplayer: false,
  lobbyBadges: [],
  teammates: [],
  downedSpectatingName: null,
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<TacticalEngine | null>(null);

  const {
    isForcedRotated,
    stageWidth,
    stageHeight,
    isFullscreen,
    enterFullscreenLandscape,
    toggleFullscreen,
  } = useLandscapeOrientation();

  const [saveData, setSaveData] = useState<PersistentSaveData>(() => loadSaveData());
  const saveDataRef = useRef<PersistentSaveData>(saveData);
  saveDataRef.current = saveData;

  const settings = saveData.settings;
  const appearance = saveData.selectedCharacter;

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [customizeHudOpen, setCustomizeHudOpen] = useState(false);
  const [inventoryOpen, setInventoryOpen] = useState(false);
  const [scoreboardOpen, setScoreboardOpen] = useState(false);
  const [muted, setMuted] = useState(false);
  const [photoMode, setPhotoMode] = useState(false);
  const [showTouchControls, setShowTouchControls] = useState(true);
  const [isRestarting, setIsRestarting] = useState(false);
  const restartingRef = useRef(false);
  const restartTimeoutRef = useRef<number | null>(null);

  const [mpView, setMpView] = useState<MultiplayerMenuView>('mode');
  const [meeting, setMeeting] = useState<MeetingSnapshot | null>(null);
  const [mpLocalPlayerId, setMpLocalPlayerId] = useState<string | null>(null);
  const [mpIsConnecting, setMpIsConnecting] = useState(false);
  const [mpError, setMpError] = useState<string | null>(null);
  const [mpNotice, setMpNotice] = useState<string | null>(null);
  const [savedSession, setSavedSession] = useState<SavedMeetingSession | null>(null);
  const mpClientRef = useRef<MultiplayerClient | null>(null);
  const noticeTimerRef = useRef<number | null>(null);

  const updateSaveData = (updater: (prev: PersistentSaveData) => PersistentSaveData) => {
    setSaveData((prev) => {
      const next = updater(prev);
      saveDataRef.current = next;
      saveGameData(next);
      return next;
    });
  };

  const showTransientNotice = (text?: string) => {
    if (!text) return;
    setMpNotice(text);
    if (noticeTimerRef.current !== null) {
      clearTimeout(noticeTimerRef.current);
    }
    noticeTimerRef.current = window.setTimeout(() => {
      setMpNotice(null);
      noticeTimerRef.current = null;
    }, 3500);
  };

  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const engine = new TacticalEngine(mount, (snap) => {
      setHud(snap);
    });
    engineRef.current = engine;
    const initialSave = saveDataRef.current;
    engine.setLocalAppearance(initialSave.selectedCharacter);
    engine.applySettings(initialSave.settings);
    engine.applyPersistentProfile({
      unlockedWeapons: initialSave.unlockedWeapons,
      weaponAttachments: initialSave.weaponAttachments,
      preferredGrenade: initialSave.inventoryData.preferredGrenade,
    });
    engine.resize(stageWidth, stageHeight);

    engine.setOnMatchFinished((summary) => {
      setSaveData((prev) => {
        const next = recordMatchCompletion(prev, summary);
        saveDataRef.current = next;
        saveGameData(next);
        engineRef.current?.applyPersistentProfile({
          unlockedWeapons: next.unlockedWeapons,
          weaponAttachments: next.weaponAttachments,
          preferredGrenade: next.inventoryData.preferredGrenade,
        });
        return next;
      });
    });

    const mpClient = new MultiplayerClient();
    mpClientRef.current = mpClient;
    setSavedSession(mpClient.getSavedSession());

    mpClient.setCallbacks({
      onConnectionChange: (_connected, isReconnecting) => {
        if (isReconnecting) {
          showTransientNotice('Reconnecting to Meeting...');
        }
      },
      onMeetingJoined: (data) => {
        setMpIsConnecting(false);
        setMpError(null);
        setSavedSession(null);
        setMeeting(data.meeting);
        setMpLocalPlayerId(data.playerId);
        const eng = engineRef.current;
        if (eng) {
          eng.attachMultiplayerClient(mpClient);
          if (data.meeting.phase === 'lobby') {
            eng.enterMeetingLobby(data.meeting, data.playerId);
          } else {
            eng.syncMeetingSnapshot(data.meeting, data.playerId);
          }
        }
      },
      onMeetingUpdate: (nextMeeting, notice) => {
        setMeeting(nextMeeting);
        showTransientNotice(notice);
        engineRef.current?.syncMeetingSnapshot(nextMeeting, mpClient.playerId);
      },
      onReturnedToLobby: (nextMeeting) => {
        setMpError(null);
        setInventoryOpen(false);
        setScoreboardOpen(false);
        setMeeting(nextMeeting);
        engineRef.current?.returnToMeetingLobby(nextMeeting);
      },
      onMeetingError: (errorCode, message) => {
        setMpIsConnecting(false);
        if (errorCode === 'INVALID_CODE' && !mpClient.meeting) {
          setSavedSession(null);
        }
        setMpError(message);
      },
      onHostMigrated: (_newHostId, newHostName, nextMeeting) => {
        setMeeting(nextMeeting);
        showTransientNotice(`New HOST: ${newHostName}`);
        engineRef.current?.syncMeetingSnapshot(nextMeeting, mpClient.playerId);
      },
      onMatchCountdown: (data) => {
        setMpError(null);
        setInventoryOpen(false);
        setScoreboardOpen(false);
        setMeeting(data.meeting);
        engineRef.current?.beginMultiplayerCountdown(
          data.meeting,
          data.spawnPoints,
          data.missionNumber,
          data.secondsRemaining
        );
      },
      onMatchStart: (data) => {
        setMpError(null);
        setInventoryOpen(false);
        setScoreboardOpen(false);
        setMeeting(data.meeting);
        engineRef.current?.startMultiplayerMatch(
          data.meeting,
          data.spawnPoints,
          data.missionNumber,
          data.matchStartedAt
        );
      },
      onSyncSnapshot: (players, _serverTime, matchElapsedSeconds, enemiesRemaining, enemiesTotal) => {
        engineRef.current?.applyRemoteSyncSnapshot(
          players,
          matchElapsedSeconds,
          enemiesRemaining,
          enemiesTotal
        );
      },
      onPlayerFired: (ev) => {
        engineRef.current?.applyRemotePlayerFired(ev);
      },
      onEnemyDamaged: (data) => {
        engineRef.current?.applyRemoteEnemyDamaged(data);
      },
      onEnemyKilled: (data) => {
        engineRef.current?.applyRemoteEnemyKilled(data);
      },
      onEnemyBatch: (enemies) => {
        engineRef.current?.applyRemoteEnemyBatch(enemies);
      },
      onEnemyFireEvents: (events) => {
        engineRef.current?.applyRemoteEnemyFireEvents(events);
      },
      onGrenadeThrown: (ev) => {
        engineRef.current?.applyRemoteGrenadeThrown(ev);
      },
      onPickupClaimResult: (data) => {
        engineRef.current?.applyPickupClaimResult(data.pickupId, data.granted);
      },
      onPickupSpawned: (pickup) => {
        engineRef.current?.applyRemotePickupSpawned(pickup);
      },
      onPickupRemoved: (data) => {
        engineRef.current?.applyRemotePickupRemoved(data.pickupId);
      },
      onPlayerVitals: (data) => {
        engineRef.current?.applyRemotePlayerVitals(data);
      },
      onObjectiveCompleted: (data) => {
        engineRef.current?.applyRemoteObjectiveCompleted(data);
      },
      onDoorState: (data) => {
        engineRef.current?.applyRemoteDoorState(data.doorId, data.open);
      },
      onMatchEnded: (data) => {
        setScoreboardOpen(false);
        setMeeting(data.meeting);
        engineRef.current?.applyMultiplayerMatchEnded(data.outcome, data.reason, data.result);
      },
    });

    const onKeyH = (e: KeyboardEvent) => {
      if (e.code === 'KeyH') {
        setPhotoMode((prev) => !prev);
      }
    };
    const flushSave = () => {
      saveGameData(saveDataRef.current);
    };
    window.addEventListener('keydown', onKeyH);
    window.addEventListener('beforeunload', flushSave);
    window.addEventListener('pagehide', flushSave);

    return () => {
      window.removeEventListener('keydown', onKeyH);
      window.removeEventListener('beforeunload', flushSave);
      window.removeEventListener('pagehide', flushSave);
      flushSave();
      if (restartTimeoutRef.current !== null) {
        clearTimeout(restartTimeoutRef.current);
        restartTimeoutRef.current = null;
      }
      if (noticeTimerRef.current !== null) {
        clearTimeout(noticeTimerRef.current);
        noticeTimerRef.current = null;
      }
      if (mpClient.connected || mpClient.code) {
        mpClient.leaveMeeting();
      }
      mpClientRef.current = null;
      engine.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    engineRef.current?.resize(stageWidth, stageHeight);
  }, [stageWidth, stageHeight]);

  useEffect(() => {
    engineRef.current?.applySettings(settings);
  }, [settings]);

  // Automatically close Backpack & Scoreboard if mission ends/resets or another modal/photo mode opens,
  // and pause/unpause combat & AI simulation cleanly in Single Player whenever Backpack is open.
  useEffect(() => {
    if (
      scoreboardOpen &&
      ((hud.phase !== 'playing' && hud.phase !== 'countdown') ||
        hud.resultTransitionOutcome !== null ||
        settingsOpen ||
        customizeHudOpen ||
        photoMode)
    ) {
      setScoreboardOpen(false);
    }
    if (
      inventoryOpen &&
      (hud.phase !== 'playing' ||
        hud.resultTransitionOutcome !== null ||
        settingsOpen ||
        customizeHudOpen ||
        photoMode)
    ) {
      setInventoryOpen(false);
      engineRef.current?.setInventoryPaused(false);
      return;
    }
    engineRef.current?.setInventoryPaused(
      inventoryOpen && hud.phase === 'playing' && !hud.resultTransitionOutcome && !hud.isMultiplayer
    );
  }, [
    inventoryOpen,
    scoreboardOpen,
    hud.phase,
    hud.resultTransitionOutcome,
    hud.isMultiplayer,
    settingsOpen,
    customizeHudOpen,
    photoMode,
  ]);

  // Keyboard shortcuts for Backpack ([B], [I]) and Scoreboard ([Tab]); [Escape] closes active overlay
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        (hud.phase !== 'playing' && hud.phase !== 'countdown') ||
        settingsOpen ||
        customizeHudOpen ||
        photoMode
      ) {
        return;
      }
      if ((e.code === 'KeyB' || e.code === 'KeyI') && hud.phase === 'playing') {
        e.preventDefault();
        setScoreboardOpen(false);
        setInventoryOpen((prev) => !prev);
      } else if (e.code === 'Tab') {
        e.preventDefault();
        setInventoryOpen(false);
        setScoreboardOpen((prev) => !prev);
      } else if (e.code === 'Escape' && (inventoryOpen || scoreboardOpen)) {
        e.preventDefault();
        setInventoryOpen(false);
        setScoreboardOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [hud.phase, settingsOpen, customizeHudOpen, photoMode, inventoryOpen, scoreboardOpen]);

  // Optional DeviceOrientation Gyroscope aiming (active only when supported & toggled ON during gameplay)
  useEffect(() => {
    if (
      !settings.gameplay.gyroscope ||
      hud.phase !== 'playing' ||
      inventoryOpen ||
      settingsOpen ||
      customizeHudOpen ||
      typeof window === 'undefined' ||
      typeof window.DeviceOrientationEvent === 'undefined'
    ) {
      return;
    }

    let lastAlpha: number | null = null;
    let lastBeta: number | null = null;

    const onOrientation = (ev: DeviceOrientationEvent) => {
      if (ev.alpha === null || ev.beta === null) return;
      if (lastAlpha !== null && lastBeta !== null) {
        let dAlpha = ev.alpha - lastAlpha;
        if (dAlpha > 180) dAlpha -= 360;
        if (dAlpha < -180) dAlpha += 360;
        const dBeta = ev.beta - lastBeta;
        if (Math.abs(dAlpha) < 25 && Math.abs(dBeta) < 25) {
          engineRef.current?.applyGyroDelta(dAlpha, dBeta);
        }
      }
      lastAlpha = ev.alpha;
      lastBeta = ev.beta;
    };

    window.addEventListener('deviceorientation', onOrientation);
    return () => {
      window.removeEventListener('deviceorientation', onOrientation);
    };
  }, [settings.gameplay.gyroscope, hud.phase, inventoryOpen, settingsOpen, customizeHudOpen]);

  const runGuardedTransition = (fn: (engine: TacticalEngine) => void) => {
    if (restartingRef.current || !engineRef.current) return;
    restartingRef.current = true;
    setIsRestarting(true);
    try {
      fn(engineRef.current);
    } finally {
      if (restartTimeoutRef.current !== null) {
        clearTimeout(restartTimeoutRef.current);
      }
      restartTimeoutRef.current = window.setTimeout(() => {
        restartingRef.current = false;
        setIsRestarting(false);
        restartTimeoutRef.current = null;
      }, 350);
    }
  };

  const handleStartSinglePlayer = () => {
    void enterFullscreenLandscape();
    engineRef.current?.startMission();
  };

  const handleCreateMeeting = async () => {
    const client = mpClientRef.current;
    if (!client || mpIsConnecting) return;
    setMpError(null);
    setMpIsConnecting(true);
    try {
      await client.createMeeting(appearance, hud.activeWeapon as MpWeaponId);
    } catch (err) {
      setMpIsConnecting(false);
      setMpError(err instanceof Error ? err.message : 'Unable to create Meeting.');
    }
  };

  const handleJoinMeeting = async (code: string) => {
    const client = mpClientRef.current;
    if (!client || mpIsConnecting) return;
    const clean = code.trim().toUpperCase();
    if (!clean) {
      setMpError('Please enter a Meeting code.');
      return;
    }
    setMpError(null);
    setMpIsConnecting(true);
    try {
      await client.joinMeeting(clean, appearance, hud.activeWeapon as MpWeaponId);
    } catch (err) {
      setMpIsConnecting(false);
      setMpError(err instanceof Error ? err.message : 'Unable to join Meeting.');
    }
  };

  const handleResumeSavedMeeting = async () => {
    const client = mpClientRef.current;
    if (!client || !savedSession || mpIsConnecting) return;
    setMpError(null);
    setMpIsConnecting(true);
    try {
      await client.resumeSavedSession(savedSession);
    } catch (err) {
      setMpIsConnecting(false);
      setMpError(err instanceof Error ? err.message : 'Could not rejoin Meeting.');
    }
  };

  const handleDismissSavedMeeting = () => {
    mpClientRef.current?.clearSession();
    setSavedSession(null);
  };

  const handleLeaveMeeting = () => {
    mpClientRef.current?.leaveMeeting();
    setMeeting(null);
    setMpLocalPlayerId(null);
    setMpError(null);
    setMpNotice(null);
    setScoreboardOpen(false);
    setMpView('mode');
    saveGameData(saveDataRef.current);
    engineRef.current?.leaveMultiplayerLobby();
  };

  const handleToggleReady = () => {
    const client = mpClientRef.current;
    if (!client || !meeting) return;
    const localSlot = meeting.slots.find((s) => s.playerId === mpLocalPlayerId);
    client.setReady(!localSlot?.ready);
  };

  const handleHostStartGame = () => {
    const client = mpClientRef.current;
    if (!client || !client.isHost) return;
    void enterFullscreenLandscape();
    client.startGame();
  };

  const handleChangeAppearance = (next: PlayerAppearance, previewWeapon?: WeaponId) => {
    updateSaveData((prev) => ({
      ...prev,
      playerName: next.displayName,
      selectedCharacter: next,
    }));
    engineRef.current?.setLocalAppearance(next, previewWeapon);
    if (meeting && mpClientRef.current) {
      mpClientRef.current.updateAppearance(
        next,
        (previewWeapon ?? hud.activeWeapon) as MpWeaponId
      );
    }
  };

  const handleRestartMission = () => {
    if (hud.isMultiplayer) {
      if (mpClientRef.current?.isHost) {
        mpClientRef.current.restartOrAdvanceMatch();
      }
      return;
    }
    runGuardedTransition((engine) => engine.restartMission());
  };

  const handleNextMission = () => {
    if (hud.isMultiplayer) {
      if (mpClientRef.current?.isHost) {
        mpClientRef.current.restartOrAdvanceMatch();
      }
      return;
    }
    runGuardedTransition((engine) => engine.nextMission());
  };

  const handleExitToMeeting = () => {
    const client = mpClientRef.current;
    if (!hud.isMultiplayer) {
      runGuardedTransition((engine) => engine.returnToMainMenu());
      return;
    }
    if (client?.isHost) {
      client.returnToLobby();
    } else if (meeting && mpLocalPlayerId) {
      engineRef.current?.returnToMeetingLobby(meeting);
    } else {
      handleLeaveMeeting();
    }
  };

  const handleReturnToMainMenu = () => {
    if (hud.isMultiplayer) {
      handleLeaveMeeting();
      return;
    }
    runGuardedTransition((engine) => engine.returnToMainMenu());
  };

  const handleToggleMute = () => {
    const engine = engineRef.current;
    if (!engine) return;
    const nextMuted = !engine.audio.muted;
    engine.audio.setMuted(nextMuted);
    setMuted(nextMuted);
  };

  const handleCaptureScreenshot = () => {
    const engine = engineRef.current;
    if (!engine) return;
    const dataUrl = engine.captureScreenshot();
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `operation-iron-ridge-${Date.now()}.png`;
    a.click();
  };

  const handleUpdateSettings = (nextSettings: GameSettings) => {
    updateSaveData((prev) => ({
      ...prev,
      settings: nextSettings,
    }));
  };

  const handleSaveCustomHud = (nextLayout: HudLayoutMap) => {
    const next = cloneGameSettings(settings);
    next.hudLayout = nextLayout;
    handleUpdateSettings(next);
    setCustomizeHudOpen(false);
  };

  const handleResetControls = () => {
    updateSaveData((prev) => resetControlsInSave(prev));
  };

  const handleResetSettings = () => {
    updateSaveData((prev) => resetSettingsInSave(prev));
  };

  const handleResetAllLocalData = () => {
    const fresh = resetAllLocalData();
    saveDataRef.current = fresh;
    setSaveData(fresh);
    engineRef.current?.setLocalAppearance(fresh.selectedCharacter);
    engineRef.current?.applySettings(fresh.settings);
    engineRef.current?.applyPersistentProfile({
      unlockedWeapons: fresh.unlockedWeapons,
      weaponAttachments: fresh.weaponAttachments,
      preferredGrenade: fresh.inventoryData.preferredGrenade,
    });
    if (meeting && mpClientRef.current) {
      mpClientRef.current.updateAppearance(fresh.selectedCharacter, hud.activeWeapon as MpWeaponId);
    }
  };

  const isMatchActive = hud.phase === 'playing' || hud.phase === 'countdown';
  const uiPanelScale = getUiPanelScale(stageWidth, stageHeight);

  return (
    <main className="fixed inset-0 w-screen h-screen bg-[#090b0a] overflow-hidden select-none">
      {/* Full-Screen Landscape Stage (auto-rotates 90° clockwise if device is held in portrait) */}
      <div
        className="fixed left-1/2 top-1/2 bg-zinc-950 overflow-hidden"
        style={{
          width: `${stageWidth}px`,
          height: `${stageHeight}px`,
          ['--ui-panel-scale' as string]: String(uiPanelScale),
          transform: isForcedRotated
            ? 'translate(-50%, -50%) rotate(90deg)'
            : 'translate(-50%, -50%)',
          transformOrigin: 'center center',
        }}
      >
        {/* Dedicated Isolated WebGL Mount Container */}
        <div ref={canvasMountRef} className="absolute inset-0 w-full h-full" />

        {/* Semantic Horizontal Landscape Tactical HUD Overlay */}
        <TacticalHUD
          hud={hud}
          settings={settings}
          muted={muted}
          showTouchControls={showTouchControls}
          photoMode={photoMode}
          isForcedRotated={isForcedRotated}
          isFullscreen={isFullscreen}
          isRestarting={isRestarting}
          inventoryOpen={inventoryOpen}
          scoreboardOpen={scoreboardOpen}
          localPlayerId={mpLocalPlayerId}
          mpIsHost={Boolean(meeting && mpLocalPlayerId && meeting.hostId === mpLocalPlayerId)}
          backpackContent={
            hud.phase === 'playing' &&
            !hud.resultTransitionOutcome &&
            inventoryOpen &&
            !settingsOpen &&
            !customizeHudOpen &&
            !photoMode ? (
              <BackpackModal
                hud={hud}
                onEquipSlot={(idx) => engineRef.current?.selectWeaponSlot(idx)}
                onSwapSlots={(a, b) => engineRef.current?.swapWeaponSlots(a, b)}
                onDropSlot={(idx) => engineRef.current?.dropWeaponSlot(idx)}
                onAttachWeapon={(weaponId, attId) =>
                  engineRef.current?.attachToWeapon(weaponId, attId)
                }
                onDetachWeapon={(weaponId, attId) =>
                  engineRef.current?.detachFromWeapon(weaponId, attId)
                }
                onSelectGrenade={(gType) => engineRef.current?.selectGrenade(gType)}
                onUseMedkit={() => {
                  engineRef.current?.setInventoryPaused(false);
                  setInventoryOpen(false);
                  engineRef.current?.triggerHeal();
                }}
                onToggleThermal={() => engineRef.current?.toggleThermal()}
                onClose={() => setInventoryOpen(false)}
              />
            ) : null
          }
          multiplayerContent={
            (hud.phase === 'briefing' || hud.phase === 'lobby') &&
            !settingsOpen &&
            !customizeHudOpen &&
            !photoMode ? (
              <MultiplayerOverlay
                hud={hud}
                mpView={mpView}
                meeting={meeting}
                localPlayerId={mpLocalPlayerId}
                isHost={Boolean(meeting && mpLocalPlayerId && meeting.hostId === mpLocalPlayerId)}
                isConnecting={mpIsConnecting}
                mpError={mpError}
                mpNotice={mpNotice}
                appearance={appearance}
                savedSessionCode={savedSession?.code ?? null}
                persistentPlayerId={saveData.playerId}
                stats={saveData.stats}
                unlockedWeapons={saveData.unlockedWeapons}
                language={settings.gameplay.language}
                onSelectMpView={(view) => {
                  setMpError(null);
                  setMpView(view);
                }}
                onStartSinglePlayer={handleStartSinglePlayer}
                onCreateMeeting={() => void handleCreateMeeting()}
                onJoinMeeting={(code) => void handleJoinMeeting(code)}
                onResumeSavedMeeting={() => void handleResumeSavedMeeting()}
                onDismissSavedMeeting={handleDismissSavedMeeting}
                onToggleReady={handleToggleReady}
                onHostStartGame={handleHostStartGame}
                onLeaveMeeting={handleLeaveMeeting}
                onChangeAppearance={handleChangeAppearance}
                onOpenControls={() => {
                  try {
                    document.exitPointerLock?.();
                  } catch {
                    // ignore
                  }
                  setInventoryOpen(false);
                  setScoreboardOpen(false);
                  setSettingsOpen(true);
                }}
                onTogglePhotoMode={() => setPhotoMode((v) => !v)}
              />
            ) : null
          }
          onRestartMission={handleRestartMission}
          onNextMission={handleNextMission}
          onExitToMeeting={handleExitToMeeting}
          onReturnToMainMenu={handleReturnToMainMenu}
          onCycleSpectate={() => engineRef.current?.cycleSpectateTarget()}
          onOpenControls={() => {
            try {
              document.exitPointerLock?.();
            } catch {
              // ignore
            }
            setInventoryOpen(false);
            setScoreboardOpen(false);
            setSettingsOpen(true);
          }}
          onToggleBackpack={() => {
            if (hud.phase !== 'playing') return;
            setScoreboardOpen(false);
            setInventoryOpen((prev) => !prev);
          }}
          onToggleScoreboard={() => {
            if (hud.phase !== 'playing' && hud.phase !== 'countdown') return;
            setInventoryOpen(false);
            setScoreboardOpen((prev) => !prev);
          }}
          onSelectWeaponSlot={(idx: number) => engineRef.current?.selectWeaponSlot(idx)}
          onCycleWeapon={() => engineRef.current?.cycleWeapon()}
          onToggleHolster={() => engineRef.current?.toggleHolster()}
          onPickupWeapon={() => engineRef.current?.pickupNearbyWeapon()}
          onPickupSupply={() => engineRef.current?.pickupNearbySupply()}
          onReplaceWeaponSlot={(idx: number) => engineRef.current?.replaceWeaponSlot(idx)}
          onReplaceCurrentWeapon={() => engineRef.current?.replaceCurrentWeapon()}
          onToggleCrouch={() => engineRef.current?.toggleCrouch()}
          onToggleProne={() => engineRef.current?.toggleProne()}
          onToggleSprint={() => engineRef.current?.toggleSprint()}
          onSetSprintHeld={(active: boolean) => engineRef.current?.setSprintHeld(active)}
          onSetSprintLocked={(locked: boolean) => engineRef.current?.setSprintLocked(locked)}
          onJump={() => engineRef.current?.triggerJump()}
          onTriggerVault={() => engineRef.current?.triggerVault()}
          onToggleCover={() => engineRef.current?.toggleCover()}
          onSetAim={(active: boolean) => engineRef.current?.setMobileAim(active)}
          onToggleThermal={() => engineRef.current?.toggleThermal()}
          onReload={() => engineRef.current?.triggerReload()}
          onHeal={() => engineRef.current?.triggerHeal()}
          onCycleGrenade={() => engineRef.current?.cycleGrenade()}
          onStartGrenadeAim={() => engineRef.current?.startGrenadeAim()}
          onReleaseGrenadeThrow={() => engineRef.current?.releaseGrenadeThrow()}
          onCancelGrenadeThrow={() => engineRef.current?.cancelGrenadeThrow()}
          onToggleMute={handleToggleMute}
          onToggleTouchControls={() => setShowTouchControls((v) => !v)}
          onTogglePhotoMode={() => setPhotoMode((v) => !v)}
          onToggleFullscreen={() => void toggleFullscreen()}
          onCaptureScreenshot={handleCaptureScreenshot}
          onInteract={(active: boolean) => engineRef.current?.triggerInteract(active)}
          onFire={(active: boolean) => engineRef.current?.triggerFire(active)}
          onMobileMove={(input: Partial<MobileInputState>) => engineRef.current?.setMobileMove(input)}
          onLookDelta={(dx: number, dy: number) => engineRef.current?.applyLookDelta(dx, dy)}
        />

        {/* EXPANDED LEVEL 20 SETTINGS PANEL */}
        {settingsOpen && !customizeHudOpen && (
          <SettingsModal
            settings={settings}
            isMatchActive={isMatchActive}
            onUpdateSettings={handleUpdateSettings}
            onOpenCustomizeHud={() => {
              setSettingsOpen(false);
              setCustomizeHudOpen(true);
            }}
            onResetControls={handleResetControls}
            onResetSettings={handleResetSettings}
            onResetAllLocalData={handleResetAllLocalData}
            onClose={() => setSettingsOpen(false)}
          />
        )}

        {/* INTERACTIVE DRAG-AND-DROP CUSTOMIZE HUD EDITOR */}
        {customizeHudOpen && (
          <CustomizeHudOverlay
            layout={settings.hudLayout}
            stageWidth={stageWidth}
            stageHeight={stageHeight}
            isForcedRotated={isForcedRotated}
            onSave={handleSaveCustomHud}
            onCancel={() => {
              setCustomizeHudOpen(false);
              setSettingsOpen(true);
            }}
          />
        )}
      </div>
    </main>
  );
}
