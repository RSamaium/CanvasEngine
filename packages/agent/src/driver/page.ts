import type { Box, Point } from "./inspect";

/** The HTML shown by an element of the scene, such as a `DOMContainer`. `null` for what is drawn on the canvas. */
export const htmlOf = (node: any): Element | null =>
  typeof node.element?.getBoundingClientRect === "function" ? node.element : null;

/** The canvas may be stretched by CSS, so its pixels are not those of the page. */
function measure(app: any) {
  const rect = app.canvas.getBoundingClientRect();
  return { rect, scaleX: rect.width / app.screen.width || 1, scaleY: rect.height / app.screen.height || 1 };
}

export function toPage(app: any, point: Point): Point {
  const { rect, scaleX, scaleY } = measure(app);
  return { x: rect.x + point.x * scaleX, y: rect.y + point.y * scaleY };
}

export function toCanvas(app: any, point: Point): Point {
  const { rect, scaleX, scaleY } = measure(app);
  return { x: (point.x - rect.x) / scaleX, y: (point.y - rect.y) / scaleY };
}

/** Rectangle of the canvas covered by an HTML element. */
export function htmlBox(app: any, html: Element): Box {
  const { scaleX, scaleY } = measure(app);
  const { x, y, width, height } = html.getBoundingClientRect();
  return { ...toCanvas(app, { x, y }), width: width / scaleX, height: height / scaleY };
}

/** The smallest HTML elements that show a text: a panel often holds several buttons. */
export function htmlWithText(root: Element, text: string): Element[] {
  const inside = [...root.children].filter((child) =>
    child.textContent?.toLowerCase().includes(text) && child.getBoundingClientRect().width > 0);
  return inside.length ? inside.flatMap((child) => htmlWithText(child, text)) : [root];
}

/** A disabled field ignores the mouse, even on what it contains. */
export const isDisabled = (html: Element): boolean =>
  Boolean(html.closest("button, input, select, textarea, option")?.matches(":disabled"));
