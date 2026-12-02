export type PerfSubsystem =
  | 'ai'
  | 'physics'
  | 'fx_pool'
  | 'thermal'
  | 'hud_emit'
  | 'render'
  | 'gc_or_external';

export interface PerfSnapshot {
  fps: number;
  frameTimeMs: number;
  avgFrameTimeMs: number;
  p95FrameTimeMs: number;
  maxFrameTimeMs: number;
  jsHeapMb: number | null;
  activeEnemies: number;
  activeProjectiles: number;
  pooledObjects: {
    total: number;
    active: number;
  };
  drawCalls: number;
  triangles: number;
  majorSpikes: number;
  lastSpikeSystem: PerfSubsystem | null;
  lastSpikeMs: number;
  subsystemsMs: {
    ai: number;
    physics: number;
    fx: number;
    thermal: number;
    hud: number;
    render: number;
  };
}

interface PerformanceMemoryInfo {
  usedJSHeapSize?: number;
}

const FRAME_HISTORY = 60;
const SPIKE_THRESHOLD_MS = 52;
const WARMUP_FRAMES = 45;

/**
 * Lightweight zero-allocation development runtime performance safety monitor.
 * Tracks frame times, pools, active entities, draw calls, memory (when exposed),
 * and identifies the dominant subsystem during severe main-thread spikes in DEV logs.
 */
export class PerfMonitor {
  private ring = new Float64Array(FRAME_HISTORY);
  private sortedScratch = new Float64Array(FRAME_HISTORY);
  private ringIndex = 0;
  private sampleCount = 0;
  private totalFrames = 0;
  private lastWarnAtMs = 0;
  private cachedFps = 60;
  private cachedAvgMs = 16.6;
  private cachedP95Ms = 16.6;
  private maxSpikeMs = 0;
  private majorSpikes = 0;
  private lastSpikeSystem: PerfSubsystem | null = null;
  private lastSpikeMs = 0;

  private lastFrameMs = 16.6;
  private lastAiMs = 0;
  private lastPhysicsMs = 0;
  private lastFxMs = 0;
  private lastThermalMs = 0;
  private lastHudMs = 0;
  private lastRenderMs = 0;
  private activeEnemies = 0;
  private activeProjectiles = 0;
  private pooledTotal = 0;
  private pooledActive = 0;
  private drawCalls = 0;
  private triangles = 0;

  public resetSessionMetrics() {
    this.totalFrames = 0;
    this.maxSpikeMs = 0;
  }

  public recordFrame(params: {
    frameMs: number;
    aiMs: number;
    physicsMs: number;
    fxMs: number;
    thermalMs: number;
    hudMs: number;
    renderMs: number;
    activeEnemies: number;
    activeProjectiles: number;
    pooledTotal: number;
    pooledActive: number;
    drawCalls: number;
    triangles: number;
    isSoftwareGl: boolean;
  }) {
    this.totalFrames += 1;
    const ms = Math.max(0.1, params.frameMs);
    this.lastFrameMs = ms;
    this.lastAiMs = params.aiMs;
    this.lastPhysicsMs = params.physicsMs;
    this.lastFxMs = params.fxMs;
    this.lastThermalMs = params.thermalMs;
    this.lastHudMs = params.hudMs;
    this.lastRenderMs = params.renderMs;
    this.activeEnemies = params.activeEnemies;
    this.activeProjectiles = params.activeProjectiles;
    this.pooledTotal = params.pooledTotal;
    this.pooledActive = params.pooledActive;
    this.drawCalls = params.drawCalls;
    this.triangles = params.triangles;

    this.ring[this.ringIndex] = ms;
    this.ringIndex = (this.ringIndex + 1) % FRAME_HISTORY;
    if (this.sampleCount < FRAME_HISTORY) {
      this.sampleCount += 1;
    }

    // Recompute rolling stats every 12 frames (zero GC)
    if (this.totalFrames % 12 === 0 || this.sampleCount < 12) {
      let sum = 0;
      for (let i = 0; i < this.sampleCount; i++) {
        const v = this.ring[i];
        this.sortedScratch[i] = v;
        sum += v;
      }
      this.cachedAvgMs = sum / Math.max(1, this.sampleCount);
      this.cachedFps = Math.min(240, Math.round(1000 / Math.max(1, this.cachedAvgMs)));
      const sub = this.sortedScratch.subarray(0, this.sampleCount);
      sub.sort();
      const p95Idx = Math.min(this.sampleCount - 1, Math.floor(this.sampleCount * 0.95));
      this.cachedP95Ms = sub[p95Idx];
    }

    if (ms > this.maxSpikeMs) {
      this.maxSpikeMs = ms;
    }

    // Spike detection (skip first warmup frames and expected software-GL 12fps throttling)
    const spikeLimit = params.isSoftwareGl ? 140 : SPIKE_THRESHOLD_MS;
    if (this.totalFrames > WARMUP_FRAMES && ms >= spikeLimit) {
      this.majorSpikes += 1;
      const subsystem = this.identifyDominantSubsystem(params, ms);
      this.lastSpikeSystem = subsystem;
      this.lastSpikeMs = Math.round(ms * 10) / 10;

      const isDev =
        typeof import.meta !== 'undefined' &&
        Boolean((import.meta as { env?: { DEV?: boolean } }).env?.DEV);
      if (isDev) {
        const now = performance.now();
        if (now - this.lastWarnAtMs >= 2000) {
          this.lastWarnAtMs = now;
          console.warn(
            `[PerfMonitor] Spike ${this.lastSpikeMs}ms (suspect=${subsystem}) | ai=${params.aiMs.toFixed(1)}ms phys=${params.physicsMs.toFixed(1)}ms fx=${params.fxMs.toFixed(1)}ms hud=${params.hudMs.toFixed(1)}ms render=${params.renderMs.toFixed(1)}ms | enemies=${params.activeEnemies} dc=${params.drawCalls} pooled=${params.pooledActive}/${params.pooledTotal}`
          );
        }
      }
    }

    // Expose read-only dev snapshot without touching React UI
    if (typeof window !== 'undefined' && this.totalFrames % 15 === 0) {
      const w = window as unknown as { __IRON_RIDGE_PERF__?: PerfSnapshot };
      w.__IRON_RIDGE_PERF__ = this.getSnapshot();
    }
  }

  private identifyDominantSubsystem(
    params: {
      aiMs: number;
      physicsMs: number;
      fxMs: number;
      thermalMs: number;
      hudMs: number;
      renderMs: number;
    },
    totalMs: number
  ): PerfSubsystem {
    const accounted =
      params.aiMs +
      params.physicsMs +
      params.fxMs +
      params.thermalMs +
      params.hudMs +
      params.renderMs;
    if (totalMs - accounted > totalMs * 0.55 && totalMs > 30) {
      return 'gc_or_external';
    }
    let best: PerfSubsystem = 'render';
    let bestVal = params.renderMs;
    if (params.aiMs > bestVal) {
      bestVal = params.aiMs;
      best = 'ai';
    }
    if (params.physicsMs > bestVal) {
      bestVal = params.physicsMs;
      best = 'physics';
    }
    if (params.fxMs > bestVal) {
      bestVal = params.fxMs;
      best = 'fx_pool';
    }
    if (params.thermalMs > bestVal) {
      bestVal = params.thermalMs;
      best = 'thermal';
    }
    if (params.hudMs > bestVal) {
      best = 'hud_emit';
    }
    return best;
  }

  public getSnapshot(): PerfSnapshot {
    const perfWithMem = performance as unknown as { memory?: PerformanceMemoryInfo };
    const usedHeap = perfWithMem?.memory?.usedJSHeapSize;
    return {
      fps: this.cachedFps,
      frameTimeMs: Math.round(this.lastFrameMs * 10) / 10,
      avgFrameTimeMs: Math.round(this.cachedAvgMs * 10) / 10,
      p95FrameTimeMs: Math.round(this.cachedP95Ms * 10) / 10,
      maxFrameTimeMs: Math.round(this.maxSpikeMs * 10) / 10,
      jsHeapMb: typeof usedHeap === 'number' ? Math.round((usedHeap / (1024 * 1024)) * 10) / 10 : null,
      activeEnemies: this.activeEnemies,
      activeProjectiles: this.activeProjectiles,
      pooledObjects: {
        total: this.pooledTotal,
        active: this.pooledActive,
      },
      drawCalls: this.drawCalls,
      triangles: this.triangles,
      majorSpikes: this.majorSpikes,
      lastSpikeSystem: this.lastSpikeSystem,
      lastSpikeMs: this.lastSpikeMs,
      subsystemsMs: {
        ai: Math.round(this.lastAiMs * 100) / 100,
        physics: Math.round(this.lastPhysicsMs * 100) / 100,
        fx: Math.round(this.lastFxMs * 100) / 100,
        thermal: Math.round(this.lastThermalMs * 100) / 100,
        hud: Math.round(this.lastHudMs * 100) / 100,
        render: Math.round(this.lastRenderMs * 100) / 100,
      },
    };
  }
}
