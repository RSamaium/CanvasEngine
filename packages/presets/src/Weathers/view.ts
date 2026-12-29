import { createComponent, DisplayObject, effect as watchEffect, mount, registerComponent, signal } from "canvasengine";
import { Container as PixiContainer } from "pixi.js";

/** The root of the weather. It covers the view: the layout of its parent does not put it next to the other children. */
class WeatherRoot extends DisplayObject(PixiContainer) {
  disableLayout = true;
}

registerComponent("WeatherRoot", WeatherRoot);

export const Root = (props: any) => createComponent("WeatherRoot", props);

/**
 * The part of the world on the screen: the one shown by the `Viewport` around the component, or the canvas.
 * Call `update()` at each tick to follow the camera. Must be called during the setup of a component.
 */
export function useVisibleArea() {
  const width = signal(1000);
  const height = signal(1000);
  const x = signal(0);
  const y = signal(0);
  let viewport: any;
  let scene: any;

  const update = () => {
    const bounds = viewport?.getVisibleBounds?.();
    if (!bounds || !(bounds.width > 0) || !(bounds.height > 0)) return;
    if (bounds.width !== width()) width.set(bounds.width);
    if (bounds.height !== height()) height.set(bounds.height);
    if (bounds.x !== x()) x.set(bounds.x);
    if (bounds.y !== y()) y.set(bounds.y);
  };

  mount((element: any) => {
    const context = element.props.context;
    let parent = element.parent;
    while (parent && parent.tag !== "Viewport") parent = parent.parent;
    viewport = parent ? context?.viewport : undefined;
    scene = viewport ?? element.parent?.componentInstance;
    update();
    if (!context?.canvasSize) return;
    watchEffect(() => {
      const size = context.canvasSize();
      if (viewport?.getVisibleBounds || !(size?.width > 0) || !(size?.height > 0)) return;
      width.set(size.width);
      height.set(size.height);
      x.set(0);
      y.set(0);
    });
  });

  return {
    width,
    height,
    x,
    y,
    update,
    /** What is drawn around the component: the viewport, or its parent. */
    scene: () => scene,
  };
}

export type VisibleArea = ReturnType<typeof useVisibleArea>;
