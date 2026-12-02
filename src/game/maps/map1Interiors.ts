import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { AABB } from '../types';
import { MapDoorSpec } from './types';

export class ZoneBatcher {
  private buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();

  public addBox(
    mat: THREE.Material,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    rotX = 0,
    rotY = 0
  ) {
    const geo = new THREE.BoxGeometry(w, h, d);
    if (rotX !== 0) geo.rotateX(rotX);
    if (rotY !== 0) geo.rotateY(rotY);
    geo.translate(x, y, z);
    let list = this.buckets.get(mat);
    if (!list) {
      list = [];
      this.buckets.set(mat, list);
    }
    list.push(geo);
  }

  public addMatrixBox(
    mat: THREE.Material,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    euler: THREE.Euler
  ) {
    const geo = new THREE.BoxGeometry(w, h, d);
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(euler),
      new THREE.Vector3(1, 1, 1)
    );
    geo.applyMatrix4(m);
    let list = this.buckets.get(mat);
    if (!list) {
      list = [];
      this.buckets.set(mat, list);
    }
    list.push(geo);
  }

  public flush(
    parent: THREE.Group,
    raycastTargets: THREE.Object3D[],
    castShadow = true,
    receiveShadow = true,
    addToRaycast = true
  ) {
    for (const [mat, geos] of this.buckets.entries()) {
      if (geos.length === 0) continue;
      const merged = geos.length === 1 ? geos[0] : BufferGeometryUtils.mergeGeometries(geos, false);
      if (geos.length > 1) {
        for (const g of geos) g.dispose();
      }
      if (!merged) continue;
      merged.computeBoundingBox();
      merged.computeBoundingSphere();
      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = castShadow;
      mesh.receiveShadow = receiveShadow;
      parent.add(mesh);
      if (addToRaycast) {
        raycastTargets.push(mesh);
      }
    }
    this.buckets.clear();
  }
}

export interface InteriorMaterialSet {
  concrete: THREE.Material;
  concreteDark: THREE.Material;
  darkMetal: THREE.Material;
  steel: THREE.Material;
  wood: THREE.Material;
  plasterWarm: THREE.Material;
  shopBrick: THREE.Material;
  clothBed: THREE.Material;
  clinicWhite: THREE.Material;
  clinicRed: THREE.Material;
  windowGlass: THREE.Material;
  doorSteel: THREE.Material;
  doorWood: THREE.Material;
  doorShop: THREE.Material;
  doorClinic: THREE.Material;
  doorHandle: THREE.Material;
}

export interface MapDoorRuntime {
  id: string;
  label: string;
  buildingId: string;
  hingeX: number;
  hingeY: number;
  hingeZ: number;
  width: number;
  height: number;
  axis: 'x' | 'z';
  swingDir: 1 | -1;
  openByDefault: boolean;
  pivot: THREE.Group;
  mesh: THREE.Mesh;
  collider: AABB;
  closedBounds: { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number };
  openBounds: { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number };
  triggerPos: { x: number; y: number; z: number };
  closedYaw: number;
  openYaw: number;
  isOpen: boolean;
  animProgress: number;
}

export type AddSolidFn = (
  batch: ZoneBatcher,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  mat: THREE.Material,
  addCollider?: boolean,
  tag?: string
) => void;

export type AddColliderFn = (
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  minZ: number,
  maxZ: number,
  tag?: string
) => AABB;

export function createInteriorMaterials(crateWoodTex: THREE.Texture): InteriorMaterialSet {
  const glass = new THREE.MeshStandardMaterial({
    color: 0x93c5fd,
    roughness: 0.14,
    metalness: 0.45,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const concrete = new THREE.MeshStandardMaterial({ color: 0x767c72, roughness: 0.88, metalness: 0.05 });
  const concreteDark = new THREE.MeshStandardMaterial({ color: 0x454942, roughness: 0.9, metalness: 0.08 });
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x2a2f30, roughness: 0.55, metalness: 0.6 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x4d565e, roughness: 0.52, metalness: 0.58 });
  const wood = new THREE.MeshStandardMaterial({ map: crateWoodTex, color: 0x9f7e58, roughness: 0.78, metalness: 0.04 });
  const plasterWarm = new THREE.MeshStandardMaterial({ color: 0xb7aa92, roughness: 0.84, metalness: 0.04 });
  const shopBrick = new THREE.MeshStandardMaterial({ color: 0x8b604e, roughness: 0.86, metalness: 0.05 });
  const clothBed = new THREE.MeshStandardMaterial({ color: 0x3f4e3c, roughness: 0.92, metalness: 0.02 });
  const clinicWhite = new THREE.MeshStandardMaterial({ color: 0xe6efe9, roughness: 0.55, metalness: 0.06 });
  const clinicRed = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0x991b1b, emissiveIntensity: 0.35, roughness: 0.35 });

  const doorSteel = new THREE.MeshStandardMaterial({ color: 0x3b4854, roughness: 0.48, metalness: 0.55 });
  const doorWood = new THREE.MeshStandardMaterial({ map: crateWoodTex, color: 0x8a623c, roughness: 0.72, metalness: 0.06 });
  const doorShop = new THREE.MeshStandardMaterial({ color: 0x25404b, roughness: 0.46, metalness: 0.42 });
  const doorClinic = new THREE.MeshStandardMaterial({ color: 0xcbe4d8, roughness: 0.48, metalness: 0.14 });
  const doorHandle = new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.3, metalness: 0.75 });

  return {
    concrete,
    concreteDark,
    darkMetal,
    steel,
    wood,
    plasterWarm,
    shopBrick,
    clothBed,
    clinicWhite,
    clinicRed,
    windowGlass: glass,
    doorSteel,
    doorWood,
    doorShop,
    doorClinic,
    doorHandle,
  };
}

export function createMapDoor(
  spec: MapDoorSpec,
  parent: THREE.Group,
  colliders: AABB[],
  raycastTargets: THREE.Object3D[],
  mats: InteriorMaterialSet
): MapDoorRuntime {
  const halfT = Math.max(0.1, spec.thickness * 0.55);
  const pad = 0.04;

  const closedBounds =
    spec.axis === 'x'
      ? {
          minX: spec.hingeX - pad,
          maxX: spec.hingeX + spec.width + pad,
          minY: spec.hingeY,
          maxY: spec.hingeY + spec.height,
          minZ: spec.hingeZ - halfT,
          maxZ: spec.hingeZ + halfT,
        }
      : {
          minX: spec.hingeX - halfT,
          maxX: spec.hingeX + halfT,
          minY: spec.hingeY,
          maxY: spec.hingeY + spec.height,
          minZ: spec.hingeZ - pad,
          maxZ: spec.hingeZ + spec.width + pad,
        };

  const openBounds =
    spec.axis === 'x'
      ? {
          minX: spec.hingeX - halfT,
          maxX: spec.hingeX + halfT,
          minY: spec.hingeY,
          maxY: spec.hingeY + spec.height,
          minZ: spec.swingDir > 0 ? spec.hingeZ - spec.width : spec.hingeZ,
          maxZ: spec.swingDir > 0 ? spec.hingeZ : spec.hingeZ + spec.width,
        }
      : {
          minX: spec.swingDir > 0 ? spec.hingeX : spec.hingeX - spec.width,
          maxX: spec.swingDir > 0 ? spec.hingeX + spec.width : spec.hingeX,
          minY: spec.hingeY,
          maxY: spec.hingeY + spec.height,
          minZ: spec.hingeZ - halfT,
          maxZ: spec.hingeZ + halfT,
        };

  const matLeaf =
    spec.style === 'clinic'
      ? mats.doorClinic
      : spec.style === 'shop'
        ? mats.doorShop
        : spec.style === 'wood'
          ? mats.doorWood
          : mats.doorSteel;

  const pivot = new THREE.Group();
  pivot.name = `door_pivot_${spec.id}`;
  pivot.position.set(spec.hingeX, spec.hingeY, spec.hingeZ);

  const leafGeo =
    spec.axis === 'x'
      ? new THREE.BoxGeometry(spec.width, spec.height, spec.thickness)
      : new THREE.BoxGeometry(spec.thickness, spec.height, spec.width);

  const mesh = new THREE.Mesh(leafGeo, matLeaf);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  if (spec.axis === 'x') {
    mesh.position.set(spec.width / 2, spec.height / 2, 0);
  } else {
    mesh.position.set(0, spec.height / 2, spec.width / 2);
  }
  mesh.userData.doorId = spec.id;
  mesh.userData.surfaceType = spec.style === 'wood' ? 'wood' : 'metal';
  pivot.add(mesh);

  // Brass / metallic latch handle bar on both faces so doors read unmistakably as interactive
  const handleGeo =
    spec.axis === 'x'
      ? new THREE.BoxGeometry(0.24, 0.08, spec.thickness + 0.08)
      : new THREE.BoxGeometry(spec.thickness + 0.08, 0.08, 0.24);
  const handle = new THREE.Mesh(handleGeo, mats.doorHandle);
  if (spec.axis === 'x') {
    handle.position.set(spec.width * 0.82, 1.06, 0);
  } else {
    handle.position.set(0, 1.06, spec.width * 0.82);
  }
  pivot.add(handle);

  // Subtle top accent bar / clinic cross indicator
  if (spec.style === 'clinic') {
    const plusBar = new THREE.Mesh(
      spec.axis === 'x'
        ? new THREE.BoxGeometry(0.55, 0.16, spec.thickness + 0.03)
        : new THREE.BoxGeometry(spec.thickness + 0.03, 0.16, 0.55),
      mats.clinicRed
    );
    plusBar.position.set(
      spec.axis === 'x' ? spec.width * 0.5 : 0,
      spec.height * 0.66,
      spec.axis === 'x' ? 0 : spec.width * 0.5
    );
    pivot.add(plusBar);
  } else if (spec.style === 'shop') {
    const windowStrip = new THREE.Mesh(
      spec.axis === 'x'
        ? new THREE.BoxGeometry(spec.width * 0.56, 0.62, spec.thickness + 0.02)
        : new THREE.BoxGeometry(spec.thickness + 0.02, 0.62, spec.width * 0.56),
      mats.windowGlass
    );
    windowStrip.position.set(
      spec.axis === 'x' ? spec.width * 0.5 : 0,
      spec.height * 0.68,
      spec.axis === 'x' ? 0 : spec.width * 0.5
    );
    pivot.add(windowStrip);
  }

  parent.add(pivot);
  raycastTargets.push(mesh);

  const openByDefault = Boolean(spec.openByDefault);
  const initialBounds = openByDefault ? openBounds : closedBounds;
  const collider: AABB = {
    minX: initialBounds.minX,
    maxX: initialBounds.maxX,
    minY: initialBounds.minY,
    maxY: initialBounds.maxY,
    minZ: initialBounds.minZ,
    maxZ: initialBounds.maxZ,
    tag: 'door',
  };
  colliders.push(collider);

  const closedYaw = 0;
  const openYaw = spec.swingDir * (Math.PI * 0.48);
  const triggerPos =
    spec.axis === 'x'
      ? { x: spec.hingeX + spec.width * 0.5, y: spec.hingeY, z: spec.hingeZ }
      : { x: spec.hingeX, y: spec.hingeY, z: spec.hingeZ + spec.width * 0.5 };

  const runtime: MapDoorRuntime = {
    id: spec.id,
    label: spec.label,
    buildingId: spec.buildingId,
    hingeX: spec.hingeX,
    hingeY: spec.hingeY,
    hingeZ: spec.hingeZ,
    width: spec.width,
    height: spec.height,
    axis: spec.axis,
    swingDir: spec.swingDir,
    openByDefault,
    pivot,
    mesh,
    collider,
    closedBounds,
    openBounds,
    triggerPos,
    closedYaw,
    openYaw,
    isOpen: openByDefault,
    animProgress: openByDefault ? 1 : 0,
  };

  pivot.rotation.y = openByDefault ? openYaw : closedYaw;
  return runtime;
}

export function setDoorOpenState(door: MapDoorRuntime, open: boolean, snapImmediate = false) {
  door.isOpen = open;
  if (snapImmediate) {
    door.animProgress = open ? 1 : 0;
    door.pivot.rotation.y = THREE.MathUtils.lerp(door.closedYaw, door.openYaw, door.animProgress);
  }
  const active = door.isOpen ? door.openBounds : door.closedBounds;
  door.collider.minX = active.minX;
  door.collider.maxX = active.maxX;
  door.collider.minY = active.minY;
  door.collider.maxY = active.maxY;
  door.collider.minZ = active.minZ;
  door.collider.maxZ = active.maxZ;
}

export function updateDoorAnimation(door: MapDoorRuntime, delta: number) {
  const target = door.isOpen ? 1 : 0;
  if (Math.abs(door.animProgress - target) <= 0.002) {
    if (door.animProgress !== target) {
      door.animProgress = target;
      door.pivot.rotation.y = THREE.MathUtils.lerp(door.closedYaw, door.openYaw, target);
    }
    return;
  }
  const alpha = 1 - Math.exp(-12 * delta);
  door.animProgress = THREE.MathUtils.lerp(door.animProgress, target, alpha);
  door.pivot.rotation.y = THREE.MathUtils.lerp(door.closedYaw, door.openYaw, door.animProgress);
}

/**
 * Builds an exterior or interior wall segment with open tactical windows (sill + lintel + piers)
 * and optional translucent non-blocking glass panes added to `glassBatch` (NOT to raycastTargets).
 */
export function addWindowedWall(
  batch: ZoneBatcher,
  glassBatch: ZoneBatcher,
  addSolid: AddSolidFn,
  axis: 'x' | 'z',
  cx: number,
  y0: number,
  cz: number,
  length: number,
  height: number,
  thickness: number,
  matWall: THREE.Material,
  matGlass: THREE.Material,
  windowCentersOffset: number[],
  windowWidth: number,
  sillH = 1.05,
  windowH = 1.35,
  tag = 'wall'
) {
  const lintelH = Math.max(0.35, height - sillH - windowH);
  const wTopY = y0 + sillH + windowH;
  const start = -length / 2;
  const sortedOffsets = [...windowCentersOffset].sort((a, b) => a - b);

  // Lower sill & upper lintel spanning the full wall
  if (axis === 'x') {
    addSolid(batch, length, sillH, thickness, cx, y0 + sillH / 2, cz, matWall, true, tag);
    addSolid(batch, length, lintelH, thickness, cx, wTopY + lintelH / 2, cz, matWall, true, tag);
  } else {
    addSolid(batch, thickness, sillH, length, cx, y0 + sillH / 2, cz, matWall, true, tag);
    addSolid(batch, thickness, lintelH, length, cx, wTopY + lintelH / 2, cz, matWall, true, tag);
  }

  let cursor = start;
  for (const off of sortedOffsets) {
    const winMin = Math.max(start, off - windowWidth / 2);
    const winMax = Math.min(-start, off + windowWidth / 2);
    const pierLen = winMin - cursor;
    if (pierLen > 0.08) {
      const pierMid = (cursor + winMin) / 2;
      if (axis === 'x') {
        addSolid(batch, pierLen, windowH, thickness, cx + pierMid, y0 + sillH + windowH / 2, cz, matWall, true, tag);
      } else {
        addSolid(batch, thickness, windowH, pierLen, cx, y0 + sillH + windowH / 2, cz + pierMid, matWall, true, tag);
      }
    }
    const actualWinW = winMax - winMin;
    if (actualWinW > 0.2) {
      const winMid = (winMin + winMax) / 2;
      if (axis === 'x') {
        glassBatch.addBox(matGlass, actualWinW, windowH, 0.04, cx + winMid, y0 + sillH + windowH / 2, cz);
      } else {
        glassBatch.addBox(matGlass, 0.04, windowH, actualWinW, cx, y0 + sillH + windowH / 2, cz + winMid);
      }
    }
    cursor = winMax;
  }

  const endPier = -start - cursor;
  if (endPier > 0.08) {
    const pierMid = (cursor + -start) / 2;
    if (axis === 'x') {
      addSolid(batch, endPier, windowH, thickness, cx + pierMid, y0 + sillH + windowH / 2, cz, matWall, true, tag);
    } else {
      addSolid(batch, thickness, windowH, endPier, cx, y0 + sillH + windowH / 2, cz + pierMid, matWall, true, tag);
    }
  }
}

/**
 * Builds a wall along `axis` with an exact doorway opening `[doorMin .. doorMax]` in world coordinates.
 */
export function addDoorwayWall(
  batch: ZoneBatcher,
  addSolid: AddSolidFn,
  axis: 'x' | 'z',
  fixedCoord: number,
  y0: number,
  wallMin: number,
  wallMax: number,
  doorMin: number,
  doorMax: number,
  wallH: number,
  doorH: number,
  thickness: number,
  matWall: THREE.Material,
  tag = 'wall'
) {
  const seg1Len = doorMin - wallMin;
  if (seg1Len > 0.08) {
    const c1 = (wallMin + doorMin) / 2;
    if (axis === 'x') {
      addSolid(batch, seg1Len, wallH, thickness, c1, y0 + wallH / 2, fixedCoord, matWall, true, tag);
    } else {
      addSolid(batch, thickness, wallH, seg1Len, fixedCoord, y0 + wallH / 2, c1, matWall, true, tag);
    }
  }

  const seg2Len = wallMax - doorMax;
  if (seg2Len > 0.08) {
    const c2 = (doorMax + wallMax) / 2;
    if (axis === 'x') {
      addSolid(batch, seg2Len, wallH, thickness, c2, y0 + wallH / 2, fixedCoord, matWall, true, tag);
    } else {
      addSolid(batch, thickness, wallH, seg2Len, fixedCoord, y0 + wallH / 2, c2, matWall, true, tag);
    }
  }

  const lintelH = wallH - doorH;
  const doorW = doorMax - doorMin;
  if (lintelH > 0.08 && doorW > 0.1) {
    const dc = (doorMin + doorMax) / 2;
    if (axis === 'x') {
      addSolid(batch, doorW, lintelH, thickness, dc, y0 + doorH + lintelH / 2, fixedCoord, matWall, true, tag);
    } else {
      addSolid(batch, thickness, lintelH, doorW, fixedCoord, y0 + doorH + lintelH / 2, dc, matWall, true, tag);
    }
  }
}

export function addBedProp(
  batch: ZoneBatcher,
  addSolid: AddSolidFn,
  x: number,
  y: number,
  z: number,
  alongZ: boolean,
  mats: InteriorMaterialSet
) {
  const w = alongZ ? 1.15 : 2.15;
  const d = alongZ ? 2.15 : 1.15;
  addSolid(batch, w, 0.36, d, x, y + 0.18, z, mats.darkMetal, true, 'bunk');
  batch.addBox(mats.clothBed, w - 0.08, 0.18, d - 0.08, x, y + 0.45, z);
  const px = alongZ ? x : x - 0.72;
  const pz = alongZ ? z - 0.72 : z;
  batch.addBox(mats.clinicWhite, alongZ ? 0.8 : 0.45, 0.12, alongZ ? 0.45 : 0.8, px, y + 0.58, pz);
}

export function addDeskConsoleProp(
  batch: ZoneBatcher,
  addSolid: AddSolidFn,
  x: number,
  y: number,
  z: number,
  w: number,
  d: number,
  mats: InteriorMaterialSet
) {
  addSolid(batch, w, 0.82, d, x, y + 0.41, z, mats.wood, true, 'hq_table');
  batch.addBox(mats.darkMetal, Math.min(0.65, w * 0.4), 0.36, 0.08, x, y + 1.0, z - d * 0.2);
}

export function addShopCounterProp(
  batch: ZoneBatcher,
  addSolid: AddSolidFn,
  x: number,
  y: number,
  z: number,
  w: number,
  d: number,
  mats: InteriorMaterialSet
) {
  addSolid(batch, w, 1.04, d, x, y + 0.52, z, mats.wood, true, 'cover');
  batch.addBox(mats.concreteDark, w + 0.08, 0.08, d + 0.08, x, y + 1.06, z);
}

export function addStorageShelfProp(
  batch: ZoneBatcher,
  addSolid: AddSolidFn,
  x: number,
  y: number,
  z: number,
  w: number,
  d: number,
  mats: InteriorMaterialSet
) {
  addSolid(batch, w, 2.05, d, x, y + 1.025, z, mats.steel, true, 'crate');
  batch.addBox(mats.wood, w - 0.12, 0.08, d - 0.08, x, y + 0.72, z);
  batch.addBox(mats.wood, w - 0.12, 0.08, d - 0.08, x, y + 1.44, z);
}

export function addLockerCabinetProp(
  batch: ZoneBatcher,
  addSolid: AddSolidFn,
  x: number,
  y: number,
  z: number,
  w: number,
  d: number,
  mats: InteriorMaterialSet
) {
  addSolid(batch, w, 1.95, d, x, y + 0.975, z, mats.darkMetal, true, 'cover');
}

export function addMedicalExamBedProp(
  batch: ZoneBatcher,
  addSolid: AddSolidFn,
  x: number,
  y: number,
  z: number,
  alongZ: boolean,
  mats: InteriorMaterialSet
) {
  const w = alongZ ? 1.05 : 2.05;
  const d = alongZ ? 2.05 : 1.05;
  addSolid(batch, w, 0.62, d, x, y + 0.31, z, mats.clinicWhite, true, 'cover');
  batch.addBox(mats.clinicRed, w * 0.65, 0.08, d * 0.65, x, y + 0.65, z);
}
