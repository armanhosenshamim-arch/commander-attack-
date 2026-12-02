import { MapCatalogEntry, MapThemeConfig, MapThemeId } from './types';

/**
 * Modular Map Theme Registry (Phase 24).
 * Map 1 ('tactical_alpine') is actively rendered today; Maps 2-3 and DLC 4-10
 * plug directly into this structure in future updates without rebuilding core systems.
 */
export const MAP_THEMES: Record<MapThemeId, MapThemeConfig> = {
  tactical_alpine: {
    id: 'tactical_alpine',
    displayName: 'Tactical Alpine Compound',
    terrainTintHex: 0xffffff,
    rockColorHex: 0x55564d,
    foliageColorHex: 0x263826,
    skyTopHex: 0x4c6f8c,
    skyMidHex: 0x8ea1b0,
    skyBottomHex: 0x6b746a,
    fogHex: 0x8ea1b0,
    fogDensity: 0.0042,
    sunColorHex: 0xfff1d6,
    sunIntensity: 2.15,
    hemiSkyHex: 0xc2d8eb,
    hemiGroundHex: 0x4b5040,
    hemiIntensity: 0.96,
    buildingStyle: {
      primaryWallHex: 0x84867e,
      accentTrimHex: 0x454d38,
      roofHex: 0x353b3c,
      shutterHex: 0x202527,
    },
    towerStyle: {
      structuralHex: 0x2a2f30,
      deckHex: 0x484d49,
      railHex: 0x2d3336,
      beaconHex: 0xfbbf24,
    },
    environmentFx: 'light_mist',
    traversalPreset: 'compound_ziplines',
  },

  snow_ice: {
    id: 'snow_ice',
    displayName: 'Snow & Ice Frost Outpost',
    terrainTintHex: 0xdbeafe,
    rockColorHex: 0x64748b,
    foliageColorHex: 0x334e48,
    skyTopHex: 0x6b8cae,
    skyMidHex: 0xcbd5e1,
    skyBottomHex: 0x94a3b8,
    fogHex: 0xcbd5e1,
    fogDensity: 0.0052,
    sunColorHex: 0xf0f9ff,
    sunIntensity: 1.95,
    hemiSkyHex: 0xe0f2fe,
    hemiGroundHex: 0x64748b,
    hemiIntensity: 1.05,
    buildingStyle: {
      primaryWallHex: 0xb8c4cf,
      accentTrimHex: 0x334155,
      roofHex: 0x475569,
      shutterHex: 0x1e293b,
    },
    towerStyle: {
      structuralHex: 0x334155,
      deckHex: 0x64748b,
      railHex: 0x94a3b8,
      beaconHex: 0x38bdf8,
    },
    environmentFx: 'snowfall',
    traversalPreset: 'ice_bridges',
  },

  high_mountain: {
    id: 'high_mountain',
    displayName: 'High Mountain Ridgeline',
    terrainTintHex: 0x9ca3af,
    rockColorHex: 0x4b5563,
    foliageColorHex: 0x2d3f32,
    skyTopHex: 0x254b73,
    skyMidHex: 0x9db4c8,
    skyBottomHex: 0x5d6870,
    fogHex: 0x9db4c8,
    fogDensity: 0.0048,
    sunColorHex: 0xfffaeb,
    sunIntensity: 2.35,
    hemiSkyHex: 0xbae6fd,
    hemiGroundHex: 0x475569,
    hemiIntensity: 0.92,
    buildingStyle: {
      primaryWallHex: 0x78716c,
      accentTrimHex: 0x3f4a3c,
      roofHex: 0x292524,
      shutterHex: 0x1c1917,
    },
    towerStyle: {
      structuralHex: 0x27272a,
      deckHex: 0x52525b,
      railHex: 0x3f3f46,
      beaconHex: 0xf97316,
    },
    environmentFx: 'mountain_wind',
    traversalPreset: 'cliff_ropes',
  },

  desert: {
    id: 'desert',
    displayName: 'Arid Desert Forward Base',
    terrainTintHex: 0xe6cfa8,
    rockColorHex: 0x8b6f4e,
    foliageColorHex: 0x6b653c,
    skyTopHex: 0x5e8db8,
    skyMidHex: 0xdcc39b,
    skyBottomHex: 0xc29e6c,
    fogHex: 0xdcc39b,
    fogDensity: 0.0049,
    sunColorHex: 0xffe4b5,
    sunIntensity: 2.45,
    hemiSkyHex: 0xfef3c7,
    hemiGroundHex: 0x8a6d48,
    hemiIntensity: 0.98,
    buildingStyle: {
      primaryWallHex: 0xc8b28e,
      accentTrimHex: 0x7c6443,
      roofHex: 0x695439,
      shutterHex: 0x3b2f21,
    },
    towerStyle: {
      structuralHex: 0x5c4b37,
      deckHex: 0x9c8260,
      railHex: 0x423527,
      beaconHex: 0xf59e0b,
    },
    environmentFx: 'sand_haze',
    traversalPreset: 'dune_overwatch',
  },

  egyptian_ruins: {
    id: 'egyptian_ruins',
    displayName: 'Egyptian Ruins Excavation Zone',
    terrainTintHex: 0xdec090,
    rockColorHex: 0x9a784c,
    foliageColorHex: 0x5c5b32,
    skyTopHex: 0x4a7aa8,
    skyMidHex: 0xe2c799,
    skyBottomHex: 0xb68b54,
    fogHex: 0xe2c799,
    fogDensity: 0.0051,
    sunColorHex: 0xffdf9e,
    sunIntensity: 2.5,
    hemiSkyHex: 0xfde68a,
    hemiGroundHex: 0x7d5d36,
    hemiIntensity: 0.96,
    buildingStyle: {
      primaryWallHex: 0xd1b382,
      accentTrimHex: 0x8f6b3e,
      roofHex: 0x785932,
      shutterHex: 0x42301a,
    },
    towerStyle: {
      structuralHex: 0x80603a,
      deckHex: 0xb08e5d,
      railHex: 0x4d3a24,
      beaconHex: 0xfacc15,
    },
    environmentFx: 'dust_motes',
    traversalPreset: 'ruin_scaffolds',
  },
};

/**
 * Planned 10-Map Progression & Downloadable DLC Catalog Structure (Maps 2-10 NOT built yet).
 * Maps 1-3 represent initial launch chapters; Maps 4-10 represent future downloadable packs.
 */
export const PLANNED_MAP_SERIES_METADATA: ReadonlyArray<MapCatalogEntry> = [
  {
    id: 'map1',
    code: 'OP-01',
    name: 'Iron Ridge Compound',
    subtitle: 'Tactical Alpine Compound',
    availability: 'available',
    initialUnlock: true,
    themeId: 'tactical_alpine',
    isDownloadableDlc: false,
  },
  {
    id: 'map2',
    code: 'OP-02',
    name: 'Frostline Station',
    subtitle: 'Snow / Ice Theme (Planned Initial Map 2)',
    availability: 'locked',
    initialUnlock: true,
    themeId: 'snow_ice',
    isDownloadableDlc: false,
  },
  {
    id: 'map3',
    code: 'OP-03',
    name: 'Granite Summit',
    subtitle: 'High Mountain Theme (Planned Initial Map 3)',
    availability: 'locked',
    initialUnlock: true,
    themeId: 'high_mountain',
    isDownloadableDlc: false,
  },
  {
    id: 'map4',
    code: 'OP-04',
    name: 'Dune Sentinel',
    subtitle: 'Desert Outpost (Future Downloadable DLC)',
    availability: 'downloadable',
    initialUnlock: false,
    themeId: 'desert',
    isDownloadableDlc: true,
  },
  {
    id: 'map5',
    code: 'OP-05',
    name: 'Karnak Bastion',
    subtitle: 'Egyptian Ruins / Desert (Future Downloadable DLC)',
    availability: 'downloadable',
    initialUnlock: false,
    themeId: 'egyptian_ruins',
    isDownloadableDlc: true,
  },
];

export function getMapTheme(themeId?: MapThemeId): MapThemeConfig {
  if (themeId && MAP_THEMES[themeId]) {
    return MAP_THEMES[themeId];
  }
  return MAP_THEMES.tactical_alpine;
}
