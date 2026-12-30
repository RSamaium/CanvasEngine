import { Container, type Renderer } from "pixi.js";
import { installLayoutIdlePatch } from "./layoutIdlePatch";
import { installLayoutVisibilityPatch } from "./layoutVisibilityPatch";
import { hide, onLayoutRequest, pending, placeholder } from "./layoutPlaceholder";
import { library } from "./libraries";
import { ensureYoga } from "./yoga";

type LayoutOptions = { throttle?: number; [name: string]: unknown };
type LayoutLibrary = typeof import("@pixi/layout");

const proto = Container.prototype;
/** The renderers created without the layout system, to complete when the library arrives */
const renderers = new Map<Renderer, LayoutOptions>();
let current: LayoutLibrary | undefined;

/** The layout system of a renderer created before the library. */
async function addLayoutSystem(renderer: any, options: LayoutOptions) {
  if (renderer.layout || !current) return;
  // As PixiJS does for its own systems, but ready first: the renderer may draw during `init`
  const system = new current.LayoutSystem();
  await system.init({ layout: options } as any);
  if (renderer.destroyed || renderer.layout) return;
  renderer.layout = system;
  renderer._systemsHash.layout = system;
  for (const name in renderer.runners) renderer.runners[name].add(system);
}

const layoutLibrary = library(async () => {
  const { library: loaded, real } = await import("./layoutLibrary");
  await ensureYoga();
  current = loaded;
  installLayoutIdlePatch(loaded);
  for (const [renderer, options] of renderers) await addLayoutSystem(renderer, options);
  renderers.clear();

  // Nothing can wait from here: no container may ask for a layout in the middle
  Object.defineProperty(proto, "layout", real);
  installLayoutVisibilityPatch();
  const waiting = [...pending];
  pending.clear();
  for (const [container, { style, isNeeded }] of waiting) {
    if (container.destroyed) continue;
    container.layout = style;
    if (isNeeded) hide(container, false);
  }
  return loaded;
});

let loading: Promise<void> | undefined;

function startLoading() {
  loading ??= layoutLibrary.load().then(
    () => {},
    (error) => {
      console.error("[CanvasEngine] The layout library could not be loaded", error);
      // Shown without layout rather than not shown. The next layout tries again
      for (const [container, { isNeeded }] of pending) if (isNeeded) hide(container, false);
      loading = undefined;
    }
  );
  return loading;
}

/** Loads the layout library now. */
export async function loadLayout(): Promise<void> {
  await layoutLibrary.load();
}

/** Loads the layout library when a container asks for a layout for the first time. */
export async function loadLayoutWhenNeeded(): Promise<void> {
  if (layoutLibrary.current) return;
  const accessor = Object.getOwnPropertyDescriptor(proto, "layout");
  // The game has imported `@pixi/layout` itself
  if (accessor && accessor.set !== placeholder.set) return loadLayout();
  onLayoutRequest(startLoading);
  Object.defineProperty(proto, "layout", placeholder);
}

/** Gives the layout system to a renderer, now or when the library arrives. */
export async function registerRenderer(renderer: Renderer, options: LayoutOptions): Promise<void> {
  if (current) return addLayoutSystem(renderer, options);
  renderers.set(renderer, options);
  renderer.runners.destroy.add({ destroy: () => renderers.delete(renderer) });
}

/** Resolves when the layouts asked so far are applied. */
export const layoutsReady = (): Promise<void> => loading ?? Promise.resolve();
