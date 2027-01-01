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
    plateTint: 0xfff8f0,
    bgHex: 0xdcd1c4,
    envIntensity: 0.54,
    keyColor: 0xffbe7a,
    keyIntensity: 2.80,
    hemiSky: 0xc9dcf0,
    hemiGround: 0x8c6d4e,
    hemiIntensity: 0.36,
    windowLightColor: 0xffe9cf,
    windowLightIntensity: 0.46,
    frontFillColor: 0xfff4e6,
    frontFillIntensity: 0.26,
    rimColor: 0xffe8c8,
    rimIntensity: 0.38,
    dustTint: 0xfff0d4,
    dustOpacity: 0.24,
    ambientMood: 'Warm late-afternoon sun',
  }),
  Object.freeze({
    id: 'rainy_twilight',
    label: 'Rainy Twilight',
    image: '/assets/env/outdoor_rainy_twilight.jpg',
    skyStops: Object.freeze(['#2c3852', '#4a5670', '#6d6b80', '#8d7d84']),
    plateTint: 0xdce4f0,
    bgHex: 0x262f3e,
    envIntensity: 0.28,
    keyColor: 0x8eaedd,
    keyIntensity: 1.05,
    hemiSky: 0x6783ad,
    hemiGround: 0x42352a,
    hemiIntensity: 0.28,
    windowLightColor: 0x8eadd8,
    windowLightIntensity: 0.44,
    frontFillColor: 0xffd6ad,
    frontFillIntensity: 0.14,
    rimColor: 0xaac4e6,
    rimIntensity: 0.32,
    dustTint: 0xd6e4f5,
    dustOpacity: 0.14,
    ambientMood: 'Soft rain and dusk glow',
  }),
  Object.freeze({
    id: 'cherry_blossom',
    label: 'Cherry Blossom',
    image: '/assets/env/outdoor_cherry_blossom.jpg',
    skyStops: Object.freeze(['#b8d6ee', '#dce9f2', '#f7e4ea', '#f4d2dc']),
    plateTint: 0xfff9fa,
    bgHex: 0xe4dce0,
    envIntensity: 0.58,
    keyColor: 0xfff0e6,
    keyIntensity: 2.35,
    hemiSky: 0xd8eaff,
    hemiGround: 0xb09886,
    hemiIntensity: 0.48,
    windowLightColor: 0xfff0f2,
    windowLightIntensity: 0.54,
    frontFillColor: 0xfff6f2,
    frontFillIntensity: 0.28,
    rimColor: 0xffe8ee,
    rimIntensity: 0.40,
    dustTint: 0xfff0f4,
    dustOpacity: 0.20,
    ambientMood: 'Bright spring blossoms',
  }),
  Object.freeze({
    id: 'autumn_maple',
    label: 'Autumn Maple',
    image: '/assets/env/outdoor_autumn_maple.jpg',
    skyStops: Object.freeze(['#b7c9db', '#e8ccb3', '#eeaa72', '#d28458']),
    plateTint: 0xfff3e6,
    bgHex: 0xd4c2b0,
    envIntensity: 0.50,
    keyColor: 0xffac62,
    keyIntensity: 2.80,
    hemiSky: 0xc8d8e8,
    hemiGround: 0x805a3a,
    hemiIntensity: 0.35,
    windowLightColor: 0xffdbb2,
    windowLightIntensity: 0.48,
    frontFillColor: 0xffecd4,
    frontFillIntensity: 0.25,
    rimColor: 0xffd2a0,
    rimIntensity: 0.44,
    dustTint: 0xffe4bc,
    dustOpacity: 0.24,
    ambientMood: 'Crisp amber foliage',
  }),
  Object.freeze({
    id: 'snowy_dusk',
    label: 'Snowy Dusk',
    image: '/assets/env/outdoor_snowy_dusk.jpg',
    skyStops: Object.freeze(['#5f7b9e', '#98b0cb', '#e8d0cb', '#e5c1b8']),
    plateTint: 0xeaf0f9,
    bgHex: 0x62758a,
    envIntensity: 0.42,
    keyColor: 0xc2d8f2,
    keyIntensity: 1.56,
    hemiSky: 0xaec8e8,
    hemiGround: 0x635852,
    hemiIntensity: 0.38,
    windowLightColor: 0xd0e2f8,
    windowLightIntensity: 0.52,
    frontFillColor: 0xffdfb8,
    frontFillIntensity: 0.20,
    rimColor: 0xd4e6fc,
    rimIntensity: 0.42,
    dustTint: 0xe8f2ff,
    dustOpacity: 0.18,
    ambientMood: 'Quiet winter blue hour',
  }),
  Object.freeze({
    id: 'starry_night',
    label: 'Starry Night',
    image: '/assets/env/outdoor_starry_night.jpg',
    skyStops: Object.freeze(['#0c1428', '#172342', '#263458', '#3c4566']),
    plateTint: 0xcad6ec,
    bgHex: 0x101624,
    envIntensity: 0.15,
    keyColor: 0x7c9ad0,
    keyIntensity: 0.58,
    hemiSky: 0x3b5078,
    hemiGround: 0x241c15,
    hemiIntensity: 0.18,
    windowLightColor: 0x6f8cc2,
    windowLightIntensity: 0.28,
    frontFillColor: 0xffcf9e,
    frontFillIntensity: 0.10,
    rimColor: 0x90aedc,
    rimIntensity: 0.30,
    dustTint: 0xd6e2f8,
    dustOpacity: 0.14,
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
