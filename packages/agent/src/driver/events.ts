import type { Point } from "./inspect";
import { isDisabled, toPage } from "./page";

/** What tells the mouse and the fingers apart in an event. */
export interface PointerKind {
  pointerId: number;
  pointerType: "mouse" | "touch";
  isPrimary: boolean;
}

const MOUSE: PointerKind = { pointerId: 1, pointerType: "mouse", isPrimary: true };
const FOCUSABLE = "input, select, textarea, button, a[href], [tabindex], [contenteditable]";

/** Sends to the page the events of a browser, in the same order. */
export class PageEvents {
  constructor(private getApp: () => any) {}

  /** What is under a point: the canvas, or the HTML placed over it. */
  at(point: Point): Element {
    const { x, y } = toPage(this.getApp(), point);
    return document.elementFromPoint?.(x, y) ?? this.getApp().canvas;
  }

  /** @returns `false` when a listener prevented the event. */
  send(target: Element, type: string, point: Point, options: MouseEventInit = {}, pointer = MOUSE): boolean {
    const { x: clientX, y: clientY } = toPage(this.getApp(), point);
    const init = { clientX, clientY, bubbles: true, cancelable: true, composed: true, ...options };
    return target.dispatchEvent(/^(pointer|click|auxclick|contextmenu)/.test(type)
      ? new PointerEvent(type, { ...pointer, width: 1, height: 1, ...init })
      : new MouseEvent(type, init));
  }

  /** The pointer goes from an element to another one. `null` when it was not on the page, or leaves it. */
  cross(from: Element | null, to: Element | null, point: Point, buttons: number, pointer = MOUSE) {
    if (from === to) return;
    const kinds = pointer.pointerType === "mouse" ? ["pointer", "mouse"] : ["pointer"];
    if (from?.isConnected) {
      const options = { buttons, relatedTarget: to };
      const left = parentsUntil(from, to);
      for (const kind of kinds) {
        this.send(from, `${kind}out`, point, options, pointer);
        for (const element of left) this.send(element, `${kind}leave`, point, { ...options, bubbles: false }, pointer);
      }
    }
    if (to) {
      const options = { buttons, relatedTarget: from };
      const entered = parentsUntil(to, from).reverse();
      for (const kind of kinds) {
        this.send(to, `${kind}over`, point, options, pointer);
        for (const element of entered) this.send(element, `${kind}enter`, point, { ...options, bubbles: false }, pointer);
      }
    }
  }

  /** The button of the mouse goes down: a field gets the focus, and anything else takes it away. */
  mouseDown(target: Element, point: Point, options: MouseEventInit) {
    if (isDisabled(target) || !this.send(target, "mousedown", point, options)) return;
    const field = target.closest<HTMLElement>(FOCUSABLE);
    if (field) field.focus();
    else (document.activeElement as HTMLElement | null)?.blur?.();
  }

  /** Pixi makes its clicks from pointer events; HTML elements need a real one. */
  click(target: Element, point: Point, pointer = MOUSE) {
    if (target !== this.getApp().canvas) this.send(target, "click", point, { detail: 1 }, pointer);
  }
}

/** The element and its parents, up to the first one that contains the other element. */
function parentsUntil(element: Element, other: Element | null): Element[] {
  const parents: Element[] = [];
  for (let current: Element | null = element; current && !current.contains(other); current = current.parentElement) parents.push(current);
  return parents;
}
