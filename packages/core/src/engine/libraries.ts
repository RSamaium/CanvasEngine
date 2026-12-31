import { trackLoading } from "./devtools";

/**
 * A library downloaded the first time a component needs it.
 * `current` is there once it is loaded: a component then uses it at once, without waiting for a promise.
 */
export interface Library<T> {
  readonly current: T | undefined;
  load(): Promise<T>;
}

export function library<T>(load: () => Promise<T>): Library<T> {
  let current: T | undefined;
  let loading: Promise<T> | undefined;
  return {
    get current() {
      return current;
    },
    load() {
      loading ??= trackLoading(load()).then(
        (loaded) => (current = loaded),
        (error) => {
          // The network may be back at the next call
          loading = undefined;
          throw error;
        }
      );
      return loading;
    },
  };
}

/**
 * Calls `use` with the library: now when it is loaded, later otherwise.
 * Returns a function which gives up, for a component destroyed before that.
 */
export function withLibrary<T>(source: Library<T>, name: string, use: (loaded: T) => void): () => void {
  if (source.current) {
    use(source.current);
    return () => {};
  }
  let wanted = true;
  source.load().then(
    (loaded) => wanted && use(loaded),
    (error) => console.error(`[CanvasEngine] ${name} could not be loaded`, error)
  );
  return () => {
    wanted = false;
  };
}

export const howler = library(() => import("howler").then((module) => ({ Howl: module.Howl ?? (module as any).default.Howl })));
export const pretext = library(() => import("@chenglou/pretext"));
export const joypad = library(() => import("joypad.js").then(() => (window as any).joypad));
