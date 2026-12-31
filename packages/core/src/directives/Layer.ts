import type { Container } from "pixi.js";
import { Directive, registerDirective } from "../engine/directive";
import type { Element } from "../engine/reactive";
import { joinRenderLayer, leaveRenderLayer } from "../utils/renderLayers";

/** `layer="labels"`: the element is drawn at the place of `<RenderLayer name="labels" />`. */
export class LayerDirective extends Directive {
  private name: string | undefined;
  private rejoin: (() => void) | null = null;

  onInit() {}

  onMount(element: Element<any>) {
    const instance = element.componentInstance as unknown as Container;
    // Pixi forgets the layer of an object taken out of its parent
    this.rejoin = () => {
      if (this.name) joinRenderLayer(element.props.context, this.name, instance);
    };
    instance.on("added", this.rejoin);
    this.setLayer(element.props.layer, element);
  }

  onUpdate(name: any, element: Element<any>) {
    if (this.rejoin) this.setLayer(name, element);
  }

  onDestroy(element: Element<any>) {
    const instance = element.componentInstance as unknown as Container;
    if (this.rejoin) instance.off("added", this.rejoin);
    this.rejoin = null;
    // Still in the scene (exit animation): it stays in its layer, and Pixi detaches it when it leaves
    const layer = instance.parentRenderLayer;
    this.setLayer(undefined, element);
    if (layer && instance.parent) layer.attach(instance);
  }

  private setLayer(name: string | undefined | null, element: Element<any>) {
    const next = name || undefined;
    if (next === this.name) return;
    const instance = element.componentInstance as unknown as Container;
    if (this.name) leaveRenderLayer(element.props.context, this.name, instance);
    this.name = next;
    if (next) joinRenderLayer(element.props.context, next, instance);
  }
}

registerDirective("layer", LayerDirective);
