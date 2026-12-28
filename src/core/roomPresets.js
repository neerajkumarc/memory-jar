/**
 * Single source of truth for customizable room themes, desk lamps, and windowsill plants.
 * Values for 'golden_hour' intentionally match the exact baseline in src/lighting.js,
 * src/environment.js, and src/animation.js.
 */

export const WINDOW_THEME_KEY = 'memory-jar:windowTheme';
export const LAMP_STYLE_KEY = 'memory-jar:lampStyle';
export const PLANT_STYLE_KEY = 'memory-jar:plantStyle';

/**
 * @typedef {{
 *   id: string,
 *   label: string,
 *   image: string,
 *   skyStops: [string, string, string, string],
 *   plateTint: number,
 *   bgHex: number,
 *   envIntensity: number,
 *   keyColor: number,
 *   keyIntensity: number,
 *   hemiSky: number,
 *   hemiGround: number,
 *   hemiIntensity: number,
 *   windowLightColor: number,
 *   windowLightIntensity: number,
 *   frontFillColor: number,
 *   frontFillIntensity: number,
 *   rimColor: number,
 *   rimIntensity: number,
 *   dustTint: number,
 *   dustOpacity: number,
 *   ambientMood: string,
 * }} WindowPreset
 */

/** @type {ReadonlyArray<Readonly<WindowPreset>>} */
export const WINDOW_PRESETS = Object.freeze([
  Object.freeze({
    id: 'golden_hour',
    label: 'Golden Hour',
    image: '/assets/env/outdoor_golden_hour.jpg',
    skyStops: Object.freeze(['#c8d6e6', '#f0dfd1', '#f6cca5', '#e8b992']),
    plateTint: 0xfff6ec,
    bgHex: 0xdccbbc,
    envIntensity: 0.56,
    keyColor: 0xffb56b,
    keyIntensity: 2.55,
    hemiSky: 0xd8e6f6,
    hemiGround: 0xb08a62,
    hemiIntensity: 0.44,
    windowLightColor: 0xffe4c2,
    windowLightIntensity: 0.52,
    frontFillColor: 0xfff0da,
    frontFillIntensity: 0.24,
    rimColor: 0xffe0b2,
    rimIntensity: 0.65,
    dustTint: 0xffe8b8,
    dustOpacity: 0.56,
    ambientMood: 'Warm late-afternoon sun',
  }),
  Object.freeze({
    id: 'rainy_twilight',
    label: 'Rainy Twilight',
    image: '/assets/env/outdoor_rainy_twilight.jpg',
    skyStops: Object.freeze(['#2c3852', '#4a5670', '#6d6b80', '#8d7d84']),
    plateTint: 0xe4eaf4,
    bgHex: 0x3a4354,
    envIntensity: 0.36,
    keyColor: 0x8fb0dc,
    keyIntensity: 1.25,
    hemiSky: 0x7d97be,
    hemiGround: 0x5a4636,
    hemiIntensity: 0.38,
    windowLightColor: 0x9bb7dd,
    windowLightIntensity: 0.58,
    frontFillColor: 0xffdcb8,
    frontFillIntensity: 0.28,
    rimColor: 0xb8d0ef,
    rimIntensity: 0.78,
    dustTint: 0xdce8f8,
    dustOpacity: 0.30,
    ambientMood: 'Soft rain and dusk glow',
  }),
  Object.freeze({
    id: 'cherry_blossom',
    label: 'Cherry Blossom',
    image: '/assets/env/outdoor_cherry_blossom.jpg',
    skyStops: Object.freeze(['#b8d6ee', '#dce9f2', '#f7e4ea', '#f4d2dc']),
    plateTint: 0xfff8fa,
    bgHex: 0xe6d8dc,
    envIntensity: 0.62,
    keyColor: 0xffe2db,
    keyIntensity: 2.25,
    hemiSky: 0xe0efff,
    hemiGround: 0xb99d88,
    hemiIntensity: 0.54,
    windowLightColor: 0xffecf0,
    windowLightIntensity: 0.60,
    frontFillColor: 0xfff5f0,
    frontFillIntensity: 0.30,
    rimColor: 0xffdde4,
    rimIntensity: 0.62,
    dustTint: 0xffeaf0,
    dustOpacity: 0.52,
    ambientMood: 'Bright spring blossoms',
  }),
  Object.freeze({
    id: 'autumn_maple',
    label: 'Autumn Maple',
    image: '/assets/env/outdoor_autumn_maple.jpg',
    skyStops: Object.freeze(['#b7c9db', '#e8ccb3', '#eeaa72', '#d28458']),
    plateTint: 0xfff1e2,
    bgHex: 0xd4bba4,
    envIntensity: 0.52,
    keyColor: 0xff9f52,
    keyIntensity: 2.65,
    hemiSky: 0xd5dfe8,
    hemiGround: 0xa06d46,
    hemiIntensity: 0.42,
    windowLightColor: 0xffd1a1,
    windowLightIntensity: 0.54,
    frontFillColor: 0xffe8cc,
    frontFillIntensity: 0.24,
    rimColor: 0xffbe80,
    rimIntensity: 0.72,
    dustTint: 0xffd496,
    dustOpacity: 0.58,
    ambientMood: 'Crisp amber foliage',
  }),
  Object.freeze({
    id: 'snowy_dusk',
    label: 'Snowy Dusk',
    image: '/assets/env/outdoor_snowy_dusk.jpg',
    skyStops: Object.freeze(['#5f7b9e', '#98b0cb', '#e8d0cb', '#e5c1b8']),
    plateTint: 0xf0f4fb,
    bgHex: 0x7c8ea3,
    envIntensity: 0.48,
    keyColor: 0xcadcf2,
    keyIntensity: 1.65,
    hemiSky: 0xc4daf2,
    hemiGround: 0x7c6e64,
    hemiIntensity: 0.50,
    windowLightColor: 0xd8e8fa,
    windowLightIntensity: 0.62,
    frontFillColor: 0xffe2c6,
    frontFillIntensity: 0.30,
    rimColor: 0xe3f0ff,
    rimIntensity: 0.85,
    dustTint: 0xeef6ff,
    dustOpacity: 0.46,
    ambientMood: 'Quiet winter blue hour',
  }),
  Object.freeze({
    id: 'starry_night',
    label: 'Starry Night',
    image: '/assets/env/outdoor_starry_night.jpg',
    skyStops: Object.freeze(['#0c1428', '#172342', '#263458', '#3c4566']),
    plateTint: 0xd4def2,
    bgHex: 0x1c2334,
    envIntensity: 0.24,
    keyColor: 0x8ca6d6,
    keyIntensity: 0.78,
    hemiSky: 0x556c98,
    hemiGround: 0x3a2c22,
    hemiIntensity: 0.30,
    windowLightColor: 0x7b98cc,
    windowLightIntensity: 0.42,
    frontFillColor: 0xffd2a4,
    frontFillIntensity: 0.32,
    rimColor: 0xa5c0eb,
    rimIntensity: 0.82,
    dustTint: 0xdde8ff,
    dustOpacity: 0.26,
    ambientMood: 'Calm moonlit evening',
  }),
]);

/** @type {ReadonlyArray<Readonly<{ id: string, label: string, subtitle: string }>>} */
export const LAMP_PRESETS = Object.freeze([
  Object.freeze({
    id: 'lattice',
    label: 'Ceramic Lattice',
    subtitle: 'Pierced petal stoneware lantern',
  }),
  Object.freeze({
    id: 'mushroom',
    label: 'Pleated Mushroom',
    subtitle: 'Warm cream dome with brass stem',
  }),
  Object.freeze({
    id: 'cloche',
    label: 'Fairy Cloche',
    subtitle: 'Glass dome with twinkling fireflies',
  }),
  Object.freeze({
    id: 'flower',
    label: 'Blossom Bell',
    subtitle: 'Gooseneck lily-of-the-valley shade',
  }),
]);

/** @type {ReadonlyArray<Readonly<{ id: string, label: string, subtitle: string }>>} */
export const PLANT_PRESETS = Object.freeze([
  Object.freeze({
    id: 'pothos',
    label: 'Golden Pothos',
    subtitle: 'Trailing leaves in speckled ceramic',
  }),
  Object.freeze({
    id: 'sakura',
    label: 'Sakura Bonsai',
    subtitle: 'Mini flowering cherry tree',
  }),
  Object.freeze({
    id: 'lavender',
    label: 'Dried Lavender',
    subtitle: 'Bouquet in ribbed cream pitcher',
  }),
]);

export const ROOM_DEFAULTS = Object.freeze({
  windowTheme: 'golden_hour',
  lampStyle: 'lattice',
  plantStyle: 'pothos',
});

const WINDOW_BY_ID = new Map(WINDOW_PRESETS.map((p) => [p.id, p]));
const LAMP_BY_ID = new Map(LAMP_PRESETS.map((p) => [p.id, p]));
const PLANT_BY_ID = new Map(PLANT_PRESETS.map((p) => [p.id, p]));

/**
 * Resolve a window preset by id, falling back safely to ROOM_DEFAULTS.windowTheme.
 * @param {unknown} id
 * @returns {Readonly<WindowPreset>}
 */
export function getWindowPreset(id) {
  if (typeof id === 'string' && WINDOW_BY_ID.has(id)) {
    return /** @type {Readonly<WindowPreset>} */ (WINDOW_BY_ID.get(id));
  }
  return /** @type {Readonly<WindowPreset>} */ (WINDOW_BY_ID.get(ROOM_DEFAULTS.windowTheme));
}

/**
 * Resolve a lamp preset by id, falling back safely to ROOM_DEFAULTS.lampStyle.
 * @param {unknown} id
 * @returns {Readonly<{ id: string, label: string, subtitle: string }>}
 */
export function getLampPreset(id) {
  if (typeof id === 'string' && LAMP_BY_ID.has(id)) {
    return /** @type {Readonly<{ id: string, label: string, subtitle: string }>} */ (LAMP_BY_ID.get(id));
  }
  return /** @type {Readonly<{ id: string, label: string, subtitle: string }>} */ (LAMP_BY_ID.get(ROOM_DEFAULTS.lampStyle));
}

/**
 * Resolve a plant preset by id, falling back safely to ROOM_DEFAULTS.plantStyle.
 * @param {unknown} id
 * @returns {Readonly<{ id: string, label: string, subtitle: string }>}
 */
export function getPlantPreset(id) {
  if (typeof id === 'string' && PLANT_BY_ID.has(id)) {
    return /** @type {Readonly<{ id: string, label: string, subtitle: string }>} */ (PLANT_BY_ID.get(id));
  }
  return /** @type {Readonly<{ id: string, label: string, subtitle: string }>} */ (PLANT_BY_ID.get(ROOM_DEFAULTS.plantStyle));
}

/**
 * Validate and normalize room customization settings, falling back to ROOM_DEFAULTS.
 * @param {unknown} obj
 * @returns {{ windowTheme: string, lampStyle: string, plantStyle: string }}
 */
export function normalizeRoomSettings(obj) {
  const src = obj && typeof obj === 'object' ? /** @type {Record<string, unknown>} */ (obj) : {};
  return {
    windowTheme: getWindowPreset(src.windowTheme).id,
    lampStyle: getLampPreset(src.lampStyle).id,
    plantStyle: getPlantPreset(src.plantStyle).id,
  };
}
