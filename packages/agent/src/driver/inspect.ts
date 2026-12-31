import { htmlBox, htmlOf } from "./page";
import { readValue, toPlain } from "./values";

export interface Point {
  x: number;
  y: number;
}

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** What is known of an element of the scene. */
export interface NodeInfo {
  /** Short name given by the agent, stable for the life of the element. */
  ref: string;
  tag: string;
  id?: string;
  /** Position in the parent. */
  x: number;
  y: number;
  /** Rectangle covered on the canvas, in pixels. */
  box: Box;
  rotation: number;
  scale: { x: number; y: number };
  alpha: number;
  /** False when the element, or one of its parents, is hidden or fully transparent. */
  visible: boolean;
  /** False when the rectangle is entirely outside the canvas. */
  onScreen: boolean;
  interactive: boolean;
  text?: string;
  /** For a `Viewport`: the point of the world at its top left, and its zoom. */
  camera?: { x: number; y: number; zoom: number };
}

export interface NodeDetails extends NodeInfo {
  props: Record<string, any>;
  parent?: string;
  children: string[];
}

export const round = (value: number) => (Number.isFinite(value) ? Math.round(value * 100) / 100 : value);

const HIDDEN_PROPS = new Set(["context", "children", "tick", "isRoot", "tickStart", "ref"]);

/** Tells if a prop, or its signal, holds NaN. */
function isNotANumber(prop: unknown): boolean {
  try {
    return Number.isNaN(readValue(prop));
  } catch {
    return false;
  }
}

/** Splits `text=Play[1]`. The text is in lower case, as the case is ignored. */
export function parseSelector(selector: string): { query: string; index?: number; text?: string } {
  const indexed = /^(.*)\[(\d+)\]$/.exec(selector.trim());
  const query = (indexed ? indexed[1] : selector).trim();
  return {
    query,
    ...(indexed ? { index: Number(indexed[2]) } : {}),
    ...(query.startsWith("text=") ? { text: query.slice(5).trim().toLowerCase() } : {}),
  };
}

/** Reads the scene of a mounted canvas. */
export class Inspector {
  private refs = new WeakMap<object, string>();
  private nextRef = 1;
  /** `Rect`, `#hero` and `Rect#hero` for each element met, even when it is gone. */
  private met = new Set<string>();

  /** @param getApp - Returns the Pixi application of the current canvas, or throws. */
  constructor(private getApp: () => any) {}

  get screen(): Box {
    const { width, height } = this.getApp().screen;
    return { x: 0, y: 0, width, height };
  }

  /** Every element of the scene, parents first, in display order. */
  nodes(): Array<{ node: any; depth: number }> {
    const found: Array<{ node: any; depth: number }> = [];
    const visit = (node: any, depth: number) => {
      const isElement = Boolean(node.getElement?.());
      if (isElement) found.push({ node, depth });
      node.children?.forEach((child: any) => visit(child, isElement ? depth + 1 : depth));
    };
    const { stage } = this.getApp();
    if (stage) visit(stage, 0);
    return found;
  }

  ref(node: any): string {
    let ref = this.refs.get(node);
    if (!ref) {
      ref = `e${this.nextRef++}`;
      this.refs.set(node, ref);
      const tag = this.tag(node);
      const id = this.id(node);
      for (const name of id === undefined ? [tag] : [tag, `#${id}`, `${tag}#${id}`]) this.met.add(name);
    }
    return ref;
  }

  tag(node: any): string {
    return node.getElement().tag;
  }

  id(node: any): string | undefined {
    const id = toPlain(node.getElement().props.id);
    return id === undefined || id === null ? undefined : String(id);
  }

  label(node: any): string {
    const id = this.id(node);
    return id ? `#${id}` : `${this.tag(node)} ${this.ref(node)}`;
  }

  text(node: any): string | undefined {
    if (typeof node.text === "string") return node.text;
    const content = node.element?.textContent;
    return typeof content === "string" && content.trim() ? content.trim() : undefined;
  }

  info(node: any): NodeInfo {
    const html = htmlOf(node);
    // PixiJS measures the HTML once, often before it is on the page, and then keeps this empty size
    const bounds = html?.isConnected ? htmlBox(this.getApp(), html) : node.getBounds();
    const box = {
      x: round(bounds.x),
      y: round(bounds.y),
      width: round(bounds.width),
      height: round(bounds.height),
    };
    let visible = true;
    for (let current = node; current; current = current.parent) {
      if (!current.visible || current.alpha <= 0) visible = false;
    }
    const { width, height } = this.screen;
    const info: NodeInfo = {
      ref: this.ref(node),
      tag: this.tag(node),
      x: round(node.x),
      y: round(node.y),
      box,
      rotation: round(node.rotation),
      scale: { x: round(node.scale.x), y: round(node.scale.y) },
      alpha: round(node.alpha),
      visible,
      onScreen: box.x < width && box.y < height && box.x + box.width > 0 && box.y + box.height > 0,
      interactive: node.eventMode === "static" || node.eventMode === "dynamic",
    };
    const id = this.id(node);
    if (id) info.id = id;
    const text = this.text(node);
    if (text !== undefined) info.text = text;
    // The world moves inside the Viewport, which stays in place
    const { viewport } = node;
    if (typeof viewport?.left === "number") {
      info.camera = { x: round(viewport.left), y: round(viewport.top), zoom: round(viewport.scale.x) };
    }
    return info;
  }

  details(node: any): NodeDetails {
    const { props } = node.getElement();
    const children = (node.children ?? []).filter((child: any) => child.getElement?.());
    return {
      ...this.info(node),
      props: Object.fromEntries(
        Object.entries(props)
          .filter(([key]) => !HIDDEN_PROPS.has(key) && !key.startsWith("_"))
          .map(([key, value]) => [key, toPlain(value)]),
      ),
      ...(node.parent?.getElement?.() ? { parent: this.label(node.parent) } : {}),
      children: children.map((child: any) => this.label(child)),
    };
  }

  /**
   * Finds elements with `#id`, `Tag`, `Tag#id`, `text=...` or the `e12` name
   * given by the agent. `[1]` at the end keeps the second match.
   */
  find(selector: string): any[] {
    const { query, index, text } = parseSelector(selector);
    const nodes = this.nodes().map(({ node }) => node);
    let matches: any[];

    if (text !== undefined) {
      matches = nodes.filter((node) => this.text(node)?.toLowerCase().includes(text));
    } else if (/^e\d+$/.test(query)) {
      matches = nodes.filter((node) => this.refs.get(node) === query);
    } else {
      const parts = /^([A-Za-z][\w]*)?(?:#(.+))?$/.exec(query);
      if (!parts || !query) {
        throw new Error(`Invalid selector "${selector}". Use #id, Tag, Tag#id, text=Play or a ref such as e12.`);
      }
      const [, tag, id] = parts;
      matches = nodes.filter((node) => (!tag || this.tag(node) === tag) && (!id || this.id(node) === id));
    }
    return index === undefined ? matches : matches.slice(index, index + 1);
  }

  /** Tells if the scene had such an element, which can be gone. Not known for a text. */
  hasMet(selector: string): boolean {
    const { query } = parseSelector(selector);
    const ref = /^e(\d+)$/.exec(query);
    return ref ? Number(ref[1]) < this.nextRef : this.met.has(query);
  }

  /** Finds exactly one element, or throws a message that helps to fix the selector. */
  findOne(selector: string): any {
    const matches = this.find(selector);
    if (matches.length === 1) return matches[0];
    if (matches.length > 1) {
      const refs = matches.slice(0, 8).map((node) => `${this.ref(node)} (${this.label(node)})`).join(", ");
      throw new Error(`"${selector}" matches ${matches.length} elements: ${refs}. Use a ref, or add [0].`);
    }
    const ids = [...new Set(this.nodes().map(({ node }) => this.id(node)).filter(Boolean))].slice(0, 20);
    throw new Error(
      `No element matches "${selector}". ` +
      (ids.length ? `Ids in the scene: ${ids.map((id) => `#${id}`).join(", ")}.` : "No element of the scene has an id."),
    );
  }

  /** One line per element, indented by depth: short enough to read a whole scene. */
  outline(maxNodes: number): string {
    const nodes = this.nodes();
    const lines = nodes.slice(0, maxNodes).map(({ node, depth }) => {
      const info = this.info(node);
      const { box } = info;
      const flags = [
        info.text !== undefined && JSON.stringify(info.text.slice(0, 80)),
        info.interactive && "interactive",
        info.camera && `camera=${info.camera.x},${info.camera.y} zoom=${info.camera.zoom}`,
        info.alpha !== 1 && `alpha=${info.alpha}`,
        !info.visible && "hidden",
        info.visible && !info.onScreen && box.width > 0 && "off-screen",
        this.problem(node, info),
      ].filter(Boolean);
      return `${"  ".repeat(depth)}${info.ref} ${info.tag}${info.id ? `#${info.id}` : ""} ` +
        `at ${info.x},${info.y} covers ${box.x},${box.y} ${box.width}x${box.height}` +
        (flags.length ? ` ${flags.join(" ")}` : "");
    });
    if (nodes.length > maxNodes) lines.push(`... ${nodes.length - maxNodes} more elements`);
    return lines.join("\n");
  }

  /** Values that always come from a mistake in the game. */
  problems(): string[] {
    return this.nodes().flatMap(({ node }) => {
      const problem = this.problem(node, this.info(node));
      return problem ? [`${this.label(node)}: ${problem}`] : [];
    });
  }

  private problem(node: any, info: NodeInfo): string | undefined {
    const wrong = new Map<string, unknown>(Object.entries({
      x: info.x,
      y: info.y,
      rotation: info.rotation,
      "scale.x": info.scale.x,
      "scale.y": info.scale.y,
      alpha: info.alpha,
    }).filter(([, value]) => !Number.isFinite(value)));
    // A wrong size does not reach the drawing, where the element is only empty. Infinity can be wanted, NaN never is.
    for (const [key, prop] of Object.entries(node.getElement().props)) {
      if (!HIDDEN_PROPS.has(key) && isNotANumber(prop)) wrong.set(key, NaN);
    }
    return wrong.size ? `INVALID ${[...wrong].map(([key, value]) => `${key}=${value}`).join(" ")}` : undefined;
  }
}
