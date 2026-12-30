import { Container as PixiContainer, type CacheAsTextureOptions, type ContainerChild } from "pixi.js";
import { createComponent, registerComponent } from "../engine/reactive";
import { DisplayObject } from "./DisplayObject";
import { ComponentFunction } from "../engine/signal";
import { DisplayObjectProps } from "./types/DisplayObject";
import { setObservablePoint } from "../engine/utils";
import { isPercent } from "../utils/functions";
import { TextureCache } from "../utils/textureCache";
import type { SignalOrPrimitive } from "./types";

export interface ContainerProps extends DisplayObjectProps {
  sortableChildren?: boolean;
  /**
   * Draws the content once in a texture, then shows this texture. It is drawn again when something changes inside.
   * Give an object to choose the `resolution`, `antialias` or `scaleMode` of the texture.
   */
  cacheAsTexture?: SignalOrPrimitive<boolean | CacheAsTextureOptions>;
  /**
   * With `cacheAsTexture`: the texture is only drawn again when this value changes, whatever moves inside.
   */
  cacheKey?: SignalOrPrimitive<unknown>;
  /**
   * Native PixiJS display objects to add to this container when it mounts.
   *
   * This is an escape hatch for rendering PixiJS objects directly inside the
   * CanvasEngine scene graph. CanvasEngine does not manage these children's
   * props or lifecycle; destroy or update them manually when needed.
   */
  pixiChildren?: ContainerChild[];
}

export class CanvasContainer extends DisplayObject(PixiContainer) {
  isCustomAnchor = true;
  #cache: TextureCache | null = null;

  onUpdate(props) {
    if (props.anchor) {
      setObservablePoint(this._anchorPoints, props.anchor);
      props.pivot = [
        this.getWidth() * this._anchorPoints.x,
        this.getHeight() * this._anchorPoints.y
      ]
    }
    super.onUpdate(props);
    if (props.sortableChildren != undefined) {
      this.sortableChildren = props.sortableChildren;
    }
    if ("cacheAsTexture" in props || "cacheKey" in props) this.#updateCache();
  }

  #updateCache() {
    const element = this.getElement();
    if (!element || this.destroyed) return;
    // `props` only has what changed: the options are read as a whole
    const { cacheAsTexture, cacheKey, context } = element.props;
    if (!cacheAsTexture && !this.#cache) return;
    this.#cache ??= new TextureCache(this as unknown as PixiContainer, context?.globalLoader);
    this.#cache.update(cacheAsTexture, cacheKey);
  }

  async onDestroy(parent, afterDestroy?: () => void) {
    await super.onDestroy(parent, () => {
      this.#cache?.destroy();
      afterDestroy?.();
    });
  }

  async onMount(args) {
    await super.onMount(args);
    const { componentInstance, props } = args;
    const { pixiChildren } = props;
    if (pixiChildren) {
      pixiChildren.forEach((child) => {
        componentInstance.addChild(child);
      });
    }

    // Listen to layout events to update displayWidth and displayHeight with computed values
    const isWidthPercentage = isPercent(props.width);
    const isHeightPercentage = isPercent(props.height);

    if (isWidthPercentage || isHeightPercentage) {
      this.on('layout', (event) => {
        const layoutBox = event.computedLayout;
        this.setDisplaySize(
          isWidthPercentage ? layoutBox.width : undefined,
          isHeightPercentage ? layoutBox.height : undefined,
        );
      });
    }
  }
}

export interface CanvasContainer extends DisplayObjectProps {}

registerComponent("Container", CanvasContainer);

export const Container: ComponentFunction<ContainerProps> = (props) => {
  // Ensure component is registered (useful in tests if module cache differs)
  registerComponent("Container", CanvasContainer);
  return createComponent("Container", props);
};
