import React, { useEffect, useRef } from 'react';
import { MAP1_FOUNDATION } from '../game/maps/map1Foundation';
import {
  HudSnapshot,
  MINIMAP_DETECTION_RADIUS,
  MinimapMarker,
  MinimapMarkerType,
} from '../game/types';

interface TacticalMinimapProps {
  hud: HudSnapshot;
}

interface TrackedEnemyBlip {
  x: number;
  z: number;
  alpha: number;
  hostile: boolean;
}

export interface MinimapMarkerStyle {
  defaultColor: string;
  clampToEdge: boolean;
  radius: number;
}

export const MINIMAP_MARKER_STYLES: Record<MinimapMarkerType, MinimapMarkerStyle> = {
  weapon_pickup: { defaultColor: '#fbbf24', clampToEdge: false, radius: 4 },
  ammo_pickup: { defaultColor: '#a3e635', clampToEdge: false, radius: 3.5 },
  medkit: { defaultColor: '#34d399', clampToEdge: false, radius: 4.5 },
  objective: { defaultColor: '#f59e0b', clampToEdge: true, radius: 5.5 },
  safe_location: { defaultColor: '#10b981', clampToEdge: true, radius: 5.5 },
};

function shortestAngleDiff(from: number, to: number): number {
  let diff = ((to - from + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  const factor = 1 - Math.exp(-lambda * dt);
  return current + shortestAngleDiff(current, target) * factor;
}

export function drawMinimapMarker(
  ctx: CanvasRenderingContext2D,
  marker: MinimapMarker,
  mx: number,
  mz: number,
  maxRadius: number
) {
  const style = MINIMAP_MARKER_STYLES[marker.type];
  const color = marker.color || style.defaultColor;
  const dist = Math.hypot(mx, mz);
  const clampedRadius = maxRadius - 7;

  if (dist > clampedRadius) {
    if (!style.clampToEdge) return;
    const angle = Math.atan2(mz, mx);
    const ex = Math.cos(angle) * clampedRadius;
    const ey = Math.sin(angle) * clampedRadius;

    ctx.save();
    ctx.translate(ex, ey);
    ctx.rotate(angle);
    ctx.fillStyle = color;
    ctx.strokeStyle = 'rgba(9, 11, 10, 0.9)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(4.5, 0);
    ctx.lineTo(-3.2, -3.5);
    ctx.lineTo(-1.8, 0);
    ctx.lineTo(-3.2, 3.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    return;
  }

  ctx.save();
  ctx.translate(mx, mz);
  ctx.strokeStyle = 'rgba(9, 11, 10, 0.9)';
  ctx.lineWidth = 1.3;

  switch (marker.type) {
    case 'objective': {
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = color;
      ctx.fillRect(-3.8, -3.8, 7.6, 7.6);
      ctx.strokeRect(-3.8, -3.8, 7.6, 7.6);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.lineWidth = 0.9;
      ctx.strokeRect(-5.4, -5.4, 10.8, 10.8);
      break;
    }
    case 'safe_location': {
      ctx.beginPath();
      ctx.arc(0, 0, style.radius, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(16, 185, 129, 0.28)';
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 2.2, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      break;
    }
    case 'medkit': {
      ctx.fillStyle = 'rgba(15, 23, 20, 0.9)';
      ctx.beginPath();
      ctx.arc(0, 0, style.radius + 0.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = color;
      ctx.fillRect(-3.2, -1.1, 6.4, 2.2);
      ctx.fillRect(-1.1, -3.2, 2.2, 6.4);
      break;
    }
    case 'weapon_pickup': {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(0, -4);
      ctx.lineTo(4, 0);
      ctx.lineTo(0, 4);
      ctx.lineTo(-4, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }
    case 'ammo_pickup': {
      ctx.fillStyle = color;
      ctx.fillRect(-3, -2.5, 6, 5);
      ctx.strokeRect(-3, -2.5, 6, 5);
      break;
    }
  }
  ctx.restore();
}

export const TacticalMinimap = React.memo<TacticalMinimapProps>(({ hud }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const latestHudRef = useRef<HudSnapshot>(hud);
  latestHudRef.current = hud;

  const smoothStateRef = useRef({
    x: hud.playerX,
    z: hud.playerZ,
    cameraYaw: hud.cameraYaw,
    playerYaw: hud.playerYaw,
    initialized: false,
    idleDrawnKey: '',
  });
  const enemyBlipsRef = useRef<Map<string, TrackedEnemyBlip>>(new Map());
  const coneGradCacheRef = useRef<{ size: number; grad: CanvasGradient } | null>(null);

  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();
    let lastDrawTs = 0;

    const renderFrame = (now: number) => {
      rafId = requestAnimationFrame(renderFrame);
      const cur = latestHudRef.current;
      const activePlay = cur.phase === 'playing' || cur.phase === 'countdown';

      // Skip continuous 2D redraws outside active match unless camera/position changed on initial frame
      if (!activePlay) {
        const idleKey = `${cur.phase}|${Math.round(cur.playerX)}|${Math.round(cur.playerZ)}|${Math.round(cur.cameraYaw * 20)}`;
        if (smoothStateRef.current.idleDrawnKey === idleKey) {
          lastTs = now;
          return;
        }
        smoothStateRef.current.idleDrawnKey = idleKey;
      } else {
        smoothStateRef.current.idleDrawnKey = '';
        if (lastDrawTs > 0 && now - lastDrawTs < 32) {
          return;
        }
      }

      const dt = Math.min(0.08, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      lastDrawTs = now;

      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const size = 100;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const targetW = Math.round(size * dpr);
      if (canvas.width !== targetW || canvas.height !== targetW) {
        canvas.width = targetW;
        canvas.height = targetW;
        coneGradCacheRef.current = null;
      }

      const s = smoothStateRef.current;
      const jumpDist = Math.hypot(cur.playerX - s.x, cur.playerZ - s.z);
      if (!s.initialized || jumpDist > 12) {
        s.x = cur.playerX;
        s.z = cur.playerZ;
        s.cameraYaw = cur.cameraYaw;
        s.playerYaw = cur.playerYaw;
        s.initialized = true;
      } else {
        const posFactor = 1 - Math.exp(-20 * dt);
        s.x += (cur.playerX - s.x) * posFactor;
        s.z += (cur.playerZ - s.z) * posFactor;
        s.cameraYaw = dampAngle(s.cameraYaw, cur.cameraYaw, 22, dt);
        s.playerYaw = dampAngle(s.playerYaw, cur.playerYaw, 22, dt);
      }

      // Track & smoothly fade enemy blips entering/leaving detection radius or LOS
      const detectionRadius = cur.minimapDetectionRadius || MINIMAP_DETECTION_RADIUS;
      const activeIds = new Set<string>();
      const blips = enemyBlipsRef.current;

      for (const en of cur.enemies) {
        if (en.state === 'DEAD' || !en.detected) continue;
        const dist = Math.hypot(en.x - cur.playerX, en.z - cur.playerZ);
        if (dist > detectionRadius) continue;

        activeIds.add(en.id);
        const hostile =
          en.state === 'COMBAT' || en.state === 'CHASE' || en.state === 'TAKE_COVER';
        const existing = blips.get(en.id);
        if (!existing) {
          blips.set(en.id, {
            x: en.x,
            z: en.z,
            alpha: 0.04,
            hostile,
          });
        } else {
          const eFactor = 1 - Math.exp(-16 * dt);
          existing.x += (en.x - existing.x) * eFactor;
          existing.z += (en.z - existing.z) * eFactor;
          existing.alpha = Math.min(1, existing.alpha + dt * 7.5);
          existing.hostile = hostile;
        }
      }

      for (const [id, blip] of blips.entries()) {
        if (!activeIds.has(id)) {
          blip.alpha -= dt * 6.5;
          if (blip.alpha <= 0.01) {
            blips.delete(id);
          }
        }
      }

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);

      const cx = size / 2;
      const cy = size / 2;
      const radarRadius = size / 2 - 2;
      const scale = (radarRadius - 3.5) / detectionRadius;
      const mapRotation = s.cameraYaw - Math.PI;

      // Circular radar background + subtle tactical border
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, radarRadius, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(10, 14, 12, 0.82)';
      ctx.fill();
      ctx.clip();

      // Subtle inner concentric range ring
      ctx.beginPath();
      ctx.arc(cx, cy, radarRadius * 0.5, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Rotate map according to player's camera heading
      ctx.translate(cx, cy);
      ctx.rotate(mapRotation);

      const toMap = (wx: number, wz: number): [number, number] => [
        (wx - s.x) * scale,
        (wz - s.z) * scale,
      ];

      const drawRect = (x1: number, z1: number, x2: number, z2: number, color: string) => {
        const [mx, mz] = toMap(x1, z1);
        ctx.fillStyle = color;
        ctx.fillRect(mx, mz, (x2 - x1) * scale, (z2 - z1) * scale);
      };

      // Map 1 Roads & Alleys from single source of truth
      for (const rd of MAP1_FOUNDATION.roads) {
        const col =
          rd.kind === 'main_road'
            ? 'rgba(71, 82, 84, 0.56)'
            : rd.kind === 'side_road'
              ? 'rgba(64, 74, 76, 0.44)'
              : 'rgba(84, 92, 90, 0.32)';
        drawRect(rd.minX, rd.minZ, rd.maxX, rd.maxZ, col);
      }
      drawRect(-4.0, 56, 4.0, 86, 'rgba(71, 82, 84, 0.46)');

      // Map 1 Buildings (Accessible vs Sealed + Radar)
      for (const b of MAP1_FOUNDATION.buildings) {
        const fill = b.isHealthRoom
          ? 'rgba(52, 211, 153, 0.34)'
          : b.accessibility === 'accessible'
            ? 'rgba(148, 163, 154, 0.34)'
            : 'rgba(100, 116, 110, 0.22)';
        drawRect(b.bounds.minX, b.bounds.minZ, b.bounds.maxX, b.bounds.maxZ, fill);
      }
      drawRect(-48.2, -80.2, -39.8, -71.8, 'rgba(148, 163, 154, 0.36)');

      // Strategic Watchtowers
      for (const tw of MAP1_FOUNDATION.towers) {
        drawRect(tw.x - 3.3, tw.z - 3.3, tw.x + 3.3, tw.z + 3.3, 'rgba(203, 213, 225, 0.30)');
      }

      // Helipad Circle
      const [hx, hz] = toMap(2, -14);
      ctx.beginPath();
      ctx.arc(hx, hz, 10.5 * scale, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(212, 167, 44, 0.48)';
      ctx.lineWidth = 1.1;
      ctx.stroke();

      // Important Location Markers
      const markers: MinimapMarker[] =
        cur.minimapMarkers && cur.minimapMarkers.length > 0
          ? cur.minimapMarkers
          : (() => {
              const activeObj = cur.objectives[cur.activeObjectiveIndex];
              if (!activeObj || activeObj.completed) return [];
              return [
                {
                  id: `obj_${activeObj.id}`,
                  type: 'objective',
                  x: activeObj.x,
                  z: activeObj.z,
                  color: activeObj.requiresPrior ? '#38bdf8' : '#f59e0b',
                },
              ];
            })();

      for (const marker of markers) {
        const [mx, mz] = toMap(marker.x, marker.z);
        drawMinimapMarker(ctx, marker, mx, mz, radarRadius);
      }

      // Detected Nearby Enemies
      for (const blip of blips.values()) {
        const [ex, ez] = toMap(blip.x, blip.z);
        if (Math.hypot(ex, ez) > radarRadius - 2) continue;

        const rScale = 0.72 + 0.28 * blip.alpha;
        ctx.save();
        ctx.globalAlpha = blip.alpha;
        ctx.translate(ex, ez);
        ctx.scale(rScale, rScale);

        ctx.beginPath();
        ctx.arc(0, 0, 3.6, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(9, 11, 10, 0.85)';
        ctx.fill();

        ctx.beginPath();
        ctx.arc(0, 0, 2.4, 0, Math.PI * 2);
        ctx.fillStyle = blip.hostile ? '#ef4444' : '#f87171';
        ctx.fill();
        ctx.restore();
      }

      // Multiplayer Squad Teammates
      if (cur.isMultiplayer && cur.teammates && cur.teammates.length > 0) {
        const clampedR = radarRadius - 6;
        for (const tm of cur.teammates) {
          if (tm.isLocal) continue;
          let [tx, tz] = toMap(tm.x, tm.z);
          const td = Math.hypot(tx, tz);
          if (td > clampedR && td > 0.001) {
            tx = (tx / td) * clampedR;
            tz = (tz / td) * clampedR;
          }
          ctx.save();
          ctx.translate(tx, tz);
          ctx.rotate(Math.PI - tm.yaw);
          ctx.fillStyle = tm.alive ? '#38bdf8' : '#71717a';
          ctx.strokeStyle = 'rgba(9, 11, 10, 0.92)';
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.moveTo(0, -4.0);
          ctx.lineTo(3.1, 3.1);
          ctx.lineTo(0, 1.5);
          ctx.lineTo(-3.1, 3.1);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
      }

      ctx.restore();

      // Subtle Circular Border
      ctx.beginPath();
      ctx.arc(cx, cy, radarRadius, 0, Math.PI * 2);
      ctx.lineWidth = 1.3;
      ctx.strokeStyle =
        cur.alertLevel === 'HOSTILE'
          ? 'rgba(239, 68, 68, 0.78)'
          : cur.alertLevel === 'ESCALATED'
            ? 'rgba(249, 115, 22, 0.78)'
            : cur.alertLevel === 'SUSPICIOUS'
              ? 'rgba(245, 158, 11, 0.78)'
              : 'rgba(226, 232, 240, 0.26)';
      ctx.stroke();

      // Rotating North Indicator on Outer Rim (-Z in world)
      const northAngle = mapRotation - Math.PI / 2;
      const nx = cx + Math.cos(northAngle) * (radarRadius - 5.5);
      const ny = cy + Math.sin(northAngle) * (radarRadius - 5.5);
      ctx.fillStyle = 'rgba(251, 191, 36, 0.92)';
      ctx.font = 'bold 7.5px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('N', nx, ny);

      // Centered Player Facing Indicator & Cached View Cone
      ctx.save();
      ctx.translate(cx, cy);
      if (!coneGradCacheRef.current || coneGradCacheRef.current.size !== size) {
        const g = ctx.createRadialGradient(0, 0, 2, 0, 0, 28);
        g.addColorStop(0, 'rgba(226, 232, 240, 0.20)');
        g.addColorStop(1, 'rgba(226, 232, 240, 0.0)');
        coneGradCacheRef.current = { size, grad: g };
      }
      ctx.fillStyle = coneGradCacheRef.current.grad;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-14, -27);
      ctx.lineTo(14, -27);
      ctx.closePath();
      ctx.fill();

      const playerRelativeAngle = shortestAngleDiff(s.playerYaw, s.cameraYaw);
      ctx.rotate(playerRelativeAngle);
      ctx.fillStyle = '#f8fafc';
      ctx.strokeStyle = 'rgba(9, 11, 10, 0.92)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(0, -5.0);
      ctx.lineTo(3.8, 3.8);
      ctx.lineTo(0, 1.8);
      ctx.lineTo(-3.8, 3.8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      ctx.restore();
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(rafId);
  }, []);

  return (
    <div className="relative flex flex-col items-center">
      <canvas
        ref={canvasRef}
        className="w-[84px] h-[84px] sm:w-[98px] sm:h-[98px] rounded-full shadow-lg"
      />
      <div className="mt-0.5 text-[8.5px] font-mono-tac tracking-wide text-zinc-300 bg-zinc-950/80 px-1.5 py-0.5 rounded border border-white/10 max-w-[98px] truncate">
        {hud.insideAreaLabel || 'Iron Ridge'}
      </div>
    </div>
  );
});
