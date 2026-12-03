import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  Backpack,
  Bomb,
  Camera,
  ChevronsDown,
  ChevronsUp,
  ChevronRight,
  Cloud,
  Crosshair,
  Eye,
  EyeOff,
  Gamepad2,
  HeartPulse,
  Home,
  Maximize2,
  Minimize2,
  Package,
  Plus,
  Repeat,
  RotateCcw,
  RotateCw,
  Shield,
  Sliders,
  Thermometer,
  Trophy,
  Volume2,
  VolumeX,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { GRENADES } from '../game/grenades';
import { t } from '../game/i18n';
import type { KillTag } from '../game/scoreSystem';
import { GameSettings, HudControlId } from '../game/settings';
import { ActiveTouchSlot, MultiTouchRegistry, TouchControlId } from '../game/multiTouchInput';
import { HudSnapshot, MobileInputState, WEAPONS } from '../game/types';
import { TacticalMinimap } from './TacticalMinimap';

interface TacticalHUDProps {
  hud: HudSnapshot;
  settings: GameSettings;
  muted: boolean;
  showTouchControls: boolean;
  photoMode: boolean;
  isForcedRotated: boolean;
  isFullscreen: boolean;
  isRestarting: boolean;
  inventoryOpen: boolean;
  scoreboardOpen: boolean;
  localPlayerId?: string | null;
  mpIsHost: boolean;
  backpackContent?: React.ReactNode;
  multiplayerContent?: React.ReactNode;
  onRestartMission: () => void;
  onNextMission: () => void;
  onExitToMeeting: () => void;
  onReturnToMainMenu: () => void;
  onCycleSpectate: () => void;
  onOpenControls: () => void;
  onToggleBackpack: () => void;
  onToggleScoreboard: () => void;
  onSelectWeaponSlot: (slotIndex: number) => void;
  onCycleWeapon: () => void;
  onToggleHolster: () => void;
  onPickupWeapon: () => void;
  onPickupSupply: () => void;
  onReplaceWeaponSlot: (slotIndex: number) => void;
  onReplaceCurrentWeapon: () => void;
  onToggleCrouch: () => void;
  onToggleProne: () => void;
  onToggleSprint: () => void;
  onSetSprintHeld: (active: boolean) => void;
  onSetSprintLocked: (locked: boolean) => void;
  onJump: () => void;
  onTriggerVault: () => void;
  onToggleCover: () => void;
  onSetAim: (active: boolean) => void;
  onToggleThermal: () => void;
  onReload: () => void;
  onHeal: () => void;
  onCycleGrenade: () => void;
  onStartGrenadeAim: () => void;
  onReleaseGrenadeThrow: () => void;
  onCancelGrenadeThrow: () => void;
  onToggleMute: () => void;
  onToggleTouchControls: () => void;
  onTogglePhotoMode: () => void;
  onToggleFullscreen: () => void;
  onCaptureScreenshot: () => void;
  onInteract: (active: boolean) => void;
  onFire: (active: boolean) => void;
  onMobileMove: (input: Partial<MobileInputState>) => void;
  onLookDelta: (dx: number, dy: number) => void;
}

function getCompassLabel(yaw: number): string {
  const deg = (((Math.PI - yaw) * 180) / Math.PI + 360) % 360;
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const idx = Math.round(deg / 45) % 8;
  return `${String(Math.round(deg)).padStart(3, '0')}° ${dirs[idx]}`;
}

function formatMissionTime(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatKillTag(tag: KillTag): string {
  switch (tag) {
    case 'STEALTH_STREAK':
      return 'STEALTH STREAK';
    default:
      return tag;
  }
}

export const TacticalHUD: React.FC<TacticalHUDProps> = ({
  hud,
  settings,
  muted,
  showTouchControls,
  photoMode,
  isForcedRotated,
  isFullscreen,
  isRestarting,
  inventoryOpen,
  scoreboardOpen,
  localPlayerId,
  mpIsHost,
  backpackContent,
  multiplayerContent,
  onRestartMission,
  onNextMission,
  onExitToMeeting,
  onReturnToMainMenu,
  onCycleSpectate,
  onOpenControls,
  onToggleBackpack,
  onToggleScoreboard,
  onSelectWeaponSlot,
  onCycleWeapon,
  onToggleHolster,
  onPickupWeapon,
  onPickupSupply,
  onReplaceWeaponSlot,
  onReplaceCurrentWeapon,
  onToggleCrouch,
  onToggleProne,
  onToggleSprint,
  onSetSprintHeld,
  onSetSprintLocked,
  onJump,
  onTriggerVault,
  onToggleCover,
  onSetAim,
  onToggleThermal,
  onReload,
  onHeal,
  onCycleGrenade,
  onStartGrenadeAim,
  onReleaseGrenadeThrow,
  onCancelGrenadeThrow,
  onToggleMute,
  onToggleTouchControls,
  onTogglePhotoMode,
  onToggleFullscreen,
  onCaptureScreenshot,
  onInteract,
  onFire,
  onMobileMove,
  onLookDelta,
}) => {
  const [stickActive, setStickActive] = useState(false);
  const [replaceModalOpen, setReplaceModalOpen] = useState(false);
  const lastReplaceTickRef = useRef(0);
  const registryRef = useRef<MultiTouchRegistry | null>(null);
  if (!registryRef.current) {
    registryRef.current = new MultiTouchRegistry(12);
  }
  const stickElRef = useRef<HTMLDivElement | null>(null);
  const stickKnobElRef = useRef<HTMLDivElement | null>(null);
  const stickKnobTransformRef = useRef('translate3d(0px, 0px, 0)');
  const stickMovePayloadRef = useRef<Partial<MobileInputState>>({
    moveX: 0,
    moveY: 0,
    sprint: false,
  });
  const recentTapPointersRef = useRef<Map<number, number>>(new Map());
  const osTouchReconcileRafRef = useRef<number>(0);
  const liveOsTouchesRef = useRef<Array<{ clientX: number; clientY: number }>>([]);

  // Always-fresh refs so global window pointer listeners never rebind or read stale closures
  const latestRef = useRef({
    hud,
    settings,
    isForcedRotated,
    inventoryOpen,
    onMobileMove,
    onLookDelta,
    onFire,
    onSetAim,
    onSetSprintHeld,
    onSetSprintLocked,
    onInteract,
    onStartGrenadeAim,
    onReleaseGrenadeThrow,
    onCancelGrenadeThrow,
  });
  latestRef.current = {
    hud,
    settings,
    isForcedRotated,
    inventoryOpen,
    onMobileMove,
    onLookDelta,
    onFire,
    onSetAim,
    onSetSprintHeld,
    onSetSprintLocked,
    onInteract,
    onStartGrenadeAim,
    onReleaseGrenadeThrow,
    onCancelGrenadeThrow,
  };

  const updateStickForSlot = (
    originX: number,
    originY: number,
    clientX: number,
    clientY: number
  ) => {
    if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) return;
    let resolvedOx = originX;
    let resolvedOy = originY;
    const stickEl = stickElRef.current;
    if (stickEl) {
      const rect = stickEl.getBoundingClientRect();
      if (
        Number.isFinite(rect.left) &&
        Number.isFinite(rect.top) &&
        rect.width > 12 &&
        rect.height > 12
      ) {
        resolvedOx = rect.left + rect.width / 2;
        resolvedOy = rect.top + rect.height / 2;
      }
    }
    if (!Number.isFinite(resolvedOx) || !Number.isFinite(resolvedOy)) return;

    const { settings: curSettings, isForcedRotated: rot, onMobileMove: sendMove } =
      latestRef.current;
    const rawScale = curSettings.hudLayout.joystick.scale;
    const scale = Number.isFinite(rawScale) && rawScale > 0.15 ? rawScale : 1.0;
    const maxR = Math.max(12, 54 * scale);
    const rawDx = clientX - resolvedOx;
    const rawDy = clientY - resolvedOy;
    let dx = rot ? rawDy : rawDx;
    let dy = rot ? -rawDx : rawDy;

    const dist = Math.hypot(dx, dy);
    if (!Number.isFinite(dist)) return;
    if (dist > maxR && dist > 0.0001) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }

    const visualScale = 1 / Math.max(0.5, scale);
    const nextTransform = `translate3d(${(dx * visualScale).toFixed(1)}px, ${(dy * visualScale).toFixed(1)}px, 0)`;
    stickKnobTransformRef.current = nextTransform;
    if (stickKnobElRef.current) {
      stickKnobElRef.current.style.transform = nextTransform;
    }

    const nx = Math.max(-1, Math.min(1, dx / maxR));
    const ny = Math.max(-1, Math.min(1, -dy / maxR));
    if (!Number.isFinite(nx) || !Number.isFinite(ny)) return;
    const payload = stickMovePayloadRef.current;
    payload.moveX = nx;
    payload.moveY = ny;
    payload.sprint = dist > maxR * 0.84 && ny > 0.35;
    sendMove(payload);
  };

  const resetStickVisualAndInput = () => {
    setStickActive(false);
    stickKnobTransformRef.current = 'translate3d(0px, 0px, 0)';
    if (stickKnobElRef.current) {
      stickKnobElRef.current.style.transform = 'translate3d(0px, 0px, 0)';
    }
    const payload = stickMovePayloadRef.current;
    payload.moveX = 0;
    payload.moveY = 0;
    payload.sprint = false;
    latestRef.current.onMobileMove(payload);
  };

  const applySlotRelease = (
    slot: ActiveTouchSlot,
    isCancel: boolean,
    clientX: number,
    clientY: number
  ) => {
    const {
      onFire: sendFire,
      onSetAim: sendAim,
      onSetSprintHeld: sendSprintHeld,
      onSetSprintLocked: sendSprintLocked,
      onInteract: sendInteract,
      onReleaseGrenadeThrow: releaseGrenade,
      onCancelGrenadeThrow: cancelGrenade,
    } = latestRef.current;

    if (slot.controlId === 'joystick') {
      resetStickVisualAndInput();
    } else if (slot.controlId === 'fire') {
      sendFire(false);
    } else if (slot.controlId === 'sprint') {
      sendSprintHeld(false);
      if (!isCancel) {
        const elapsedMs = performance.now() - slot.startTime;
        const dragDist = Math.hypot(clientX - slot.startX, clientY - slot.startY);
        if (elapsedMs < 260 && dragDist < 16) {
          sendSprintLocked(!slot.wasSprinting);
        } else if (slot.wasSprinting) {
          sendSprintLocked(false);
        }
      }
    } else if (slot.controlId === 'aim') {
      if (isCancel) {
        sendAim(false);
      } else {
        const elapsedMs = performance.now() - slot.startTime;
        const dragDist = Math.hypot(clientX - slot.startX, clientY - slot.startY);
        if (elapsedMs < 260 && dragDist < 12) {
          sendAim(!slot.wasAiming);
        } else {
          sendAim(false);
        }
      }
    } else if (slot.controlId === 'interact') {
      sendInteract(false);
    } else if (slot.controlId === 'grenade') {
      if (isCancel) {
        cancelGrenade();
      } else {
        releaseGrenade();
      }
    }
  };

  const finishPointerById = (
    pointerId: number,
    isCancel: boolean,
    clientX: number,
    clientY: number
  ) => {
    recentTapPointersRef.current.delete(pointerId);
    const slot = registryRef.current!.release(pointerId, isCancel);
    if (!slot) return;
    applySlotRelease(slot, isCancel, clientX, clientY);
  };

  const handleLostCapture = (e: React.PointerEvent<HTMLElement>) => {
    // Window listeners track active pointerIds globally; do not prematurely cancel held fingers
    // when Android WebView / fullscreen / class-toggle drops implicit element pointer capture.
    registryRef.current?.clearCaptureTarget(e.pointerId);
  };

  // Single global pointermove / pointerup / pointercancel / OS touch / blur router keyed strictly by pointerId
  useEffect(() => {
    const reg = registryRef.current!;

    const onWindowPointerMove = (e: PointerEvent) => {
      if (!Number.isFinite(e.clientX) || !Number.isFinite(e.clientY)) return;
      const slot = reg.markMoved(e.pointerId, performance.now());
      if (!slot) return;

      const { isForcedRotated: rot, onLookDelta: sendLook } = latestRef.current;
      if (slot.controlId === 'joystick') {
        slot.x = e.clientX;
        slot.y = e.clientY;
        updateStickForSlot(slot.originX, slot.originY, e.clientX, e.clientY);
      } else if (slot.controlId === 'look') {
        const rawDx = e.clientX - slot.x;
        const rawDy = e.clientY - slot.y;
        slot.x = e.clientX;
        slot.y = e.clientY;
        const dx = rot ? rawDy : rawDx;
        const dy = rot ? -rawDx : rawDy;
        if (Number.isFinite(dx) && Number.isFinite(dy)) {
          sendLook(dx * 1.55, dy * 1.55);
        }
      } else if (slot.controlId === 'fire') {
        if (!slot.moved) {
          if (Math.hypot(e.clientX - slot.startX, e.clientY - slot.startY) < 4.5) {
            return;
          }
          slot.moved = true;
          slot.x = e.clientX;
          slot.y = e.clientY;
          return;
        }
        const rawDx = e.clientX - slot.x;
        const rawDy = e.clientY - slot.y;
        slot.x = e.clientX;
        slot.y = e.clientY;
        const dx = rot ? rawDy : rawDx;
        const dy = rot ? -rawDx : rawDy;
        if (Number.isFinite(dx) && Number.isFinite(dy)) {
          sendLook(dx * 1.45, dy * 1.45);
        }
      } else if (slot.controlId === 'aim' || slot.controlId === 'grenade') {
        const rawDx = e.clientX - slot.x;
        const rawDy = e.clientY - slot.y;
        slot.x = e.clientX;
        slot.y = e.clientY;
        const dx = rot ? rawDy : rawDx;
        const dy = rot ? -rawDx : rawDy;
        if (Number.isFinite(dx) && Number.isFinite(dy)) {
          sendLook(dx * 1.45, dy * 1.45);
        }
      }
    };

    const onWindowPointerUp = (e: PointerEvent) => {
      finishPointerById(e.pointerId, false, e.clientX, e.clientY);
    };

    const onWindowPointerCancel = (e: PointerEvent) => {
      finishPointerById(e.pointerId, true, e.clientX, e.clientY);
    };

    const onWindowEmergencyReset = () => {
      recentTapPointersRef.current.clear();
      liveOsTouchesRef.current.length = 0;
      if (osTouchReconcileRafRef.current) {
        cancelAnimationFrame(osTouchReconcileRafRef.current);
        osTouchReconcileRafRef.current = 0;
      }
      reg.releaseAll((slot) => {
        applySlotRelease(slot, true, slot.x, slot.y);
      }, true);
    };

    const syncLiveOsTouches = (e: TouchEvent) => {
      const list = liveOsTouchesRef.current;
      list.length = e.touches.length;
      for (let i = 0; i < e.touches.length; i++) {
        const t = e.touches[i];
        if (!list[i]) {
          list[i] = { clientX: t.clientX, clientY: t.clientY };
        } else {
          list[i].clientX = t.clientX;
          list[i].clientY = t.clientY;
        }
      }
    };

    // OS-level multi-touch safety net: if Android drops a pointerup event (either all fingers lifted
    // OR one finger dropped while another stays down), recover orphaned slots on the next rAF cleanly.
    const scheduleOsTouchReconcile = (e: TouchEvent) => {
      syncLiveOsTouches(e);
      if (reg.getActiveTouchCount() <= e.touches.length) return;
      if (osTouchReconcileRafRef.current) return;
      osTouchReconcileRafRef.current = requestAnimationFrame(() => {
        osTouchReconcileRafRef.current = 0;
        const live = liveOsTouchesRef.current;
        if (live.length === 0) {
          if (reg.getActiveTouchCount() > 0) {
            reg.releaseAllTouchSlots(true, (slot) => {
              applySlotRelease(slot, true, slot.x, slot.y);
            });
          }
        } else if (reg.getActiveTouchCount() > live.length) {
          reg.evictMissingTouches(live, (slot) => {
            applySlotRelease(slot, true, slot.x, slot.y);
          });
        }
      });
    };

    const onVisibilityChange = () => {
      if (document.hidden) onWindowEmergencyReset();
    };

    window.addEventListener('pointermove', onWindowPointerMove, { passive: true });
    window.addEventListener('pointerup', onWindowPointerUp);
    window.addEventListener('pointercancel', onWindowPointerCancel);
    window.addEventListener('touchstart', syncLiveOsTouches, { passive: true });
    window.addEventListener('touchend', scheduleOsTouchReconcile, { passive: true });
    window.addEventListener('touchcancel', scheduleOsTouchReconcile, { passive: true });
    window.addEventListener('blur', onWindowEmergencyReset);
    window.addEventListener('pagehide', onWindowEmergencyReset);
    document.addEventListener('visibilitychange', onVisibilityChange);
    document.addEventListener('freeze', onWindowEmergencyReset);

    return () => {
      if (osTouchReconcileRafRef.current) {
        cancelAnimationFrame(osTouchReconcileRafRef.current);
        osTouchReconcileRafRef.current = 0;
      }
      window.removeEventListener('pointermove', onWindowPointerMove);
      window.removeEventListener('pointerup', onWindowPointerUp);
      window.removeEventListener('pointercancel', onWindowPointerCancel);
      window.removeEventListener('touchstart', syncLiveOsTouches);
      window.removeEventListener('touchend', scheduleOsTouchReconcile);
      window.removeEventListener('touchcancel', scheduleOsTouchReconcile);
      window.removeEventListener('blur', onWindowEmergencyReset);
      window.removeEventListener('pagehide', onWindowEmergencyReset);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      document.removeEventListener('freeze', onWindowEmergencyReset);
      reg.releaseAll();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Reset all multi-touch pointer captures whenever gameplay pauses, opens backpack, ends, or restarts
  useEffect(() => {
    if (hud.phase !== 'playing' || inventoryOpen) {
      recentTapPointersRef.current.clear();
      registryRef.current?.releaseAll();
      resetStickVisualAndInput();
      if (hud.phase !== 'playing') {
        setReplaceModalOpen(false);
      }
      onSetSprintHeld(false);
      onSetAim(false);
      onFire(false);
      onInteract(false);
      onCancelGrenadeThrow();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hud.phase, inventoryOpen]);

  // If contextual interact button unmounts mid-hold (e.g. door opened / objective completed), clear interact state
  const hasInteractTarget = Boolean(
    hud.phase === 'playing' &&
      !hud.resultTransitionOutcome &&
      !hud.onZipline &&
      (hud.nearbyObjective || hud.nearbyZiplineLabel || hud.nearbyDoor)
  );
  useEffect(() => {
    if (!hasInteractTarget) {
      registryRef.current?.releaseByControl('interact', true);
      onInteract(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasInteractTarget]);

  // Close weapon replacement chooser automatically if player walks out of range
  useEffect(() => {
    if (!hud.nearbyWeaponPickup && replaceModalOpen) {
      setReplaceModalOpen(false);
    }
  }, [hud.nearbyWeaponPickup, replaceModalOpen]);

  // Close weapon replacement chooser cleanly with Escape
  useEffect(() => {
    if (!replaceModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setReplaceModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [replaceModalOpen]);

  // Open weapon replacement chooser when player presses F while slots are full
  useEffect(() => {
    const tick = hud.replacePromptTick ?? 0;
    if (tick > lastReplaceTickRef.current) {
      lastReplaceTickRef.current = tick;
      if (hud.nearbyWeaponPickup?.slotsFull && !hud.nearbyWeaponPickup.alreadyEquipped) {
        setReplaceModalOpen(true);
      }
    }
  }, [hud.replacePromptTick, hud.nearbyWeaponPickup]);

  const activeSpec = WEAPONS[hud.activeWeapon];
  const activeAmmo = hud.ammo[hud.activeWeapon];
  const effectiveMagSize = hud.activeEffectiveMagSize || activeSpec.magSize;
  const isEmptyMag = activeAmmo.mag === 0;
  const isLowAmmo = !isEmptyMag && activeAmmo.mag <= Math.ceil(effectiveMagSize * 0.25);
  const canReload =
    !hud.reloading && !hud.switching && activeAmmo.mag < effectiveMagSize && activeAmmo.reserve > 0;
  const canHeal = hud.medkits > 0 && hud.health < hud.maxHealth && !hud.healing && !hud.vaulting;
  const activeGrenadeSpec = GRENADES[hud.activeGrenade];
  const activeGrenadeQty = hud.throwables[hud.activeGrenade] ?? 0;
  const totalGrenadeQty =
    (hud.throwables.frag ?? 0) + (hud.throwables.smoke ?? 0) + (hud.throwables.flash ?? 0);
  const canThrowGrenade = !hud.vaulting && (activeGrenadeQty > 0 || totalGrenadeQty > 0);
  const spreadPx = Math.round(Math.min(34, Math.max(6, 6 + hud.crosshairSpread * 520)));

  const activeObj =
    hud.activeObjectiveIndex >= 0 ? hud.objectives[hud.activeObjectiveIndex] : null;
  const completedCount = hud.objectives.filter((o) => o.completed).length;
  const totalCount = hud.objectives.length;

  const accuracyPct =
    hud.shotsFired > 0 ? Math.min(100, Math.round((hud.shotsHit / hud.shotsFired) * 100)) : 0;

  const getControlStyle = (id: HudControlId): React.CSSProperties => {
    const cfg = settings.hudLayout[id];
    return {
      left: `${cfg.xPct}%`,
      top: `${cfg.yPct}%`,
      transform: `translate(-50%, -50%) scale(${cfg.scale})`,
      opacity: cfg.opacity,
    };
  };

  // Independent tap/toggle button pointerdown helper (never leaves lingering registry slots on unmounting buttons)
  const triggerTapControl = (
    e: React.PointerEvent<HTMLElement>,
    _controlId: TouchControlId,
    action: () => void
  ) => {
    e.stopPropagation();
    const now = performance.now();
    const recent = recentTapPointersRef.current;
    const prevAt = recent.get(e.pointerId);
    if (prevAt !== undefined && now - prevAt < 140) return;
    if (recent.size > 10) {
      for (const [pid, ts] of recent) {
        if (now - ts > 400) recent.delete(pid);
      }
    }
    recent.set(e.pointerId, now);
    action();
  };

  const claimHoldControl = (
    e: React.PointerEvent<HTMLElement>,
    controlId: TouchControlId,
    options?: {
      capture?: boolean;
      originX?: number;
      originY?: number;
      wasAiming?: boolean;
      wasSprinting?: boolean;
    }
  ) => {
    const captureTarget = options?.capture !== false ? e.currentTarget : null;
    if (captureTarget) {
      try {
        captureTarget.setPointerCapture?.(e.pointerId);
      } catch {
        // Ignore capture failure on unsupported/transient targets
      }
    }
    return registryRef.current!.claim(
      e.pointerId,
      controlId,
      e.clientX,
      e.clientY,
      true,
      options?.originX ?? 0,
      options?.originY ?? 0,
      options?.wasAiming ?? false,
      performance.now(),
      options?.wasSprinting ?? false,
      e.pointerType || 'touch',
      captureTarget,
      (evicted) => applySlotRelease(evicted, true, evicted.x, evicted.y)
    );
  };

  // Large Left Virtual Analog Joystick (independent pointerId for multi-touch + pointer capture)
  const handleStickDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    const ox = rect.left + rect.width / 2;
    const oy = rect.top + rect.height / 2;
    const slot = claimHoldControl(e, 'joystick', { originX: ox, originY: oy });
    if (!slot) return;
    setStickActive(true);
    updateStickForSlot(ox, oy, e.clientX, e.clientY);
  };

  // Full Right-Side Touch Camera Area (independent pointerId, smooth yaw & pitch)
  const handleLookPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (hud.phase !== 'playing' || hud.resultTransitionOutcome) return;
    claimHoldControl(e, 'look');
  };

  if (photoMode) {
    return (
      <div className="pointer-events-none absolute inset-0 z-20 flex items-end justify-end p-4">
        <div className="pointer-events-auto flex items-center gap-2">
          <button
            onClick={onCaptureScreenshot}
            className="flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 text-xs font-medium text-zinc-100 bg-zinc-950/85 border border-white/15 rounded hover:bg-zinc-900 transition-colors"
            title="Save Landscape Screenshot"
          >
            <Camera className="w-3.5 h-3.5 text-amber-400" />
            <span>Capture</span>
          </button>
          <button
            onClick={onTogglePhotoMode}
            className="flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 text-xs font-medium text-zinc-200 bg-zinc-950/85 border border-white/15 rounded hover:bg-zinc-900 transition-colors"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Show HUD</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className="pointer-events-none absolute inset-0 z-20 overflow-hidden select-none touch-none"
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Subtle Damage Edge Vignette Flash */}
      {hud.damageFlashAlpha > 0.02 && (
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            boxShadow: `inset 0 0 96px rgba(185, 28, 28, ${hud.damageFlashAlpha * 0.55})`,
          }}
        />
      )}

      {/* Inside Smoke Screen Haze (No backdrop-blur over WebGL) */}
      {hud.inSmokeEffect && hud.phase === 'playing' && (
        <div
          className="absolute inset-0 pointer-events-none z-[14]"
          style={{
            background:
              'radial-gradient(circle at center, rgba(148,163,184,0.38) 15%, rgba(100,116,139,0.72) 100%)',
          }}
        />
      )}

      {/* Flashbang Temporary Concussive Whiteout (Decays smoothly to 0) */}
      {hud.flashBlindAlpha > 0.01 && hud.phase === 'playing' && (
        <div
          className="absolute inset-0 pointer-events-none z-[25] bg-slate-50"
          style={{
            opacity: Math.min(0.94, hud.flashBlindAlpha),
          }}
        />
      )}

      {/* Subtle Red Directional Damage Indicators pointing toward Attacker */}
      {hud.phase === 'playing' && hud.damageIndicators.length > 0 && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-[12]">
          <div className="relative w-52 h-52 flex items-center justify-center">
            {hud.damageIndicators.map((ind) => (
              <div
                key={ind.id}
                className="absolute inset-0 flex items-start justify-center"
                style={{
                  transform: `rotate(${ind.angleDeg}deg)`,
                  opacity: ind.alpha * 0.9,
                }}
              >
                <svg className="w-14 h-5 -mt-1 drop-shadow-[0_0_6px_rgba(239,68,68,0.75)]" viewBox="0 0 56 20">
                  <path
                    d="M 4 17 Q 28 2 52 17 L 45 19 Q 28 8 11 19 Z"
                    fill="rgba(239, 68, 68, 0.92)"
                  />
                </svg>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Subtle FLIR Thermal Camera Scanlines, Grain & Edge Vignette */}
      {hud.thermalActive && hud.phase === 'playing' && (
        <div className="absolute inset-0 pointer-events-none z-[1]">
          <div
            className="absolute inset-0"
            style={{
              background:
                'radial-gradient(circle at center, transparent 52%, rgba(2, 6, 12, 0.56) 100%)',
            }}
          />
          <div
            className="absolute inset-0 opacity-60"
            style={{
              backgroundImage:
                'repeating-linear-gradient(to bottom, rgba(165, 200, 230, 0.035) 0px, transparent 1px, transparent 3px)',
            }}
          />
          <svg className="absolute inset-0 w-full h-full opacity-[0.045]" aria-hidden="true">
            <filter id="flir-noise">
              <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" stitchTiles="stitch" />
            </filter>
            <rect width="100%" height="100%" filter="url(#flir-noise)" />
          </svg>
        </div>
      )}

      {/* ADS OPTIC & MAGNIFIED SCOPE OVERLAYS (Manual player control, zero fake outlines/auto-lock) */}
      {hud.aiming && hud.phase === 'playing' && hud.activeScopeType === 'red_dot' && (
        <div className="absolute inset-0 pointer-events-none z-[2] flex items-center justify-center">
          <div className="relative w-32 h-24 rounded-2xl border-2 border-zinc-400/35 bg-sky-300/[0.03] shadow-[inset_0_0_24px_rgba(14,165,233,0.08)] flex items-center justify-center">
            <div className="w-2.5 h-2.5 rounded-full border border-red-400/70 shadow-[0_0_8px_rgba(239,68,68,0.65)]" />
            <span className="absolute -bottom-4 text-[8px] font-mono-tac tracking-widest text-zinc-300/80">
              RDS · 1.2x
            </span>
          </div>
        </div>
      )}

      {hud.aiming && hud.phase === 'playing' && hud.activeScopeType === '2x' && (
        <div className="absolute inset-0 pointer-events-none z-[2] flex items-center justify-center">
          <div
            className="absolute inset-0"
            style={{
              background:
                'radial-gradient(circle at center, transparent 42%, rgba(6, 8, 7, 0.56) 68%, rgba(4, 5, 5, 0.84) 100%)',
            }}
          />
          <div className="relative w-56 h-56 sm:w-64 sm:h-64 rounded-full border-2 border-zinc-300/45 shadow-[0_0_30px_rgba(0,0,0,0.65)] flex items-center justify-center">
            <div className="absolute left-4 right-4 h-[1px] bg-white/20" />
            <div className="absolute top-4 bottom-4 w-[1px] bg-white/20" />
            <div className="w-8 h-8 rounded-full border border-amber-300/50" />
            <span className="absolute bottom-3 text-[9px] font-mono-tac tracking-wider text-amber-300/85 bg-zinc-950/75 px-1.5 py-0.5 rounded">
              2.0x OPTIC
            </span>
          </div>
        </div>
      )}

      {hud.aiming &&
        hud.phase === 'playing' &&
        (hud.activeScopeType === '4x' || hud.activeScopeType === 'sniper') && (
          <div className="absolute inset-0 pointer-events-none z-[2] flex items-center justify-center">
            <div
              className="absolute inset-0"
              style={{
                background:
                  hud.activeWeapon === 'dmr' && hud.activeScopeType === '4x'
                    ? 'radial-gradient(circle at center, transparent 30%, rgba(5, 7, 6, 0.84) 56%, rgba(3, 4, 4, 0.96) 100%)'
                    : 'radial-gradient(circle at center, transparent 34%, rgba(6, 8, 7, 0.78) 62%, rgba(4, 5, 5, 0.94) 100%)',
              }}
            />
            <div className="relative w-64 h-64 sm:w-72 sm:h-72 rounded-full border-2 border-zinc-200/45 flex items-center justify-center">
              <div className="absolute left-2 right-2 h-[1px] bg-white/25" />
              <div className="absolute top-2 bottom-2 w-[1px] bg-white/25" />
              <div className="w-12 h-12 rounded-full border border-white/20" />
              <span className="absolute bottom-3.5 text-[9px] font-mono-tac tracking-wider text-sky-300/90 bg-zinc-950/80 px-1.5 py-0.5 rounded">
                {hud.activeWeapon === 'dmr'
                  ? hud.activeScopeType === '4x'
                    ? '4x LONG OPTIC'
                    : 'SNIPER OPTIC'
                  : '4.0x OPTIC'}
              </span>
            </div>
          </div>
        )}

      {/* RIGHT TOUCH CAMERA AREA: Covers the right 62% of the landscape screen */}
      {hud.phase === 'playing' && !hud.resultTransitionOutcome && !hud.downedSpectatingName && showTouchControls && (
        <div
          className="pointer-events-auto absolute top-0 right-0 bottom-0 left-[38%] z-0 touch-none"
          onPointerDown={handleLookPointerDown}
          onLostPointerCapture={handleLostCapture}
        />
      )}

      {/* MULTIPLAYER FLOATING 3D TEAMMATE OVERHEAD TAGS */}
      {(hud.phase === 'playing' || hud.phase === 'countdown') &&
        hud.isMultiplayer &&
        hud.teammates.length > 0 && (
          <div className="pointer-events-none absolute inset-0 z-[8] overflow-hidden">
            {hud.teammates.map((tm) => {
              if (tm.isLocal || !tm.visible) return null;
              const hpPct = Math.max(0, Math.min(100, (tm.health / Math.max(1, tm.maxHealth)) * 100));
            return (
              <div
                key={tm.playerId}
                style={{
                  left: `${tm.screenX * 100}%`,
                  top: `${tm.screenY * 100}%`,
                  transform: 'translate(-50%, -100%)',
                }}
                className="absolute px-2 py-0.5 rounded bg-zinc-950/78 border border-sky-400/40 text-center shadow whitespace-nowrap"
              >
                <div className="text-[9px] font-mono-tac font-semibold text-sky-200 leading-tight">
                  {tm.displayName}
                  {!tm.alive && <span className="text-red-400 ml-1">DOWN</span>}
                </div>
                <div className="w-14 h-1 bg-zinc-800 rounded overflow-hidden mt-0.5 mx-auto">
                  <div
                    className={`h-full ${tm.alive ? 'bg-sky-400' : 'bg-red-500'}`}
                    style={{ width: `${hpPct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* MINIMAL HORIZONTAL TOP BAR (Hidden in 3D Meeting Lobby so Lobby UI owns top bar cleanly) */}
      {hud.phase !== 'lobby' && (
      <div
        className={`absolute top-2 left-2.5 right-2.5 flex items-start justify-between gap-2 pointer-events-none ${
          inventoryOpen ? 'z-40' : 'z-10'
        }`}
      >
        {/* Top-Left: Compact Rotating Radar + Clean Active Mission Objective HUD + Squad Roster */}
        <div
          className="flex items-start gap-1.5"
          style={{ transform: 'scale(var(--ui-panel-scale, 1))', transformOrigin: 'top left' }}
        >
          <TacticalMinimap hud={hud} />
          <div className="flex flex-col gap-1">
            {(hud.phase === 'playing' || hud.phase === 'countdown') && (
              <div className="bg-zinc-950/82 border border-white/14 px-2 py-1 rounded max-w-[168px] sm:max-w-[184px]">
                <div className="flex items-center justify-between gap-1.5 text-[8.5px] font-mono-tac tracking-wider text-amber-400">
                  <span>OBJ</span>
                  <span className="tabular-nums font-bold text-amber-300">
                    LEFT: {hud.enemiesRemaining}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-1.5 text-[10px] font-semibold text-zinc-100 leading-tight mt-0.5">
                  <span className="truncate">Eliminate enemies</span>
                  <span className="tabular-nums font-mono-tac text-[9px] text-zinc-400 shrink-0">
                    {Math.max(0, hud.enemiesTotal - hud.enemiesRemaining)}/{hud.enemiesTotal}
                  </span>
                </div>
                {activeObj && (
                  <div className="flex items-center justify-between gap-1.5 text-[8.5px] font-mono-tac text-zinc-400 mt-0.5 pt-0.5 border-t border-white/10">
                    <span className="truncate">{activeObj.title}</span>
                    <span className="tabular-nums text-amber-300/90 shrink-0">
                      {Math.round(Math.hypot(hud.playerX - activeObj.x, hud.playerZ - activeObj.z))}m
                    </span>
                  </div>
                )}
              </div>
            )}

            {(hud.phase === 'playing' || hud.phase === 'countdown') &&
              hud.isMultiplayer &&
              hud.teammates.length > 0 && (
                <div className="flex flex-col gap-0.5 bg-zinc-950/80 border border-white/12 px-1.5 py-1 rounded max-w-[168px]">
                  {hud.teammates.map((tm) => {
                    const pct = Math.max(
                      0,
                      Math.min(100, (tm.health / Math.max(1, tm.maxHealth)) * 100)
                    );
                    return (
                      <div
                        key={tm.playerId}
                        className="flex items-center justify-between gap-1.5 text-[9px] font-mono-tac"
                      >
                        <div className="flex items-center gap-1 min-w-0">
                          <span className="text-[8.5px] text-zinc-500 shrink-0">
                            P{tm.slotIndex + 1}
                          </span>
                          <span
                            className={`truncate ${
                              tm.alive
                                ? tm.isLocal
                                  ? 'text-amber-200 font-semibold'
                                  : 'text-sky-200'
                                : 'text-zinc-500 line-through'
                            }`}
                          >
                            {tm.displayName}
                          </span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <div className="w-8 h-1 bg-zinc-800 rounded overflow-hidden">
                            <div
                              className={`h-full ${
                                tm.alive
                                  ? tm.isLocal
                                    ? 'bg-amber-400'
                                    : 'bg-sky-400'
                                  : 'bg-red-500'
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span
                            className={`tabular-nums text-[8px] font-semibold w-7 text-right ${
                              tm.alive ? 'text-emerald-400' : 'text-red-400'
                            }`}
                          >
                            {tm.alive ? 'ALIVE' : 'DEAD'}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
          </div>
        </div>

        {/* Top-Center: Compass, Synchronized Timer, Alert Status & Team Score */}
        <div
          className="flex items-center gap-1.5 text-[9.5px] font-mono-tac text-zinc-200 bg-zinc-950/80 border border-white/12 px-2 py-0.5 rounded whitespace-nowrap"
          style={{ transform: 'scale(var(--ui-panel-scale, 1))', transformOrigin: 'top center' }}
        >
          <span>{getCompassLabel(hud.cameraYaw)}</span>
          <span className="text-zinc-500">·</span>
          <span className="tabular-nums text-amber-300 font-semibold">
            {formatMissionTime(hud.elapsedSeconds)}
          </span>
          <span className="text-zinc-500">·</span>
          <span
            className={
              hud.alertLevel === 'HOSTILE'
                ? 'text-red-400 font-semibold'
                : hud.alertLevel === 'ESCALATED'
                  ? 'text-orange-400 font-semibold'
                  : hud.alertLevel === 'SUSPICIOUS'
                    ? 'text-amber-400 font-semibold'
                    : 'text-emerald-400'
            }
          >
            {hud.alertLevel === 'HOSTILE'
              ? 'Combat'
              : hud.alertLevel === 'ESCALATED'
                ? 'Alert'
                : hud.alertLevel === 'SUSPICIOUS'
                  ? 'Notice'
                  : 'Clear'}
          </span>
          <span className="text-zinc-500">·</span>
          <span className="tabular-nums text-zinc-300">
            {hud.enemiesRemaining}/{hud.enemiesTotal}
          </span>
          {(hud.phase === 'playing' || hud.phase === 'countdown') && (
            <>
              <span className="text-zinc-500">·</span>
              <span className="tabular-nums text-emerald-300 font-semibold">
                TEAM {hud.teamScore}
              </span>
            </>
          )}
        </div>

        {/* Top-Right: Compact Utility Controls + SCORE + CONTROLS Settings Button */}
        <div
          className="pointer-events-auto flex items-center gap-1"
          style={{ transform: 'scale(var(--ui-panel-scale, 1))', transformOrigin: 'top right' }}
        >
          {(hud.phase === 'playing' || hud.phase === 'countdown') && !hud.resultTransitionOutcome && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onToggleScoreboard();
              }}
              className={`flex items-center gap-1 min-h-[30px] px-2 py-1 text-[10px] font-mono-tac font-semibold rounded border transition-colors whitespace-nowrap shrink-0 ${
                scoreboardOpen
                  ? 'bg-amber-500 border-amber-300 text-zinc-950 shadow-lg'
                  : 'bg-zinc-950/82 border-white/20 text-zinc-100 hover:bg-zinc-900 hover:border-amber-400/50'
              }`}
              title="Toggle Scoreboard (Tab)"
              aria-label="Toggle Scoreboard"
            >
              <Trophy className={`w-3 h-3 ${scoreboardOpen ? 'text-zinc-950' : 'text-amber-400'}`} />
              <span>{t(settings.gameplay.language, 'score')}</span>
              <span
                className={`tabular-nums px-1 rounded text-[9px] ${
                  scoreboardOpen ? 'bg-zinc-950/20 text-zinc-950' : 'bg-zinc-900 text-amber-300'
                }`}
              >
                {hud.score}
              </span>
            </button>
          )}

          <button
            onClick={(e) => {
              e.stopPropagation();
              onOpenControls();
            }}
            className="flex items-center gap-1 min-h-[30px] px-2 py-1 text-[10px] font-semibold text-amber-200 bg-zinc-950/82 border border-amber-400/45 rounded hover:bg-zinc-900 transition-colors whitespace-nowrap shrink-0"
            title="Controls & HUD Settings"
          >
            <Sliders className="w-3 h-3 text-amber-400" />
            <span>CONTROLS</span>
          </button>

          <button
            onClick={onToggleFullscreen}
            className="flex items-center justify-center min-h-[30px] min-w-[30px] px-1.5 py-1 text-[10px] font-medium text-zinc-200 bg-zinc-950/75 border border-white/12 rounded hover:bg-zinc-900 transition-colors shrink-0"
            title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen Landscape'}
          >
            {isFullscreen ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
          </button>

          <button
            onClick={onToggleTouchControls}
            className={`flex items-center gap-1 min-h-[30px] px-2 py-1 text-[10px] font-medium rounded border transition-colors whitespace-nowrap shrink-0 ${
              showTouchControls
                ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                : 'bg-zinc-950/75 border-white/12 text-zinc-200 hover:bg-zinc-900'
            }`}
            title="Toggle Mobile Touch Controls"
          >
            <Gamepad2 className="w-3 h-3" />
            <span className="hidden md:inline">Touch</span>
          </button>

          <button
            onClick={onTogglePhotoMode}
            className="flex items-center justify-center min-h-[30px] min-w-[30px] text-zinc-200 bg-zinc-950/75 border border-white/12 rounded hover:bg-zinc-900 transition-colors"
            title="Hide HUD (H)"
          >
            <EyeOff className="w-3 h-3" />
          </button>

          <button
            onClick={onCaptureScreenshot}
            className="flex items-center justify-center min-h-[30px] min-w-[30px] text-zinc-200 bg-zinc-950/75 border border-white/12 rounded hover:bg-zinc-900 transition-colors"
            title="Save Screenshot"
          >
            <Camera className="w-3 h-3 text-amber-400" />
          </button>

          <button
            onClick={onToggleMute}
            className="min-h-[30px] min-w-[30px] flex items-center justify-center text-zinc-200 bg-zinc-950/75 border border-white/12 rounded hover:bg-zinc-900 transition-colors"
            title={muted ? 'Unmute Audio' : 'Mute Audio'}
          >
            {muted ? <VolumeX className="w-3.5 h-3.5 text-zinc-400" /> : <Volume2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>
      )}

      {/* CUSTOMIZABLE BACKPACK BUTTON (Positioned via HUD Customizer layout) */}
      {hud.phase === 'playing' && !hud.resultTransitionOutcome && (
        <button
          style={getControlStyle('backpack')}
          onPointerDown={(e) => triggerTapControl(e, 'backpack', onToggleBackpack)}
          onClick={(e) => {
            if (e.detail !== 0) return;
            e.stopPropagation();
            onToggleBackpack();
          }}
          className={`touch-none pointer-events-auto absolute z-40 w-12 h-11 rounded-xl border flex flex-col items-center justify-center active:scale-95 transition-transform shadow-md ${
            inventoryOpen
              ? 'bg-amber-500 border-amber-300 text-zinc-950'
              : 'bg-zinc-950/70 border-amber-400/45 text-zinc-100 hover:bg-zinc-900'
          }`}
          title="Open / Close Backpack (B)"
          aria-label="Toggle Backpack Inventory"
        >
          <Backpack className={`w-4 h-4 ${inventoryOpen ? 'text-zinc-950' : 'text-amber-400'}`} />
          <span className="text-[7px] font-semibold leading-none mt-0.5">BAG</span>
        </button>
      )}

      {/* TEMPORARY AUTO-EXPIRING KILL FEED (Top-Right beneath utility bar) */}
      {(hud.phase === 'playing' || hud.phase === 'countdown') &&
        !hud.resultTransitionOutcome &&
        hud.killFeed.length > 0 && (
          <div
            className="pointer-events-none absolute top-11 right-2.5 z-15 flex flex-col items-end gap-0.5 max-w-[196px]"
            style={{ transform: 'scale(var(--ui-panel-scale, 1))', transformOrigin: 'top right' }}
          >
            {hud.killFeed.slice(0, 4).map((kf) => (
              <div
                key={kf.id}
                className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-zinc-950/82 border border-white/12 text-[9px] font-mono-tac text-zinc-200 shadow"
              >
                <span className="font-semibold text-amber-300 truncate max-w-[62px]">
                  {kf.killerName}
                </span>
                <span className="text-zinc-500">[{WEAPONS[kf.weaponId]?.shortLabel ?? kf.weaponId}]</span>
                <span className="text-zinc-300 truncate max-w-[56px]">{kf.victimLabel}</span>
                <span className="text-emerald-400 font-bold tabular-nums">+{kf.points}</span>
              </div>
            ))}
          </div>
        )}

      {/* FLOATING +SCORE FEEDBACK POPUPS NEAR RETICLE */}
      {hud.phase === 'playing' &&
        !hud.resultTransitionOutcome &&
        hud.scorePopups.length > 0 && (
          <div
            className="pointer-events-none absolute top-[26%] left-[55%] z-20 flex flex-col gap-0.5"
            style={{ transform: 'scale(var(--ui-panel-scale, 1))', transformOrigin: 'top left' }}
          >
            {hud.scorePopups.slice(-3).map((sp) => (
              <div
                key={sp.id}
                style={{ opacity: sp.alpha }}
                className="flex items-center gap-1 px-2 py-0.5 rounded bg-zinc-950/85 border border-amber-400/55 shadow-lg whitespace-nowrap"
              >
                <span className="font-mono-tac text-[10px] font-bold text-amber-300 tabular-nums">
                  +{sp.points}
                </span>
                <span className="text-[9px] font-mono-tac text-zinc-100">{sp.label}</span>
                {sp.tags.slice(0, 2).map((tag) => (
                  <span
                    key={tag}
                    className="px-1 py-0 rounded bg-amber-500/20 text-[7.5px] font-mono-tac text-amber-200 font-semibold"
                  >
                    {formatKillTag(tag)}
                  </span>
                ))}
              </div>
            ))}
          </div>
        )}

      {/* THERMAL VISION TOGGLE + COMPACT BATTERY INDICATOR (Customizable Position) */}
      {hud.phase === 'playing' && !hud.resultTransitionOutcome && (
        <div
          className="pointer-events-auto absolute z-10 flex flex-col items-end gap-1"
          style={getControlStyle('thermal')}
        >
          <button
            onPointerDown={(e) => {
              if (!hud.thermalActive && hud.thermalBattery < 6) {
                e.stopPropagation();
                return;
              }
              triggerTapControl(e, 'thermal', onToggleThermal);
            }}
            onClick={(e) => {
              if (e.detail !== 0) return;
              e.stopPropagation();
              if (!(!hud.thermalActive && hud.thermalBattery < 6)) onToggleThermal();
            }}
            aria-disabled={!hud.thermalActive && hud.thermalBattery < 6}
            className={`touch-none flex items-center gap-1.5 min-h-[36px] px-2.5 py-1 text-[11px] font-mono-tac rounded border transition-colors ${
              hud.thermalActive
                ? 'bg-sky-400/85 border-sky-100 text-zinc-950 font-semibold'
                : hud.thermalBattery < 6
                  ? 'bg-zinc-950/45 border-white/10 text-zinc-500 cursor-not-allowed'
                  : 'bg-zinc-950/55 border-white/18 text-zinc-200 hover:bg-zinc-900/75'
            }`}
            title="Toggle Thermal Vision (T)"
          >
            <Thermometer className="w-3.5 h-3.5" />
            <span>THERMAL</span>
            <span className="text-[10px] opacity-85">{hud.thermalBattery}%</span>
          </button>
          <div className="w-28 h-1 bg-zinc-950/65 border border-white/10 rounded overflow-hidden">
            <div
              className={`h-full transition-all duration-150 ${
                hud.thermalActive
                  ? 'bg-sky-300'
                  : hud.thermalBattery <= 20
                    ? 'bg-red-400'
                    : 'bg-emerald-400/80'
              }`}
              style={{ width: `${hud.thermalBattery}%` }}
            />
          </div>
        </div>
      )}

      {/* CENTER TACTICAL CROSSHAIR (Turns RED immediately over enemy hitbox, white otherwise) */}
      {hud.phase === 'playing' && !hud.resultTransitionOutcome && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-10">
          <div className="relative flex items-center justify-center">
            <div
              className={`rounded-full transition-colors duration-75 ${
                hud.targetOnEnemy
                  ? 'w-1.5 h-1.5 bg-red-500'
                  : hud.aiming
                    ? 'w-1 h-1 bg-white'
                    : 'w-1 h-1 bg-white/75'
              }`}
            />
            <div
              className={`relative flex items-center justify-center transition-opacity duration-100 ${
                hud.aiming || hud.targetOnEnemy ? 'opacity-100' : 'opacity-70'
              }`}
            >
              <div
                className={`absolute w-2.5 h-[1.5px] transition-colors duration-75 ${
                  hud.targetOnEnemy ? 'bg-red-500' : 'bg-white/90'
                }`}
                style={{ transform: `translateX(-${spreadPx}px)` }}
              />
              <div
                className={`absolute w-2.5 h-[1.5px] transition-colors duration-75 ${
                  hud.targetOnEnemy ? 'bg-red-500' : 'bg-white/90'
                }`}
                style={{ transform: `translateX(${spreadPx}px)` }}
              />
              <div
                className={`absolute h-2.5 w-[1.5px] transition-colors duration-75 ${
                  hud.targetOnEnemy ? 'bg-red-500' : 'bg-white/90'
                }`}
                style={{ transform: `translateY(-${spreadPx}px)` }}
              />
              <div
                className={`absolute h-2.5 w-[1.5px] transition-colors duration-75 ${
                  hud.targetOnEnemy ? 'bg-red-500' : 'bg-white/90'
                }`}
                style={{ transform: `translateY(${spreadPx}px)` }}
              />
            </div>

            {/* Crisp Short Hit Marker (distinct stronger indicator for headshots) */}
            {hud.hitMarkerAlpha > 0.05 && (
              <div
                className="absolute flex items-center justify-center"
                style={{
                  opacity: hud.hitMarkerAlpha,
                  transform: `scale(${
                    hud.hitHeadshot ? 1.15 + hud.hitMarkerAlpha * 0.28 : 0.95 + hud.hitMarkerAlpha * 0.1
                  })`,
                }}
              >
                {hud.hitHeadshot && (
                  <div className="absolute w-7 h-7 rounded-full border border-red-400/80" />
                )}
                {[45, 135, 225, 315].map((deg) => (
                  <div
                    key={deg}
                    className="absolute flex items-center justify-center"
                    style={{ transform: `rotate(${deg}deg)` }}
                  >
                    <div
                      className={
                        hud.hitHeadshot
                          ? 'w-2.5 h-[2.5px] bg-red-500 translate-x-[9px] shadow-[0_0_4px_rgba(239,68,68,0.85)]'
                          : 'w-2 h-[1.75px] bg-white translate-x-[7px]'
                      }
                    />
                  </div>
                ))}
              </div>
            )}

            {/* Subtle Empty-Mag Dry-Fire RELOAD Prompt (Critical Gameplay Warning) */}
            {hud.emptyClickPrompt && !hud.reloading && (
              <div
                className={`absolute -top-9 px-2 py-0.5 rounded border text-[10px] font-mono-tac font-bold tracking-wider whitespace-nowrap pointer-events-none ${
                  activeAmmo.reserve > 0
                    ? 'bg-zinc-950/90 border-amber-400/70 text-amber-300'
                    : 'bg-zinc-950/90 border-red-500/70 text-red-400'
                }`}
              >
                {activeAmmo.reserve > 0 ? 'RELOAD' : 'EMPTY · NO AMMO'}
              </div>
            )}

            {/* Smooth Enemy HP Indicator when targeting or damaging an enemy */}
            {hud.targetEnemy && (
              <div className="absolute top-8 flex flex-col items-center gap-0.5 pointer-events-none">
                <div className="w-24 h-1.5 bg-zinc-950/85 border border-white/20 rounded-sm overflow-hidden">
                  <div
                    className="h-full bg-red-500"
                    style={{
                      width: `${Math.max(
                        0,
                        Math.min(100, (hud.targetEnemy.visualHealth / hud.targetEnemy.maxHealth) * 100)
                      )}%`,
                    }}
                  />
                </div>
                <span className="text-[9px] font-mono-tac leading-none text-zinc-200 bg-zinc-950/75 px-1.5 py-0.5 rounded-sm">
                  {hud.targetEnemy.health} HP
                </span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* PICKUP NOTIFICATION TOAST (+Ammo / Equipped Weapon / Special) */}
      {hud.phase === 'playing' && !hud.resultTransitionOutcome && hud.pickupToast && (
        <div
          key={hud.pickupToast.id}
          style={{ transform: 'translateX(-50%) scale(var(--ui-panel-scale, 1))', transformOrigin: 'top center' }}
          className={`pointer-events-none absolute top-11 left-1/2 z-20 flex items-center gap-1 px-2.5 py-0.5 rounded border bg-zinc-950/90 text-[10px] font-mono-tac shadow-lg whitespace-nowrap ${
            hud.pickupToast.kind === 'special'
              ? 'border-cyan-400/55 text-cyan-300'
              : hud.pickupToast.kind === 'weapon'
                ? 'border-amber-400/55 text-amber-300'
                : 'border-emerald-400/50 text-emerald-300'
          }`}
        >
          <Package className="w-3 h-3" />
          <span>{hud.pickupToast.text}</span>
        </div>
      )}

      {/* NEARBY OBJECTIVE / ZIPLINE / DOOR INTERACT BUTTON (Customizable Position, Multi-Touch Ready) */}
      {hud.phase === 'playing' &&
        !hud.resultTransitionOutcome &&
        !hud.onZipline &&
        (hud.nearbyObjective || hud.nearbyZiplineLabel || hud.nearbyDoor) && (
        <div
          className="absolute z-10 flex flex-col items-center gap-1.5"
          style={getControlStyle('interact')}
        >
          <button
            onPointerDown={(e) => {
              e.stopPropagation();
              const slot = claimHoldControl(e, 'interact', { capture: false });
              if (slot) onInteract(true);
            }}
            onClick={(e) => {
              if (e.detail !== 0) return;
              e.stopPropagation();
              onInteract(true);
            }}
            className={`touch-none pointer-events-auto min-h-[44px] px-4 py-2 bg-zinc-950/90 text-xs font-medium rounded shadow-lg whitespace-nowrap border ${
              hud.nearbyObjective
                ? 'border-amber-400/60 text-amber-200'
                : hud.nearbyZiplineLabel
                  ? 'border-sky-400/70 text-sky-200'
                  : 'border-emerald-400/70 text-emerald-200'
            }`}
          >
            {hud.nearbyObjective
              ? `Hold: ${hud.nearbyObjective.title}`
              : hud.nearbyZiplineLabel
                ? `[E] Zipline: ${hud.nearbyZiplineLabel}`
                : hud.nearbyDoor?.isOpen
                  ? `[E] Close ${hud.nearbyDoor.label}`
                  : `[E] Open ${hud.nearbyDoor?.label}`}
          </button>
          {hud.nearbyObjective && hud.interactProgress > 0 && (
            <div className="w-40 h-1.5 bg-zinc-900 rounded overflow-hidden">
              <div
                className="h-full bg-amber-400 transition-all duration-75"
                style={{ width: `${Math.round(hud.interactProgress * 100)}%` }}
              />
            </div>
          )}
        </div>
      )}

      {/* NEARBY ARMOR / MEDKIT / GRENADE SUPPLY PICKUP BUTTON */}
      {hud.phase === 'playing' &&
        !hud.resultTransitionOutcome &&
        hud.nearbySupplyPickup &&
        !replaceModalOpen && (
        <div
          style={{ transform: 'translateX(-50%) scale(var(--ui-panel-scale, 1))', transformOrigin: 'bottom center' }}
          className={`pointer-events-auto absolute left-1/2 z-20 flex flex-col items-center gap-1 ${
            hud.nearbyWeaponPickup ? 'bottom-[120px]' : 'bottom-20'
          }`}
        >
          <button
            onPointerDown={(e) => triggerTapControl(e, 'pickupSupply', onPickupSupply)}
            onClick={(e) => {
              if (e.detail !== 0) return;
              e.stopPropagation();
              onPickupSupply();
            }}
            className={`touch-none flex items-center gap-1.5 min-h-[36px] px-2.5 py-1 bg-zinc-950/92 hover:bg-zinc-900 border rounded-md shadow-xl text-left active:scale-95 transition-transform ${
              hud.nearbySupplyPickup.kind === 'armor'
                ? 'border-sky-400/75'
                : hud.nearbySupplyPickup.kind === 'grenade'
                  ? 'border-amber-400/75'
                  : hud.nearbySupplyPickup.kind === 'special'
                    ? 'border-cyan-400/75'
                    : hud.nearbySupplyPickup.kind === 'health_plus'
                      ? 'border-emerald-400 shadow-emerald-950/50'
                      : 'border-emerald-400/75'
            }`}
          >
            {hud.nearbySupplyPickup.kind === 'armor' ? (
              <Shield className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            ) : hud.nearbySupplyPickup.kind === 'grenade' ? (
              hud.nearbySupplyPickup.grenadeType === 'smoke' ? (
                <Cloud className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
              ) : hud.nearbySupplyPickup.grenadeType === 'flash' ? (
                <Zap className="w-3.5 h-3.5 text-sky-300 shrink-0" />
              ) : (
                <Bomb className="w-3.5 h-3.5 text-red-400 shrink-0" />
              )
            ) : hud.nearbySupplyPickup.kind === 'special' ? (
              hud.nearbySupplyPickup.specialId === 'thermal_cell' ? (
                <Thermometer className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
              ) : (
                <Wrench className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
              )
            ) : hud.nearbySupplyPickup.kind === 'health_plus' ? (
              <Plus className="w-3.5 h-3.5 text-emerald-300 shrink-0 stroke-[2.75]" />
            ) : (
              <HeartPulse className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            )}
            <div className="flex flex-col leading-tight">
              <span
                className={`text-[10px] font-display font-bold tracking-wide ${
                  hud.nearbySupplyPickup.kind === 'armor'
                    ? 'text-sky-300'
                    : hud.nearbySupplyPickup.kind === 'grenade'
                      ? 'text-amber-300'
                      : hud.nearbySupplyPickup.kind === 'special'
                        ? 'text-cyan-300'
                        : 'text-emerald-300'
                }`}
              >
                {hud.nearbySupplyPickup.kind === 'health_plus'
                  ? `USE · ${hud.nearbySupplyPickup.name}`
                  : `PICK UP · ${hud.nearbySupplyPickup.name}`}
              </span>
              <span className="text-[8.5px] font-mono-tac text-zinc-400">
                {hud.nearbySupplyPickup.sublabel}
              </span>
            </div>
          </button>
        </div>
      )}

      {/* NEARBY WEAPON PICKUP BUTTON (Never auto-picks up; hides when moving away) */}
      {hud.phase === 'playing' &&
        !hud.resultTransitionOutcome &&
        hud.nearbyWeaponPickup &&
        !replaceModalOpen && (
        <div
          style={{ transform: 'translateX(-50%) scale(var(--ui-panel-scale, 1))', transformOrigin: 'bottom center' }}
          className="pointer-events-auto absolute bottom-20 left-1/2 z-20 flex flex-col items-center gap-1"
        >
          <button
            onPointerDown={(e) =>
              triggerTapControl(e, 'pickupWeapon', () => {
                if (hud.nearbyWeaponPickup?.slotsFull && !hud.nearbyWeaponPickup.alreadyEquipped) {
                  setReplaceModalOpen(true);
                } else {
                  onPickupWeapon();
                }
              })
            }
            onClick={(e) => {
              if (e.detail !== 0) return;
              e.stopPropagation();
              if (hud.nearbyWeaponPickup?.slotsFull && !hud.nearbyWeaponPickup.alreadyEquipped) {
                setReplaceModalOpen(true);
              } else {
                onPickupWeapon();
              }
            }}
            className="touch-none flex items-center gap-1.5 min-h-[36px] px-2.5 py-1 bg-zinc-950/92 hover:bg-zinc-900 border border-amber-400/75 rounded-md shadow-xl text-left active:scale-95 transition-transform"
          >
            <Package className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <div className="flex flex-col leading-tight">
              <span className="text-[10px] font-display font-bold text-amber-300 tracking-wide">
                {hud.nearbyWeaponPickup.alreadyEquipped
                  ? `AMMO · ${hud.nearbyWeaponPickup.name}`
                  : `PICK UP · ${hud.nearbyWeaponPickup.name}`}
              </span>
              <span className="text-[8.5px] font-mono-tac text-zinc-400">
                {hud.nearbyWeaponPickup.category}
                {hud.nearbyWeaponPickup.slotsFull && !hud.nearbyWeaponPickup.alreadyEquipped
                  ? ' · Replace'
                  : ' · F / Tap'}
              </span>
            </div>
          </button>
        </div>
      )}

      {/* REPLACE WEAPON MODAL (Only when all 3 weapon slots are full) */}
      {hud.phase === 'playing' &&
        !hud.resultTransitionOutcome &&
        replaceModalOpen &&
        hud.nearbyWeaponPickup && (
        <div
          className="pointer-events-auto absolute inset-0 z-30 bg-zinc-950/45 flex items-center justify-center p-3"
          onClick={(e) => {
            e.stopPropagation();
            setReplaceModalOpen(false);
          }}
        >
          <div
            className="bg-zinc-950/95 border border-amber-400/45 rounded-lg p-2.5 max-w-[270px] w-full shadow-2xl"
            style={{ transform: 'scale(var(--ui-panel-scale, 1))', transformOrigin: 'center center' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="text-[9px] font-mono-tac text-amber-400 tracking-wider">
              SLOTS FULL ({hud.weaponSlots.length}/3)
            </div>
            <h3 className="font-display text-sm font-bold text-zinc-100 mb-0.5">
              PICK UP · {hud.nearbyWeaponPickup.name}
            </h3>
            <p className="text-[10px] text-zinc-400 mb-2">
              Drop active weapon or choose slot to swap:
            </p>

            <button
              onClick={() => {
                onReplaceCurrentWeapon();
                setReplaceModalOpen(false);
              }}
              className="w-full flex items-center justify-between min-h-[34px] px-2.5 py-1 mb-1.5 bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/75 rounded text-left transition-colors"
            >
              <span className="text-[10.5px] font-display font-bold text-amber-200 tracking-wide">
                PICK UP · DROP CURRENT
              </span>
              <span className="text-[9.5px] font-mono-tac text-amber-300">
                {activeSpec.shortLabel}
              </span>
            </button>

            <div className="flex flex-col gap-1 mb-2">
              {hud.weaponSlots.map((slotWep, idx) => {
                if (!slotWep) return null;
                const slotSpec = WEAPONS[slotWep];
                const slotAmmo = hud.ammo[slotWep];
                return (
                  <button
                    key={`${slotWep}_${idx}`}
                    onClick={() => {
                      onReplaceWeaponSlot(idx);
                      setReplaceModalOpen(false);
                    }}
                    className="flex items-center justify-between min-h-[32px] px-2 py-1 bg-zinc-900 hover:bg-zinc-800 border border-white/15 hover:border-amber-400/60 rounded text-left transition-colors"
                  >
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10.5px] font-semibold text-zinc-100">
                        S{idx + 1}: {slotSpec.shortLabel}
                      </span>
                      <span className="text-[8.5px] text-zinc-400">{slotSpec.category}</span>
                    </div>
                    <div className="text-[10px] font-mono-tac text-amber-300 tabular-nums">
                      {slotAmmo.mag}/{slotAmmo.reserve}
                    </div>
                  </button>
                );
              })}
            </div>

            <button
              onClick={() => setReplaceModalOpen(false)}
              className="w-full min-h-[28px] py-1 bg-zinc-900 hover:bg-zinc-800 border border-white/15 text-zinc-300 text-[10.5px] font-medium rounded"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* BACKPACK / FIELD INVENTORY MODAL (Rendered inside HUD stacking context above gameplay controls & beneath z-40 BACKPACK toggle button) */}
      {backpackContent}

      {/* COMPACT VITALS + MEDKIT + STAMINA BAR NEAR MOVEMENT CONTROLS (Bottom-Left) */}
      {hud.phase === 'playing' && !hud.resultTransitionOutcome && (
        <div
          className={`absolute bottom-3 z-10 flex flex-col items-start gap-1 ${
            showTouchControls ? 'left-[174px]' : 'left-4'
          }`}
        >
          {hud.inCover && (
            <div className="flex items-center gap-1 text-[10px] font-medium text-emerald-300 bg-zinc-950/65 border border-emerald-500/35 px-2 py-0.5 rounded">
              <Shield className="w-3 h-3" />
              <span>Cover · {hud.coverLabel}</span>
            </div>
          )}

          {hud.healing && (
            <div className="flex items-center gap-2 bg-zinc-950/82 px-2.5 py-1 rounded border border-emerald-400/45">
              <span className="text-[10px] font-mono-tac text-emerald-300 font-semibold">
                HEALING {Math.round(hud.healProgress * 100)}%
              </span>
              <div className="w-16 h-1 bg-zinc-800 rounded overflow-hidden">
                <div
                  className="h-full bg-emerald-400"
                  style={{ width: `${Math.round(hud.healProgress * 100)}%` }}
                />
              </div>
            </div>
          )}

          <div
            className="bg-zinc-950/68 border border-white/12 rounded px-2 py-1 w-[114px] sm:w-[132px]"
            style={{ transform: 'scale(var(--ui-panel-scale, 1))', transformOrigin: 'bottom left' }}
          >
            {/* Armor above HP */}
            <div className="flex items-center justify-between text-[8.5px] font-mono-tac text-sky-300 mb-0.5">
              <span>ARMOR</span>
              <span className="tabular-nums">{hud.armor}</span>
            </div>
            <div className="relative w-full h-1 bg-zinc-800/90 rounded overflow-hidden mb-0.5">
              <div
                className="h-full bg-sky-400"
                style={{ width: `${Math.max(0, Math.min(100, (hud.visualArmor / hud.maxArmor) * 100))}%` }}
              />
            </div>

            {/* Smooth Health Bar */}
            <div className="flex items-center justify-between text-[9.5px] font-mono-tac text-zinc-200 mb-0.5">
              <span>HP</span>
              <span className={`tabular-nums ${hud.health <= 35 ? 'text-red-400 font-semibold' : 'text-emerald-300'}`}>
                {hud.health}/{hud.maxHealth}
              </span>
            </div>
            <div className="relative w-full h-1.5 bg-zinc-800/90 rounded overflow-hidden mb-0.5">
              <div
                className={`h-full ${hud.health > 35 ? 'bg-emerald-400' : 'bg-red-500'}`}
                style={{ width: `${Math.max(0, Math.min(100, (hud.visualHealth / hud.maxHealth) * 100))}%` }}
              />
            </div>

            {/* Compact Stamina + Medkit Count */}
            <div className="flex items-center justify-between text-[8.5px] font-mono-tac text-zinc-400 mb-0.5">
              <span>STAMINA</span>
              <span className={`tabular-nums ${hud.sprinting ? 'text-amber-300 font-semibold' : ''}`}>
                {hud.stamina}%
              </span>
            </div>
            <div className="w-full h-1 bg-zinc-800/90 rounded overflow-hidden mb-1">
              <div
                className={`h-full transition-all duration-100 ${
                  hud.sprinting
                    ? 'bg-amber-400'
                    : hud.stamina < 20
                      ? 'bg-red-400'
                      : 'bg-zinc-200'
                }`}
                style={{ width: `${hud.stamina}%` }}
              />
            </div>

            <div className="pointer-events-auto flex items-center justify-between pt-0.5 border-t border-white/10">
              <span className="text-[8.5px] font-mono-tac text-zinc-300 flex items-center gap-0.5">
                <Plus className="w-2.5 h-2.5 text-emerald-400" />
                <span>MED</span>
                <span className="font-bold text-emerald-300">×{hud.medkits}</span>
              </span>
              <button
                onPointerDown={(e) => {
                  if (!canHeal) {
                    e.stopPropagation();
                    return;
                  }
                  triggerTapControl(e, 'hudHeal', onHeal);
                }}
                onClick={(e) => {
                  if (e.detail !== 0) return;
                  e.stopPropagation();
                  if (canHeal) onHeal();
                }}
                aria-disabled={!canHeal}
                className={`touch-none px-1.5 py-0.5 rounded text-[8.5px] font-mono-tac font-semibold border transition-colors ${
                  hud.healing
                    ? 'bg-emerald-500/80 border-emerald-200 text-zinc-950'
                    : canHeal
                      ? 'bg-emerald-500/20 hover:bg-emerald-500/35 border-emerald-400/55 text-emerald-200'
                      : 'bg-zinc-900/60 border-white/10 text-zinc-500 cursor-not-allowed'
                }`}
                title="Use Medkit (G)"
              >
                {hud.healing ? '...' : 'HEAL [G]'}
              </button>
            </div>
          </div>

          {!hud.pointerLocked && !showTouchControls && (
            <div className="text-[10px] text-zinc-300 bg-zinc-950/75 px-2 py-0.5 rounded border border-white/10 whitespace-nowrap">
              LMB Fire · RMB Aim · Shift Sprint · C Crouch · Z Prone · V Vault · X Holster · Scroll/1-3 Weapon · E Door/Zipline · T Thermal · R Reload · G Heal · N Grenade
            </div>
          )}
        </div>
      )}

      {/* CONTEXTUAL VAULT / CLIMB BUTTON (Shown only when approaching suitable low obstacle) */}
      {hud.phase === 'playing' &&
        !hud.resultTransitionOutcome &&
        hud.canVault &&
        !hud.vaulting && (
        <button
          onPointerDown={(e) => triggerTapControl(e, 'vault', onTriggerVault)}
          onClick={(e) => {
            if (e.detail !== 0) return;
            e.stopPropagation();
            onTriggerVault();
          }}
          style={{ left: '81%', top: '52%', transform: 'translate(-50%, -50%)' }}
          className="touch-none pointer-events-auto absolute z-20 min-h-[42px] px-3 py-1.5 rounded-full bg-zinc-950/88 hover:bg-zinc-900 border-2 border-amber-400/80 text-amber-300 flex items-center gap-1 shadow-xl active:scale-95 transition-transform"
          aria-label={hud.vaultActionLabel}
          title={`${hud.vaultActionLabel} Obstacle (V)`}
        >
          <ArrowUpRight className="w-4 h-4 shrink-0" />
          <span className="text-[10px] font-display font-bold tracking-wide leading-none">
            {hud.vaultActionLabel}
          </span>
        </button>
      )}

      {/* WEAPON SWITCHER & AMMUNITION READOUT (Only currently equipped slots) */}
      {hud.phase === 'playing' && !hud.resultTransitionOutcome && (
        <div
          className="pointer-events-auto absolute z-10 flex flex-col items-end gap-1"
          style={
            showTouchControls
              ? getControlStyle('weaponSwitch')
              : { right: '16px', bottom: '12px' }
          }
        >
          {(hud.reloading || hud.switching) && (
            <div className="flex items-center gap-2 bg-zinc-950/78 px-2.5 py-1 rounded border border-amber-400/35">
              <span className="text-[10px] font-mono-tac text-amber-300">
                {hud.switching ? 'SWITCHING' : 'RELOADING'}
              </span>
              <div className="w-16 h-1 bg-zinc-800 rounded overflow-hidden">
                <div
                  className="h-full bg-amber-400"
                  style={{
                    width: `${Math.round((hud.switching ? hud.switchProgress : hud.reloadProgress) * 100)}%`,
                  }}
                />
              </div>
            </div>
          )}

          <div
            className={`flex flex-col items-end gap-1 bg-zinc-950/76 border rounded px-2.5 py-1.5 transition-colors ${
              isEmptyMag
                ? 'border-red-500/55'
                : isLowAmmo
                  ? 'border-amber-400/45'
                  : 'border-white/12'
            }`}
          >
            <div className="flex items-center gap-1">
              {hud.weaponSlots.map((slotWeapon, idx) => {
                if (!slotWeapon) return null;
                const slotSpec = WEAPONS[slotWeapon];
                const isActive = idx === hud.activeSlotIndex;
                const slotControlId: TouchControlId =
                  idx === 0 ? 'weaponSlot0' : idx === 1 ? 'weaponSlot1' : 'weaponSlot2';
                return (
                  <button
                    key={`${slotWeapon}_${idx}`}
                    onPointerDown={(e) =>
                      triggerTapControl(e, slotControlId, () => onSelectWeaponSlot(idx))
                    }
                    onClick={(e) => {
                      if (e.detail !== 0) return;
                      e.stopPropagation();
                      onSelectWeaponSlot(idx);
                    }}
                    className={`touch-none min-h-[26px] px-2 py-0.5 text-[10px] font-medium rounded transition-colors whitespace-nowrap ${
                      isActive
                        ? 'bg-amber-500/90 text-zinc-950 font-semibold'
                        : 'text-zinc-300 hover:bg-zinc-800/80'
                    }`}
                  >
                    {slotSpec.shortLabel}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-2.5 w-full">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-[10px] text-zinc-400 truncate max-w-[84px]">
                  {activeSpec.category}
                </span>
                {hud.holstered && (
                  <span className="px-1.5 py-0.5 rounded bg-sky-500/20 border border-sky-400/45 text-[9px] font-mono-tac font-semibold text-sky-300 leading-none">
                    HOLSTERED
                  </span>
                )}
                {!hud.reloading && !hud.holstered && isEmptyMag && (
                  <span className="px-1.5 py-0.5 rounded bg-red-500/20 border border-red-500/45 text-[9px] font-mono-tac font-bold text-red-400 leading-none">
                    {activeAmmo.reserve === 0 ? 'EMPTY · 0 RES' : 'EMPTY'}
                  </span>
                )}
                {!hud.reloading && !hud.holstered && isLowAmmo && (
                  <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-400/40 text-[9px] font-mono-tac font-semibold text-amber-300 leading-none">
                    LOW AMMO
                  </span>
                )}
              </div>
              <div className="flex items-baseline gap-1 font-mono-tac tabular-nums leading-none">
                <span
                  className={`text-sm sm:text-base font-bold ${
                    isEmptyMag
                      ? 'text-red-400'
                      : isLowAmmo
                        ? 'text-amber-300'
                        : 'text-zinc-100'
                  }`}
                >
                  {activeAmmo.mag}
                </span>
                <span className="text-[11px] text-zinc-400">/ {activeAmmo.reserve}</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* DOWNED SPECTATING BANNER (MULTIPLAYER) */}
      {hud.phase === 'playing' && hud.downedSpectatingName && (
        <div className="pointer-events-auto absolute bottom-5 left-1/2 -translate-x-1/2 z-20 flex items-center gap-3 bg-zinc-950/90 border border-red-400/50 rounded-lg px-4 py-2 shadow-xl">
          <div className="text-xs font-mono-tac text-zinc-200">
            <span className="text-red-400 font-bold">OPERATOR DOWN</span>
            <span className="mx-2 text-zinc-500">·</span>
            <span>SPECTATING {hud.downedSpectatingName}</span>
          </div>
          {hud.teammates.filter((t) => t.alive).length > 1 && (
            <button
              onClick={onCycleSpectate}
              className="min-h-[34px] px-3 py-1 rounded bg-zinc-900 hover:bg-zinc-800 border border-white/20 text-[11px] font-mono-tac text-amber-300"
            >
              NEXT TEAMMATE
            </button>
          )}
        </div>
      )}

      {/* MOBILE LANDSCAPE TWO-THUMB SHOOTER CONTROLS (ALL CUSTOMIZABLE) */}
      {hud.phase === 'playing' &&
        !hud.resultTransitionOutcome &&
        !hud.downedSpectatingName &&
        showTouchControls && (
        <>
          {/* Dedicated Sprint Button (Hold to Sprint or Tap to Toggle Auto-Sprint) */}
          <button
            onPointerDown={(e) => {
              e.stopPropagation();
              const slot = claimHoldControl(e, 'sprint', { wasSprinting: hud.sprintLocked });
              if (!slot) return;
              onSetSprintHeld(true);
            }}
            onLostPointerCapture={handleLostCapture}
            onClick={(e) => {
              if (e.detail !== 0) return;
              e.stopPropagation();
              onToggleSprint();
            }}
            style={getControlStyle('sprint')}
            className={`touch-none pointer-events-auto absolute z-10 w-14 h-14 rounded-full border-2 flex flex-col items-center justify-center active:scale-95 transition-transform shadow-lg ${
              hud.sprintLocked || hud.sprinting
                ? 'bg-amber-400/90 border-amber-100 text-zinc-950'
                : 'bg-zinc-950/58 border-white/28 text-zinc-100'
            }`}
            aria-label="Sprint"
            title="Hold to Sprint or Tap to Toggle Auto-Sprint"
          >
            <ChevronsUp className="w-5 h-5" />
            <span className="text-[8px] font-bold leading-none tracking-tight">
              {hud.sprintLocked ? 'SPRINT ON' : 'SPRINT'}
            </span>
          </button>

          {/* Virtual Movement Joystick */}
          <div
            ref={stickElRef}
            style={getControlStyle('joystick')}
            className={`pointer-events-auto absolute z-10 w-36 h-36 rounded-full border-2 flex items-center justify-center touch-none ${
              stickActive
                ? 'border-amber-300/65 bg-zinc-950/42'
                : 'border-white/22 bg-zinc-950/32'
            }`}
            onPointerDown={handleStickDown}
            onLostPointerCapture={handleLostCapture}
          >
            <div className="absolute inset-8 rounded-full border border-white/12 pointer-events-none" />
            <div className="absolute inset-2.5 rounded-full border border-dashed border-amber-400/30 pointer-events-none" />
            <span className="absolute top-1.5 text-[8px] font-mono-tac text-amber-300/65 pointer-events-none">
              RUN
            </span>
            <div
              ref={stickKnobElRef}
              className={`w-14 h-14 rounded-full border shadow-lg pointer-events-none transition-colors ${
                hud.sprinting
                  ? 'bg-amber-400/85 border-amber-100'
                  : 'bg-zinc-100/75 border-white/90'
              }`}
              style={{
                transform: stickKnobTransformRef.current,
                willChange: 'transform',
              }}
            />
          </div>

          {/* Dedicated Right-Side Weapon Switch Button */}
          <button
            style={getControlStyle('cycleWeapon')}
            onPointerDown={(e) => triggerTapControl(e, 'cycleWeapon', onCycleWeapon)}
            onClick={(e) => {
              if (e.detail !== 0) return;
              e.stopPropagation();
              onCycleWeapon();
            }}
            className={`touch-none pointer-events-auto absolute z-10 w-12 h-12 rounded-full border flex flex-col items-center justify-center active:scale-95 transition-transform ${
              hud.switching
                ? 'bg-amber-500/85 border-amber-100 text-zinc-950'
                : 'bg-zinc-950/58 border-white/24 text-zinc-100'
            }`}
            aria-label="Switch Weapon"
            title="Switch Weapon"
          >
            <Repeat className="w-4 h-4 text-amber-400" />
            <span className="text-[7px] font-semibold leading-none mt-0.5">{activeSpec.shortLabel}</span>
          </button>

          {/* Compact Holster / Draw Toggle Button */}
          <button
            style={getControlStyle('holster')}
            onPointerDown={(e) => triggerTapControl(e, 'holster', onToggleHolster)}
            onClick={(e) => {
              if (e.detail !== 0) return;
              e.stopPropagation();
              onToggleHolster();
            }}
            className={`touch-none pointer-events-auto absolute z-10 w-[42px] h-[42px] rounded-full border flex flex-col items-center justify-center active:scale-95 transition-transform ${
              hud.holstered
                ? 'bg-sky-500/85 border-sky-100 text-zinc-950'
                : 'bg-zinc-950/58 border-white/24 text-zinc-100'
            }`}
            aria-label="Holster or Draw Weapon"
            title="Holster / Draw Weapon (X)"
          >
            <ArrowDown className={`w-3.5 h-3.5 transition-transform ${hud.holstered ? 'rotate-180' : ''}`} />
            <span className="text-[6.5px] font-semibold leading-none mt-0.5">
              {hud.holstered ? 'DRAW' : 'HOLST'}
            </span>
          </button>

          {/* Primary FIRE Trigger */}
          <button
            style={getControlStyle('fire')}
            onPointerDown={(e) => {
              e.stopPropagation();
              const slot = claimHoldControl(e, 'fire');
              if (!slot) return;
              onFire(true);
            }}
            onLostPointerCapture={handleLostCapture}
            className={`pointer-events-auto absolute z-10 w-[76px] h-[76px] rounded-full border-2 font-display font-bold text-sm tracking-wider shadow-lg active:scale-95 transition-transform touch-none ${
              hud.reloading
                ? 'bg-amber-500/45 border-amber-300/60 text-zinc-950'
                : isEmptyMag
                  ? 'bg-red-500/72 border-red-200/85 text-white'
                  : 'bg-amber-500/78 border-amber-200/85 text-zinc-950'
            }`}
          >
            FIRE
          </button>

          {/* Precision AIM Button */}
          <button
            style={getControlStyle('aim')}
            onPointerDown={(e) => {
              e.stopPropagation();
              const slot = claimHoldControl(e, 'aim', { wasAiming: hud.aiming });
              if (!slot) return;
              onSetAim(true);
            }}
            onLostPointerCapture={handleLostCapture}
            className={`pointer-events-auto absolute z-10 w-[54px] h-[54px] rounded-full border-2 flex flex-col items-center justify-center active:scale-95 transition-transform touch-none ${
              hud.aiming
                ? 'bg-sky-400/85 border-sky-100 text-zinc-950'
                : 'bg-zinc-950/52 border-white/25 text-zinc-100'
            }`}
            aria-label="Aim Down Sights"
            title="ADS: Tap to Toggle Aim or Hold & Drag"
          >
            <Crosshair className="w-4 h-4" />
            <span className="text-[7px] font-semibold leading-none mt-0.5">
              {hud.activeScopeType === 'red_dot'
                ? 'ADS·RDS'
                : hud.activeScopeType === '2x'
                  ? 'ADS·2x'
                  : hud.activeScopeType === '4x'
                    ? 'ADS·4x'
                    : 'ADS'}
            </span>
          </button>

          {/* Jump Button (Right Side, Live Grounded Check in Engine) */}
          <button
            style={getControlStyle('jump')}
            onPointerDown={(e) => triggerTapControl(e, 'jump', onJump)}
            onClick={(e) => {
              if (e.detail !== 0) return;
              e.stopPropagation();
              onJump();
            }}
            className={`touch-none pointer-events-auto absolute z-10 w-12 h-12 rounded-full border-2 flex flex-col items-center justify-center active:scale-95 transition-transform shadow-md ${
              !hud.grounded
                ? 'bg-amber-500/80 border-amber-200 text-zinc-950'
                : 'bg-zinc-950/55 border-white/24 text-zinc-100'
            }`}
            aria-label="Jump"
            title="Jump"
          >
            <ArrowUp className="w-4 h-4" />
            <span className="text-[7.5px] font-semibold leading-none mt-0.5">JUMP</span>
          </button>

          {/* Crouch Button (Near Left Movement Controls) */}
          <button
            style={getControlStyle('crouch')}
            onPointerDown={(e) => triggerTapControl(e, 'crouch', onToggleCrouch)}
            onClick={(e) => {
              if (e.detail !== 0) return;
              e.stopPropagation();
              onToggleCrouch();
            }}
            className={`touch-none pointer-events-auto absolute z-10 w-12 h-12 rounded-full border-2 flex flex-col items-center justify-center active:scale-95 transition-transform shadow-md ${
              hud.crouching
                ? 'bg-amber-500/85 border-amber-200 text-zinc-950'
                : 'bg-zinc-950/55 border-white/24 text-zinc-100'
            }`}
            aria-label="Crouch"
            title="Toggle Crouch (C)"
          >
            <ArrowDown className="w-4 h-4" />
            <span className="text-[7.5px] font-semibold leading-none mt-0.5">CROUCH</span>
          </button>

          {/* Dedicated Prone Button (Near Left Movement Controls) */}
          <button
            style={getControlStyle('prone')}
            onPointerDown={(e) => triggerTapControl(e, 'prone', onToggleProne)}
            onClick={(e) => {
              if (e.detail !== 0) return;
              e.stopPropagation();
              onToggleProne();
            }}
            className={`touch-none pointer-events-auto absolute z-10 w-11 h-11 rounded-full border-2 flex flex-col items-center justify-center active:scale-95 transition-transform shadow-md ${
              hud.prone
                ? 'bg-amber-500/85 border-amber-200 text-zinc-950'
                : 'bg-zinc-950/55 border-white/24 text-zinc-100'
            }`}
            aria-label="Prone"
            title="Toggle Prone (Z)"
          >
            <ChevronsDown className="w-4 h-4" />
            <span className="text-[7px] font-semibold leading-none mt-0.5">PRONE</span>
          </button>

          {/* Reload Button (Clearly visible, instant touch response, progress ring) */}
          <button
            style={getControlStyle('reload')}
            onPointerDown={(e) => {
              if (!canReload) {
                e.stopPropagation();
                return;
              }
              triggerTapControl(e, 'reload', onReload);
            }}
            onClick={(e) => {
              if (e.detail !== 0) return;
              e.stopPropagation();
              if (canReload) onReload();
            }}
            aria-disabled={!canReload}
            className={`pointer-events-auto absolute z-10 w-[44px] h-[44px] rounded-full border-2 flex flex-col items-center justify-center active:scale-95 transition-transform shadow-md touch-none ${
              hud.reloading
                ? 'bg-amber-500/85 border-amber-200 text-zinc-950'
                : isEmptyMag && activeAmmo.reserve > 0
                  ? 'bg-red-500/85 border-red-200 text-white'
                  : isLowAmmo && activeAmmo.reserve > 0
                    ? 'bg-zinc-950/70 border-amber-400/75 text-amber-200'
                    : !canReload
                      ? 'bg-zinc-950/40 border-white/12 text-zinc-500 opacity-55 cursor-not-allowed'
                      : 'bg-zinc-950/62 border-white/28 text-zinc-100'
            }`}
            aria-label="Reload Weapon"
            title="Reload (R)"
          >
            {hud.reloading && (
              <svg className="absolute inset-0 w-full h-full -rotate-90 pointer-events-none" viewBox="0 0 44 44">
                <circle
                  cx="22"
                  cy="22"
                  r="19"
                  fill="none"
                  stroke="rgba(24,24,27,0.35)"
                  strokeWidth="3"
                />
                <circle
                  cx="22"
                  cy="22"
                  r="19"
                  fill="none"
                  stroke="#fef3c7"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeDasharray={119.38}
                  strokeDashoffset={119.38 * (1 - Math.min(1, Math.max(0, hud.reloadProgress)))}
                />
              </svg>
            )}
            <RotateCw className={`w-3.5 h-3.5 ${hud.reloading ? 'animate-spin' : ''}`} />
            <span className="text-[6.5px] font-bold leading-none mt-0.5">
              {hud.reloading ? `${Math.round(hud.reloadProgress * 100)}%` : 'RELOAD'}
            </span>
          </button>

          {/* Dedicated HEAL (Medkit) Button with Progress Ring & Count */}
          <button
            style={getControlStyle('heal')}
            onPointerDown={(e) => {
              if (!canHeal) {
                e.stopPropagation();
                return;
              }
              triggerTapControl(e, 'heal', onHeal);
            }}
            onClick={(e) => {
              if (e.detail !== 0) return;
              e.stopPropagation();
              if (canHeal) onHeal();
            }}
            aria-disabled={!canHeal && !hud.healing}
            className={`pointer-events-auto absolute z-10 w-12 h-12 rounded-full border-2 flex flex-col items-center justify-center active:scale-95 transition-transform shadow-md touch-none ${
              hud.healing
                ? 'bg-emerald-500/85 border-emerald-100 text-zinc-950'
                : canHeal
                  ? 'bg-zinc-950/65 border-emerald-400/75 text-emerald-200'
                  : 'bg-zinc-950/40 border-white/12 text-zinc-500 opacity-60 cursor-not-allowed'
            }`}
            aria-label="Use Medkit"
            title="Use Medkit (G)"
          >
            {hud.healing && (
              <svg className="absolute inset-0 w-full h-full -rotate-90 pointer-events-none" viewBox="0 0 48 48">
                <circle
                  cx="24"
                  cy="24"
                  r="20.5"
                  fill="none"
                  stroke="rgba(24,24,27,0.35)"
                  strokeWidth="3"
                />
                <circle
                  cx="24"
                  cy="24"
                  r="20.5"
                  fill="none"
                  stroke="#ecfdf5"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeDasharray={128.8}
                  strokeDashoffset={128.8 * (1 - Math.min(1, Math.max(0, hud.healProgress)))}
                />
              </svg>
            )}
            <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-emerald-500 text-zinc-950 text-[9px] font-mono-tac font-bold flex items-center justify-center border border-zinc-950">
              {hud.medkits}
            </span>
            <HeartPulse className={`w-4 h-4 ${hud.healing ? 'animate-pulse' : ''}`} />
            <span className="text-[7px] font-bold leading-none mt-0.5">
              {hud.healing ? `${Math.round(hud.healProgress * 100)}%` : 'HEAL'}
            </span>
          </button>

          {/* Dedicated Throwable / Grenade Control (Hold to Aim Arc & Charge, Release to Throw) + Cycle Chip */}
          <div style={getControlStyle('grenade')} className="pointer-events-auto absolute z-10">
            <button
              onPointerDown={(e) => {
                if (!canThrowGrenade) {
                  e.stopPropagation();
                  return;
                }
                e.stopPropagation();
                const slot = claimHoldControl(e, 'grenade');
                if (!slot) return;
                onStartGrenadeAim();
              }}
              onLostPointerCapture={handleLostCapture}
              aria-disabled={!canThrowGrenade}
              className={`touch-none relative w-[52px] h-[52px] rounded-full border-2 flex flex-col items-center justify-center active:scale-95 transition-transform shadow-lg ${
                hud.grenadeThrowMode
                  ? 'bg-amber-500/88 border-amber-100 text-zinc-950'
                  : canThrowGrenade
                    ? hud.activeGrenade === 'frag'
                      ? 'bg-zinc-950/66 border-red-400/75 text-red-200'
                      : hud.activeGrenade === 'smoke'
                        ? 'bg-zinc-950/66 border-emerald-400/75 text-emerald-200'
                        : 'bg-zinc-950/66 border-sky-400/75 text-sky-200'
                    : 'bg-zinc-950/42 border-white/12 text-zinc-500 opacity-55 cursor-not-allowed'
              }`}
              aria-label={`Throw ${activeGrenadeSpec.name}`}
              title={`Hold & Drag to Aim ${activeGrenadeSpec.name}, Release to Throw (N)`}
            >
              {hud.grenadeThrowMode && (
                <svg className="absolute inset-0 w-full h-full -rotate-90 pointer-events-none" viewBox="0 0 52 52">
                  <circle
                    cx="26"
                    cy="26"
                    r="22.5"
                    fill="none"
                    stroke="rgba(24,24,27,0.35)"
                    strokeWidth="3"
                  />
                  <circle
                    cx="26"
                    cy="26"
                    r="22.5"
                    fill="none"
                    stroke="#fef3c7"
                    strokeWidth="3"
                    strokeLinecap="round"
                    strokeDasharray={141.37}
                    strokeDashoffset={141.37 * (1 - Math.min(1, Math.max(0, hud.grenadeCharge)))}
                  />
                </svg>
              )}
              <span
                className={`absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full text-[9px] font-mono-tac font-bold flex items-center justify-center border border-zinc-950 ${
                  activeGrenadeQty > 0
                    ? hud.activeGrenade === 'frag'
                      ? 'bg-red-500 text-white'
                      : hud.activeGrenade === 'smoke'
                        ? 'bg-emerald-400 text-zinc-950'
                        : 'bg-sky-400 text-zinc-950'
                    : 'bg-zinc-700 text-zinc-300'
                }`}
              >
                {activeGrenadeQty}
              </span>
              {hud.activeGrenade === 'smoke' ? (
                <Cloud className="w-4 h-4" />
              ) : hud.activeGrenade === 'flash' ? (
                <Zap className="w-4 h-4" />
              ) : (
                <Bomb className="w-4 h-4" />
              )}
              <span className="text-[6.5px] font-bold leading-none mt-0.5">
                {activeGrenadeSpec.shortLabel}
              </span>
            </button>

            {/* Attached Cycle Throwable Chip */}
            <button
              onPointerDown={(e) => triggerTapControl(e, 'grenadeCycle', onCycleGrenade)}
              onClick={(e) => {
                if (e.detail !== 0) return;
                e.stopPropagation();
                onCycleGrenade();
              }}
              className="touch-none absolute -top-2 -left-2 w-5 h-5 rounded-full bg-zinc-900/95 hover:bg-zinc-800 border border-white/25 text-zinc-200 flex items-center justify-center shadow"
              aria-label="Cycle Throwable Type"
              title="Switch Grenade Type (5)"
            >
              <Repeat className="w-2.5 h-2.5 text-amber-400" />
            </button>
          </div>

          {/* Cancel Grenade Throw Button (Shown cleanly while aiming a grenade) */}
          {hud.grenadeThrowMode && (
            <button
              onPointerDown={(e) => triggerTapControl(e, 'grenadeCancel', onCancelGrenadeThrow)}
              onClick={(e) => {
                if (e.detail !== 0) return;
                e.stopPropagation();
                onCancelGrenadeThrow();
              }}
              style={{ left: '50%', bottom: '86px', transform: 'translateX(-50%)' }}
              className="touch-none pointer-events-auto absolute z-20 flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-full bg-zinc-950/90 hover:bg-zinc-900 border border-red-400/70 text-red-200 text-xs font-display font-bold tracking-wide shadow-xl active:scale-95 transition-transform"
              aria-label="Cancel Grenade Throw"
              title="Cancel Throw (Esc / Right Click)"
            >
              <X className="w-3.5 h-3.5 text-red-400" />
              <span>CANCEL THROW</span>
            </button>
          )}

          {/* Cover Button */}
          <button
            style={getControlStyle('cover')}
            onPointerDown={(e) => triggerTapControl(e, 'cover', onToggleCover)}
            onClick={(e) => {
              if (e.detail !== 0) return;
              e.stopPropagation();
              onToggleCover();
            }}
            className={`touch-none pointer-events-auto absolute z-10 w-10 h-10 rounded-full border flex flex-col items-center justify-center active:scale-95 transition-transform ${
              hud.inCover
                ? 'bg-emerald-500/80 border-emerald-200 text-zinc-950'
                : 'bg-zinc-950/50 border-white/20 text-zinc-200'
            }`}
            aria-label="Take Cover"
            title="Take Cover"
          >
            <Shield className="w-3.5 h-3.5" />
            <span className="text-[6.5px] font-semibold leading-none mt-0.5">COVER</span>
          </button>
        </>
      )}

      {/* SYNCHRONIZED MATCH START COUNTDOWN (3, 2, 1) */}
      {hud.phase === 'countdown' && (
        <div className="pointer-events-none absolute inset-0 z-30 bg-zinc-950/32 flex flex-col items-center justify-center">
          <div
            className="px-4 py-2.5 rounded-lg bg-zinc-950/88 border border-amber-400/50 text-center shadow-2xl"
            style={{ transform: 'scale(var(--ui-panel-scale, 1))', transformOrigin: 'center center' }}
          >
            <div className="text-[9.5px] font-mono-tac tracking-[0.22em] text-amber-400 mb-0.5">
              SYNCHRONIZING
            </div>
            <div className="font-display text-4xl sm:text-5xl font-bold text-zinc-100 tabular-nums leading-none my-0.5">
              {Math.max(1, hud.countdownSeconds)}
            </div>
            <div className="text-[10px] font-mono-tac text-zinc-300 mt-0.5">
              ELIMINATE ENEMIES ({hud.enemiesTotal})
            </div>
          </div>
        </div>
      )}

      {/* SYNCHRONIZED GO! DEPLOYMENT CUE */}
      {hud.phase === 'playing' && hud.goBannerVisible && !hud.resultTransitionOutcome && (
        <div className="pointer-events-none absolute inset-x-0 top-1/4 z-25 flex justify-center">
          <div className="px-4 py-1 rounded-md bg-emerald-500/92 border border-emerald-200 text-zinc-950 font-display text-xl sm:text-2xl font-bold tracking-widest shadow-2xl">
            GO!
          </div>
        </div>
      )}

      {/* END-OF-MATCH BANNER TRANSITION (3D WORLD & MAP PRESERVED BEHIND BANNER) */}
      {hud.phase === 'playing' && hud.resultTransitionOutcome && (
        <div className="pointer-events-none absolute inset-0 z-30 bg-zinc-950/28 flex items-center justify-center p-3">
          <div
            style={{ transform: 'scale(var(--ui-panel-scale, 1))', transformOrigin: 'center center' }}
            className={`px-5 py-3 rounded-lg border-2 text-center shadow-2xl ${
              hud.resultTransitionOutcome === 'victory'
                ? 'bg-zinc-950/92 border-emerald-400/75'
                : 'bg-zinc-950/92 border-red-500/75'
            }`}
          >
            <div
              className={`text-[10px] font-mono-tac tracking-[0.2em] mb-0.5 ${
                hud.resultTransitionOutcome === 'victory' ? 'text-emerald-400' : 'text-red-400'
              }`}
            >
              {hud.missionTitle}
            </div>
            <h2 className="font-display text-xl sm:text-3xl font-bold text-zinc-100 tracking-wide">
              {hud.resultTransitionOutcome === 'victory' ? 'MISSION COMPLETE' : 'MISSION FAILED'}
            </h2>
            <p className="text-[11px] font-mono-tac text-zinc-300 mt-1">
              {hud.matchResult?.reason ||
                (hud.resultTransitionOutcome === 'victory'
                  ? 'All hostile forces eliminated'
                  : hud.failureReason || 'All operators neutralized')}
            </p>
          </div>
        </div>
      )}

      {/* REAL-TIME TACTICAL SCOREBOARD OVERLAY */}
      {scoreboardOpen &&
        (hud.phase === 'playing' || hud.phase === 'countdown') &&
        !hud.resultTransitionOutcome && (
          <div
            className="pointer-events-auto absolute inset-0 z-35 bg-zinc-950/45 flex items-center justify-center p-2.5 sm:p-4"
            onClick={(e) => {
              e.stopPropagation();
              onToggleScoreboard();
            }}
          >
            <div
              className="w-full max-w-[420px] bg-zinc-950/95 border border-amber-400/35 rounded-lg shadow-2xl flex flex-col overflow-hidden"
              style={{
                transform: 'scale(var(--ui-panel-scale, 1))',
                transformOrigin: 'center center',
                maxHeight: 'min(360px, calc(74% / var(--ui-panel-scale, 1)))',
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between px-3 py-1.5 border-b border-white/10 bg-zinc-900/75">
                <div className="flex items-center gap-1.5">
                  <Trophy className="w-3.5 h-3.5 text-amber-400" />
                  <h3 className="font-display text-xs sm:text-sm font-bold text-zinc-100 tracking-wide">
                    {t(settings.gameplay.language, 'scoreboard')}
                  </h3>
                </div>
                <div className="flex items-center gap-2">
                  <div className="text-[10.5px] font-mono-tac text-emerald-300 font-bold">
                    {t(settings.gameplay.language, 'teamScore')}: {hud.teamScore}
                  </div>
                  <button
                    onClick={onToggleScoreboard}
                    className="min-h-[28px] min-w-[28px] flex items-center justify-center rounded border border-white/15 bg-zinc-900 hover:bg-zinc-800 text-zinc-200"
                    aria-label="Close Scoreboard"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto overflow-y-auto p-2">
                <table className="w-full text-left text-[10px] font-mono-tac border-collapse">
                  <thead>
                    <tr className="border-b border-white/10 text-[9px] text-zinc-400">
                      <th className="py-1 px-1.5">PLAYER</th>
                      <th className="py-1 px-1.5 text-right">{t(settings.gameplay.language, 'kills')}</th>
                      <th className="py-1 px-1.5 text-right">{t(settings.gameplay.language, 'assists')}</th>
                      <th className="py-1 px-1.5 text-right">{t(settings.gameplay.language, 'damage')}</th>
                      <th className="py-1 px-1.5 text-right">{t(settings.gameplay.language, 'deaths')}</th>
                      <th className="py-1 px-1.5 text-right">{t(settings.gameplay.language, 'score')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {hud.scoreboardPlayers.map((p) => (
                      <tr
                        key={p.playerId}
                        className="border-b border-white/5 last:border-b-0 text-zinc-200"
                      >
                        <td className="py-1 px-1.5">
                          <div className="flex items-center gap-1">
                            <span className="font-semibold text-zinc-100 truncate max-w-[105px]">
                              {p.displayName}
                            </span>
                            {p.isHost && (
                              <span className="text-[8px] px-1 py-0 rounded bg-amber-500 text-zinc-950 font-bold">
                                HOST
                              </span>
                            )}
                            <span
                              className={`text-[8px] px-1 py-0 rounded ${
                                p.alive
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : 'bg-red-500/20 text-red-300'
                              }`}
                            >
                              {p.alive ? 'ALIVE' : 'DEAD'}
                            </span>
                          </div>
                        </td>
                        <td className="py-1 px-1.5 text-right tabular-nums text-amber-300 font-semibold">
                          {p.kills}
                        </td>
                        <td className="py-1 px-1.5 text-right tabular-nums text-sky-300">{p.assists}</td>
                        <td className="py-1 px-1.5 text-right tabular-nums text-emerald-300">
                          {Math.round(p.damageDealt)}
                        </td>
                        <td className="py-1 px-1.5 text-right tabular-nums text-red-300">{p.deaths}</td>
                        <td className="py-1 px-1.5 text-right tabular-nums font-bold text-amber-400">
                          {p.totalScore}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

      {/* MODE SELECTION, MULTIPLAYER MEETING & 3D LOBBY OVERLAY */}
      {(hud.phase === 'briefing' || hud.phase === 'lobby') && multiplayerContent}

      {/* UNIFIED MATCH RESULT SCREEN (VICTORY / DEFEAT) */}
      {(hud.phase === 'victory' || hud.phase === 'defeat') && (() => {
        const isVictory = hud.phase === 'victory';
        const res = hud.matchResult;
        const lang = settings.gameplay.language;
        const durationSec = res ? res.durationSeconds : hud.elapsedSeconds;
        const enemiesTotal = res ? res.enemiesTotal : hud.enemiesTotal;
        const enemiesEliminated = res
          ? res.enemiesEliminated
          : Math.max(0, hud.enemiesTotal - hud.enemiesRemaining);
        const rows = (res?.players ?? [
          {
            playerId: 'local',
            slotIndex: 0,
            displayName: 'OPERATOR',
            isHost: true,
            connected: true,
            alive: isVictory,
            score: hud.score,
            killScore: hud.score,
            assistScore: 0,
            objectiveScore: 0,
            kills: hud.kills,
            assists: hud.assists,
            stealthKills: hud.stealthKills,
            undetectedKills: hud.stealthKills,
            silentKills: hud.stealthKills,
            headshots: hud.headshots,
            longDistanceKills: 0,
            deaths: hud.deaths,
            damageDealt: hud.damageDealt,
            damageReceived: hud.damageTaken,
            enemiesAlerted: hud.enemiesAlerted,
            survivalSeconds: hud.elapsedSeconds,
            objectiveContribution: hud.objectiveContribution,
            mvpScore: hud.score,
            rewards: {
              killReward: hud.kills * 35,
              headshotReward: hud.headshots * 25,
              stealthReward: hud.stealthKills * 45,
              assistReward: hud.assists * 20,
              objectiveReward: hud.objectiveContribution * 120,
              survivalReward: 0,
              teamSuccessReward: isVictory ? 300 : 75,
              totalReward: isVictory ? 300 : 75,
            },
          },
        ]).slice().sort((a, b) => b.score - a.score);

        const findName = (id: string | null | undefined) =>
          id ? rows.find((r) => r.playerId === id)?.displayName ?? 'OPERATOR' : '—';
        const localRow =
          rows.find((r) =>
            hud.isMultiplayer && localPlayerId ? r.playerId === localPlayerId : r.playerId === 'local'
          ) ?? rows[0];
        const teamScore = res?.teamScore ?? hud.teamScore;
        const highlights = res?.highlights;
        const localRewards = localRow?.rewards;

        return (
          <div className="pointer-events-auto absolute inset-0 z-30 bg-zinc-950/50 flex items-center justify-center p-2.5 sm:p-4">
            <div
              style={{
                transform: 'scale(var(--ui-panel-scale, 1))',
                transformOrigin: 'center center',
                maxHeight: 'min(420px, calc(82% / var(--ui-panel-scale, 1)))',
              }}
              className={`bg-zinc-950/95 border rounded-lg p-3 max-w-[480px] w-full shadow-2xl flex flex-col overflow-hidden ${
                isVictory ? 'border-emerald-500/45' : 'border-red-500/45'
              }`}
            >
              {/* 1. Mission Result Header */}
              <div className="text-center mb-2 shrink-0">
                <div
                  className={`text-[9.5px] font-mono-tac tracking-widest mb-0.5 ${
                    isVictory ? 'text-emerald-400' : 'text-red-400'
                  }`}
                >
                  {hud.missionTitle}
                </div>
                <h2 className="font-display text-lg sm:text-xl font-bold text-zinc-100 tracking-wide">
                  {isVictory ? 'MISSION COMPLETE' : 'MISSION FAILED'}
                </h2>
                <p className="text-[10.5px] text-zinc-400 mt-0.5">
                  {res?.reason ||
                    (isVictory
                      ? 'All hostile forces eliminated'
                      : hud.failureReason || 'Operator neutralized in combat')}
                </p>
              </div>

              <div className="flex-1 overflow-y-auto space-y-2 pr-0.5 mb-2">
                {/* 2. Team Performance Metrics */}
                <div className="grid grid-cols-4 gap-1.5 text-[10px] font-mono-tac bg-zinc-900/90 border border-white/10 rounded p-1.5 text-center">
                  <div>
                    <div className="text-zinc-400 text-[8.5px]">TIME</div>
                    <div className="text-zinc-100 text-xs sm:text-sm font-bold tabular-nums">
                      {formatMissionTime(durationSec)}
                    </div>
                  </div>
                  <div>
                    <div className="text-zinc-400 text-[8.5px]">KILLS</div>
                    <div className="text-zinc-100 text-xs sm:text-sm font-bold tabular-nums">
                      {enemiesEliminated}/{enemiesTotal}
                    </div>
                  </div>
                  <div>
                    <div className="text-zinc-400 text-[8.5px]">{t(lang, 'teamScore')}</div>
                    <div className="text-amber-400 text-xs sm:text-sm font-bold tabular-nums">
                      {teamScore}
                    </div>
                  </div>
                  <div>
                    <div className="text-zinc-400 text-[8.5px]">
                      {hud.isMultiplayer ? t(lang, 'rewards') : 'ACC'}
                    </div>
                    <div className="text-emerald-300 text-xs sm:text-sm font-bold tabular-nums">
                      {hud.isMultiplayer ? `+${localRewards?.totalReward ?? 0}` : `${accuracyPct}%`}
                    </div>
                  </div>
                </div>

                {/* 3. Match Highlights (MVP, Highest Kills, Highest Damage, Best Stealth) */}
                {highlights && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-[9.5px] font-mono-tac">
                    <div className="p-1.5 rounded border border-amber-400/40 bg-amber-500/10">
                      <div className="text-amber-300 font-bold">{t(lang, 'mvp')}</div>
                      <div className="text-zinc-100 font-semibold truncate">
                        {findName(highlights.mvpPlayerId)}
                      </div>
                      <div className="text-zinc-400 tabular-nums">{highlights.mvpScore} PTS</div>
                    </div>
                    <div className="p-1.5 rounded border border-white/10 bg-zinc-900/65">
                      <div className="text-zinc-400">{t(lang, 'highestKills')}</div>
                      <div className="text-zinc-100 font-semibold truncate">
                        {findName(highlights.highestKillsPlayerId)}
                      </div>
                      <div className="text-amber-300 tabular-nums">{highlights.highestKills}</div>
                    </div>
                    <div className="p-1.5 rounded border border-white/10 bg-zinc-900/65">
                      <div className="text-zinc-400">{t(lang, 'highestDamage')}</div>
                      <div className="text-zinc-100 font-semibold truncate">
                        {findName(highlights.highestDamagePlayerId)}
                      </div>
                      <div className="text-emerald-300 tabular-nums">
                        {Math.round(highlights.highestDamage)}
                      </div>
                    </div>
                    <div className="p-1.5 rounded border border-white/10 bg-zinc-900/65">
                      <div className="text-zinc-400">{t(lang, 'bestStealth')}</div>
                      <div className="text-zinc-100 font-semibold truncate">
                        {findName(highlights.bestStealthPlayerId)}
                      </div>
                      <div className="text-sky-300 tabular-nums">
                        {highlights.bestStealthKills} STEALTH
                      </div>
                    </div>
                  </div>
                )}

                {/* 4. Authoritative Per-Player Performance Table */}
                <div className="border border-white/10 rounded bg-zinc-900/60 overflow-x-auto">
                  <table className="w-full text-left text-[9.5px] font-mono-tac border-collapse">
                    <thead>
                      <tr className="border-b border-white/10 text-[8.5px] text-zinc-400 bg-zinc-950/60">
                        <th className="py-1 px-1.5">PLAYER</th>
                        <th className="py-1 px-1 text-right">K</th>
                        <th className="py-1 px-1 text-right">A</th>
                        <th className="py-1 px-1 text-right">DMG</th>
                        <th className="py-1 px-1 text-right">D</th>
                        <th className="py-1 px-1 text-right">SURV</th>
                        <th className="py-1 px-1.5 text-right">SCORE</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((p) => {
                        const isMvp = highlights?.mvpPlayerId === p.playerId;
                        return (
                          <tr
                            key={p.playerId}
                            className="border-b border-white/5 last:border-b-0 text-zinc-200"
                          >
                            <td className="py-1 px-1.5">
                              <div className="flex items-center gap-1">
                                <span className="font-semibold text-zinc-100 truncate max-w-[95px]">
                                  {p.displayName}
                                </span>
                                {isMvp && (
                                  <span className="text-[7.5px] px-1 py-0 rounded bg-amber-500 text-zinc-950 font-bold">
                                    MVP
                                  </span>
                                )}
                                <span
                                  className={`text-[8px] px-1 py-0 rounded ${
                                    p.alive
                                      ? 'bg-emerald-500/20 text-emerald-300'
                                      : 'bg-red-500/20 text-red-300'
                                  }`}
                                >
                                  {p.alive ? 'ALIVE' : 'DEAD'}
                                </span>
                              </div>
                            </td>
                            <td className="py-1 px-1 text-right tabular-nums text-amber-300 font-semibold">
                              {p.kills}
                            </td>
                            <td className="py-1 px-1 text-right tabular-nums text-sky-300">
                              {p.assists}
                            </td>
                            <td className="py-1 px-1 text-right tabular-nums text-emerald-300">
                              {Math.round(p.damageDealt)}
                            </td>
                            <td className="py-1 px-1 text-right tabular-nums text-red-300">
                              {p.deaths}
                            </td>
                            <td className="py-1 px-1 text-right tabular-nums text-zinc-400">
                              {formatMissionTime(p.survivalSeconds)}
                            </td>
                            <td className="py-1 px-1.5 text-right tabular-nums font-bold text-amber-400">
                              {p.score}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* 5. Rewards Breakdown */}
                {localRewards && (
                  <div className="p-1.5 rounded border border-white/10 bg-zinc-900/55 text-[9px] font-mono-tac">
                    <div className="flex items-center justify-between text-zinc-300 font-bold mb-1">
                      <span>{t(lang, 'rewards')}</span>
                      <span className="text-amber-400 text-[10.5px]">+{localRewards.totalReward} CR</span>
                    </div>
                    <div className="grid grid-cols-3 sm:grid-cols-6 gap-1 text-zinc-400">
                      <div>K +{localRewards.killReward}</div>
                      <div>HS +{localRewards.headshotReward}</div>
                      <div>STL +{localRewards.stealthReward}</div>
                      <div>AST +{localRewards.assistReward}</div>
                      <div>SRV +{localRewards.survivalReward}</div>
                      <div className="text-emerald-300">TM +{localRewards.teamSuccessReward}</div>
                    </div>
                  </div>
                )}
              </div>

              {/* Result Screen Actions */}
              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                {hud.isMultiplayer ? (
                  <>
                    <button
                      onClick={onExitToMeeting}
                      disabled={isRestarting}
                      className="inline-flex items-center justify-center gap-1 min-h-[36px] flex-1 px-3 py-1.5 bg-zinc-900 hover:bg-zinc-800 text-zinc-100 border border-white/20 font-display font-semibold text-xs rounded transition-colors whitespace-nowrap shrink-0"
                    >
                      <Home className="w-3.5 h-3.5" />
                      <span>EXIT TO MEETING</span>
                    </button>

                    {mpIsHost ? (
                      <button
                        onClick={onRestartMission}
                        disabled={isRestarting}
                        className="inline-flex items-center justify-center gap-1 min-h-[36px] flex-[1.2] px-3.5 py-1.5 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-display font-bold text-xs rounded transition-colors whitespace-nowrap shrink-0"
                      >
                        <RotateCcw className={`w-3.5 h-3.5 ${isRestarting ? 'animate-spin' : ''}`} />
                        <span>{isRestarting ? 'DEPLOYING...' : 'PLAY AGAIN'}</span>
                      </button>
                    ) : (
                      <button
                        onClick={onReturnToMainMenu}
                        disabled={isRestarting}
                        className="inline-flex items-center justify-center min-h-[36px] px-3 py-1.5 bg-zinc-950 hover:bg-zinc-900 text-zinc-400 border border-white/10 font-mono-tac text-[11px] rounded transition-colors whitespace-nowrap shrink-0"
                      >
                        LEAVE MEETING
                      </button>
                    )}
                  </>
                ) : (
                  <>
                    <button
                      onClick={onReturnToMainMenu}
                      disabled={isRestarting}
                      className="inline-flex items-center justify-center gap-1 min-h-[36px] flex-1 px-3 py-1.5 bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border border-white/15 font-display font-semibold text-xs rounded transition-colors whitespace-nowrap shrink-0"
                    >
                      <Home className="w-3.5 h-3.5" />
                      <span>MAIN MENU</span>
                    </button>
                    <button
                      onClick={onRestartMission}
                      disabled={isRestarting}
                      className="inline-flex items-center justify-center gap-1 min-h-[36px] flex-[1.2] px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-display font-bold text-xs rounded transition-colors whitespace-nowrap shrink-0"
                    >
                      <RotateCcw className={`w-3.5 h-3.5 ${isRestarting ? 'animate-spin' : ''}`} />
                      <span>PLAY AGAIN</span>
                    </button>
                    {isVictory && (
                      <button
                        onClick={onNextMission}
                        disabled={isRestarting}
                        className="inline-flex items-center justify-center gap-1 min-h-[36px] flex-[1.2] px-3 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-display font-bold text-xs rounded transition-colors whitespace-nowrap shrink-0"
                      >
                        <span>NEXT MISSION</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
