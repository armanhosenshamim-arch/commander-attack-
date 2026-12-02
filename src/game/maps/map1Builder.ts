import * as THREE from 'three';
import { TowerNavData, ZiplineDef } from '../navigation';
import { TacticalTextureBank } from '../textures';
import { AABB, CoverSpot, MissionObjective } from '../types';
import {
  MAP1_FOUNDATION,
  MAP1_TERRAIN_SIZE,
  map1GroundHeightAt,
} from './map1Foundation';
import {
  addBedProp,
  addDeskConsoleProp,
  addDoorwayWall,
  addLockerCabinetProp,
  addMedicalExamBedProp,
  addShopCounterProp,
  addStorageShelfProp,
  addWindowedWall,
  createInteriorMaterials,
  createMapDoor,
  MapDoorRuntime,
  ZoneBatcher as StaticGeometryBatcher,
} from './map1Interiors';
import { MAP_THEMES, getMapTheme } from './mapThemes';
import { MapFoundationSpec, MapThemeConfig, MapTowerSpec } from './types';

export interface WalkableSurface {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  maxStepUp?: number;
  getY: (x: number, z: number) => number;
}

export interface BuildingZone {
  label: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY?: number;
}

export interface CompoundData {
  root: THREE.Group;
  colliders: AABB[];
  coverSpots: CoverSpot[];
  raycastTargets: THREE.Object3D[];
  walkableSurfaces: WalkableSurface[];
  towerNavs: TowerNavData[];
  ziplines: ZiplineDef[];
  doors: MapDoorRuntime[];
  radarRotor: THREE.Group;
  heliRotor: THREE.Group;
  beaconLightMesh: THREE.Mesh;
  objectives: MissionObjective[];
  undergroundZone: { minX: number; maxX: number; minZ: number; maxZ: number; floorY: number };
  rampZone: { minX: number; maxX: number; minZ: number; maxZ: number };
  buildingsZones: BuildingZone[];
  groundHeightAt: (x: number, z: number) => number;
  mapSpec: MapFoundationSpec;
  theme: MapThemeConfig;
}

export function buildMap1(textures: TacticalTextureBank): CompoundData {
  const root = new THREE.Group();
  root.name = 'map1_iron_ridge';

  const colliders: AABB[] = [];
  const coverSpots: CoverSpot[] = [];
  const raycastTargets: THREE.Object3D[] = [];
  const walkableSurfaces: WalkableSurface[] = [];
  const towerNavs: TowerNavData[] = [];
  const ziplines: ZiplineDef[] = [];
  const doors: MapDoorRuntime[] = [];
  const buildingsZones: BuildingZone[] = [];
  const theme = getMapTheme(MAP1_FOUNDATION.themeId);
  const interiorMats = createInteriorMaterials(textures.crateWood);
  const glassBatch = new StaticGeometryBatcher();

  // Shared calibrated PBR materials (theme-aware & mobile-friendly — no MeshPhysicalMaterial clearcoat)
  const matTerrain = new THREE.MeshStandardMaterial({
    map: textures.terrain,
    roughnessMap: textures.terrainRoughness,
    color: theme.terrainTintHex,
    roughness: 0.92,
    metalness: 0.02,
  });
  const matAsphalt = new THREE.MeshStandardMaterial({
    map: textures.asphalt,
    roughness: 0.85,
    metalness: 0.05,
  });
  const matConcrete = new THREE.MeshStandardMaterial({
    map: textures.concrete,
    roughness: 0.88,
    metalness: 0.04,
  });
  const matConcreteDark = new THREE.MeshStandardMaterial({
    map: textures.concreteDark,
    roughness: 0.9,
    metalness: 0.05,
  });
  const matSteel = new THREE.MeshStandardMaterial({
    map: textures.corrugatedSteel,
    roughness: 0.56,
    metalness: 0.48,
  });
  const matDarkMetal = new THREE.MeshStandardMaterial({
    color: theme.towerStyle.structuralHex,
    roughness: 0.45,
    metalness: 0.65,
  });
  const matOlivePaint = new THREE.MeshStandardMaterial({
    color: theme.buildingStyle.accentTrimHex,
    roughness: 0.62,
    metalness: 0.25,
  });
  const matContainerSlate = new THREE.MeshStandardMaterial({
    map: textures.corrugatedSteel,
    color: 0x5c6f78,
    roughness: 0.58,
    metalness: 0.42,
  });
  const matContainerOlive = new THREE.MeshStandardMaterial({
    map: textures.corrugatedSteel,
    color: 0x526146,
    roughness: 0.62,
    metalness: 0.35,
  });
  const matSandbag = new THREE.MeshStandardMaterial({
    map: textures.sandbag,
    roughness: 0.94,
    metalness: 0.02,
  });
  const matCrate = new THREE.MeshStandardMaterial({
    map: textures.crateWood,
    roughness: 0.82,
    metalness: 0.05,
  });
  const matGlass = new THREE.MeshStandardMaterial({
    color: 0x1b2d36,
    roughness: 0.14,
    metalness: 0.45,
    opacity: 0.72,
    transparent: true,
  });
  const matSealedShutter = new THREE.MeshStandardMaterial({
    color: theme.buildingStyle.shutterHex,
    roughness: 0.52,
    metalness: 0.58,
  });
  const matBarrierYellow = new THREE.MeshStandardMaterial({
    color: 0xc29327,
    roughness: 0.65,
    metalness: 0.15,
  });
  const matRock = new THREE.MeshStandardMaterial({
    color: theme.rockColorHex,
    roughness: 0.94,
    metalness: 0.03,
  });
  const matFence = new THREE.MeshStandardMaterial({
    map: textures.chainLink,
    transparent: true,
    alphaTest: 0.35,
    side: THREE.DoubleSide,
    roughness: 0.5,
    metalness: 0.65,
  });
  // Baked emissive interior light fixtures (eliminates 13 dynamic PointLights on mobile)
  const matCeilWarm = new THREE.MeshBasicMaterial({ color: 0xffe6b3 });
  const matCeilCool = new THREE.MeshBasicMaterial({ color: 0xcbeeff });
  void MAP_THEMES;

  const addBoxCollider = (
    minX: number,
    maxX: number,
    minY: number,
    maxY: number,
    minZ: number,
    maxZ: number,
    tag?: string
  ) => {
    colliders.push({ minX, maxX, minY, maxY, minZ, maxZ, tag });
  };

  // Queues for InstancedMesh batching of repeated world props
  const crateInstances: { x: number; y: number; z: number; sx: number; sy: number; sz: number; rotY: number }[] = [];
  const barrierInstances: { x: number; y: number; z: number; rotY: number }[] = [];
  const sandbagInstances: { x: number; y: number; z: number; rotY: number; sx: number }[] = [];
  const containerInstances: { x: number; y: number; z: number; rotY: number; slate: boolean }[] = [];
  const fencePostInstances: { x: number; y: number; z: number }[] = [];
  const lightPoleInstances: { x: number; y: number; z: number; rotY: number }[] = [];
  const rockInstances: { x: number; y: number; z: number; sx: number; sy: number; sz: number; rotY: number }[] = [];

  const queueCrate = (x: number, y: number, z: number, size: number, rotY = 0, registerCollider = true) => {
    crateInstances.push({ x, y, z, sx: size, sy: size, sz: size, rotY });
    if (registerCollider) {
      const h = size * 0.5;
      addBoxCollider(x - h, x + h, y - h, y + h, z - h, z + h, 'crate');
    }
  };

  const queueContainer = (x: number, z: number, rotY: number, slate: boolean, label: string) => {
    const by = map1GroundHeightAt(x, z);
    const w = 2.55;
    const h = 2.65;
    const d = 6.1;
    containerInstances.push({ x, y: by + h * 0.5, z, rotY, slate });

    const cos = Math.abs(Math.cos(rotY));
    const sin = Math.abs(Math.sin(rotY));
    const hx = (w * cos + d * sin) * 0.5;
    const hz = (w * sin + d * cos) * 0.5;
    addBoxCollider(x - hx, x + hx, by, by + h, z - hz, z + hz, 'container');

    const nx = Math.sin(rotY);
    const nz = Math.cos(rotY);
    coverSpots.push(
      { position: new THREE.Vector3(x + nx * 1.95, by, z + nz * 1.95), normal: new THREE.Vector3(-nx, 0, -nz), height: 1.5, label },
      { position: new THREE.Vector3(x - nx * 1.95, by, z - nz * 1.95), normal: new THREE.Vector3(nx, 0, nz), height: 1.5, label }
    );
  };

  // Immediate helper for unique structural blocks when needed, OR StaticGeometryBatcher per building
  const addBatchedSolid = (
    batcher: StaticGeometryBatcher,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
    registerCollider = true,
    tag?: string
  ) => {
    batcher.addBox(mat, w, h, d, x, y, z);
    if (registerCollider) {
      addBoxCollider(x - w / 2, x + w / 2, y - h / 2, y + h / 2, z - d / 2, z + d / 2, tag);
    }
  };

  // ---------------------------------------------------------------------------
  // 1. CONTINUOUS TERRAIN MESH (440m x 440m — Extended Horizon Basin)
  // ---------------------------------------------------------------------------
  const terrainGeo = new THREE.PlaneGeometry(MAP1_TERRAIN_SIZE, MAP1_TERRAIN_SIZE, 128, 128);
  terrainGeo.rotateX(-Math.PI / 2);
  const posAttr = terrainGeo.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vz = posAttr.getZ(i);
    // Cut clean sunken stairwell pit under HQ east wing for underground bunker access
    const inPit = vx > 5.5 && vx < 10.5 && vz > -56 && vz < -43;
    const h = inPit ? -4.4 : map1GroundHeightAt(vx, vz);
    posAttr.setY(i, h);
  }
  terrainGeo.computeVertexNormals();
  const terrainMesh = new THREE.Mesh(terrainGeo, matTerrain);
  terrainMesh.receiveShadow = true;
  terrainMesh.userData.isTerrain = true;
  root.add(terrainMesh);

  // Low-poly invisible raycast proxy (28x28 = 1,568 tris vs 32,768 visual tris) for fast weapon/grenade ground hits
  const terrainRayGeo = new THREE.PlaneGeometry(MAP1_TERRAIN_SIZE, MAP1_TERRAIN_SIZE, 28, 28);
  terrainRayGeo.rotateX(-Math.PI / 2);
  const rayPosAttr = terrainRayGeo.attributes.position;
  for (let i = 0; i < rayPosAttr.count; i++) {
    const vx = rayPosAttr.getX(i);
    const vz = rayPosAttr.getZ(i);
    const inPit = vx > 5.5 && vx < 10.5 && vz > -56 && vz < -43;
    rayPosAttr.setY(i, inPit ? -4.4 : map1GroundHeightAt(vx, vz));
  }
  terrainRayGeo.computeBoundingBox();
  terrainRayGeo.computeBoundingSphere();
  const terrainRayProxy = new THREE.Mesh(terrainRayGeo, matTerrain);
  terrainRayProxy.userData.isTerrain = true;
  terrainRayProxy.userData.surfaceType = 'ground';
  terrainRayProxy.updateMatrixWorld(true);
  raycastTargets.push(terrainRayProxy);

  // ---------------------------------------------------------------------------
  // 2. ROAD & ALLEY NETWORK (Main Arterial + Cross + North + West/East Stealth Lanes)
  // ---------------------------------------------------------------------------
  const roadBatch = new StaticGeometryBatcher();

  // Shared 4 regional static batchers for low Android draw calls + clean frustum culling
  const westBatch = new StaticGeometryBatcher();
  const eastBatch = new StaticGeometryBatcher();
  const northCentralBatch = new StaticGeometryBatcher();
  const southBatch = new StaticGeometryBatcher();

  // South approach sloped ribbon road following ridge height (batched into roadBatch)
  const roadSegs = 24;
  const roadStartZ = 54;
  const roadEndZ = 132;
  for (let i = 0; i < roadSegs; i++) {
    const t0 = i / roadSegs;
    const t1 = (i + 1) / roadSegs;
    const z0 = THREE.MathUtils.lerp(roadStartZ, roadEndZ, t0);
    const z1 = THREE.MathUtils.lerp(roadStartZ, roadEndZ, t1);
    const x0 = Math.sin((z0 - 52) * 0.045) * 8;
    const x1 = Math.sin((z1 - 52) * 0.045) * 8;
    const y0 = map1GroundHeightAt(x0, z0) + 0.04;
    const y1 = map1GroundHeightAt(x1, z1) + 0.04;
    const len = Math.hypot(x1 - x0, z1 - z0) + 0.4;
    roadBatch.addMatrixBox(
      matAsphalt,
      7.8,
      0.14,
      len,
      (x0 + x1) / 2,
      (y0 + y1) / 2,
      (z0 + z1) / 2,
      new THREE.Euler(-Math.atan2(y1 - y0, Math.hypot(x1 - x0, z1 - z0)), Math.atan2(x1 - x0, z1 - z0), 0)
    );
  }

  const addFlatRoadPlane = (w: number, d: number, x: number, y: number, z: number, mat: THREE.Material = matAsphalt) => {
    roadBatch.addBox(mat, w, 0.015, d, x, y, z);
  };

  // Main Arterial N-S Road & Cross E-W Road & North Service Road
  addFlatRoadPlane(8.4, 150, 0, 0.032, -19);
  addFlatRoadPlane(176, 7.2, 0, 0.026, 14);
  addFlatRoadPlane(176, 6.4, 0, 0.026, -66);

  // Secondary Perimeter Connector Roads (West Stealth Lane, East Logistics Lane, SW Spur)
  addFlatRoadPlane(6.0, 136, -61, 0.024, -18);
  addFlatRoadPlane(6.0, 136, 61, 0.024, -18);
  addFlatRoadPlane(52, 5.8, -38, 0.024, 49);

  // Tactile Concrete Alley Slabs & Curbs (West Warehouse Alley, East Medical Alley, HQ North Alley)
  addFlatRoadPlane(8.6, 44, -52.5, 0.022, -14, matConcreteDark);
  addFlatRoadPlane(7.6, 32, 53.0, 0.022, 12, matConcreteDark);
  addFlatRoadPlane(56, 5.6, 0, 0.022, -59.5, matConcreteDark);

  // Road curb accent strips (subtle depth separation, zero Z-fighting)
  roadBatch.addBox(matConcrete, 0.35, 0.14, 42, -57.8, 0.07, -14);
  roadBatch.addBox(matConcrete, 0.35, 0.14, 30, 57.8, 0.07, 12);
  roadBatch.flush(root, raycastTargets, false, true, false);

  // ---------------------------------------------------------------------------
  // 2b. SAFE PLAYER STARTING AREA (South Insertion Ridge Plateau: x [-19..3], z [71..80])
  // ---------------------------------------------------------------------------
  {
    const startBatch = new StaticGeometryBatcher();
    const padY = map1GroundHeightAt(-7.5, 74); // 3.85m level insertion plateau

    // Concrete Tactical Staging Apron
    addBatchedSolid(startBatch, 18.0, 0.22, 9.6, -8.0, padY - 0.09, 74.8, matConcreteDark, false);
    walkableSurfaces.push({
      minX: -17.0,
      maxX: 1.0,
      minZ: 70.0,
      maxZ: 79.6,
      maxStepUp: 0.45,
      getY: () => padY + 0.02,
    });

    // Forward Ridge Protective T-Wall Chicane (blocks direct South Gate & Overwatch Tower LoS onto all spawns)
    addBatchedSolid(startBatch, 7.6, 2.35, 0.58, -13.4, padY + 1.175, 69.7, matConcrete, true, 'cover');
    addBatchedSolid(startBatch, 8.6, 2.35, 0.58, -2.1, padY + 1.175, 69.7, matConcrete, true, 'cover');
    // Overlapping outer T-wall baffle directly shielding the 3.2m central exit lane (anchored into slope)
    addBatchedSolid(startBatch, 7.2, 4.2, 0.65, -8.0, padY + 2.35 - 2.1, 67.0, matConcreteDark, true, 'cover');
    // Flanking ridge sandbag wings
    sandbagInstances.push(
      { x: -17.5, y: padY + 0.575, z: 72.5, rotY: 1.45, sx: 1.1 },
      { x: 1.8, y: padY + 0.575, z: 72.5, rotY: -1.45, sx: 1.1 }
    );
    addBoxCollider(-18.2, -16.8, padY, padY + 1.15, 70.6, 74.4, 'sandbag');
    addBoxCollider(1.1, 2.5, padY, padY + 1.15, 70.6, 74.4, 'sandbag');

    // Steel Canopy Support Frame & Tactical Briefing Shelter behind spawns (z = 78.6)
    for (const px of [-15.2, -9.2, -1.2]) {
      addBatchedSolid(startBatch, 0.24, 3.1, 0.24, px, padY + 1.55, 78.8, matDarkMetal, true, 'cover');
    }
    addBatchedSolid(startBatch, 15.2, 0.18, 3.2, -8.2, padY + 3.15, 78.2, matOlivePaint, false);
    // Field Radio & Ops Briefing Table (clear of all 4 MP spawn pads)
    addBatchedSolid(startBatch, 2.8, 0.88, 1.1, -13.0, padY + 0.44, 77.6, matDarkMetal, true, 'hq_table');
    queueCrate(-3.0, padY + 0.55, 77.6, 1.1, 0.15, true);
    queueCrate(-1.7, padY + 0.45, 77.7, 0.9, -0.2, true);

    startBatch.addBox(matCeilWarm, 2.4, 0.08, 0.28, -8.2, padY + 3.04, 77.6);
    startBatch.flush(root, raycastTargets, true, true, true);
  }

  // ---------------------------------------------------------------------------
  // 3. HELIPAD & PARKED MILITARY TRANSPORT HELICOPTER (x: 2, z: -14)
  // ---------------------------------------------------------------------------
  const helipadBase = new THREE.Mesh(new THREE.CylinderGeometry(11.5, 12.2, 0.24, 24), matConcreteDark);
  helipadBase.position.set(2, 0.12, -14);
  helipadBase.receiveShadow = true;
  root.add(helipadBase);

  const helipadSurface = new THREE.Mesh(
    new THREE.CircleGeometry(10.8, 32),
    new THREE.MeshStandardMaterial({
      map: textures.helipad,
      roughness: 0.85,
      metalness: 0.06,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  helipadSurface.rotation.x = -Math.PI / 2;
  helipadSurface.position.set(2, 0.25, -14);
  helipadSurface.receiveShadow = true;
  root.add(helipadSurface);

  // Shared landing lamp geometry/material
  const lampGeo = new THREE.CylinderGeometry(0.18, 0.22, 0.22, 8);
  const lampMat = new THREE.MeshStandardMaterial({ color: 0xffb020, emissive: 0xd97706, emissiveIntensity: 1.1 });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const lamp = new THREE.Mesh(lampGeo, lampMat);
    lamp.position.set(2 + Math.cos(a) * 10.6, 0.34, -14 + Math.sin(a) * 10.6);
    root.add(lamp);
  }

  const heli = new THREE.Group();
  heli.position.set(2, 0.25, -14);
  heli.rotation.y = 0.68;
  root.add(heli);

  const heliHullMat = new THREE.MeshStandardMaterial({ color: 0x3b4236, roughness: 0.52, metalness: 0.35 });
  const fuselage = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.85, 6.4), heliHullMat);
  fuselage.position.set(0, 1.45, 0);
  heli.add(fuselage);
  const nose = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.35, 1.8), heliHullMat);
  nose.position.set(0, 1.25, 3.6);
  nose.rotation.x = 0.25;
  heli.add(nose);
  const cockpitGlass = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.92, 1.45), matGlass);
  cockpitGlass.position.set(0, 1.72, 3.3);
  cockpitGlass.rotation.x = 0.38;
  heli.add(cockpitGlass);
  const nacelle = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.72, 3.2), matDarkMetal);
  nacelle.position.set(0, 2.65, -0.2);
  heli.add(nacelle);
  const tailBoom = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.45, 5.6, 10), heliHullMat);
  tailBoom.rotation.x = Math.PI / 2;
  tailBoom.position.set(0, 1.75, -5.6);
  heli.add(tailBoom);
  const tailFin = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.5, 1.0), heliHullMat);
  tailFin.position.set(0, 2.35, -8.3);
  tailFin.rotation.x = -0.25;
  heli.add(tailFin);
  const skidGeo = new THREE.CylinderGeometry(0.07, 0.07, 5.2, 8);
  const strutGeo = new THREE.CylinderGeometry(0.05, 0.05, 0.75, 8);
  for (const side of [-1, 1]) {
    const skid = new THREE.Mesh(skidGeo, matDarkMetal);
    skid.rotation.x = Math.PI / 2;
    skid.position.set(side * 1.25, 0.08, 0.3);
    heli.add(skid);
    for (const zOff of [-1.2, 1.5]) {
      const strut = new THREE.Mesh(strutGeo, matDarkMetal);
      strut.position.set(side * 1.05, 0.38, zOff);
      strut.rotation.z = side * 0.35;
      heli.add(strut);
    }
  }
  const heliRotor = new THREE.Group();
  heliRotor.position.set(0, 3.25, 0.1);
  heli.add(heliRotor);
  heliRotor.add(new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.3, 0.38, 12), matDarkMetal));
  const bladeGeo = new THREE.BoxGeometry(0.28, 0.04, 6.2);
  for (let b = 0; b < 4; b++) {
    const blade = new THREE.Mesh(bladeGeo, matDarkMetal);
    blade.rotation.y = (b * Math.PI) / 2;
    blade.position.set(Math.sin(blade.rotation.y) * 3.1, 0.08, Math.cos(blade.rotation.y) * 3.1);
    heliRotor.add(blade);
  }
  heli.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
      raycastTargets.push(o);
    }
  });
  addBoxCollider(2 - 3.0, 2 + 3.0, 0, 3.2, -14 - 3.6, -14 + 3.6, 'helicopter');

  // ---------------------------------------------------------------------------
  // 4. MAIN MILITARY HEADQUARTERS (2 FLOORS + MULTI-ROUTE ROOMS + ROOF + BUNKER)
  // ---------------------------------------------------------------------------
  {
    const hqBatch = new StaticGeometryBatcher();

    // Ground Floor South Front Entrance
    addBatchedSolid(hqBatch, 13.5, 4.2, 0.7, -9.25, 2.1, -40, matConcrete, true, 'hq');
    addBatchedSolid(hqBatch, 13.5, 4.2, 0.7, 9.25, 2.1, -40, matConcrete, true, 'hq');
    addBatchedSolid(hqBatch, 5.2, 1.0, 0.7, 0, 3.7, -40, matConcrete, true, 'hq');

    // 2nd Floor Front Wall (3 Open Tactical Firing Windows + Glazed Trim)
    addWindowedWall(hqBatch, glassBatch, addBatchedSolid, 'x', 0, 4.2, -40, 32.0, 4.2, 0.65, matConcrete, interiorMats.windowGlass, [-10.0, 0, 10.0], 4.8, 1.05, 1.8, 'hq');
    addBatchedSolid(hqBatch, 8.0, 0.45, 3.6, 0, 4.1, -38.4, matConcreteDark, false, 'hq_canopy');
    addBatchedSolid(hqBatch, 0.45, 3.9, 0.45, -3.5, 1.95, -37.0, matDarkMetal, true, 'hq_pillar');
    addBatchedSolid(hqBatch, 0.45, 3.9, 0.45, 3.5, 1.95, -37.0, matDarkMetal, true, 'hq_pillar');

    // North Exterior Wall: Ground Utility Door (-9..-7.05) + Windows; 2F Windows
    addDoorwayWall(hqBatch, addBatchedSolid, 'x', -56, 0, -16, 2.0, -9.0, -7.05, 4.2, 2.55, 0.7, matConcrete, 'hq');
    addWindowedWall(hqBatch, glassBatch, addBatchedSolid, 'x', 9.0, 0, -56, 14.0, 4.2, 0.7, matConcrete, interiorMats.windowGlass, [-3.0, 3.0], 2.4, 1.1, 1.35, 'hq');
    addWindowedWall(hqBatch, glassBatch, addBatchedSolid, 'x', 0, 4.2, -56, 32.0, 4.2, 0.7, matConcrete, interiorMats.windowGlass, [-7.5, 7.5], 3.2, 1.05, 1.5, 'hq');

    // West Exterior Wall: Ground Breach Door (-49..-47.05) + Ground/2F Windows
    addDoorwayWall(hqBatch, addBatchedSolid, 'z', -16, 0, -56, -45.5, -49.0, -47.05, 4.2, 2.55, 0.7, matConcrete, 'hq');
    addWindowedWall(hqBatch, glassBatch, addBatchedSolid, 'z', -16, 0, -42.75, 5.5, 4.2, 0.7, matConcrete, interiorMats.windowGlass, [0], 2.2, 1.1, 1.35, 'hq');
    addWindowedWall(hqBatch, glassBatch, addBatchedSolid, 'z', -16, 4.2, -48, 16.0, 4.2, 0.7, matConcrete, interiorMats.windowGlass, [-3.5, 4.0], 2.6, 1.05, 1.5, 'hq');

    // East Exterior Wall: Ground + 2F Firing Windows overlooking East Plaza
    addWindowedWall(hqBatch, glassBatch, addBatchedSolid, 'z', 16, 0, -48, 16.0, 4.2, 0.7, matConcrete, interiorMats.windowGlass, [-3.0, 3.5], 2.5, 1.1, 1.35, 'hq');
    addWindowedWall(hqBatch, glassBatch, addBatchedSolid, 'z', 16, 4.2, -48, 16.0, 4.2, 0.7, matConcrete, interiorMats.windowGlass, [-3.0, 3.5], 2.8, 1.05, 1.5, 'hq');

    // Ground Floor Interior Rooms & Multi-Route Corridors
    addBatchedSolid(hqBatch, 0.42, 4.0, 6.2, -4.5, 2.0, -52.6, matConcreteDark, true, 'hq_interior');
    addBatchedSolid(hqBatch, 0.42, 4.0, 5.6, -4.5, 2.0, -43.2, matConcreteDark, true, 'hq_interior');
    addBatchedSolid(hqBatch, 0.42, 4.0, 6.4, 11.4, 2.0, -52.4, matConcreteDark, true, 'hq_interior');
    addBatchedSolid(hqBatch, 4.4, 0.85, 2.2, -9.2, 0.425, -49.2, matDarkMetal, true, 'hq_table');
    addLockerCabinetProp(hqBatch, addBatchedSolid, -11.0, 0, -41.5, 1.8, 0.75, interiorMats);
    addDeskConsoleProp(hqBatch, addBatchedSolid, 14.5, 0, -51.5, 1.6, 1.0, interiorMats);

    // 2nd Floor Slab
    addBatchedSolid(hqBatch, 28.0, 0.28, 15.6, 1.5, 4.06, -48.0, matConcreteDark, false, 'hq_floor2');
    walkableSurfaces.push({ minX: -12.5, maxX: 15.6, minZ: -55.8, maxZ: -40.2, maxStepUp: 0.65, getY: () => 4.2 });
    addBatchedSolid(hqBatch, 3.2, 0.28, 6.4, -14.1, 4.06, -43.4, matConcreteDark, false, 'hq_floor2');
    walkableSurfaces.push({ minX: -15.7, maxX: -12.5, minZ: -46.6, maxZ: -40.2, maxStepUp: 0.65, getY: () => 4.2 });

    // Ground -> 2F Stairs
    for (let s = 0; s < 16; s++) {
      hqBatch.addBox(matConcrete, 2.7, 4.2 / 16, 8.0 / 16 + 0.05, -14.0, (s + 0.5) * (4.2 / 16), -54.5 + (s + 0.5) * (8.0 / 16));
    }
    walkableSurfaces.push({
      minX: -15.5,
      maxX: -12.5,
      minZ: -54.5,
      maxZ: -46.5,
      maxStepUp: 0.65,
      getY: (_x, z) => THREE.MathUtils.clamp((z - -54.5) / 8.0, 0, 1) * 4.2,
    });

    // 2nd Floor Command Room with Doorway [z: -44.0..-42.05] & Interior Offices
    addDoorwayWall(hqBatch, addBatchedSolid, 'z', 1.8, 4.2, -55.6, -40.4, -44.0, -42.05, 4.0, 2.5, 0.36, matConcreteDark, 'hq_interior');
    addBatchedSolid(hqBatch, 3.6, 0.9, 1.6, -7.8, 4.65, -48.5, matDarkMetal, true, 'hq_table');
    addDeskConsoleProp(hqBatch, addBatchedSolid, 5.2, 4.2, -52.5, 2.6, 1.1, interiorMats);
    addLockerCabinetProp(hqBatch, addBatchedSolid, -11.2, 4.2, -54.6, 2.2, 0.7, interiorMats);
    hqBatch.addBox(matCeilWarm, 3.4, 0.08, 0.32, 0, 7.92, -48);
    hqBatch.addBox(matCeilWarm, 3.4, 0.08, 0.32, 0, 3.86, -48);

    // 2F -> Rooftop Stairs
    for (let s = 0; s < 16; s++) {
      hqBatch.addBox(matDarkMetal, 2.7, 4.2 / 16, 8.0 / 16 + 0.05, 10.6, 4.2 + (s + 0.5) * (4.2 / 16), -42.5 - (s + 0.5) * (8.0 / 16));
    }
    walkableSurfaces.push({
      minX: 9.1,
      maxX: 12.1,
      minZ: -50.5,
      maxZ: -42.5,
      maxStepUp: 0.65,
      getY: (_x, z) => 4.2 + THREE.MathUtils.clamp((-42.5 - z) / 8.0, 0, 1) * 4.2,
    });

    // Walkable Rooftop Deck (y = 8.4)
    addBatchedSolid(hqBatch, 25.5, 0.42, 17.0, -3.65, 8.19, -48.0, matConcreteDark, false, 'hq_roof');
    walkableSurfaces.push({ minX: -16.4, maxX: 9.1, minZ: -56.4, maxZ: -39.6, maxStepUp: 0.65, getY: () => 8.4 });
    addBatchedSolid(hqBatch, 4.3, 0.42, 17.0, 14.25, 8.19, -48.0, matConcreteDark, false, 'hq_roof');
    walkableSurfaces.push({ minX: 12.1, maxX: 16.4, minZ: -56.4, maxZ: -39.6, maxStepUp: 0.65, getY: () => 8.4 });
    addBatchedSolid(hqBatch, 3.0, 0.42, 6.0, 10.6, 8.19, -53.5, matConcreteDark, false, 'hq_roof');
    walkableSurfaces.push({ minX: 9.1, maxX: 12.1, minZ: -56.4, maxZ: -50.5, maxStepUp: 0.65, getY: () => 8.4 });
    addBatchedSolid(hqBatch, 3.0, 0.42, 3.0, 10.6, 8.19, -41.0, matConcreteDark, false, 'hq_roof');
    walkableSurfaces.push({ minX: 9.1, maxX: 12.1, minZ: -42.5, maxZ: -39.6, maxStepUp: 0.65, getY: () => 8.4 });

    // Rooftop Parapets & HVAC Cover
    addBatchedSolid(hqBatch, 32.4, 1.0, 0.3, 0, 8.9, -40.0, matConcrete, true, 'tower_wall');
    addBatchedSolid(hqBatch, 32.4, 1.0, 0.3, 0, 8.9, -56.0, matConcrete, true, 'tower_wall');
    addBatchedSolid(hqBatch, 0.3, 1.0, 4.6, -16.0, 8.9, -42.2, matConcrete, true, 'tower_wall');
    addBatchedSolid(hqBatch, 0.3, 1.0, 8.2, -16.0, 8.9, -51.8, matConcrete, true, 'tower_wall');
    addBatchedSolid(hqBatch, 0.3, 1.0, 4.6, 16.0, 8.9, -42.2, matConcrete, true, 'tower_wall');
    addBatchedSolid(hqBatch, 0.3, 1.0, 8.2, 16.0, 8.9, -51.8, matConcrete, true, 'tower_wall');
    addBatchedSolid(hqBatch, 3.4, 1.3, 2.4, -7.5, 9.05, -48.5, matDarkMetal, true, 'cover');
    addBatchedSolid(hqBatch, 2.2, 1.1, 2.0, 6.5, 8.95, -50.5, matDarkMetal, true, 'cover');

    // UNDERGROUND COMMAND BUNKER
    const rampLen = Math.hypot(12, 4.2);
    hqBatch.addBox(matConcreteDark, 4.2, 0.4, rampLen, 8.0, -2.1, -49.0, Math.atan2(4.2, 12), 0);
    addBatchedSolid(hqBatch, 0.18, 1.1, 13.5, 5.8, 0.55, -49.5, matDarkMetal, true, 'stair_rail');
    addBatchedSolid(hqBatch, 0.18, 1.1, 13.5, 10.2, 0.55, -49.5, matDarkMetal, true, 'stair_rail');
    addBatchedSolid(hqBatch, 22, 0.4, 13, 2.5, -4.4, -61, matConcreteDark, false);
    addBatchedSolid(hqBatch, 22, 0.4, 13, 2.5, -0.2, -61, matConcreteDark, false);
    addBatchedSolid(hqBatch, 22, 4.2, 0.5, 2.5, -2.1, -67.3, matConcreteDark, true, 'bunker_wall');
    addBatchedSolid(hqBatch, 0.5, 4.2, 13, -8.3, -2.1, -61, matConcreteDark, true, 'bunker_wall');
    addBatchedSolid(hqBatch, 0.5, 4.2, 13, 13.3, -2.1, -61, matConcreteDark, true, 'bunker_wall');
    addBatchedSolid(hqBatch, 14.5, 4.2, 0.5, -1.2, -2.1, -54.8, matConcreteDark, true, 'bunker_wall');

    hqBatch.addBox(matCeilCool, 3.2, 0.08, 0.34, 2, -0.45, -61);
    hqBatch.addBox(matCeilWarm, 1.8, 0.08, 0.28, 8, -0.55, -52);

    for (let i = 0; i < 3; i++) {
      addBatchedSolid(hqBatch, 1.1, 2.3, 1.6, -5.8 + i * 2.2, -3.05, -64.5, matDarkMetal, true, 'server_rack');
      const ledStrip = new THREE.Mesh(
        new THREE.PlaneGeometry(0.7, 1.5),
        new THREE.MeshBasicMaterial({ color: i === 1 ? 0xf59e0b : 0x22c55e })
      );
      ledStrip.position.set(-5.8 + i * 2.2, -3.0, -63.68);
      root.add(ledStrip);
    }
    addBatchedSolid(hqBatch, 2.4, 1.1, 1.1, 2.0, -3.65, -64.0, matDarkMetal, true, 'bunker_console');
    const consoleScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(1.4, 0.65),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
    );
    consoleScreen.position.set(2.0, -2.85, -64.1);
    consoleScreen.rotation.x = -0.2;
    root.add(consoleScreen);

    hqBatch.flush(root, raycastTargets, true, true, true);

    coverSpots.push(
      { position: new THREE.Vector3(-8.5, 4.2, -41.1), normal: new THREE.Vector3(0, 0, 1), height: 1.05, label: 'HQ 2F South Window' },
      { position: new THREE.Vector3(8.5, 4.2, -41.1), normal: new THREE.Vector3(0, 0, 1), height: 1.05, label: 'HQ 2F East Window' },
      { position: new THREE.Vector3(0, 8.4, -41.0), normal: new THREE.Vector3(0, 0, 1), height: 1.0, label: 'HQ Roof Parapet' },
      { position: new THREE.Vector3(-5.5, 8.4, -48.5), normal: new THREE.Vector3(-1, 0, 0), height: 1.3, label: 'HQ Roof HVAC' }
    );
    buildingsZones.push(
      { label: 'HQ Rooftop Overlook', minX: -16.4, maxX: 16.4, minZ: -56.4, maxZ: -39.6, minY: 7.8 },
      { label: 'Main HQ 2nd Floor', minX: -16, maxX: 16, minZ: -56, maxZ: -40, minY: 3.6 },
      { label: 'Main Military HQ', minX: -16, maxX: 16, minZ: -56, maxZ: -40 }
    );
  }

  // ---------------------------------------------------------------------------
  // 5. LARGE WAREHOUSES / HANGARS (x2 — Storage Rooms, Armory Lockers & Windows)
  // ---------------------------------------------------------------------------
  const buildWarehouse = (cx: number, cz: number, doorFaceEast: boolean, label: string, isHangar: boolean) => {
    const whBatch = isHangar ? eastBatch : westBatch;
    const w = 18;
    const d = 26;
    const h = 7.4;
    const sign = doorFaceEast ? 1 : -1;
    const floorY = 0.2;

    buildingsZones.push(
      { label: `${label} Roof Deck`, minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2, minY: 6.8 },
      { label, minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2 }
    );

    addBatchedSolid(whBatch, w + 1, 0.2, d + 1, cx, 0.1, cz, matConcreteDark, false);
    walkableSurfaces.push({ minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2, maxStepUp: 0.35, getY: () => floorY });

    // North Wall with Utility / Flank Doorways aligned to MAP1_FOUNDATION.doors
    if (!isHangar) {
      // Supply Warehouse Alpha: North doorway [-43..-41.05] at z=-23
      addDoorwayWall(whBatch, addBatchedSolid, 'x', cz - d / 2, 0, cx - w / 2, cx + w / 2, -43.0, -41.05, h, 2.75, 0.5, matSteel, 'warehouse');
    } else {
      // Armory Hangar Bravo: North doorway [39..40.95] at z=-25
      addDoorwayWall(whBatch, addBatchedSolid, 'x', cz - d / 2, 0, cx - w / 2, cx + w / 2, 39.0, 40.95, h, 2.75, 0.5, matSteel, 'warehouse');
    }
    // South Wall with Tactical Window
    addWindowedWall(whBatch, glassBatch, addBatchedSolid, 'x', cx, 0, cz + d / 2, w, h, 0.5, matSteel, interiorMats.windowGlass, [-sign * 3.0], 2.8, 1.1, 1.45, 'warehouse');

    const solidX = cx - sign * (w / 2);
    const doorX = cx + sign * (w / 2);
    // Side exterior wall facing outer alley with 2 Observation Windows
    addWindowedWall(whBatch, glassBatch, addBatchedSolid, 'z', solidX, 0, cz, d, h, 0.5, matSteel, interiorMats.windowGlass, [-6.0, 6.0], 2.6, 1.1, 1.45, 'warehouse');

    // Main Loading Bay Face (7m wide bay)
    addBatchedSolid(whBatch, 0.5, h, 9.5, doorX, h / 2, cz - 8.25, matSteel, true, 'warehouse');
    addBatchedSolid(whBatch, 0.5, h, 9.5, doorX, h / 2, cz + 8.25, matSteel, true, 'warehouse');
    addBatchedSolid(whBatch, 0.5, 2.4, 7.2, doorX, 6.2, cz, matSteel, true, 'warehouse');

    // Interior Rooms: Partitioned Storage Vault / Foreman Office / Armory Locker Room
    if (!isHangar) {
      addBatchedSolid(whBatch, 11.5, 3.4, 0.4, cx - sign * 2.5, 1.7, cz - 4.2, matConcreteDark, true, 'wh_room');
      addBatchedSolid(whBatch, 0.4, 3.4, 5.2, cx + sign * 3.2, 1.7, cz - 10.0, matConcreteDark, true, 'wh_room');
      addStorageShelfProp(whBatch, addBatchedSolid, cx - 6.8, floorY, cz - 9.0, 1.2, 3.2, interiorMats);
      addDeskConsoleProp(whBatch, addBatchedSolid, cx + 5.6, floorY, cz - 9.8, 2.0, 0.9, interiorMats);
    } else {
      // Armory Hangar Bravo partitioned Armory Room [36.2..47, -25..-14.5] with door_hangar_armory at x=36.2, z=[-17..-15.1]
      addDoorwayWall(whBatch, addBatchedSolid, 'z', 36.2, 0, -25.0, -14.5, -17.0, -15.1, 3.4, 2.7, 0.38, matConcreteDark, 'wh_room');
      addBatchedSolid(whBatch, 10.8, 3.4, 0.38, 41.6, 1.7, -14.5, matConcreteDark, true, 'wh_room');
      addLockerCabinetProp(whBatch, addBatchedSolid, 45.2, floorY, -21.5, 1.1, 3.6, interiorMats);
      addStorageShelfProp(whBatch, addBatchedSolid, 45.0, floorY, -16.8, 1.1, 2.6, interiorMats);
    }

    // Interior 2nd-Floor Steel Catwalk Loft (y = 3.6)
    const loftW = 4.6;
    const loftX = cx - sign * (w / 2 - loftW / 2 - 0.35);
    addBatchedSolid(whBatch, loftW, 0.22, 17.5, loftX, 3.49, cz + 1.0, matDarkMetal, false, 'wh_loft');
    walkableSurfaces.push({ minX: loftX - loftW / 2, maxX: loftX + loftW / 2, minZ: cz - 7.75, maxZ: cz + 9.75, maxStepUp: 0.65, getY: () => 3.6 });
    addBatchedSolid(whBatch, 0.12, 0.9, 17.5, loftX + sign * (loftW / 2 - 0.08), 4.05, cz + 1.0, matDarkMetal, true, 'tower_rail');

    const catStairX = loftX + sign * 1.1;
    const catZ0 = cz + 12.0;
    const catZ1 = cz + 6.5;
    for (let s = 0; s < 12; s++) {
      whBatch.addBox(matDarkMetal, 2.1, 3.4 / 12, 5.5 / 12 + 0.04, catStairX, 0.2 + (s + 0.5) * (3.4 / 12), catZ0 - (s + 0.5) * (5.5 / 12));
    }
    walkableSurfaces.push({
      minX: catStairX - 1.05,
      maxX: catStairX + 1.05,
      minZ: catZ1,
      maxZ: catZ0,
      maxStepUp: 0.65,
      getY: (_x, z) => 0.2 + THREE.MathUtils.clamp((catZ0 - z) / 5.5, 0, 1) * 3.4,
    });

    // Walkable Steel Roof Platform (y = 7.6) + Exterior South Stairs
    addBatchedSolid(whBatch, w + 0.6, 0.34, d + 0.6, cx, h + 0.03, cz, matSteel, false, 'wh_roof');
    walkableSurfaces.push({ minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2, maxStepUp: 0.65, getY: () => 7.6 });
    addBatchedSolid(whBatch, w, 0.95, 0.26, cx, 7.6 + 0.475, cz - d / 2 + 0.15, matDarkMetal, true, 'tower_wall');
    addBatchedSolid(whBatch, 0.26, 0.95, d - 4.0, cx - w / 2 + 0.15, 7.6 + 0.475, cz - 2.0, matDarkMetal, true, 'tower_wall');
    addBatchedSolid(whBatch, 0.26, 0.95, d - 4.0, cx + w / 2 - 0.15, 7.6 + 0.475, cz - 2.0, matDarkMetal, true, 'tower_wall');

    const extZ = cz + d / 2 + 1.35;
    const extStartX = cx - sign * 6.5;
    const extEndX = cx + sign * 5.5;
    const extSteps = 24;
    for (let s = 0; s < extSteps; s++) {
      const t = (s + 0.5) / extSteps;
      whBatch.addBox(matDarkMetal, 12.0 / extSteps + 0.05, 7.6 / extSteps, 2.3, THREE.MathUtils.lerp(extStartX, extEndX, t), t * 7.6, extZ);
    }
    walkableSurfaces.push({
      minX: Math.min(extStartX, extEndX),
      maxX: Math.max(extStartX, extEndX),
      minZ: extZ - 1.15,
      maxZ: extZ + 1.25,
      maxStepUp: 0.65,
      getY: (x) => THREE.MathUtils.clamp(((x - extStartX) * sign) / 12.0, 0, 1) * 7.6,
    });
    const rBridgeX = extEndX + sign * 1.4;
    addBatchedSolid(whBatch, 2.8, 0.28, 3.0, rBridgeX, 7.46, extZ - 0.3, matDarkMetal, false);
    walkableSurfaces.push({ minX: rBridgeX - 1.4, maxX: rBridgeX + 1.4, minZ: cz + d / 2 - 0.6, maxZ: extZ + 1.25, maxStepUp: 0.65, getY: () => 7.6 });

    whBatch.addBox(matCeilWarm, 3.6, 0.08, 0.36, cx, h - 0.16, cz - 4);
    whBatch.addBox(matCeilWarm, 3.6, 0.08, 0.36, cx, h - 0.16, cz + 4);

    for (const [ox, oy, oz, sz] of [
      [-4.2, 0.9, -7.5, 1.8],
      [-4.2, 0.9, -5.3, 1.8],
      [-4.2, 2.7, -6.4, 1.8],
      [2.2, 0.85, 6.5, 1.7],
      [1.8, 8.35, -3.5, 1.5],
    ]) {
      queueCrate(cx + sign * ox, oy, cz + oz, sz, 0, true);
    }
  };

  buildWarehouse(-38, -10, true, 'Supply Warehouse Alpha', false);
  buildWarehouse(38, -12, false, 'Armory Hangar Bravo', true);

  // ---------------------------------------------------------------------------
  // 6. MEDIUM BUILDINGS: WEST CREW QUARTERS HOUSE & EAST QUARTERMASTER SHOP
  // ---------------------------------------------------------------------------
  // A) West Crew Quarters House (-38, -46): Bedroom + Living/Mess + Corridor + Roof Access
  {
    const bBatch = westBatch;
    const cx = -38;
    const cz = -46;
    const w = 14;
    const d = 10;
    const h = 4.0;
    const floorY = 0.18;

    buildingsZones.push(
      { label: 'West Crew Quarters Roof', minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2, minY: 3.6 },
      { label: 'West Crew Quarters House', minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2 }
    );

    addBatchedSolid(bBatch, w + 0.6, 0.18, d + 0.6, cx, 0.09, cz, matConcreteDark, false);
    walkableSurfaces.push({ minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2, maxStepUp: 0.35, getY: () => floorY });

    // North solid wall, West wall with 2 tactical windows
    addBatchedSolid(bBatch, w, h, 0.45, cx, h / 2, cz - d / 2, interiorMats.plasterWarm, true, 'barracks');
    addWindowedWall(bBatch, glassBatch, addBatchedSolid, 'z', cx - w / 2, 0, cz, d, h, 0.45, interiorMats.plasterWarm, interiorMats.windowGlass, [-2.2, 2.2], 2.0, 1.05, 1.35, 'barracks');

    // East wall with side door [-47..-45.05] & south corner window
    addDoorwayWall(bBatch, addBatchedSolid, 'z', cx + w / 2, 0, cz - d / 2, cz - 3.6, -47.0, -45.05, h, 2.68, 0.45, interiorMats.plasterWarm, 'barracks');
    addWindowedWall(bBatch, glassBatch, addBatchedSolid, 'z', cx + w / 2, 0, -42.3, 2.6, h, 0.45, interiorMats.plasterWarm, interiorMats.windowGlass, [0], 1.5, 1.05, 1.35, 'barracks');

    // South wall with front door [-39..-37.05] & flanking living/bedroom windows
    addWindowedWall(bBatch, glassBatch, addBatchedSolid, 'x', -42.0, 0, cz + d / 2, 6.0, h, 0.45, interiorMats.plasterWarm, interiorMats.windowGlass, [-0.5], 2.2, 1.05, 1.35, 'barracks');
    addBatchedSolid(bBatch, 1.95, 1.32, 0.45, -38.025, 3.34, cz + d / 2, interiorMats.plasterWarm, true, 'barracks');
    addWindowedWall(bBatch, glassBatch, addBatchedSolid, 'x', -34.0, 0, cz + d / 2, 6.1, h, 0.45, interiorMats.plasterWarm, interiorMats.windowGlass, [0.6], 2.2, 1.05, 1.35, 'barracks');

    // Interior Partition splitting Bedroom (West) from Living & Mess Room (East), leaving wide corridor
    addBatchedSolid(bBatch, 0.35, h - 0.2, 6.2, cx - 1.5, h / 2, cz - 1.9, matConcreteDark, true, 'barracks_wall');
    addBedProp(bBatch, addBatchedSolid, -43.55, floorY, -48.6, false, interiorMats);
    addBedProp(bBatch, addBatchedSolid, -43.55, floorY, -44.2, false, interiorMats);
    addLockerCabinetProp(bBatch, addBatchedSolid, -40.6, floorY, -49.5, 1.6, 0.75, interiorMats);
    addDeskConsoleProp(bBatch, addBatchedSolid, -33.4, floorY, -49.8, 2.2, 0.85, interiorMats);
    addStorageShelfProp(whRackFix(bBatch), addBatchedSolid, -36.8, floorY, -49.8, 1.8, 0.7, interiorMats);

    // Walkable Rooftop (y = 4.2) + Sandbag Parapets + North Exterior Stairs
    addBatchedSolid(bBatch, w + 0.8, 0.36, d + 0.8, cx, h + 0.02, cz, matOlivePaint, false, 'barracks_roof');
    walkableSurfaces.push({ minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2, maxStepUp: 0.65, getY: () => 4.2 });
    addBatchedSolid(bBatch, 10.0, 0.9, 0.35, cx, 4.2 + 0.45, cz + d / 2 - 0.2, matSandbag, true, 'tower_wall');
    addBatchedSolid(bBatch, 10.0, 0.9, 0.35, cx, 4.2 + 0.45, cz - d / 2 + 0.2, matSandbag, true, 'tower_wall');

    const bStairZ = cz - d / 2 - 1.25;
    const bStartX = cx - 5.2;
    const bEndX = cx + 4.0;
    for (let s = 0; s < 14; s++) {
      const t = (s + 0.5) / 14;
      bBatch.addBox(matConcrete, 9.2 / 14 + 0.04, 4.2 / 14, 2.2, THREE.MathUtils.lerp(bStartX, bEndX, t), t * 4.2, bStairZ);
    }
    walkableSurfaces.push({
      minX: Math.min(bStartX, bEndX),
      maxX: Math.max(bStartX, bEndX),
      minZ: bStairZ - 1.1,
      maxZ: bStairZ + 1.25,
      maxStepUp: 0.65,
      getY: (x) => THREE.MathUtils.clamp((x - bStartX) / 9.2, 0, 1) * 4.2,
    });
    const bLandX = bEndX + 1.4;
    addBatchedSolid(bBatch, 2.8, 0.28, 2.6, bLandX, 4.06, bStairZ + 0.2, matConcreteDark, false);
    walkableSurfaces.push({ minX: bLandX - 1.4, maxX: bLandX + 1.4, minZ: bStairZ - 1.1, maxZ: cz - d / 2 + 0.4, maxStepUp: 0.65, getY: () => 4.2 });

    bBatch.addBox(matCeilWarm, 2.4, 0.08, 0.28, cx, h - 0.06, cz);
  }

  // B) Quartermaster Commissary Shop (38, -46): Distinct Shop Facade + Counter + Back Storage + Roof Access
  {
    const sBatch = eastBatch;
    const cx = 38;
    const cz = -46;
    const w = 14;
    const d = 10;
    const h = 4.0;
    const floorY = 0.18;

    buildingsZones.push(
      { label: 'Commissary Shop Roof', minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2, minY: 3.6 },
      { label: 'Quartermaster Commissary Shop', minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2 }
    );

    addBatchedSolid(sBatch, w + 0.6, 0.18, d + 0.6, cx, 0.09, cz, matConcreteDark, false);
    walkableSurfaces.push({ minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2, maxStepUp: 0.35, getY: () => floorY });

    // North solid wall, East side tactical windows
    addBatchedSolid(sBatch, w, h, 0.45, cx, h / 2, cz - d / 2, interiorMats.shopBrick, true, 'barracks');
    addWindowedWall(sBatch, glassBatch, addBatchedSolid, 'z', cx + w / 2, 0, cz, d, h, 0.45, interiorMats.shopBrick, interiorMats.windowGlass, [-2.2, 2.2], 2.0, 1.05, 1.35, 'barracks');

    // West wall with alley door [-47..-45.05] & south display window
    addDoorwayWall(sBatch, addBatchedSolid, 'z', cx - w / 2, 0, cz - d / 2, cz - 3.6, -47.0, -45.05, h, 2.68, 0.45, interiorMats.shopBrick, 'barracks');
    addWindowedWall(sBatch, glassBatch, addBatchedSolid, 'z', cx - w / 2, 0, -42.3, 2.6, h, 0.45, interiorMats.shopBrick, interiorMats.windowGlass, [0], 1.5, 1.05, 1.35, 'barracks');

    // South Storefront wall with wide glass display windows + shop door [37..38.95] + timber awning trim
    addWindowedWall(sBatch, glassBatch, addBatchedSolid, 'x', 34.0, 0, cz + d / 2, 6.0, h, 0.45, interiorMats.shopBrick, interiorMats.windowGlass, [-0.5], 2.8, 0.9, 1.55, 'barracks');
    addBatchedSolid(sBatch, 1.95, 1.32, 0.45, 37.975, 3.34, cz + d / 2, interiorMats.shopBrick, true, 'barracks');
    addWindowedWall(sBatch, glassBatch, addBatchedSolid, 'x', 42.0, 0, cz + d / 2, 6.1, h, 0.45, interiorMats.shopBrick, interiorMats.windowGlass, [0.5], 2.8, 0.9, 1.55, 'barracks');
    addBatchedSolid(sBatch, 12.6, 0.2, 1.25, cx, 3.05, cz + d / 2 + 0.65, interiorMats.wood, false);

    // Interior Shop Counter + Back Storage Room Partition & Shelves
    addBatchedSolid(sBatch, 0.35, h - 0.2, 6.0, cx + 1.8, h / 2, cz - 2.0, matConcreteDark, true, 'barracks_wall');
    addShopCounterProp(sBatch, addBatchedSolid, 35.4, floorY, -45.5, 4.4, 0.9, interiorMats);
    addStorageShelfProp(sBatch, addBatchedSolid, 43.8, floorY, -48.6, 1.4, 0.8, interiorMats);
    addStorageShelfProp(sBatch, addBatchedSolid, 43.8, floorY, -44.2, 1.4, 0.8, interiorMats);

    // Walkable Rooftop (y = 4.2) + Sandbag Parapets + North Exterior Stairs (ziplines intact!)
    addBatchedSolid(sBatch, w + 0.8, 0.36, d + 0.8, cx, h + 0.02, cz, matOlivePaint, false, 'barracks_roof');
    walkableSurfaces.push({ minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2, maxStepUp: 0.65, getY: () => 4.2 });
    addBatchedSolid(sBatch, 10.0, 0.9, 0.35, cx, 4.2 + 0.45, cz + d / 2 - 0.2, matSandbag, true, 'tower_wall');
    addBatchedSolid(sBatch, 10.0, 0.9, 0.35, cx, 4.2 + 0.45, cz - d / 2 + 0.2, matSandbag, true, 'tower_wall');

    const bStairZ = cz - d / 2 - 1.25;
    const bStartX = cx + 5.2;
    const bEndX = cx - 4.0;
    for (let s = 0; s < 14; s++) {
      const t = (s + 0.5) / 14;
      sBatch.addBox(matConcrete, 9.2 / 14 + 0.04, 4.2 / 14, 2.2, THREE.MathUtils.lerp(bStartX, bEndX, t), t * 4.2, bStairZ);
    }
    walkableSurfaces.push({
      minX: Math.min(bStartX, bEndX),
      maxX: Math.max(bStartX, bEndX),
      minZ: bStairZ - 1.1,
      maxZ: bStairZ + 1.25,
      maxStepUp: 0.65,
      getY: (x) => THREE.MathUtils.clamp(-(x - bStartX) / 9.2, 0, 1) * 4.2,
    });
    const bLandX = bEndX - 1.4;
    addBatchedSolid(sBatch, 2.8, 0.28, 2.6, bLandX, 4.06, bStairZ + 0.2, matConcreteDark, false);
    walkableSurfaces.push({ minX: bLandX - 1.4, maxX: bLandX + 1.4, minZ: bStairZ - 1.1, maxZ: cz - d / 2 + 0.4, maxStepUp: 0.65, getY: () => 4.2 });

    sBatch.addBox(matCeilWarm, 2.4, 0.08, 0.28, cx, h - 0.06, cz);
  }

  // Helper alias inline avoidance check: addStorageShelfProp expects ZoneBatcher (already StaticGeometryBatcher!)
  function whRackFix(b: StaticGeometryBatcher) {
    return b;
  }

  // ---------------------------------------------------------------------------
  // 6b. PHASE 22 DIVERSE ENTERABLE BUILDINGS (HOUSES, OFFICES, GARAGE & SHOP)
  // ---------------------------------------------------------------------------
  // A) SW Tactical Watchhouse (-74, 26): 2-Story Small House (GF Living/Bed/Utility + 2F Lookout Room)
  {
    const subBatch = westBatch;
    const cx = -74;
    const cz = 26;
    const w = 12;
    const d = 10;
    const h = 3.8;
    const floorY = 0.2;

    buildingsZones.push(
      { label: 'SW Watchhouse 2F Lookout', minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2, minY: 3.6 },
      { label: 'SW Tactical Watchhouse', minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2 }
    );

    addBatchedSolid(subBatch, w + 0.6, 0.2, d + 0.6, cx, 0.1, cz, matConcreteDark, false);
    walkableSurfaces.push({ minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2, maxStepUp: 0.35, getY: () => floorY });

    // Ground Floor Exterior Walls (Warm Plaster Small House style)
    addWindowedWall(subBatch, glassBatch, addBatchedSolid, 'x', cx, 0, cz + d / 2, w, h, 0.42, interiorMats.plasterWarm, interiorMats.windowGlass, [-3.0, 3.0], 2.2, 1.05, 1.35, 'substation');
    addWindowedWall(subBatch, glassBatch, addBatchedSolid, 'z', cx - w / 2, 0, cz, d, h, 0.42, interiorMats.plasterWarm, interiorMats.windowGlass, [0], 2.2, 1.05, 1.35, 'substation');
    // East entrance wall with hinged door [25..26.95] at x=-68
    addDoorwayWall(subBatch, addBatchedSolid, 'z', cx + w / 2, 0, cz - d / 2, cz + d / 2, 25.0, 26.95, h, 2.7, 0.42, interiorMats.plasterWarm, 'substation');
    // North stealth porch entrance (2.8m wide archway centered at x=-74)
    addDoorwayWall(subBatch, addBatchedSolid, 'x', cz - d / 2, 0, cx - w / 2, cx + w / 2, -75.4, -72.6, h, 2.8, 0.42, interiorMats.plasterWarm, 'substation');

    // Interior Rooms: Bedroom Nook (SW corner), Utility Shelf, Living Room Table
    addBatchedSolid(subBatch, 0.36, h - 0.2, 6.2, cx - 0.8, h / 2, cz + 1.7, matConcreteDark, true, 'interior_wall');
    addBedProp(subBatch, addBatchedSolid, -78.6, floorY, 29.5, false, interiorMats);
    addLockerCabinetProp(subBatch, addBatchedSolid, -78.8, floorY, 22.8, 0.9, 1.8, interiorMats);
    addDeskConsoleProp(subBatch, addBatchedSolid, -70.6, floorY, 22.6, 2.2, 1.0, interiorMats);
    addStorageShelfProp(subBatch, addBatchedSolid, -70.0, floorY, 29.6, 2.0, 0.7, interiorMats);

    // 2nd Floor Slab (y = 3.8): North Open Balcony [21..26] + South Enclosed Lookout Room [26..31]
    addBatchedSolid(subBatch, w + 0.6, 0.3, d + 0.6, cx, h - 0.15, cz, matConcreteDark, false, 'sub_roof');
    walkableSurfaces.push({ minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2, maxStepUp: 0.65, getY: () => h });
    // Balcony Parapets on North [z=21..26]
    addBatchedSolid(subBatch, w, 0.92, 0.25, cx, h + 0.46, cz - d / 2 + 0.15, matDarkMetal, true, 'tower_wall');
    addBatchedSolid(subBatch, 0.25, 0.92, 5.0, cx + w / 2 - 0.15, h + 0.46, 23.5, matDarkMetal, true, 'tower_wall');
    // 2F Enclosed Lookout Room Walls [x: -80..-68, z: 26..31] with Balcony Door [x: -74..-72.1] at z=26
    const uH = 3.1;
    addDoorwayWall(subBatch, addBatchedSolid, 'x', 26.0, h, -80.0, -68.0, -74.0, -72.1, uH, 2.55, 0.34, interiorMats.plasterWarm, 'substation');
    addWindowedWall(subBatch, glassBatch, addBatchedSolid, 'x', cx, h, 31.0, w, uH, 0.36, interiorMats.plasterWarm, interiorMats.windowGlass, [-3.0, 3.0], 2.4, 1.0, 1.25, 'substation');
    addWindowedWall(subBatch, glassBatch, addBatchedSolid, 'z', cx - w / 2, h, 28.5, 5.0, uH, 0.36, interiorMats.plasterWarm, interiorMats.windowGlass, [0], 2.0, 1.0, 1.25, 'substation');
    addWindowedWall(subBatch, glassBatch, addBatchedSolid, 'z', cx + w / 2, h, 28.5, 5.0, uH, 0.36, interiorMats.plasterWarm, interiorMats.windowGlass, [0], 2.0, 1.0, 1.25, 'substation');
    addBatchedSolid(subBatch, w + 0.6, 0.3, 5.4, cx, h + uH + 0.15, 28.5, interiorMats.wood, false, 'sub_upper_roof');
    addDeskConsoleProp(subBatch, addBatchedSolid, -70.6, h, 29.4, 2.0, 0.9, interiorMats);

    // Exterior West Staircase climbing 0 -> 3.8m up to 2F Balcony
    const stX = cx - w / 2 - 1.2;
    const stStartZ = cz + 4.4;
    const stEndZ = cz - 3.8;
    for (let s = 0; s < 14; s++) {
      const t = (s + 0.5) / 14;
      subBatch.addBox(matDarkMetal, 2.0, h / 14, 8.2 / 14 + 0.04, stX, t * h, THREE.MathUtils.lerp(stStartZ, stEndZ, t));
    }
    walkableSurfaces.push({
      minX: stX - 1.0,
      maxX: stX + 1.0,
      minZ: stEndZ,
      maxZ: stStartZ,
      maxStepUp: 0.65,
      getY: (_x, z) => THREE.MathUtils.clamp((stStartZ - z) / 8.2, 0, 1) * h,
    });
    addBatchedSolid(subBatch, 2.4, 0.26, 2.2, stX + 0.2, h - 0.13, stEndZ - 0.8, matDarkMetal, false);
    walkableSurfaces.push({ minX: stX - 1.0, maxX: cx - w / 2 + 0.3, minZ: stEndZ - 1.9, maxZ: stEndZ + 0.4, maxStepUp: 0.65, getY: () => h });

    subBatch.addBox(matCeilWarm, 2.0, 0.08, 0.28, cx, h - 0.34, cz);
  }

  // B) East Logistics 2F Office (74, -4): Large Multi-Floor Building (GF Rooms + 2F Office/Balcony + Walkable Roof)
  {
    const logBatch = eastBatch;
    const cx = 74;
    const cz = -4;
    const w = 12;
    const d = 14;
    const h1 = 3.8;
    const h2 = 3.2; // 2F roof slab top = 7.0m
    const floorY = 0.2;

    buildingsZones.push(
      { label: 'East Logistics Roof Overlook', minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2, minY: 6.5 },
      { label: 'East Logistics 2nd Floor', minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2, minY: 3.4 },
      { label: 'East Logistics 2F Office', minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2 }
    );
    addBatchedSolid(logBatch, w + 0.6, 0.2, d + 0.6, cx, 0.1, cz, matConcreteDark, false);
    walkableSurfaces.push({ minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2, maxStepUp: 0.35, getY: () => floorY });

    // GF Perimeter Walls: North solid, East solid, South arch [72.6..75.4], West wall w/ door_log_w & windows
    addBatchedSolid(logBatch, w, h1, 0.42, cx, h1 / 2, cz - d / 2, matSteel, true, 'logistics');
    addBatchedSolid(logBatch, 0.42, h1, d, cx + w / 2, h1 / 2, cz, matSteel, true, 'logistics');
    addDoorwayWall(logBatch, addBatchedSolid, 'x', cz + d / 2, 0, cx - w / 2, cx + w / 2, 72.6, 75.4, h1, 2.8, 0.42, matSteel, 'logistics');

    // West GF Wall: North window [-8.2], Central door [-5..-3.05], South window [-0.2]
    addWindowedWall(logBatch, glassBatch, addBatchedSolid, 'z', cx - w / 2, 0, -8.0, 6.0, h1, 0.42, matConcrete, interiorMats.windowGlass, [-0.2], 2.0, 1.05, 1.35, 'logistics');
    addBatchedSolid(logBatch, 0.42, 1.1, 1.95, cx - w / 2, 3.25, -4.025, matConcrete, true, 'logistics');
    addWindowedWall(logBatch, glassBatch, addBatchedSolid, 'z', cx - w / 2, 0, -0.025, 6.05, h1, 0.42, matConcrete, interiorMats.windowGlass, [0.2], 2.0, 1.05, 1.35, 'logistics');

    // Ground Floor Interior Rooms: Dispatch Office (NW) + SW Utility Room ([68.2..72.4, -1.6..2.8]) w/ door_log_util
    addBatchedSolid(logBatch, 4.4, h1 - 0.2, 0.36, 70.4, h1 / 2, -5.8, matConcreteDark, true, 'interior_wall');
    addDoorwayWall(logBatch, addBatchedSolid, 'x', -1.6, 0, 68.0, 72.4, 69.2, 71.05, h1 - 0.2, 2.65, 0.34, matConcreteDark, 'interior_wall');
    addBatchedSolid(logBatch, 0.34, h1 - 0.2, 4.4, 72.4, h1 / 2, 0.6, matConcreteDark, true, 'interior_wall');
    addDeskConsoleProp(logBatch, addBatchedSolid, 70.2, floorY, -9.2, 2.2, 0.9, interiorMats);
    addLockerCabinetProp(logBatch, addBatchedSolid, 69.1, floorY, 2.0, 1.3, 0.9, interiorMats);

    // Interior Staircase along East Corridor (x: 76.9..79.7, climbing z: +0.8 -> -8.6, y: 0.2 -> 3.8) — 100% unobstructed
    const stairStartZ = 0.8;
    const stairEndZ = -8.6;
    const stairRun = stairStartZ - stairEndZ;
    for (let s = 0; s < 16; s++) {
      const t = (s + 0.5) / 16;
      logBatch.addBox(matDarkMetal, 2.5, 3.6 / 16, stairRun / 16 + 0.05, 78.25, 0.2 + t * 3.6, THREE.MathUtils.lerp(stairStartZ, stairEndZ, t));
    }
    walkableSurfaces.push({
      minX: 76.9,
      maxX: 79.7,
      minZ: stairEndZ,
      maxZ: stairStartZ,
      maxStepUp: 0.65,
      getY: (_x, z) => 0.2 + THREE.MathUtils.clamp((stairStartZ - z) / stairRun, 0, 1) * 3.6,
    });
    // Left stair handrail guard at x=76.7 (below 2F slab top)
    addBatchedSolid(logBatch, 0.14, 1.05, stairRun, 76.7, 2.4, (stairStartZ + stairEndZ) / 2, matDarkMetal, true, 'stair_rail');

    // 2nd Floor Slab (y = 3.8): Main West Office & Balcony + North Top Landing + South 2F->Roof Approach Landing
    addBatchedSolid(logBatch, 8.6, 0.28, 13.6, 72.4, h1 - 0.14, cz, matConcreteDark, false, 'logistics_2f');
    walkableSurfaces.push({ minX: 68.1, maxX: 76.7, minZ: -10.8, maxZ: 2.8, maxStepUp: 0.65, getY: () => h1 });
    addBatchedSolid(logBatch, 3.1, 0.28, 2.3, 78.25, h1 - 0.14, -9.75, matConcreteDark, false, 'logistics_2f');
    walkableSurfaces.push({ minX: 76.7, maxX: 79.8, minZ: -10.9, maxZ: -8.6, maxStepUp: 0.65, getY: () => h1 });
    addBatchedSolid(logBatch, 3.1, 0.28, 2.4, 78.25, h1 - 0.14, 1.6, matConcreteDark, false, 'logistics_2f');
    walkableSurfaces.push({ minX: 76.7, maxX: 79.8, minZ: 0.4, maxZ: 2.8, maxStepUp: 0.65, getY: () => h1 });

    // 2nd Floor Walls: North + East Enclosed Upper Room [-11..-3.2], South Overlook Balcony [-3.2..3.0]
    addBatchedSolid(logBatch, w, h2, 0.36, cx, h1 + h2 / 2, -11.0, matSteel, true, 'logistics');
    addBatchedSolid(logBatch, 0.36, h2, 7.8, 80.0, h1 + h2 / 2, -7.1, matSteel, true, 'logistics');
    addWindowedWall(logBatch, glassBatch, addBatchedSolid, 'z', 68.0, h1, -7.1, 7.8, h2, 0.36, matConcrete, interiorMats.windowGlass, [-1.5, 1.8], 2.0, 1.0, 1.25, 'logistics');
    // Interior partition dividing 2F Office from Balcony at z=-3.2 with door_log_2f [x: 71.0..72.85]
    addDoorwayWall(logBatch, addBatchedSolid, 'x', -3.2, h1, 68.0, 76.7, 71.0, 72.85, h2, 2.55, 0.32, matConcreteDark, 'interior_wall');

    // Balcony Parapets [68..76.7, -3.2..3.0] (leaving East passage z: 0.4..2.8 open to 2F->Roof stair!)
    addBatchedSolid(logBatch, 0.26, 0.95, 6.2, 68.13, h1 + 0.475, -0.1, matDarkMetal, true, 'tower_wall');
    addBatchedSolid(logBatch, 11.7, 0.95, 0.26, 73.95, h1 + 0.475, 2.87, matDarkMetal, true, 'tower_wall');
    addBatchedSolid(logBatch, 0.26, 0.95, 3.6, 76.6, h1 + 0.475, -1.4, matDarkMetal, true, 'tower_wall');
    addDeskConsoleProp(logBatch, addBatchedSolid, 70.6, h1, -8.8, 2.2, 1.0, interiorMats);

    // 2F -> Walkable Roof Switchback Staircase (x: 76.9..79.7, climbing z: +0.4 -> -7.6, y: 3.8 -> 7.0)
    const roofStairZ0 = 0.4;
    const roofStairZ1 = -7.6;
    const roofStairRun = roofStairZ0 - roofStairZ1;
    for (let s = 0; s < 16; s++) {
      const t = (s + 0.5) / 16;
      logBatch.addBox(matDarkMetal, 2.5, h2 / 16, roofStairRun / 16 + 0.05, 78.25, h1 + t * h2, THREE.MathUtils.lerp(roofStairZ0, roofStairZ1, t));
    }
    walkableSurfaces.push({
      minX: 76.9,
      maxX: 79.7,
      minZ: roofStairZ1,
      maxZ: roofStairZ0,
      maxStepUp: 0.65,
      getY: (_x, z) => h1 + THREE.MathUtils.clamp((roofStairZ0 - z) / roofStairRun, 0, 1) * h2,
    });
    // Walkable Roof Deck Slab (y = 7.0) leaving South balcony stairwell slot open, + Roof Parapets
    const roofY = h1 + h2;
    addBatchedSolid(logBatch, 8.7, 0.32, 8.2, 72.35, roofY - 0.16, -7.1, matDarkMetal, false, 'logistics_roof');
    walkableSurfaces.push({ minX: 68.0, maxX: 76.7, minZ: -11.1, maxZ: -3.0, maxStepUp: 0.65, getY: () => roofY });
    addBatchedSolid(logBatch, 3.3, 0.32, 3.6, 78.35, roofY - 0.16, -9.4, matDarkMetal, false, 'logistics_roof');
    walkableSurfaces.push({ minX: 76.7, maxX: 80.0, minZ: -11.1, maxZ: -7.6, maxStepUp: 0.65, getY: () => roofY });
    addBatchedSolid(logBatch, w, 0.9, 0.24, cx, roofY + 0.45, -11.0, matDarkMetal, true, 'tower_wall');
    addBatchedSolid(logBatch, 0.24, 0.9, 8.0, 68.12, roofY + 0.45, -7.1, matDarkMetal, true, 'tower_wall');
    addBatchedSolid(logBatch, 8.6, 0.9, 0.24, 72.3, roofY + 0.45, -3.12, matDarkMetal, true, 'tower_wall');

    logBatch.addBox(matCeilCool, 2.2, 0.08, 0.28, cx - 2.0, h1 - 0.3, -6.0);
  }

  // C) North Motor Pool Garage (-16, -80): Drive-Through Vehicle Bay + Guard Office (w/ door_mp_guard)
  {
    const mpBatch = northCentralBatch;
    const cx = -16;
    const cz = -80;
    const w = 14;
    const d = 10;
    const h = 4.2;
    const floorY = 0.18;

    buildingsZones.push({ label: 'North Motor Pool Garage', minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2 });
    addBatchedSolid(mpBatch, w + 0.6, 0.18, d + 0.6, cx, 0.09, cz, matConcreteDark, false);
    walkableSurfaces.push({ minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2, maxStepUp: 0.35, getY: () => floorY });

    // West Guard Office Window Wall & East Bay Observation Windows
    addWindowedWall(mpBatch, glassBatch, addBatchedSolid, 'z', cx - w / 2, 0, cz, d, h, 0.42, matConcrete, interiorMats.windowGlass, [0], 2.2, 1.1, 1.35, 'motorpool');
    addWindowedWall(mpBatch, glassBatch, addBatchedSolid, 'z', cx + w / 2, 0, cz, d, h, 0.42, matConcrete, interiorMats.windowGlass, [-1.5, 1.5], 2.2, 1.05, 1.5, 'motorpool');

    // North & South walls with 4.4m drive-through openings [-15.7..-11.3]
    for (const wz of [cz - d / 2, cz + d / 2]) {
      addBatchedSolid(mpBatch, 7.3, h, 0.42, cx - 3.35, h / 2, wz, matSteel, true, 'motorpool');
      addBatchedSolid(mpBatch, 2.3, h, 0.42, cx + 5.85, h / 2, wz, matSteel, true, 'motorpool');
      addBatchedSolid(mpBatch, 4.4, 1.1, 0.42, cx + 2.5, h - 0.55, wz, matSteel, true, 'motorpool');
    }
    // Interior Guard Office partition at x = -16.8 with door_mp_guard [-79.2..-77.3]
    addDoorwayWall(mpBatch, addBatchedSolid, 'z', -16.8, 0, cz - d / 2, cz + d / 2, -79.2, -77.3, h - 0.2, 2.65, 0.36, matConcreteDark, 'interior_wall');
    addBatchedSolid(mpBatch, w + 0.6, 0.38, d + 0.6, cx, h + 0.19, cz, matDarkMetal, true, 'motorpool_roof');
    addDeskConsoleProp(mpBatch, addBatchedSolid, -20.6, floorY, -82.8, 2.4, 1.0, interiorMats);
    addStorageShelfProp(mpBatch, addBatchedSolid, -20.4, floorY, -77.2, 1.8, 0.8, interiorMats);

    mpBatch.addBox(matCeilWarm, 2.4, 0.08, 0.28, cx + 2.0, h - 0.06, cz);
  }

  // D) NEW West Compound Residence House (-76, -16): Enterable Living Room, Bedroom, Corridor, Utility + Roof
  {
    const resBatch = westBatch;
    const cx = -76;
    const cz = -16;
    const w = 11;
    const d = 18;
    const h = 3.8;
    const floorY = 0.2;

    buildingsZones.push(
      { label: 'West Residence Roof', minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2, minY: 3.4 },
      { label: 'West Compound Residence House', minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2 }
    );

    addBatchedSolid(resBatch, w + 0.6, 0.2, d + 0.6, cx, 0.1, cz, matConcreteDark, false);
    walkableSurfaces.push({ minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2, maxStepUp: 0.35, getY: () => floorY });

    // North & West walls with tactical windows
    addWindowedWall(resBatch, glassBatch, addBatchedSolid, 'x', cx, 0, cz - d / 2, w, h, 0.42, interiorMats.plasterWarm, interiorMats.windowGlass, [0], 2.4, 1.05, 1.35, 'residence');
    addWindowedWall(resBatch, glassBatch, addBatchedSolid, 'z', cx - w / 2, 0, cz, d, h, 0.42, interiorMats.plasterWarm, interiorMats.windowGlass, [-4.5, 4.5], 2.2, 1.05, 1.35, 'residence');

    // East wall (-70.5) with front door [-17..-15.05] & flanking windows
    addWindowedWall(resBatch, glassBatch, addBatchedSolid, 'z', cx + w / 2, 0, -21.0, 8.0, h, 0.42, interiorMats.plasterWarm, interiorMats.windowGlass, [0], 2.0, 1.05, 1.35, 'residence');
    addBatchedSolid(resBatch, 0.42, 1.15, 1.95, cx + w / 2, 3.225, -16.025, interiorMats.plasterWarm, true, 'residence');
    addWindowedWall(resBatch, glassBatch, addBatchedSolid, 'z', cx + w / 2, 0, -11.025, 8.05, h, 0.42, interiorMats.plasterWarm, interiorMats.windowGlass, [0], 2.0, 1.05, 1.35, 'residence');

    // South wall (-7) with open stealth porch arch [-77.2..-74.8]
    addDoorwayWall(resBatch, addBatchedSolid, 'x', cz + d / 2, 0, cx - w / 2, cx + w / 2, -77.2, -74.8, h, 2.75, 0.42, interiorMats.plasterWarm, 'residence');

    // Interior Rooms: North Master Bedroom [z < -17.5] w/ door_west_res_bed [-77.5..-75.65], Living Room + Utility Alcove
    addDoorwayWall(resBatch, addBatchedSolid, 'x', -17.5, 0, cx - w / 2, cx + w / 2, -77.5, -75.65, h - 0.15, 2.6, 0.34, matConcreteDark, 'interior_wall');
    addBatchedSolid(resBatch, 0.34, h - 0.15, 5.0, -75.5, h / 2, -10.5, matConcreteDark, true, 'interior_wall'); // Living/Utility divider
    addBedProp(resBatch, addBatchedSolid, -79.4, floorY, -22.2, true, interiorMats);
    addBedProp(resBatch, addBatchedSolid, -72.8, floorY, -22.2, true, interiorMats);
    addLockerCabinetProp(resBatch, addBatchedSolid, -72.0, floorY, -19.0, 1.5, 0.7, interiorMats);
    addDeskConsoleProp(resBatch, addBatchedSolid, -73.0, floorY, -11.5, 2.2, 1.0, interiorMats);
    addStorageShelfProp(resBatch, addBatchedSolid, -80.2, floorY, -11.0, 0.9, 2.6, interiorMats);

    // Walkable Roof Slab (y = 3.8) + North Exterior Stairs
    addBatchedSolid(resBatch, w + 0.6, 0.32, d + 0.6, cx, h - 0.16, cz, interiorMats.wood, false, 'res_roof');
    walkableSurfaces.push({ minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2, maxStepUp: 0.65, getY: () => h });
    addBatchedSolid(resBatch, w, 0.85, 0.25, cx, h + 0.425, cz + d / 2 - 0.15, matDarkMetal, true, 'tower_wall');
    addBatchedSolid(resBatch, 0.25, 0.85, d, cx + w / 2 - 0.15, h + 0.425, cz, matDarkMetal, true, 'tower_wall');

    const resStairZ = cz - d / 2 - 1.1;
    const resStartX = cx - 4.2;
    const resEndX = cx + 2.8;
    for (let s = 0; s < 14; s++) {
      const t = (s + 0.5) / 14;
      resBatch.addBox(matDarkMetal, 7.0 / 14 + 0.04, h / 14, 1.9, THREE.MathUtils.lerp(resStartX, resEndX, t), t * h, resStairZ);
    }
    walkableSurfaces.push({
      minX: resStartX,
      maxX: resEndX,
      minZ: resStairZ - 0.95,
      maxZ: resStairZ + 1.05,
      maxStepUp: 0.65,
      getY: (x) => THREE.MathUtils.clamp((x - resStartX) / 7.0, 0, 1) * h,
    });
    addBatchedSolid(resBatch, 2.2, 0.26, 2.2, resEndX + 1.1, h - 0.13, resStairZ + 0.1, matDarkMetal, false);
    walkableSurfaces.push({ minX: resEndX, maxX: resEndX + 2.2, minZ: resStairZ - 0.95, maxZ: cz - d / 2 + 0.4, maxStepUp: 0.65, getY: () => h });

    resBatch.addBox(matCeilWarm, 2.2, 0.08, 0.28, cx, h - 0.35, cz);
  }

  // E) NEW South Gate Provision Shop (22, 46): Enterable Small Corner Shop w/ Counter, Shelves & 2 Doors
  {
    const shBatch = southBatch;
    const cx = 22;
    const cz = 46;
    const w = 10;
    const d = 8;
    const h = 3.8;
    const floorY = 0.2;

    buildingsZones.push({ label: 'South Gate Provision Shop', minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2 });
    addBatchedSolid(shBatch, w + 0.6, 0.2, d + 0.6, cx, 0.1, cz, matConcreteDark, false);
    walkableSurfaces.push({ minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2, maxStepUp: 0.35, getY: () => floorY });

    // South Storefront Display Windows
    addWindowedWall(shBatch, glassBatch, addBatchedSolid, 'x', cx, 0, cz + d / 2, w, h, 0.4, interiorMats.shopBrick, interiorMats.windowGlass, [-2.2, 2.2], 2.2, 0.95, 1.5, 'shop');
    // East Alley Window
    addWindowedWall(shBatch, glassBatch, addBatchedSolid, 'z', cx + w / 2, 0, cz, d, h, 0.4, interiorMats.shopBrick, interiorMats.windowGlass, [0], 2.2, 1.05, 1.35, 'shop');
    // West Entrance Wall (x=17) with storefront window [42..45] + door_south_shop_w [45..46.95]
    addWindowedWall(shBatch, glassBatch, addBatchedSolid, 'z', cx - w / 2, 0, 43.5, 3.0, h, 0.4, interiorMats.shopBrick, interiorMats.windowGlass, [0], 1.6, 0.95, 1.5, 'shop');
    addBatchedSolid(shBatch, 0.4, 1.15, 1.95, cx - w / 2, 3.225, 45.975, interiorMats.shopBrick, true, 'shop');
    addBatchedSolid(shBatch, 0.4, h, 3.05, cx - w / 2, h / 2, 48.475, interiorMats.shopBrick, true, 'shop');
    // Awning overhang on West front
    addBatchedSolid(shBatch, 1.1, 0.18, 6.2, cx - w / 2 - 0.55, 2.95, cz, interiorMats.wood, false);

    // North Rear Alley Wall (z=42) with door_south_shop_n [21..22.9]
    addDoorwayWall(shBatch, addBatchedSolid, 'x', cz - d / 2, 0, cx - w / 2, cx + w / 2, 21.0, 22.9, h, 2.68, 0.4, interiorMats.shopBrick, 'shop');

    // Interior Shop Counter, Shelves & Back Utility Partition
    addBatchedSolid(shBatch, 0.34, h - 0.2, 4.2, 23.8, h / 2, 44.2, matConcreteDark, true, 'interior_wall');
    addShopCounterProp(shBatch, addBatchedSolid, 21.0, floorY, 47.4, 3.8, 0.85, interiorMats);
    addStorageShelfProp(shBatch, addBatchedSolid, 26.25, floorY, 44.0, 0.85, 2.8, interiorMats);
    addBatchedSolid(shBatch, w + 0.6, 0.34, d + 0.6, cx, h + 0.17, cz, matDarkMetal, true, 'shop_roof');

    shBatch.addBox(matCeilWarm, 2.0, 0.08, 0.26, cx, h - 0.08, cz);
  }

  // ---------------------------------------------------------------------------
  // 6c. SEALED / INACCESSIBLE INDUSTRIAL BUILDINGS (4 Blocks — Urban Cover)
  // ---------------------------------------------------------------------------
  const sealedBatch = northCentralBatch;
  const buildSealedStructure = (
    cx: number,
    cz: number,
    w: number,
    d: number,
    h: number,
    wallMat: THREE.Material,
    hasFuelTanks = false
  ) => {
    const by = map1GroundHeightAt(cx, cz);
    addBatchedSolid(sealedBatch, w, h, d, cx, by + h / 2, cz, wallMat, true, 'sealed_building');
    // Roof cap & industrial HVAC box
    addBatchedSolid(sealedBatch, w + 0.45, 0.32, d + 0.45, cx, by + h + 0.16, cz, matDarkMetal, true, 'sealed_building');
    addBatchedSolid(sealedBatch, w * 0.28, 0.75, d * 0.28, cx - w * 0.18, by + h + 0.7, cz, matDarkMetal, false);
    // Shuttered roll-up steel door trim & boarded window strips (strictly cosmetic depth offset)
    addBatchedSolid(sealedBatch, Math.min(3.2, w * 0.36), 2.5, 0.18, cx, by + 1.25, cz + d / 2 + 0.08, matSealedShutter, false);
    addBatchedSolid(sealedBatch, Math.min(3.2, w * 0.36), 2.5, 0.18, cx, by + 1.25, cz - d / 2 - 0.08, matSealedShutter, false);
    addBatchedSolid(sealedBatch, 0.18, 0.9, d * 0.48, cx - w / 2 - 0.08, by + h * 0.56, cz, matSealedShutter, false);
    addBatchedSolid(sealedBatch, 0.18, 0.9, d * 0.48, cx + w / 2 + 0.08, by + h * 0.56, cz, matSealedShutter, false);

    if (hasFuelTanks) {
      const tankGeo = new THREE.CylinderGeometry(1.45, 1.45, 7.6, 14);
      tankGeo.rotateZ(Math.PI / 2);
      for (const tz of [cz - 3.0, cz + 3.0]) {
        const tank = new THREE.Mesh(tankGeo, matSteel);
        tank.position.set(cx - w / 2 - 4.4, by + 1.85, tz);
        tank.castShadow = true;
        tank.receiveShadow = true;
        root.add(tank);
        raycastTargets.push(tank);
        addBoxCollider(cx - w / 2 - 8.2, cx - w / 2 - 0.6, by, by + 3.4, tz - 1.5, tz + 1.5, 'fuel_tank');
      }
    }
  };

  buildSealedStructure(76, 34, 10, 10, 4.4, matConcrete);
  buildSealedStructure(78, -46, 12, 16, 5.0, matSteel, true);
  buildSealedStructure(-76, -48, 11, 12, 4.2, matSteel);
  buildSealedStructure(18, -80, 11, 9, 4.2, matConcreteDark);

  // ---------------------------------------------------------------------------
  // 7. MAX 4 MAJOR TALL 3-LEVEL TACTICAL TOWERS (Phase 23+24 + THREE.LOD)
  // 1 Outside Perimeter + 3 Inside Compound | Distinct Silhouettes | 3-Flight Wrap-Around Stairs
  // ---------------------------------------------------------------------------
  const matTowerDeck = new THREE.MeshStandardMaterial({
    map: textures.concreteDark,
    color: theme.towerStyle.deckHex,
    roughness: 0.88,
    metalness: 0.08,
  });
  const matTowerRail = new THREE.MeshStandardMaterial({
    color: theme.towerStyle.railHex,
    roughness: 0.45,
    metalness: 0.68,
  });
  const matTowerBeacon = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: theme.towerStyle.beaconHex,
    emissiveIntensity: 0.9,
  });

  const buildTallTacticalTower = (spec: MapTowerSpec) => {
    const { id, name: label, style, x: tx, z: tz, midY, deckY, stairDirX: sx, stairDirZ: sz, hasCanopy } = spec;
    const midY2 = spec.midY2 ?? (midY + deckY) * 0.5;
    const tBatch = tz > 20 && tx > -40 && tx < 10 ? southBatch : tx < 0 ? westBatch : eastBatch;

    const deckSize =
      style === 'command_bastion' ? 7.0 : style === 'armored_gatehouse' ? 6.8 : 6.6;
    const half = deckSize / 2;
    const baseY = map1GroundHeightAt(tx, tz);
    const stairW = 2.5;
    const stairSteps = 14;

    const absMid1Y = baseY + midY;
    const absMid2Y = baseY + midY2;
    const absDeckY = baseY + deckY;

    const deckMinX = tx - half;
    const deckMaxX = tx + half;
    const deckMinZ = tz - half;
    const deckMaxZ = tz + half;

    buildingsZones.push(
      { label: `${label} Sniper Rooftop`, minX: deckMinX, maxX: deckMaxX, minZ: deckMinZ, maxZ: deckMaxZ, minY: absDeckY - 0.8 },
      { label: `${label} Level 2 Observation`, minX: deckMinX, maxX: deckMaxX, minZ: deckMinZ, maxZ: deckMaxZ, minY: absMid2Y - 0.8 },
      { label: `${label} Level 1 Guardroom`, minX: deckMinX, maxX: deckMaxX, minZ: deckMinZ, maxZ: deckMaxZ, minY: absMid1Y - 0.8 }
    );

    // LOD container for high-frequency rails, soffits, canopy & tactical rooftop silhouette details
    const lod = new THREE.LOD();
    lod.position.set(tx, baseY, tz);
    const hiDetail = new THREE.Group();
    const loDetail = new THREE.Group();
    lod.addLevel(hiDetail, 0);
    lod.addLevel(loDetail, 76);
    root.add(lod);

    const wallMat =
      style === 'armored_gatehouse'
        ? matOlivePaint
        : style === 'outside_recon'
          ? interiorMats.plasterWarm
          : style === 'steel_lattice'
            ? matSteel
            : matConcrete;

    const colSize = style === 'command_bastion' ? 0.62 : style === 'armored_gatehouse' ? 0.58 : 0.5;
    const colOff = half - 0.32;
    const colHeight = deckY - 0.32;

    // 4 Main Structural Corner Columns + Concrete Footings + Ground Base Apron
    addBatchedSolid(tBatch, deckSize + 0.8, 0.24, deckSize + 0.8, tx, baseY - 0.08, tz, matConcreteDark, false);
    for (const cx of [tx - colOff, tx + colOff]) {
      for (const cz of [tz - colOff, tz + colOff]) {
        addBatchedSolid(tBatch, colSize, colHeight, colSize, cx, baseY + colHeight / 2, cz, matDarkMetal, true, 'tower_col');
        addBatchedSolid(tBatch, colSize + 0.34, 0.36, colSize + 0.34, cx, baseY + 0.18, cz, matConcrete, false);
      }
    }

    // Ground Shelter Alcove for Command Bastion & Armored Gatehouse (open walk-through cover)
    if (style === 'command_bastion' || style === 'armored_gatehouse') {
      addBatchedSolid(tBatch, deckSize - 1.2, 1.15, 0.34, tx, baseY + 0.575, tz - sz * (half - 0.22), matSandbag, true, 'cover');
      addBatchedSolid(tBatch, 0.34, 1.15, deckSize * 0.55, tx - sx * (half - 0.22), baseY + 0.575, tz, matConcrete, true, 'cover');
    }

    // -------------------------------------------------------------------------
    // LEVEL 1 GUARDROOM FLOOR SLAB (y = absMid1Y) & OPENINGS (Doorway on sx face: Z in [1.2..2.9])
    // -------------------------------------------------------------------------
    addBatchedSolid(tBatch, deckSize, 0.28, deckSize, tx, absMid1Y - 0.14, tz, matTowerDeck, false, 'tower_mid_floor');
    walkableSurfaces.push({ minX: deckMinX, maxX: deckMaxX, minZ: deckMinZ, maxZ: deckMaxZ, maxStepUp: 0.65, getY: () => absMid1Y });
    const hL1 = midY2 - midY;
    // -sx, +sz, -sz half-walls + upper headers forming wide firing slots
    addBatchedSolid(tBatch, 0.28, 1.1, deckSize, tx - sx * (half - 0.14), absMid1Y + 0.55, tz, wallMat, true, 'tower_wall');
    addBatchedSolid(tBatch, 0.28, 0.72, deckSize, tx - sx * (half - 0.14), absMid1Y + hL1 - 0.56, tz, wallMat, true, 'tower_wall');
    addBatchedSolid(tBatch, deckSize, 1.1, 0.28, tx, absMid1Y + 0.55, tz + sz * (half - 0.14), wallMat, true, 'tower_wall');
    addBatchedSolid(tBatch, deckSize, 0.72, 0.28, tx, absMid1Y + hL1 - 0.56, tz + sz * (half - 0.14), wallMat, true, 'tower_wall');
    addBatchedSolid(tBatch, deckSize, 1.1, 0.28, tx, absMid1Y + 0.55, tz - sz * (half - 0.14), wallMat, true, 'tower_wall');
    addBatchedSolid(tBatch, deckSize, 0.72, 0.28, tx, absMid1Y + hL1 - 0.56, tz - sz * (half - 0.14), wallMat, true, 'tower_wall');
    // +sx wall leaving clear 1.9m doorway opening between Z = tz + sz*1.1 and tz + sz*(half - 0.35)
    const sxSideLen = half + 1.05;
    addBatchedSolid(tBatch, 0.28, hL1 - 0.25, sxSideLen, tx + sx * (half - 0.14), absMid1Y + (hL1 - 0.25) / 2, tz - sz * (half - sxSideLen / 2), wallMat, true, 'tower_wall');
    queueCrate(tx - sx * 1.35, absMid1Y + 0.5, tz - sz * 1.35, 1.0, 0, true);

    // -------------------------------------------------------------------------
    // LEVEL 2 OBSERVATION ROOM SLAB (y = absMid2Y) & OPENINGS (Doorway on -sz face: X in [1.1..2.9])
    // -------------------------------------------------------------------------
    addBatchedSolid(tBatch, deckSize, 0.28, deckSize, tx, absMid2Y - 0.14, tz, matTowerDeck, false, 'tower_mid_floor');
    walkableSurfaces.push({ minX: deckMinX, maxX: deckMaxX, minZ: deckMinZ, maxZ: deckMaxZ, maxStepUp: 0.65, getY: () => absMid2Y });
    const hL2 = deckY - midY2;
    addBatchedSolid(tBatch, 0.28, 1.08, deckSize, tx - sx * (half - 0.14), absMid2Y + 0.54, tz, wallMat, true, 'tower_wall');
    addBatchedSolid(tBatch, 0.28, 0.72, deckSize, tx - sx * (half - 0.14), absMid2Y + hL2 - 0.56, tz, wallMat, true, 'tower_wall');
    addBatchedSolid(tBatch, 0.28, 1.08, deckSize, tx + sx * (half - 0.14), absMid2Y + 0.54, tz, wallMat, true, 'tower_wall');
    addBatchedSolid(tBatch, 0.28, 0.72, deckSize, tx + sx * (half - 0.14), absMid2Y + hL2 - 0.56, tz, wallMat, true, 'tower_wall');
    addBatchedSolid(tBatch, deckSize, 1.08, 0.28, tx, absMid2Y + 0.54, tz + sz * (half - 0.14), wallMat, true, 'tower_wall');
    addBatchedSolid(tBatch, deckSize, 0.72, 0.28, tx, absMid2Y + hL2 - 0.56, tz + sz * (half - 0.14), wallMat, true, 'tower_wall');
    // -sz wall leaving clear 1.9m doorway opening between X = tx + sx*1.1 and tx + sx*(half - 0.35)
    addBatchedSolid(tBatch, sxSideLen, hL2 - 0.25, 0.28, tx - sx * (half - sxSideLen / 2), absMid2Y + (hL2 - 0.25) / 2, tz - sz * (half - 0.14), wallMat, true, 'tower_wall');
    tBatch.addBox(matCeilCool, 1.6, 0.08, 0.22, tx, absMid2Y - 0.32, tz);
    tBatch.addBox(matCeilWarm, 1.6, 0.08, 0.22, tx, absDeckY - 0.34, tz);

    // -------------------------------------------------------------------------
    // LEVEL 3 TOP SNIPER ROOFTOP DECK (y = absDeckY) + PARAPETS + TACTICAL COVER
    // -------------------------------------------------------------------------
    addBatchedSolid(tBatch, deckSize, 0.32, deckSize, tx, absDeckY - 0.16, tz, matTowerDeck, false, 'tower_deck');
    walkableSurfaces.push({ minX: deckMinX, maxX: deckMaxX, minZ: deckMinZ, maxZ: deckMaxZ, maxStepUp: 0.65, getY: () => absDeckY });

    const pH = 1.08;
    const pY = absDeckY + pH / 2;
    const wallT = 0.28;
    const parapetMat = style === 'command_bastion' ? matConcrete : matOlivePaint;
    // Closed edges: +sz, -sz, +sx
    addBatchedSolid(tBatch, deckSize, pH, wallT, tx, pY, tz + sz * (half - wallT / 2), parapetMat, true, 'tower_wall');
    addBatchedSolid(tBatch, deckSize, pH, wallT, tx, pY, tz - sz * (half - wallT / 2), parapetMat, true, 'tower_wall');
    addBatchedSolid(tBatch, wallT, pH, deckSize, tx + sx * (half - wallT / 2), pY, tz, parapetMat, true, 'tower_wall');
    // -sx edge leaves 2.0m rooftop entrance gap [tz - sz*3.0 .. tz - sz*1.0] connecting directly to Top Entry Bridge!
    const roofGapSpan = deckSize - 2.3;
    addBatchedSolid(tBatch, wallT, pH, roofGapSpan, tx - sx * (half - wallT / 2), pY, tz + sz * (half - roofGapSpan / 2), parapetMat, true, 'tower_wall');
    // Corner low sandbag cover inside rooftop (clear of rooftop sniper pickup at tower center)
    addBatchedSolid(tBatch, 1.6, 0.85, 0.36, tx + sx * 1.4, absDeckY + 0.425, tz + sz * 1.85, matSandbag, true, 'cover');

    // Roof canopy / beacon / architectural silhouette differentiation (batched + LOD)
    if (hasCanopy) {
      for (const cx of [tx - colOff, tx + colOff]) {
        for (const cz of [tz - colOff, tz + colOff]) {
          addBatchedSolid(tBatch, 0.16, 2.85, 0.16, cx, absDeckY + 1.425, cz, matDarkMetal, false);
        }
      }
      const canopyMat = style === 'outside_recon' ? matOlivePaint : style === 'armored_gatehouse' ? matConcreteDark : matSteel;
      const canopyHi = new THREE.Mesh(new THREE.ConeGeometry(half * 1.54, 1.5, 4), canopyMat);
      canopyHi.rotation.y = Math.PI / 4;
      canopyHi.position.set(0, deckY + 3.55, 0);
      canopyHi.castShadow = true;
      hiDetail.add(canopyHi);

      const canopyLo = new THREE.Mesh(new THREE.BoxGeometry(deckSize + 0.3, 0.4, deckSize + 0.3), canopyMat);
      canopyLo.position.set(0, deckY + 2.95, 0);
      loDetail.add(canopyLo);
    } else {
      // Open-sky Command Bastion radar-comms corner mast & raised sniper crest shield
      addBatchedSolid(tBatch, 0.16, 2.7, 0.16, tx + sx * (half - 0.35), absDeckY + 1.35, tz + sz * (half - 0.35), matDarkMetal, false);
      const crestShield = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.48, 0.16), matDarkMetal);
      crestShield.position.set(0, deckY + 1.15, -sz * (half - 0.16));
      hiDetail.add(crestShield);
    }

    // Style-specific architectural accents in hiDetail LOD (zero extra draw calls beyond 76m!)
    if (style === 'steel_lattice') {
      const braceGeo = new THREE.BoxGeometry(0.1, Math.hypot(deckSize - 0.7, midY), 0.1);
      const braceAng = Math.atan2(deckSize - 0.7, midY);
      for (const side of [-1, 1]) {
        const bMesh = new THREE.Mesh(braceGeo, matDarkMetal);
        bMesh.position.set(side * (half - 0.2), midY * 0.5, 0);
        bMesh.rotation.x = side * braceAng;
        hiDetail.add(bMesh);
      }
    }
    const beacon = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.28, 0.32), matTowerBeacon);
    beacon.position.set(sx * (half - 0.35), deckY + (hasCanopy ? 2.8 : 2.75), sz * (half - 0.35));
    hiDetail.add(beacon);

    // -------------------------------------------------------------------------
    // CONTINUOUS 3-FLIGHT WRAP-AROUND PHYSICAL STAIRS (ZERO GAPS, ZERO TELEPORTATION)
    // -------------------------------------------------------------------------
    // Flight 1 (+sz face: Z in [tz + sz*half .. tz + sz*(half+stairW)]): Ground -> L1
    const f1ZCenter = tz + sz * (half + stairW / 2);
    const f1StartX = tx - sx * (half - 0.2);
    const f1EndX = tx + sx * half;
    const f1Run = Math.abs(f1EndX - f1StartX);
    const f1StepW = f1Run / stairSteps;
    const f1StepH = midY / stairSteps;
    for (let s = 0; s < stairSteps; s++) {
      tBatch.addBox(matConcrete, f1StepW + 0.06, f1StepH, stairW - 0.08, f1StartX + sx * (s + 0.5) * f1StepW, baseY + (s + 0.5) * f1StepH, f1ZCenter);
    }
    // Ground approach pad at base of Flight 1
    addBatchedSolid(tBatch, 1.8, 0.22, stairW, f1StartX - sx * 0.9, baseY - 0.08, f1ZCenter, matConcreteDark, false);
    walkableSurfaces.push({
      minX: Math.min(f1StartX - sx * 1.8, f1StartX),
      maxX: Math.max(f1StartX - sx * 1.8, f1StartX),
      minZ: f1ZCenter - stairW / 2,
      maxZ: f1ZCenter + stairW / 2,
      maxStepUp: 0.55,
      getY: () => baseY + 0.03,
    });
    const f1Len = Math.hypot(f1Run, midY);
    const f1Ang = Math.atan2(midY, f1Run);
    const f1Soffit = new THREE.Mesh(new THREE.BoxGeometry(f1Len, 0.16, stairW - 0.06), matTowerRail);
    f1Soffit.position.set((f1StartX + f1EndX) / 2 - tx, midY / 2 - 0.09, f1ZCenter - tz);
    f1Soffit.rotation.z = sx * f1Ang;
    hiDetail.add(f1Soffit);
    for (const rz of [f1ZCenter - (stairW / 2 - 0.08), f1ZCenter + (stairW / 2 - 0.08)]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(f1Len, 0.09, 0.09), matTowerRail);
      rail.position.set((f1StartX + f1EndX) / 2 - tx, midY / 2 + 0.92, rz - tz);
      rail.rotation.z = sx * f1Ang;
      hiDetail.add(rail);
    }
    addBoxCollider(Math.min(f1StartX, f1EndX), Math.max(f1StartX, f1EndX), baseY, absMid1Y + 0.92, f1ZCenter - stairW / 2 - 0.08, f1ZCenter - stairW / 2 + 0.1, 'tower_rail');
    addBoxCollider(Math.min(f1StartX, f1EndX), Math.max(f1StartX, f1EndX), baseY, absMid1Y + 0.92, f1ZCenter + stairW / 2 - 0.1, f1ZCenter + stairW / 2 + 0.08, 'tower_rail');
    walkableSurfaces.push({
      minX: Math.min(f1StartX, f1EndX),
      maxX: Math.max(f1StartX, f1EndX),
      minZ: f1ZCenter - stairW / 2,
      maxZ: f1ZCenter + stairW / 2,
      maxStepUp: 0.65,
      getY: (x) => baseY + THREE.MathUtils.clamp(((x - f1StartX) * sx) / f1Run, 0, 1) * midY,
    });

    // L1 Corner Landing + L1 Entry Bridge into Level 1 Room & Flight 2 start
    const sxLaneCenterX = tx + sx * (half + stairW / 2);
    const l1CornerZ = tz + sz * (half + stairW / 2);
    addBatchedSolid(tBatch, stairW, 0.26, stairW, sxLaneCenterX, absMid1Y - 0.13, l1CornerZ, matTowerDeck, false, 'tower_landing');
    walkableSurfaces.push({
      minX: sxLaneCenterX - stairW / 2,
      maxX: sxLaneCenterX + stairW / 2,
      minZ: l1CornerZ - stairW / 2,
      maxZ: l1CornerZ + stairW / 2,
      maxStepUp: 0.65,
      getY: () => absMid1Y,
    });
    const l1PorchZ0 = tz + sz * 1.1;
    const l1PorchZ1 = tz + sz * half;
    const l1PorchLen = Math.abs(l1PorchZ1 - l1PorchZ0);
    addBatchedSolid(tBatch, stairW, 0.26, l1PorchLen, sxLaneCenterX, absMid1Y - 0.13, (l1PorchZ0 + l1PorchZ1) / 2, matTowerDeck, false, 'tower_landing');
    walkableSurfaces.push({
      minX: sxLaneCenterX - stairW / 2,
      maxX: sxLaneCenterX + stairW / 2,
      minZ: Math.min(l1PorchZ0, l1PorchZ1),
      maxZ: Math.max(l1PorchZ0, l1PorchZ1),
      maxStepUp: 0.65,
      getY: () => absMid1Y,
    });
    // Outer L1 landing column & rails
    addBatchedSolid(tBatch, 0.26, midY - 0.26, 0.26, tx + sx * (half + stairW - 0.16), baseY + (midY - 0.26) / 2, tz + sz * (half + stairW - 0.16), matDarkMetal, true, 'tower_col');
    addBatchedSolid(tBatch, stairW, 0.98, 0.16, sxLaneCenterX, absMid1Y + 0.49, tz + sz * (half + stairW - 0.08), matTowerRail, true, 'tower_rail');
    addBatchedSolid(tBatch, 0.16, 0.98, stairW + l1PorchLen, tx + sx * (half + stairW - 0.08), absMid1Y + 0.49, (l1PorchZ0 + tz + sz * (half + stairW)) / 2, matTowerRail, true, 'tower_rail');

    // Flight 2 (+sx face: Z climbs from l1PorchZ0 to tz - sz*half): L1 -> L2
    const f2StartZ = l1PorchZ0;
    const f2EndZ = tz - sz * half;
    const f2Run = Math.abs(f2EndZ - f2StartZ);
    const f2StepD = f2Run / stairSteps;
    const f2StepH = (midY2 - midY) / stairSteps;
    for (let s = 0; s < stairSteps; s++) {
      tBatch.addBox(matConcrete, stairW - 0.08, f2StepH, f2StepD + 0.06, sxLaneCenterX, absMid1Y + (s + 0.5) * f2StepH, f2StartZ - sz * (s + 0.5) * f2StepD);
    }
    const f2Len = Math.hypot(f2Run, midY2 - midY);
    const f2Ang = Math.atan2(midY2 - midY, f2Run);
    const f2Soffit = new THREE.Mesh(new THREE.BoxGeometry(stairW - 0.06, 0.16, f2Len), matTowerRail);
    f2Soffit.position.set(sxLaneCenterX - tx, (midY + midY2) / 2 - 0.09, (f2StartZ + f2EndZ) / 2 - tz);
    f2Soffit.rotation.x = sz * f2Ang;
    hiDetail.add(f2Soffit);
    for (const rx of [sxLaneCenterX - (stairW / 2 - 0.08), sxLaneCenterX + (stairW / 2 - 0.08)]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, f2Len), matTowerRail);
      rail.position.set(rx - tx, (midY + midY2) / 2 + 0.92, (f2StartZ + f2EndZ) / 2 - tz);
      rail.rotation.x = sz * f2Ang;
      hiDetail.add(rail);
    }
    addBoxCollider(sxLaneCenterX - stairW / 2 - 0.08, sxLaneCenterX - stairW / 2 + 0.1, absMid1Y, absMid2Y + 0.92, Math.min(f2StartZ, f2EndZ), Math.max(f2StartZ, f2EndZ), 'tower_rail');
    addBoxCollider(sxLaneCenterX + stairW / 2 - 0.1, sxLaneCenterX + stairW / 2 + 0.08, absMid1Y, absMid2Y + 0.92, Math.min(f2StartZ, f2EndZ), Math.max(f2StartZ, f2EndZ), 'tower_rail');
    walkableSurfaces.push({
      minX: sxLaneCenterX - stairW / 2,
      maxX: sxLaneCenterX + stairW / 2,
      minZ: Math.min(f2StartZ, f2EndZ),
      maxZ: Math.max(f2StartZ, f2EndZ),
      maxStepUp: 0.65,
      getY: (_x, z) => absMid1Y + THREE.MathUtils.clamp(((f2StartZ - z) * sz) / f2Run, 0, 1) * (midY2 - midY),
    });

    // L2 Corner Landing + L2 Entry Porch into Level 2 Room & Flight 3 start
    const f3ZCenter = tz - sz * (half + stairW / 2);
    addBatchedSolid(tBatch, stairW, 0.26, stairW, sxLaneCenterX, absMid2Y - 0.13, f3ZCenter, matTowerDeck, false, 'tower_landing');
    walkableSurfaces.push({
      minX: sxLaneCenterX - stairW / 2,
      maxX: sxLaneCenterX + stairW / 2,
      minZ: f3ZCenter - stairW / 2,
      maxZ: f3ZCenter + stairW / 2,
      maxStepUp: 0.65,
      getY: () => absMid2Y,
    });
    const l2PorchX0 = tx + sx * 1.1;
    const l2PorchX1 = tx + sx * half;
    const l2PorchLen = Math.abs(l2PorchX1 - l2PorchX0);
    addBatchedSolid(tBatch, l2PorchLen, 0.26, stairW, (l2PorchX0 + l2PorchX1) / 2, absMid2Y - 0.13, f3ZCenter, matTowerDeck, false, 'tower_landing');
    walkableSurfaces.push({
      minX: Math.min(l2PorchX0, l2PorchX1),
      maxX: Math.max(l2PorchX0, l2PorchX1),
      minZ: f3ZCenter - stairW / 2,
      maxZ: f3ZCenter + stairW / 2,
      maxStepUp: 0.65,
      getY: () => absMid2Y,
    });
    addBatchedSolid(tBatch, 0.26, midY2 - 0.26, 0.26, tx + sx * (half + stairW - 0.16), baseY + (midY2 - 0.26) / 2, tz - sz * (half + stairW - 0.16), matDarkMetal, true, 'tower_col');
    addBatchedSolid(tBatch, 0.16, 0.98, stairW, tx + sx * (half + stairW - 0.08), absMid2Y + 0.49, f3ZCenter, matTowerRail, true, 'tower_rail');
    addBatchedSolid(tBatch, stairW + l2PorchLen, 0.98, 0.16, (l2PorchX0 + tx + sx * (half + stairW)) / 2, absMid2Y + 0.49, tz - sz * (half + stairW - 0.08), matTowerRail, true, 'tower_rail');

    // Flight 3 (-sz face: X climbs from l2PorchX0 to tx - sx*half): L2 -> Top Rooftop
    const f3StartX = l2PorchX0;
    const f3EndX = tx - sx * half;
    const f3Run = Math.abs(f3EndX - f3StartX);
    const f3StepW = f3Run / stairSteps;
    const f3StepH = (deckY - midY2) / stairSteps;
    for (let s = 0; s < stairSteps; s++) {
      tBatch.addBox(matConcrete, f3StepW + 0.06, f3StepH, stairW - 0.08, f3StartX - sx * (s + 0.5) * f3StepW, absMid2Y + (s + 0.5) * f3StepH, f3ZCenter);
    }
    const f3Len = Math.hypot(f3Run, deckY - midY2);
    const f3Ang = Math.atan2(deckY - midY2, f3Run);
    const f3Soffit = new THREE.Mesh(new THREE.BoxGeometry(f3Len, 0.16, stairW - 0.06), matTowerRail);
    f3Soffit.position.set((f3StartX + f3EndX) / 2 - tx, (midY2 + deckY) / 2 - 0.09, f3ZCenter - tz);
    f3Soffit.rotation.z = -sx * f3Ang;
    hiDetail.add(f3Soffit);
    for (const rz of [f3ZCenter - (stairW / 2 - 0.08), f3ZCenter + (stairW / 2 - 0.08)]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(f3Len, 0.09, 0.09), matTowerRail);
      rail.position.set((f3StartX + f3EndX) / 2 - tx, (midY2 + deckY) / 2 + 0.92, rz - tz);
      rail.rotation.z = -sx * f3Ang;
      hiDetail.add(rail);
    }
    addBoxCollider(Math.min(f3StartX, f3EndX), Math.max(f3StartX, f3EndX), absMid2Y, absDeckY + 0.92, f3ZCenter - stairW / 2 - 0.08, f3ZCenter - stairW / 2 + 0.1, 'tower_rail');
    addBoxCollider(Math.min(f3StartX, f3EndX), Math.max(f3StartX, f3EndX), absMid2Y, absDeckY + 0.92, f3ZCenter + stairW / 2 - 0.1, f3ZCenter + stairW / 2 + 0.08, 'tower_rail');
    walkableSurfaces.push({
      minX: Math.min(f3StartX, f3EndX),
      maxX: Math.max(f3StartX, f3EndX),
      minZ: f3ZCenter - stairW / 2,
      maxZ: f3ZCenter + stairW / 2,
      maxStepUp: 0.65,
      getY: (x) => absMid2Y + THREE.MathUtils.clamp(((f3StartX - x) * sx) / f3Run, 0, 1) * (deckY - midY2),
    });

    // L3 Top Corner Landing + Rooftop Entry Bridge (-sx face: Z in [tz - sz*half .. tz - sz*1.0])
    const negSxLaneX = tx - sx * (half + stairW / 2);
    const l3BridgeLen = 2.6;
    const l3TotalD = stairW + l3BridgeLen;
    const l3CenterZ = tz - sz * (half + stairW / 2 - l3BridgeLen / 2);
    addBatchedSolid(tBatch, stairW, 0.28, l3TotalD, negSxLaneX, absDeckY - 0.14, l3CenterZ, matTowerDeck, false, 'tower_deck');
    walkableSurfaces.push({
      minX: negSxLaneX - stairW / 2,
      maxX: negSxLaneX + stairW / 2,
      minZ: l3CenterZ - l3TotalD / 2,
      maxZ: l3CenterZ + l3TotalD / 2,
      maxStepUp: 0.65,
      getY: () => absDeckY,
    });
    addBatchedSolid(tBatch, 0.26, deckY - 0.28, 0.26, tx - sx * (half + stairW - 0.16), baseY + (deckY - 0.28) / 2, tz - sz * (half + stairW - 0.16), matDarkMetal, true, 'tower_col');
    addBatchedSolid(tBatch, stairW, 0.98, 0.16, negSxLaneX, absDeckY + 0.49, tz - sz * (half + stairW - 0.08), matTowerRail, true, 'tower_rail');
    addBatchedSolid(tBatch, 0.16, 0.98, l3TotalD, tx - sx * (half + stairW - 0.08), absDeckY + 0.49, l3CenterZ, matTowerRail, true, 'tower_rail');
    addBatchedSolid(tBatch, stairW, 0.98, 0.16, negSxLaneX, absDeckY + 0.49, tz - sz * (half - l3BridgeLen + 0.08), matTowerRail, true, 'tower_rail');

    coverSpots.push(
      { position: new THREE.Vector3(tx, absDeckY, tz + sz * (half - 1.05)), normal: new THREE.Vector3(0, 0, sz), height: pH, label: `${label} Parapet` },
      { position: new THREE.Vector3(tx, absDeckY, tz - sz * (half - 1.05)), normal: new THREE.Vector3(0, 0, -sz), height: pH, label: `${label} Parapet` },
      { position: new THREE.Vector3(tx + sx * (half - 1.05), absDeckY, tz), normal: new THREE.Vector3(sx, 0, 0), height: pH, label: `${label} Parapet` }
    );

    towerNavs.push({
      id,
      deckCenter: { x: tx, z: tz },
      deckBounds: { minX: deckMinX + 0.65, maxX: deckMaxX - 0.65, minZ: deckMinZ + 0.65, maxZ: deckMaxZ - 0.65 },
      deckY: absDeckY,
      midRoomY: absMid1Y,
      midRoomPatrolPoints: [
        { x: tx - sx * 1.4, y: absMid1Y, z: tz + sz * 1.3 },
        { x: tx + sx * 1.2, y: absMid1Y, z: tz - sz * 1.2 },
      ],
      midRoomY2: absMid2Y,
      midRoom2PatrolPoints: [
        { x: tx - sx * 1.3, y: absMid2Y, z: tz - sz * 1.3 },
        { x: tx + sx * 1.3, y: absMid2Y, z: tz + sz * 1.3 },
      ],
      stairWaypoints: [
        { x: f1StartX - sx * 0.9, y: baseY, z: f1ZCenter },
        { x: f1StartX, y: baseY, z: f1ZCenter },
        { x: f1EndX, y: absMid1Y, z: f1ZCenter },
        { x: sxLaneCenterX, y: absMid1Y, z: l1CornerZ },
        { x: sxLaneCenterX, y: absMid1Y, z: f2StartZ },
        { x: sxLaneCenterX, y: absMid2Y, z: f2EndZ },
        { x: sxLaneCenterX, y: absMid2Y, z: f3ZCenter },
        { x: f3StartX, y: absMid2Y, z: f3ZCenter },
        { x: f3EndX, y: absDeckY, z: f3ZCenter },
        { x: negSxLaneX, y: absDeckY, z: f3ZCenter },
        { x: negSxLaneX, y: absDeckY, z: tz - sz * (half - 1.5) },
        { x: tx - sx * 1.5, y: absDeckY, z: tz - sz * (half - 1.5) },
      ],
      deckPatrolPoints: [
        { x: tx - sx * 1.7, y: absDeckY, z: tz - sz * 1.7 },
        { x: tx - sx * 1.7, y: absDeckY, z: tz + sz * 1.7 },
        { x: tx + sx * 1.7, y: absDeckY, z: tz + sz * 1.7 },
        { x: tx + sx * 1.7, y: absDeckY, z: tz - sz * 1.7 },
      ],
    });
  };

  for (const towerSpec of MAP1_FOUNDATION.towers) {
    buildTallTacticalTower(towerSpec);
  }

  // ---------------------------------------------------------------------------
  // 8. GUARD CHECKPOINTS (Main South Gate + North Gate)
  // ---------------------------------------------------------------------------
  {
    const cpBatch = new StaticGeometryBatcher();
    for (const cz of [40, -86]) {
      addBatchedSolid(cpBatch, 3.6, 3.1, 3.6, -6.2, 1.55, cz, matConcrete, true, 'checkpoint_booth');
      addBatchedSolid(cpBatch, 4.1, 0.3, 4.1, -6.2, 3.25, cz, matOlivePaint, false);
      const glass = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.1, 0.12), matGlass);
      glass.position.set(-4.35, 1.85, cz);
      root.add(glass);

      addBatchedSolid(cpBatch, 0.45, 1.25, 0.45, -4.1, 0.625, cz + 2.2, matBarrierYellow, true);
      addBatchedSolid(cpBatch, 7.8, 0.14, 0.14, -0.1, 1.1, cz + 2.2, matBarrierYellow, false);

      sandbagInstances.push(
        { x: 6.4, y: 0.575, z: cz + 1.6, rotY: 0, sx: 1.3 },
        { x: -6.8, y: 0.575, z: cz + 4.0, rotY: 0, sx: 1.2 }
      );
      addBoxCollider(6.4 - 2.1, 6.4 + 2.1, 0, 1.15, cz + 1.6 - 0.55, cz + 1.6 + 0.55, 'sandbag');
      addBoxCollider(-6.8 - 1.9, -6.8 + 1.9, 0, 1.15, cz + 4.0 - 0.55, cz + 4.0 + 0.55, 'sandbag');

      coverSpots.push(
        { position: new THREE.Vector3(6.4, 0, cz + 2.9), normal: new THREE.Vector3(0, 0, -1), height: 1.15, label: 'Checkpoint Sandbags' },
        { position: new THREE.Vector3(-6.8, 0, cz + 5.3), normal: new THREE.Vector3(0, 0, -1), height: 1.15, label: 'Gate Sandbags' }
      );
    }
    cpBatch.flush(root, raycastTargets, true, true, true);
  }

  // ---------------------------------------------------------------------------
  // 9. RADAR STATION (x: -44, z: -76)
  // ---------------------------------------------------------------------------
  {
    const radBatch = northCentralBatch;
    addBatchedSolid(radBatch, 8.5, 4.4, 8.5, -44, 2.2, -76, matConcreteDark, true, 'radar_bunker');
    addBatchedSolid(radBatch, 1.8, 1.2, 0.8, -39.4, 0.6, -76, matDarkMetal, true, 'radar_terminal');
  }

  const radarRotor = new THREE.Group();
  radarRotor.position.set(-44, 4.5, -76);
  root.add(radarRotor);
  const radarPedestal = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.5, 2.2, 12), matDarkMetal);
  radarPedestal.position.y = 1.1;
  radarRotor.add(radarPedestal);

  const dishPts = [
    new THREE.Vector2(0.01, 0),
    new THREE.Vector2(1.1, 0.18),
    new THREE.Vector2(2.2, 0.62),
    new THREE.Vector2(3.1, 1.35),
  ];
  const dish = new THREE.Mesh(
    new THREE.LatheGeometry(dishPts, 20),
    new THREE.MeshStandardMaterial({ color: 0xc5c8c6, roughness: 0.45, metalness: 0.35, side: THREE.DoubleSide })
  );
  dish.position.set(0, 3.2, 0);
  dish.rotation.x = Math.PI * 0.36;
  dish.castShadow = true;
  radarRotor.add(dish);
  const feedHorn = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 2.2, 8), matDarkMetal);
  feedHorn.position.set(0, 3.7, 1.4);
  feedHorn.rotation.x = Math.PI * 0.36;
  radarRotor.add(feedHorn);

  // ---------------------------------------------------------------------------
  // 10. COMMUNICATION TOWER (38m steel lattice mast at x: 42, z: -72)
  // ---------------------------------------------------------------------------
  const commBaseX = 42;
  const commBaseZ = -72;
  {
    const cBatch = northCentralBatch;
    addBatchedSolid(cBatch, 6.0, 3.2, 5.2, commBaseX - 5.5, 1.6, commBaseZ, matConcrete, true, 'comms_shed');
  }

  const mastGroup = new THREE.Group();
  mastGroup.position.set(commBaseX, 0, commBaseZ);
  root.add(mastGroup);
  const mastRedMat = new THREE.MeshStandardMaterial({ color: 0x9e3226, roughness: 0.55, metalness: 0.35 });
  const mastWhiteMat = new THREE.MeshStandardMaterial({ color: 0xcfcac0, roughness: 0.55, metalness: 0.3 });

  const mastLod = new THREE.LOD();
  const mastHi = new THREE.Group();
  const mastLo = new THREE.Group();
  mastLod.addLevel(mastHi, 0);
  mastLod.addLevel(mastLo, 85);
  mastGroup.add(mastLod);

  const tiers = 7;
  const tierH = 5.2;
  for (let t = 0; t < tiers; t++) {
    const y0 = t * tierH;
    const r0 = THREE.MathUtils.lerp(2.4, 0.45, t / tiers);
    const r1 = THREE.MathUtils.lerp(2.4, 0.45, (t + 1) / tiers);
    const tierMat = t % 2 === 0 ? mastRedMat : mastWhiteMat;

    const frame = new THREE.Mesh(
      new THREE.CylinderGeometry(r1, r0, tierH, 4, 1, true),
      new THREE.MeshStandardMaterial({ color: tierMat.color, wireframe: true, roughness: 0.5 })
    );
    frame.position.y = y0 + tierH / 2;
    mastHi.add(frame);

    for (let c = 0; c < 4; c++) {
      const ang = (c * Math.PI) / 2 + Math.PI / 4;
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, tierH, 6), tierMat);
      strut.position.set(Math.cos(ang) * ((r0 + r1) * 0.5), y0 + tierH / 2, Math.sin(ang) * ((r0 + r1) * 0.5));
      mastHi.add(strut);
    }
  }
  const mastLoShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 2.35, tiers * tierH, 4), mastRedMat);
  mastLoShaft.position.y = (tiers * tierH) * 0.5;
  mastLo.add(mastLoShaft);

  const drumGeo = new THREE.CylinderGeometry(0.85, 0.85, 0.55, 12);
  for (const [my, rot] of [[18, 0.4], [24, -1.2], [30, 2.2]] as [number, number][]) {
    const drum = new THREE.Mesh(drumGeo, mastWhiteMat);
    drum.rotation.z = Math.PI / 2;
    drum.rotation.y = rot;
    drum.position.set(Math.cos(rot) * 1.1, my, Math.sin(rot) * 1.1);
    mastHi.add(drum);
  }
  const beaconLightMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.32, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xff3b30 })
  );
  beaconLightMesh.position.y = tiers * tierH + 0.6;
  mastGroup.add(beaconLightMesh);
  addBoxCollider(commBaseX - 2.4, commBaseX + 2.4, 0, 10, commBaseZ - 2.4, commBaseZ + 2.4, 'comms_mast');

  // ---------------------------------------------------------------------------
  // 11. MILITARY VEHICLES (Shared Wheel & Part Geometries)
  // ---------------------------------------------------------------------------
  const sharedTruckChassisGeo = new THREE.BoxGeometry(2.3, 0.55, 6.4);
  const sharedTruckCabGeo = new THREE.BoxGeometry(2.25, 1.55, 2.0);
  const sharedTruckGlassGeo = new THREE.BoxGeometry(1.95, 0.65, 0.1);
  const sharedTruckBedGeo = new THREE.BoxGeometry(2.35, 1.75, 3.9);
  const sharedTruckBedMat = new THREE.MeshStandardMaterial({ color: 0x525742, roughness: 0.85 });
  const sharedTireTruckGeo = new THREE.CylinderGeometry(0.52, 0.52, 0.36, 12);
  sharedTireTruckGeo.rotateZ(Math.PI / 2);
  const sharedTireMat = new THREE.MeshStandardMaterial({ color: 0x1a1b1b, roughness: 0.88 });

  const buildMilitaryTruck = (vx: number, vz: number, rotY: number) => {
    const truck = new THREE.Group();
    const by = map1GroundHeightAt(vx, vz);
    truck.position.set(vx, by, vz);
    truck.rotation.y = rotY;
    root.add(truck);

    const chassis = new THREE.Mesh(sharedTruckChassisGeo, matDarkMetal);
    chassis.position.set(0, 0.72, 0);
    const cab = new THREE.Mesh(sharedTruckCabGeo, matOlivePaint);
    cab.position.set(0, 1.65, 2.05);
    const windshield = new THREE.Mesh(sharedTruckGlassGeo, matGlass);
    windshield.position.set(0, 1.85, 3.06);
    const cargoBed = new THREE.Mesh(sharedTruckBedGeo, sharedTruckBedMat);
    cargoBed.position.set(0, 1.85, -1.1);
    truck.add(chassis, cab, windshield, cargoBed);

    for (const side of [-1, 1]) {
      for (const zPos of [-2.1, -0.7, 2.1]) {
        const wheel = new THREE.Mesh(sharedTireTruckGeo, sharedTireMat);
        wheel.position.set(side * 1.15, 0.52, zPos);
        truck.add(wheel);
      }
    }
    truck.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
        raycastTargets.push(o);
      }
    });
    const cos = Math.abs(Math.cos(rotY));
    const sin = Math.abs(Math.sin(rotY));
    const halfX = (2.4 * cos + 6.5 * sin) * 0.5;
    const halfZ = (2.4 * sin + 6.5 * cos) * 0.5;
    addBoxCollider(vx - halfX, vx + halfX, by, by + 2.8, vz - halfZ, vz + halfZ, 'truck');
  };

  const shared4x4BodyGeo = new THREE.BoxGeometry(2.1, 1.05, 4.4);
  const shared4x4CabGeo = new THREE.BoxGeometry(1.95, 0.72, 2.3);
  const shared4x4GlassGeo = new THREE.BoxGeometry(1.75, 0.52, 0.12);
  const shared4x4TurretGeo = new THREE.CylinderGeometry(0.45, 0.5, 0.25, 12);
  const sharedTire4x4Geo = new THREE.CylinderGeometry(0.46, 0.46, 0.34, 12);
  sharedTire4x4Geo.rotateZ(Math.PI / 2);

  const buildArmoredPatrol4x4 = (vx: number, vz: number, rotY: number) => {
    const veh = new THREE.Group();
    const by = map1GroundHeightAt(vx, vz);
    veh.position.set(vx, by, vz);
    veh.rotation.y = rotY;
    root.add(veh);

    const body = new THREE.Mesh(shared4x4BodyGeo, matOlivePaint);
    body.position.set(0, 1.02, 0);
    const cabin = new THREE.Mesh(shared4x4CabGeo, matOlivePaint);
    cabin.position.set(0, 1.82, -0.15);
    const glass = new THREE.Mesh(shared4x4GlassGeo, matGlass);
    glass.position.set(0, 1.8, 1.02);
    glass.rotation.x = -0.22;
    const turret = new THREE.Mesh(shared4x4TurretGeo, matDarkMetal);
    turret.position.set(0, 2.28, -0.1);
    veh.add(body, cabin, glass, turret);

    for (const side of [-1, 1]) {
      for (const zPos of [-1.45, 1.45]) {
        const wheel = new THREE.Mesh(sharedTire4x4Geo, sharedTireMat);
        wheel.position.set(side * 1.06, 0.46, zPos);
        veh.add(wheel);
      }
    }
    veh.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
        raycastTargets.push(o);
      }
    });
    const cos = Math.abs(Math.cos(rotY));
    const sin = Math.abs(Math.sin(rotY));
    const halfX = (2.2 * cos + 4.5 * sin) * 0.5;
    const halfZ = (2.2 * sin + 4.5 * cos) * 0.5;
    addBoxCollider(vx - halfX, vx + halfX, by, by + 2.4, vz - halfZ, vz + halfZ, 'vehicle_4x4');
  };

  buildMilitaryTruck(-21, 20, 0.25);
  buildMilitaryTruck(-15, 22, 0.12);
  buildArmoredPatrol4x4(14, 30, -0.45);
  buildArmoredPatrol4x4(-16, -24, 1.2);
  buildMilitaryTruck(21, -28, -0.35);
  buildArmoredPatrol4x4(-14, -72, 0.08); // Parked outside North Motor Pool Bay

  // ---------------------------------------------------------------------------
  // 11b. DEDICATED MEDICAL AID STATION (SINGLE '+' HEALTH ROOM: cx=26.5, cz=22)
  // ---------------------------------------------------------------------------
  {
    const medBatch = new StaticGeometryBatcher();
    const medX = 26.5;
    const medZ = 22.0;
    const mw = 8.4;
    const md = 7.4;
    const mh = 3.8;
    const halfW = mw / 2;
    const halfD = md / 2;

    const matClinicWall = new THREE.MeshStandardMaterial({ color: 0xd9e2dc, roughness: 0.72, metalness: 0.05 });
    const matClinicTrim = new THREE.MeshStandardMaterial({ color: 0x1e3a34, roughness: 0.58, metalness: 0.18 });
    const matPlusWhite = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35, metalness: 0.08 });
    const matPlusRed = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xb91c1c, emissiveIntensity: 0.55, roughness: 0.3, metalness: 0.1 });
    const matPlusGreenGlow = new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x16a34a, emissiveIntensity: 0.65, roughness: 0.35 });

    buildingsZones.push({ label: 'Medical Aid Station (+)', minX: medX - halfW, maxX: medX + halfW, minZ: medZ - halfD, maxZ: medZ + halfD });
    addBatchedSolid(medBatch, mw + 0.6, 0.24, md + 0.6, medX, 0.12, medZ, matConcrete, false);
    walkableSurfaces.push({ minX: medX - halfW, maxX: medX + halfW, minZ: medZ - halfD, maxZ: medZ + halfD, maxStepUp: 0.35, getY: () => 0.24 });

    // Clinic North & South Walls with frosted tactical observation windows
    addWindowedWall(medBatch, glassBatch, addBatchedSolid, 'x', medX, 0, medZ - halfD, mw, mh, 0.42, matClinicWall, interiorMats.windowGlass, [0], 2.6, 1.15, 1.25, 'medical_room');
    addWindowedWall(medBatch, glassBatch, addBatchedSolid, 'x', medX, 0, medZ + halfD, mw, mh, 0.42, matClinicWall, interiorMats.windowGlass, [0], 2.6, 1.15, 1.25, 'medical_room');
    addBatchedSolid(medBatch, 0.42, mh, md, medX + halfW, mh / 2, medZ, matClinicWall, true, 'medical_room');
    // West Clinic Entrance (2.2m doorway z: [20.9..23.1] matching door_med_plus)
    addDoorwayWall(medBatch, addBatchedSolid, 'z', medX - halfW, 0, medZ - halfD, medZ + halfD, 20.9, 23.1, mh, 2.75, 0.42, matClinicWall, 'medical_room');
    addBatchedSolid(medBatch, mw + 0.7, 0.34, md + 0.7, medX, mh + 0.17, medZ, matClinicTrim, true, 'medical_room');

    // Interior Exam Bed, Triage Privacy Screen & Medical Cabinets (leaving central '+' floor clear!)
    addMedicalExamBedProp(medBatch, addBatchedSolid, medX + 2.5, 0.24, medZ - 2.1, false, interiorMats);
    addLockerCabinetProp(medBatch, addBatchedSolid, medX + 2.8, 0.24, medZ + 2.5, 1.8, 0.75, interiorMats);
    addBatchedSolid(medBatch, 0.18, 1.85, 2.2, medX + 0.9, 0.24 + 0.925, medZ - 2.1, matClinicTrim, true, 'cover');
    medBatch.addBox(matCeilCool, 2.2, 0.08, 0.3, medX, mh - 0.1, medZ);
    medBatch.flush(root, raycastTargets, true, true, true);

    const floorCrossH = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.03, 0.46), matPlusGreenGlow);
    floorCrossH.position.set(medX, 0.255, medZ);
    const floorCrossV = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.03, 1.75), matPlusGreenGlow);
    floorCrossV.position.set(medX, 0.255, medZ);
    root.add(floorCrossH, floorCrossV);

    const addPlusSign = (sx: number, sy: number, sz: number, rotY: number, rotX: number, scale: number) => {
      const sign = new THREE.Group();
      sign.position.set(sx, sy, sz);
      sign.rotation.y = rotY;
      sign.rotation.x = rotX;
      const board = new THREE.Mesh(new THREE.BoxGeometry(1.55 * scale, 1.55 * scale, 0.12 * scale), matPlusWhite);
      const barH = new THREE.Mesh(new THREE.BoxGeometry(1.12 * scale, 0.34 * scale, 0.16 * scale), matPlusRed);
      barH.position.z = 0.03 * scale;
      const barV = new THREE.Mesh(new THREE.BoxGeometry(0.34 * scale, 1.12 * scale, 0.16 * scale), matPlusRed);
      barV.position.z = 0.03 * scale;
      sign.add(board, barH, barV);
      root.add(sign);
    };

    addPlusSign(medX - halfW - 0.28, 3.28, medZ, -Math.PI / 2, 0, 0.95);
    addPlusSign(medX, 2.35, medZ + halfD + 0.28, 0, 0, 1.25);
    addPlusSign(medX, 2.35, medZ - halfD - 0.28, Math.PI, 0, 1.15);
    addPlusSign(medX, mh + 0.38, medZ, 0, -Math.PI / 2, 2.2);
  }

  // (All 4 tall tactical towers — including Command Overwatch — are built cleanly by buildTallTacticalTower above)

  // ---------------------------------------------------------------------------
  // 11d. EXISTING TACTICAL ROPE / ZIPLINE NETWORK (Kept functional, no unrequested extras)
  // ---------------------------------------------------------------------------
  {
    const matCable = new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.32, metalness: 0.85 });
    const matZiplineBeacon = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 0.9, roughness: 0.25 });
    const matPulley = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.38, metalness: 0.45 });

    const sharedPostGeo = new THREE.CylinderGeometry(0.11, 0.14, 2.25, 10);
    const sharedCapGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.24, 12);
    const sharedRingGeo = new THREE.RingGeometry(0.65, 0.85, 24);
    const sharedTrolleyGeo = new THREE.BoxGeometry(0.28, 0.24, 0.28);

    const addZipline = (def: ZiplineDef) => {
      ziplines.push(def);
      const pA = new THREE.Vector3(def.endA.x, def.endA.y + 2.05, def.endA.z);
      const pB = new THREE.Vector3(def.endB.x, def.endB.y + 2.05, def.endB.z);
      const spanVec = new THREE.Vector3().subVectors(pB, pA);
      const len = spanVec.length();

      for (const end of [def.endA, def.endB]) {
        const post = new THREE.Mesh(sharedPostGeo, matDarkMetal);
        post.position.set(end.x, end.y + 1.125, end.z);
        const cap = new THREE.Mesh(sharedCapGeo, matPulley);
        cap.position.set(end.x, end.y + 2.1, end.z);
        const padRing = new THREE.Mesh(sharedRingGeo, matZiplineBeacon);
        padRing.rotation.x = -Math.PI / 2;
        padRing.position.set(end.x, end.y + 0.05, end.z);
        root.add(post, cap, padRing);
      }

      const cableMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, len, 6), matCable);
      cableMesh.position.copy(pA).addScaledVector(spanVec, 0.5);
      cableMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), spanVec.clone().normalize());
      root.add(cableMesh);

      for (const t of [0.06, 0.94]) {
        const trolley = new THREE.Mesh(sharedTrolleyGeo, matPulley);
        trolley.position.copy(pA).addScaledVector(spanVec, t);
        trolley.position.y -= 0.14;
        root.add(trolley);
      }
    };

    for (const c of MAP1_FOUNDATION.ziplineCandidates) {
      if (c.status !== 'active') continue;
      const fromBldg = MAP1_FOUNDATION.buildings.find((b) => b.id === c.fromId)?.name ?? MAP1_FOUNDATION.towers.find((t) => t.id === c.fromId)?.name ?? c.fromId;
      const toBldg = MAP1_FOUNDATION.buildings.find((b) => b.id === c.toId)?.name ?? MAP1_FOUNDATION.towers.find((t) => t.id === c.toId)?.name ?? c.toId;
      addZipline({
        id: c.id,
        labelToB: `Zipline -> ${toBldg}`,
        labelToA: `Zipline -> ${fromBldg}`,
        endA: { ...c.fromPos },
        endB: { ...c.toPos },
        landA: {
          x: c.fromPos.x + Math.sign(c.toPos.x - c.fromPos.x) * -0.9,
          y: c.fromPos.y,
          z: c.fromPos.z + Math.sign(c.toPos.z - c.fromPos.z) * -0.9,
        },
        landB: {
          x: c.toPos.x + Math.sign(c.fromPos.x - c.toPos.x) * -0.9,
          y: c.toPos.y,
          z: c.toPos.z + Math.sign(c.fromPos.z - c.toPos.z) * -0.9,
        },
      });
    }
  }

  // ---------------------------------------------------------------------------
  // 12. TACTICAL COVER: BARRIERS, CONTAINERS, CRATES, ALLEYS & SANDBAGS
  // ---------------------------------------------------------------------------
  const barrierCoords: [number, number, number, string][] = [
    [-6.5, 58, 0.2, 'Approach Barrier'],
    [7.2, 62, -0.3, 'Ridge Barrier'],
    [-8.5, 26, 0, 'Courtyard Barrier'],
    [9.5, 20, 0.4, 'Courtyard Barrier'],
    [-14, 4, 1.57, 'Helipad Perimeter Barrier'],
    [18, 4, 1.57, 'Armory Barrier'],
    [0, -28, 0, 'HQ Courtyard Sandbags'],
    [-22, -32, 0.5, 'West Flank Barrier'],
    [22, -32, -0.5, 'East Flank Barrier'],
    // Expanded Map 1 Flank & Road Cover
    [-61, 8, 0.15, 'West Road Barrier'],
    [-61, -34, -0.2, 'West Flank Barrier'],
    [61, 6, -0.15, 'East Road Barrier'],
    [61, -34, 0.25, 'East Fuel Road Barrier'],
    [-34, 49, 0.35, 'SW Spur Cover'],
    [10, -70, 0, 'North Gate Approach Barrier'],
  ];

  for (const [bx, bz, rot, label] of barrierCoords) {
    const by = map1GroundHeightAt(bx, bz);
    const isSandbag = label.includes('Sandbag');
    const bw = 3.4;
    const bh = 1.15;
    const bd = 0.78;
    if (isSandbag) {
      sandbagInstances.push({ x: bx, y: by + bh / 2, z: bz, rotY: rot, sx: 1 });
    } else {
      barrierInstances.push({ x: bx, y: by + bh / 2, z: bz, rotY: rot });
    }

    const cos = Math.abs(Math.cos(rot));
    const sin = Math.abs(Math.sin(rot));
    const hx = (bw * cos + bd * sin) * 0.5;
    const hz = (bw * sin + bd * cos) * 0.5;
    addBoxCollider(bx - hx, bx + hx, by, by + bh, bz - hz, bz + hz, 'cover');

    const nx = Math.sin(rot);
    const nz = Math.cos(rot);
    coverSpots.push(
      { position: new THREE.Vector3(bx + nx * 1.05, by, bz + nz * 1.05), normal: new THREE.Vector3(-nx, 0, -nz), height: bh, label },
      { position: new THREE.Vector3(bx - nx * 1.05, by, bz - nz * 1.05), normal: new THREE.Vector3(nx, 0, nz), height: bh, label }
    );
  }

  // Shipping Containers creating authentic alleys, stealth sightline breaks & courtyard cover
  queueContainer(-52.5, -24, 0.04, true, 'West Alley Container');
  queueContainer(-52.5, -2, -0.05, false, 'West Alley Container');
  queueContainer(53.0, 2, 0.02, true, 'East Medical Alley Container');
  queueContainer(53.0, -30, -0.08, false, 'East Logistics Container');
  queueContainer(-18, -59.5, 1.54, false, 'North Command Alley Container');
  queueContainer(18, -59.5, 1.59, true, 'North Command Alley Container');
  queueContainer(-34, 18, 1.57, true, 'SW Yard Container');
  queueContainer(16, -4, 0.35, false, 'Central Plaza Container');

  // Alley & Flanking Tactical Supply Crates (InstancedMesh)
  for (const [cx, cz, sz, rot] of [
    [-51.0, -14, 1.4, 0.2],
    [-53.8, -14, 1.1, -0.4],
    [52.4, 14, 1.35, 0.3],
    [54.2, -16, 1.25, -0.15],
    [-4.5, -59.5, 1.2, 0.1],
    [5.0, -59.5, 1.2, -0.25],
    [-58.0, 38, 1.4, 0.4],
    [66.0, 22, 1.3, 0.1],
  ]) {
    const cy = map1GroundHeightAt(cx, cz);
    queueCrate(cx, cy + sz * 0.5, cz, sz, rot, true);
  }

  coverSpots.push(
    { position: new THREE.Vector3(-27.8, 0, 3.2), normal: new THREE.Vector3(-1, 0, 0), height: 1.4, label: 'Warehouse Alpha Corner' },
    { position: new THREE.Vector3(-27.8, 0, -23.2), normal: new THREE.Vector3(-1, 0, 0), height: 1.4, label: 'Warehouse North Corner' },
    { position: new THREE.Vector3(27.8, 0, 1.2), normal: new THREE.Vector3(1, 0, 0), height: 1.4, label: 'Hangar Bravo Corner' },
    { position: new THREE.Vector3(27.8, 0, -25.2), normal: new THREE.Vector3(1, 0, 0), height: 1.4, label: 'Hangar North Corner' },
    { position: new THREE.Vector3(21.2, 0, 25.8), normal: new THREE.Vector3(1, 0, 0), height: 1.4, label: 'Clinic South Wall' },
    { position: new THREE.Vector3(-16.9, 0, -39.2), normal: new THREE.Vector3(0, 0, -1), height: 1.4, label: 'Main HQ West Wing' },
    { position: new THREE.Vector3(16.9, 0, -39.2), normal: new THREE.Vector3(0, 0, -1), height: 1.4, label: 'Main HQ East Wing' },
    { position: new THREE.Vector3(-66.8, 0, 24.0), normal: new THREE.Vector3(1, 0, 0), height: 1.4, label: 'SW Sub-Station Corner' },
    { position: new THREE.Vector3(66.8, 0, -6.5), normal: new THREE.Vector3(-1, 0, 0), height: 1.4, label: 'East Logistics Corner' }
  );

  // ---------------------------------------------------------------------------
  // 13. EXPANDED PERIMETER CHAIN-LINK FENCES (With Main Gates + Stealth Breaches)
  // ---------------------------------------------------------------------------
  const addFenceSegment = (x1: number, z1: number, x2: number, z2: number) => {
    const len = Math.hypot(x2 - x1, z2 - z1);
    const midX = (x1 + x2) / 2;
    const midZ = (z1 + z2) / 2;
    const y = map1GroundHeightAt(midX, midZ);
    const ang = Math.atan2(x2 - x1, z2 - z1);

    const fenceMesh = new THREE.Mesh(new THREE.PlaneGeometry(len, 2.8), matFence);
    fenceMesh.position.set(midX, y + 1.4, midZ);
    fenceMesh.rotation.y = ang + Math.PI / 2;
    root.add(fenceMesh);

    const posts = Math.max(2, Math.floor(len / 8));
    for (let i = 0; i <= posts; i++) {
      const t = i / posts;
      const px = THREE.MathUtils.lerp(x1, x2, t);
      const pz = THREE.MathUtils.lerp(z1, z2, t);
      fencePostInstances.push({ x: px, y: map1GroundHeightAt(px, pz) + 1.5, z: pz });
    }

    addBoxCollider(Math.min(x1, x2) - 0.35, Math.max(x1, x2) + 0.35, y, y + 3.0, Math.min(z1, z2) - 0.35, Math.max(z1, z2) + 0.35, 'fence');
  };

  // South Perimeter Fence (Main Gate [-6, 6], West Stealth Gap [-64, -58], East Shop Integration [17..27], East Gap [58, 64])
  addFenceSegment(-88, 48, -64.5, 48);
  addFenceSegment(-57.5, 48, -6.0, 48);
  addFenceSegment(6.0, 48, 17.0, 48);
  addFenceSegment(27.0, 48, 57.5, 48);
  addFenceSegment(64.5, 48, 88, 48);
  // West & East Perimeter Fences (with small side maintenance breaches)
  addFenceSegment(-88, 48, -88, 17);
  addFenceSegment(-88, 12, -88, -92);
  addFenceSegment(88, 48, 88, -22);
  addFenceSegment(88, -27, 88, -92);
  // North Perimeter Fence (Main North Gate [-6, 6])
  addFenceSegment(-88, -92, -6.0, -92);
  addFenceSegment(6.0, -92, 88, -92);

  // Roadway Streetlight Poles (queued for InstancedMesh)
  for (const lz of [-82, -34, 8, 34]) {
    lightPoleInstances.push({ x: -5.4, y: 0, z: lz, rotY: Math.PI / 2 });
    lightPoleInstances.push({ x: 5.4, y: 0, z: lz, rotY: -Math.PI / 2 });
  }
  for (const lx of [-65, -24, 24, 65]) {
    lightPoleInstances.push({ x: lx, y: 0, z: 9.2, rotY: 0 });
    lightPoleInstances.push({ x: lx, y: 0, z: -70.4, rotY: Math.PI });
  }

  // ---------------------------------------------------------------------------
  // 13b. FLUSH ALL INSTANCED MESH PROP BATCHES (Ultra-fast Android Draw Calls)
  // ---------------------------------------------------------------------------
  const dummy = new THREE.Object3D();

  const buildInstancedProps = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    items: Array<{ x: number; y: number; z: number; sx?: number; sy?: number; sz?: number; rotY?: number }>,
    castShadow: boolean,
    addRaycast: boolean
  ) => {
    if (items.length === 0) return;
    const im = new THREE.InstancedMesh(geo, mat, items.length);
    im.castShadow = castShadow;
    im.receiveShadow = true;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      dummy.position.set(it.x, it.y, it.z);
      dummy.rotation.set(0, it.rotY ?? 0, 0);
      dummy.scale.set(it.sx ?? 1, it.sy ?? 1, it.sz ?? 1);
      dummy.updateMatrix();
      im.setMatrixAt(i, dummy.matrix);
    }
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingBox();
    im.computeBoundingSphere();
    root.add(im);
    if (addRaycast) raycastTargets.push(im);
  };

  buildInstancedProps(new THREE.BoxGeometry(1, 1, 1), matCrate, crateInstances, true, true);
  buildInstancedProps(new THREE.BoxGeometry(3.4, 1.15, 0.78), matConcrete, barrierInstances, true, true);
  buildInstancedProps(new THREE.BoxGeometry(3.4, 1.15, 0.78), matSandbag, sandbagInstances, true, true);
  buildInstancedProps(
    new THREE.BoxGeometry(2.55, 2.65, 6.1),
    matContainerSlate,
    containerInstances.filter((c) => c.slate),
    true,
    true
  );
  buildInstancedProps(
    new THREE.BoxGeometry(2.55, 2.65, 6.1),
    matContainerOlive,
    containerInstances.filter((c) => !c.slate),
    true,
    true
  );
  buildInstancedProps(new THREE.CylinderGeometry(0.08, 0.08, 3.0, 6), matDarkMetal, fencePostInstances, false, false);
  const poleGeo = new THREE.CylinderGeometry(0.09, 0.13, 5.4, 6);
  poleGeo.translate(0, 2.7, 0);
  buildInstancedProps(poleGeo, matDarkMetal, lightPoleInstances, false, false);

  // ---------------------------------------------------------------------------
  // 14. INSTANCED ALPINE PINE FOREST & RIDGE BOULDERS (Surrounding Basin — Shadow-Optimized)
  // ---------------------------------------------------------------------------
  const treeCount = 620;
  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.28, 3.2, 6);
  trunkGeo.translate(0, 1.6, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x3b2c20, roughness: 0.92 });

  const foliageLowGeo = new THREE.ConeGeometry(1.9, 4.2, 7);
  foliageLowGeo.translate(0, 4.1, 0);
  const foliageTopGeo = new THREE.ConeGeometry(1.35, 3.4, 7);
  foliageTopGeo.translate(0, 6.2, 0);
  const foliageMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86, metalness: 0.02 });

  const instTrunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
  const instFoliageLow = new THREE.InstancedMesh(foliageLowGeo, foliageMat, treeCount);
  const instFoliageTop = new THREE.InstancedMesh(foliageTopGeo, foliageMat, treeCount);
  // Outer surrounding forest stays shadow-lightweight on mobile Android (huge GPU vertex win!)
  instTrunks.castShadow = false;
  instFoliageLow.castShadow = false;
  instFoliageTop.castShadow = false;
  instFoliageLow.receiveShadow = true;
  instTrunks.userData.isOuterForest = true;
  instFoliageLow.userData.isOuterForest = true;
  instFoliageTop.userData.isOuterForest = true;

  const baseFoliageColor = new THREE.Color(theme.foliageColorHex);
  const tintColor = new THREE.Color();
  let placedTrees = 0;
  let seed = 17;
  const nextRand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  while (placedTrees < treeCount) {
    const tx = (nextRand() - 0.5) * 410;
    const tz = (nextRand() - 0.5) * 410;

    // Keep trees cleanly outside expanded compound, approach road, spawn ridge & outside tower pad
    const insideCompound = Math.abs(tx) < 94 && tz > -98 && tz < 56;
    const roadCenter = Math.sin((tz - 52) * 0.045) * 8;
    const onApproachRoad = tz >= 48 && Math.abs(tx - roadCenter) < 11.5;
    const nearSpawn =
      (Math.abs(tx - -8) < 16 && tz > 66 && tz < 86) || Math.hypot(tx - -7.5, tz - 74) < 15;
    const nearOutsideTower = tx > -79 && tx < -58 && tz > 50 && tz < 74;

    if (insideCompound || onApproachRoad || nearSpawn || nearOutsideTower) continue;

    const ty = map1GroundHeightAt(tx, tz);
    const scale = 0.85 + nextRand() * 0.48;
    dummy.position.set(tx, ty, tz);
    dummy.rotation.set(0, nextRand() * Math.PI * 2, 0);
    dummy.scale.set(scale, scale * (0.9 + nextRand() * 0.3), scale);
    dummy.updateMatrix();

    instTrunks.setMatrixAt(placedTrees, dummy.matrix);
    instFoliageLow.setMatrixAt(placedTrees, dummy.matrix);
    instFoliageTop.setMatrixAt(placedTrees, dummy.matrix);

    const shade = 0.78 + nextRand() * 0.42;
    tintColor.copy(baseFoliageColor).multiplyScalar(shade);
    instFoliageLow.setColorAt(placedTrees, tintColor);
    instFoliageTop.setColorAt(placedTrees, tintColor);

    placedTrees++;
  }

  instTrunks.instanceMatrix.needsUpdate = true;
  instFoliageLow.instanceMatrix.needsUpdate = true;
  instFoliageTop.instanceMatrix.needsUpdate = true;
  if (instFoliageLow.instanceColor) instFoliageLow.instanceColor.needsUpdate = true;
  if (instFoliageTop.instanceColor) instFoliageTop.instanceColor.needsUpdate = true;
  instTrunks.computeBoundingBox();
  instTrunks.computeBoundingSphere();
  instFoliageLow.computeBoundingSphere();
  instFoliageTop.computeBoundingSphere();
  root.add(instTrunks, instFoliageLow, instFoliageTop);

  // Outer perimeter & ridge natural boulders (InstancedMesh, non-shadow-casting)
  for (let i = 0; i < 64; i++) {
    const ang = (i / 64) * Math.PI * 2 + nextRand() * 0.08;
    const dist = 102 + nextRand() * 44;
    const rx = Math.cos(ang) * dist;
    const rz = Math.sin(ang) * dist - 14;
    const roadCenter = Math.sin((rz - 52) * 0.045) * 8;
    if (rz > 48 && Math.abs(rx - roadCenter) < 11) continue;
    if (Math.abs(rx - -8) < 16 && rz > 66 && rz < 86) continue;
    if (rx > -79 && rx < -58 && rz > 50 && rz < 74) continue;
    const sx = 1.6 + nextRand() * 2.4;
    const sy = 1.1 + nextRand() * 1.5;
    const sz = 1.5 + nextRand() * 2.2;
    const ry = map1GroundHeightAt(rx, rz);
    rockInstances.push({ x: rx, y: ry + sy * 0.36, z: rz, sx, sy, sz, rotY: nextRand() * Math.PI });
  }
  buildInstancedProps(new THREE.DodecahedronGeometry(1.0, 0), matRock, rockInstances, false, false);

  // ---------------------------------------------------------------------------
  // 15. MISSION OBJECTIVES (3 Tactical Objectives + Helipad Extraction)
  // ---------------------------------------------------------------------------
  const objectives: MissionObjective[] = [
    { id: 'obj_radar', title: 'Disable Radar Array', locationLabel: 'NW Radar Station', x: -39.0, y: 0.0, z: -76.0, completed: false },
    { id: 'obj_comms', title: 'Sabotage Comms Relay', locationLabel: 'NE Comms Tower', x: 36.5, y: 0.0, z: -72.0, completed: false },
    { id: 'obj_bunker', title: 'Extract Intel from Underground Bunker', locationLabel: 'Main HQ Sub-Level', x: 2.0, y: -4.2, z: -63.0, completed: false },
    { id: 'obj_extract', title: 'Reach Helipad for Extraction', locationLabel: 'Central Helipad', x: 2.0, y: 0.25, z: -14.0, completed: false, requiresPrior: true },
  ];

  for (const obj of objectives) {
    const marker = new THREE.Mesh(
      new THREE.RingGeometry(0.75, 0.92, 24),
      new THREE.MeshBasicMaterial({
        color: obj.requiresPrior ? 0x38bdf8 : 0xf59e0b,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.72,
      })
    );
    marker.rotation.x = -Math.PI / 2;
    marker.position.set(obj.x, obj.y + 0.08, obj.z);
    marker.name = `marker_${obj.id}`;
    root.add(marker);
  }

  // ---------------------------------------------------------------------------
  // 16. FUNCTIONAL INTERACTIVE DOORS & REGIONAL STATIC BATCH FLUSHES
  // ---------------------------------------------------------------------------
  if (MAP1_FOUNDATION.doors) {
    for (const dSpec of MAP1_FOUNDATION.doors) {
      doors.push(createMapDoor(dSpec, root, colliders, raycastTargets, interiorMats));
    }
  }
  westBatch.flush(root, raycastTargets, true, true, true);
  eastBatch.flush(root, raycastTargets, true, true, true);
  northCentralBatch.flush(root, raycastTargets, true, true, true);
  southBatch.flush(root, raycastTargets, true, true, true);
  // Flush non-raycasted translucent window panes in a single Android draw call
  glassBatch.flush(root, raycastTargets, false, false, false);

  return {
    root,
    colliders,
    coverSpots,
    raycastTargets,
    walkableSurfaces,
    towerNavs,
    ziplines,
    doors,
    radarRotor,
    heliRotor,
    beaconLightMesh,
    objectives,
    undergroundZone: { minX: -8.0, maxX: 13.0, minZ: -67.0, maxZ: -55.0, floorY: -4.2 },
    rampZone: { minX: 5.8, maxX: 10.2, minZ: -55.0, maxZ: -43.0 },
    buildingsZones,
    groundHeightAt: map1GroundHeightAt,
    mapSpec: MAP1_FOUNDATION,
    theme,
  };
}
