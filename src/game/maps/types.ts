export type MapId = 'map1' | 'map2' | 'map3' | 'map4' | 'map5' | 'map6' | 'map7' | 'map8' | 'map9' | 'map10';

export type MapAvailability = 'available' | 'locked' | 'downloadable';

export type MapThemeId =
  | 'tactical_alpine'
  | 'snow_ice'
  | 'high_mountain'
  | 'desert'
  | 'egyptian_ruins';

export type MapEnvironmentFxKind =
  | 'none'
  | 'light_mist'
  | 'snowfall'
  | 'mountain_wind'
  | 'sand_haze'
  | 'dust_motes';

export interface MapThemeConfig {
  id: MapThemeId;
  displayName: string;
  terrainTintHex: number;
  rockColorHex: number;
  foliageColorHex: number;
  skyTopHex: number;
  skyMidHex: number;
  skyBottomHex: number;
  fogHex: number;
  fogDensity: number;
  sunColorHex: number;
  sunIntensity: number;
  hemiSkyHex: number;
  hemiGroundHex: number;
  hemiIntensity: number;
  buildingStyle: {
    primaryWallHex: number;
    accentTrimHex: number;
    roofHex: number;
    shutterHex: number;
  };
  towerStyle: {
    structuralHex: number;
    deckHex: number;
    railHex: number;
    beaconHex: number;
  };
  environmentFx: MapEnvironmentFxKind;
  traversalPreset: 'compound_ziplines' | 'ice_bridges' | 'cliff_ropes' | 'dune_overwatch' | 'ruin_scaffolds';
}

export interface MapCatalogEntry {
  id: MapId;
  code: string;
  name: string;
  subtitle: string;
  availability: MapAvailability;
  initialUnlock: boolean;
  themeId: MapThemeId;
  isDownloadableDlc?: boolean;
}

export interface Vec3Plain {
  x: number;
  y: number;
  z: number;
}

export interface RectBounds2D {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export type MapSectorKind =
  | 'safe_start'
  | 'road'
  | 'courtyard'
  | 'compound'
  | 'medical'
  | 'stealth_alley'
  | 'overlook'
  | 'objective';

export interface MapSectorDef {
  id: string;
  name: string;
  kind: MapSectorKind;
  bounds: RectBounds2D;
  control: 'friendly' | 'contested' | 'enemy';
  description: string;
}

export interface MapRoadRect {
  id: string;
  label: string;
  kind: 'main_road' | 'side_road' | 'alley' | 'plaza';
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface MapBuildingEntrance {
  x: number;
  y: number;
  z: number;
  facing: 'N' | 'S' | 'E' | 'W';
  width: number;
}

export type BuildingArchetype =
  | 'small_house'
  | 'medium_building'
  | 'large_multifloor'
  | 'shop'
  | 'warehouse'
  | 'tactical_compound'
  | 'clinic'
  | 'industrial_sealed';

export interface MapBuildingSpec {
  id: string;
  name: string;
  buildingType?: BuildingArchetype;
  accessibility: 'accessible' | 'sealed';
  sectorId: string;
  bounds: RectBounds2D;
  floors: number;
  hasRoofAccess: boolean;
  hasWindows: boolean;
  hasUnderground?: boolean;
  isHealthRoom?: boolean;
  rooms?: string[];
  entrances: MapBuildingEntrance[];
}

export interface MapDoorSpec {
  id: string;
  label: string;
  buildingId: string;
  hingeX: number;
  hingeY: number;
  hingeZ: number;
  width: number;
  height: number;
  thickness: number;
  /** 'x' = wall lies along X axis (player walks through along Z); 'z' = wall lies along Z axis (player walks through along X) */
  axis: 'x' | 'z';
  swingDir: 1 | -1;
  style: 'steel' | 'wood' | 'shop' | 'clinic';
  openByDefault?: boolean;
}

export type TowerStyleKind =
  | 'outside_recon'
  | 'command_bastion'
  | 'steel_lattice'
  | 'armored_gatehouse';

export interface MapTowerSpec {
  id: string;
  name: string;
  placement: 'outside_perimeter' | 'inside_compound';
  style: TowerStyleKind;
  x: number;
  z: number;
  deckY: number;
  midY: number;
  midY2?: number;
  levels: number;
  stairDirX: 1 | -1;
  stairDirZ: 1 | -1;
  hasCanopy: boolean;
}

export interface StealthRouteDef {
  id: string;
  name: string;
  style: 'alley' | 'indoor_bypass' | 'ridge_flank' | 'sniper_lane' | 'road_cover';
  startSector: string;
  endSector: string;
  waypoints: Vec3Plain[];
}

export type EnemyPlacementCategory =
  | 'patrol'
  | 'indoor'
  | 'tower'
  | 'sniper'
  | 'guard'
  | 'stealth';

export interface EnemyPlacementZone {
  id: string;
  category: EnemyPlacementCategory;
  sectorId: string;
  suggestedMin: number;
  suggestedMax: number;
  points: Vec3Plain[];
  buildingId?: string;
  towerId?: string;
}

export type LootAnchorCategory =
  | 'weapon'
  | 'ammo'
  | 'equipment'
  | 'sniper_rifle'
  | 'health_room';

export interface LootAnchorDef {
  id: string;
  category: LootAnchorCategory;
  sectorId: string;
  buildingId?: string;
  x: number;
  y: number;
  z: number;
  exclusiveHealthRoom?: boolean;
}

export interface ZiplineCandidateDef {
  id: string;
  fromId: string;
  toId: string;
  fromPos: Vec3Plain;
  toPos: Vec3Plain;
  distanceMeters: number;
  elevationDelta: number;
  status: 'active' | 'prepared';
}

export interface MapSpawnPointDef {
  slotIndex: 0 | 1 | 2 | 3;
  x: number;
  z: number;
  yaw: number;
}

export interface MapFoundationSpec {
  id: MapId;
  name: string;
  themeId: MapThemeId;
  playableBounds: RectBounds2D;
  terrainSize: number;
  safeStartZone: {
    id: string;
    name: string;
    bounds: RectBounds2D;
    spSpawn: { x: number; z: number; yaw: number };
    mpSpawns: ReadonlyArray<MapSpawnPointDef>;
  };
  sectors: MapSectorDef[];
  roads: MapRoadRect[];
  buildings: MapBuildingSpec[];
  doors?: MapDoorSpec[];
  towers: MapTowerSpec[];
  stealthRoutes: StealthRouteDef[];
  enemyZones: EnemyPlacementZone[];
  lootAnchors: LootAnchorDef[];
  ziplineCandidates: ZiplineCandidateDef[];
}
