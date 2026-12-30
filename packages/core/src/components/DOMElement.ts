import { DOMContainer as PixiDOMContainer } from "pixi.js";
import {
  createComponent,
  Element,
  registerComponent,
} from "../engine/reactive";
import { ComponentInstance, DisplayObject, OnHook } from "./DisplayObject";
import { ComponentFunction } from "../engine/signal";
import { DisplayObjectProps } from "./types/DisplayObject";
import { isObservable } from "../engine/utils";
import { isSignal } from "@signe/reactive";

export interface DOMElementProps extends DisplayObjectProps {
  element?:
  | string
  | {
    value: HTMLElement;
  };
  textContent?: string;
  attrs?: Record<string, any> & {
    class?:
    | string
    | string[]
    | Record<string, boolean>
    | { items?: string[] }
    | { value?: string | string[] | Record<string, boolean> };
    style?:
    | string
    | Record<string, string | number>
    | { value?: string | Record<string, string | number> };
  };
  onBeforeDestroy?: OnHook;
}

export interface DOMContainerProps extends DOMElementProps {
  element:
  | string
  | {
    value: HTMLElement;
  };
}

/**
 * DOMContainer class for managing DOM elements within the canvas engine
 *
 * This class extends the DisplayObject functionality to handle DOM elements using
 * PixiJS's native DOMContainer. It provides a bridge between the canvas rendering
 * system and traditional DOM manipulation with proper transform hierarchy and visibility.
 *
 * The DOMContainer is especially useful for rendering standard DOM elements that handle
 * user input, such as `<input>` or `<textarea>`. This is often simpler and more flexible
 * than trying to implement text input directly in PixiJS.
 *
 * ## Form Elements with Reactive Signals
 *
 * For form elements (`input`, `textarea`, `select`), the component supports reactive
 * two-way data binding using signals. When the `value` attribute is a signal, the
 * component automatically:
 * - Sets the initial value from the signal
 * - Listens for `input` events and updates the signal with the new value
 * - Updates the DOM element when the signal value changes programmatically
 *
 * ## Form Submission Handling
 *
 * When a `form` element has a `submit` event handler, the component automatically:
 * - Prevents the default form submission behavior (stops propagation)
 * - Collects all form data from input elements within the form
 * - Passes both the event and the collected form data as parameters to the submit handler
 * - Handles multiple values for the same field name (e.g., checkboxes with same name)
 *
 * @example
 * ```typescript
 * import { signal } from '@signe/reactive';
 *
 * // Basic usage with input element
 * const element = document.createElement('input');
 * element.type = 'text';
 * element.placeholder = 'Enter text...';
 *
 * const domContainer = new DOMContainer({
 *   element,
 *   x: 100,
 *   y: 50,
 *   anchor: { x: 0.5, y: 0.5 }
 * });
 *
 * // Reactive form input with signal
 * const inputValue = signal('');
 *
 * const reactiveInput = new DOMContainer({
 *   element: 'input',
 *   attrs: {
 *     type: 'text',
 *     placeholder: 'Type something...',
 *     value: inputValue // Signal for two-way binding
 *   }
 * });
 *
 * // The signal will automatically update when user types
 * inputValue.subscribe(value => {
 *   console.log('Input value changed:', value);
 * });
 *
 * // You can also update the input programmatically
 * inputValue.set('New value');
 *
 * // Form submission with automatic data collection
 * const loginForm = new DOMContainer({
 *   element: 'form',
 *   attrs: {
 *     submit: (event, formData) => {
 *       // event: the submit event (already prevented)
 *       // formData: object containing all form field values
 *       console.log('Form submitted with data:', formData);
 *       // Example formData: { username: 'john', password: 'secret', remember: 'on' }
 *     }
 *   },
 *   children: [
 *     new DOMContainer({
 *       element: 'input',
 *       attrs: { name: 'username', type: 'text', placeholder: 'Username' }
 *     }),
 *     new DOMContainer({
 *       element: 'input',
 *       attrs: { name: 'password', type: 'password', placeholder: 'Password' }
 *     }),
 *     new DOMContainer({
 *       element: 'input',
 *       attrs: { name: 'remember', type: 'checkbox', value: 'on' }
 *     }),
 *     new DOMContainer({
 *       element: 'button',
 *       attrs: { type: 'submit' },
 *       textContent: 'Login'
 *     })
 *   ]
 * });
 *
 * // Using different class and style formats
 * const containerWithClasses = new DOMContainer({
 *   element: 'div',
 *   attrs: {
 *     // String format: space-separated classes
 *     class: 'container primary-theme',
 *
 *     // Array format: array of class names
 *     // class: ['container', 'primary-theme'],
 *
 *     // Object format: conditional classes
 *     // class: {
 *     //   'container': true,
 *     //   'primary-theme': true,
 *     //   'disabled': false
 *     // }
 *
 *     // String format: CSS style string
 *     style: 'background-color: red; padding: 10px;',
 *
 *     // Object format: style properties
 *     // style: {
 *     //   backgroundColor: 'red',
 *     //   padding: '10px',
 *     //   fontSize: 16
 *     // }
 *   }
 * });
 * ```
 */
const EVENTS = [
  "click",
  "mouseover",
  "mouseout",
  "mouseenter",
  "mouseleave",
  "mousemove",
  "mouseup",
  "mousedown",
  "touchstart",
  "touchend",
  "touchmove",
  "touchcancel",
  "wheel",
  "scroll",
  "resize",
  "focus",
  "blur",
  "change",
  "input",
  "submit",
  "reset",
  "keydown",
  "keyup",
  "keypress",
  "contextmenu",
  "drag",
  "dragend",
  "dragenter",
  "dragleave",
  "dragover",
  "drop",
  "dragstart",
  "select",
  "selectstart",
  "selectend",
  "selectall",
  "selectnone",
];

export class CanvasDOMElement {
  public element: HTMLElement;
  private eventListeners: Map<string, (e: Event) => void> = new Map();
  /** The current handler of each event */
  private eventHandlers: Map<string, any> = new Map();
  private onBeforeDestroy: OnHook | null = null;
  private valueSignal: any = null;
  private isFormElementType: boolean = false;
  private classSubscriptions: Array<{ unsubscribe: () => void }> = [];
  private childTextSubscriptions: Array<{ unsubscribe: () => void }> = [];

  /**
   * Checks if the element is a form element that supports the value attribute
   * @param elementType - The element type string from props
   * @returns true if the element is a form element with value support
   */
  private isFormElement(elementType: string): boolean {
    const formElements = ["input", "textarea", "select"];
    return formElements.includes(elementType.toLowerCase());
  }

  private collectClassTokens(value: any, tokens: string[]) {
    if (!value) return;
    if (isSignal(value)) {
      this.collectClassTokens(value(), tokens);
      return;
    }
    if (typeof value === "string") {
      value.split(/\s+/).filter(Boolean).forEach((token) => tokens.push(token));
      return;
    }
    if (Array.isArray(value)) {
      value.forEach((item) => this.collectClassTokens(item, tokens));
      return;
    }
    if (typeof value === "object") {
      for (const [className, shouldAdd] of Object.entries(value)) {
        const resolved = isSignal(shouldAdd as any) ? (shouldAdd as any)() : shouldAdd;
        if (resolved) {
          tokens.push(className);
        }
      }
    }
  }

  private collectClassSignals(value: any, signals: Set<any>) {
    if (!value) return;
    if (isSignal(value)) {
      signals.add(value);
      return;
    }
    if (Array.isArray(value)) {
      value.forEach((item) => this.collectClassSignals(item, signals));
      return;
    }
    if (typeof value === "object") {
      Object.values(value).forEach((item) =>
        this.collectClassSignals(item, signals)
      );
    }
  }

  private applyClassList(classList: any) {
    // Clear existing classes first
    this.element.className = "";

    if (typeof classList === "string") {
      // String: space-separated class names
      this.element.className = classList;
      return;
    }

    const tokens: string[] = [];
    this.collectClassTokens(classList, tokens);
    if (tokens.length > 0) {
      this.element.classList.add(...tokens);
    }
  }

  private syncClassSubscriptions(classList: any) {
    for (const sub of this.classSubscriptions) {
      sub.unsubscribe();
    }
    this.classSubscriptions = [];

    const signals = new Set<any>();
    this.collectClassSignals(classList, signals);
    if (signals.size === 0) return;

    signals.forEach((signal) => {
      if (!signal?.observable?.subscribe) return;
      const sub = signal.observable.subscribe(() => {
        this.applyClassList(classList);
      });
      this.classSubscriptions.push(sub);
    });
  }

  private appendChildElement(child: any) {
    if (child === null || child === undefined || child === false) return;

    if (typeof child === "string" || typeof child === "number") {
      this.element.appendChild(document.createTextNode(String(child)));
      return;
    }

    if (isSignal(child)) {
      const textNode = document.createTextNode(
        child() == null ? "" : String(child())
      );
      this.element.appendChild(textNode);
      if (child.observable?.subscribe) {
        const sub = child.observable.subscribe((value: any) => {
          textNode.textContent = value == null ? "" : String(value);
        });
        this.childTextSubscriptions.push(sub);
      }
      return;
    }

    if (isObservable(child)) {
      child.subscribe((value: any) => {
        if (value && typeof value === "object" && "elements" in value) {
          const elements = value.elements || [];
          elements.forEach((element: any) => this.appendChildElement(element));
        } else if (Array.isArray(value)) {
          value.forEach((element) => this.appendChildElement(element));
        } else {
          this.appendChildElement(value);
        }
      });
      return;
    }

    if (Array.isArray(child)) {
      child.forEach((item) => this.appendChildElement(item));
      return;
    }

    const childElement = (child?.toDom?.() ?? child)?.componentInstance?.element;
    if (childElement) {
      this.element.appendChild(childElement);
      return;
    }

    const nestedChildren = child?.props?.children;
    if (nestedChildren) {
      this.appendChildElement(nestedChildren);
    }
  }

  /**
   * Listens to the events given in `props.attrs`. Called again when a tracked loop item receives a new value: the handlers
   * of the new item take the place of the old ones, and an event which is not in `props.attrs` keeps its handler.
   */
  setEventHandlers(props: DOMElementProps) {
    const attrs = props.attrs as Record<string, any> | undefined;
    if (!attrs) return;
    for (const event of EVENTS) {
      if (!(event in attrs)) continue;
      const isListening = this.eventHandlers.has(event);
      if (!isListening && !attrs[event]) continue;
      this.eventHandlers.set(event, attrs[event]);
      if (isListening) continue;

      const listener = (e: Event) => {
        if (event === "submit" && this.element.tagName.toLowerCase() === "form") {
          e.preventDefault(); // Stop form submission propagation
          this.eventHandlers.get(event)?.(e, this.readFormData());
        } else {
          this.eventHandlers.get(event)?.(e);
        }
      };
      this.eventListeners.set(event, listener);
      this.element.addEventListener(event, listener, false);
    }
  }

  /** The fields of the form as a plain object. A name used several times (checkboxes) gives a list. */
  private readFormData(): Record<string, any> {
    const formObject: Record<string, any> = {};
    new FormData(this.element as HTMLFormElement).forEach((value, key) => {
      if (!formObject[key]) {
        formObject[key] = value;
      } else if (Array.isArray(formObject[key])) {
        formObject[key].push(value);
      } else {
        formObject[key] = [formObject[key], value];
      }
    });
    return formObject;
  }

  onInit(props: DOMElementProps) {
    if (typeof props.element === "string") {
      this.element = document.createElement(props.element);
      this.isFormElementType = this.isFormElement(props.element);
    } else {
      this.element = props.element?.value;
      if (!this.element) {
        throw new Error("DOMElement requires a valid element.");
      }
      this.isFormElementType = this.isFormElement(this.element.tagName);
    }
    if (props.onBeforeDestroy || props["on-before-destroy"]) {
      this.onBeforeDestroy =
        props.onBeforeDestroy || props["on-before-destroy"];
    }

    this.setEventHandlers(props);
    if (props.children) {
      this.appendChildElement(props.children);
    }
    this.onUpdate(props);
  }

  onMount(context: Element<CanvasDOMElement>) {
    const props = context.propObservables;
    const attrs = props.attrs as any;
    // Handle form elements with signal value
    if (
      this.isFormElementType &&
      attrs?.value &&
      isSignal(attrs.value)
    ) {
      this.valueSignal = attrs.value;
      // Set initial value from signal
      (
        this.element as
        | HTMLInputElement
        | HTMLTextAreaElement
        | HTMLSelectElement
      ).value = this.valueSignal();

      // Listen for input events and update the signal
      const inputHandler = (e: Event) => {
        const target = e.target as
          | HTMLInputElement
          | HTMLTextAreaElement
          | HTMLSelectElement;
        this.valueSignal.set(target.value);
      };

      this.eventListeners.set("input", inputHandler);
      this.element.addEventListener("input", inputHandler, false);
    }
  }

  onUpdate(props: DOMElementProps) {
    if (!this.element) return;
    for (const [key, value] of Object.entries(props.attrs || {})) {
      if (key === "tabindex") {
        // Handle tabindex attribute
        const tabindexValue = isSignal(value) ? value() : value;
        if (tabindexValue !== undefined && tabindexValue !== null) {
          this.element.setAttribute('tabindex', String(tabindexValue));
        } else {
          this.element.removeAttribute('tabindex');
        }
      } else if (key === "class") {
        const rawClassList = value.items || value.value || value;
        const classList = isSignal(rawClassList) ? rawClassList() : rawClassList;
        this.applyClassList(classList);
        this.syncClassSubscriptions(classList);
      } else if (key === "style") {
        const styleValue = value.items || value.value || value;

        if (typeof styleValue === "string") {
          // String: CSS style string
          this.element.setAttribute("style", styleValue);
        } else if (typeof styleValue === "object" && styleValue !== null) {
          // Object: { property: value }
          for (const [styleProp, styleVal] of Object.entries(styleValue)) {
            if (styleVal !== null && styleVal !== undefined) {
              (this.element.style as any)[styleProp] = styleVal;
            }
          }
        }
      } else if (key === "value" && this.isFormElementType) {
        // Handle value attribute for form elements
        if (isSignal(value)) {
          // If it's a signal, the value is already handled in onInit
          // Update the DOM element value if the signal value changed
          const currentValue = (
            this.element as
            | HTMLInputElement
            | HTMLTextAreaElement
            | HTMLSelectElement
          ).value;
          const signalValue = value();
          if (currentValue !== signalValue) {
            (
              this.element as
              | HTMLInputElement
              | HTMLTextAreaElement
              | HTMLSelectElement
            ).value = signalValue;
          }
        } else {
          // If it's not a signal, set the value directly
          (
            this.element as
            | HTMLInputElement
            | HTMLTextAreaElement
            | HTMLSelectElement
          ).value = value;
        }
      } else if (!EVENTS.includes(key)) {
        this.element.setAttribute(key, value);
      }
    }
    if ("textContent" in props) {
      const textContent = props.textContent;
      this.element.textContent = textContent == null ? "" : String(textContent);
    }
  }

  async onDestroy(
    parent: Element<CanvasDOMElement>,
    afterDestroy: () => void
  ): Promise<void> {
    // Remove all event listeners from the DOM element

    if (this.element) {
      if (this.onBeforeDestroy) {
        await this.onBeforeDestroy();
      }

      for (const [event, handler] of this.eventListeners) {
        this.element.removeEventListener(event, handler, false);
      }

      this.eventListeners.clear();
      for (const sub of this.classSubscriptions) {
        sub.unsubscribe();
      }
      this.classSubscriptions = [];
      for (const sub of this.childTextSubscriptions) {
        sub.unsubscribe();
      }
      this.childTextSubscriptions = [];

      this.element.remove();

      if (afterDestroy) {
        afterDestroy();
      }
    }
  }
}

export interface CanvasDOMElement extends DisplayObjectProps { }

registerComponent("DOMElement", CanvasDOMElement);

export const DOMElement: ComponentFunction<DOMContainerProps> = (props) => {
  return createComponent("DOMElement", props);
};
