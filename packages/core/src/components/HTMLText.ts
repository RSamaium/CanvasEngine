import { HTMLText as PixiHTMLText, HTMLTextStyle } from "pixi.js";
import type { Subscription } from "rxjs";
import { createComponent, registerComponent, type Element } from "../engine/reactive";
import { isPercent, toNumeric } from "../utils/functions";
import { DisplayObject } from "./DisplayObject";
import type { DisplayObjectProps, ObjectFit } from "./types/DisplayObject";
import type { SignalOrPrimitive } from "./types";

export interface HTMLTextProps extends DisplayObjectProps {
  /** Text with HTML tags. Escape what a player writes with `escapeHTML`. */
  html?: SignalOrPrimitive<string>;
  /** Shortcut for `style.fill` */
  color?: SignalOrPrimitive<string | number>;
  /** Shortcut for `style.fontSize` */
  size?: SignalOrPrimitive<number>;
  /** Shortcut for `style.fontFamily` */
  fontFamily?: SignalOrPrimitive<string>;
  /** Styles of the tags, your own included: `{ gold: { fill: '#ffd166' } }` for `<gold>50</gold>` */
  tags?: SignalOrPrimitive<Record<string, Partial<HTMLTextStyle>>>;
  style?: SignalOrPrimitive<Partial<HTMLTextStyle>>;
}

const ENTITIES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

/** Makes a text safe inside the `html` of an `HTMLText`: its tags are shown instead of being read. */
export const escapeHTML = (text: unknown) => String(text ?? "").replace(/[&<>"']/g, (letter) => ENTITIES[letter]);

export class CanvasHTMLText extends DisplayObject(PixiHTMLText) {
  defaultLayoutObjectFit: ObjectFit = "none";
  #tick: Subscription | undefined;

  onInit(props: any) {
    super.onInit(props);
    // As in a page: the line breaks of the template are spaces
    this.style.whiteSpace = "normal";
  }

  async onMount(element: Element<any>, index?: number) {
    await super.onMount(element, index);
    this.#tick = element.props.context.tick.observable.subscribe(() => this.#catchUp());
  }

  onUpdate(props: any) {
    super.onUpdate(props);
    const element = this.getElement();
    if (this.destroyed || !element) return;
    const { style, tags } = element.props;
    if (props.style) Object.assign(this.style, style);
    if (props.tags) (this.style as HTMLTextStyle).tagStyles = { ...tags };
    if (props.color !== undefined) this.style.fill = props.color;
    if (props.size !== undefined) this.style.fontSize = Number(toNumeric(props.size));
    if (props.fontFamily !== undefined) this.style.fontFamily = props.fontFamily;
    if (props.html !== undefined) this.text = String(props.html ?? "");
    this.#measure();
  }

  async onDestroy(parent: Element<any>, afterDestroy?: () => void) {
    const isDrawing = this.#isDrawing();
    await super.onDestroy(parent, () => {
      this.#tick?.unsubscribe();
      afterDestroy?.();
    });
    if (isDrawing) this.#keepStyle();
  }

  destroy(options?: any) {
    const isDrawing = this.#isDrawing();
    super.destroy(options);
    if (isDrawing) this.#keepStyle();
  }

  #isDrawing() {
    const drawings = Object.values((this as any)._gpuData ?? {}) as any[];
    return drawings.some((drawing) => drawing?.generatingTexture);
  }

  /** Pixi reads the style of a text once the browser has drawn it, even when it was removed in the meantime. */
  #keepStyle() {
    (this as any)._style ??= new HTMLTextStyle();
  }

  /** The lines are cut at this width: the letters are not stretched. */
  setWidth(width: any) {
    const size = toNumeric(width) as any;
    if (this.parentIsFlex || this.layout) super.setWidth(size);
    else this.setDisplaySize(size, undefined);
    if (!isPercent(size)) this.#wrap(Number(size));
  }

  setHeight(height: any) {
    const size = toNumeric(height) as any;
    if (this.parentIsFlex || this.layout) super.setHeight(size);
    else this.setDisplaySize(undefined, size);
  }

  onLayoutComputed(event: any) {
    super.onLayoutComputed?.(event);
    const { width } = event?.computedLayout ?? {};
    if (isPercent(this.fullProps.width) && width > 0 && this.style.wordWrapWidth !== width) {
      this.#wrap(width);
      this.#measure();
    }
  }

  #wrap(width: number) {
    this.style.wordWrap = true;
    this.style.wordWrapWidth = width;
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

  /** The browser draws the text a little later. Pixi forgets a change which comes in the meantime. */
  #catchUp() {
    const drawings = (this as any)._gpuData;
    for (const id in drawings) {
      const drawing = drawings[id];
      if (!drawing || drawing.generatingTexture || !drawing.currentKey || drawing.currentKey === this.styleKey) continue;
      (this as any)._didTextUpdate = true;
      this.onViewUpdate();
    }
  }
}

registerComponent("HTMLText", CanvasHTMLText);

/**
 * A text with HTML tags: bold, italic, colors and your own tags in the same text.
 *
 * @example
 * ```html
 * <HTMLText html="You win <b>50 coins</b>" width={300} />
 * ```
 */
export function HTMLText(props: HTMLTextProps) {
  return createComponent("HTMLText", props as any);
}
