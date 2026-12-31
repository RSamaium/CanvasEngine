import type { Application } from "pixi.js";
import type { Element } from "./reactive";

/** A canvas on the page, with the Pixi application that renders it. */
export interface MountedCanvas {
  /** The `Canvas` element. Its `componentInstance` is the Pixi stage. */
  element: Element<any>;
  app: Application;
}

interface CanvasRegistry {
  canvases: Set<MountedCanvas>;
  listeners: Set<(canvas: MountedCanvas) => void>;
  /** Libraries of the engine being downloaded. Until they arrive, some elements are not drawn. */
  loading?: number;
}

/**
 * The registry lives on `globalThis` under a shared symbol, so that a tool
 * loaded before the engine, or without importing it, reads the same one.
 */
const REGISTRY_KEY = Symbol.for("canvasengine.canvases");

const getRegistry = (): CanvasRegistry =>
  ((globalThis as any)[REGISTRY_KEY] ??= { canvases: new Set(), listeners: new Set() });

/**
 * Returns the canvases currently mounted on the page, oldest first.
 *
 * @example
 * ```ts
 * const [{ app, element }] = getMountedCanvases()
 * app.stage === element.componentInstance // true
 * ```
 */
export const getMountedCanvases = (): MountedCanvas[] => [...getRegistry().canvases];

/**
 * Calls a function each time a canvas is mounted, before its first frame.
 *
 * @param listener - Receives the mounted canvas.
 * @returns A function that stops listening.
 *
 * @example
 * ```ts
 * const stop = onCanvasMount(({ app }) => console.log(app.screen.width))
 * ```
 */
export const onCanvasMount = (listener: (canvas: MountedCanvas) => void): (() => void) => {
  const { listeners } = getRegistry();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** Tells the tools that a library is being downloaded, so that they do not play or draw the game without it. */
export const trackLoading = <T>(download: Promise<T>): Promise<T> => {
  const registry = getRegistry();
  registry.loading = (registry.loading ?? 0) + 1;
  return download.finally(() => {
    registry.loading!--;
  });
};

/** Records a canvas as mounted and returns what forgets it. */
export const registerMountedCanvas = (canvas: MountedCanvas): (() => void) => {
  const { canvases, listeners } = getRegistry();
  canvases.add(canvas);
  listeners.forEach((listener) => listener(canvas));
  return () => {
    canvases.delete(canvas);
  };
};
