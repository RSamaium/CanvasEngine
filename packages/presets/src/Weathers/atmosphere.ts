/** The colour of the light under each effect: the scene is multiplied by it. */
const AMBIENCE_COLORS: Record<string, number> = {
  rain: 0x6f86b0,
  snow: 0xb9cbe8,
  fog: 0xb4bec4,
  cloud: 0xc6d0dc,
  rays: 0xffe6b8,
  embers: 0xc98a72,
  ash: 0x98938f,
  leaves: 0xf0cfa4,
  petals: 0xffdfe8,
  fireflies: 0x4f649c,
  spores: 0x6f93ac,
  sand: 0xe2bf86,
  hail: 0x8a9bb8,
  aurora: 0x4a5f96,
  underwater: 0x5f9fc4,
  bubbles: 0x5f9fc4,
  heat: 0xffe0b0,
};

const clamp01 = (value: number) => Math.min(Math.max(value, 0), 1);

const hash = (value: number) => {
  const x = Math.sin(value * 127.1 + 11.7) * 43758.5453;
  return x - Math.floor(x);
};

const noise = (value: number) => {
  const cell = Math.floor(value);
  const t = value - cell;
  return hash(cell) + (hash(cell + 1) - hash(cell)) * t * t * (3 - 2 * t);
};

/**
 * Force of the gusts at a given time, between 0 (calm) and 1. A gust rises and falls in a few seconds, then the wind is calm for
 * a while.
 */
export function gustAt(seconds: number): number {
  const swell = clamp01((noise(seconds * 0.35) - 0.4) / 0.45);
  const flutter = 0.8 + 0.2 * noise(seconds * 1.7 + 53);
  return swell * swell * (3 - 2 * swell) * flutter;
}

/**
 * Adds a gust to the wind. `direction * strength` of the result is the whole wind. The gust blows to the side of the wind, or to
 * the right when there is no wind.
 */
export function addGust(direction: number, strength: number, gust: number) {
  if (gust <= 0) return { direction, strength };
  const side = direction * strength < 0 ? -1 : 1;
  return { direction: side, strength: Math.abs(direction * strength) + gust };
}

/** The colour that multiplies the scene, as [red, green, blue] from 0 to 1. White changes nothing. */
export function ambienceLight(effect: string, amount: number, color?: string | number): number[] {
  const strength = clamp01(Number(amount) || 0);
  const value = typeof color === "string" ? parseColor(color) : color;
  const light = value ?? AMBIENCE_COLORS[effect] ?? 0xffffff;
  return [16, 8, 0].map((shift) => 1 + (((light >> shift) & 255) / 255 - 1) * strength);
}

const parseColor = (color: string) => {
  const hex = color.trim().replace("#", "");
  const full = hex.length === 3 ? hex.replace(/./g, "$&$&") : hex;
  return /^[0-9a-f]{6}$/i.test(full) ? parseInt(full, 16) : undefined;
};

export const toTint = (light: number[]) =>
  light.reduce((tint, channel) => tint * 256 + Math.round(clamp01(channel) * 255), 0);
