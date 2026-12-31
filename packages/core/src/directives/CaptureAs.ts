import { Directive, registerDirective } from "../engine/directive";
import type { Element } from "../engine/reactive";
import { addCaptureSource, removeCaptureSource } from "../utils/capture";

/** `captureAs="world"`: `<Capture of="world" />` and `captureImage('world')` can take the picture of this element. */
export class CaptureAs extends Directive {
  private name: string | undefined;
  private mounted = false;

  onInit() {}

  onMount(element: Element<any>) {
    this.mounted = true;
    this.setName(element.props.captureAs, element);
  }

  onUpdate(name: any, element: Element<any>) {
    if (this.mounted) this.setName(name, element);
  }

  onDestroy(element: Element<any>) {
    this.setName(undefined, element);
    this.mounted = false;
  }

  private setName(name: string | undefined | null, element: Element<any>) {
    const next = name || undefined;
    if (next === this.name) return;
    if (this.name) removeCaptureSource(this.name, element.componentInstance);
    this.name = next;
    if (next) addCaptureSource(next, { instance: element.componentInstance, context: element.props.context });
  }
}

registerDirective("captureAs", CaptureAs);
