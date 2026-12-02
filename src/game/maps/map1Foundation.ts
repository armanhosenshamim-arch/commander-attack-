import { MapCatalogEntry, MapFoundationSpec } from './types';

/**
 * Future-ready map catalog header (Phase 21 builds ONLY Map 1 Foundation;
 * Maps 2-3 and DLC 4-10 will plug into this catalog in later phases).
 */
export const MAP_CATALOG_STUBS: ReadonlyArray<MapCatalogEntry> = [
  {
    id: 'map1',
    code: 'OP-01',
    name: 'Iron Ridge Compound',
    subtitle: 'Alpine Command Base & Logistics District',
    availability: 'available',
    initialUnlock: true,
    themeId: 'tactical_alpine',
    isDownloadableDlc: false,
  },
  {
    id: 'map2',
    code: 'OP-02',
    name: 'Frostline Station',
    subtitle: 'Planned Initial Map 2 (Snow / Ice Theme)',
    availability: 'locked',
    initialUnlock: true,
    themeId: 'snow_ice',
    isDownloadableDlc: false,
  },
  {
    id: 'map3',
    code: 'OP-03',
    name: 'Granite Summit',
    subtitle: 'Planned Initial Map 3 (High Mountain Theme)',
    availability: 'locked',
    initialUnlock: true,
    themeId: 'high_mountain',
    isDownloadableDlc: false,
  },
];

export const MAP1_PLAYABLE_BOUNDS = {
  minX: -92,
  maxX: 92,
  minZ: -96,
  maxZ: 88,
} as const;

export const MAP1_TERRAIN_SIZE = 440;

/**
 * Continuous analytical terrain heightfield for Map 1 (shared across SP & MP, CPU/AI, & 3D mesh).
 * - Compound core & flanking alleys (x in [-92, 92], z in [-96, 56]): flat y = 0.
 * - Safe Southern Insertion Ridge (z > 56): rises smoothly to tactical staging plateau (y = 3.85m)
 *   behind ridge cover, shielding spawns from direct South Gate / tower line of sight.
 * - Outer mountain basin beyond perimeter: rolling hills & ridges out to terrain edges.
 */
export function map1GroundHeightAt(x: number, z: number): number {
  const dx = Math.max(0, Math.abs(x) - 92);
  const dzNorth = Math.max(0, -96 - z);
  const dzSouth = Math.max(0, z - 56);

  let h = 0;

  // South overlooking tactical insertion ridge
  if (dzSouth > 0) {
    const ridge = Math.min(1, dzSouth / 38);
    const smooth = ridge * ridge * (3 - 2 * ridge);
    h += smooth * 6.8;

    // Winding asphalt approach road corridor sits gently recessed on the slope
    const roadCenter = Math.sin((z - 52) * 0.045) * 8;
    const distFromRoad = Math.abs(x - roadCenter);
    if (distFromRoad < 9.5) {
      const roadBlend = 1 - distFromRoad / 9.5;
      h -= roadBlend * 0.45 * smooth;
    }

    // Level out a crisp staging terrace pad around player safe start [x: -19..3, z: 71..80]
    const padDx = Math.max(0, Math.max(-19 - x, x - 3));
    const padDz = Math.max(0, Math.max(71 - z, z - 80));
    const padEdge = Math.hypot(padDx, padDz);
    if (padEdge < 4.5) {
      const padBlend = 1 - padEdge / 4.5;
      const smoothPad = padBlend * padBlend * (3 - 2 * padBlend);
      h = h + (3.85 - h) * smoothPad;
    }

    // Level out foundation terrace around Outside Ridge Recon Tower (-69, 62) [x: -75..-62, z: 56..69]
    const outDx = Math.max(0, Math.max(-75 - x, x - -62));
    const outDz = Math.max(0, Math.max(56 - z, z - 69));
    const outEdge = Math.hypot(outDx, outDz);
    if (outEdge < 4.2) {
      const outBlend = 1 - outEdge / 4.2;
      const smoothOut = outBlend * outBlend * (3 - 2 * outBlend);
      h = h + (1.2 - h) * smoothOut;
    }
  }

  // Rolling alpine mountain basin beyond playable perimeter
  const outerDist = Math.max(dx, dzNorth, Math.max(0, z - 122));
  if (outerDist > 0) {
    const hill = Math.min(28, outerDist * 0.30);
    const wave =
      Math.sin(x * 0.042) * Math.cos(z * 0.038) * 3.4 +
      Math.sin(x * 0.105 + z * 0.078) * 1.5;
    h += hill + Math.max(0, wave) * Math.min(1, outerDist / 16);
  }

  return h;
}

export const MAP1_FOUNDATION: MapFoundationSpec = {
  id: 'map1',
  name: 'Iron Ridge Compound',
  themeId: 'tactical_alpine',
  playableBounds: { ...MAP1_PLAYABLE_BOUNDS },
  terrainSize: MAP1_TERRAIN_SIZE,

  safeStartZone: {
    id: 'sec_safe_start',
    name: 'South Insertion Ridge',
    bounds: { minX: -20, maxX: 4, minZ: 70, maxZ: 82 },
    spSpawn: { x: -7.5, z: 74, yaw: Math.PI + 0.11 },
    mpSpawns: [
      { slotIndex: 0, x: -10.5, z: 74.5, yaw: Math.PI + 0.14 },
      { slotIndex: 1, x: -6.5, z: 73.8, yaw: Math.PI + 0.11 },
      { slotIndex: 2, x: -2.5, z: 74.5, yaw: Math.PI + 0.08 },
      { slotIndex: 3, x: -14.2, z: 73.8, yaw: Math.PI + 0.17 },
    ],
  },

  sectors: [
    {
      id: 'sec_safe_start',
      name: 'South Insertion Ridge',
      kind: 'safe_start',
      bounds: { minX: -24, maxX: 8, minZ: 68, maxZ: 88 },
      control: 'friendly',
      description: 'Elevated staging overlook shielded from enemy patrol & tower sightlines.',
    },
    {
      id: 'sec_south_gate',
      name: 'South Gate Approach',
      kind: 'road',
      bounds: { minX: -32, maxX: 32, minZ: 28, maxZ: 56 },
      control: 'enemy',
      description: 'Main fortified checkpoint with boom gate, guard booth, and customs shed.',
    },
    {
      id: 'sec_central_courtyard',
      name: 'Central Helipad Plaza',
      kind: 'courtyard',
      bounds: { minX: -28, maxX: 28, minZ: -38, maxZ: 28 },
      control: 'contested',
      description: 'Open tarmac surrounding the transport helipad with flanking concrete barriers.',
    },
    {
      id: 'sec_medical_station',
      name: 'Medical Aid District (+)',
      kind: 'medical',
      bounds: { minX: 20, maxX: 54, minZ: 14, maxZ: 34 },
      control: 'contested',
      description: 'Dedicated PLUS (+) clinic station and East Medical service alley.',
    },
    {
      id: 'sec_west_alley',
      name: 'West Recon & Stealth Alley',
      kind: 'stealth_alley',
      bounds: { minX: -88, maxX: -48, minZ: -56, maxZ: 44 },
      control: 'enemy',
      description: 'Side roads, tight container alleys, SW Sub-Station interior & sealed Dormitory B.',
    },
    {
      id: 'sec_east_logistics',
      name: 'East Logistics & Fuel District',
      kind: 'compound',
      bounds: { minX: 48, maxX: 88, minZ: -56, maxZ: 42 },
      control: 'enemy',
      description: 'Logistics Office interior, East Flank Watchtower, Generator Block & Fuel Cistern.',
    },
    {
      id: 'sec_hq_core',
      name: 'Main HQ & Sub-Bunker',
      kind: 'objective',
      bounds: { minX: -20, maxX: 20, minZ: -68, maxZ: -38 },
      control: 'enemy',
      description: '2-story Main Military HQ with walkable roof deck and subterranean intel bunker.',
    },
    {
      id: 'sec_north_perimeter',
      name: 'North Radar & Comms Sector',
      kind: 'objective',
      bounds: { minX: -84, maxX: 84, minZ: -94, maxZ: -62 },
      control: 'enemy',
      description: 'Radar Array, 38m Comms Mast, North Motor Pool Bay, Munitions Vault & Corner Towers.',
    },
  ],

  roads: [
    { id: 'rd_main_ns', label: 'Main Arterial Road', kind: 'main_road', minX: -4.2, maxX: 4.2, minZ: -94, maxZ: 56 },
    { id: 'rd_cross_ew', label: 'Central Cross Road', kind: 'main_road', minX: -88, maxX: 88, minZ: 10.4, maxZ: 17.6 },
    { id: 'rd_north_service', label: 'North Perimeter Road', kind: 'side_road', minX: -88, maxX: 88, minZ: -69.2, maxZ: -62.8 },
    { id: 'rd_west_stealth', label: 'West Perimeter Road', kind: 'side_road', minX: -64, maxX: -58, minZ: -86, maxZ: 50 },
    { id: 'rd_east_logistics', label: 'East Logistics Road', kind: 'side_road', minX: 58, maxX: 64, minZ: -86, maxZ: 50 },
    { id: 'rd_sw_spur', label: 'SW Bypass Spur', kind: 'side_road', minX: -64, maxX: -12, minZ: 46, maxZ: 52 },
    { id: 'alley_west_maint', label: 'West Warehouse Alley', kind: 'alley', minX: -57, maxX: -48, minZ: -36, maxZ: 8 },
    { id: 'alley_east_med', label: 'East Medical Alley', kind: 'alley', minX: 49, maxX: 57, minZ: -4, maxZ: 28 },
    { id: 'alley_north_trench', label: 'HQ North Conduit Alley', kind: 'alley', minX: -28, maxX: 28, minZ: -62.4, maxZ: -56.6 },
  ],

  buildings: [
    // ACCESSIBLE BUILDINGS (11 Enterable Diverse Archetypes)
    {
      id: 'bldg_main_hq',
      name: 'Main Military HQ',
      buildingType: 'tactical_compound',
      accessibility: 'accessible',
      sectorId: 'sec_hq_core',
      bounds: { minX: -16, maxX: 16, minZ: -56, maxZ: -40 },
      floors: 2,
      hasRoofAccess: true,
      hasWindows: true,
      hasUnderground: true,
      rooms: ['atrium', 'security_office', 'ops_briefing', 'stair_hall', 'commander_office', 'utility_alcove', 'sub_bunker'],
      entrances: [
        { x: 0, y: 0, z: -40, facing: 'S', width: 5.0 },
        { x: -16, y: 0, z: -48, facing: 'W', width: 2.0 },
        { x: -8, y: 0, z: -56, facing: 'N', width: 2.0 },
      ],
    },
    {
      id: 'bldg_warehouse_alpha',
      name: 'Supply Warehouse Alpha',
      buildingType: 'warehouse',
      accessibility: 'accessible',
      sectorId: 'sec_central_courtyard',
      bounds: { minX: -47, maxX: -29, minZ: -23, maxZ: 3 },
      floors: 2,
      hasRoofAccess: true,
      hasWindows: true,
      rooms: ['loading_bay', 'storage_vault', 'foreman_office', 'catwalk_loft'],
      entrances: [
        { x: -29, y: 0, z: -10, facing: 'E', width: 7.0 },
        { x: -42, y: 0.2, z: -23, facing: 'N', width: 2.0 },
      ],
    },
    {
      id: 'bldg_hangar_bravo',
      name: 'Armory Hangar Bravo',
      buildingType: 'warehouse',
      accessibility: 'accessible',
      sectorId: 'sec_central_courtyard',
      bounds: { minX: 29, maxX: 47, minZ: -25, maxZ: 1 },
      floors: 2,
      hasRoofAccess: true,
      hasWindows: true,
      rooms: ['hangar_floor', 'armory_locker_room', 'utility_corridor', 'catwalk_loft'],
      entrances: [
        { x: 29, y: 0, z: -12, facing: 'W', width: 7.0 },
        { x: 40, y: 0.2, z: -25, facing: 'N', width: 2.0 },
      ],
    },
    {
      id: 'bldg_medical_plus',
      name: 'Medical Aid Station (+)',
      buildingType: 'clinic',
      accessibility: 'accessible',
      sectorId: 'sec_medical_station',
      bounds: { minX: 22.3, maxX: 30.7, minZ: 18.3, maxZ: 25.7 },
      floors: 1,
      hasRoofAccess: false,
      hasWindows: true,
      isHealthRoom: true,
      rooms: ['triage_bay', 'treatment_alcove'],
      entrances: [{ x: 22.3, y: 0.24, z: 22.0, facing: 'W', width: 2.4 }],
    },
    {
      id: 'bldg_barracks_west',
      name: 'West Crew Quarters House',
      buildingType: 'medium_building',
      accessibility: 'accessible',
      sectorId: 'sec_hq_core',
      bounds: { minX: -45, maxX: -31, minZ: -51, maxZ: -41 },
      floors: 1,
      hasRoofAccess: true,
      hasWindows: true,
      rooms: ['bedroom', 'living_mess', 'corridor', 'utility_alcove'],
      entrances: [
        { x: -38, y: 0.18, z: -41, facing: 'S', width: 2.0 },
        { x: -31, y: 0.18, z: -46, facing: 'E', width: 2.0 },
      ],
    },
    {
      id: 'bldg_barracks_east',
      name: 'Quartermaster Commissary Shop',
      buildingType: 'shop',
      accessibility: 'accessible',
      sectorId: 'sec_hq_core',
      bounds: { minX: 31, maxX: 45, minZ: -51, maxZ: -41 },
      floors: 1,
      hasRoofAccess: true,
      hasWindows: true,
      rooms: ['shop_front', 'storage_room', 'utility_room'],
      entrances: [
        { x: 38, y: 0.18, z: -41, facing: 'S', width: 2.0 },
        { x: 31, y: 0.18, z: -46, facing: 'W', width: 2.0 },
      ],
    },
    {
      id: 'bldg_sw_substation',
      name: 'SW Tactical Watchhouse',
      buildingType: 'small_house',
      accessibility: 'accessible',
      sectorId: 'sec_west_alley',
      bounds: { minX: -80, maxX: -68, minZ: 21, maxZ: 31 },
      floors: 2,
      hasRoofAccess: true,
      hasWindows: true,
      rooms: ['living_room', 'bedroom_nook', 'utility_storage', 'upper_lookout_room', 'stair_area'],
      entrances: [
        { x: -68, y: 0.2, z: 26, facing: 'E', width: 2.0 },
        { x: -74, y: 0.2, z: 21, facing: 'N', width: 2.8 },
      ],
    },
    {
      id: 'bldg_east_logistics',
      name: 'East Logistics 2F Office',
      buildingType: 'large_multifloor',
      accessibility: 'accessible',
      sectorId: 'sec_east_logistics',
      bounds: { minX: 68, maxX: 80, minZ: -11, maxZ: 3 },
      floors: 2,
      hasRoofAccess: true,
      hasWindows: true,
      rooms: ['corridor', 'dispatch_office', 'utility_room', 'stair_area', 'supervisor_office', 'overlook_balcony', 'roof_overlook'],
      entrances: [
        { x: 68, y: 0.2, z: -4, facing: 'W', width: 2.0 },
        { x: 74, y: 0.2, z: 3, facing: 'S', width: 2.8 },
      ],
    },
    {
      id: 'bldg_north_motorpool',
      name: 'North Motor Pool Garage',
      buildingType: 'medium_building',
      accessibility: 'accessible',
      sectorId: 'sec_north_perimeter',
      bounds: { minX: -23, maxX: -9, minZ: -85, maxZ: -75 },
      floors: 1,
      hasRoofAccess: false,
      hasWindows: true,
      rooms: ['vehicle_bay', 'guard_office', 'utility_locker'],
      entrances: [
        { x: -13.5, y: 0.18, z: -75, facing: 'S', width: 4.4 },
        { x: -13.5, y: 0.18, z: -85, facing: 'N', width: 4.4 },
      ],
    },
    {
      id: 'bldg_west_residence',
      name: 'West Compound Residence House',
      buildingType: 'small_house',
      accessibility: 'accessible',
      sectorId: 'sec_west_alley',
      bounds: { minX: -81.5, maxX: -70.5, minZ: -25, maxZ: -7 },
      floors: 1,
      hasRoofAccess: true,
      hasWindows: true,
      rooms: ['living_room', 'bedroom', 'corridor', 'utility_room'],
      entrances: [
        { x: -70.5, y: 0.2, z: -16, facing: 'E', width: 2.0 },
        { x: -76.0, y: 0.2, z: -7, facing: 'S', width: 2.4 },
      ],
    },
    {
      id: 'bldg_south_shop',
      name: 'South Gate Provision Shop',
      buildingType: 'shop',
      accessibility: 'accessible',
      sectorId: 'sec_south_gate',
      bounds: { minX: 17, maxX: 27, minZ: 42, maxZ: 50 },
      floors: 1,
      hasRoofAccess: false,
      hasWindows: true,
      rooms: ['shop_counter', 'back_storage', 'utility_corner'],
      entrances: [
        { x: 17, y: 0.2, z: 46, facing: 'W', width: 2.0 },
        { x: 22, y: 0.2, z: 42, facing: 'N', width: 2.0 },
      ],
    },

    // SEALED / INACCESSIBLE INDUSTRIAL EXTERIOR BUILDINGS (4 Blocks)
    {
      id: 'bldg_sealed_generator',
      name: 'Generator Block A (Sealed)',
      buildingType: 'industrial_sealed',
      accessibility: 'sealed',
      sectorId: 'sec_east_logistics',
      bounds: { minX: 71, maxX: 81, minZ: 29, maxZ: 39 },
      floors: 1,
      hasRoofAccess: false,
      hasWindows: false,
      entrances: [],
    },
    {
      id: 'bldg_sealed_fuel_house',
      name: 'Fuel Cistern & Pump House (Sealed)',
      buildingType: 'industrial_sealed',
      accessibility: 'sealed',
      sectorId: 'sec_east_logistics',
      bounds: { minX: 72, maxX: 84, minZ: -54, maxZ: -38 },
      floors: 1,
      hasRoofAccess: false,
      hasWindows: false,
      entrances: [],
    },
    {
      id: 'bldg_sealed_nw_annex',
      name: 'NW Radar Annex (Sealed)',
      buildingType: 'industrial_sealed',
      accessibility: 'sealed',
      sectorId: 'sec_west_alley',
      bounds: { minX: -81.5, maxX: -70.5, minZ: -54, maxZ: -42 },
      floors: 1,
      hasRoofAccess: false,
      hasWindows: false,
      entrances: [],
    },
    {
      id: 'bldg_sealed_munitions',
      name: 'North Munitions Vault (Sealed)',
      buildingType: 'industrial_sealed',
      accessibility: 'sealed',
      sectorId: 'sec_north_perimeter',
      bounds: { minX: 12.5, maxX: 23.5, minZ: -84.5, maxZ: -75.5 },
      floors: 1,
      hasRoofAccess: false,
      hasWindows: false,
      entrances: [],
    },
  ],

  doors: [
    // Main HQ (side tactical breach, north utility exit, 2F commander office)
    { id: 'door_hq_west', label: 'HQ West Side Door', buildingId: 'bldg_main_hq', hingeX: -16.0, hingeY: 0, hingeZ: -49.0, width: 1.95, height: 2.55, thickness: 0.14, axis: 'z', swingDir: 1, style: 'steel', openByDefault: false },
    { id: 'door_hq_north', label: 'HQ North Utility Door', buildingId: 'bldg_main_hq', hingeX: -9.0, hingeY: 0, hingeZ: -56.0, width: 1.95, height: 2.55, thickness: 0.14, axis: 'x', swingDir: -1, style: 'steel', openByDefault: false },
    { id: 'door_hq_2f_cmd', label: 'HQ 2F Command Office Door', buildingId: 'bldg_main_hq', hingeX: 1.8, hingeY: 4.2, hingeZ: -44.0, width: 1.95, height: 2.5, thickness: 0.12, axis: 'z', swingDir: 1, style: 'wood', openByDefault: true },

    // Warehouse Alpha & Armory Hangar Bravo tactical utility/armory doors
    { id: 'door_wh_alpha_n', label: 'Warehouse North Utility Door', buildingId: 'bldg_warehouse_alpha', hingeX: -43.0, hingeY: 0.2, hingeZ: -23.0, width: 1.95, height: 2.55, thickness: 0.14, axis: 'x', swingDir: -1, style: 'steel', openByDefault: false },
    { id: 'door_hangar_n', label: 'Hangar North Flank Door', buildingId: 'bldg_hangar_bravo', hingeX: 39.0, hingeY: 0.2, hingeZ: -25.0, width: 1.95, height: 2.55, thickness: 0.14, axis: 'x', swingDir: -1, style: 'steel', openByDefault: false },
    { id: 'door_hangar_armory', label: 'Armory Locker Door', buildingId: 'bldg_hangar_bravo', hingeX: 36.2, hingeY: 0.2, hingeZ: -17.0, width: 1.9, height: 2.5, thickness: 0.12, axis: 'z', swingDir: 1, style: 'steel', openByDefault: true },

    // Single Dedicated Medical Aid Station (+) door (starts open for clear '+' sightline, closable for stealth)
    { id: 'door_med_plus', label: 'Medical Clinic (+) Door', buildingId: 'bldg_medical_plus', hingeX: 22.3, hingeY: 0.24, hingeZ: 20.9, width: 2.15, height: 2.6, thickness: 0.14, axis: 'z', swingDir: 1, style: 'clinic', openByDefault: true },

    // West Crew Quarters & East Quartermaster Shop
    { id: 'door_barracks_w_s', label: 'Quarters Front Door', buildingId: 'bldg_barracks_west', hingeX: -39.0, hingeY: 0.18, hingeZ: -41.0, width: 1.95, height: 2.5, thickness: 0.14, axis: 'x', swingDir: 1, style: 'wood', openByDefault: false },
    { id: 'door_barracks_w_e', label: 'Quarters Side Door', buildingId: 'bldg_barracks_west', hingeX: -31.0, hingeY: 0.18, hingeZ: -47.0, width: 1.95, height: 2.5, thickness: 0.14, axis: 'z', swingDir: -1, style: 'wood', openByDefault: false },
    { id: 'door_barracks_e_s', label: 'Commissary Shop Door', buildingId: 'bldg_barracks_east', hingeX: 37.0, hingeY: 0.18, hingeZ: -41.0, width: 1.95, height: 2.5, thickness: 0.14, axis: 'x', swingDir: 1, style: 'shop', openByDefault: false },
    { id: 'door_barracks_e_w', label: 'Commissary Alley Door', buildingId: 'bldg_barracks_east', hingeX: 31.0, hingeY: 0.18, hingeZ: -47.0, width: 1.95, height: 2.5, thickness: 0.14, axis: 'z', swingDir: 1, style: 'shop', openByDefault: false },

    // SW Tactical Watchhouse (2-floor small house)
    { id: 'door_sub_east', label: 'Watchhouse East Door', buildingId: 'bldg_sw_substation', hingeX: -68.0, hingeY: 0.2, hingeZ: 25.0, width: 1.95, height: 2.5, thickness: 0.14, axis: 'z', swingDir: -1, style: 'wood', openByDefault: false },
    { id: 'door_sub_upper', label: 'Watchhouse 2F Lookout Door', buildingId: 'bldg_sw_substation', hingeX: -74.0, hingeY: 3.8, hingeZ: 26.0, width: 1.9, height: 2.4, thickness: 0.12, axis: 'x', swingDir: -1, style: 'wood', openByDefault: false },

    // East Logistics 2F Office
    { id: 'door_log_w', label: 'Logistics Main Door', buildingId: 'bldg_east_logistics', hingeX: 68.0, hingeY: 0.2, hingeZ: -5.0, width: 1.95, height: 2.5, thickness: 0.14, axis: 'z', swingDir: 1, style: 'wood', openByDefault: false },
    { id: 'door_log_util', label: 'Logistics Utility Door', buildingId: 'bldg_east_logistics', hingeX: 69.2, hingeY: 0.2, hingeZ: -1.6, width: 1.85, height: 2.45, thickness: 0.12, axis: 'x', swingDir: 1, style: 'steel', openByDefault: false },
    { id: 'door_log_2f', label: 'Logistics 2F Office Door', buildingId: 'bldg_east_logistics', hingeX: 71.0, hingeY: 3.8, hingeZ: -3.2, width: 1.85, height: 2.4, thickness: 0.12, axis: 'x', swingDir: 1, style: 'wood', openByDefault: false },

    // North Motor Pool Guard Office interior door
    { id: 'door_mp_guard', label: 'Motor Pool Office Door', buildingId: 'bldg_north_motorpool', hingeX: -16.8, hingeY: 0.18, hingeZ: -79.2, width: 1.9, height: 2.45, thickness: 0.12, axis: 'z', swingDir: -1, style: 'steel', openByDefault: false },

    // West Compound Residence House
    { id: 'door_west_res_e', label: 'Residence Front Door', buildingId: 'bldg_west_residence', hingeX: -70.5, hingeY: 0.2, hingeZ: -17.0, width: 1.95, height: 2.5, thickness: 0.14, axis: 'z', swingDir: -1, style: 'wood', openByDefault: false },
    { id: 'door_west_res_bed', label: 'Residence Bedroom Door', buildingId: 'bldg_west_residence', hingeX: -77.5, hingeY: 0.2, hingeZ: -17.5, width: 1.85, height: 2.45, thickness: 0.12, axis: 'x', swingDir: 1, style: 'wood', openByDefault: false },

    // South Gate Provision Shop
    { id: 'door_south_shop_w', label: 'Provision Shop Front Door', buildingId: 'bldg_south_shop', hingeX: 17.0, hingeY: 0.2, hingeZ: 45.0, width: 1.95, height: 2.5, thickness: 0.14, axis: 'z', swingDir: 1, style: 'shop', openByDefault: false },
    { id: 'door_south_shop_n', label: 'Provision Shop Rear Door', buildingId: 'bldg_south_shop', hingeX: 21.0, hingeY: 0.2, hingeZ: 42.0, width: 1.9, height: 2.5, thickness: 0.14, axis: 'x', swingDir: -1, style: 'steel', openByDefault: false },
  ],

  // Strictly MAX 4 Major Multi-Level Tactical Towers on Map 1 (1 outside + 3 inside compound)
  towers: [
    {
      id: 'tower_outside_ridge',
      name: 'Outside Ridge Recon Tower',
      placement: 'outside_perimeter',
      style: 'outside_recon',
      x: -69,
      z: 62,
      levels: 3,
      midY: 3.4,
      midY2: 6.8,
      deckY: 10.2,
      stairDirX: 1,
      stairDirZ: 1,
      hasCanopy: true,
    },
    {
      id: 'tower_overwatch',
      name: 'Central Overwatch Command Tower',
      placement: 'inside_compound',
      style: 'command_bastion',
      x: -29,
      z: 29,
      levels: 3,
      midY: 3.7,
      midY2: 7.4,
      deckY: 11.1,
      stairDirX: -1,
      stairDirZ: 1,
      hasCanopy: false,
    },
    {
      id: 'tower_nw',
      name: 'NW Radar Lattice Tower',
      placement: 'inside_compound',
      style: 'steel_lattice',
      x: -58,
      z: -77,
      levels: 3,
      midY: 3.5,
      midY2: 7.0,
      deckY: 10.5,
      stairDirX: -1,
      stairDirZ: -1,
      hasCanopy: true,
    },
    {
      id: 'tower_se',
      name: 'SE Gatehouse Bastion Tower',
      placement: 'inside_compound',
      style: 'armored_gatehouse',
      x: 49,
      z: 32,
      levels: 3,
      midY: 3.4,
      midY2: 6.8,
      deckY: 10.2,
      stairDirX: 1,
      stairDirZ: 1,
      hasCanopy: true,
    },
  ],

  stealthRoutes: [
    {
      id: 'route_west_alley_bypass',
      name: 'West Watchhouse & Residence Indoor Stealth Flank',
      style: 'alley',
      startSector: 'sec_safe_start',
      endSector: 'sec_north_perimeter',
      waypoints: [
        { x: -16, y: 3.85, z: 72 },
        { x: -58, y: 0, z: 48 },
        { x: -74, y: 0.2, z: 26 },
        { x: -76, y: 0.2, z: -15 },
        { x: -62, y: 0, z: -64 },
      ],
    },
    {
      id: 'route_east_conduit_flank',
      name: 'South Shop -> East Medical Alley -> Logistics 2F Bypass',
      style: 'indoor_bypass',
      startSector: 'sec_safe_start',
      endSector: 'sec_north_perimeter',
      waypoints: [
        { x: 22, y: 0.2, z: 46 },
        { x: 54, y: 0, z: 22 },
        { x: 74, y: 0.2, z: -4 },
        { x: 61, y: 0, z: -40 },
        { x: 46, y: 0, z: -66 },
      ],
    },
    {
      id: 'route_center_courtyard_cover',
      name: 'South Gate Barrier & Helipad Cover Advance',
      style: 'road_cover',
      startSector: 'sec_safe_start',
      endSector: 'sec_hq_core',
      waypoints: [
        { x: -7.5, y: 3.85, z: 70 },
        { x: -8.5, y: 0, z: 26 },
        { x: -14, y: 0, z: 4 },
        { x: 0, y: 0, z: -28 },
        { x: 0, y: 0, z: -42 },
      ],
    },
    {
      id: 'route_west_rooftop_overwatch',
      name: 'Outside Ridge Tower -> Overwatch Tower -> Warehouse Alpha -> HQ Roof Zipline Chain',
      style: 'sniper_lane',
      startSector: 'sec_south_gate',
      endSector: 'sec_hq_core',
      waypoints: [
        { x: -69, y: 11.4, z: 62 },
        { x: -29, y: 11.1, z: 29 },
        { x: -32, y: 7.6, z: 1.2 },
        { x: -38, y: 4.2, z: -46 },
        { x: -14, y: 8.4, z: -46 },
      ],
    },
  ],

  enemyZones: [
    {
      id: 'ez_south_gate_patrol',
      category: 'patrol',
      sectorId: 'sec_south_gate',
      suggestedMin: 2,
      suggestedMax: 4,
      points: [
        { x: -16, y: 0, z: 46 },
        { x: 16, y: 0, z: 46 },
        { x: 16, y: 0, z: 32 },
        { x: -16, y: 0, z: 32 },
      ],
    },
    {
      id: 'ez_west_alley_stealth',
      category: 'stealth',
      sectorId: 'sec_west_alley',
      suggestedMin: 2,
      suggestedMax: 4,
      points: [
        { x: -62, y: 0, z: 18 },
        { x: -62, y: 0, z: -28 },
        { x: -53, y: 0, z: -20 },
      ],
    },
    {
      id: 'ez_east_logistics_indoor',
      category: 'indoor',
      sectorId: 'sec_east_logistics',
      buildingId: 'bldg_east_logistics',
      suggestedMin: 1,
      suggestedMax: 3,
      points: [
        { x: 74, y: 0.2, z: -7 },
        { x: 74, y: 3.8, z: -6 },
      ],
    },
    {
      id: 'ez_sw_substation_indoor',
      category: 'indoor',
      sectorId: 'sec_west_alley',
      buildingId: 'bldg_sw_substation',
      suggestedMin: 1,
      suggestedMax: 3,
      points: [
        { x: -74, y: 0.2, z: 26 },
        { x: -72, y: 3.8, z: 28 },
      ],
    },
    {
      id: 'ez_west_residence_indoor',
      category: 'indoor',
      sectorId: 'sec_west_alley',
      buildingId: 'bldg_west_residence',
      suggestedMin: 1,
      suggestedMax: 3,
      points: [
        { x: -76, y: 0.2, z: -13 },
        { x: -76, y: 0.2, z: -21 },
      ],
    },
    {
      id: 'ez_south_shop_indoor',
      category: 'indoor',
      sectorId: 'sec_south_gate',
      buildingId: 'bldg_south_shop',
      suggestedMin: 1,
      suggestedMax: 2,
      points: [
        { x: 22, y: 0.2, z: 46 },
        { x: 24, y: 0.2, z: 44 },
      ],
    },
    {
      id: 'ez_north_motorpool_guard',
      category: 'guard',
      sectorId: 'sec_north_perimeter',
      buildingId: 'bldg_north_motorpool',
      suggestedMin: 2,
      suggestedMax: 3,
      points: [
        { x: -19, y: 0.18, z: -80 },
        { x: -13.5, y: 0.18, z: -76 },
      ],
    },
    // Prepared multi-level tower placement zones (base, mid-levels, rooftop sniper nests)
    {
      id: 'ez_tower_outside_prepared',
      category: 'sniper',
      sectorId: 'sec_south_gate',
      towerId: 'tower_outside_ridge',
      suggestedMin: 1,
      suggestedMax: 3,
      points: [
        { x: -69, y: 1.2, z: 68.2 },
        { x: -69, y: 4.6, z: 62 },
        { x: -69, y: 8.0, z: 62 },
        { x: -69, y: 11.4, z: 62 },
      ],
    },
    {
      id: 'ez_tower_overwatch_prepared',
      category: 'tower',
      sectorId: 'sec_central_courtyard',
      towerId: 'tower_overwatch',
      suggestedMin: 2,
      suggestedMax: 4,
      points: [
        { x: -25.2, y: 0, z: 33.8 },
        { x: -29, y: 3.7, z: 29 },
        { x: -29, y: 7.4, z: 29 },
        { x: -29, y: 11.1, z: 29 },
      ],
    },
    {
      id: 'ez_tower_nw_prepared',
      category: 'tower',
      sectorId: 'sec_north_perimeter',
      towerId: 'tower_nw',
      suggestedMin: 1,
      suggestedMax: 3,
      points: [
        { x: -54.5, y: 0, z: -79.6 },
        { x: -58, y: 3.5, z: -77 },
        { x: -58, y: 7.0, z: -77 },
        { x: -58, y: 10.5, z: -77 },
      ],
    },
    {
      id: 'ez_tower_se_prepared',
      category: 'tower',
      sectorId: 'sec_south_gate',
      towerId: 'tower_se',
      suggestedMin: 1,
      suggestedMax: 3,
      points: [
        { x: 45.2, y: 0, z: 36.7 },
        { x: 49, y: 3.4, z: 32 },
        { x: 49, y: 6.8, z: 32 },
        { x: 49, y: 10.2, z: 32 },
      ],
    },
  ],

  lootAnchors: [
    // Health pickup MUST exist ONLY inside dedicated PLUS (+) Health Room!
    {
      id: 'loot_health_room_plus',
      category: 'health_room',
      sectorId: 'sec_medical_station',
      buildingId: 'bldg_medical_plus',
      x: 26.5,
      y: 0.24,
      z: 22.0,
      exclusiveHealthRoom: true,
    },
    // Sniper Rifle anchors (elevated tall tower rooftop decks)
    {
      id: 'loot_sniper_overwatch',
      category: 'sniper_rifle',
      sectorId: 'sec_central_courtyard',
      x: -29.0,
      y: 11.1,
      z: 29.0,
    },
    {
      id: 'loot_sniper_nw',
      category: 'sniper_rifle',
      sectorId: 'sec_north_perimeter',
      x: -58.0,
      y: 10.5,
      z: -77.0,
    },
    {
      id: 'loot_sniper_outside_future',
      category: 'sniper_rifle',
      sectorId: 'sec_south_gate',
      x: -69.0,
      y: 11.4,
      z: 62.0,
    },
    {
      id: 'loot_sniper_se_future',
      category: 'sniper_rifle',
      sectorId: 'sec_south_gate',
      x: 49.0,
      y: 10.2,
      z: 32.0,
    },
    // Future modular tactical resupply anchors (not spawned randomly yet)
    { id: 'loot_wp_sw_substation', category: 'weapon', sectorId: 'sec_west_alley', buildingId: 'bldg_sw_substation', x: -75.0, y: 0.2, z: 26.5 },
    { id: 'loot_am_east_logistics', category: 'ammo', sectorId: 'sec_east_logistics', buildingId: 'bldg_east_logistics', x: 74.0, y: 0.2, z: -6.0 },
    { id: 'loot_eq_motorpool', category: 'equipment', sectorId: 'sec_north_perimeter', buildingId: 'bldg_north_motorpool', x: -19.5, y: 0.18, z: -80.0 },
  ],

  ziplineCandidates: [
    {
      id: 'zip_outside_to_overwatch',
      fromId: 'tower_outside_ridge',
      toId: 'tower_overwatch',
      fromPos: { x: -67.0, y: 11.4, z: 60.0 },
      toPos: { x: -31.0, y: 11.1, z: 31.0 },
      distanceMeters: 46.2,
      elevationDelta: -0.3,
      status: 'active',
    },
    {
      id: 'zip_overwatch_warehouse',
      fromId: 'tower_overwatch',
      toId: 'bldg_warehouse_alpha',
      fromPos: { x: -30.5, y: 11.1, z: 27.2 },
      toPos: { x: -31.2, y: 7.6, z: 2.0 },
      distanceMeters: 25.4,
      elevationDelta: -3.5,
      status: 'active',
    },
    {
      id: 'zip_west_barracks_hq',
      fromId: 'bldg_barracks_west',
      toId: 'bldg_main_hq',
      fromPos: { x: -31.5, y: 4.2, z: -46.0 },
      toPos: { x: -15.4, y: 8.4, z: -46.0 },
      distanceMeters: 16.6,
      elevationDelta: 4.2,
      status: 'active',
    },
    {
      id: 'zip_hq_east_barracks',
      fromId: 'bldg_main_hq',
      toId: 'bldg_barracks_east',
      fromPos: { x: 15.4, y: 8.4, z: -46.0 },
      toPos: { x: 31.5, y: 4.2, z: -46.0 },
      distanceMeters: 16.6,
      elevationDelta: -4.2,
      status: 'active',
    },
    {
      id: 'zip_nw_to_west_barracks',
      fromId: 'tower_nw',
      toId: 'bldg_barracks_west',
      fromPos: { x: -56.0, y: 10.5, z: -75.0 },
      toPos: { x: -43.0, y: 4.2, z: -49.5 },
      distanceMeters: 29.3,
      elevationDelta: -6.3,
      status: 'active',
    },
    {
      id: 'zip_se_hangar',
      fromId: 'tower_se',
      toId: 'bldg_hangar_bravo',
      fromPos: { x: 47.0, y: 10.2, z: 30.0 },
      toPos: { x: 37.5, y: 7.6, z: 0.2 },
      distanceMeters: 31.4,
      elevationDelta: -2.6,
      status: 'active',
    },
    // Future Phase prepared zipline corridors
    {
      id: 'cand_outside_to_substation',
      fromId: 'tower_outside_ridge',
      toId: 'bldg_sw_substation',
      fromPos: { x: -69.0, y: 11.4, z: 60.0 },
      toPos: { x: -72.0, y: 3.8, z: 24.0 },
      distanceMeters: 36.9,
      elevationDelta: -7.6,
      status: 'prepared',
    },
    {
      id: 'cand_east_logistics_to_hangar',
      fromId: 'bldg_east_logistics',
      toId: 'bldg_hangar_bravo',
      fromPos: { x: 69.5, y: 7.0, z: -6.0 },
      toPos: { x: 45.5, y: 7.6, z: -10.0 },
      distanceMeters: 24.3,
      elevationDelta: 0.6,
      status: 'prepared',
    },
  ],
};
