export type TouchControlId =
  | 'joystick'
  | 'look'
  | 'fire'
  | 'aim'
  | 'sprint'
  | 'jump'
  | 'crouch'
  | 'prone'
  | 'reload'
  | 'heal'
  | 'hudHeal'
  | 'cover'
  | 'holster'
  | 'cycleWeapon'
  | 'weaponSlot0'
  | 'weaponSlot1'
  | 'weaponSlot2'
  | 'vault'
  | 'interact'
  | 'backpack'
  | 'thermal'
  | 'pickupWeapon'
  | 'pickupSupply'
  | 'grenade'
  | 'grenadeCycle'
  | 'grenadeCancel';

export type ControlInputState = 'IDLE' | 'PRESSED' | 'HELD' | 'RELEASED' | 'CANCELLED';

export interface ActiveTouchSlot {
  pointerId: number;
  controlId: TouchControlId;
  pointerType: string;
  state: ControlInputState;
  x: number;
  y: number;
  startX: number;
  startY: number;
  originX: number;
  originY: number;
  startTime: number;
  lastSeenAt: number;
  moved: boolean;
  wasAiming: boolean;
  wasSprinting: boolean;
  captureTarget: HTMLElement | null;
}

function releaseCaptureSafely(target: HTMLElement | null, pointerId: number): void {
  if (!target || typeof target.releasePointerCapture !== 'function') return;
  try {
    if (typeof target.hasPointerCapture !== 'function' || target.hasPointerCapture(pointerId)) {
      target.releasePointerCapture(pointerId);
    }
  } catch {
    // Ignore detached nodes or already-ended pointers
  }
}

/**
 * High-performance, allocation-free multi-touch pointer registry for mobile Android.
 * Tracks every active finger independently by `pointerId` so holding any control
 * never blocks, cancels, or interferes with additional simultaneous touches (5+ fingers).
 */
export class MultiTouchRegistry {
  private active = new Map<number, ActiveTouchSlot>();
  private pool: ActiveTouchSlot[] = [];
  private controlStates = new Map<TouchControlId, ControlInputState>();
  private staleScratch: ActiveTouchSlot[] = [];

  constructor(preallocate = 16) {
    for (let i = 0; i < preallocate; i++) {
      this.pool.push({
        pointerId: -1,
        controlId: 'joystick',
        pointerType: 'touch',
        state: 'IDLE',
        x: 0,
        y: 0,
        startX: 0,
        startY: 0,
        originX: 0,
        originY: 0,
        startTime: 0,
        lastSeenAt: 0,
        moved: false,
        wasAiming: false,
        wasSprinting: false,
        captureTarget: null,
      });
    }
  }

  public hasPointer(pointerId: number): boolean {
    return this.active.has(pointerId);
  }

  public hasControl(controlId: TouchControlId): boolean {
    for (const slot of this.active.values()) {
      if (slot.controlId === controlId) return true;
    }
    return false;
  }

  public getSlotForControl(controlId: TouchControlId): ActiveTouchSlot | undefined {
    for (const slot of this.active.values()) {
      if (slot.controlId === controlId) return slot;
    }
    return undefined;
  }

  public getControlState(controlId: TouchControlId): ControlInputState {
    return this.controlStates.get(controlId) ?? 'IDLE';
  }

  public getActiveCount(): number {
    return this.active.size;
  }

  public getActiveTouchCount(): number {
    let count = 0;
    for (const slot of this.active.values()) {
      if (slot.pointerType !== 'mouse') count++;
    }
    return count;
  }

  public get(pointerId: number): ActiveTouchSlot | undefined {
    return this.active.get(pointerId);
  }

  /**
   * Claims an independent pointerId for a control.
   * - If the same pointerId was still lingering from a missed OS pointerup, it cleanly evicts
   *   and resets the orphaned slot first so Android pointerId recycling never deadlocks controls.
   * - If `exclusiveControl` is true and another active finger already holds that control,
   *   returns null (preventing multi-touch stealing), unless the existing slot is stale/cross-device.
   */
  public claim(
    pointerId: number,
    controlId: TouchControlId,
    clientX: number,
    clientY: number,
    exclusiveControl = true,
    originX = 0,
    originY = 0,
    wasAiming = false,
    nowMs = 0,
    wasSprinting = false,
    pointerType = 'touch',
    captureTarget: HTMLElement | null = null,
    onEvictStale?: (evicted: ActiveTouchSlot) => void
  ): ActiveTouchSlot | null {
    const resolvedNow = nowMs > 0 ? nowMs : typeof performance !== 'undefined' ? performance.now() : 0;

    // Recover immediately if browser recycled a pointerId whose pointerup was dropped
    const samePointerSlot = this.active.get(pointerId);
    if (samePointerSlot) {
      this.active.delete(pointerId);
      samePointerSlot.state = 'CANCELLED';
      this.controlStates.set(samePointerSlot.controlId, 'CANCELLED');
      releaseCaptureSafely(samePointerSlot.captureTarget, samePointerSlot.pointerId);
      samePointerSlot.captureTarget = null;
      onEvictStale?.(samePointerSlot);
      this.pool.push(samePointerSlot);
    }

    if (exclusiveControl) {
      const existing = this.getSlotForControl(controlId);
      if (existing) {
        const isDifferentDevice = existing.pointerType !== pointerType;
        const isTimedOutGhost =
          resolvedNow > 0 && existing.lastSeenAt > 0 && resolvedNow - existing.lastSeenAt > 8000;
        if (isDifferentDevice || isTimedOutGhost) {
          this.active.delete(existing.pointerId);
          existing.state = 'CANCELLED';
          this.controlStates.set(existing.controlId, 'CANCELLED');
          releaseCaptureSafely(existing.captureTarget, existing.pointerId);
          existing.captureTarget = null;
          onEvictStale?.(existing);
          this.pool.push(existing);
        } else {
          return null;
        }
      }
    }

    const slot = this.pool.pop() ?? {
      pointerId: -1,
      controlId,
      pointerType: 'touch',
      state: 'IDLE',
      x: 0,
      y: 0,
      startX: 0,
      startY: 0,
      originX: 0,
      originY: 0,
      startTime: 0,
      lastSeenAt: 0,
      moved: false,
      wasAiming: false,
      wasSprinting: false,
      captureTarget: null,
    };

    slot.pointerId = pointerId;
    slot.controlId = controlId;
    slot.pointerType = pointerType || 'touch';
    slot.state = 'PRESSED';
    slot.x = clientX;
    slot.y = clientY;
    slot.startX = clientX;
    slot.startY = clientY;
    slot.originX = originX;
    slot.originY = originY;
    slot.startTime = resolvedNow;
    slot.lastSeenAt = resolvedNow;
    slot.moved = false;
    slot.wasAiming = wasAiming;
    slot.wasSprinting = wasSprinting;
    slot.captureTarget = captureTarget;

    this.active.set(pointerId, slot);
    this.controlStates.set(controlId, 'PRESSED');
    return slot;
  }

  public markMoved(pointerId: number, nowMs: number): ActiveTouchSlot | undefined {
    const slot = this.active.get(pointerId);
    if (!slot) return undefined;
    slot.lastSeenAt = nowMs;
    if (slot.state === 'PRESSED') {
      slot.state = 'HELD';
      this.controlStates.set(slot.controlId, 'HELD');
    }
    return slot;
  }

  public clearCaptureTarget(pointerId: number): void {
    const slot = this.active.get(pointerId);
    if (slot) {
      slot.captureTarget = null;
    }
  }

  public release(pointerId: number, isCancel = false): ActiveTouchSlot | null {
    const slot = this.active.get(pointerId);
    if (!slot) return null;
    this.active.delete(pointerId);
    slot.state = isCancel ? 'CANCELLED' : 'RELEASED';
    this.controlStates.set(slot.controlId, slot.state);
    releaseCaptureSafely(slot.captureTarget, pointerId);
    slot.captureTarget = null;
    this.pool.push(slot);
    return slot;
  }

  /**
   * Reconciles active touch slots against live OS TouchEvent coordinates when OS
   * drops a pointerup for one finger while other fingers remain pressed.
   */
  public evictMissingTouches(
    liveTouches: ReadonlyArray<{ clientX: number; clientY: number }>,
    onEvict?: (slot: ActiveTouchSlot) => void
  ): number {
    if (liveTouches.length === 0) {
      return this.releaseAllTouchSlots(true, onEvict);
    }

    this.staleScratch.length = 0;
    for (const slot of this.active.values()) {
      if (slot.pointerType !== 'mouse') {
        this.staleScratch.push(slot);
      }
    }

    const activeCount = this.staleScratch.length;
    if (activeCount <= liveTouches.length) {
      this.staleScratch.length = 0;
      return 0;
    }

    // Greedily match each live OS touch to the closest currently active touch slot
    const matchedSlot = new Array<boolean>(activeCount).fill(false);
    for (let t = 0; t < liveTouches.length; t++) {
      const tx = liveTouches[t].clientX;
      const ty = liveTouches[t].clientY;
      let bestIdx = -1;
      let bestDistSq = Infinity;
      for (let i = 0; i < activeCount; i++) {
        if (matchedSlot[i]) continue;
        const s = this.staleScratch[i];
        const dx = s.x - tx;
        const dy = s.y - ty;
        const distSq = dx * dx + dy * dy;
        if (distSq < bestDistSq) {
          bestDistSq = distSq;
          bestIdx = i;
        }
      }
      if (bestIdx >= 0) {
        matchedSlot[bestIdx] = true;
      }
    }

    let evicted = 0;
    for (let i = 0; i < activeCount; i++) {
      if (matchedSlot[i]) continue;
      const slot = this.staleScratch[i];
      this.active.delete(slot.pointerId);
      slot.state = 'CANCELLED';
      this.controlStates.set(slot.controlId, 'CANCELLED');
      releaseCaptureSafely(slot.captureTarget, slot.pointerId);
      slot.captureTarget = null;
      onEvict?.(slot);
      this.pool.push(slot);
      evicted++;
    }
    this.staleScratch.length = 0;
    return evicted;
  }

  public releaseByControl(
    controlId: TouchControlId,
    isCancel = false,
    onRelease?: (slot: ActiveTouchSlot) => void
  ): number {
    this.staleScratch.length = 0;
    for (const slot of this.active.values()) {
      if (slot.controlId === controlId) {
        this.staleScratch.push(slot);
      }
    }
    const count = this.staleScratch.length;
    for (let i = 0; i < count; i++) {
      const slot = this.staleScratch[i];
      this.active.delete(slot.pointerId);
      slot.state = isCancel ? 'CANCELLED' : 'RELEASED';
      this.controlStates.set(slot.controlId, slot.state);
      releaseCaptureSafely(slot.captureTarget, slot.pointerId);
      slot.captureTarget = null;
      onRelease?.(slot);
      this.pool.push(slot);
    }
    this.staleScratch.length = 0;
    return count;
  }

  public releaseAllTouchSlots(isCancel = true, onRelease?: (slot: ActiveTouchSlot) => void): number {
    this.staleScratch.length = 0;
    for (const slot of this.active.values()) {
      if (slot.pointerType !== 'mouse') {
        this.staleScratch.push(slot);
      }
    }
    const count = this.staleScratch.length;
    for (let i = 0; i < count; i++) {
      const slot = this.staleScratch[i];
      this.active.delete(slot.pointerId);
      slot.state = isCancel ? 'CANCELLED' : 'RELEASED';
      this.controlStates.set(slot.controlId, slot.state);
      releaseCaptureSafely(slot.captureTarget, slot.pointerId);
      slot.captureTarget = null;
      onRelease?.(slot);
      this.pool.push(slot);
    }
    this.staleScratch.length = 0;
    return count;
  }

  public releaseAll(onRelease?: (slot: ActiveTouchSlot) => void, isCancel = true): void {
    if (this.active.size > 0) {
      for (const slot of this.active.values()) {
        slot.state = isCancel ? 'CANCELLED' : 'RELEASED';
        this.controlStates.set(slot.controlId, slot.state);
        releaseCaptureSafely(slot.captureTarget, slot.pointerId);
        slot.captureTarget = null;
        onRelease?.(slot);
        this.pool.push(slot);
      }
      this.active.clear();
    }
    this.controlStates.clear();
  }
}
