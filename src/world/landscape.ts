export const COUNTY_PLACES = {
  ranger: { x: -35, z: -116, name: 'Willowwater Lodge' },
  lower: { x: 5, z: -125, name: 'Valley Cable Station' },
  upper: { x: 37, z: -187, name: 'Ridge Cable Station' },
  mine: { x: 62, z: -222, name: 'Blackstone Coal Mine' },
  cache: { x: 88, z: -199, name: 'Old Freight Depot' },
} as const;

export const REGIONS = [
  { id: 'blackwood', name: 'Blackwood Mountains', z: -175, x: -170, station: 'Blackwood Crossing', style: 'mountain-forest', macroRegion: 'golden' },
  { id: 'frost', name: 'Frostfang Valley', z: -175, x: 170, station: 'Frostfang Station', style: 'snow', macroRegion: 'snowbound' },
  { id: 'pinecreek', name: 'Pinecreek Forest', z: -150, x: 120, station: 'Pinecreek Station', style: 'forest', macroRegion: 'golden' },
  { id: 'desert', name: "Deadman’s Desert", z: 155, x: 170, station: 'Red Dune Station', style: 'desert', macroRegion: 'desert' },
  { id: 'raven', name: 'Raven Ridge Highlands', z: 5, x: -175, station: 'Raven Ridge Station', style: 'mountain', macroRegion: 'snowbound' },
  { id: 'bayou', name: 'Marsh Lord City', z: 45, x: 165, station: 'Marsh Lord City', style: 'marsh', macroRegion: 'heartland' },
  { id: 'saint', name: 'Saint Denis Territory', z: 165, x: -15, station: 'Denis Central', style: 'city', macroRegion: 'heartland' },
] as const;

/** A cleared forest bench for the new Pine Creek frontier town. */
export const PINECREEK_TOWN = { x: 120, z: -150, name: 'Pine Creek Town' } as const;

/** A separate horse yard east of Cinderwash, outside the imported town block. */
export const CINDERWASH_STABLES = { x: 100, z: 52, name: 'Cinderwash Stables' } as const;

export const WORLD_MACRO_REGIONS = [
  { id: 'golden', name: 'Golden Valley', regionIds: ['blackwood', 'pinecreek'] },
  { id: 'snowbound', name: 'Snowbound Frontier', regionIds: ['frost', 'raven'] },
  { id: 'heartland', name: 'Western Heartland', regionIds: ['bayou', 'saint'] },
  { id: 'desert', name: 'Desert Frontier', regionIds: ['desert'] },
] as const;

export type BiomeStyle = 'snow' | 'forest' | 'mountain-forest' | 'plains' | 'desert' | 'mountain' | 'marsh' | 'city';
const BIOME_ZONES: Array<{ x: number; z: number; rx: number; rz: number; style: BiomeStyle }> = [
  { x: 170, z: -175, rx: 115, rz: 115, style: 'snow' },
  { x: -170, z: -175, rx: 115, rz: 115, style: 'mountain-forest' },
  { x: 120, z: -150, rx: 92, rz: 82, style: 'forest' },
  { x: 170, z: 155, rx: 120, rz: 100, style: 'desert' },
  { x: -175, z: 5, rx: 110, rz: 120, style: 'mountain' },
  { x: 165, z: 45, rx: 110, rz: 120, style: 'marsh' },
  { x: -15, z: 165, rx: 105, rz: 80, style: 'city' },
];
export function biomeAt(x: number, z: number): BiomeStyle {
  let chosen: BiomeStyle = 'plains', strongest = 0;
  for (const zone of BIOME_ZONES) {
    const distance = Math.hypot((x - zone.x) / zone.rx, (z - zone.z) / zone.rz);
    const influence = 1 - smoothStep(distance, .48, 1.08);
    if (influence > strongest) { strongest = influence; chosen = zone.style; }
  }
  return chosen;
}
function smoothStep(value: number, min: number, max: number): number {
  const t = Math.max(0, Math.min(1, (value - min) / (max - min)));
  return t * t * (3 - 2 * t);
}

export const OASIS = { x: -185, z: -65, name: 'Mirage Oasis' } as const;
// Move the working garden into open ground, well clear of the county rail
// corridor and every station platform.
export const FARM = { x: -150, z: 135, name: 'Willow Kitchen Garden' } as const;
export const WILLOW_RANCH = { x: -72, z: 132, name: 'Willow Ranch' } as const;
export const WILLOW_CAMP = { x: 64, z: 157, name: 'Willow Camp' } as const;
export const WILLOW_CAMP_TENTS = [
  { offsetX: -5, offsetZ: -4, color: '#6a4e3b', scale: 1 },
  { offsetX: 8, offsetZ: 2, color: '#7d6043', scale: .82 },
  { offsetX: -2, offsetZ: 13, color: '#836e50', scale: .72 },
] as const;

/** Local rail grade through the county. The distant network can climb separately. */
export function countyRailHeight(z: number): number {
  const local = -8 + 8 * Math.min(1, Math.max(0, (z + 140) / 140));
  return local + Math.max(0, -215 - z, z - 155) * .06;
}

export function tributaryX(z: number): number {
  return -51 + Math.sin((z + 125) * 0.065) * 7;
}

export const STATION_CREEK = { startZ: -28, endZ: 140, width: 4.3, level: -0.2 } as const;
export function stationCreekX(z: number): number {
  return -83 + Math.sin(z * 0.027) * 2.2 + Math.sin(z * 0.073) * 0.65;
}

export const LAND_PADS = [
  // The imported Cinderwash street is authored on a flat town base. Keep the
  // game terrain level under that footprint so its sand floor cannot cross
  // the rolling terrain and z-fight as the camera moves.
  { x: 0, z: 0, rx: 76, rz: 90 },
  // Keep the entire sales yard and its sign on a level, separate bench.
  { x: CINDERWASH_STABLES.x + 7.5, z: CINDERWASH_STABLES.z + 7, rx: 14, rz: 12 },
  { x: WILLOW_RANCH.x, z: WILLOW_RANCH.z, rx: 9, rz: 8 },
  { x: 45, z: 7, rx: 14, rz: 10 },
  { x: OASIS.x, z: OASIS.z, rx: 27, rz: 25 },
  { x: FARM.x, z: FARM.z, rx: 16, rz: 15 },
  // Keep the clearing just large enough for Miners’ Row and the ranch. The
  // old 144 x 120 m pad produced a broad, raised-looking slab around town.
  { x: PINECREEK_TOWN.x, z: PINECREEK_TOWN.z, rx: 42, rz: 28 },
  { x: WILLOW_CAMP.x, z: WILLOW_CAMP.z, rx: 18, rz: 16 },
];
