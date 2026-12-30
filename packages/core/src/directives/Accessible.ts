import { effect, type Effect } from "@signe/reactive";
import type { Container } from "pixi.js";
import type { SignalOrPrimitive } from "../components/types";
import { Directive, registerDirective } from "../engine/directive";
import type { Element } from "../engine/reactive";

export interface AccessibleOptions {
  /** What a screen reader says. @default the `text` of the element */
  title?: SignalOrPrimitive<string>;
  /** Said by the screen reader instead of the title, when more words are useful */
  hint?: SignalOrPrimitive<string>;
  /** Order of the Tab key, for an element which can be clicked. -1 takes it out of the order. @default 0 */
  tabIndex?: SignalOrPrimitive<number>;
  /** HTML tag placed over the element: `"button"`, `"div"`, `"h1"`... Read once. @default "button" */
  type?: SignalOrPrimitive<string>;
  /** Text of the HTML tag, for another type than `"button"`. @default the `text` of the element */
  text?: SignalOrPrimitive<string>;
  /** Says that the element cannot be used for now. @default false */
  disabled?: SignalOrPrimitive<boolean>;
  /** `false` hides everything inside the element from the screen reader. @default true */
  children?: SignalOrPrimitive<boolean>;
}

export type AccessibleProps = SignalOrPrimitive<boolean | string | AccessibleOptions>;

/**
 * Gives an element to the keyboard and to the screen readers: Pixi places an invisible HTML tag over it.
 *
 * @example
 * ```html
 * <Sprite image="chest.png" click={open} accessible="Open the chest" />
 * ```
 */
export class Accessible extends Directive {
  #div: HTMLElement | null = null;
  #instance: Container | undefined;
  #disabled = false;
  #enabling: Effect | undefined;

  onInit() {}

  onMount(element: Element<Container>) {
    this.#instance = element.componentInstance;
    if (!this.#instance) return;
    // Pixi creates the tag at the next frame, and gives it to another element later
    const directive = this;
    Object.defineProperty(this.#instance, "_accessibleDiv", {
      configurable: true,
      get: () => directive.#div,
      set(div: HTMLElement | null) {
        directive.#div?.removeAttribute("aria-disabled");
        directive.#div = div;
        directive.#describe();
      },
    });
    this.onUpdate(undefined, element);
    // Pixi waits for the Tab key, but only listens to it once it has been enabled
    const app = element.props.context?.app;
    if (!app) return;
    this.#enabling = effect(() => {
      const system = app()?.renderer?.accessibility;
      if (system && !system.isActive) system.setAccessibilityEnabled(true);
    });
  }

  onUpdate(_value: unknown, element: Element<Container>) {
    const instance = this.#instance;
    if (!instance || instance.destroyed) return;
    const { accessible, text } = element.props;
    const options: any =
      typeof accessible === "string" ? { title: accessible } : accessible && typeof accessible === "object" ? accessible : {};
    const content = typeof text === "string" || typeof text === "number" ? String(text) : null;

    if (!this.#div && options.type) instance.accessibleType = options.type;
    instance.accessible = Boolean(accessible);
    // The mouse goes through the tag: the element keeps its own hover and press
    instance.accessiblePointerEvents = "none";
    instance.accessibleTitle = options.title ?? content;
    instance.accessibleHint = options.hint ?? null;
    instance.accessibleText = options.text ?? options.title ?? content;
    instance.accessibleChildren = options.children ?? true;
    instance.tabIndex = Number(options.tabIndex ?? 0);
    this.#disabled = Boolean(options.disabled);
    this.#describe();
  }

  onNestedUpdate(element: Element<Container>) {
    this.onUpdate(undefined, element);
  }

  /** Pixi fills the tag only when it creates it. */
  #describe() {
    const div = this.#div;
    const instance = this.#instance;
    if (!div || !instance) return;
    if (instance.accessibleTitle) div.title = instance.accessibleTitle;
    if (instance.accessibleHint) div.setAttribute("aria-label", instance.accessibleHint);
    else div.removeAttribute("aria-label");
    if (instance.accessibleType !== "button") div.textContent = instance.accessibleText;
    if (instance.interactive) div.tabIndex = instance.tabIndex;
    if (this.#disabled) div.setAttribute("aria-disabled", "true");
    else div.removeAttribute("aria-disabled");
  }

  onDestroy() {
    this.#enabling?.subscription.unsubscribe();
    this.#div?.removeAttribute("aria-disabled");
    this.#instance = undefined;
  }
}

registerDirective("accessible", Accessible);
