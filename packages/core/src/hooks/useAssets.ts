import { signal, type WritableArraySignal, type WritableSignal } from "@signe/reactive";
import type { Howl } from "howler";
import { Assets } from "pixi.js";
import { howler } from "../engine/libraries";

/** A file, or a list of files kept together. */
export type AssetList = Record<string, string | string[]>;

export interface LoadedAssets<T extends AssetList> {
  /** True when everything is loaded, or has failed */
  ready: WritableSignal<boolean>;
  /** From 0 to 1 */
  progress: WritableSignal<number>;
  /** The files which could not be loaded */
  failed: WritableArraySignal<string[]>;
  /**
   * What was loaded, with your names: a texture for an image, a `Howl` for a sound. `undefined` until then, and for a file which
   * failed. It is a plain object: read it once `ready()` is true.
   */
  assets: { [K in keyof T]: T[K] extends string[] ? any[] : any };
  /** Resolved with `assets` when `ready` becomes true */
  loaded: Promise<LoadedAssets<T>["assets"]>;
}

const SOUND = /\.(mp3|ogg|oga|opus|wav|m4a|aac|flac|weba)$/i;
const isSound = (url: string) => SOUND.test(url.split(/[?#]/)[0]) || url.startsWith("data:audio/");

/** Howler keeps the sound of a URL as long as one `Howl` uses it: the next one with this URL does not download it again. */
const sounds = new Map<string, Howl>();

const loadSound = async (url: string) => {
  const { Howl } = await howler.load();
  return new Promise<Howl>((resolve, reject) => {
    const sound = new Howl({
      src: url,
      preload: true,
      onload: () => {
        sounds.set(url, sound);
        resolve(sound);
      },
      onloaderror: (_id, error) => reject(new Error(`sound not loaded (${error})`)),
    });
  });
};

const loadedAsset = (url: string) => (isSound(url) ? sounds.get(url) : Assets.cache.has(url) ? Assets.cache.get(url) : undefined);

const loadAsset = async (url: string, onProgress?: (progress: number) => void) => {
  if (isSound(url)) return loadSound(url);
  const asset = await Assets.load(url, onProgress);
  if (!asset) throw new Error("unknown kind of file");
  return asset;
};

/** Loads asked by the player now: the background ones wait for them. */
let urgent = 0;
let urgentDone: (() => void)[] = [];

const endUrgent = () => {
  if (--urgent) return;
  const waiting = urgentDone;
  urgentDone = [];
  for (const resume of waiting) resume();
};

/**
 * Loads images, spritesheets, fonts, JSON files and sounds, and tells where it is.
 *
 * @param list - The files, with the names that you want
 * @returns Signals for the state of the loading, and the loaded files
 *
 * @example
 * ```html
 * @if (forest.ready) {
 *   <Forest />
 * } @else {
 *   <Bar value={forest.progress} maxValue={1} width={200} height={12} />
 * }
 *
 * <script>
 *   const forest = useAssets({ map: 'forest.webp', music: 'forest.mp3' })
 * </script>
 * ```
 */
export function useAssets<T extends AssetList>(list: T): LoadedAssets<T> {
  const assets: any = {};
  const files: { url: string; done: number; store: (asset: unknown) => void }[] = [];
  for (const [name, value] of Object.entries(list)) {
    if (Array.isArray(value)) {
      assets[name] = new Array(value.length).fill(undefined);
      value.forEach((url, index) => files.push({ url, done: 0, store: (asset) => (assets[name][index] = asset) }));
    } else {
      assets[name] = undefined;
      files.push({ url: value, done: 0, store: (asset) => (assets[name] = asset) });
    }
  }

  // What is already there is given at once: no loading screen for a single frame
  const missing = files.filter((file) => {
    const asset = loadedAsset(file.url);
    if (asset === undefined) return true;
    file.done = 1;
    file.store(asset);
    return false;
  });

  const total = () => (files.length ? files.reduce((sum, file) => sum + file.done, 0) / files.length : 1);
  const progress = signal(total());
  const failed = signal<string[]>([]);
  const ready = signal(missing.length === 0);

  const load = async () => {
    if (!missing.length) return assets;
    urgent++;
    await Promise.all(
      missing.map(async (file) => {
        try {
          const asset = await loadAsset(file.url, (value) => {
            // The end is only counted once the file is stored
            file.done = Math.min(value, 0.99);
            progress.set(total());
          });
          file.store(asset);
        } catch (error) {
          console.error(`[CanvasEngine] useAssets cannot load "${file.url}"`, error);
          failed.set([...failed(), file.url]);
        }
        file.done = 1;
        progress.set(total());
      }),
    );
    endUrgent();
    ready.set(true);
    return assets;
  };

  return { ready, progress, failed, assets, loaded: load() } as LoadedAssets<T>;
}

let background: Promise<void> = Promise.resolve();

/**
 * Loads files for later, one at a time, without slowing down the ones that the player waits for. `useAssets`, or an element which
 * uses one of these files, then finds it ready.
 *
 * @returns A promise resolved when all of them are done. A file which fails only gives a warning: it will be asked again.
 *
 * @example
 * ```ts
 * // The player is in the forest: the cave is next
 * preloadAssets({ map: 'cave.webp', music: 'cave.mp3' })
 * ```
 */
export function preloadAssets(list: AssetList | string[]): Promise<void> {
  const urls = (Array.isArray(list) ? list : Object.values(list)).flat();
  background = background.then(async () => {
    for (const url of urls) {
      while (urgent) await new Promise<void>((resume) => urgentDone.push(resume));
      if (loadedAsset(url) !== undefined) continue;
      try {
        await loadAsset(url);
      } catch (error) {
        console.warn(`[CanvasEngine] preloadAssets cannot load "${url}"`, error);
      }
    }
  });
  return background;
}
