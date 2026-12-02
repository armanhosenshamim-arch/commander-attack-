# Android Chrome / Mobile WebGL Profiling & Stabilization Checklist

Use this checklist to verify smooth frame pacing, zero shader-compile hitches, bounded memory, and responsive multi-touch / multiplayer behavior on mid-range Android devices.

## 1. Dev Profiler Inspection (`PerfMonitor`)
Open Chrome DevTools (`chrome://inspect` on Android USB debugging or desktop DevTools) and inspect the live telemetry snapshot (updated every 15 frames without modifying player HUD):
```js
window.__IRON_RIDGE_PERF__
```
Expected baseline during active Map 1 gameplay:
- `avgFrameTimeMs` <= 16.7ms (60 FPS) or <= 33.3ms (30 FPS Low Power / Battery Mode)
- `p95FrameTimeMs` <= 22ms on desktop / <= 36ms on mid-range Android
- `majorSpikes` remains `0` during normal firefights, Heat Vision toggles, and grenade detonations
- `jsHeapMb` stays stable across 5+ minutes of play (no monotonic climb from leaked geometries/materials)
- In `DEV` mode, spikes >= 52ms (`>= 140ms` under software GL) emit a single throttled warning (`[PerfMonitor] Spike ...`)

---

## 2. Chrome DevTools Trace Verification
1. Connect Android device via USB, open `chrome://inspect`, launch the **Performance** panel, and record 30 seconds covering all combat triggers below.
2. Check **Main** thread flame chart: no long yellow/purple tasks > 33ms during weapon fire, grenade blasts, or 10+ enemy chases.
3. Check **Memory** timeline (heap + JS listeners): sawtooth GC remains shallow, DOM node count stays flat during active combat.

---

## 3. Manual Stability Test Scenarios (13 Checks)

| # | Scenario | What to Verify |
|---|---|---|
| 1 | **Single-Player Match Start** | Immediate entry with silenced starting primary + silenced pistol; no spawn freeze or shader hitch on initial camera pan. |
| 2 | **First Shots & Shell Casings** | First burst of carbine/SMG/shotgun/DMR spawns pooled tracers, pooled shell casings, and pooled bullet impacts with 0 first-shot stutter. |
| 3 | **First Grenade & Smoke/Flash/Frag** | Pre-warmed grenade shaders prevent frame spike on first trajectory preview, first frag shockwave/ring, and first smoke puff. |
| 4 | **10+ Enemy Simultaneous Alert / Chase** | Firing unsuppressed weapon or tripping alarms spreads A* pathing across frames (`MAX_ASTAR_PER_FRAME = 3`) with no pathing freeze. |
| 5 | **Tower Climb & Rooftop Combat** | Walking up interior/exterior physical stairs, ADS sniper fire across Map 1 compound, and enemy stealth/alert transitions stay fluid. |
| 6 | **Heat Vision Rapid Toggle** | Toggling Heat Vision ON/OFF repeatedly reuses cached building mesh references with zero scene-graph traversal hiccup. |
| 7 | **Loot Drops & Compact Pickup Prompt** | Eliminating enemies spawns category-filtered loot drops (`weapon`, `ammo`, `equipment`, `special`) capped by drop budget; walking near shows compact `PICK UP` prompt. |
| 8 | **Full Inventory Weapon Swap + Escape** | Pressing `F` or tapping `PICK UP` with full slots opens compact `PICK UP / DROP CURRENT` modal; pressing `Escape` closes it cleanly without releasing/breaking movement. |
| 9 | **Health Room (`health_plus`)** | Health Room (`+60 HP` station) refuses pickup when at full HP and consumes cleanly once when injured. |
| 10 | **Rapid Backpack & Settings Open/Close** | Opening/closing Backpack, Weapon Attachments, and Settings multiple times in combat never leaks listeners or stalls frame loop. |
| 11 | **Multi-Touch + Tab Switch / App Minimize** | Hold move joystick + fire + look drag, then switch Android apps or lock screen (`visibilitychange` / `pagehide` / `blur`); returning releases stuck inputs immediately. |
| 12 | **4-Player Multiplayer Loot Sync** | Host & clients receive enemy death `droppedLoot`; concurrent `pickup:claim` awards exactly 1 winner and cleanly cleans up pending claims if connection drops. |
| 13 | **Extended 5-Minute Combat & Restart** | Play through extraction or elimination, restart match cleanly (`clearActiveFX` returns pooled tracers, casings, bursts, alert pulses) with steady `jsHeapMb`. |
