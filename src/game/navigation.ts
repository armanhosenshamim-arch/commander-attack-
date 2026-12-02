import { AABB, GrenadeDangerZone } from './types';

export interface NavWaypoint {
  x: number;
  z: number;
}

export interface TowerNavPoint {
  x: number;
  y: number;
  z: number;
}

export interface TowerNavData {
  id: string;
  deckCenter: NavWaypoint;
  deckBounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  deckY: number;
  midRoomY?: number;
  midRoomPatrolPoints?: TowerNavPoint[];
  midRoomY2?: number;
  midRoom2PatrolPoints?: TowerNavPoint[];
  /** Ordered stairs waypoints going UP from ground entry -> midLanding -> topBridge -> deck entry */
  stairWaypoints: TowerNavPoint[];
  /** Patrol & reposition nodes on the upper tower deck */
  deckPatrolPoints: TowerNavPoint[];
}

export interface ZiplineDef {
  id: string;
  labelToB: string;
  labelToA: string;
  endA: TowerNavPoint;
  endB: TowerNavPoint;
  landA: TowerNavPoint;
  landB: TowerNavPoint;
}

export interface NavGrid {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  cellSize: number;
  cols: number;
  rows: number;
  blocked: Uint8Array;
}

// Pre-allocated A* scratch buffers (zero per-call GC allocations on mobile)
const MAX_CELLS = 16384;
const _gScore = new Float32Array(MAX_CELLS);
const _fScore = new Float32Array(MAX_CELLS);
const _cameFrom = new Int32Array(MAX_CELLS);
const _closed = new Uint8Array(MAX_CELLS);
const _inOpen = new Uint8Array(MAX_CELLS);
const _searchStamp = new Uint32Array(MAX_CELLS);
let _stampId = 1;
const _heap = new Int32Array(MAX_CELLS);
const _rawPathIndices = new Int32Array(512);

function octileHeuristic(dc: number, dr: number): number {
  const adx = dc < 0 ? -dc : dc;
  const adz = dr < 0 ? -dr : dr;
  return adx < adz ? adz + 0.41421356 * adx : adx + 0.41421356 * adz;
}

const DIRS: readonly [number, number, number][] = [
  [1, 0, 1.0],
  [-1, 0, 1.0],
  [0, 1, 1.0],
  [0, -1, 1.0],
  [1, 1, 1.414],
  [1, -1, 1.414],
  [-1, 1, 1.414],
  [-1, -1, 1.414],
];

export interface NavDoorThreshold {
  triggerPos: { x: number; y: number; z: number };
  axis: 'x' | 'z';
}

export function buildNavGrid(
  colliders: readonly AABB[],
  doors?: readonly NavDoorThreshold[]
): NavGrid {
  const minX = -94;
  const maxX = 94;
  const minZ = -98;
  const maxZ = 82;
  const cellSize = 1.5;
  const cols = Math.floor((maxX - minX) / cellSize); // 125
  const rows = Math.floor((maxZ - minZ) / cellSize); // 120 -> 15,000 cells <= 16384
  const blocked = new Uint8Array(cols * rows);

  // Inflate obstacles slightly by 0.24m for soldier clearance without pinching interior doorways
  const pad = 0.24;
  const groundDoors: AABB[] = [];

  for (const box of colliders) {
    // Ignore overhead bridges/roofs/parapets above head height or floor slabs below step height
    if (box.minY >= 1.85 || box.maxY <= 0.35) continue;
    // Collect ground-floor doors so doorway thresholds remain passable for AI pathfinding
    if (box.tag === 'door') {
      if (box.minY < 1.2) groundDoors.push(box);
      continue;
    }
    // Ignore thin stair guardrails above ground/stair elevation where units don't collide at y=0
    if (box.tag === 'tower_rail' && box.minY > 0.25) continue;

    const c0 = Math.max(0, Math.floor((box.minX - pad - minX) / cellSize));
    const c1 = Math.min(cols - 1, Math.floor((box.maxX + pad - minX) / cellSize));
    const r0 = Math.max(0, Math.floor((box.minZ - pad - minZ) / cellSize));
    const r1 = Math.min(rows - 1, Math.floor((box.maxZ + pad - minZ) / cellSize));

    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        blocked[r * cols + c] = 1;
      }
    }
  }

  // Clear narrow threshold cells across ground-floor doorways so AI A* routes through doors cleanly
  if (doors && doors.length > 0) {
    for (const door of doors) {
      if (door.triggerPos.y >= 1.2) continue;
      const dcx = door.triggerPos.x;
      const dcz = door.triggerPos.z;
      const clearX = door.axis === 'z' ? 1.0 : 0.35;
      const clearZ = door.axis === 'z' ? 0.35 : 1.0;

      const c0 = Math.max(0, Math.floor((dcx - clearX - minX) / cellSize));
      const c1 = Math.min(cols - 1, Math.floor((dcx + clearX - minX) / cellSize));
      const r0 = Math.max(0, Math.floor((dcz - clearZ - minZ) / cellSize));
      const r1 = Math.min(rows - 1, Math.floor((dcz + clearZ - minZ) / cellSize));

      for (let r = r0; r <= r1; r++) {
        for (let c = c0; c <= c1; c++) {
          blocked[r * cols + c] = 0;
        }
      }
    }
  } else {
    for (const door of groundDoors) {
      const spanX = door.maxX - door.minX;
      const spanZ = door.maxZ - door.minZ;
      const dcx = (door.minX + door.maxX) * 0.5;
      const dcz = (door.minZ + door.maxZ) * 0.5;
      const clearX = spanX < spanZ ? 0.95 : 0.35;
      const clearZ = spanX < spanZ ? 0.35 : 0.95;

      const c0 = Math.max(0, Math.floor((dcx - clearX - minX) / cellSize));
      const c1 = Math.min(cols - 1, Math.floor((dcx + clearX - minX) / cellSize));
      const r0 = Math.max(0, Math.floor((dcz - clearZ - minZ) / cellSize));
      const r1 = Math.min(rows - 1, Math.floor((dcz + clearZ - minZ) / cellSize));

      for (let r = r0; r <= r1; r++) {
        for (let c = c0; c <= c1; c++) {
          blocked[r * cols + c] = 0;
        }
      }
    }
  }

  return { minX, maxX, minZ, maxZ, cellSize, cols, rows, blocked };
}

function worldToCell(grid: NavGrid, x: number, z: number): { c: number; r: number } {
  const c = Math.max(0, Math.min(grid.cols - 1, Math.floor((x - grid.minX) / grid.cellSize)));
  const r = Math.max(0, Math.min(grid.rows - 1, Math.floor((z - grid.minZ) / grid.cellSize)));
  return { c, r };
}

function cellCenterX(grid: NavGrid, c: number): number {
  return grid.minX + (c + 0.5) * grid.cellSize;
}

function cellCenterZ(grid: NavGrid, r: number): number {
  return grid.minZ + (r + 0.5) * grid.cellSize;
}

export function isGridLineClear(
  grid: NavGrid,
  x0: number,
  z0: number,
  x1: number,
  z1: number
): boolean {
  const dx = x1 - x0;
  const dz = z1 - z0;
  const dist = Math.hypot(dx, dz);
  if (dist < 0.25) return true;
  const steps = Math.ceil(dist / (grid.cellSize * 0.45));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const wx = x0 + dx * t;
    const wz = z0 + dz * t;
    const c = Math.floor((wx - grid.minX) / grid.cellSize);
    const r = Math.floor((wz - grid.minZ) / grid.cellSize);
    if (c < 0 || c >= grid.cols || r < 0 || r >= grid.rows) return false;
    if (grid.blocked[r * grid.cols + c] === 1) return false;
  }
  return true;
}

export function isGridPointOpen(grid: NavGrid, x: number, z: number): boolean {
  const c = Math.floor((x - grid.minX) / grid.cellSize);
  const r = Math.floor((z - grid.minZ) / grid.cellSize);
  if (c < 0 || c >= grid.cols || r < 0 || r >= grid.rows) return false;
  return grid.blocked[r * grid.cols + c] === 0;
}

function findNearestOpenCell(
  grid: NavGrid,
  c: number,
  r: number,
  maxRadius = 4
): { c: number; r: number } | null {
  if (grid.blocked[r * grid.cols + c] === 0) return { c, r };
  for (let rad = 1; rad <= maxRadius; rad++) {
    for (let dr = -rad; dr <= rad; dr++) {
      for (let dc = -rad; dc <= rad; dc++) {
        if (Math.abs(dr) !== rad && Math.abs(dc) !== rad) continue;
        const nc = c + dc;
        const nr = r + dr;
        if (nc < 0 || nc >= grid.cols || nr < 0 || nr >= grid.rows) continue;
        if (grid.blocked[nr * grid.cols + nc] === 0) {
          return { c: nc, r: nr };
        }
      }
    }
  }
  return null;
}

function pushHeap(size: number, idx: number): number {
  _heap[size] = idx;
  let cur = size;
  while (cur > 0) {
    const parent = (cur - 1) >> 1;
    if (_fScore[_heap[cur]] < _fScore[_heap[parent]]) {
      const tmp = _heap[cur];
      _heap[cur] = _heap[parent];
      _heap[parent] = tmp;
      cur = parent;
    } else {
      break;
    }
  }
  return size + 1;
}

function popHeap(size: number): { idx: number; nextSize: number } {
  const top = _heap[0];
  const nextSize = size - 1;
  if (nextSize > 0) {
    _heap[0] = _heap[nextSize];
    let cur = 0;
    while (true) {
      const left = cur * 2 + 1;
      const right = left + 1;
      let smallest = cur;
      if (left < nextSize && _fScore[_heap[left]] < _fScore[_heap[smallest]]) {
        smallest = left;
      }
      if (right < nextSize && _fScore[_heap[right]] < _fScore[_heap[smallest]]) {
        smallest = right;
      }
      if (smallest === cur) break;
      const tmp = _heap[cur];
      _heap[cur] = _heap[smallest];
      _heap[smallest] = tmp;
      cur = smallest;
    }
  }
  return { idx: top, nextSize };
}

function distToSegmentSq(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): number {
  const abx = bx - ax;
  const abz = bz - az;
  const lenSq = abx * abx + abz * abz;
  if (lenSq <= 0.0001) return (px - ax) ** 2 + (pz - az) ** 2;
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / lenSq));
  const cx = ax + abx * t;
  const cz = az + abz * t;
  return (px - cx) ** 2 + (pz - cz) ** 2;
}

/**
 * Fast A* pathfinder across the compound obstacle grid.
 * Populates `outWaypoints` in-place (smoothed corner waypoints) and returns whether a path was found.
 */
export function findGroundPath(
  grid: NavGrid,
  startX: number,
  startZ: number,
  goalX: number,
  goalZ: number,
  outWaypoints: NavWaypoint[],
  grenadeDangers?: readonly GrenadeDangerZone[],
  outUnsafeFlag?: { unsafe: boolean }
): boolean {
  outWaypoints.length = 0;

  // Quick unobstructed straight-line shortcut when safe from walls and active grenades
  if (isGridLineClear(grid, startX, startZ, goalX, goalZ)) {
    let nearDanger = false;
    if (grenadeDangers && grenadeDangers.length > 0) {
      for (const gd of grenadeDangers) {
        if (distToSegmentSq(gd.position.x, gd.position.z, startX, startZ, goalX, goalZ) < 5.5 * 5.5) {
          nearDanger = true;
          break;
        }
      }
    }
    if (!nearDanger) {
      outWaypoints.push({ x: goalX, z: goalZ });
      return true;
    }
  }

  const rawStart = worldToCell(grid, startX, startZ);
  const rawGoal = worldToCell(grid, goalX, goalZ);
  const startCell = findNearestOpenCell(grid, rawStart.c, rawStart.r, 4);
  const goalCell = findNearestOpenCell(grid, rawGoal.c, rawGoal.r, 4);
  if (!startCell || !goalCell) return false;

  const totalCells = grid.cols * grid.rows;
  const startIdx = startCell.r * grid.cols + startCell.c;
  const goalIdx = goalCell.r * grid.cols + goalCell.c;

  if (startIdx === goalIdx) {
    outWaypoints.push({ x: cellCenterX(grid, goalCell.c), z: cellCenterZ(grid, goalCell.r) });
    return true;
  }

  _stampId += 1;
  if (_stampId >= 0xfffffffe) {
    _searchStamp.fill(0);
    _stampId = 1;
  }
  const stamp = _stampId;

  _searchStamp[startIdx] = stamp;
  _cameFrom[startIdx] = -1;
  _closed[startIdx] = 0;
  _inOpen[startIdx] = 1;
  _gScore[startIdx] = 0;
  _fScore[startIdx] = octileHeuristic(goalCell.c - startCell.c, goalCell.r - startCell.r);
  let heapSize = pushHeap(0, startIdx);

  let expanded = 0;
  const maxExpansions = 2200;
  let found = false;

  while (heapSize > 0 && expanded < maxExpansions) {
    const popped = popHeap(heapSize);
    const cur = popped.idx;
    heapSize = popped.nextSize;
    _inOpen[cur] = 0;

    if (cur === goalIdx) {
      found = true;
      break;
    }
    if (_closed[cur]) continue;
    _closed[cur] = 1;
    expanded++;

    const cc = cur % grid.cols;
    const cr = (cur / grid.cols) | 0;

    for (let d = 0; d < DIRS.length; d++) {
      const dc = DIRS[d][0];
      const dr = DIRS[d][1];
      const stepCost = DIRS[d][2];
      const nc = cc + dc;
      const nr = cr + dr;
      if (nc < 0 || nc >= grid.cols || nr < 0 || nr >= grid.rows) continue;

      const nIdx = nr * grid.cols + nc;
      if (grid.blocked[nIdx] === 1) continue;

      if (_searchStamp[nIdx] !== stamp) {
        _searchStamp[nIdx] = stamp;
        _gScore[nIdx] = 1e9;
        _fScore[nIdx] = 1e9;
        _cameFrom[nIdx] = -1;
        _closed[nIdx] = 0;
        _inOpen[nIdx] = 0;
      } else if (_closed[nIdx]) {
        continue;
      }

      // Prevent diagonal corner cutting through solid wall corners
      if (dc !== 0 && dr !== 0) {
        if (
          grid.blocked[cr * grid.cols + (cc + dc)] === 1 ||
          grid.blocked[(cr + dr) * grid.cols + cc] === 1
        ) {
          continue;
        }
      }

      let hazardPenalty = 0;
      if (grenadeDangers && grenadeDangers.length > 0) {
        const wx = cellCenterX(grid, nc);
        const wz = cellCenterZ(grid, nr);
        for (let g = 0; g < grenadeDangers.length; g++) {
          const gd = grenadeDangers[g];
          const gx = wx - gd.position.x;
          const gz = wz - gd.position.z;
          if (gx * gx + gz * gz < 36) {
            hazardPenalty = 14.0;
            break;
          }
        }
      }

      const tentativeG = _gScore[cur] + stepCost + hazardPenalty;
      if (tentativeG < _gScore[nIdx]) {
        _cameFrom[nIdx] = cur;
        _gScore[nIdx] = tentativeG;
        _fScore[nIdx] = tentativeG + octileHeuristic(goalCell.c - nc, goalCell.r - nr);
        if (!_inOpen[nIdx]) {
          heapSize = pushHeap(heapSize, nIdx);
          _inOpen[nIdx] = 1;
        }
      }
    }
  }

  if (!found) return false;

  // Reconstruct reversed raw cell chain
  let rawLen = 0;
  let trace = goalIdx;
  while (trace !== -1 && rawLen < _rawPathIndices.length) {
    _rawPathIndices[rawLen++] = trace;
    trace = _cameFrom[trace];
  }
  if (rawLen <= 1) {
    outWaypoints.push({ x: cellCenterX(grid, goalCell.c), z: cellCenterZ(grid, goalCell.r) });
    return true;
  }

  // Greedy string-pull waypoint smoothing so units walk natural diagonal lines around corners
  let anchorX = startX;
  let anchorZ = startZ;
  for (let i = rawLen - 2; i >= 0; i--) {
    const c = _rawPathIndices[i] % grid.cols;
    const r = Math.floor(_rawPathIndices[i] / grid.cols);
    const wx = cellCenterX(grid, c);
    const wz = cellCenterZ(grid, r);

    if (i === 0) {
      outWaypoints.push({ x: wx, z: wz });
      break;
    }

    const nextIdx = _rawPathIndices[i - 1];
    const nc = nextIdx % grid.cols;
    const nr = Math.floor(nextIdx / grid.cols);
    const nx = cellCenterX(grid, nc);
    const nz = cellCenterZ(grid, nr);

    let pullsNearDanger = false;
    if (grenadeDangers && grenadeDangers.length > 0) {
      for (const gd of grenadeDangers) {
        if (distToSegmentSq(gd.position.x, gd.position.z, anchorX, anchorZ, nx, nz) < 5.5 * 5.5) {
          pullsNearDanger = true;
          break;
        }
      }
    }

    if (pullsNearDanger || !isGridLineClear(grid, anchorX, anchorZ, nx, nz)) {
      outWaypoints.push({ x: wx, z: wz });
      anchorX = wx;
      anchorZ = wz;
    }
  }

  void outUnsafeFlag;
  return outWaypoints.length > 0;
}

export function isPathSafeFromGrenades(
  waypoints: readonly NavWaypoint[],
  grenadeDangers?: readonly GrenadeDangerZone[],
  startX?: number,
  startZ?: number
): boolean {
  if (!grenadeDangers || grenadeDangers.length === 0 || waypoints.length === 0) return true;
  let prevX = startX ?? waypoints[0].x;
  let prevZ = startZ ?? waypoints[0].z;
  for (const wp of waypoints) {
    for (const gd of grenadeDangers) {
      if (distToSegmentSq(gd.position.x, gd.position.z, prevX, prevZ, wp.x, wp.z) < 5.5 * 5.5) {
        return false;
      }
    }
    prevX = wp.x;
    prevZ = wp.z;
  }
  return true;
}
