import { parseSelector, type Inspector, type Point } from "./inspect";
import { resolveKey } from "./keys";
import { htmlOf, htmlWithText, isDisabled, toCanvas, toPage } from "./page";

/** A selector, or a point of the canvas in pixels. */
export type Target = string | Point;

/** Where to put the pointer, and what must receive it. Nothing is expected at a given point of the canvas. */
export interface Aim {
  point: Point;
  label?: string;
  node?: any;
  html?: Element;
}

/** What is under the pointer. */
export interface Hit {
  /** `null` when nothing reacts. */
  label: string | null;
  node?: any;
  html?: Element;
}

const FOCUSABLE = "input, select, textarea, button, a[href], [tabindex], [contenteditable]";
const MOUSE = { pointerId: 1, pointerType: "mouse", isPrimary: true, width: 1, height: 1 };

/** Sends the events a player would send, through the same listeners. */
export class Actor {
  private pointer: Point | null = null;
  /** Under the pointer at its last move, and when its button went down. */
  private hovered: Element | null = null;
  private pressed: Element | null = null;
  private hasMouseEvents = true;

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

  /** Finds the middle of the target, or tells why a player could not reach it. */
  aim(target: Target): Aim {
    if (typeof target !== "string") return { point: target };
    if (target.startsWith("css=")) return this.aimHtml(this.domElement(target), target);

    const node = this.inspector.findOne(target);
    const info = this.inspector.info(node);
    const label = this.inspector.label(node);
    if (!info.visible) throw new Error(`${label} is hidden: a player could not reach it.`);
    const html = htmlOf(node);
    if (html) {
      const { text } = parseSelector(target);
      const matches = text === undefined ? [html] : htmlWithText(html, text);
      if (matches.length > 1) {
        throw new Error(`"${target}" matches ${matches.length} HTML elements of ${label}. Choose one with css=, for example css=button.`);
      }
      return this.aimHtml(matches[0], label);
    }
    // Only the part inside the canvas can be reached
    const { width, height } = this.inspector.screen;
    const { box } = info;
    const point = middle(box.x, box.y, box.x + box.width, box.y + box.height, width, height);
    if (!point) throw new Error(`${label} is outside the canvas or has no size: a player could not reach it.`);
    return { point, node, label };
  }

  private aimHtml(html: Element, label: string): Aim {
    const { left, top, right, bottom } = html.getBoundingClientRect();
    const point = middle(left, top, right, bottom, window.innerWidth, window.innerHeight);
    if (!point) throw new Error(`${label} is hidden or outside the page: a player could not reach it.`);
    return { point: toCanvas(this.getApp(), point), html, label };
  }

  move(point: Point, pressed = false) {
    const target = this.at(point);
    const buttons = pressed ? 1 : 0;
    this.send(target, "pointermove", point, { buttons, button: -1 });
    this.hover(target, point, buttons);
    if (!isDisabled(target)) this.send(target, "mousemove", point, { buttons });
    this.pointer = point;
  }

  down(point: Point, button = 0) {
    if (this.pointer?.x !== point.x || this.pointer?.y !== point.y) this.move(point);
    const target = this.at(point);
    const options = { buttons: button === 2 ? 2 : 1, button };
    this.pressed = target;
    // As in a browser, a listener which prevents this event cancels those of the mouse
    this.hasMouseEvents = this.send(target, "pointerdown", point, options);
    if (!this.hasMouseEvents || isDisabled(target) || !this.send(target, "mousedown", point, options)) return;
    const field = target.closest<HTMLElement>(FOCUSABLE);
    if (field) field.focus();
    else (document.activeElement as HTMLElement | null)?.blur?.();
  }

  up(point: Point, button = 0) {
    const target = this.at(point);
    const options = { buttons: 0, button };
    this.send(target, "pointerup", point, options);
    this.pointer = point;
    if (isDisabled(target)) return;
    if (this.hasMouseEvents) this.send(target, "mouseup", point, options);
    // Pixi makes its clicks from pointer events; HTML elements need a real one
    if (button === 0 && target !== this.getApp().canvas && target === this.pressed) this.send(target, "click", point, options);
  }

  wheel(point: Point, deltaY: number) {
    const { x: clientX, y: clientY } = toPage(this.getApp(), point);
    this.at(point).dispatchEvent(new WheelEvent("wheel", { deltaY, clientX, clientY, bubbles: true, cancelable: true }));
  }

  /** The element that receives a click at this point. */
  hit(point: Point): Hit {
    const { canvas, renderer, stage } = this.getApp();
    const top = this.at(point);
    if (top !== canvas) {
      return { label: `<${top.tagName.toLowerCase()}${top.id ? ` id="${top.id}"` : ""}>`, html: top };
    }
    const boundary = renderer.events?.rootBoundary;
    // Pixi sets it on the first event, which may not have come yet
    if (boundary) boundary.rootTarget = stage;
    let node = boundary?.hitTest(point.x, point.y);
    while (node && !node.getElement?.()) node = node.parent;
    return node ? { label: this.inspector.label(node), node } : { label: null };
  }

  /** The canvas, or the HTML placed over it. */
  private at(point: Point): Element {
    const { x, y } = toPage(this.getApp(), point);
    return document.elementFromPoint?.(x, y) ?? this.getApp().canvas;
  }

  /** Tells the HTML elements that the mouse leaves them, or comes over them. */
  private hover(target: Element, point: Point, buttons: number) {
    const previous = this.hovered;
    if (previous === target) return;
    this.hovered = target;
    if (previous?.isConnected) {
      this.send(previous, "mouseout", point, { buttons, relatedTarget: target });
      for (const element of parentsUntil(previous, target)) {
        this.send(element, "mouseleave", point, { buttons, relatedTarget: target, bubbles: false });
      }
    }
    this.send(target, "mouseover", point, { buttons, relatedTarget: previous });
    for (const element of parentsUntil(target, previous).reverse()) {
      this.send(element, "mouseenter", point, { buttons, relatedTarget: previous, bubbles: false });
    }
  }

  private domElement(selector: string): Element {
    const css = selector.replace(/^css=/, "");
    const element = document.querySelector(css);
    if (!element) throw new Error(`No HTML element matches "${css}".`);
    return element;
  }

  /** @returns `false` when a listener prevented the event. */
  private send(target: Element, type: string, point: Point, options: MouseEventInit): boolean {
    const { x: clientX, y: clientY } = toPage(this.getApp(), point);
    const init = { clientX, clientY, bubbles: true, cancelable: true, composed: true, ...options };
    return target.dispatchEvent(type.startsWith("pointer")
      ? new PointerEvent(type, { ...MOUSE, ...init })
      : new MouseEvent(type, init));
  }
}

/** Middle of the part of a rectangle which is inside a view, or `null` when there is none. */
function middle(left: number, top: number, right: number, bottom: number, width: number, height: number): Point | null {
  const [x1, y1, x2, y2] = [Math.max(left, 0), Math.max(top, 0), Math.min(right, width), Math.min(bottom, height)];
  return x2 > x1 && y2 > y1 ? { x: (x1 + x2) / 2, y: (y1 + y2) / 2 } : null;
}

/** The element and its parents, up to the first one that contains the other element. */
function parentsUntil(element: Element, other: Element | null): Element[] {
  const parents: Element[] = [];
  for (let current: Element | null = element; current && !current.contains(other); current = current.parentElement) parents.push(current);
  return parents;
}
