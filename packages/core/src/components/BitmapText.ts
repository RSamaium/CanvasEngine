import { Assets, BitmapText as PixiBitmapText, type TextStyle } from "pixi.js";
import { createComponent, registerComponent } from "../engine/reactive";
import { DisplayObject } from "./DisplayObject";
import type { DisplayObjectProps, ObjectFit } from "./types/DisplayObject";
import type { SignalOrPrimitive } from "./types";

export interface BitmapTextProps extends DisplayObjectProps {
  /** Text to display. Changing it is cheap: only the letters are laid out again. */
  text?: SignalOrPrimitive<string | number>;
  /** Shortcut for `style.fill` */
  color?: SignalOrPrimitive<string | number>;
  /** Shortcut for `style.fontSize` */
  size?: SignalOrPrimitive<string | number>;
  /** Shortcut for `style.fontFamily`. Any font of the page, drawn once in a texture. */
  fontFamily?: SignalOrPrimitive<string>;
  /** Path of a bitmap font file (`.fnt` or `.xml`), used instead of `fontFamily` */
  font?: SignalOrPrimitive<string>;
  style?: SignalOrPrimitive<Partial<TextStyle>>;
}

export class CanvasBitmapText extends DisplayObject(PixiBitmapText) {
  defaultLayoutObjectFit: ObjectFit = "none";
  #font: string | undefined;

  onUpdate(props: any) {
    super.onUpdate(props);
    if (this.destroyed) return;

    if (props.style) Object.assign(this.style, props.style);
    if (props.text !== undefined) this.text = `${props.text ?? ""}`;
    if (props.color !== undefined) this.style.fill = props.color;
    if (props.size !== undefined) this.style.fontSize = props.size;
    if (props.fontFamily && !this.fullProps.font) this.style.fontFamily = props.fontFamily;
    if (props.font !== undefined && props.font !== this.#font) this.#loadFont(props.font);
    this.#measure();
  }

  async #loadFont(font: string | undefined) {
    this.#font = font;
    if (!font) return;
    // The letters do not exist yet: another font would be shown for a moment
    this.renderable = false;
    try {
      const loaded = await Assets.load(font);
      // The font changed, or the text was removed, while it was loading
      if (this.destroyed || this.#font !== font) return;
      this.style.fontFamily = loaded.fontFamily;
      this.#measure();
    } catch (error) {
      console.error(`[CanvasEngine] BitmapText cannot load the font "${font}"`, error);
    }
    if (!this.destroyed && this.#font === font) this.renderable = true;
  }

  /** Gives the size of the text to the layout, unless the props set it. */
  #measure() {
    if (this.fullProps.width !== undefined && this.fullProps.height !== undefined) return;
    const { width, height } = this.getLocalBounds();
    const layout: { width?: number; height?: number } = {};
    if (this.fullProps.width === undefined) {
      layout.width = width;
      this.setDisplaySize(width, undefined);
    }
    if (this.fullProps.height === undefined) {
      layout.height = height;
      this.setDisplaySize(undefined, height);
    }
    if (this.parentIsFlex) (this as any).layout = layout;
  }
}

registerComponent("BitmapText", CanvasBitmapText);

/**
 * A text made of letters drawn once in a texture. It costs much less than `Text` when it changes often: damage numbers, scores,
 * timers.
 *
 * @example
 * ```html
 * <BitmapText text={score} size={24} color="#ffd166" fontFamily="Arial" />
 * ```
 */
export function BitmapText(props: BitmapTextProps) {
  return createComponent("BitmapText", props);
}
