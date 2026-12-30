import { CompositeTileLayer } from "./Tilemap/TileLayer";
import { Weather } from "./Weathers";

const ALL = { CompositeTileLayer, Weather };

/**
 * Makes the components which the presets use internally available to `createComponent`, which takes a name:
 * `CompositeTileLayer`, `RainTextureLayer`, `RainImpactLayer` and `WeatherParticleLayer`.
 *
 * The compiler calls it for a game which names one of them. A game which uses `<Weather />` or a tilemap never needs it.
 *
 * @returns The names of the presets which contain them.
 */
export function registerAllPresets(): string[] {
  // Naming the presets is what keeps their files, and these files register the components
  return Object.keys(ALL);
}
