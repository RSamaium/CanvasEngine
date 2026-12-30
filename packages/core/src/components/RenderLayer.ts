import { Container as PixiContainer, RenderLayer as PixiRenderLayer } from "pixi.js";
import { createComponent, registerComponent, type Element } from "../engine/reactive";
import { closeRenderLayer, openRenderLayer } from "../utils/renderLayers";
import { DisplayObject } from "./DisplayObject";
import type { SignalOrPrimitive } from "./types";

export interface RenderLayerProps {
  /** Name used by the `layer` prop of the elements to draw here */
  name: SignalOrPrimitive<string>;
  /** Sorts the elements of the layer by `zIndex`. By default, they are drawn in the order in which they came. */
  sortableChildren?: SignalOrPrimitive<boolean>;
  /** Hides everything in the layer when it is false */
  visible?: SignalOrPrimitive<boolean>;
  /** Place of the layer among its siblings, when their parent sorts them */
  zIndex?: SignalOrPrimitive<number>;
}

export class CanvasRenderLayer extends DisplayObject(PixiContainer) {
  disableLayout = true;
  #layer = new PixiRenderLayer();
  #name: string | undefined;
  #context: object | null = null;
  #warned = false;

  async onMount(element: Element<any>, index?: number) {
    this.addChild(this.#layer);
    this.#context = element.props.context;
    this.onRender = () => this.#checkCamera();
    await super.onMount(element, index);
  }

  onUpdate(props: any) {
    super.onUpdate(props);
    if (this.destroyed) return;
    if (props.sortableChildren !== undefined) this.#layer.sortableChildren = props.sortableChildren;
    if (props.name !== undefined && this.#context && props.name !== this.#name) {
      this.#close();
      if (openRenderLayer(this.#context, props.name, this.#layer)) this.#name = props.name;
      else console.warn(`[CanvasEngine] Two RenderLayer have the name "${props.name}": the second one stays empty.`);
    }
  }

  async onDestroy(parent: Element<any>, afterDestroy?: () => void) {
    await super.onDestroy(parent, () => {
      this.#close();
      this.onRender = null;
      afterDestroy?.();
    });
    this.#layer.destroy();
  }

  #close() {
    if (this.#name !== undefined && this.#context) closeRenderLayer(this.#context, this.#name, this.#layer);
    this.#name = undefined;
  }

  /** The objects of a layer are drawn with its camera: they must have the same one. */
  #checkCamera() {
    if (this.#warned) return;
    const group = this.#layer.parentRenderGroup;
    if (this.#layer.renderLayerChildren.every((child) => child.parentRenderGroup === group)) return;
    this.#warned = true;
    console.warn(
      `[CanvasEngine] RenderLayer "${this.#name}": some of its elements are not in the same Viewport (or cached container) as the layer. They will be drawn at the wrong place.`,
    );
  }
}

registerComponent("RenderLayer", CanvasRenderLayer);

/**
 * The place where the elements with the prop `layer` are drawn. They keep their parent: position, scale, opacity and events.
 *
 * @example
 * ```html
 * <Viewport>
 *   <Container x={hero.x} y={hero.y}>
 *     <Sprite image="hero.png" />
 *     <Text text="Alex" layer="labels" />
 *   </Container>
 *   <Sprite image="roof.png" />
 *   <RenderLayer name="labels" />
 * </Viewport>
 * ```
 */
export function RenderLayer(props: RenderLayerProps) {
  return createComponent("RenderLayer", props);
}
