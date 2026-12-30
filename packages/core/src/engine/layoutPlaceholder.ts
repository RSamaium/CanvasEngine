import type { Container } from "pixi.js";

/** What a container asked before the library was there. */
class PendingLayout {
  readonly style: Record<string, unknown> = {};
  isNeeded = false;

  forceUpdate() {}
}

export const pending = new Map<any, PendingLayout>();

/** Called at each request. In its own file, as the library itself imports this one. */
let request = () => {};
export const onLayoutRequest = (callback: () => void) => {
  request = callback;
};

/** Hides a container until it has its place, without changing its `visible` or `renderable`. */
export const hide = (container: Container, hidden: boolean) => {
  if (!container.destroyed) container.culled = hidden;
};

/** Takes the place of the `layout` property of `@pixi/layout` until it is loaded: a first use loads it. */
export const placeholder: PropertyDescriptor & ThisType<any> = {
  configurable: true,
  get() {
    return pending.get(this) ?? null;
  },
  set(value: any) {
    if (!value) {
      if (pending.get(this)?.isNeeded) hide(this, false);
      pending.delete(this);
      return;
    }
    let layout = pending.get(this);
    if (!layout) {
      pending.set(this, (layout = new PendingLayout()));
      this.once("destroyed", () => pending.delete(this));
    }
    if (value !== true) Object.assign(layout.style, value);
    // An element of CanvasEngine knows when it has the same place without the library
    if (this.needsLayoutLibrary?.() === false) return;
    if (!layout.isNeeded) {
      layout.isNeeded = true;
      hide(this, true);
    }
    request();
  },
};

/** Before a frame: an element scaled or turned without its props has another place with the library, see `needsLayoutLibrary`. */
export function requestTransformedLayouts(): void {
  for (const [container, layout] of pending) {
    if (layout.isNeeded || container.destroyed) continue;
    const { scale, skew, pivot } = container;
    if (scale.x !== 1 || scale.y !== 1 || container.rotation || skew.x || skew.y || pivot.x || pivot.y) {
      layout.isNeeded = true;
      request();
    }
  }
}
