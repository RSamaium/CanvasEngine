import library from "howler";

/**
 * `Howler` and `Howl` are exported from this file only: a game which does not import them drops it, and downloads the sound
 * library with its first sound. The names are read here because howler is a CommonJS module, which `export *` always runs.
 */
export const Howler: typeof import("howler").Howler = (library as any).Howler;
export const Howl: typeof import("howler") = library as any;
export namespace Howl {
  export type Howl = import("howler").Howl;
  export type HowlOptions = import("howler").HowlOptions;
}
