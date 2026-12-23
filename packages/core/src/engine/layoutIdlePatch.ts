/// <reference lib="es2021.weakref" />
import type { Container } from "pixi.js";
import type { Layout, LayoutSystem } from "@pixi/layout";

const PATCHED = Symbol.for("canvasengine.layoutIdlePatch");
const NO_CHILDREN: Container[] = [];

/**
 * Makes the layout pass cost what the layouts of the scene cost, not what the whole scene costs.
 *
 * Before each render, `@pixi/layout` visits every container twice: to read the size of the elements
 * sized by their content, then to apply the new layouts. A game map has thousands of containers
 * without a layout, and its interface rarely changes.
 *
 * The layouts are listed here instead. Their sizes are read from the list, with the code of
 * `@pixi/layout`, and the scene is only visited when a layout on the screen has something to apply.
 *
 * Must run after `@pixi/layout` is imported, before any layout is created. The debug mode and a
 * throttled layout keep the pass of `@pixi/layout`.
 */
export function installLayoutIdlePatch({ Layout: LayoutClass, LayoutSystem: SystemClass }: {
  Layout: typeof Layout;
  LayoutSystem: typeof LayoutSystem;
}) {
  const layoutProto = LayoutClass.prototype as any;
  const systemProto = SystemClass.prototype as any;
  if (systemProto[PATCHED]) return;
  systemProto[PATCHED] = true;

  // Weak: a container dropped without being destroyed must stay collectable
  const layouts = new Map<object, WeakRef<any>>();
  const collected = new FinalizationRegistry<object>((key) => layouts.delete(key));
  const keys = new WeakMap<object, object>();

  const setStyle = layoutProto.setStyle;
  layoutProto.setStyle = function (style: unknown) {
    if (!keys.has(this)) {
      const key = {};
      keys.set(this, key);
      layouts.set(key, new WeakRef(this));
      collected.register(this, key, this);
    }
    return setStyle.call(this, style);
  };

  const destroy = layoutProto.destroy;
  layoutProto.destroy = function () {
    const key = keys.get(this);
    if (key) {
      layouts.delete(key);
      collected.unregister(this);
    }
    return destroy.call(this);
  };

  const isShown = (container: any, root: unknown) => {
    for (let current = container; current; current = current.parent) {
      if (!current.visible) return false;
      if (current === root) return true;
    }
    return false;
  };

  const isPending = (layout: any) => {
    if (layout._forceUpdate || layout.yoga.hasNewLayout()) return true;
    if (!layout._isDirty) return false;
    // Only a root is calculated: the flag of the others stays set
    const parent = layout.target.parent;
    return !parent?._layout && !parent?.isOverflowContainer;
  };

  const update = systemProto.update;
  // The container given to `_updateSize`, without its children, which are in the list too
  const single: Record<string, unknown> = { destroyed: false, children: NO_CHILDREN };

  systemProto.update = function (root: Container) {
    if (this._debugEnabled || this._throttle !== 0) return update.call(this, root);

    for (const ref of layouts.values()) {
      const layout = ref.deref();
      if (!layout?.target || layout.target.destroyed) continue;
      single._layout = layout;
      single.visible = layout.target.visible;
      this._updateSize(single);
    }
    single._layout = null;

    for (const ref of layouts.values()) {
      const layout = ref.deref();
      if (!layout?.target || layout.target.destroyed) continue;
      if (isPending(layout) && isShown(layout.target, root)) {
        this.updateLayout(root);
        return;
      }
    }
  };
}
