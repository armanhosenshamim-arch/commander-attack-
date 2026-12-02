import * as THREE from 'three';
import type { AttachmentId } from './attachments';
import { buildGrenadeMesh, GRENADES } from './grenades';
import {
  computeEnemyDeathLootSpecs,
  getLootConfigForMap,
  hashLootSeed,
  MAP1_LOOT_CONFIG,
  type LootCategory,
  type PickupDropSpec,
  type PickupKind,
  type SpecialItemId,
} from './lootConfig';
import { buildWeaponMesh } from './soldierModel';
import { EnemyArchetype, GrenadeType, WeaponId, WEAPONS } from './types';

export type {
  LootCategory,
  PickupDropSpec,
  PickupKind,
  SpecialItemId,
};
export {
  computeEnemyDeathLootSpecs,
  getLootConfigForMap,
  hashLootSeed,
  MAP1_LOOT_CONFIG,
};

export interface WorldPickup {
  id: string;
  kind: PickupKind;
  category: LootCategory;
  weaponId: WeaponId;
  grenadeType: GrenadeType;
  specialId?: SpecialItemId;
  attachmentId?: AttachmentId;
  amount: number;
  attachments: AttachmentId[];
  isStaticWorldSpawn: boolean;
  spawnedAt: number;
  position: THREE.Vector3;
  baseY: number;
  root: THREE.Group;
  modelGroup: THREE.Group;
  ringMesh: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  collected: boolean;
}

export const MAX_ACTIVE_DYNAMIC_PICKUPS = 36;

const AMMO_COLOR_BY_WEAPON: Record<WeaponId, number> = {
  pistol: 0x3b82f6, // blue 9mm box
  smg: 0xf59e0b,    // amber PDW box
  carbine: 0x4d7c3f, // olive drab 5.56 crate
  shotgun: 0xdc2626, // red 12-gauge shell box
  dmr: 0xa855f7,    // purple match 7.62 case
};

const ARMOR_PICKUP_COLOR = 0x38bdf8;
const MEDKIT_PICKUP_COLOR = 0x34d399;
const HEALTH_PLUS_COLOR = 0x22c55e;
const SPECIAL_THERMAL_COLOR = 0x06b6d4;
const SPECIAL_ATTACHMENT_COLOR = 0xc084fc;

/**
 * Deliberate Map 1 starting spawns ONLY (Health Room PLUS '+' item & designated Tower Sniper Rifles).
 */
export const PICKUP_SPAWN_TABLE: PickupDropSpec[] = MAP1_LOOT_CONFIG.worldSpawns;

// Shared geometries & materials for pooled, mobile-friendly pickup rendering
const SHARED_RESOURCES = new Set<THREE.BufferGeometry | THREE.Material>();

function regShared<T extends THREE.BufferGeometry | THREE.Material>(res: T): T {
  SHARED_RESOURCES.add(res);
  return res;
}

let sharedPool: {
  ringLarge: THREE.RingGeometry;
  ringSmall: THREE.RingGeometry;
  ammoCan: THREE.BoxGeometry;
  ammoLid: THREE.BoxGeometry;
  ammoStripe: THREE.BoxGeometry;
  ammoLatch: THREE.BoxGeometry;
  ammoBaseMat: THREE.MeshStandardMaterial;
  ammoLatchMat: THREE.MeshStandardMaterial;
  ammoStripeMats: Record<WeaponId, THREE.MeshStandardMaterial>;
  armorBody: THREE.BoxGeometry;
  armorPlate: THREE.BoxGeometry;
  armorStrap: THREE.BoxGeometry;
  armorCarrierMat: THREE.MeshStandardMaterial;
  armorPlateMat: THREE.MeshStandardMaterial;
  armorStrapMat: THREE.MeshStandardMaterial;
  medBody: THREE.BoxGeometry;
  medHandle: THREE.BoxGeometry;
  medCrossH: THREE.BoxGeometry;
  medCrossV: THREE.BoxGeometry;
  medLatch: THREE.BoxGeometry;
  medCaseMat: THREE.MeshStandardMaterial;
  medTrimMat: THREE.MeshStandardMaterial;
  medCrossMat: THREE.MeshStandardMaterial;
  plusBase: THREE.CylinderGeometry;
  plusPod: THREE.BoxGeometry;
  plusBarH: THREE.BoxGeometry;
  plusBarV: THREE.BoxGeometry;
  plusPodMat: THREE.MeshStandardMaterial;
  plusGlowMat: THREE.MeshStandardMaterial;
  pouchTray: THREE.BoxGeometry;
  pouchMat: THREE.MeshStandardMaterial;
  specialCellBody: THREE.CylinderGeometry;
  specialCellCap: THREE.CylinderGeometry;
  specialCellBand: THREE.CylinderGeometry;
  specialCaseBody: THREE.BoxGeometry;
  specialCaseRail: THREE.BoxGeometry;
  specialThermalMat: THREE.MeshStandardMaterial;
  specialDarkMat: THREE.MeshStandardMaterial;
  specialAttachmentMat: THREE.MeshStandardMaterial;
} | null = null;

function getSharedPool() {
  if (sharedPool) return sharedPool;

  sharedPool = {
    ringLarge: regShared(new THREE.RingGeometry(0.42, 0.52, 20)),
    ringSmall: regShared(new THREE.RingGeometry(0.32, 0.40, 16)),
    ammoCan: regShared(new THREE.BoxGeometry(0.38, 0.22, 0.22)),
    ammoLid: regShared(new THREE.BoxGeometry(0.40, 0.04, 0.24)),
    ammoStripe: regShared(new THREE.BoxGeometry(0.39, 0.05, 0.23)),
    ammoLatch: regShared(new THREE.BoxGeometry(0.06, 0.06, 0.25)),
    ammoBaseMat: regShared(new THREE.MeshStandardMaterial({ color: 0x2b3328, roughness: 0.68, metalness: 0.25 })),
    ammoLatchMat: regShared(new THREE.MeshStandardMaterial({ color: 0xb0a27a, roughness: 0.4, metalness: 0.72 })),
    ammoStripeMats: {
      pistol: regShared(new THREE.MeshStandardMaterial({ color: AMMO_COLOR_BY_WEAPON.pistol, roughness: 0.45, metalness: 0.2 })),
      smg: regShared(new THREE.MeshStandardMaterial({ color: AMMO_COLOR_BY_WEAPON.smg, roughness: 0.45, metalness: 0.2 })),
      carbine: regShared(new THREE.MeshStandardMaterial({ color: AMMO_COLOR_BY_WEAPON.carbine, roughness: 0.45, metalness: 0.2 })),
      shotgun: regShared(new THREE.MeshStandardMaterial({ color: AMMO_COLOR_BY_WEAPON.shotgun, roughness: 0.45, metalness: 0.2 })),
      dmr: regShared(new THREE.MeshStandardMaterial({ color: AMMO_COLOR_BY_WEAPON.dmr, roughness: 0.45, metalness: 0.2 })),
    },
    armorBody: regShared(new THREE.BoxGeometry(0.42, 0.46, 0.22)),
    armorPlate: regShared(new THREE.BoxGeometry(0.30, 0.32, 0.04)),
    armorStrap: regShared(new THREE.BoxGeometry(0.09, 0.10, 0.18)),
    armorCarrierMat: regShared(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.52, metalness: 0.35 })),
    armorPlateMat: regShared(new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.35, metalness: 0.55 })),
    armorStrapMat: regShared(new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.72, metalness: 0.2 })),
    medBody: regShared(new THREE.BoxGeometry(0.42, 0.16, 0.30)),
    medHandle: regShared(new THREE.BoxGeometry(0.16, 0.04, 0.05)),
    medCrossH: regShared(new THREE.BoxGeometry(0.18, 0.02, 0.055)),
    medCrossV: regShared(new THREE.BoxGeometry(0.055, 0.02, 0.18)),
    medLatch: regShared(new THREE.BoxGeometry(0.06, 0.06, 0.03)),
    medCaseMat: regShared(new THREE.MeshStandardMaterial({ color: 0xe5e7eb, roughness: 0.42, metalness: 0.15 })),
    medTrimMat: regShared(new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.65, metalness: 0.25 })),
    medCrossMat: regShared(new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.35, metalness: 0.1 })),
    plusBase: regShared(new THREE.CylinderGeometry(0.34, 0.38, 0.10, 14)),
    plusPod: regShared(new THREE.BoxGeometry(0.50, 0.24, 0.38)),
    plusBarH: regShared(new THREE.BoxGeometry(0.28, 0.045, 0.09)),
    plusBarV: regShared(new THREE.BoxGeometry(0.09, 0.045, 0.28)),
    plusPodMat: regShared(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.32, metalness: 0.12 })),
    plusGlowMat: regShared(new THREE.MeshStandardMaterial({
      color: 0x22c55e,
      emissive: 0x16a34a,
      emissiveIntensity: 0.65,
      roughness: 0.3,
    })),
    pouchTray: regShared(new THREE.BoxGeometry(0.32, 0.08, 0.24)),
    pouchMat: regShared(new THREE.MeshStandardMaterial({ color: 0x262925, roughness: 0.72, metalness: 0.18 })),
    specialCellBody: regShared(new THREE.CylinderGeometry(0.11, 0.11, 0.34, 12)),
    specialCellCap: regShared(new THREE.CylinderGeometry(0.12, 0.12, 0.05, 12)),
    specialCellBand: regShared(new THREE.CylinderGeometry(0.116, 0.116, 0.14, 12)),
    specialCaseBody: regShared(new THREE.BoxGeometry(0.38, 0.15, 0.26)),
    specialCaseRail: regShared(new THREE.BoxGeometry(0.28, 0.05, 0.12)),
    specialThermalMat: regShared(new THREE.MeshStandardMaterial({
      color: 0x06b6d4,
      emissive: 0x0891b2,
      emissiveIntensity: 0.55,
      roughness: 0.28,
    })),
    specialDarkMat: regShared(new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.5, metalness: 0.65 })),
    specialAttachmentMat: regShared(new THREE.MeshStandardMaterial({
      color: 0xc084fc,
      emissive: 0x7e22ce,
      emissiveIntensity: 0.35,
      roughness: 0.35,
      metalness: 0.5,
    })),
  };

  return sharedPool;
}

function buildAmmoBoxMesh(weaponId: WeaponId): THREE.Group {
  const s = getSharedPool();
  const group = new THREE.Group();

  const can = new THREE.Mesh(s.ammoCan, s.ammoBaseMat);
  can.position.y = 0.11;
  group.add(can);

  const lid = new THREE.Mesh(s.ammoLid, s.ammoBaseMat);
  lid.position.y = 0.23;
  group.add(lid);

  const stripe = new THREE.Mesh(s.ammoStripe, s.ammoStripeMats[weaponId]);
  stripe.position.y = 0.14;
  group.add(stripe);

  const latch = new THREE.Mesh(s.ammoLatch, s.ammoLatchMat);
  latch.position.y = 0.21;
  group.add(latch);

  return group;
}

function buildArmorPickupMesh(): THREE.Group {
  const s = getSharedPool();
  const group = new THREE.Group();

  const vestBody = new THREE.Mesh(s.armorBody, s.armorCarrierMat);
  vestBody.position.y = 0.26;
  group.add(vestBody);

  const plateFront = new THREE.Mesh(s.armorPlate, s.armorPlateMat);
  plateFront.position.set(0, 0.28, 0.12);
  group.add(plateFront);

  const plateBack = new THREE.Mesh(s.armorPlate, s.armorPlateMat);
  plateBack.position.set(0, 0.28, -0.12);
  group.add(plateBack);

  const strapL = new THREE.Mesh(s.armorStrap, s.armorStrapMat);
  strapL.position.set(-0.14, 0.52, 0);
  group.add(strapL);

  const strapR = new THREE.Mesh(s.armorStrap, s.armorStrapMat);
  strapR.position.set(0.14, 0.52, 0);
  group.add(strapR);

  return group;
}

function buildMedkitPickupMesh(): THREE.Group {
  const s = getSharedPool();
  const group = new THREE.Group();

  const body = new THREE.Mesh(s.medBody, s.medCaseMat);
  body.position.y = 0.12;
  group.add(body);

  const handle = new THREE.Mesh(s.medHandle, s.medTrimMat);
  handle.position.set(0, 0.12, 0.17);
  group.add(handle);

  const crossTopH = new THREE.Mesh(s.medCrossH, s.medCrossMat);
  crossTopH.position.set(0, 0.205, 0);
  group.add(crossTopH);

  const crossTopV = new THREE.Mesh(s.medCrossV, s.medCrossMat);
  crossTopV.position.set(0, 0.205, 0);
  group.add(crossTopV);

  const latchL = new THREE.Mesh(s.medLatch, s.medTrimMat);
  latchL.position.set(-0.12, 0.15, -0.155);
  group.add(latchL);

  const latchR = new THREE.Mesh(s.medLatch, s.medTrimMat);
  latchR.position.set(0.12, 0.15, -0.155);
  group.add(latchR);

  return group;
}

function buildHealthPlusPickupMesh(): THREE.Group {
  const s = getSharedPool();
  const group = new THREE.Group();

  const pedestal = new THREE.Mesh(s.plusBase, s.armorCarrierMat);
  pedestal.position.y = 0.05;
  group.add(pedestal);

  const pod = new THREE.Mesh(s.plusPod, s.plusPodMat);
  pod.position.y = 0.22;
  group.add(pod);

  const crossH = new THREE.Mesh(s.plusBarH, s.plusGlowMat);
  crossH.position.set(0, 0.355, 0);
  group.add(crossH);

  const crossV = new THREE.Mesh(s.plusBarV, s.plusGlowMat);
  crossV.position.set(0, 0.355, 0);
  group.add(crossV);

  return group;
}

function buildSpecialPickupMesh(specialId: SpecialItemId): THREE.Group {
  const s = getSharedPool();
  const group = new THREE.Group();

  if (specialId === 'thermal_cell') {
    const body = new THREE.Mesh(s.specialCellBody, s.specialDarkMat);
    body.position.y = 0.20;
    group.add(body);

    const band = new THREE.Mesh(s.specialCellBand, s.specialThermalMat);
    band.position.y = 0.20;
    group.add(band);

    const capTop = new THREE.Mesh(s.specialCellCap, s.specialDarkMat);
    capTop.position.y = 0.38;
    group.add(capTop);

    const capBot = new THREE.Mesh(s.specialCellCap, s.specialDarkMat);
    capBot.position.y = 0.03;
    group.add(capBot);
  } else {
    const caseBody = new THREE.Mesh(s.specialCaseBody, s.specialDarkMat);
    caseBody.position.y = 0.09;
    group.add(caseBody);

    const rail = new THREE.Mesh(s.specialCaseRail, s.specialAttachmentMat);
    rail.position.y = 0.185;
    group.add(rail);
  }

  return group;
}

function buildGrenadePickupMesh(type: GrenadeType): THREE.Group {
  const s = getSharedPool();
  const group = new THREE.Group();

  const baseTray = new THREE.Mesh(s.pouchTray, s.pouchMat);
  baseTray.position.y = 0.04;
  group.add(baseTray);

  const g1 = buildGrenadeMesh(type);
  g1.scale.setScalar(1.65);
  g1.position.set(0, 0.20, 0);
  g1.rotation.set(0.18, 0.4, -0.14);
  group.add(g1);

  return group;
}

let pickupSpawnSeqCounter = 0;

export function createWorldPickupFromSpec(
  scene: THREE.Scene,
  def: PickupDropSpec,
  groundHeightAt?: (x: number, z: number) => number
): WorldPickup {
  const s = getSharedPool();
  const weaponId: WeaponId = def.weaponId ?? 'carbine';
  const grenadeType: GrenadeType = def.grenadeType ?? 'frag';
  const specialId: SpecialItemId = def.specialId ?? 'thermal_cell';
  const baseY =
    Number.isFinite(def.y) ? def.y : groundHeightAt ? groundHeightAt(def.x, def.z) : 0;

  const root = new THREE.Group();
  root.position.set(def.x, baseY, def.z);

  const isLargeRing = def.kind !== 'ammo';
  const ringGeo = isLargeRing ? s.ringLarge : s.ringSmall;
  const ringColor =
    def.kind === 'weapon'
      ? 0xfbbf24
      : def.kind === 'armor'
        ? ARMOR_PICKUP_COLOR
        : def.kind === 'health_plus'
          ? HEALTH_PLUS_COLOR
          : def.kind === 'medkit'
            ? MEDKIT_PICKUP_COLOR
            : def.kind === 'special'
              ? specialId === 'thermal_cell'
                ? SPECIAL_THERMAL_COLOR
                : SPECIAL_ATTACHMENT_COLOR
              : def.kind === 'grenade'
                ? GRENADES[grenadeType].accentColor
                : AMMO_COLOR_BY_WEAPON[weaponId];

  const ringMat = new THREE.MeshBasicMaterial({
    color: ringColor,
    transparent: true,
    opacity: isLargeRing ? 0.58 : 0.46,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const ringMesh = new THREE.Mesh(ringGeo, ringMat);
  ringMesh.rotation.x = -Math.PI / 2;
  ringMesh.position.y = 0.045;
  ringMesh.userData.ignoreThermal = true;
  root.add(ringMesh);

  const modelGroup = new THREE.Group();
  if (def.kind === 'weapon') {
    const built = buildWeaponMesh(weaponId);
    built.group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        obj.castShadow = false;
        obj.receiveShadow = false;
      }
    });
    built.group.scale.setScalar(1.32);
    built.group.rotation.set(0.18, Math.PI / 2, 0.28);
    modelGroup.position.y = 0.44;
    modelGroup.add(built.group);
  } else if (def.kind === 'armor') {
    modelGroup.position.y = 0.14;
    modelGroup.add(buildArmorPickupMesh());
  } else if (def.kind === 'health_plus') {
    modelGroup.position.y = 0.16;
    modelGroup.add(buildHealthPlusPickupMesh());
  } else if (def.kind === 'medkit') {
    modelGroup.position.y = 0.14;
    modelGroup.add(buildMedkitPickupMesh());
  } else if (def.kind === 'special') {
    modelGroup.position.y = 0.14;
    modelGroup.add(buildSpecialPickupMesh(specialId));
  } else if (def.kind === 'grenade') {
    modelGroup.position.y = 0.12;
    modelGroup.add(buildGrenadePickupMesh(grenadeType));
  } else {
    modelGroup.position.y = 0.08;
    modelGroup.add(buildAmmoBoxMesh(weaponId));
  }
  root.add(modelGroup);

  scene.add(root);

  const spec = WEAPONS[weaponId];
  return {
    id: def.id,
    kind: def.kind,
    category: def.category,
    weaponId,
    grenadeType,
    specialId: def.kind === 'special' ? specialId : undefined,
    attachmentId: def.attachmentId,
    amount:
      def.amount ??
      (def.kind === 'health_plus'
        ? 60
        : def.kind === 'armor'
          ? 50
          : def.kind === 'medkit' || def.kind === 'grenade' || def.kind === 'special'
            ? 1
            : spec.magSize * 2),
    attachments: def.attachments ? [...def.attachments] : [],
    isStaticWorldSpawn: Boolean(def.isStaticWorldSpawn),
    spawnedAt: ++pickupSpawnSeqCounter,
    position: new THREE.Vector3(def.x, baseY, def.z),
    baseY,
    root,
    modelGroup,
    ringMesh,
    ringMat,
    collected: false,
  };
}

export function spawnDroppedWeaponPickup(
  scene: THREE.Scene,
  weaponId: WeaponId,
  x: number,
  y: number,
  z: number,
  uniqueId: string,
  attachments: AttachmentId[] = []
): WorldPickup {
  return createWorldPickupFromSpec(scene, {
    id: uniqueId,
    kind: 'weapon',
    category: 'weapons',
    weaponId,
    x,
    y,
    z,
    amount: 1,
    attachments: [...attachments],
  });
}

export function spawnPickupsFromSpecs(
  scene: THREE.Scene,
  specs: PickupDropSpec[]
): WorldPickup[] {
  return specs.map((spec) => createWorldPickupFromSpec(scene, spec));
}

/**
 * Spawns configurable weapon, ammo, equipment, and special loot directly at an eliminated enemy's location.
 * Strictly zero health/medkit drops.
 */
export function spawnEnemyDeathLoot(
  scene: THREE.Scene,
  unitId: string,
  archetype: EnemyArchetype,
  enemyWeaponId: WeaponId,
  x: number,
  y: number,
  z: number,
  killSeq: number,
  mapId = 1
): WorldPickup[] {
  const specs = computeEnemyDeathLootSpecs(
    unitId,
    archetype,
    enemyWeaponId,
    x,
    y,
    z,
    killSeq,
    mapId
  );
  return spawnPickupsFromSpecs(scene, specs);
}

export function spawnWorldPickups(
  scene: THREE.Scene,
  groundHeightAt: (x: number, z: number) => number,
  mapId = 1
): WorldPickup[] {
  const config = getLootConfigForMap(mapId);
  return config.worldSpawns.map((def) =>
    createWorldPickupFromSpec(scene, def, groundHeightAt)
  );
}

function disposeSinglePickupObject(scene: THREE.Scene, p: WorldPickup) {
  scene.remove(p.root);
  p.root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const m = obj as THREE.Mesh;
      if (m.geometry && !SHARED_RESOURCES.has(m.geometry) && !m.geometry.userData?.sharedResource) {
        try {
          m.geometry.dispose();
        } catch {
          // ignore
        }
      }
      if (Array.isArray(m.material)) {
        for (const mt of m.material) {
          if (mt && !SHARED_RESOURCES.has(mt) && !mt.userData?.sharedResource) {
            try {
              mt.dispose();
            } catch {
              // ignore
            }
          }
        }
      } else if (m.material && !SHARED_RESOURCES.has(m.material) && !m.material.userData?.sharedResource) {
        try {
          m.material.dispose();
        } catch {
          // ignore
        }
      }
    }
  });
}

/**
 * Bounds active dynamic enemy-drop pickups to prevent scene & memory bloat on Android mobile.
 * Preserves static world spawns (Health Room '+', tower snipers), player-dropped weapons,
 * nearby pickups, and sniper drops first.
 */
export function enforcePickupPoolBudget(
  scene: THREE.Scene,
  pickups: WorldPickup[],
  playerPos: THREE.Vector3,
  maxDynamic = MAX_ACTIVE_DYNAMIC_PICKUPS
) {
  let dynamicCount = 0;
  for (let i = 0; i < pickups.length; i++) {
    const p = pickups[i];
    if (!p.collected && !p.isStaticWorldSpawn) dynamicCount++;
  }
  if (dynamicCount <= maxDynamic) return;

  while (dynamicCount > maxDynamic) {
    let victimIdx = -1;
    let worstScore = -Infinity;

    for (let i = 0; i < pickups.length; i++) {
      const p = pickups[i];
      if (p.collected || p.isStaticWorldSpawn) continue;
      const dist = playerPos.distanceTo(p.position);
      if (dist < 14) continue; // Keep nearby pickups intact

      // Higher score = more expendable (older & further away; protect dropped weapons & sniper rifles)
      const protectionPenalty =
        p.id.startsWith('wp_drop_') ? 90 : p.weaponId === 'dmr' ? 50 : p.kind === 'special' ? 25 : 0;
      const ageBonus = (pickupSpawnSeqCounter - p.spawnedAt) * 0.6;
      const score = dist + ageBonus - protectionPenalty;
      if (score > worstScore) {
        worstScore = score;
        victimIdx = i;
      }
    }

    if (victimIdx < 0) break;
    const [removed] = pickups.splice(victimIdx, 1);
    removed.collected = true;
    disposeSinglePickupObject(scene, removed);
    dynamicCount--;
  }
}

export function updateWorldPickups(
  pickups: WorldPickup[],
  elapsed: number,
  playerPos: THREE.Vector3
) {
  const activeDistSqLimit = 42 * 42;
  for (let i = 0; i < pickups.length; i++) {
    const p = pickups[i];
    if (p.collected) continue;

    const dx = playerPos.x - p.position.x;
    const dy = (playerPos.y - p.position.y) * 0.75;
    const dz = playerPos.z - p.position.z;
    const distSq = dx * dx + dy * dy + dz * dz;
    if (distSq > activeDistSqLimit) continue;

    if (p.kind === 'weapon') {
      p.modelGroup.rotation.y = elapsed * 1.15 + i * 0.7;
      p.modelGroup.position.y = 0.42 + Math.sin(elapsed * 2.4 + i) * 0.06;
    } else if (
      p.kind === 'armor' ||
      p.kind === 'health_plus' ||
      p.kind === 'medkit' ||
      p.kind === 'grenade' ||
      p.kind === 'special'
    ) {
      p.modelGroup.rotation.y = elapsed * 0.85 + i * 0.55;
      p.modelGroup.position.y = 0.14 + Math.sin(elapsed * 2.2 + i) * 0.04;
    } else {
      p.modelGroup.rotation.y = elapsed * 0.65 + i * 0.4;
      p.modelGroup.position.y = 0.08 + Math.sin(elapsed * 2.1 + i) * 0.03;
    }

    const closeThresh = p.kind === 'ammo' ? 2.35 : 2.75;
    const close = distSq <= closeThresh * closeThresh;
    const baseOp = p.kind !== 'ammo' ? (close ? 0.92 : 0.48) : close ? 0.85 : 0.4;
    p.ringMat.opacity = baseOp;
    p.ringMesh.scale.setScalar(close ? 1.14 + Math.sin(elapsed * 5.0) * 0.05 : 1.0);
  }
}

export function disposeWorldPickups(scene: THREE.Scene, pickups: WorldPickup[]) {
  for (const p of pickups) {
    disposeSinglePickupObject(scene, p);
  }
}
