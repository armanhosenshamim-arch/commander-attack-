import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { resolveCharacterState } from './characterState';
import {
  CLOTHING_OPTIONS,
  PlayerAppearance,
  SKIN_TONE_HEX,
} from './characterPresets';
import { TacticalTextureBank } from './textures';
import { WeaponId } from './types';

export interface SoldierRig {
  root: THREE.Group;
  hips: THREE.Group;
  spine: THREE.Group;
  head: THREE.Group;
  leftShoulder: THREE.Group;
  leftElbow: THREE.Group;
  rightShoulder: THREE.Group;
  rightElbow: THREE.Group;
  leftHip: THREE.Group;
  leftKnee: THREE.Group;
  leftAnkle: THREE.Group;
  rightHip: THREE.Group;
  rightKnee: THREE.Group;
  rightAnkle: THREE.Group;
  weaponMount: THREE.Group;
  weaponCarrier: THREE.Group;
  backHolsterMount: THREE.Group;
  hipHolsterMount: THREE.Group;
  muzzlePoint: THREE.Object3D;
  muzzleFlash: THREE.Group;
  alertIndicator: THREE.Group | null;
  alertMaterial: THREE.MeshBasicMaterial | null;
  weaponMeshes: Record<WeaponId, THREE.Group>;
  weaponMags: Record<WeaponId, { mesh: THREE.Mesh; restPos: THREE.Vector3; restRotX: number }>;
  shotgunPump: THREE.Object3D | null;
  headHitbox: THREE.Mesh;
  bodyHitbox: THREE.Mesh;
  limbHitboxes: THREE.Mesh[];
  contactShadow: THREE.Mesh;
  detailMeshes: THREE.Object3D[];
  lodMeshes: THREE.Object3D[];
  isLodActive: boolean;
  // Persistent blend state for silky-smooth military transitions
  blend: {
    crouch: number;
    prone: number;
    aim: number;
    sprint: number;
    cover: number;
    speed: number;
    turnLean: number;
    turnSpin: number;
    jump: number;
    fall: number;
    vault: number;
    landDip: number;
    gaitPhase: number;
    aimYaw: number;
    stagger: number;
    wounded: number;
    firePose: number;
    investigate: number;
    alertReact: number;
    holster: number;
  };
}

export interface PoseParams {
  time: number;
  delta: number;
  speedRatio: number; // 0 = idle, ~0.35 = walk, ~0.65 = run, 1.0 = sprint
  sprinting?: boolean;
  walking?: boolean;
  crouching: boolean;
  prone?: boolean;
  aiming: boolean;
  firing?: boolean;
  investigating?: boolean;
  alertReacting?: boolean;
  inCover: boolean;
  airborne?: boolean;
  verticalVel?: number;
  vaulting?: boolean;
  vaultProgress?: number; // 0..1
  landingImpact?: number; // 0..1
  weaponId?: WeaponId;
  holstered?: boolean;
  holsterProgress?: number; // 0 = in hand, 1 = stowed
  aimYawOffset?: number; // -0.45..0.45 radians upper-body alignment toward crosshair target
  recoil: number; // 0..1
  reloading: boolean;
  reloadProgress: number; // 0..1
  healing?: boolean;
  healProgress?: number; // 0..1
  switching?: boolean;
  switchProgress?: number; // 0..1
  meleeProgress?: number; // 0..1
  pitchAim: number; // -0.7..0.7 radians
  turnRate: number; // rad/s for subtle torso/hip banking and turn-in-place stepping
  headYaw?: number; // -0.6..0.6 radians natural head scan offset
  hitStagger?: number; // 0..1
  hitPart?: 'head' | 'body' | 'limb' | 'heavy' | 'explosion';
  hitDirX?: number; // -1..1 lateral impact direction
  wounded?: boolean;
  dead: boolean;
  deathProgress: number; // 0..1
  culled?: boolean; // skip expensive procedural bone math when offscreen/distant
}

let _sharedHitMat: THREE.MeshBasicMaterial | null = null;
let _sharedHeadHitGeo: THREE.SphereGeometry | null = null;
let _sharedBodyHitGeo: THREE.BoxGeometry | null = null;
let _sharedArmHitGeo: THREE.BoxGeometry | null = null;
let _sharedLegHitGeo: THREE.BoxGeometry | null = null;

function getSharedHitboxMaterial(): THREE.MeshBasicMaterial {
  if (!_sharedHitMat) {
    _sharedHitMat = new THREE.MeshBasicMaterial({ visible: false });
    _sharedHitMat.userData.sharedResource = true;
  }
  return _sharedHitMat;
}

function getSharedHeadHitGeo(): THREE.SphereGeometry {
  if (!_sharedHeadHitGeo) {
    _sharedHeadHitGeo = new THREE.SphereGeometry(0.145, 8, 6);
    _sharedHeadHitGeo.userData.sharedResource = true;
  }
  return _sharedHeadHitGeo;
}

function getSharedBodyHitGeo(): THREE.BoxGeometry {
  if (!_sharedBodyHitGeo) {
    _sharedBodyHitGeo = new THREE.BoxGeometry(0.46, 0.72, 0.32);
    _sharedBodyHitGeo.userData.sharedResource = true;
  }
  return _sharedBodyHitGeo;
}

function getSharedArmHitGeo(): THREE.BoxGeometry {
  if (!_sharedArmHitGeo) {
    _sharedArmHitGeo = new THREE.BoxGeometry(0.14, 0.48, 0.14);
    _sharedArmHitGeo.userData.sharedResource = true;
  }
  return _sharedArmHitGeo;
}

function getSharedLegHitGeo(): THREE.BoxGeometry {
  if (!_sharedLegHitGeo) {
    _sharedLegHitGeo = new THREE.BoxGeometry(0.17, 0.44, 0.17);
    _sharedLegHitGeo.userData.sharedResource = true;
  }
  return _sharedLegHitGeo;
}

// Shared Geometry & Material Pools for Android GPU/RAM optimization
const _sharedGeoPool = new Map<string, THREE.BufferGeometry>();

function getCachedGeo<T extends THREE.BufferGeometry>(key: string, factory: () => T): T {
  let g = _sharedGeoPool.get(key) as T | undefined;
  if (!g) {
    g = factory();
    g.userData.sharedResource = true;
    _sharedGeoPool.set(key, g);
  }
  return g;
}

function markShared<T extends THREE.BufferGeometry | THREE.Material>(res: T): T {
  res.userData.sharedResource = true;
  return res;
}

let _sharedWeaponMats: {
  gunMetal: THREE.MeshStandardMaterial;
  gunPolymer: THREE.MeshStandardMaterial;
  gunTan: THREE.MeshStandardMaterial;
  lensMat: THREE.MeshStandardMaterial;
} | null = null;

function getSharedWeaponMats() {
  if (!_sharedWeaponMats) {
    _sharedWeaponMats = {
      gunMetal: markShared(
        new THREE.MeshStandardMaterial({ color: 0x222528, metalness: 0.8, roughness: 0.3 })
      ),
      gunPolymer: markShared(
        new THREE.MeshStandardMaterial({ color: 0x181a1c, metalness: 0.16, roughness: 0.72 })
      ),
      gunTan: markShared(
        new THREE.MeshStandardMaterial({ color: 0x746952, metalness: 0.28, roughness: 0.56 })
      ),
      lensMat: markShared(
        new THREE.MeshStandardMaterial({
          color: 0x164a5e,
          metalness: 0.32,
          roughness: 0.08,
          envMapIntensity: 1.4,
        })
      ),
    };
  }
  return _sharedWeaponMats;
}

function getSharedFlashMat(): THREE.MeshBasicMaterial {
  if (!_sharedFlashMat) {
    _sharedFlashMat = markShared(
      new THREE.MeshBasicMaterial({
        color: 0xffd27a,
        transparent: true,
        opacity: 0.88,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
  }
  return _sharedFlashMat;
}
let _sharedFlashMat: THREE.MeshBasicMaterial | null = null;

function getSharedMetalGearMat(): THREE.MeshStandardMaterial {
  if (!_sharedMetalGearMat) {
    _sharedMetalGearMat = markShared(
      new THREE.MeshStandardMaterial({
        color: 0x2a2e30,
        roughness: 0.32,
        metalness: 0.78,
      })
    );
  }
  return _sharedMetalGearMat;
}
let _sharedMetalGearMat: THREE.MeshStandardMaterial | null = null;

function getSharedSoleMat(): THREE.MeshStandardMaterial {
  if (!_sharedSoleMat) {
    _sharedSoleMat = markShared(new THREE.MeshStandardMaterial({ color: 0x161616, roughness: 0.92 }));
  }
  return _sharedSoleMat;
}
let _sharedSoleMat: THREE.MeshStandardMaterial | null = null;

function getSharedScleraMat(): THREE.MeshStandardMaterial {
  if (!_sharedScleraMat) {
    _sharedScleraMat = markShared(
      new THREE.MeshStandardMaterial({
        color: 0xe8e4dc,
        roughness: 0.3,
        metalness: 0.02,
      })
    );
  }
  return _sharedScleraMat;
}
let _sharedScleraMat: THREE.MeshStandardMaterial | null = null;

function getSharedVisorMat(): THREE.MeshStandardMaterial {
  if (!_sharedVisorMat) {
    _sharedVisorMat = markShared(
      new THREE.MeshStandardMaterial({
        color: 0x18252d,
        roughness: 0.1,
        metalness: 0.38,
        envMapIntensity: 1.5,
        transparent: true,
        opacity: 0.72,
      })
    );
  }
  return _sharedVisorMat;
}
let _sharedVisorMat: THREE.MeshStandardMaterial | null = null;

let _sharedLodMat: THREE.MeshStandardMaterial | null = null;
function getSharedLodMat(): THREE.MeshStandardMaterial {
  if (!_sharedLodMat) {
    _sharedLodMat = markShared(
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.8,
        metalness: 0.08,
      })
    );
  }
  return _sharedLodMat;
}

interface SharedEnemyMatBundle {
  uniformMat: THREE.MeshStandardMaterial;
  shirtTorsoMat: THREE.MeshStandardMaterial;
  vestMat: THREE.MeshStandardMaterial;
  gearMat: THREE.MeshStandardMaterial;
  gloveMat: THREE.MeshStandardMaterial;
  bootMat: THREE.MeshStandardMaterial;
  skinMat: THREE.MeshStandardMaterial;
  stubbleMat: THREE.MeshStandardMaterial;
  hairEyeMat: THREE.MeshStandardMaterial;
  maskMat: THREE.MeshStandardMaterial;
  helmetMat: THREE.MeshStandardMaterial;
  beretMat: THREE.MeshStandardMaterial;
  iffPatchMat: THREE.MeshStandardMaterial;
}

const _sharedEnemyMatsByTex = new WeakMap<
  TacticalTextureBank,
  Map<string, SharedEnemyMatBundle>
>();
let _sharedAlliedPatchMat: THREE.MeshStandardMaterial | null = null;

function getSharedAlliedPatchMat(): THREE.MeshStandardMaterial {
  if (!_sharedAlliedPatchMat) {
    _sharedAlliedPatchMat = markShared(
      new THREE.MeshStandardMaterial({ color: 0x8d8265, roughness: 0.85 })
    );
  }
  return _sharedAlliedPatchMat;
}

function getSharedEnemyMaterials(
  textures: TacticalTextureBank,
  variant: 'operator' | 'patrol' | 'guard' | 'tower' | 'sniper'
): SharedEnemyMatBundle {
  let byVariant = _sharedEnemyMatsByTex.get(textures);
  if (!byVariant) {
    byVariant = new Map();
    _sharedEnemyMatsByTex.set(textures, byVariant);
  }
  let bundle = byVariant.get(variant);
  if (!bundle) {
    const vestHex =
      variant === 'sniper'
        ? 0x252d24
        : variant === 'tower'
          ? 0x2a302a
          : variant === 'guard'
            ? 0x352e2a
            : 0x3b3831;
    const helmetHex =
      variant === 'sniper' ? 0x222922 : variant === 'tower' ? 0x262a28 : 0x2c302e;
    bundle = {
      uniformMat: markShared(
        new THREE.MeshStandardMaterial({
          map: textures.enemyCamo,
          color: variant === 'sniper' ? 0xd9e2d4 : 0xffffff,
          roughness: 0.88,
          metalness: 0.03,
        })
      ),
      shirtTorsoMat: markShared(
        new THREE.MeshStandardMaterial({
          color: variant === 'sniper' ? 0x273026 : 0x2d322e,
          roughness: 0.84,
          metalness: 0.04,
        })
      ),
      vestMat: markShared(
        new THREE.MeshStandardMaterial({
          color: vestHex,
          roughness: 0.76,
          metalness: 0.08,
        })
      ),
      gearMat: markShared(
        new THREE.MeshStandardMaterial({
          color: 0x232524,
          roughness: 0.72,
          metalness: 0.12,
        })
      ),
      gloveMat: markShared(
        new THREE.MeshStandardMaterial({
          color: 0x1d1e1d,
          roughness: 0.65,
          metalness: 0.08,
        })
      ),
      bootMat: markShared(
        new THREE.MeshStandardMaterial({
          color: 0x1c1c1b,
          roughness: 0.58,
          metalness: 0.1,
        })
      ),
      skinMat: markShared(
        new THREE.MeshStandardMaterial({
          color: 0xc79a7b,
          roughness: 0.54,
          metalness: 0.02,
        })
      ),
      stubbleMat: markShared(
        new THREE.MeshStandardMaterial({
          color: 0x8f6b55,
          roughness: 0.75,
          metalness: 0.02,
        })
      ),
      hairEyeMat: markShared(
        new THREE.MeshStandardMaterial({
          color: 0x1a1817,
          roughness: 0.62,
          metalness: 0.06,
        })
      ),
      maskMat: markShared(
        new THREE.MeshStandardMaterial({
          color: variant === 'sniper' ? 0x202720 : 0x1b1e1d,
          roughness: 0.88,
        })
      ),
      helmetMat: markShared(
        new THREE.MeshStandardMaterial({
          color: helmetHex,
          roughness: 0.62,
          metalness: 0.16,
        })
      ),
      beretMat: markShared(
        new THREE.MeshStandardMaterial({
          color: 0x4b1f1f,
          roughness: 0.85,
        })
      ),
      iffPatchMat: markShared(
        new THREE.MeshStandardMaterial({
          color: 0x6f2626,
          roughness: 0.82,
        })
      ),
    };
    byVariant.set(variant, bundle);
  }
  return bundle;
}

function makeTaperedLimb(
  rTop: number,
  rMid: number,
  rBot: number,
  length: number,
  radialSegs = 10
): THREE.LatheGeometry {
  return getCachedGeo(`limb:${rTop}:${rMid}:${rBot}:${length}:${radialSegs}`, () => {
    const pts = [
      new THREE.Vector2(0.001, 0),
      new THREE.Vector2(rBot * 0.9, 0.015),
      new THREE.Vector2(rBot, length * 0.14),
      new THREE.Vector2(rMid * 1.03, length * 0.48),
      new THREE.Vector2(rMid * 0.98, length * 0.68),
      new THREE.Vector2(rTop, length * 0.9),
      new THREE.Vector2(rTop * 0.88, length),
      new THREE.Vector2(0.001, length),
    ];
    const geo = new THREE.LatheGeometry(pts, radialSegs);
    geo.translate(0, -length, 0);
    geo.computeVertexNormals();
    return geo;
  });
}

function makeBeveledPlate(w: number, h: number, depth: number, chamfer = 0.045): THREE.ExtrudeGeometry {
  return getCachedGeo(`plate:${w}:${h}:${depth}:${chamfer}`, () => {
    const hw = w / 2;
    const hh = h / 2;
    const shape = new THREE.Shape();
    shape.moveTo(-hw + chamfer, hh);
    shape.lineTo(hw - chamfer, hh);
    shape.lineTo(hw, hh - chamfer * 1.35);
    shape.lineTo(hw, -hh + 0.02);
    shape.lineTo(hw - 0.02, -hh);
    shape.lineTo(-hw + 0.02, -hh);
    shape.lineTo(-hw, -hh + 0.02);
    shape.lineTo(-hw, hh - chamfer * 1.35);
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.01,
      bevelSegments: 1,
    });
    geo.translate(0, 0, -depth / 2);
    geo.computeVertexNormals();
    return geo;
  });
}

function makeRoundedBox(w: number, h: number, d: number, radius = 0.025): THREE.ExtrudeGeometry {
  return getCachedGeo(`rbox:${w}:${h}:${d}:${radius}`, () => {
    const hw = w / 2 - radius;
    const hh = h / 2 - radius;
    const shape = new THREE.Shape();
    shape.moveTo(-hw, -hh - radius);
    shape.lineTo(hw, -hh - radius);
    shape.quadraticCurveTo(hw + radius, -hh - radius, hw + radius, -hh);
    shape.lineTo(hw + radius, hh);
    shape.quadraticCurveTo(hw + radius, hh + radius, hw, hh + radius);
    shape.lineTo(-hw, hh + radius);
    shape.quadraticCurveTo(-hw - radius, hh + radius, -hw - radius, hh);
    shape.lineTo(-hw - radius, -hh);
    shape.quadraticCurveTo(-hw - radius, -hh - radius, -hw, -hh - radius);

    const depth = Math.max(0.01, d - radius * 2);
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: true,
      bevelThickness: radius,
      bevelSize: radius,
      bevelSegments: 1,
    });
    geo.translate(0, 0, -depth / 2);
    geo.computeVertexNormals();
    return geo;
  });
}

function makeCyl(rt: number, rb: number, h: number, seg = 8): THREE.CylinderGeometry {
  return getCachedGeo(`cyl:${rt}:${rb}:${h}:${seg}`, () => new THREE.CylinderGeometry(rt, rb, h, seg));
}

function makeBox(w: number, h: number, d: number): THREE.BoxGeometry {
  return getCachedGeo(`box:${w}:${h}:${d}`, () => new THREE.BoxGeometry(w, h, d));
}

function makeSphere(r: number, ws = 10, hs = 8): THREE.SphereGeometry {
  return getCachedGeo(`sph:${r}:${ws}:${hs}`, () => new THREE.SphereGeometry(r, ws, hs));
}

const _m4Scratch = new THREE.Matrix4();
const _vPosScratch = new THREE.Vector3();
const _qRotScratch = new THREE.Quaternion();
const _eRotScratch = new THREE.Euler();
const _vScaleScratch = new THREE.Vector3();
const _colScratch = new THREE.Color();

function normalizeGeoForMerge(
  src: THREE.BufferGeometry,
  px = 0,
  py = 0,
  pz = 0,
  rx = 0,
  ry = 0,
  rz = 0,
  sx = 1,
  sy = 1,
  sz = 1,
  vertexColorHex?: number
): THREE.BufferGeometry {
  const g = src.index ? src.toNonIndexed() : src.clone();
  for (const key of Object.keys(g.attributes)) {
    if (key !== 'position' && key !== 'normal' && key !== 'uv') {
      g.deleteAttribute(key);
    }
  }
  if (!g.getAttribute('normal')) {
    g.computeVertexNormals();
  }
  const posAttr = g.getAttribute('position');
  const count = posAttr.count;
  if (!g.getAttribute('uv')) {
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  if (
    px !== 0 ||
    py !== 0 ||
    pz !== 0 ||
    rx !== 0 ||
    ry !== 0 ||
    rz !== 0 ||
    sx !== 1 ||
    sy !== 1 ||
    sz !== 1
  ) {
    _vPosScratch.set(px, py, pz);
    _eRotScratch.set(rx, ry, rz);
    _qRotScratch.setFromEuler(_eRotScratch);
    _vScaleScratch.set(sx, sy, sz);
    _m4Scratch.compose(_vPosScratch, _qRotScratch, _vScaleScratch);
    g.applyMatrix4(_m4Scratch);
  }
  if (vertexColorHex !== undefined) {
    _colScratch.setHex(vertexColorHex);
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      colors[i * 3] = _colScratch.r;
      colors[i * 3 + 1] = _colScratch.g;
      colors[i * 3 + 2] = _colScratch.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }
  return g;
}

function mergeNormalizedList(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged =
    geos.length === 1 ? geos[0] : BufferGeometryUtils.mergeGeometries(geos, false);
  if (geos.length > 1) {
    for (let i = 0; i < geos.length; i++) {
      geos[i].dispose();
    }
  }
  merged.userData.sharedResource = true;
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

type WeaponMatKey = 'gunMetal' | 'gunPolymer' | 'gunTan' | 'lensMat';

interface CachedWeaponSpec {
  staticBuckets: Array<{ geo: THREE.BufferGeometry; matKey: WeaponMatKey }>;
  magGeo: THREE.BufferGeometry;
  magMatKey: WeaponMatKey;
  magPos: [number, number, number];
  magRotX: number;
  pumpGeo?: THREE.BufferGeometry;
  pumpMatKey?: WeaponMatKey;
  pumpPos?: [number, number, number];
  muzzlePos: [number, number, number];
}

const _weaponBuildCache = new Map<WeaponId, CachedWeaponSpec>();

function getCachedWeaponSpec(id: WeaponId): CachedWeaponSpec {
  const existing = _weaponBuildCache.get(id);
  if (existing) return existing;

  const rawBuckets = new Map<WeaponMatKey, THREE.BufferGeometry[]>();
  const addStatic = (
    geo: THREE.BufferGeometry,
    matKey: WeaponMatKey,
    px = 0,
    py = 0,
    pz = 0,
    rx = 0,
    ry = 0,
    rz = 0
  ) => {
    let list = rawBuckets.get(matKey);
    if (!list) {
      list = [];
      rawBuckets.set(matKey, list);
    }
    list.push(normalizeGeoForMerge(geo, px, py, pz, rx, ry, rz));
  };

  let magGeo!: THREE.BufferGeometry;
  let magMatKey: WeaponMatKey = 'gunPolymer';
  let magPos: [number, number, number] = [0, 0, 0];
  let magRotX = 0;
  let pumpGeo: THREE.BufferGeometry | undefined;
  let pumpMatKey: WeaponMatKey | undefined;
  let pumpPos: [number, number, number] | undefined;
  let muzzlePos: [number, number, number] = [0, 0.028, 0.635];

  if (id === 'carbine') {
    addStatic(makeRoundedBox(0.048, 0.072, 0.22, 0.008), 'gunMetal', 0, 0.02, 0.02);
    addStatic(makeRoundedBox(0.044, 0.052, 0.24, 0.008), 'gunTan', 0, 0.026, 0.25);
    addStatic(makeCyl(0.011, 0.011, 0.14, 8), 'gunMetal', 0, 0.028, 0.42, Math.PI / 2);
    addStatic(makeCyl(0.021, 0.021, 0.17, 10), 'gunMetal', 0, 0.028, 0.54, Math.PI / 2);
    addStatic(makeCyl(0.016, 0.016, 0.18, 8), 'gunMetal', 0, 0.025, -0.17, Math.PI / 2);
    addStatic(makeRoundedBox(0.042, 0.115, 0.13, 0.008), 'gunTan', 0, 0.002, -0.23);
    addStatic(makeRoundedBox(0.032, 0.095, 0.042, 0.007), 'gunPolymer', 0, -0.05, -0.045, 0.28);
    addStatic(makeCyl(0.014, 0.016, 0.07, 8), 'gunPolymer', 0, -0.025, 0.28);
    addStatic(makeRoundedBox(0.04, 0.044, 0.078, 0.006), 'gunMetal', 0, 0.078, 0.03);
    addStatic(
      getCachedGeo('w:carbine_lens', () => new THREE.PlaneGeometry(0.028, 0.024)),
      'lensMat',
      0,
      0.08,
      0.07
    );
    addStatic(makeRoundedBox(0.046, 0.022, 0.068, 0.004), 'gunTan', 0, 0.062, 0.31);
    magGeo = makeRoundedBox(0.028, 0.14, 0.064, 0.005);
    magMatKey = 'gunPolymer';
    magPos = [0, -0.075, 0.075];
    magRotX = -0.16;
    muzzlePos = [0, 0.028, 0.635];
  } else if (id === 'dmr') {
    addStatic(makeRoundedBox(0.052, 0.076, 0.26, 0.008), 'gunMetal', 0, 0.02, 0.02);
    addStatic(makeRoundedBox(0.046, 0.052, 0.32, 0.008), 'gunMetal', 0, 0.026, 0.30);
    addStatic(makeCyl(0.013, 0.015, 0.28, 8), 'gunMetal', 0, 0.028, 0.56, Math.PI / 2);
    addStatic(makeCyl(0.019, 0.019, 0.055, 8), 'gunMetal', 0, 0.028, 0.71, Math.PI / 2);
    addStatic(makeRoundedBox(0.044, 0.125, 0.24, 0.008), 'gunPolymer', 0, 0.005, -0.22);
    addStatic(makeRoundedBox(0.032, 0.095, 0.042, 0.007), 'gunPolymer', 0, -0.05, -0.055, 0.26);
    addStatic(makeCyl(0.022, 0.022, 0.25, 10), 'gunMetal', 0, 0.088, 0.06, Math.PI / 2);
    addStatic(makeCyl(0.03, 0.022, 0.07, 10), 'gunMetal', 0, 0.088, 0.20, Math.PI / 2);
    addStatic(
      getCachedGeo('w:dmr_lens', () => new THREE.CircleGeometry(0.025, 10)),
      'lensMat',
      0,
      0.088,
      0.236
    );
    addStatic(makeCyl(0.008, 0.008, 0.14, 6), 'gunMetal', -0.026, -0.008, 0.38, Math.PI / 2);
    addStatic(makeCyl(0.008, 0.008, 0.14, 6), 'gunMetal', 0.026, -0.008, 0.38, Math.PI / 2);
    magGeo = makeRoundedBox(0.032, 0.11, 0.076, 0.005);
    magMatKey = 'gunMetal';
    magPos = [0, -0.06, 0.075];
    magRotX = 0;
    muzzlePos = [0, 0.028, 0.745];
  } else if (id === 'smg') {
    addStatic(makeRoundedBox(0.044, 0.064, 0.21, 0.007), 'gunPolymer', 0, 0.022, 0.04);
    addStatic(makeRoundedBox(0.036, 0.016, 0.20, 0.003), 'gunMetal', 0, 0.056, 0.05);
    addStatic(makeRoundedBox(0.038, 0.044, 0.14, 0.006), 'gunMetal', 0, 0.025, 0.20);
    addStatic(makeCyl(0.011, 0.011, 0.12, 8), 'gunMetal', 0, 0.025, 0.32, Math.PI / 2);
    addStatic(makeCyl(0.016, 0.016, 0.06, 8), 'gunMetal', 0, 0.025, 0.39, Math.PI / 2);
    addStatic(makeRoundedBox(0.036, 0.032, 0.14, 0.005), 'gunMetal', 0, 0.018, -0.12);
    addStatic(makeRoundedBox(0.038, 0.095, 0.032, 0.006), 'gunPolymer', 0, 0.005, -0.185);
    addStatic(makeRoundedBox(0.03, 0.09, 0.04, 0.006), 'gunPolymer', 0, -0.045, 0.005, 0.20);
    addStatic(makeCyl(0.013, 0.015, 0.075, 8), 'gunPolymer', 0, -0.028, 0.21);
    addStatic(makeRoundedBox(0.034, 0.036, 0.056, 0.005), 'gunMetal', 0, 0.076, 0.04);
    magGeo = makeRoundedBox(0.024, 0.16, 0.038, 0.004);
    magMatKey = 'gunMetal';
    magPos = [0, -0.082, 0.012];
    magRotX = 0.14;
    muzzlePos = [0, 0.025, 0.43];
  } else if (id === 'shotgun') {
    addStatic(makeRoundedBox(0.048, 0.066, 0.22, 0.008), 'gunMetal', 0, 0.018, 0.02);
    addStatic(makeCyl(0.015, 0.016, 0.44, 10), 'gunMetal', 0, 0.036, 0.35, Math.PI / 2);
    addStatic(makeCyl(0.014, 0.014, 0.38, 10), 'gunMetal', 0, 0.006, 0.31, Math.PI / 2);
    addStatic(makeRoundedBox(0.042, 0.11, 0.24, 0.008), 'gunPolymer', 0, -0.01, -0.19, 0.08);
    addStatic(makeRoundedBox(0.032, 0.09, 0.044, 0.007), 'gunPolymer', 0, -0.046, -0.05, 0.34);
    pumpGeo = makeRoundedBox(0.046, 0.046, 0.16, 0.010);
    pumpMatKey = 'gunTan';
    pumpPos = [0, 0.004, 0.28];
    magGeo = makeRoundedBox(0.016, 0.045, 0.11, 0.004);
    magMatKey = 'gunTan';
    magPos = [-0.028, 0.018, 0.02];
    magRotX = 0;
    muzzlePos = [0, 0.036, 0.585];
  } else {
    addStatic(makeRoundedBox(0.03, 0.038, 0.18, 0.005), 'gunMetal', 0, 0.025, 0.05);
    addStatic(makeRoundedBox(0.028, 0.024, 0.16, 0.004), 'gunPolymer', 0, 0.002, 0.04);
    addStatic(makeRoundedBox(0.028, 0.095, 0.044, 0.006), 'gunPolymer', 0, -0.048, -0.015, 0.22);
    addStatic(makeCyl(0.016, 0.016, 0.14, 10), 'gunMetal', 0, 0.024, 0.205, Math.PI / 2);
    magGeo = makeRoundedBox(0.022, 0.085, 0.034, 0.004);
    magMatKey = 'gunMetal';
    magPos = [0, -0.064, -0.02];
    magRotX = 0.22;
    muzzlePos = [0, 0.024, 0.28];
  }

  const staticBuckets: CachedWeaponSpec['staticBuckets'] = [];
  for (const [matKey, list] of rawBuckets.entries()) {
    staticBuckets.push({ geo: mergeNormalizedList(list), matKey });
  }

  const spec: CachedWeaponSpec = {
    staticBuckets,
    magGeo,
    magMatKey,
    magPos,
    magRotX,
    pumpGeo,
    pumpMatKey,
    pumpPos,
    muzzlePos,
  };
  _weaponBuildCache.set(id, spec);
  return spec;
}

export function buildWeaponMesh(id: WeaponId): {
  group: THREE.Group;
  muzzle: THREE.Object3D;
  magMesh: THREE.Mesh;
  magRestPos: THREE.Vector3;
  magRestRotX: number;
  pumpMesh: THREE.Object3D | null;
} {
  const group = new THREE.Group();
  const mats = getSharedWeaponMats();
  const spec = getCachedWeaponSpec(id);

  for (let i = 0; i < spec.staticBuckets.length; i++) {
    const b = spec.staticBuckets[i];
    const m = new THREE.Mesh(b.geo, mats[b.matKey]);
    m.castShadow = false;
    m.receiveShadow = true;
    group.add(m);
  }

  const magMesh = new THREE.Mesh(spec.magGeo, mats[spec.magMatKey]);
  magMesh.position.set(spec.magPos[0], spec.magPos[1], spec.magPos[2]);
  magMesh.rotation.x = spec.magRotX;
  magMesh.castShadow = false;
  magMesh.receiveShadow = true;
  group.add(magMesh);
  const magRestPos = magMesh.position.clone();
  const magRestRotX = magMesh.rotation.x;

  let pumpMesh: THREE.Object3D | null = null;
  if (spec.pumpGeo && spec.pumpMatKey && spec.pumpPos) {
    const pump = new THREE.Mesh(spec.pumpGeo, mats[spec.pumpMatKey]);
    pump.name = 'shotgunPump';
    pump.position.set(spec.pumpPos[0], spec.pumpPos[1], spec.pumpPos[2]);
    pump.castShadow = false;
    pump.receiveShadow = true;
    group.add(pump);
    pumpMesh = pump;
  }

  const muzzle = new THREE.Object3D();
  muzzle.position.set(spec.muzzlePos[0], spec.muzzlePos[1], spec.muzzlePos[2]);
  group.add(muzzle);

  return { group, muzzle, magMesh, magRestPos, magRestRotX, pumpMesh };
}

type SoldierMatKey =
  | 'uniform'
  | 'shirt'
  | 'vest'
  | 'gear'
  | 'glove'
  | 'boot'
  | 'sole'
  | 'skin'
  | 'stubble'
  | 'hairEye'
  | 'sclera'
  | 'metal'
  | 'visor'
  | 'mask'
  | 'helmet'
  | 'beret'
  | 'patch'
  | 'cap';

type SoldierBoneKey =
  | 'hips'
  | 'spine'
  | 'head'
  | 'leftShoulder'
  | 'leftElbow'
  | 'rightShoulder'
  | 'rightElbow'
  | 'leftHip'
  | 'leftKnee'
  | 'leftAnkle'
  | 'rightHip'
  | 'rightKnee'
  | 'rightAnkle';

type CachedBoneBuckets = Record<
  SoldierBoneKey,
  Array<{ geo: THREE.BufferGeometry; matKey: SoldierMatKey; castShadow: boolean }>
>;

const _soldierBoneCache = new Map<string, CachedBoneBuckets>();
const _soldierLodCache = new Map<
  string,
  { hipsGeo: THREE.BufferGeometry; spineGeo: THREE.BufferGeometry; headGeo: THREE.BufferGeometry }
>();

function getCachedSoldierBones(
  isEnemy: boolean,
  variant: 'operator' | 'patrol' | 'guard' | 'tower' | 'sniper',
  hairStyle: string
): CachedBoneBuckets {
  const cacheKey = isEnemy ? `enemy:${variant}` : `player:${hairStyle}`;
  const existing = _soldierBoneCache.get(cacheKey);
  if (existing) return existing;

  const raw: Record<SoldierBoneKey, Map<SoldierMatKey, THREE.BufferGeometry[]>> = {
    hips: new Map(),
    spine: new Map(),
    head: new Map(),
    leftShoulder: new Map(),
    leftElbow: new Map(),
    rightShoulder: new Map(),
    rightElbow: new Map(),
    leftHip: new Map(),
    leftKnee: new Map(),
    leftAnkle: new Map(),
    rightHip: new Map(),
    rightKnee: new Map(),
    rightAnkle: new Map(),
  };

  const addPart = (
    bone: SoldierBoneKey,
    matKey: SoldierMatKey,
    geo: THREE.BufferGeometry,
    px = 0,
    py = 0,
    pz = 0,
    rx = 0,
    ry = 0,
    rz = 0,
    sx = 1,
    sy = 1,
    sz = 1
  ) => {
    let list = raw[bone].get(matKey);
    if (!list) {
      list = [];
      raw[bone].set(matKey, list);
    }
    list.push(normalizeGeoForMerge(geo, px, py, pz, rx, ry, rz, sx, sy, sz));
  };

  // --- HIPS ---
  const pelvisGeo = getCachedGeo('s:pelvis', () => {
    const pelvisPts = [
      new THREE.Vector2(0.001, -0.08),
      new THREE.Vector2(0.145, -0.06),
      new THREE.Vector2(0.162, 0.02),
      new THREE.Vector2(0.152, 0.09),
      new THREE.Vector2(0.001, 0.1),
    ];
    const g = new THREE.LatheGeometry(pelvisPts, 12);
    g.scale(1.12, 1, 0.78);
    g.computeVertexNormals();
    return g;
  });
  addPart('hips', 'uniform', pelvisGeo);
  addPart('hips', 'gear', makeCyl(0.166, 0.166, 0.056, 12), 0, 0.058, 0, 0, 0, 0, 1.12, 1, 0.8);
  addPart('hips', 'metal', makeRoundedBox(0.052, 0.044, 0.025, 0.004), 0, 0.058, 0.135);
  addPart('hips', 'gear', makeRoundedBox(0.055, 0.14, 0.085, 0.012), 0.188, -0.055, 0.015);
  addPart('hips', 'gear', makeRoundedBox(0.12, 0.13, 0.065, 0.014), -0.08, -0.02, -0.145);

  // --- SPINE + BACKPACK (static relative to spine) ---
  const torsoGeo = getCachedGeo('s:torso', () => {
    const torsoPts = [
      new THREE.Vector2(0.001, 0),
      new THREE.Vector2(0.142, 0.02),
      new THREE.Vector2(0.138, 0.12),
      new THREE.Vector2(0.168, 0.25),
      new THREE.Vector2(0.19, 0.37),
      new THREE.Vector2(0.184, 0.43),
      new THREE.Vector2(0.105, 0.485),
      new THREE.Vector2(0.001, 0.495),
    ];
    const g = new THREE.LatheGeometry(torsoPts, 14);
    g.scale(1.14, 1, 0.72);
    g.computeVertexNormals();
    return g;
  });
  addPart('spine', 'shirt', torsoGeo);
  addPart('spine', 'vest', makeBeveledPlate(0.265, 0.31, 0.042, 0.055), 0, 0.285, 0.118, -0.05);
  addPart('spine', 'vest', makeBeveledPlate(0.265, 0.32, 0.042, 0.055), 0, 0.285, -0.118, 0.05);
  addPart('spine', 'glove', makeBox(0.028, 0.36, 0.012), 0.01, 0.295, 0.144, 0, 0, -0.58);
  addPart('spine', 'vest', makeCyl(0.175, 0.17, 0.155, 12), 0, 0.18, 0, 0, 0, 0, 1.12, 1, 0.78);
  for (const side of [-1, 1]) {
    addPart('spine', 'vest', makeRoundedBox(0.068, 0.036, 0.23, 0.01), side * 0.108, 0.452, 0);
  }
  const hydroGeo = getCachedGeo('s:hydro_tube', () => {
    const hydroCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.11, 0.45, -0.11),
      new THREE.Vector3(-0.12, 0.475, 0.02),
      new THREE.Vector3(-0.115, 0.38, 0.14),
      new THREE.Vector3(-0.08, 0.28, 0.15),
    ]);
    return new THREE.TubeGeometry(hydroCurve, 10, 0.008, 6, false);
  });
  addPart('spine', 'gear', hydroGeo);
  for (let i = -1; i <= 1; i++) {
    addPart('spine', 'gear', makeRoundedBox(0.066, 0.115, 0.042, 0.008), i * 0.078, 0.205, 0.156);
  }
  addPart('spine', 'gear', makeRoundedBox(0.145, 0.074, 0.032, 0.007), 0, 0.345, 0.152);
  addPart('spine', 'metal', makeRoundedBox(0.044, 0.11, 0.034, 0.006), -0.148, 0.32, 0.105);
  addPart('spine', 'metal', makeCyl(0.0035, 0.005, 0.28, 6), -0.158, 0.49, 0.095, 0, 0, 0.08);

  // Backpack offset = (0, 0.275, -0.205)
  addPart('spine', 'vest', makeRoundedBox(0.265, 0.37, 0.135, 0.028), 0, 0.275, -0.205);
  addPart('spine', 'gear', makeRoundedBox(0.215, 0.22, 0.065, 0.02), 0, 0.225, -0.283);
  addPart('spine', 'gear', makeCyl(0.052, 0.052, 0.255, 8), 0, 0.48, -0.22, 0, 0, Math.PI / 2);
  for (const sy of [-0.08, 0.05]) {
    addPart('spine', 'glove', makeBox(0.275, 0.018, 0.145), 0, 0.275 + sy, -0.215);
  }
  const patchGeo = getCachedGeo('s:patch_geo', () => new THREE.BoxGeometry(0.072, 0.042, 0.008));
  addPart('spine', 'patch', patchGeo, 0, 0.4, -0.277);

  // --- HEAD ---
  addPart('head', 'skin', makeCyl(0.056, 0.068, 0.095, 10), 0, 0.036, 0);
  addPart('head', 'shirt', makeCyl(0.074, 0.088, 0.058, 10), 0, 0.014, 0);
  addPart('head', 'skin', makeSphere(0.098, 14, 12), 0, 0.152, -0.004, 0, 0, 0, 0.86, 1.06, 0.98);
  const jawGeo = getCachedGeo('s:jaw', () => {
    const jawPts = [
      new THREE.Vector2(0.001, 0),
      new THREE.Vector2(0.044, 0.012),
      new THREE.Vector2(0.068, 0.042),
      new THREE.Vector2(0.078, 0.085),
      new THREE.Vector2(0.001, 0.092),
    ];
    const g = new THREE.LatheGeometry(jawPts, 10);
    g.scale(0.9, 1, 1.04);
    g.computeVertexNormals();
    return g;
  });
  addPart('head', isEnemy ? 'skin' : 'stubble', jawGeo, 0, 0.062, 0.016);
  addPart('head', 'skin', makeRoundedBox(0.11, 0.022, 0.035, 0.008), 0, 0.168, 0.078);
  addPart(
    'head',
    'skin',
    getCachedGeo('s:nose', () => new THREE.ConeGeometry(0.016, 0.042, 6)),
    0,
    0.136,
    0.098,
    0.42
  );
  const earGeo = makeSphere(0.018, 6, 6);
  for (const side of [-1, 1]) {
    addPart('head', 'skin', earGeo, side * 0.084, 0.142, -0.006, 0, 0, 0, 0.45, 1.25, 0.8);
  }

  if (isEnemy) {
    // Enemies wear full tactical mask & ballistic goggles covering mouth/eyes
    addPart('head', 'mask', makeCyl(0.078, 0.072, 0.075, 10), 0, 0.105, 0.018);
    addPart('head', 'gear', makeCyl(0.097, 0.097, 0.02, 10), 0, 0.156, -0.005);
    addPart('head', 'gear', makeRoundedBox(0.145, 0.04, 0.032, 0.008), 0, 0.156, 0.088);
    addPart('head', 'visor', makeRoundedBox(0.132, 0.028, 0.016, 0.005), 0, 0.156, 0.102);
  } else {
    // Player keeps crisp sculpted eyes, brows, mouth & translucent eyewear
    const eyeWhiteGeo = makeSphere(0.013, 8, 6);
    const irisGeo = makeSphere(0.007, 6, 6);
    const browGeo = makeBox(0.028, 0.006, 0.012);
    for (const side of [-1, 1]) {
      addPart('head', 'sclera', eyeWhiteGeo, side * 0.032, 0.152, 0.082, 0, 0, 0, 1.15, 0.72, 0.8);
      addPart('head', 'hairEye', irisGeo, side * 0.032, 0.152, 0.091);
      addPart('head', 'hairEye', browGeo, side * 0.033, 0.166, 0.09, 0, 0, side * -0.08);
    }
    addPart('head', 'stubble', makeBox(0.034, 0.004, 0.01), 0, 0.098, 0.085);
    addPart('head', 'metal', makeBox(0.138, 0.008, 0.015), 0, 0.158, 0.092);
    const lensGeo = makeRoundedBox(0.052, 0.028, 0.012, 0.005);
    for (const side of [-1, 1]) {
      addPart('head', 'visor', lensGeo, side * 0.035, 0.152, 0.094, 0, side * -0.18, 0);
    }
  }

  const boomMicGeo = getCachedGeo('s:boom_mic', () => {
    const micCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.102, 0.135, 0.005),
      new THREE.Vector3(-0.088, 0.108, 0.055),
      new THREE.Vector3(-0.038, 0.1, 0.088),
    ]);
    return new THREE.TubeGeometry(micCurve, 6, 0.0035, 5, false);
  });

  if (isEnemy && variant === 'guard') {
    const beretGeo = getCachedGeo(
      's:beret',
      () => new THREE.SphereGeometry(0.106, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55)
    );
    addPart('head', 'beret', beretGeo, 0.015, 0.175, -0.005, 0, 0, -0.18);
    addPart('head', 'gear', makeCyl(0.024, 0.024, 0.02, 8), -0.095, 0.144, -0.004, 0, 0, Math.PI / 2);
    addPart('head', 'metal', boomMicGeo);
  } else if (isEnemy && variant === 'sniper') {
    const hoodGeo = getCachedGeo(
      's:sniper_hood',
      () => new THREE.SphereGeometry(0.114, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.62)
    );
    addPart('head', 'helmet', hoodGeo, 0, 0.172, -0.01, 0, 0, 0, 0.95, 1.0, 1.06);
    addPart('head', 'uniform', makeCyl(0.155, 0.165, 0.012, 12), 0, 0.186, 0.01, 0.08);
    addPart('head', 'vest', makeCyl(0.094, 0.116, 0.068, 10), 0, 0.038, 0.005);
  } else if (!isEnemy && hairStyle !== 'helmet_nvg') {
    if (hairStyle === 'tactical_cap') {
      const hairBackGeo = getCachedGeo(
        's:hair_back',
        () => new THREE.SphereGeometry(0.095, 12, 8, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.42)
      );
      addPart('head', 'hairEye', hairBackGeo, 0, 0.152, -0.01, 0, 0, 0, 0.86, 1.0, 0.98);
      const capDomeGeo = getCachedGeo(
        's:cap_dome',
        () => new THREE.SphereGeometry(0.108, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.54)
      );
      addPart('head', 'cap', capDomeGeo, 0, 0.174, -0.006, -0.12, 0, 0, 0.92, 0.92, 1.05);
      addPart('head', 'cap', makeRoundedBox(0.145, 0.014, 0.095, 0.005), 0, 0.184, 0.106, 0.08);
    } else {
      const hairCapGeo = getCachedGeo(
        's:hair_cap',
        () => new THREE.SphereGeometry(0.103, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.58)
      );
      addPart('head', 'hairEye', hairCapGeo, 0, 0.16, -0.012, -0.18, 0, 0, 0.89, 1.02, 1.02);
      if (hairStyle === 'undercut') {
        addPart('head', 'hairEye', makeRoundedBox(0.115, 0.056, 0.17, 0.022), -0.008, 0.236, 0.014, 0.12, 0.06, 0.14);
      } else if (hairStyle === 'mohawk') {
        addPart('head', 'hairEye', makeRoundedBox(0.044, 0.072, 0.185, 0.014), 0, 0.242, -0.004, -0.08);
      } else if (hairStyle === 'ponytail') {
        addPart('head', 'hairEye', makeSphere(0.044, 8, 6), 0, 0.178, -0.112);
        addPart(
          'head',
          'hairEye',
          getCachedGeo('s:ponytail', () => new THREE.ConeGeometry(0.036, 0.16, 8)),
          0,
          0.118,
          -0.145,
          -2.45
        );
      } else {
        addPart('head', 'hairEye', makeRoundedBox(0.125, 0.036, 0.15, 0.016), 0, 0.228, 0.004);
      }
    }
    addPart('head', 'gear', makeCyl(0.024, 0.024, 0.02, 8), -0.095, 0.144, -0.004, 0, 0, Math.PI / 2);
    addPart('head', 'metal', boomMicGeo);
  } else {
    const helmetShellGeo = getCachedGeo(
      's:helmet_shell',
      () => new THREE.SphereGeometry(0.116, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.6)
    );
    addPart('head', 'helmet', helmetShellGeo, 0, 0.172, -0.008, -0.1, 0, 0, 0.94, 1.0, 1.08);
    addPart('head', 'metal', makeRoundedBox(0.04, 0.044, 0.022, 0.004), 0, 0.21, 0.112);
    if (!isEnemy) {
      addPart('head', 'metal', makeBox(0.025, 0.025, 0.04), 0, 0.245, 0.125);
      const nvgTubeGeo = makeCyl(0.014, 0.016, 0.068, 8);
      for (const side of [-1, 1]) {
        addPart('head', 'metal', nvgTubeGeo, side * 0.026, 0.268, 0.122, Math.PI * 0.32);
      }
      addPart('head', 'gear', makeRoundedBox(0.036, 0.02, 0.052, 0.004), 0, 0.278, -0.05);
      addPart('head', 'metal', boomMicGeo);
    }
    const earCupGeo = makeCyl(0.03, 0.03, 0.026, 8);
    for (const side of [-1, 1]) {
      addPart('head', 'gear', earCupGeo, side * 0.102, 0.145, -0.005, 0, 0, Math.PI / 2);
    }
  }

  // --- ARMS ---
  const upperArmGeo = makeTaperedLimb(0.058, 0.049, 0.042, 0.28, 10);
  const forearmGeo = makeTaperedLimb(0.044, 0.038, 0.03, 0.26, 10);
  for (const side of [-1, 1]) {
    const shKey: SoldierBoneKey = side === -1 ? 'leftShoulder' : 'rightShoulder';
    const elKey: SoldierBoneKey = side === -1 ? 'leftElbow' : 'rightElbow';
    addPart(shKey, 'uniform', makeSphere(0.06, 8, 6), 0, 0, 0, 0, 0, 0, 0.95, 1.1, 0.98);
    addPart(shKey, 'vest', makeRoundedBox(0.022, 0.085, 0.065, 0.005), side * 0.052, -0.11, 0);
    if (isEnemy && (variant === 'patrol' || variant === 'tower')) {
      addPart(shKey, 'vest', makeRoundedBox(0.032, 0.115, 0.112, 0.012), side * 0.044, -0.035, 0);
      if (side === 1) {
        addPart(shKey, 'patch', makeBox(0.008, 0.042, 0.055), 0.062, -0.032, 0);
      }
    }
    addPart(shKey, 'uniform', upperArmGeo);

    addPart(elKey, 'gear', makeSphere(0.043, 8, 6));
    addPart(elKey, 'uniform', forearmGeo);
    if (side === -1 && !isEnemy) {
      addPart(elKey, 'metal', makeCyl(0.036, 0.036, 0.022, 8), 0, -0.22, 0);
    }
    // Glove offset = (0, -0.275, 0.008)
    addPart(elKey, 'glove', makeRoundedBox(0.046, 0.068, 0.058, 0.012), 0, -0.275, 0.008);
    addPart(elKey, 'gear', makeRoundedBox(0.048, 0.022, 0.05, 0.006), 0, -0.287, 0.02);
    addPart(elKey, 'glove', makeCyl(0.018, 0.015, 0.048, 8), 0, -0.32, 0.024, Math.PI / 2);
  }

  // --- LEGS ---
  const thighGeo = makeTaperedLimb(0.09, 0.076, 0.06, 0.43, 10);
  const shinGeo = makeTaperedLimb(0.064, 0.056, 0.042, 0.39, 10);
  for (const side of [-1, 1]) {
    const hipKey: SoldierBoneKey = side === -1 ? 'leftHip' : 'rightHip';
    const kneeKey: SoldierBoneKey = side === -1 ? 'leftKnee' : 'rightKnee';
    const ankleKey: SoldierBoneKey = side === -1 ? 'leftAnkle' : 'rightAnkle';

    addPart(hipKey, 'uniform', thighGeo);
    addPart(hipKey, 'uniform', makeRoundedBox(0.036, 0.145, 0.11, 0.008), side * 0.072, -0.21, 0);

    addPart(kneeKey, 'gear', makeRoundedBox(0.088, 0.105, 0.042, 0.016), 0, -0.01, 0.052);
    addPart(kneeKey, 'uniform', shinGeo);

    addPart(ankleKey, 'boot', makeCyl(0.052, 0.054, 0.11, 8), 0, 0.015, 0);
    addPart(ankleKey, 'boot', makeRoundedBox(0.092, 0.068, 0.19, 0.022), 0, -0.052, 0.04);
    addPart(ankleKey, 'boot', makeSphere(0.046, 8, 6), 0, -0.058, 0.125, 0, 0, 0, 0.95, 0.65, 1.15);
    addPart(ankleKey, 'sole', makeRoundedBox(0.098, 0.024, 0.24, 0.008), 0, -0.088, 0.052);
  }

  const shadowMats = new Set<SoldierMatKey>(['uniform', 'shirt', 'vest', 'helmet', 'beret', 'cap']);
  const out = {} as CachedBoneBuckets;
  for (const bone of Object.keys(raw) as SoldierBoneKey[]) {
    const arr: CachedBoneBuckets[SoldierBoneKey] = [];
    // Ensure 'shirt' comes first on spine for predictable child order
    const entries = Array.from(raw[bone].entries());
    entries.sort((a, b) => (a[0] === 'shirt' ? -1 : b[0] === 'shirt' ? 1 : 0));
    for (const [matKey, list] of entries) {
      arr.push({
        geo: mergeNormalizedList(list),
        matKey,
        castShadow: shadowMats.has(matKey),
      });
    }
    out[bone] = arr;
  }

  _soldierBoneCache.set(cacheKey, out);
  return out;
}

function getCachedSoldierLod(
  cacheKey: string,
  isEnemy: boolean,
  variant: 'operator' | 'patrol' | 'guard' | 'tower' | 'sniper',
  colors: {
    uniformHex: number;
    shirtHex: number;
    vestHex: number;
    gearHex: number;
    bootHex: number;
    skinHex: number;
    helmetHex: number;
    beretHex: number;
  }
) {
  const existing = _soldierLodCache.get(cacheKey);
  if (existing) return existing;

  const hipsParts: THREE.BufferGeometry[] = [];
  const spineParts: THREE.BufferGeometry[] = [];
  const headParts: THREE.BufferGeometry[] = [];

  // Hips + Legs merged into 1 mesh in hips local space
  hipsParts.push(normalizeGeoForMerge(makeBox(0.32, 0.16, 0.22), 0, 0.01, 0, 0, 0, 0, 1, 1, 1, colors.uniformHex));
  hipsParts.push(normalizeGeoForMerge(makeBox(0.34, 0.06, 0.24), 0, 0.06, 0, 0, 0, 0, 1, 1, 1, colors.gearHex));
  for (const side of [-1, 1]) {
    hipsParts.push(normalizeGeoForMerge(makeCyl(0.082, 0.058, 0.43, 6), side * 0.104, -0.235, 0, 0, 0, 0, 1, 1, 1, colors.uniformHex));
    hipsParts.push(normalizeGeoForMerge(makeCyl(0.058, 0.044, 0.39, 6), side * 0.104, -0.645, 0, 0, 0, 0, 1, 1, 1, colors.uniformHex));
    hipsParts.push(normalizeGeoForMerge(makeBox(0.095, 0.11, 0.21), side * 0.104, -0.88, 0.04, 0, 0, 0, 1, 1, 1, colors.bootHex));
  }

  // Spine + Plate Carrier + Backpack + Arms + Carbine silhouette merged into 1 mesh in spine local space
  spineParts.push(normalizeGeoForMerge(makeBox(0.34, 0.46, 0.22), 0, 0.25, 0, 0, 0, 0, 1, 1, 1, colors.shirtHex));
  spineParts.push(normalizeGeoForMerge(makeBox(0.28, 0.32, 0.27), 0, 0.28, 0, 0, 0, 0, 1, 1, 1, colors.vestHex));
  spineParts.push(normalizeGeoForMerge(makeBox(0.26, 0.36, 0.14), 0, 0.275, -0.205, 0, 0, 0, 1, 1, 1, colors.vestHex));
  for (const side of [-1, 1]) {
    spineParts.push(normalizeGeoForMerge(makeCyl(0.056, 0.042, 0.28, 6), side * 0.22, 0.275, 0, 0, 0, 0, 1, 1, 1, colors.uniformHex));
    spineParts.push(normalizeGeoForMerge(makeCyl(0.042, 0.032, 0.26, 6), side * 0.18, 0.16, 0.14, -Math.PI * 0.35, 0, side * -0.18, 1, 1, 1, colors.uniformHex));
  }
  spineParts.push(normalizeGeoForMerge(makeBox(0.05, 0.09, 0.62), 0.06, 0.22, 0.32, 0, -0.18, 0, 1, 1, 1, 0x1c1e20));

  // Head + Headgear merged into 1 mesh in head local space
  headParts.push(normalizeGeoForMerge(makeSphere(0.095, 8, 6), 0, 0.145, 0, 0, 0, 0, 0.88, 1.06, 0.98, colors.skinHex));
  if (isEnemy) {
    headParts.push(normalizeGeoForMerge(makeBox(0.14, 0.036, 0.04), 0, 0.156, 0.088, 0, 0, 0, 1, 1, 1, 0x18252d));
  }
  if (isEnemy && variant === 'guard') {
    headParts.push(normalizeGeoForMerge(makeSphere(0.105, 8, 6), 0.015, 0.175, -0.005, 0, 0, -0.18, 1, 0.65, 1, colors.beretHex));
  } else {
    headParts.push(normalizeGeoForMerge(makeSphere(0.114, 8, 6), 0, 0.172, -0.008, -0.1, 0, 0, 0.94, 0.65, 1.08, colors.helmetHex));
  }

  const lod = {
    hipsGeo: mergeNormalizedList(hipsParts),
    spineGeo: mergeNormalizedList(spineParts),
    headGeo: mergeNormalizedList(headParts),
  };
  _soldierLodCache.set(cacheKey, lod);
  return lod;
}

export function setSoldierLod(rig: SoldierRig, useLod: boolean) {
  if (rig.isLodActive === useLod) return;
  rig.isLodActive = useLod;
  for (let i = 0; i < rig.detailMeshes.length; i++) {
    rig.detailMeshes[i].visible = !useLod;
  }
  for (let i = 0; i < rig.lodMeshes.length; i++) {
    rig.lodMeshes[i].visible = useLod;
  }
  rig.contactShadow.visible = !useLod;
}

export function buildSoldierModel(
  textures: TacticalTextureBank,
  isEnemy: boolean,
  variant: 'operator' | 'patrol' | 'guard' | 'tower' | 'sniper' = 'operator',
  appearance?: PlayerAppearance
): SoldierRig {
  const root = new THREE.Group();
  const clothCfg = !isEnemy && appearance
    ? CLOTHING_OPTIONS.find((c) => c.id === appearance.clothing) ?? CLOTHING_OPTIONS[0]
    : CLOTHING_OPTIONS[0];
  const operatorSkinHex = !isEnemy && appearance ? SKIN_TONE_HEX[appearance.skinTone] : 0xd2a484;
  const operatorHairColor = !isEnemy && appearance ? appearance.hairColor : '#1a1817';
  const hairStyle = !isEnemy && appearance ? appearance.hairstyle : 'helmet_nvg';

  // Calibrated PBR Materials (enemies reuse shared variant bundles to cut Android shader/RAM overhead)
  const enemyMats = isEnemy ? getSharedEnemyMaterials(textures, variant) : null;
  const uniformMat = enemyMats
    ? enemyMats.uniformMat
    : new THREE.MeshStandardMaterial({
        map: textures.camoUniform,
        color: appearance ? clothCfg.pantsHex : 0xffffff,
        roughness: 0.88,
        metalness: 0.03,
      });

  const shirtTorsoMat = enemyMats
    ? enemyMats.shirtTorsoMat
    : new THREE.MeshStandardMaterial({
        color: clothCfg.shirtHex,
        roughness: 0.84,
        metalness: 0.04,
      });

  const vestMat = enemyMats
    ? enemyMats.vestMat
    : new THREE.MeshStandardMaterial({
        color: clothCfg.vestHex,
        roughness: 0.76,
        metalness: 0.08,
      });

  const gearMat = enemyMats
    ? enemyMats.gearMat
    : new THREE.MeshStandardMaterial({
        color: clothCfg.gearHex,
        roughness: 0.72,
        metalness: 0.12,
      });

  const gloveMat = enemyMats
    ? enemyMats.gloveMat
    : new THREE.MeshStandardMaterial({
        color: 0x322f28,
        roughness: 0.65,
        metalness: 0.08,
      });

  const bootMat = enemyMats
    ? enemyMats.bootMat
    : new THREE.MeshStandardMaterial({
        color: 0x3c3226,
        roughness: 0.58,
        metalness: 0.1,
      });

  const skinMat = enemyMats
    ? enemyMats.skinMat
    : new THREE.MeshStandardMaterial({
        color: operatorSkinHex,
        roughness: 0.54,
        metalness: 0.02,
      });

  const stubbleMat = enemyMats
    ? enemyMats.stubbleMat
    : new THREE.MeshStandardMaterial({
        color: appearance?.skinTone === 'deep' ? 0x452b1d : 0x8f6b55,
        roughness: 0.75,
        metalness: 0.02,
      });

  const hairEyeMat = enemyMats
    ? enemyMats.hairEyeMat
    : new THREE.MeshStandardMaterial({
        color: new THREE.Color(operatorHairColor),
        roughness: 0.62,
        metalness: 0.06,
      });

  const helmetMat = enemyMats
    ? enemyMats.helmetMat
    : new THREE.MeshStandardMaterial({
        color: clothCfg.helmetHex,
        roughness: 0.62,
        metalness: 0.16,
      });

  const capMat =
    !isEnemy && hairStyle === 'tactical_cap'
      ? new THREE.MeshStandardMaterial({
          color: clothCfg.helmetHex,
          roughness: 0.78,
          metalness: 0.06,
        })
      : helmetMat;

  const matLookup: Record<SoldierMatKey, THREE.Material> = {
    uniform: uniformMat,
    shirt: shirtTorsoMat,
    vest: vestMat,
    gear: gearMat,
    glove: gloveMat,
    boot: bootMat,
    sole: getSharedSoleMat(),
    skin: skinMat,
    stubble: stubbleMat,
    hairEye: hairEyeMat,
    sclera: getSharedScleraMat(),
    metal: getSharedMetalGearMat(),
    visor: getSharedVisorMat(),
    mask: enemyMats ? enemyMats.maskMat : gearMat,
    helmet: helmetMat,
    beret: enemyMats ? enemyMats.beretMat : helmetMat,
    patch: enemyMats ? enemyMats.iffPatchMat : getSharedAlliedPatchMat(),
    cap: capMat,
  };

  // Ground contact shadow disc at y = 0.025
  const contactShadow = new THREE.Mesh(
    getCachedGeo('s:contact_plane', () => new THREE.PlaneGeometry(1.15, 1.15)),
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      depthWrite: false,
      opacity: 0.78,
    })
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.025;
  root.add(contactShadow);

  // Skeleton hierarchy (preserving exact names & pivots for all animations)
  const hips = new THREE.Group();
  hips.position.y = 0.93;
  root.add(hips);

  const spine = new THREE.Group();
  spine.position.y = 0.08;
  hips.add(spine);

  const head = new THREE.Group();
  head.position.set(0, 0.49, 0.01);
  spine.add(head);

  const leftShoulder = new THREE.Group();
  leftShoulder.position.set(-0.215, 0.415, 0);
  spine.add(leftShoulder);
  const leftElbow = new THREE.Group();
  leftElbow.position.set(0, -0.28, 0);
  leftShoulder.add(leftElbow);

  const rightShoulder = new THREE.Group();
  rightShoulder.position.set(0.215, 0.415, 0);
  spine.add(rightShoulder);
  const rightElbow = new THREE.Group();
  rightElbow.position.set(0, -0.28, 0);
  rightShoulder.add(rightElbow);

  const leftHip = new THREE.Group();
  leftHip.position.set(-0.104, -0.02, 0);
  hips.add(leftHip);
  const leftKnee = new THREE.Group();
  leftKnee.position.set(0, -0.43, 0);
  leftHip.add(leftKnee);
  const leftAnkle = new THREE.Group();
  leftAnkle.position.set(0, -0.39, 0);
  leftKnee.add(leftAnkle);

  const rightHip = new THREE.Group();
  rightHip.position.set(0.104, -0.02, 0);
  hips.add(rightHip);
  const rightKnee = new THREE.Group();
  rightKnee.position.set(0, -0.43, 0);
  rightHip.add(rightKnee);
  const rightAnkle = new THREE.Group();
  rightAnkle.position.set(0, -0.39, 0);
  rightKnee.add(rightAnkle);

  const boneMap: Record<SoldierBoneKey, THREE.Group> = {
    hips,
    spine,
    head,
    leftShoulder,
    leftElbow,
    rightShoulder,
    rightElbow,
    leftHip,
    leftKnee,
    leftAnkle,
    rightHip,
    rightKnee,
    rightAnkle,
  };

  const detailMeshes: THREE.Object3D[] = [];
  const cachedBones = getCachedSoldierBones(isEnemy, variant, hairStyle);
  for (const boneKey of Object.keys(cachedBones) as SoldierBoneKey[]) {
    const parent = boneMap[boneKey];
    const list = cachedBones[boneKey];
    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      const mesh = new THREE.Mesh(item.geo, matLookup[item.matKey]);
      mesh.castShadow = item.castShadow;
      mesh.receiveShadow = true;
      if (boneKey === 'spine' && item.matKey === 'shirt') {
        mesh.userData.isTorsoMesh = true;
      }
      parent.add(mesh);
      detailMeshes.push(mesh);
    }
  }

  // 3-mesh Articulated Distant LOD (pelvis/legs, torso/arms/weapon, head)
  const lodCacheKey = isEnemy
    ? `enemy:${variant}`
    : `player:${hairStyle}:${clothCfg.id}:${appearance?.skinTone ?? 'tan'}`;
  const lodData = getCachedSoldierLod(lodCacheKey, isEnemy, variant, {
    uniformHex: enemyMats ? (variant === 'sniper' ? 0x4b5644 : 0x56594f) : clothCfg.pantsHex,
    shirtHex: enemyMats ? (variant === 'sniper' ? 0x273026 : 0x2d322e) : clothCfg.shirtHex,
    vestHex: enemyMats
      ? (variant === 'sniper' ? 0x252d24 : variant === 'tower' ? 0x2a302a : variant === 'guard' ? 0x352e2a : 0x3b3831)
      : clothCfg.vestHex,
    gearHex: enemyMats ? 0x232524 : clothCfg.gearHex,
    bootHex: enemyMats ? 0x1c1c1b : 0x3c3226,
    skinHex: enemyMats ? 0xc79a7b : operatorSkinHex,
    helmetHex: enemyMats
      ? (variant === 'sniper' ? 0x222922 : variant === 'tower' ? 0x262a28 : 0x2c302e)
      : clothCfg.helmetHex,
    beretHex: 0x4b1f1f,
  });
  const lodMat = getSharedLodMat();
  const hipsLod = new THREE.Mesh(lodData.hipsGeo, lodMat);
  hipsLod.castShadow = true;
  hipsLod.receiveShadow = true;
  hipsLod.visible = false;
  hipsLod.userData.isLodMesh = true;
  hips.add(hipsLod);

  const spineLod = new THREE.Mesh(lodData.spineGeo, lodMat);
  spineLod.castShadow = true;
  spineLod.receiveShadow = true;
  spineLod.visible = false;
  spineLod.userData.isLodMesh = true;
  spine.add(spineLod);

  const headLod = new THREE.Mesh(lodData.headGeo, lodMat);
  headLod.castShadow = false;
  headLod.receiveShadow = true;
  headLod.visible = false;
  headLod.userData.isLodMesh = true;
  head.add(headLod);

  const lodMeshes: THREE.Object3D[] = [hipsLod, spineLod, headLod];

  // Hitboxes (invisible) cleanly separated into head, body, and limbs — shared geometry/material
  const sharedHitMat = getSharedHitboxMaterial();
  const headHitbox = new THREE.Mesh(getSharedHeadHitGeo(), sharedHitMat);
  headHitbox.position.set(0, 0.145, 0);
  headHitbox.userData = { hitPart: 'head', sharedResource: true };
  head.add(headHitbox);

  const bodyHitbox = new THREE.Mesh(getSharedBodyHitGeo(), sharedHitMat);
  bodyHitbox.position.set(0, -0.22, 0);
  bodyHitbox.userData = { hitPart: 'body', sharedResource: true };
  spine.add(bodyHitbox);

  const limbHitboxes: THREE.Mesh[] = [];
  const leftArmHit = new THREE.Mesh(getSharedArmHitGeo(), sharedHitMat);
  leftArmHit.position.set(0, -0.26, 0);
  leftArmHit.userData = { hitPart: 'limb', sharedResource: true };
  leftShoulder.add(leftArmHit);
  limbHitboxes.push(leftArmHit);

  const rightArmHit = new THREE.Mesh(getSharedArmHitGeo(), sharedHitMat);
  rightArmHit.position.set(0, -0.26, 0);
  rightArmHit.userData = { hitPart: 'limb', sharedResource: true };
  rightShoulder.add(rightArmHit);
  limbHitboxes.push(rightArmHit);

  for (const leg of [
    { hip: leftHip, knee: leftKnee },
    { hip: rightHip, knee: rightKnee },
  ]) {
    const thighHit = new THREE.Mesh(getSharedLegHitGeo(), sharedHitMat);
    thighHit.position.set(0, -0.22, 0);
    thighHit.userData = { hitPart: 'limb', sharedResource: true };
    leg.hip.add(thighHit);
    limbHitboxes.push(thighHit);

    const shinHit = new THREE.Mesh(getSharedLegHitGeo(), sharedHitMat);
    shinHit.position.set(0, -0.20, 0);
    shinHit.userData = { hitPart: 'limb', sharedResource: true };
    leg.knee.add(shinHit);
    limbHitboxes.push(shinHit);
  }

  // Weapon Mount (hand) + Back/Hip Holster Mounts for physical weapon stow/draw
  const weaponMount = new THREE.Group();
  weaponMount.position.set(0, -0.29, 0.035);
  rightElbow.add(weaponMount);

  const backHolsterPivot = new THREE.Group();
  backHolsterPivot.position.set(0.02, 0.28, -0.315);
  backHolsterPivot.rotation.set(0, 0, -0.48);
  spine.add(backHolsterPivot);

  const backHolsterMount = new THREE.Group();
  backHolsterMount.position.set(0, 0.04, 0);
  backHolsterMount.rotation.set(Math.PI * 0.5, Math.PI, 0);
  backHolsterPivot.add(backHolsterMount);

  const hipHolsterMount = new THREE.Group();
  hipHolsterMount.position.set(0.205, -0.035, 0.015);
  hipHolsterMount.rotation.set(Math.PI * 0.56, 0, -0.06);
  hips.add(hipHolsterMount);

  const weaponCarrier = new THREE.Group();
  weaponMount.add(weaponCarrier);

  // Sub-group holding weapon meshes so toggling LOD hides gun meshes while keeping muzzleFlash active
  const weaponModelsHolder = new THREE.Group();
  weaponCarrier.add(weaponModelsHolder);
  detailMeshes.push(weaponModelsHolder);

  const carbineBuilt = buildWeaponMesh('carbine');
  const dmrBuilt = buildWeaponMesh('dmr');
  const pistolBuilt = buildWeaponMesh('pistol');
  const smgBuilt = buildWeaponMesh('smg');
  const shotgunBuilt = buildWeaponMesh('shotgun');

  dmrBuilt.group.visible = false;
  pistolBuilt.group.visible = false;
  smgBuilt.group.visible = false;
  shotgunBuilt.group.visible = false;

  weaponModelsHolder.add(
    carbineBuilt.group,
    dmrBuilt.group,
    pistolBuilt.group,
    smgBuilt.group,
    shotgunBuilt.group
  );

  // Floating subtle Alert Indicator ('!') above enemy head
  let alertIndicator: THREE.Group | null = null;
  let alertMaterial: THREE.MeshBasicMaterial | null = null;
  if (isEnemy) {
    alertIndicator = new THREE.Group();
    alertIndicator.position.set(0, 2.08, 0);
    alertIndicator.visible = false;
    alertMaterial = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.92,
      depthTest: false,
    });
    const bar = new THREE.Mesh(makeBox(0.045, 0.14, 0.02), alertMaterial);
    bar.position.y = 0.055;
    bar.userData.ignoreThermal = true;
    const dot = new THREE.Mesh(makeBox(0.045, 0.045, 0.02), alertMaterial);
    dot.position.y = -0.055;
    dot.userData.ignoreThermal = true;
    alertIndicator.add(bar, dot);
    root.add(alertIndicator);
  }

  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.copy(carbineBuilt.muzzle.position);
  weaponCarrier.add(muzzlePoint);

  const muzzleFlash = new THREE.Group();
  const flashMat = getSharedFlashMat();
  const flashCore = new THREE.Mesh(
    getCachedGeo('s:flash_core', () => new THREE.ConeGeometry(0.038, 0.16, 6)),
    flashMat
  );
  flashCore.rotation.x = Math.PI / 2;
  flashCore.position.z = 0.075;
  flashCore.userData.ignoreThermal = true;
  muzzleFlash.add(flashCore);

  const flashVaneGeo = getCachedGeo('s:flash_vane', () => new THREE.PlaneGeometry(0.11, 0.036));
  for (let i = 0; i < 3; i++) {
    const vane = new THREE.Mesh(flashVaneGeo, flashMat);
    vane.rotation.z = (i * Math.PI) / 3;
    vane.position.z = 0.02;
    vane.userData.ignoreThermal = true;
    muzzleFlash.add(vane);
  }
  muzzleFlash.position.copy(muzzlePoint.position);
  muzzleFlash.visible = false;
  weaponCarrier.add(muzzleFlash);

  return {
    root,
    hips,
    spine,
    head,
    leftShoulder,
    leftElbow,
    rightShoulder,
    rightElbow,
    leftHip,
    leftKnee,
    leftAnkle,
    rightHip,
    rightKnee,
    rightAnkle,
    weaponMount,
    weaponCarrier,
    backHolsterMount,
    hipHolsterMount,
    muzzlePoint,
    muzzleFlash,
    alertIndicator,
    alertMaterial,
    weaponMeshes: {
      carbine: carbineBuilt.group,
      dmr: dmrBuilt.group,
      pistol: pistolBuilt.group,
      smg: smgBuilt.group,
      shotgun: shotgunBuilt.group,
    },
    weaponMags: {
      carbine: {
        mesh: carbineBuilt.magMesh,
        restPos: carbineBuilt.magRestPos,
        restRotX: carbineBuilt.magRestRotX,
      },
      dmr: {
        mesh: dmrBuilt.magMesh,
        restPos: dmrBuilt.magRestPos,
        restRotX: dmrBuilt.magRestRotX,
      },
      pistol: {
        mesh: pistolBuilt.magMesh,
        restPos: pistolBuilt.magRestPos,
        restRotX: pistolBuilt.magRestRotX,
      },
      smg: {
        mesh: smgBuilt.magMesh,
        restPos: smgBuilt.magRestPos,
        restRotX: smgBuilt.magRestRotX,
      },
      shotgun: {
        mesh: shotgunBuilt.magMesh,
        restPos: shotgunBuilt.magRestPos,
        restRotX: shotgunBuilt.magRestRotX,
      },
    },
    shotgunPump: shotgunBuilt.pumpMesh,
    headHitbox,
    bodyHitbox,
    limbHitboxes,
    contactShadow,
    detailMeshes,
    lodMeshes,
    isLodActive: false,
    blend: {
      crouch: 0,
      prone: 0,
      aim: 0,
      sprint: 0,
      cover: 0,
      speed: 0,
      turnLean: 0,
      turnSpin: 0,
      jump: 0,
      fall: 0,
      vault: 0,
      landDip: 0,
      gaitPhase: 0,
      aimYaw: 0,
      stagger: 0,
      wounded: 0,
      firePose: 0,
      investigate: 0,
      alertReact: 0,
      holster: 0,
    },
  };
}

const ALL_WEAPON_IDS: readonly WeaponId[] = ['carbine', 'dmr', 'pistol', 'smg', 'shotgun'];

export function setActiveWeaponMesh(rig: SoldierRig, weapon: WeaponId) {
  rig.weaponMeshes.carbine.visible = weapon === 'carbine';
  rig.weaponMeshes.dmr.visible = weapon === 'dmr';
  rig.weaponMeshes.pistol.visible = weapon === 'pistol';
  rig.weaponMeshes.smg.visible = weapon === 'smg';
  rig.weaponMeshes.shotgun.visible = weapon === 'shotgun';
  for (let i = 0; i < ALL_WEAPON_IDS.length; i++) {
    const mag = rig.weaponMags[ALL_WEAPON_IDS[i]];
    if (mag) {
      mag.mesh.visible = true;
      mag.mesh.position.copy(mag.restPos);
      mag.mesh.rotation.x = mag.restRotX;
    }
  }
  const muzzleZ =
    weapon === 'carbine'
      ? 0.635
      : weapon === 'dmr'
        ? 0.745
        : weapon === 'shotgun'
          ? 0.585
          : weapon === 'smg'
            ? 0.43
            : 0.28;
  rig.muzzlePoint.position.set(0, weapon === 'shotgun' ? 0.036 : 0.026, muzzleZ);
  rig.muzzleFlash.position.copy(rig.muzzlePoint.position);
}

export function disposeSoldierRig(rig: SoldierRig) {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  rig.root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const m = obj as THREE.Mesh;
      if (m.userData?.sharedResource || m.userData?.isLodMesh) return;
      if (m.geometry && !m.geometry.userData?.sharedResource) geometries.add(m.geometry);
      if (Array.isArray(m.material)) {
        for (const mt of m.material) {
          if (mt && !mt.userData?.sharedResource) materials.add(mt);
        }
      } else if (m.material && !m.material.userData?.sharedResource) {
        materials.add(m.material);
      }
    }
  });
  for (const g of geometries) {
    try {
      g.dispose();
    } catch {
      // ignore already-disposed geometry
    }
  }
  for (const mt of materials) {
    try {
      mt.dispose();
    } catch {
      // ignore already-disposed material
    }
  }
}

export function updateSoldierPose(rig: SoldierRig, p: PoseParams) {
  const st = resolveCharacterState({
    dead: p.dead,
    grounded: !p.airborne,
    verticalVel: p.verticalVel ?? 0,
    speedRatio: p.speedRatio,
    sprinting: p.sprinting ?? p.speedRatio > 0.78,
    walking: p.walking,
    crouching: p.crouching,
    prone: Boolean(p.prone),
    vaulting: Boolean(p.vaulting),
    aiming: p.aiming,
    firing: Boolean(p.firing) || p.recoil > 0.08,
    reloading: p.reloading,
    switching: Boolean(p.switching),
    healing: Boolean(p.healing),
    holstered: Boolean(p.holstered),
    hitStagger: p.hitStagger ?? 0,
    weaponId: p.weaponId,
  });

  if (st.isDead) {
    rig.muzzleFlash.visible = false;
    if (rig.alertIndicator) {
      rig.alertIndicator.visible = false;
    }

    const t = Math.min(1, Math.max(0, p.deathProgress));
    const buckle = Math.min(1, t / 0.36);
    const collapse = Math.max(0, (t - 0.32) / 0.68);
    const easeBuckle = 1 - Math.pow(1 - buckle, 2);
    const easeCollapse = 1 - Math.pow(1 - collapse, 2.2);
    const dirRoll = THREE.MathUtils.clamp(p.hitDirX ?? 0, -1, 1);

    // Stage 1: knees buckle & torso drops; Stage 2: smooth directional laydown onto terrain
    rig.hips.position.y =
      0.93 - easeBuckle * 0.28 - easeCollapse * 0.51; // settles cleanly at y=0.14
    rig.hips.rotation.x = THREE.MathUtils.lerp(0.18 * easeBuckle, -Math.PI * 0.48, easeCollapse);
    rig.hips.rotation.y = THREE.MathUtils.lerp(0, 0.14 + dirRoll * 0.16, easeCollapse);
    rig.hips.rotation.z = THREE.MathUtils.lerp(0.08 * easeBuckle, 0.22 + dirRoll * 0.14, easeCollapse);

    rig.spine.rotation.set(
      THREE.MathUtils.lerp(0.24 * easeBuckle, -0.06, easeCollapse),
      THREE.MathUtils.lerp(0.1, -0.08 + dirRoll * 0.12, easeCollapse),
      THREE.MathUtils.lerp(0, -0.1 - dirRoll * 0.08, easeCollapse)
    );
    rig.head.rotation.set(
      THREE.MathUtils.lerp(0.18 * easeBuckle, -0.22, easeCollapse),
      THREE.MathUtils.lerp(0, 0.24 - dirRoll * 0.15, easeCollapse),
      0
    );

    rig.leftHip.rotation.set(-0.35 * easeBuckle + 0.48 * easeCollapse, 0, -0.14 * easeCollapse);
    rig.leftKnee.rotation.set(0.95 * easeBuckle - 0.62 * easeCollapse, 0, 0);
    rig.leftAnkle.rotation.set(-0.22 * easeBuckle + 0.55 * easeCollapse, 0, 0);

    rig.rightHip.rotation.set(-0.22 * easeBuckle + 0.1 * easeCollapse, 0, 0.18 * easeCollapse);
    rig.rightKnee.rotation.set(0.68 * easeBuckle - 0.52 * easeCollapse, 0, 0);
    rig.rightAnkle.rotation.set(-0.18 * easeBuckle + 0.52 * easeCollapse, 0, 0);

    rig.rightShoulder.rotation.set(-0.35 * easeBuckle + 0.15 * easeCollapse, -0.2, -0.26 * easeCollapse);
    rig.rightElbow.rotation.set(-0.85 * (1 - easeCollapse * 0.55), 0.12, 0);
    rig.leftShoulder.rotation.set(-0.28 * easeBuckle + 0.22 * easeCollapse, 0.25, 0.34 * easeCollapse);
    rig.leftElbow.rotation.set(-0.68 * (1 - easeCollapse * 0.6), -0.15, 0);

    const deadWeaponId: WeaponId = p.weaponId ?? 'carbine';
    const isStowedOnDeath = Boolean(p.holstered) || (p.holsterProgress ?? 0) >= 0.52;
    const deadStowMount = deadWeaponId === 'pistol' ? rig.hipHolsterMount : rig.backHolsterMount;
    const deadWeaponTargetParent = isStowedOnDeath ? deadStowMount : rig.weaponMount;
    if (rig.weaponCarrier.parent !== deadWeaponTargetParent) {
      deadWeaponTargetParent.add(rig.weaponCarrier);
    }
    if (!isStowedOnDeath) {
      rig.weaponMount.position.set(-0.02, -0.26 - 0.04 * easeCollapse, 0.04);
      rig.weaponMount.rotation.set(0.28 * easeCollapse, -0.35 * easeCollapse, 0.32 * easeCollapse);
    }

    const shadowMat = rig.contactShadow.material as THREE.MeshBasicMaterial;
    shadowMat.opacity = 0.72 * (1 - easeCollapse * 0.25);
    rig.contactShadow.scale.setScalar(1 + easeCollapse * 0.58);
    return;
  }

  // Android offscreen/distant animation culling (keep firing & switching responsive)
  if (p.culled && !st.isFiring && !st.isSwitching) {
    return;
  }

  const dt = Math.min(0.05, Math.max(0.001, p.delta));
  const b = rig.blend;
  const isVaulting = st.isVaulting;
  const isAirborne = st.isAirborne;
  const isProne = st.isProne;
  const isSprinting = st.isSprinting;
  const isFiring = st.isFiring;
  const absTurn = Math.abs(p.turnRate);

  b.crouch = THREE.MathUtils.damp(b.crouch, st.isCrouching ? 1 : 0, 12, dt);
  b.prone = THREE.MathUtils.damp(b.prone, isProne ? 1 : 0, 10, dt);
  b.aim = THREE.MathUtils.damp(b.aim, st.isAiming ? 1 : 0, 14, dt);
  b.sprint = THREE.MathUtils.damp(
    b.sprint,
    Boolean(p.sprinting) && !isProne && !st.isCrouching && !isVaulting && !st.isAiming
      ? isAirborne
        ? 0.92
        : 1
      : 0,
    isAirborne ? 6.5 : 11,
    dt
  );
  b.cover = THREE.MathUtils.damp(
    b.cover,
    p.inCover && !isAirborne && !isProne && !isVaulting ? 1 : 0,
    10,
    dt
  );
  b.speed = THREE.MathUtils.damp(
    b.speed,
    isAirborne
      ? isSprinting
        ? Math.max(0.72, st.effectiveSpeedRatio * 0.85)
        : Math.max(0.18, st.effectiveSpeedRatio * 0.5)
      : st.effectiveSpeedRatio,
    isAirborne ? 7 : 13,
    dt
  );
  b.firePose = THREE.MathUtils.damp(b.firePose, isFiring ? 1 : 0, isFiring ? 22 : 9, dt);
  b.turnLean = THREE.MathUtils.damp(
    b.turnLean,
    THREE.MathUtils.clamp(p.turnRate * 0.052, -0.15, 0.15) * (1 - b.prone * 0.85),
    11,
    dt
  );
  b.turnSpin = THREE.MathUtils.damp(
    b.turnSpin,
    !isAirborne && !isProne && !isVaulting && st.effectiveSpeedRatio < 0.12 && absTurn > 0.35
      ? Math.min(1, absTurn / 5.5)
      : 0,
    12,
    dt
  );
  b.jump = THREE.MathUtils.damp(b.jump, isAirborne ? 1 : 0, 14, dt);
  b.fall = THREE.MathUtils.damp(b.fall, st.isFalling ? 1 : 0, 10, dt);
  b.vault = THREE.MathUtils.damp(b.vault, isVaulting ? 1 : 0, 18, dt);
  b.landDip = THREE.MathUtils.damp(b.landDip, p.landingImpact ?? 0, 16, dt);
  b.aimYaw = THREE.MathUtils.damp(b.aimYaw, THREE.MathUtils.clamp(p.aimYawOffset ?? 0, -0.45, 0.45), 14, dt);
  b.stagger = THREE.MathUtils.damp(b.stagger, p.hitStagger ?? 0, 18, dt);
  b.wounded = THREE.MathUtils.damp(b.wounded, p.wounded ? 1 : 0, 6, dt);
  b.investigate = THREE.MathUtils.damp(
    b.investigate,
    p.investigating && !st.isAiming && !st.isSprinting && !st.isProne ? 1 : 0,
    9,
    dt
  );
  b.alertReact = THREE.MathUtils.damp(b.alertReact, p.alertReacting ? 1 : 0, 20, dt);
  const targetHolster =
    typeof p.holsterProgress === 'number'
      ? THREE.MathUtils.clamp(p.holsterProgress, 0, 1)
      : p.holstered
        ? 1
        : 0;
  b.holster = THREE.MathUtils.damp(b.holster, targetHolster, 15, dt);

  // Continuous phase-integrated gait prevents stride jumps across Idle -> Walk -> Run -> Sprint -> Jump -> Landing
  const freq = THREE.MathUtils.lerp(7.2, 13.6, Math.min(1.15, b.speed));
  const airPhaseScale = THREE.MathUtils.lerp(1, isSprinting ? 0.32 : 0.16, b.jump);
  b.gaitPhase += dt * (b.speed > 0.03 ? freq * airPhaseScale : b.turnSpin > 0.04 ? 8.2 : 0);
  const walkCycle = b.gaitPhase;

  const stride = b.speed * THREE.MathUtils.lerp(0.46, 0.84, b.sprint) * (1 - b.crouch * 0.36) * (1 - b.jump * 0.78);
  const turnShuffle = b.turnSpin * 0.18 * (1 - b.jump);
  const idleFactor = Math.max(0, 1 - b.speed * 4) * (1 - b.jump) * (1 - b.vault);
  const breathe = Math.sin(p.time * 2.1) * 0.014;
  const idleWeightShift = Math.sin(p.time * 0.95) * 0.018 * idleFactor;

  // Vault phase curves
  const vProg = THREE.MathUtils.clamp(p.vaultProgress ?? 0, 0, 1);
  const vaultArc = Math.sin(vProg * Math.PI) * b.vault;
  const vaultFwdTilt = vaultArc * 0.42;

  // Crouch, prone, landing compression, & subtle impact flinch dip (monotonic Crouch <-> Prone continuity)
  const staggerDip = b.stagger * (p.hitPart === 'explosion' ? 0.056 : p.hitPart === 'heavy' ? 0.048 : 0.038);
  const sprintLandDamp = 1 - b.sprint * 0.28;
  const stanceDrop = Math.max(b.crouch * 0.30, b.prone * 0.30);
  const crouchDrop = stanceDrop + b.cover * 0.05 + b.landDip * 0.11 * sprintLandDamp + staggerDip;
  const bob =
    (Math.abs(Math.sin(walkCycle)) * stride * 0.068 + Math.abs(Math.sin(walkCycle)) * turnShuffle * 0.025) *
    (1 - b.prone) *
    (1 - b.vault);
  const crawlBob = Math.abs(Math.sin(walkCycle * 0.85)) * b.speed * 0.022 * b.prone;

  const uprightHipsY = 0.93 - crouchDrop + bob + vaultArc * 0.08 - b.fall * 0.035;
  rig.hips.position.y = THREE.MathUtils.lerp(uprightHipsY, 0.22 + crawlBob, b.prone);
  rig.hips.rotation.x = THREE.MathUtils.lerp(
    b.crouch * 0.15 +
      b.cover * 0.08 +
      b.jump * THREE.MathUtils.lerp(0.11, 0.16, b.sprint) +
      b.fall * 0.09 +
      vaultFwdTilt,
    Math.PI * 0.44,
    b.prone
  );
  rig.hips.rotation.y =
    (idleWeightShift * 0.8 + Math.sin(walkCycle) * stride * 0.08) * (1 - b.prone) +
    Math.sin(walkCycle * 0.85) * b.speed * 0.08 * b.prone;
  rig.hips.rotation.z = b.turnLean * 0.45 + idleWeightShift * 0.5 * (1 - b.prone);

  // Articulated legs + knee bend + ankle compensation + athletic Jump/Fall brace & prone crawl
  const legSwingL = Math.sin(walkCycle) * (stride + turnShuffle) * (1 - b.prone);
  const legSwingR = Math.sin(walkCycle + Math.PI) * (stride + turnShuffle) * (1 - b.prone);
  const impactKneeBoost = p.hitPart === 'explosion' ? 1.45 : p.hitPart === 'heavy' ? 1.28 : 1.0;
  const crouchHipFlex = b.crouch * 0.70 + b.landDip * 0.24 * sprintLandDamp + b.stagger * 0.08 * impactKneeBoost;
  const crouchKneeBend = b.crouch * 1.20 + b.landDip * 0.46 * sprintLandDamp + b.stagger * 0.14 * impactKneeBoost;

  const takeoffBlend = isAirborne
    ? THREE.MathUtils.clamp((p.verticalVel ?? 0) / 5.5, 0, 1) * b.jump
    : 0;
  const fallBrace = b.fall * (1 - takeoffBlend * 0.6);
  const tuckBlend = b.jump * (1 - takeoffBlend * 0.45) * (1 - fallBrace * 0.35);
  const sprintAir = b.jump * b.sprint;

  const jumpHipL =
    tuckBlend * 0.54 + takeoffBlend * 0.22 + sprintAir * 0.18 + fallBrace * 0.34 + vaultArc * 0.95;
  const jumpKneeL =
    tuckBlend * 0.98 + takeoffBlend * 0.25 + sprintAir * 0.12 + fallBrace * 0.74 + vaultArc * 1.28;
  const jumpHipR =
    tuckBlend * (0.20 - sprintAir * 0.28) - takeoffBlend * 0.14 + fallBrace * 0.18 + vaultArc * 0.52;
  const jumpKneeR =
    tuckBlend * (0.72 - sprintAir * 0.16) + takeoffBlend * 0.16 + fallBrace * 0.66 + vaultArc * 0.98;

  const crawlKickL = Math.max(0, Math.sin(walkCycle * 0.85)) * b.speed * 0.36 * b.prone;
  const crawlKickR = Math.max(0, Math.sin(walkCycle * 0.85 + Math.PI)) * b.speed * 0.36 * b.prone;

  rig.leftHip.rotation.x = THREE.MathUtils.lerp(
    -legSwingL - crouchHipFlex - jumpHipL,
    0.08 + crawlKickL * 0.4,
    b.prone
  );
  rig.leftHip.rotation.z = THREE.MathUtils.lerp(
    idleWeightShift * -0.4 - fallBrace * 0.08,
    -0.14 - crawlKickL * 0.16,
    b.prone
  );
  rig.leftKnee.rotation.x = THREE.MathUtils.lerp(
    Math.max(0, legSwingL * 0.92) + crouchKneeBend + jumpKneeL,
    0.16 + crawlKickL * 0.85,
    b.prone
  );
  rig.leftAnkle.rotation.x = THREE.MathUtils.lerp(
    -rig.leftKnee.rotation.x * 0.35 - rig.leftHip.rotation.x * 0.2 + b.jump * 0.32 - takeoffBlend * 0.2 - fallBrace * 0.18,
    0.55,
    b.prone
  );

  rig.rightHip.rotation.x = THREE.MathUtils.lerp(
    -legSwingR - crouchHipFlex - jumpHipR,
    0.08 + crawlKickR * 0.4,
    b.prone
  );
  rig.rightHip.rotation.z = THREE.MathUtils.lerp(
    idleWeightShift * 0.4 + fallBrace * 0.08,
    0.14 + crawlKickR * 0.16,
    b.prone
  );
  rig.rightKnee.rotation.x = THREE.MathUtils.lerp(
    Math.max(0, legSwingR * 0.92) + crouchKneeBend + jumpKneeR,
    0.16 + crawlKickR * 0.85,
    b.prone
  );
  rig.rightAnkle.rotation.x = THREE.MathUtils.lerp(
    -rig.rightKnee.rotation.x * 0.35 - rig.rightHip.rotation.x * 0.2 + b.jump * 0.32 - takeoffBlend * 0.2 - fallBrace * 0.18,
    0.55,
    b.prone
  );

  // Adjust torso hitbox height smoothly for crouch/prone and fade floating contact shadow during jump/vault
  rig.bodyHitbox.scale.y = THREE.MathUtils.lerp(THREE.MathUtils.lerp(1, 0.72, b.crouch), 0.78, b.prone);
  rig.bodyHitbox.position.y = THREE.MathUtils.lerp(THREE.MathUtils.lerp(-0.22, -0.08, b.crouch), -0.05, b.prone);
  const shadowMat = rig.contactShadow.material as THREE.MeshBasicMaterial;
  shadowMat.opacity = 0.78 * (1 - Math.max(b.jump, b.vault * 0.75) * 0.75);
  rig.contactShadow.scale.setScalar(1 - b.jump * 0.18 + b.landDip * 0.12 + b.prone * 0.25);

  // Spine lean, upright centerline alignment, prone upper-chest arch, alert startle, investigate posture & directional impact stagger
  const hitDir = THREE.MathUtils.clamp(p.hitDirX ?? 0, -1, 1);
  const isHeadHit = p.hitPart === 'head';
  const isLimbHit = p.hitPart === 'limb';
  const isHeavyHit = p.hitPart === 'heavy';
  const isBlastHit = p.hitPart === 'explosion';
  const heavyImpactScale = isBlastHit || isHeavyHit ? 1.32 : b.stagger > 0.72 ? 1.24 : 1.0;
  const staggerSpineX =
    b.stagger *
    (isHeadHit ? -0.17 : isBlastHit ? -0.26 : isHeavyHit ? -0.24 : isLimbHit ? -0.10 : -0.18) *
    heavyImpactScale;
  const staggerSpineY =
    b.stagger * hitDir * (isLimbHit ? 0.30 : isBlastHit ? 0.18 : 0.24) * heavyImpactScale;
  const staggerSpineZ =
    b.stagger * -hitDir * (isBlastHit ? 0.16 : isHeavyHit ? 0.15 : 0.12) * heavyImpactScale;
  const woundedHunch = b.wounded * 0.10;
  const investigateLean = b.investigate * 0.085;
  const alertStartle = b.alertReact * -0.095;
  const meleeTwist = (p.meleeProgress ?? 0) > 0 ? Math.sin(Math.min(1, p.meleeProgress ?? 0) * Math.PI) : 0;

  const coverTuck = b.cover * (1 - b.aim);
  const sprintLean = b.sprint * (1 - b.aim) * 0.16;
  const runLean = b.speed * (1 - b.sprint) * (1 - b.prone) * 0.06;
  const spineX =
    0.04 +
    sprintLean +
    runLean +
    b.crouch * 0.14 -
    b.prone * 0.36 +
    coverTuck * 0.20 +
    investigateLean +
    alertStartle +
    vaultArc * 0.18 +
    fallBrace * 0.10 +
    b.landDip * 0.08 +
    woundedHunch +
    meleeTwist * 0.18 -
    p.recoil * 0.055 +
    staggerSpineX +
    breathe;
  // Reduced static torso yaw cant eliminates sideways weapon/camera drift
  const weaponCenterCant =
    THREE.MathUtils.lerp(-0.06, -0.03, Math.max(b.aim, b.investigate * 0.55)) *
    (1 - b.prone * 0.5) *
    (1 - b.holster);
  const spineY =
    weaponCenterCant +
    b.aimYaw * 0.85 +
    Math.sin(walkCycle) * stride * 0.05 * (1 - b.prone) -
    b.turnLean * 0.85 +
    meleeTwist * -0.45 +
    staggerSpineY;
  rig.spine.rotation.x = spineX;
  rig.spine.rotation.y = spineY;
  rig.spine.rotation.z = b.turnLean * 0.52 + staggerSpineZ;

  // Head lifts naturally forward when prone to stay aligned along horizon/crosshair
  const headPitchScale = THREE.MathUtils.lerp(0.32, 0.72, Math.max(b.aim, b.investigate * 0.65));
  const headHitSnap =
    b.stagger *
    (isHeadHit ? -0.34 : isBlastHit ? -0.22 : isHeavyHit ? -0.18 : isLimbHit ? -0.06 : -0.12) *
    heavyImpactScale;
  rig.head.rotation.x =
    THREE.MathUtils.clamp(-p.pitchAim * headPitchScale, -0.42, 0.42) -
    spineX * 0.55 -
    b.prone * 0.88 +
    b.alertReact * -0.08 +
    headHitSnap;
  rig.head.rotation.y =
    -spineY * 0.78 +
    b.aimYaw * 0.25 +
    THREE.MathUtils.clamp(p.headYaw ?? 0, -0.6, 0.6) +
    b.turnLean * 0.6 +
    b.stagger * hitDir * 0.22;

  // Keep magazines seated cleanly when not reloading & animate shotgun pump cycle on recoil (zero allocations)
  const activeWeaponId: WeaponId = p.weaponId ?? 'carbine';
  if (!st.isReloading) {
    const activeMag = rig.weaponMags[activeWeaponId];
    if (activeMag) {
      activeMag.mesh.visible = true;
      activeMag.mesh.position.copy(activeMag.restPos);
      activeMag.mesh.rotation.x = activeMag.restRotX;
    }
  }
  const pumpCycle =
    activeWeaponId === 'shotgun' && p.recoil > 0.12 && !st.isReloading && !st.isSwitching
      ? Math.sin(THREE.MathUtils.clamp((1 - p.recoil) * 1.3, 0, 1) * Math.PI)
      : 0;
  if (rig.shotgunPump && activeWeaponId === 'shotgun') {
    rig.shotgunPump.position.z = 0.28 - pumpCycle * 0.085;
  }

  // Parent weaponCarrier smoothly between hand mount and back/hip holster mount
  const isPistol = activeWeaponId === 'pistol';
  const stowMount = isPistol ? rig.hipHolsterMount : rig.backHolsterMount;
  const targetParent = b.holster >= 0.52 ? stowMount : rig.weaponMount;
  if (rig.weaponCarrier.parent !== targetParent) {
    targetParent.add(rig.weaponCarrier);
  }
  if (b.holster >= 0.45) {
    rig.muzzleFlash.visible = false;
  }

  // Arms, Wrists & Weapon aligned by state priority: Heal > Switch > Reload > Ready/Aim/Fire/Melee/Holster
  const proneShoulderLift = b.prone * 0.42;
  const proneMountCancel = rig.hips.rotation.x * b.prone;

  if (st.isHealing) {
    const t = THREE.MathUtils.clamp(p.healProgress ?? 0, 0, 1);
    const wrapWave = Math.sin(t * Math.PI * 4) * 0.14;
    const rsx = -0.22 - proneShoulderLift * 1.15;
    const rex = -0.88 + b.prone * 0.16;
    rig.rightShoulder.rotation.set(rsx, -0.24, -0.14);
    rig.rightElbow.rotation.set(rex, 0.36, 0);

    rig.leftShoulder.rotation.set(-0.68 + wrapWave - proneShoulderLift * 0.85, 0.56, 0.18);
    rig.leftElbow.rotation.set(-1.32 - Math.abs(wrapWave) * 0.45 + b.prone * 0.16, -0.34, 0);

    const healDipX = 0.42 * (1 - b.prone * 0.85);
    rig.weaponMount.rotation.set(-(proneMountCancel + spineX + rsx + rex) + healDipX, -0.42, 0.24);
    rig.weaponMount.position.set(-0.02, -0.30, 0.04);
  } else if (st.isSwitching) {
    const sw = THREE.MathUtils.clamp(p.switchProgress ?? 0, 0, 1);
    // Two-phase weapon swap: holster/sling down (0..0.42) then draw & shoulder up (0.42..1.0)
    const dip = sw < 0.42 ? Math.sin((sw / 0.42) * (Math.PI * 0.5)) : Math.cos(((sw - 0.42) / 0.58) * (Math.PI * 0.5));
    const drawSnap = sw >= 0.42 ? Math.sin(((sw - 0.42) / 0.58) * Math.PI) : 0;

    const rsx = -0.34 - proneShoulderLift * 1.1 + dip * 0.28 - drawSnap * 0.14;
    const rex = -0.95 + b.prone * 0.16 + dip * 0.22;
    rig.rightShoulder.rotation.set(rsx, -0.16 - dip * 0.18, -0.1);
    rig.rightElbow.rotation.set(rex, 0.16, 0);

    rig.leftShoulder.rotation.set(-0.42 - proneShoulderLift * 1.0 + dip * 0.16, 0.36, 0.14);
    rig.leftElbow.rotation.set(-0.88 + b.prone * 0.16 + dip * 0.2, -0.22, 0);

    rig.weaponMount.rotation.set(
      -(proneMountCancel + spineX + rsx + rex) + dip * 0.46,
      -(spineY - 0.16 + 0.16) - dip * 0.35,
      -0.18 * dip
    );
    rig.weaponMount.position.set(-0.02, -0.285 - dip * 0.095, 0.035 - dip * 0.02);
  } else if (st.isReloading) {
    const t = THREE.MathUtils.clamp(p.reloadProgress, 0, 1);
    const dip = Math.sin(t * Math.PI);
    const reloadStrideSwing = Math.sin(walkCycle) * stride * 0.04 * (1 - b.prone);
    const rsx = -0.48 + dip * 0.10 * (1 - b.prone * 0.6) - proneShoulderLift * 1.25 + reloadStrideSwing;
    const rex = -1.10 + b.prone * 0.16;
    rig.rightShoulder.rotation.set(rsx, -0.12, -0.06);
    rig.rightElbow.rotation.set(rex, 0.14, 0);

    // Support arm removes empty mag (0..0.35), retrieves fresh mag (0.35..0.52), seats mag (0.52..0.85), racks bolt (0.85..1.0)
    const reachMag = t < 0.35 ? t / 0.35 : t < 0.85 ? 1 - Math.abs(t - 0.6) * 0.3 : (1 - t) / 0.15;
    rig.leftShoulder.rotation.set(
      -0.56 - reachMag * 0.34 - proneShoulderLift * 1.15 - reloadStrideSwing,
      0.44 + reachMag * 0.14,
      0.14
    );
    rig.leftElbow.rotation.set(-1.02 - reachMag * 0.38 + b.prone * 0.16, -0.22, 0);

    const reloadTiltX = (0.16 + dip * 0.12) * (1 - b.prone) - b.prone * 0.16;
    rig.weaponMount.rotation.set(
      -(proneMountCancel + spineX + rsx + rex) + reloadTiltX,
      -0.28,
      -0.16 * dip
    );
    rig.weaponMount.position.set(-0.015, -0.285, 0.035);

    const activeMag = rig.weaponMags[activeWeaponId];
    if (t < 0.32) {
      const outT = t / 0.32;
      activeMag.mesh.visible = true;
      activeMag.mesh.position.set(
        activeMag.restPos.x,
        activeMag.restPos.y - outT * 0.18,
        activeMag.restPos.z - outT * 0.04
      );
      activeMag.mesh.rotation.x = activeMag.restRotX + outT * 0.22;
    } else if (t < 0.50) {
      activeMag.mesh.visible = false;
    } else if (t < 0.82) {
      const inT = (t - 0.50) / 0.32;
      const easeIn = 1 - Math.pow(1 - inT, 2);
      activeMag.mesh.visible = true;
      activeMag.mesh.position.set(
        activeMag.restPos.x,
        activeMag.restPos.y - (1 - easeIn) * 0.18,
        activeMag.restPos.z - (1 - easeIn) * 0.03
      );
      activeMag.mesh.rotation.x = activeMag.restRotX + (1 - easeIn) * 0.16;
    } else {
      activeMag.mesh.visible = true;
      activeMag.mesh.position.copy(activeMag.restPos);
      activeMag.mesh.rotation.x = activeMag.restRotX;
    }
  } else {
    // Per-weapon ergonomic grip profiles: pistol, smg, carbine, shotgun, dmr
    const isSmg = activeWeaponId === 'smg';
    const isShotgun = activeWeaponId === 'shotgun';
    const isDmr = activeWeaponId === 'dmr';

    const sway = Math.sin(walkCycle) * stride * 0.065 * (1 - b.prone * 0.5) * (1 - b.aim * 0.65);
    const pitch = THREE.MathUtils.clamp(p.pitchAim, -0.62, 0.62);
    const jumpArmLift = b.jump * THREE.MathUtils.lerp(0.14, 0.10, b.sprint) * (1 - b.aim) + vaultArc * 0.28 + fallBrace * 0.08;
    const sprintFactor = b.sprint * (1 - b.aim) * (1 - b.prone) * (1 - b.firePose * 0.88);

    const readyRShoulderX = isPistol
      ? -0.72 - pitch * 0.55 + sway
      : isSmg
        ? -0.49 - pitch * 0.48 + sway
        : isDmr
          ? -0.42 - pitch * 0.44 + sway
          : -0.44 - pitch * 0.45 + sway;
    const readyRElbowX = isPistol ? -0.78 : isSmg ? -1.16 : isShotgun ? -1.04 : -1.10;
    const adsRShoulderX = isPistol
      ? -0.96 - pitch * 0.72
      : isDmr
        ? -0.68 - pitch * 0.64
        : -0.66 - pitch * 0.62;
    const adsRElbowX = isPistol ? -0.58 : isSmg ? -1.02 : isDmr ? -0.90 : -0.94;

    const sprintRShoulderX = isPistol ? -0.52 + sway * 1.15 : -0.34 + sway * 1.15;
    const sprintRElbowX = isPistol ? -1.12 : -1.06;

    const lowReadyBlend = Math.min(1, b.aim + b.investigate * 0.42 + b.alertReact * 0.72);
    const armedRsx =
      THREE.MathUtils.lerp(
        THREE.MathUtils.lerp(readyRShoulderX, adsRShoulderX, lowReadyBlend),
        sprintRShoulderX,
        sprintFactor
      ) -
      jumpArmLift -
      proneShoulderLift -
      meleeTwist * 0.48 +
      b.stagger * (isBlastHit || isHeavyHit ? 0.19 : 0.14);
    const armedRsy =
      THREE.MathUtils.lerp(isPistol ? -0.10 : isSmg ? -0.09 : -0.08, -0.08, lowReadyBlend) +
      meleeTwist * 0.35;
    const armedRex =
      THREE.MathUtils.lerp(
        THREE.MathUtils.lerp(readyRElbowX, adsRElbowX, lowReadyBlend),
        sprintRElbowX,
        sprintFactor
      ) +
      b.prone * 0.18 -
      meleeTwist * 0.28;
    const armedRey = THREE.MathUtils.lerp(0.09, 0.06, sprintFactor);

    // Support arm reaches forward appropriately for SMGs, carbines, longer DMR/Shotgun handguards, or two-hand pistol hold
    const readyLShoulderX = isPistol
      ? -0.72 - pitch * 0.55 - sway
      : isDmr
        ? -0.60 - pitch * 0.45 - sway
        : isShotgun
          ? -0.58 - pitch * 0.45 - sway
          : -0.56 - pitch * 0.45 - sway;
    const readyLElbowX = isPistol ? -0.78 : isSmg ? -1.08 : isDmr ? -0.88 : -0.96;
    const adsLShoulderX = isPistol
      ? -0.96 - pitch * 0.72
      : isDmr
        ? -0.78 - pitch * 0.62
        : -0.74 - pitch * 0.62;
    const adsLElbowX = isPistol ? -0.58 : isSmg ? -0.94 : isDmr ? -0.78 : -0.84;

    const armedLsx =
      THREE.MathUtils.lerp(
        THREE.MathUtils.lerp(readyLShoulderX, adsLShoulderX, lowReadyBlend),
        isPistol ? -0.30 - sway : -0.52 - sway,
        sprintFactor
      ) -
      jumpArmLift -
      proneShoulderLift -
      vaultArc * 0.55 +
      pumpCycle * 0.12 +
      b.stagger * (isBlastHit || isHeavyHit ? 0.17 : 0.12);
    const armedLsy = isPistol
      ? THREE.MathUtils.lerp(0.30, 0.14, sprintFactor)
      : THREE.MathUtils.lerp(0.48, 0.52, lowReadyBlend) * (1 - vaultArc * 0.7);
    const armedLex =
      THREE.MathUtils.lerp(
        THREE.MathUtils.lerp(readyLElbowX, adsLElbowX, lowReadyBlend),
        isPistol ? -0.62 : -0.98,
        sprintFactor
      ) +
      b.prone * 0.16 +
      vaultArc * 0.45 -
      pumpCycle * 0.24;

    // Unarmed relaxed locomotion swing + mid-holster reach arc to back shoulder or thigh holster
    const unarmedSwing = Math.sin(walkCycle) * stride * THREE.MathUtils.lerp(0.55, 0.92, b.sprint) * (1 - b.prone * 0.75);
    const holsteredRsx =
      unarmedSwing * 1.1 -
      b.jump * 0.28 -
      vaultArc * 0.45 -
      b.crouch * 0.14 -
      proneShoulderLift * 0.85 +
      breathe * 1.5;
    const holsteredRex =
      -0.22 -
      b.speed * THREE.MathUtils.lerp(0.24, 0.62, b.sprint) -
      Math.max(0, -unarmedSwing) * 0.35 -
      b.jump * 0.25 +
      b.prone * 0.2;
    const holsteredLsx =
      -unarmedSwing * 1.1 -
      b.jump * 0.28 -
      vaultArc * 0.45 -
      b.crouch * 0.14 -
      proneShoulderLift * 0.85 +
      breathe * 1.5;
    const holsteredLex =
      -0.22 -
      b.speed * THREE.MathUtils.lerp(0.24, 0.62, b.sprint) -
      Math.max(0, unarmedSwing) * 0.35 -
      b.jump * 0.25 +
      b.prone * 0.2;

    // Peak reach arc right around b.holster = 0.5 when transferring gun to/from back or thigh holster
    const reachArc = Math.sin(b.holster * Math.PI);
    const reachRsx = isPistol ? 0.16 * reachArc : -1.75 * reachArc;
    const reachRsy = isPistol ? 0.12 * reachArc : -0.35 * reachArc;
    const reachRex = isPistol ? -0.38 * reachArc : -0.68 * reachArc;

    const rsx = THREE.MathUtils.lerp(armedRsx, holsteredRsx, b.holster) + reachRsx;
    const rsy = THREE.MathUtils.lerp(armedRsy, 0, b.holster) + reachRsy;
    const rex = THREE.MathUtils.lerp(armedRex, holsteredRex, b.holster) + reachRex;
    const rey = THREE.MathUtils.lerp(armedRey, 0, b.holster);

    rig.rightShoulder.rotation.set(
      rsx,
      rsy,
      THREE.MathUtils.lerp(THREE.MathUtils.lerp(-0.04, -0.02, b.aim), -0.08, b.holster)
    );
    rig.rightElbow.rotation.set(rex, rey, 0);

    rig.leftShoulder.rotation.set(
      THREE.MathUtils.lerp(armedLsx, holsteredLsx, b.holster),
      THREE.MathUtils.lerp(armedLsy, 0.04, b.holster),
      THREE.MathUtils.lerp(0.08, 0.08, b.holster)
    );
    rig.leftElbow.rotation.set(
      THREE.MathUtils.lerp(armedLex, holsteredLex, b.holster),
      THREE.MathUtils.lerp(isPistol ? -0.18 : -0.22, 0, b.holster),
      0
    );

    // Wrist & weapon mount: locked accurately to crosshair pitch & zero sideways drift
    const recoilPitchMult = isShotgun ? 0.16 : isDmr ? 0.14 : isPistol ? 0.12 : 0.10;
    const readyMuzzlePitchX = 0.04 - pitch * 0.72 - p.recoil * recoilPitchMult;
    const adsMuzzlePitchX = -pitch - p.recoil * (recoilPitchMult + 0.02);
    const sprintMuzzlePitchX = isPistol ? 0.24 : 0.20;

    const targetMuzzlePitchX = THREE.MathUtils.lerp(
      THREE.MathUtils.lerp(readyMuzzlePitchX, adsMuzzlePitchX, b.aim),
      sprintMuzzlePitchX,
      sprintFactor
    );

    const baseMountYaw = -(spineY + rsy + rey) + b.aimYaw;
    const wmx =
      -(proneMountCancel + spineX + rsx + rex) +
      targetMuzzlePitchX +
      meleeTwist * 0.24 +
      reachArc * (isPistol ? 0.38 : -0.65);
    const wmy = THREE.MathUtils.lerp(baseMountYaw, baseMountYaw - (isPistol ? 0.20 : 0.42), sprintFactor);
    const wmz = THREE.MathUtils.lerp(THREE.MathUtils.lerp(0.01, 0, b.aim), -0.12, sprintFactor) - meleeTwist * 0.32;

    rig.weaponMount.rotation.set(wmx, wmy, wmz);
    rig.weaponMount.position.set(
      THREE.MathUtils.lerp(isSmg ? -0.012 : -0.014, isDmr ? -0.024 : -0.022, b.aim),
      THREE.MathUtils.lerp(-0.285, -0.276, b.aim) + p.recoil * (isShotgun ? 0.011 : 0.007),
      THREE.MathUtils.lerp(isPistol ? 0.045 : 0.035, isDmr ? 0.055 : 0.05, b.aim) -
        p.recoil * (isShotgun ? 0.032 : 0.024) +
        meleeTwist * 0.12
    );
  }
}
