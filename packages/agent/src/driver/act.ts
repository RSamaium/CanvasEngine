import type { Inspector } from "./inspect";
import { resolveKey } from "./keys";

export interface Point {
  x: number;
  y: number;
}

/** A selector, or a point of the canvas in pixels. */
export type Target = string | Point;

const MOUSE = { pointerId: 1, pointerType: "mouse", isPrimary: true, width: 1, height: 1 };

/** Sends the events a player would send, through the same listeners. */
export class Actor {
  private pointer: Point | null = null;

  constructor(private getApp: () => any, private inspector: Inspector) {}

  key(name: string, type: "keydown" | "keyup") {
    const { key, code, keyCode } = resolveKey(name);
    const event = new KeyboardEvent(type, { key, code, keyCode, which: keyCode, bubbles: true, cancelable: true } as any);
    // Some browsers ignore keyCode in the options, and the controls read it
    if (event.keyCode !== keyCode) Object.defineProperty(event, "keyCode", { get: () => keyCode });
    (document.activeElement ?? document.body).dispatchEvent(event);
  }

  /** Writes in a DOM field, the one of the target or the focused one. */
  type(text: string, target?: string) {
    const field: any = target ? this.domElement(target) : document.activeElement;
    if (!field || !("value" in field)) {
      throw new Error("No text field to type in: give the selector of an input, for example css=input.");
    }
    field.focus();
    // The setter of the prototype, so that wrappers set on the instance still see the event
    const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), "value")?.set;
    if (setter) setter.call(field, text);
    else field.value = text;
    field.dispatchEvent(new Event("input", { bubbles: true }));
    field.dispatchEvent(new Event("change", { bubbles: true }));
  }

  /** Middle of the target on the canvas. */
  point(target: Target): Point {
    if (typeof target !== "string") return target;
    if (target.startsWith("css=")) {
      const rect = this.domElement(target).getBoundingClientRect();
      return this.toCanvas({ x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 });
    }
    const node = this.inspector.findOne(target);
    const info = this.inspector.info(node);
    if (!info.visible) throw new Error(`${this.inspector.label(node)} is hidden: a player could not reach it.`);
    // Only the part inside the canvas can be reached
    const { width, height } = this.inspector.screen;
    const left = Math.max(info.box.x, 0);
    const top = Math.max(info.box.y, 0);
    const right = Math.min(info.box.x + info.box.width, width);
    const bottom = Math.min(info.box.y + info.box.height, height);
    if (!(right > left && bottom > top)) {
      throw new Error(`${this.inspector.label(node)} is outside the canvas or has no size: a player could not reach it.`);
    }
    return { x: (left + right) / 2, y: (top + bottom) / 2 };
  }

  move(point: Point, pressed = false) {
    this.dispatch("pointermove", point, pressed ? 1 : 0, -1);
    this.pointer = point;
  }

  down(point: Point, button = 0) {
    if (this.pointer?.x !== point.x || this.pointer?.y !== point.y) this.move(point);
    this.dispatch("pointerdown", point, button === 2 ? 2 : 1, button);
  }

  up(point: Point, button = 0) {
    const target = this.dispatch("pointerup", point, 0, button);
    // Pixi makes its clicks from pointer events; HTML elements need a real one
    if (button === 0 && target !== this.getApp().canvas) (target as HTMLElement).click?.();
    this.pointer = point;
  }

  wheel(point: Point, deltaY: number) {
    const client = this.toClient(point);
    const target = document.elementFromPoint(client.x, client.y) ?? this.getApp().canvas;
    target.dispatchEvent(new WheelEvent("wheel", { deltaY, clientX: client.x, clientY: client.y, bubbles: true, cancelable: true }));
  }

  /** Name of the element that receives a click at this point, or `null`. */
  hit(point: Point): string | null {
    const client = this.toClient(point);
    const { canvas, renderer, stage } = this.getApp();
    const top = document.elementFromPoint?.(client.x, client.y);
    if (top && top !== canvas) {
      return `<${top.tagName.toLowerCase()}${top.id ? ` id="${top.id}"` : ""}>`;
    }
    const boundary = renderer.events?.rootBoundary;
    // Pixi sets it on the first event, which may not have come yet
    if (boundary) boundary.rootTarget = stage;
    let node = boundary?.hitTest(point.x, point.y);
    while (node && !node.getElement?.()) node = node.parent;
    return node ? this.inspector.label(node) : null;
  }

  private domElement(selector: string): Element {
    const css = selector.replace(/^css=/, "");
    const element = document.querySelector(css);
    if (!element) throw new Error(`No HTML element matches "${css}".`);
    return element;
  }

  private dispatch(type: string, point: Point, buttons: number, button: number): Element {
    const { canvas } = this.getApp();
    const client = this.toClient(point);
    const target = document.elementFromPoint?.(client.x, client.y) ?? canvas;
    target.dispatchEvent(new PointerEvent(type, {
      ...MOUSE,
      buttons,
      button,
      clientX: client.x,
      clientY: client.y,
      bubbles: true,
      cancelable: true,
      composed: true,
    }));
    return target;
  }

  /** The canvas may be stretched by CSS, so its pixels are not those of the page. */
  private toClient(point: Point): Point {
    const app = this.getApp();
    const rect = app.canvas.getBoundingClientRect();
    return {
      x: rect.x + point.x * (rect.width / app.screen.width || 1),
      y: rect.y + point.y * (rect.height / app.screen.height || 1),
    };
  }

  private toCanvas(client: Point): Point {
    const app = this.getApp();
    const rect = app.canvas.getBoundingClientRect();
    return {
      x: (client.x - rect.x) / (rect.width / app.screen.width || 1),
      y: (client.y - rect.y) / (rect.height / app.screen.height || 1),
    };
  }
}
