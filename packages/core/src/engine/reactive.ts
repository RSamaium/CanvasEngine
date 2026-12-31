import { patchDefinePropsSignals, withReplaceableProps } from "./prop-links";
import { ArrayChange, ObjectChange, Signal, WritableArraySignal, WritableObjectSignal, isComputed, isSignal, signal, computed, untracked } from "@signe/reactive";
import { isAnimatedSignal, AnimatedSignal } from "./animation";
import {
  Observable,
  Subject,
  Subscription,
  defer,
  from,
  map,
  of,
  shareReplay,
  switchMap,
  debounceTime,
  distinctUntilChanged,
  bufferTime,
  filter,
  throttleTime,
  combineLatest,
} from "rxjs";
import { ComponentInstance } from "../components/DisplayObject";
import { Directive, applyDirective } from "./directive";
import { isObject, isPromise, set } from "./utils";
import { toNumeric } from "../utils/functions";

export interface Props {
  [key: string]: any;
}

type NestedSignalObjects = {
  [Key in string]: NestedSignalObjects | Signal<any>;
};

export interface Element<T = ComponentInstance> {
  tag: string;
  props: Props;
  componentInstance: T;
  propSubscriptions: Subscription[];
  effectSubscriptions: Subscription[];
  effectMounts: (() => void)[];
  effectUnmounts: ((element?: Element) => void)[];
  propObservables: NestedSignalObjects | undefined;
  parent: Element | null;
  context?: {
    [key: string]: any;
  };
  directives: {
    [key: string]: Directive;
  };
  destroy: () => void;
  allElements: Subject<void>;
  isFrozen: boolean;
  /** Updates skipped while frozen, re-applied with their last value on unfreeze. */
  pendingUpdates?: Map<string, () => void>;
  /** Set once the element has been torn down by `destroyElement`. */
  isDestroyed?: boolean;
  /** Gives the element which takes the place of this one in a `DOMContainer`: always the same. */
  toDom?: () => Element;
}

type FlowResult = {
  elements: Element[];
  prev?: Element;
  fullElements?: Element[];
  reorder?: boolean;
};

type FlowObservable = Observable<FlowResult>;

export interface LoopOptions<T> {
  track?: (item: T, index: number | string) => string | number;
}

const components: { [key: string]: any } = {};
const HOT_COMPONENT_PROPS = "__canvasEngineHotProps";
const HOT_COMPONENT_UPDATE_PROPS = "__canvasEngineUpdateHotProps";
/** Set by `h` on an element: the props given to its component, and how many component functions made it. */
const COMPONENT_PROPS = "__canvasEngineComponentProps";
const COMPONENT_LEVELS = "__canvasEngineComponentLevels";

export const isElement = (value: any): value is Element => {
  return (
    value &&
    typeof value === "object" &&
    "tag" in value &&
    "props" in value &&
    "componentInstance" in value
  );
};

export const isPrimitive = (value) => {
  return (
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean" ||
    value === null ||
    value === undefined
  );
};

const DOM_ROUTING_MAP: Record<string, string> = {
  Sprite: "DOMSprite",
};

const DOM_UNSUPPORTED_TAGS = new Set([
  "Canvas",
  "Container",
  "RenderLayer",
  "Graphics",
  "Rect",
  "Circle",
  "Ellipse",
  "Triangle",
  "Svg",
  "Mesh",
  "Rope",
  "Card3D",
  "Scene",
  "ParticlesEmitter",
  "Sprite",
  "Gif",
  "Video",
  "Text",
  "BitmapText",
  "HTMLText",
  "TilingSprite",
  "Particles",
  "Viewport",
  "Capture",
  "NineSliceSprite",
  "Button",
  "Joystick",
  "FocusContainer",
]);

/** Tells if a prop is a signal, or an object or a list which contains one. */
const hasSignal = (value: any): boolean =>
  isSignal(value) ||
  (Array.isArray(value) && value.some(hasSignal)) ||
  (isObject(value) && !isElement(value) && Object.values(value).some(hasSignal));

/** Tells if a prop is a function, or contains one, which was not given to the component (`inputs`). */
const hasOwnFunction = (value: any, inputs: any[]): boolean => {
  if (inputs.includes(value)) return false;
  if (typeof value === "function") return true;
  if (Array.isArray(value)) return value.some((item) => hasOwnFunction(item, inputs));
  return isObject(value) && !isElement(value) && Object.values(value).some((item) => hasOwnFunction(item, inputs));
};

const hasDomAncestor = (element: Element | null): boolean => {
  let current = element;
  while (current) {
    if (current.tag === "DOMContainer" || current.tag === "DOMElement") {
      return true;
    }
    current = current.parent;
  }
  return false;
};

/**
 * Creates the element which takes the place of another one in a `DOMContainer`.
 * What the component has set up (`mount`, effects) goes with it.
 */
export const createDomReplacement = (element: Element, tag: string, props: Props): Element => {
  element.propSubscriptions.forEach((sub) => sub.unsubscribe());
  const replacement = createComponent(tag, props);
  replacement.effectSubscriptions = element.effectSubscriptions;
  replacement.effectMounts = element.effectMounts;
  // A condition or a loop only knows the element it has created
  element.effectUnmounts.push(() => destroyElement(replacement));
  return replacement;
};

/** The element displayed in the page for a child of a `DOMContainer`: always the same one, as several places ask for it. */
export const toDomElement = (element: Element): Element => {
  const routedTag = DOM_ROUTING_MAP[element.tag];
  if (routedTag && !element.toDom) {
    const replacement = createDomReplacement(element, routedTag, element.propObservables ?? element.props);
    element.toDom = () => replacement;
  }
  return element.toDom?.() ?? element;
};

const routeDomComponent = (parent: Element, child: Element): Element => {
  if (!hasDomAncestor(parent)) {
    return child;
  }
  const routed = toDomElement(child);
  if (DOM_UNSUPPORTED_TAGS.has(routed.tag)) {
    throw new Error(
      `Component ${child.tag} is not implemented for DOMContainer context yet. Only Sprite and <svg> are supported.`
    );
  }
  return routed;
};

export function registerComponent(name, component) {
  components[name] = component;
}

export const isComponentRegistered = (name: string): boolean => components[name] !== undefined;

/**
 * Checks if all dependencies are ready (not undefined).
 * Handles signals synchronously and promises asynchronously.
 * For reactive signals, sets up subscriptions to mount when all become ready.
 * 
 * @param deps - Array of signals, promises, or direct values
 * @returns Promise<boolean> - true if all dependencies are ready
 */
export async function checkDependencies(
  deps: any[]
): Promise<boolean> {
  const values = await Promise.all(
    deps.map(async (dep) => {
      if (isSignal(dep)) {
        return dep(); // Read current signal value
      } else if (isPromise(dep)) {
        return await dep; // Await promise resolution
      }
      return dep; // Direct value
    })
  );
  return values.every((v) => v !== undefined);
}

/**
 * Resolves once every dependency is ready (not `undefined`).
 *
 * @param deps - Array of signals, promises, or direct values
 * @returns A promise that rejects with the reason of the first rejected dependency
 */
export async function waitForDependencies(deps: any[]): Promise<void> {
  if (await checkDependencies(deps)) return;

  const signalDeps = deps.filter((dep) => isSignal(dep));
  return new Promise((resolve, reject) => {
    // Without a signal, nothing can become ready later
    if (signalDeps.length === 0) return;

    const signalObservables = signalDeps.map((sig) => sig.observable);
    const subscription = combineLatest(signalObservables).subscribe(async () => {
      try {
        if (!(await checkDependencies(deps))) return;
        resolve();
      } catch (error) {
        reject(error);
      }
      subscription.unsubscribe();
    });
  });
}

/**
 * Checks if an element is currently frozen.
 * An element is frozen when the `freeze` prop is set to `true` (either as a boolean or Signal<boolean>),
 * or when any of its parent elements are frozen (recursive freeze propagation).
 * 
 * @param element - The element to check
 * @returns `true` if the element is frozen, `false` otherwise
 */
export function isElementFrozen(element: Element): boolean {
  if (!element) return false;

  // An element being torn down no longer takes updates: signals written
  // during the teardown must not reach a subtree that is going away.
  if (isUpdateSuspended(element)) return true;

  // Check if this element itself is frozen
  const freezeProp = element.propObservables?.freeze ?? element.props?.freeze;

  if (freezeProp !== undefined && freezeProp !== null) {
    // Handle Signal<boolean>
    if (isSignal(freezeProp)) {
      if (freezeProp() === true) {
        return true;
      }
    } else if (freezeProp === true) {
      // Handle direct boolean
      return true;
    }
  }

  // Check if any parent is frozen (recursive check)
  if (element.parent) {
    return isElementFrozen(element.parent);
  }

  return false;
}

/**
 * Pauses or resumes all animatedSignals in an element based on freeze state.
 * 
 * @param element - The element containing animatedSignals
 * @param shouldPause - Whether to pause (true) or resume (false) animations
 */
function flushPendingUpdates(element: Element) {
  if (!element || isElementFrozen(element)) return;
  const pending = element.pendingUpdates;
  if (pending?.size) {
    element.pendingUpdates = undefined;
    pending.forEach((apply) => apply());
  }
  // Children rendered by a flow (`loop`, `cond`, dynamic components) are not
  // in `props.children`, which only holds the flow observable
  forEachMountedChild(element, flushPendingUpdates);
}

function handleAnimatedSignalsFreeze(element: Element, shouldPause: boolean) {
  if (!element.propObservables) return;

  const processValue = (value: any) => {
    if (isSignal(value) && isAnimatedSignal(value as any)) {
      const animatedSig = value as unknown as AnimatedSignal<any>;
      if (shouldPause) {
        animatedSig.pause();
      } else {
        animatedSig.resume();
      }
    } else if (isObject(value) && !isElement(value)) {
      // Recursively process nested objects
      Object.values(value).forEach(processValue);
    }
  };

  Object.values(element.propObservables).forEach(processValue);
}

// ---------------------------------------------------------------------------
// Teardown
//
// Destroying a tree runs in two passes:
//
// 1. Suspend (top-down): every element of the tree is marked destroyed, stops
//    taking updates and releases its subscriptions. The root display object
//    leaves the stage once, so descendants are removed from a detached
//    subtree (no render group or layout work on the live scene). Releasing
//    flow subscriptions tears the `loop` / `cond` children down.
// 2. Hooks (bottom-up): directives and components run their `onDestroy`,
//    then the unmount callbacks (`mount()` cleanups) run. Signals they write
//    can no longer reach the suspended tree.
//
// An element with an exit hook (`onBeforeDestroy`) stays on stage and keeps
// its subscriptions until its hook resolves, so exit animations still play.
//
// With `configureTeardown({ deferred: true })`, the tree leaves the stage
// synchronously, its directives (inputs, timers, sounds) stop and its DOM
// elements are hidden; the rest is destroyed element by element in
// time-budgeted chunks.
// ---------------------------------------------------------------------------

export interface TeardownOptions {
  /** Destroy removed trees over several frames instead of in one task. */
  deferred: boolean;
  /** Maximum time spent destroying elements per chunk, in milliseconds. */
  budgetMs: number;
}

const teardownOptions: TeardownOptions = {
  deferred: false,
  budgetMs: 4,
};

/**
 * Configures how removed element trees are destroyed.
 *
 * @param options - `deferred` spreads the destruction over several frames
 * (the tree still leaves the stage immediately), `budgetMs` bounds the time
 * spent per chunk.
 * @example
 * ```ts
 * // Replacing a whole scene never blocks a frame for more than ~4 ms
 * configureTeardown({ deferred: true, budgetMs: 4 })
 * ```
 */
export function configureTeardown(options: Partial<TeardownOptions>) {
  Object.assign(teardownOptions, options);
  if (!teardownOptions.deferred) {
    flushTeardown();
  }
}

const hasExitHook = (element: Element) =>
  Boolean((element.componentInstance as any)?.onBeforeDestroy);

/** The element is being destroyed and its updates are dropped. */
function isUpdateSuspended(element: Element) {
  return element.isDestroyed === true && !hasExitHook(element);
}

/** The element or one of its ancestors is being destroyed. */
function isTearingDown(element: Element | null) {
  for (let current = element; current; current = current.parent) {
    if (isUpdateSuspended(current)) return true;
  }
  return false;
}

/** Releases the prop and effect subscriptions owned by one element. */
function releaseElementSubscriptions(element: Element) {
  const { propSubscriptions, effectSubscriptions } = element;
  if (propSubscriptions?.length) {
    for (let i = 0; i < propSubscriptions.length; i++) propSubscriptions[i].unsubscribe();
    propSubscriptions.length = 0;
  }
  if (effectSubscriptions?.length) {
    for (let i = 0; i < effectSubscriptions.length; i++) effectSubscriptions[i].unsubscribe();
    effectSubscriptions.length = 0;
  }
}

/** Releases what is left once the component's own destroy logic ran. */
function releaseElementEffects(element: Element) {
  // Already released while suspending, unless the element ran an exit hook
  if (element.propSubscriptions?.length || element.effectSubscriptions?.length) {
    releaseElementSubscriptions(element);
  }
  const { effectUnmounts } = element;
  if (effectUnmounts?.length) {
    const unmounts = effectUnmounts.slice();
    effectUnmounts.length = 0;
    for (let i = 0; i < unmounts.length; i++) {
      const fn = unmounts[i];
      if (isPromise(fn)) {
        (fn as unknown as Promise<any>).then((retFn) => {
          retFn?.();
        });
      } else {
        fn?.();
      }
    }
  }
}

function forEachChildElement(children: any, fn: (child: Element) => void) {
  if (!children) return;
  for (const child of children) {
    if (Array.isArray(child)) {
      forEachChildElement(child, fn);
    } else if (isElement(child)) {
      fn(child);
    }
  }
}

/**
 * First pass on one element: mark it destroyed, take it off stage when its
 * parent stays, and release its subscriptions (unless it runs an exit hook).
 */
function suspendElement(element: Element) {
  element.isDestroyed = true;
  const instance = element.componentInstance as any;
  if (instance) {
    if (instance.beginTeardown) instance.beginTeardown();
    // Exit hook: subscriptions are released once the hook resolved
    if (instance.onBeforeDestroy) return;
  }
  releaseElementSubscriptions(element);
}

/** Second pass on one element: directives, then the component's `onDestroy`. */
function runDestroyHooks(element: Element) {
  for (let name in element.directives) {
    element.directives[name].onDestroy?.(element);
  }
  if (element.componentInstance && element.componentInstance.onDestroy) {
    element.componentInstance.onDestroy(element.parent as any, () => releaseElementEffects(element));
  } else {
    // If componentInstance is undefined or doesn't have onDestroy, still clean up subscriptions
    releaseElementEffects(element);
  }
}

// Pre-order list of the trees being destroyed, reused across teardowns. A
// teardown can start another one (releasing a flow destroys its children):
// each works on the slice above the length it started at.
const suspendedStack: Element[] = [];

/** Pushes `element` and its static descendants in pre-order, suspending each. */
function suspendTree(element: Element) {
  suspendElement(element);
  suspendedStack.push(element);
  const children = element.props?.children;
  if (!children) return;
  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    if (Array.isArray(child)) {
      forEachChildElement(child, (nested) => {
        if (!nested.isDestroyed) suspendTree(nested);
      });
    } else if (isElement(child) && !child.isDestroyed) {
      suspendTree(child);
    }
  }
}

/** Destroys a whole tree now. */
function teardownTree(root: Element) {
  const children = root.props?.children;
  if (!children || children.length === 0) {
    // Leaf: most elements destroyed one by one (loop items, patched trees)
    suspendElement(root);
    runDestroyHooks(root);
    return;
  }
  // Suspended top-down, then destroyed in reverse order so children always
  // run their hooks before their parent.
  const base = suspendedStack.length;
  suspendTree(root);
  try {
    for (let i = suspendedStack.length - 1; i >= base; i--) {
      runDestroyHooks(suspendedStack[i]);
    }
  } finally {
    suspendedStack.length = base;
  }
}

/**
 * Destroys a tree that was never mounted, such as the throwaway tree built to
 * patch a tracked loop item: nothing of it is on stage, subscribed to a flow
 * or mounted, so it needs neither the two passes nor deferral.
 */
function disposeUnmountedTree(element: Element) {
  if (element.isDestroyed) return;
  element.isDestroyed = true;
  forEachChildElement(element.props?.children, disposeUnmountedTree);
  runDestroyHooks(element);
}

// Deferred teardown runs the same two passes as a sync teardown, in chunks:
// every queued element is suspended first (subscriptions released, children
// queued), then hooks run in reverse order of suspension, children before
// their parent. Signals written by hooks never reach a suspended tree, and a
// parent display object is never destroyed with its children still attached.
const pendingSuspend: Element[] = [];
const pendingHooks: Element[] = [];
let deferredChunkScheduled = false;
let processingDeferredQueue = false;

/** Visits the mounted children (static and flow children) of `element`. */
function forEachMountedChild(element: Element, fn: (child: Element) => void) {
  const groups = (element as any).__childGroups as Array<{ mounted: Map<any, Element> }> | undefined;
  if (groups) {
    for (const group of groups) {
      for (const mounted of group.mounted.values()) {
        if (isElement(mounted) && !mounted.isDestroyed) fn(mounted);
      }
    }
  } else {
    forEachChildElement(element.props?.children, (child) => {
      if (!child.isDestroyed) fn(child);
    });
  }
}

/** Visits the mounted tree (static and flow children) below `element`. */
function forEachMountedDescendant(element: Element, fn: (element: Element) => void) {
  forEachMountedChild(element, (child) => {
    fn(child);
    forEachMountedDescendant(child, fn);
  });
}

/**
 * Deferred mode: what must not outlive the removal of a tree by even a
 * frame is stopped now. Directives are destroyed (keyboard / gamepad inputs,
 * timers, sounds) and components hide what the stage does not own (DOM).
 */
function quiesceTree(root: Element) {
  const quiesce = (element: Element) => {
    const directives = element.directives;
    for (let name in directives) {
      directives[name].onDestroy?.(element);
    }
    element.directives = {};
    (element.componentInstance as any)?.onTeardownQueued?.();
  };
  quiesce(root);
  forEachMountedDescendant(root, quiesce);
}

const now = () =>
  typeof performance !== "undefined" ? performance.now() : Date.now();

/** Runs the next deferred teardown step: a suspension first, else a hook. */
function runNextTeardownTask() {
  const element = pendingSuspend.pop();
  if (!element) {
    runDestroyHooks(pendingHooks.pop()!);
    return;
  }
  // Releasing its flows queues their children through destroyElement
  suspendElement(element);
  pendingHooks.push(element);
  forEachChildElement(element.props?.children, (child) => {
    if (!child.isDestroyed) queueTeardown(child);
  });
}

function queueTeardown(element: Element) {
  // Leave the stage and stop updates now; destroy later
  element.isDestroyed = true;
  (element.componentInstance as any)?.beginTeardown?.();
  // Elements queued while the queue is processed belong to a tree that
  // was already quiesced
  if (!processingDeferredQueue) quiesceTree(element);
  pendingSuspend.push(element);
  scheduleTeardownChunk();
}

function runTeardownChunk(deadline?: { timeRemaining(): number }) {
  deferredChunkScheduled = false;
  const budget = deadline
    ? Math.min(teardownOptions.budgetMs, Math.max(1, deadline.timeRemaining()))
    : teardownOptions.budgetMs;
  const start = now();
  processingDeferredQueue = true;
  try {
    // At least one task per chunk, so a tiny budget still makes progress
    do {
      if (!pendingTeardownCount()) break;
      runNextTeardownTask();
    } while (now() - start < budget);
  } finally {
    processingDeferredQueue = false;
  }
  if (pendingTeardownCount()) {
    scheduleTeardownChunk();
  }
}

function scheduleTeardownChunk() {
  if (deferredChunkScheduled) return;
  deferredChunkScheduled = true;
  const requestIdle = (globalThis as any).requestIdleCallback;
  if (typeof requestIdle === "function") {
    // Idle time after a frame; the timeout guarantees progress in busy scenes
    requestIdle(runTeardownChunk, { timeout: 50 });
  } else {
    setTimeout(runTeardownChunk, 0);
  }
}

/** Number of elements waiting to be destroyed in deferred mode. */
export function pendingTeardownCount(): number {
  return pendingSuspend.length + pendingHooks.length;
}

/**
 * Destroys every element still waiting in the deferred queue, synchronously.
 * Call it before tearing the application down, or in tests.
 */
export function flushTeardown() {
  const wasProcessing = processingDeferredQueue;
  processingDeferredQueue = true;
  try {
    while (pendingTeardownCount()) {
      runNextTeardownTask();
    }
  } finally {
    processingDeferredQueue = wasProcessing;
  }
}

export function destroyElement(element: Element | Element[]) {
  if (Array.isArray(element)) {
    for (let i = 0; i < element.length; i++) destroyElement(element[i]);
    return;
  }
  if (!element) {
    return;
  }
  // A flow child can be reached by several owners (the flow's own finalizer
  // and its parent's cleanup): tearing a subtree down twice doubles the cost
  // of replacing a scene.
  if (element.isDestroyed) return;
  if (teardownOptions.deferred) {
    queueTeardown(element);
    return;
  }
  teardownTree(element);
}

/** Props that hold a number: a template attribute (`x="10"`) gives them as text. */
const NUMERIC_PROPS = [
  "x", "y", "width", "height", "minWidth", "minHeight", "maxWidth", "maxHeight",
  "scale", "anchor", "pivot", "skew", "rotation", "angle", "alpha", "zIndex",
  "radius", "borderRadius", "worldWidth", "worldHeight", "screenWidth", "screenHeight",
];

/** Converts numeric strings to numbers, on a copy when there is something to convert. */
function normalizeNumericProps(props: Props): Props {
  let normalized = props;
  for (const key of NUMERIC_PROPS) {
    const value = props[key];
    if (typeof value !== "string") continue;
    const numeric = toNumeric(value);
    if (numeric === value) continue;
    if (normalized === props) normalized = { ...props };
    normalized[key] = numeric;
  }
  return normalized;
}

/**
 * Puts the props of an element in `element.props` and follows each signal among them: when it changes, the new value goes to
 * `element.props` and to the component (`onUpdate`). Used when the element is created, and again when a tracked item of a loop
 * takes the props of its new value.
 */
function bindElementProps(element: Element, props: Props) {
  const instance = element.componentInstance;
  // Until all the props are read, the directives wait: they receive the whole value when they are mounted or patched
  let isBound = false;
  const updateDirective = (path: string, key: string, value: any) => {
    if (!isBound) return;
    if (path == "") {
      element.directives[key]?.onUpdate?.(value, element);
      return;
    }
    // A signal in the object given to a directive, as in `sound={{ playing }}`
    const [name, ...parents] = path.split(".");
    // Not mounted yet: the directive will read the new value in the props
    if (!element.props.context) return;
    element.directives[name]?.onUpdate?.(element.props[name], element, [...parents, key].join("."));
  };
  const recursiveProps = (props, path = "") => {
    const _set = (path, key, value) => {
      if (path == "") {
        element.props[key] = value;
        return;
      }
      set(element.props, path + "." + key, value);
    };

    Object.entries(props).forEach(([key, value]: [string, unknown]) => {
      // `[0, spin, 0]`: track the signals inside the array
      if (!NON_REACTIVE_ARRAY_PROPS.has(key) && Array.isArray(value) && value.some((item) => isSignal(item))) {
        const items = value;
        const reactiveArray = computed(() => items.map((item) => (isSignal(item) ? (item as Signal<any>)() : item)));
        element.propSubscriptions.push((reactiveArray as any).subscription);
        value = reactiveArray;
      }
      if (isSignal(value)) {
        const _value = value as Signal<any>;
        if ("dependencies" in _value && _value.dependencies.size == 0) {
          _set(path, key, _value());
          // Handle freeze prop initialization
          if (key === "freeze") {
            element.isFrozen = _value() === true;
          }
          return;
        }

        // Handle freeze prop as signal
        if (key === "freeze") {
          element.isFrozen = _value() === true;

          // Pause/resume animatedSignals based on initial freeze state
          handleAnimatedSignalsFreeze(element, element.isFrozen);

          element.propSubscriptions.push(
            _value.observable.subscribe((freezeValue) => {
              // Being destroyed: the element stays frozen
              if (isUpdateSuspended(element)) return;
              const wasFrozen = element.isFrozen;
              element.isFrozen = freezeValue === true;

              // Handle animatedSignal pause/resume when freeze state changes
              if (wasFrozen !== element.isFrozen) {
                handleAnimatedSignalsFreeze(element, element.isFrozen);
                if (!element.isFrozen) flushPendingUpdates(element);
              }
            })
          );
          return;
        }

        const pendingKey = (path ? path + "." : "") + key;
        const applyValue = (value) => {
          _set(path, key, value);
          updateDirective(path, key, value);
          if (key == "tick") {
            return
          }
          instance.onUpdate?.(
            path == ""
              ? {
                [key]: value,
              }
              : set({}, path + "." + key, value)
          );
        };
        element.propSubscriptions.push(
          _value.observable.subscribe((value) => {
            // An array signal emits change records ({ type, items }): props get the array
            if (isArrayChangeRecord(value)) {
              const current = untracked(() => _value());
              if (Array.isArray(current)) value = current;
            }
            if (isElementFrozen(element)) {
              // Keep the latest value (the initial one included) to
              // re-apply on unfreeze
              (element.pendingUpdates ??= new Map()).set(pendingKey, () => {
                // Paused below: nothing else starts it again when the freeze
                // comes from an ancestor
                if (isAnimatedSignal(_value as any)) {
                  (_value as unknown as AnimatedSignal<any>).resume();
                }
                applyValue(_value());
              });
              // Pause animatedSignal if it's an animated signal
              if (isAnimatedSignal(_value as any)) {
                (_value as unknown as AnimatedSignal<any>).pause();
              }
              return;
            }
            element.pendingUpdates?.delete(pendingKey);

            // Resume animatedSignal if it was paused
            if (isAnimatedSignal(_value as any)) {
              (_value as unknown as AnimatedSignal<any>).resume();
            }

            applyValue(value);
          })
        );
      } else {
        // Handle freeze prop as direct boolean
        if (key === "freeze") {
          element.isFrozen = value === true;

          // Pause/resume animatedSignals based on freeze state
          handleAnimatedSignalsFreeze(element, element.isFrozen);
        }
        if (isObject(value) && key != "context" && !isElement(value)) {
          recursiveProps(value, (path ? path + "." : "") + key);
        } else {
          _set(path, key, value);
        }
      }
    });
  };
  recursiveProps(props);
  isBound = true;
}

/**
 * Creates a virtual element or a representation thereof, with properties that can be dynamically updated based on BehaviorSubjects.
 *
 * @param {string} tag - The tag name of the element to create.
 * @param {Object} props - An object containing properties for the element. Each property can either be a direct value
 *                         or an array where the first element is a function that returns a value based on input parameters,
 *                         and the second element is an array of BehaviorSubjects. The property is updated dynamically
 *                         using the combineLatest RxJS operator to wait for all BehaviorSubjects to emit.
 * @returns {Object} An object representing the created element, including tag name and dynamic properties.
 */
/** Array props whose items are not values to track: elements, or dependency signals. */
const NON_REACTIVE_ARRAY_PROPS = new Set(["children", "dependencies"]);

const isArrayChangeRecord = (value: unknown): boolean =>
  typeof value === "object" &&
  value !== null &&
  !Array.isArray(value) &&
  typeof (value as any).type === "string" &&
  Array.isArray((value as any).items);

export function createComponent(tag: string, props?: Props): Element {
  if (!components[tag]) {
    throw new Error(
      `Component ${tag} is not registered. Import it from its package, or call registerAllComponents() to use the components by name.`
    );
  }
  // The attributes of an HTML element stay as they are written
  if (props && tag !== "DOMElement") props = normalizeNumericProps(props);
  const instance = new components[tag]();
  const element: Element = {
    tag,
    props: {},
    componentInstance: instance,
    propSubscriptions: [],
    propObservables: props,
    parent: null,
    directives: {},
    effectUnmounts: [],
    effectSubscriptions: [],
    effectMounts: [],
    destroy() {
      destroyElement(this);
    },
    allElements: new Subject(),
    isFrozen: false,
    isDestroyed: false,
  };

  // Iterate over each property in the props object
  if (props) {
    bindElementProps(element, props);
  }

  instance.onInit?.(element.props);

  const elementsListen = new Subject<any>()

  if (props?.isRoot) {
    element.allElements = elementsListen
    element.props.context.rootElement = element;
    element.componentInstance.onMount?.(element);
    propagateContext(element);
  }

  if (props) {
    for (let key in props) {
      const directive = applyDirective(element, key);
      if (directive) element.directives[key] = directive;
    }
  }

  /**
   * Checks if all dependencies are ready (not undefined).
   * Handles signals synchronously and promises asynchronously.
   * For reactive signals, sets up subscriptions to mount when all become ready.
   * 
   * @param deps - Array of signals, promises, or direct values
   * @returns Promise<boolean> - true if all dependencies are ready
   */


  /**
   * Sets up subscriptions to reactive signal dependencies.
   * When all signals become defined, mounts the component.
   */
  /**
   * Sets up subscriptions to reactive signal dependencies.
   * When all signals become defined, mounts the component.
   */
  function setupDependencySubscriptions(
    parent: Element,
    element: Element,
    deps: any[],
    index?: number
  ) {
    const signalDeps = deps.filter((dep) => isSignal(dep));
    const promiseDeps = deps.filter((dep) => isPromise(dep));

    if (signalDeps.length === 0) {
      // No reactive signals, nothing to subscribe to
      return;
    }

    // Create observables from signals
    const signalObservables = signalDeps.map((sig) => sig.observable);

    // Combine all signal observables
    const subscription = combineLatest(signalObservables).subscribe(
      async () => {
        // Check if all dependencies are now ready
        const allReady = await checkDependencies(deps);
        if (allReady) {
          // Unsubscribe - we only need to mount once
          subscription.unsubscribe();
          // Remove from subscriptions
          const idx = element.propSubscriptions.indexOf(subscription);
          if (idx > -1) {
            element.propSubscriptions.splice(idx, 1);
          }
          // Now mount the component
          performMount(parent, element, index);
          propagateContext(element);
        }
      }
    );

    // Store subscription for cleanup
    element.propSubscriptions.push(subscription);
  }

  /**
   * Performs the actual mounting of the component.
   */
  function performMount(parent: Element, element: Element, index?: number) {
    element.componentInstance.onMount?.(element, index);
    for (let name in element.directives) {
      element.directives[name].onMount?.(element);
    }
    element.effectMounts.forEach((fn: any) => {
      element.effectUnmounts.push(fn(element));
    });
  }

  async function onMount(parent: Element, element: Element, index?: number) {
    let actualParent = parent;
    while (actualParent?.tag === 'fragment') {
      actualParent = actualParent.parent;
    }

    element.props.context = actualParent.props.context;
    element.parent = actualParent;

    // Inherit freeze state from parent if element doesn't have its own freeze prop
    if (!element.propObservables?.freeze && !element.props?.freeze && isElementFrozen(actualParent)) {
      element.isFrozen = true;
    }

    // Check dependencies before mounting
    if (element.props.dependencies && Array.isArray(element.props.dependencies)) {
      const deps = element.props.dependencies;
      const ready = await checkDependencies(deps);
      if (!ready) {
        // Set up subscriptions for reactive signals to trigger mount later
        setupDependencySubscriptions(actualParent, element, deps, index);
        return;
      }
    }

    performMount(actualParent, element, index);
  };

  async function propagateContext(element) {
    if (element.props.attach) {
      const isReactiveAttach = isSignal(element.propObservables?.attach)
      if (!isReactiveAttach) {
        element.props.children.push(element.props.attach)
      }
      else {
        await new Promise((resolve) => {
          let lastElement = null
          element.propSubscriptions.push(element.propObservables.attach.observable.subscribe(async (args) => {
            const value = args?.value ?? args
            if (!value) {
              throw new Error(`attach in ${element.tag} is undefined or null, add a component`)
            }
            if (lastElement) {
              destroyElement(lastElement)
            }
            lastElement = value
            await createElement(element, value)
            resolve(undefined)
          }))
        })
      }
    }
    if (!element.props.children) {
      return;
    }
    for (let i = 0; i < element.props.children.length; i++) {
      const child = element.props.children[i];
      if (!child) continue;
      await createElement(element, child, i)
    }
  };

  /**
 * Creates and mounts a child element to a parent element.
 * Handles different types of children: Elements, Promises resolving to Elements, and Observables.
 * 
 * @description This function is designed to handle reactive child components that can be:
 * - Direct Element instances
 * - Promises that resolve to Elements (for async components)
 * - Observables that emit Elements, arrays of Elements, or FlowObservable results
 * - Nested observables within arrays or FlowObservable results (handled recursively)
 * 
 * For Observables, it subscribes to the stream and automatically mounts/unmounts elements
 * as they are emitted. The function handles nested observables recursively, ensuring that
 * observables within arrays or FlowObservable results are also properly subscribed to.
 * All subscriptions are stored in the parent's effectSubscriptions for automatic cleanup.
 * 
 * @param {Element} parent - The parent element to mount the child to
 * @param {Element | Observable<any> | Promise<Element>} child - The child to create and mount
 * 
 * @example
 * ```typescript
 * // Direct element
 * await createElement(parent, childElement);
 * 
 * // Observable of elements (from cond, loop, etc.)
 * await createElement(parent, cond(signal(visible), () => h(Container)));
 * 
 * // Observable that emits arrays containing other observables
 * await createElement(parent, observableOfObservables);
 * 
 * // Promise resolving to element
 * await createElement(parent, import('./MyComponent').then(mod => h(mod.default)));
 * ```
 */
  async function createElement(parent: Element, child: Element | Observable<any> | Promise<Element>, childOrder?: number) {
    if (isPromise(child)) {
      child = await child;
      // The parent was destroyed meanwhile
      if (isTearingDown(parent)) {
        destroyElement(child as Element);
        return;
      }
    }

    const childGroups = ((parent as any).__childGroups ??= []);
    const resolvedOrder =
      childOrder ??
      (parent.props.children ? parent.props.children.indexOf(child as any) : -1);
    const childGroup = {
      order: resolvedOrder >= 0 ? resolvedOrder : childGroups.length,
      mounted: new Map<any, Element>(),
      // Last list given by a flow, in display order
      sources: null as any[] | null,
    };
    childGroups.push(childGroup);

    const getMountedIndex = (element?: Element): number | undefined => {
      const children = (parent.componentInstance as any)?.children;
      if (!element || !children) return;
      if (element.tag === 'fragment') {
        // Not displayed itself: it starts where its first displayed element is
        for (const group of (element as any).__childGroups ?? []) {
          for (const mounted of group.mounted.values()) {
            const index = getMountedIndex(mounted);
            if (index !== undefined) return index;
          }
        }
        return;
      }
      const index = children.indexOf(element.componentInstance);
      return index >= 0 ? index : undefined;
    };

    const getNextGroupIndex = (): number | undefined => {
      const nextGroups = childGroups
        .filter((group) => group !== childGroup && group.order > childGroup.order)
        .sort((a, b) => a.order - b.order);

      for (const group of nextGroups) {
        for (const mounted of group.mounted.values()) {
          const index = getMountedIndex(mounted);
          if (index !== undefined) return index;
        }
      }
    };

    // While a batch of flow sources is processed in order: for each position,
    // the next position whose source was already mounted before the batch.
    // Sources after the current one are never mounted during the batch, so
    // the insert index lookup can skip straight to these, instead of scanning
    // every following source (quadratic for a large loop).
    let batchSources: any[] | null = null;
    let batchNextMounted: Int32Array | null = null;

    const indexNextMountedSources = (sources: any[]) => {
      const next = new Int32Array(sources.length);
      let following = -1;
      for (let i = sources.length - 1; i >= 0; i--) {
        next[i] = following;
        if (childGroup.mounted.has(sources[i])) following = i;
      }
      batchSources = sources;
      batchNextMounted = next;
    };

    const getInsertIndex = (
      sourceIndex: number,
      orderedSources: any[]
    ): number | undefined => {
      if (orderedSources === batchSources && batchNextMounted) {
        const next = batchNextMounted;
        for (let i = next[sourceIndex]; i !== -1; i = next[i]) {
          const index = getMountedIndex(childGroup.mounted.get(orderedSources[i]));
          if (index !== undefined) return index;
        }
        return getNextGroupIndex();
      }
      for (let i = sourceIndex + 1; i < orderedSources.length; i++) {
        const index = getMountedIndex(childGroup.mounted.get(orderedSources[i]));
        if (index !== undefined) return index;
      }
      return getNextGroupIndex();
    };

    const collectMountedInstances = (
      element: Element,
      instances: any[],
      childIndex: Map<any, number>,
      seen = new Set<Element>()
    ) => {
      if (!element || seen.has(element)) return;
      seen.add(element);

      const instance = element.componentInstance as any;
      if (childIndex.has(instance)) {
        instances.push(instance);
        return;
      }

      const nestedGroups = ((element as any).__childGroups ?? [])
        .slice()
        .sort((a, b) => a.order - b.order);
      for (const group of nestedGroups) {
        for (const mounted of getOrderedMounted(group)) {
          collectMountedInstances(mounted, instances, childIndex, seen);
        }
      }
    };

    /** Mounted elements of a group in display order, whatever the order they were mounted in. */
    const getOrderedMounted = (group: typeof childGroup): Iterable<Element> => {
      if (!group.sources) return group.mounted.values();
      const ordered = new Set<Element>();
      for (const source of group.sources) {
        const mounted = group.mounted.get(source);
        if (mounted) ordered.add(mounted);
      }
      for (const mounted of group.mounted.values()) ordered.add(mounted);
      return ordered;
    };

    const reorderMountedChildGroups = (force: boolean) => {
      if (childGroups.length < 2 && !force) return;

      const parentInstance = parent.componentInstance as any;
      const children = parentInstance?.children;
      if (!children || typeof parentInstance.addChildAt !== "function") return;

      const childIndex = new Map<any, number>();
      children.forEach((child, index) => {
        childIndex.set(child, index);
      });

      const orderedInstances: any[] = [];
      const orderedGroups = childGroups
        .slice()
        .sort((a, b) => a.order - b.order);

      for (const group of orderedGroups) {
        for (const mounted of getOrderedMounted(group)) {
          collectMountedInstances(mounted, orderedInstances, childIndex);
        }
      }

      const mountedIndices = orderedInstances
        .map((instance) => childIndex.get(instance))
        .filter((index): index is number => index !== undefined);
      if (!mountedIndices.length) return;

      let targetIndex = Math.min(...mountedIndices);
      for (const instance of orderedInstances) {
        if (children[targetIndex] !== instance) {
          parentInstance.addChildAt(instance, targetIndex);
        }
        targetIndex++;
      }
    };

    // One reorder once a wave of mounts settled, not one per mounted element:
    // each reorder walks every child of the parent.
    let reorderScheduled = false;
    let reorderForced = false;
    const scheduleOwnReorder = (force = false) => {
      reorderForced ||= force;
      if (reorderScheduled) return;
      reorderScheduled = true;
      queueMicrotask(() => {
        const forced = reorderForced;
        reorderScheduled = false;
        reorderForced = false;
        reorderMountedChildGroups(forced);
      });
    };
    (parent as any).__scheduleReorder ??= scheduleOwnReorder;

    // The elements of a flow nested in another flow (a hot component in a
    // condition, for example) are children of the first real ancestor: only
    // this ancestor knows their place among the other children.
    const scheduleReorder = (force = false) => {
      let owner: Element | null = parent;
      while (owner?.tag === 'fragment') owner = owner.parent;
      (owner as any)?.__scheduleReorder?.(force || owner !== parent);
    };

    const mountElementAtDeclaredOrder = (
      element: Element,
      sourceIndex: number,
      orderedSources: any[]
    ) => {
      const mountResult = onMount(parent, element, getInsertIndex(sourceIndex, orderedSources));
      void Promise.resolve(mountResult).then(() => scheduleReorder());
      return mountResult;
    };

    if (child instanceof Observable) {
      const mountedFlowElements = childGroup.mounted;
      const flowEffectSubscriptions = ((child as any).effectSubscriptions ?? []) as Subscription[];
      const flowEffectMounts = ((child as any).effectMounts ?? []) as Array<(element?: Element) => any>;

      const applyFlowEffects = (element: Element) => {
        if (!flowEffectMounts.length) {
          return;
        }

        element.effectMounts = [
          ...flowEffectMounts,
          ...(element.effectMounts ?? []),
        ];
      };

      const createFragmentOwner = (): Element => ({
        tag: 'fragment',
        props: { children: [] },
        componentInstance: {} as any,
        propSubscriptions: [],
        effectSubscriptions: [],
        effectMounts: [],
        effectUnmounts: [],
        propObservables: {},
        parent,
        directives: {},
        destroy() { destroyElement(this) },
        allElements: new Subject(),
        isFrozen: false,
        isDestroyed: false
      });

      const mountFlowElement = (
        element: Element,
        sourceIndex: number,
        orderedSources: any[],
        shouldReorder = false
      ) => {
        const mounted = mountedFlowElements.get(element);
        if (mounted) {
          if (shouldReorder && mounted.tag === 'fragment') {
            scheduleReorder(true);
          } else if (shouldReorder) {
            const insertIndex = getInsertIndex(sourceIndex, orderedSources);
            const parentInstance = mounted.parent?.componentInstance as any;
            const childInstance = mounted.componentInstance as any;
            const currentIndex = parentInstance?.children?.indexOf(childInstance) ?? -1;
            if (
              insertIndex !== undefined &&
              currentIndex !== -1 &&
              typeof parentInstance.addChildAt === "function"
            ) {
              // `insertIndex` is the position of the next mounted sibling.
              // addChildAt removes the child first: when it sits before that
              // sibling, the target position is one less. Children already in
              // place are not moved (moving emits events and render updates).
              const targetIndex = currentIndex < insertIndex ? insertIndex - 1 : insertIndex;
              if (targetIndex !== currentIndex) {
                parentInstance.addChildAt(childInstance, targetIndex);
              }
            }
          }
          return;
        }

        const routed = routeDomComponent(parent, element);
        applyFlowEffects(routed);
        mountedFlowElements.set(element, routed);
        mountElementAtDeclaredOrder(routed, sourceIndex, orderedSources);
        propagateContext(routed);
      };

      const syncFlowElements = (nextElements: Set<any>) => {
        mountedFlowElements.forEach((mounted, source) => {
          if (nextElements.has(source)) {
            return;
          }
          mountedFlowElements.delete(source);
          if (mounted !== source) {
            destroyElement(mounted);
          }
        });
      };

      const processFlowComponent = (
        component: any,
        nextElements: Set<any>,
        index: number,
        orderedSources: any[],
        shouldReorder = false
      ) => {
        if (component instanceof Observable) {
          nextElements.add(component);
          if (!mountedFlowElements.has(component)) {
            const owner = createFragmentOwner();
            mountedFlowElements.set(component, owner);
            void createElement(owner, component);
          } else if (shouldReorder) {
            scheduleReorder(true);
          }
          return;
        }
        if (Array.isArray(component)) {
          component.forEach((comp) =>
            processFlowComponent(comp, nextElements, index, orderedSources, shouldReorder)
          );
          return;
        }
        if (!isElement(component)) {
          return;
        }

        nextElements.add(component);
        mountFlowElement(component, index, orderedSources, shouldReorder);
      };

      // Subscribe to the observable and handle the emitted values
      const subscription = child.subscribe(
        (value: any) => {
          // A subtree being torn down does not mount new children
          if (isTearingDown(parent)) return;
          // Handle different types of observable emissions
          if (value && typeof value === 'object' && 'elements' in value) {
            // Handle FlowObservable result (from loop, cond, etc.)
            const {
              elements: comp,
              prev,
              reorder,
            }: {
              elements: Element[];
              prev?: Element;
              reorder?: boolean;
            } = value;

            const components = comp.filter((c) => c !== null);
            const nextElements = new Set<any>();
            if (prev) {
              components.forEach((c) => {
                const index = parent.props.children.indexOf(prev.props.key);
                processFlowComponent(c, nextElements, index + 1, components);
              });
              syncFlowElements(nextElements);
              return;
            }
            childGroup.sources = components;
            indexNextMountedSources(components);
            try {
              components.forEach((component, index) => {
                processFlowComponent(component, nextElements, index, components, reorder);
              });
            } finally {
              batchSources = null;
              batchNextMounted = null;
            }
            syncFlowElements(nextElements);
          } else if (isElement(value)) {
            // Handle direct Element emission
            const routed = routeDomComponent(parent, value);
            applyFlowEffects(routed);
            childGroup.mounted.set(value, routed);
            mountElementAtDeclaredOrder(routed, 0, [value]);
            propagateContext(routed);
          } else if (Array.isArray(value)) {
            // Handle array of elements (which can also be observables)
            const nextElements = new Set<any>();
            value.forEach((element, index) => {
              processFlowComponent(element, nextElements, index, value);
            });
            syncFlowElements(nextElements);
          }
          elementsListen.next(undefined);
        }
      );

      subscription.add(() => {
        mountedFlowElements.forEach((mounted) => {
          destroyElement(mounted);
        });
        mountedFlowElements.clear();
        flowEffectSubscriptions.forEach((sub) => sub.unsubscribe());
      });

      // Store subscription for cleanup
      parent.effectSubscriptions.push(subscription);
    } else if (isElement(child)) {
      const routed = routeDomComponent(parent, child);
      childGroup.mounted.set(child, routed);
      mountElementAtDeclaredOrder(routed, 0, [child]);
      await propagateContext(routed);
    }
  }

  // Return the created element representation
  return element;
}

/**
 * Observes a BehaviorSubject containing an array or object of items and dynamically creates child elements for each item.
 *
 * @param {WritableArraySignal<T> | WritableObjectSignal<T>} itemsSubject - A signal that emits an array or object of items.
 * @param {Function} createElementFn - A function that takes an item and returns an element representation.
 * @returns {Observable} An observable that emits the list of created child elements.
 */
export function loop<T>(
  itemsSubject: any,
  createElementFn: (item: T, index: number | string) => Element | null,
  options: LoopOptions<T> = {}
): FlowObservable {

  if (isComputed(itemsSubject) && itemsSubject.dependencies.size == 0) {
    itemsSubject = signal(itemsSubject());
  }
  else if (!isSignal(itemsSubject)) {
    itemsSubject = signal(itemsSubject);
  }

  return defer(() => {
    let elements: Element[] = [];
    let elementMap = new Map<string | number, Element>();
    // Reverse lookup (element -> key) so removals do not scan the whole key
    // map. Tracked loops also keep the item and index each element was last
    // rendered from, to skip re-rendering unchanged items.
    type RenderedFrom = { key: string | number; item: T; index: number | string };
    const renderedFrom = new Map<Element, RenderedFrom | string | number>();
    // Callbacks declaring an index parameter must re-render when the index moves
    const usesIndex = createElementFn.length >= 2;
    let isFirstSubscription = true;
    // A tracked item stays mounted when its value changes: its components then receive new props
    const createItem = options.track
      ? (item: T, index: number | string) => withReplaceableProps(() => createElementFn(item, index))
      : createElementFn;
    const getTrackKey = (item: T, index: number | string) =>
      options.track ? options.track(item, index) : index;

    const ensureElement = (itemResult: any): Element | null => {
      if (!itemResult) return null;
      if (isElement(itemResult)) return itemResult;
      return {
        tag: 'fragment',
        props: { children: Array.isArray(itemResult) ? itemResult : [itemResult] },
        componentInstance: {} as any,
        propSubscriptions: [],
        effectSubscriptions: [],
        effectMounts: [],
        effectUnmounts: [],
        propObservables: {},
        parent: null,
        directives: {},
        destroy() { destroyElement(this) },
        allElements: new Subject(),
        isFrozen: false,
        isDestroyed: false
      };
    }

    const isArraySignal = (signal: any): signal is WritableArraySignal<T[]> =>
      Array.isArray(signal());

    /**
     * Gives a tracked element, already drawn, the value of its new item: its props follow the signals of the new item (the old
     * subscriptions read the old item), and its children, when they have the same shape, take the props of the new children.
     */
    const patchTrackedElement = (target: Element, source: Element) => {
      if ((source as any)[COMPONENT_LEVELS] > 1) {
        patchTrackedComponent(target, source);
        disposeUnmountedTree(source);
        return;
      }
      const nextProps = { ...source.props };
      patchTrackedChildren(target.props.children, source.props.children);

      patchDefinePropsSignals(target, source);

      if (target.props.context) {
        nextProps.context = target.props.context;
      }
      // The target keeps its own mounted children: the source tree was never
      // mounted, so adopting its children would orphan the mounted ones.
      nextProps.children = target.props.children;

      target.propSubscriptions?.forEach((sub) => sub.unsubscribe());
      target.propSubscriptions = [];
      // Updates kept while the element is frozen come from the old item
      target.pendingUpdates = undefined;
      target.props = nextProps;
      target.propObservables = source.propObservables;
      if (source.propObservables) {
        // Children are patched above and the context stays the target's: only the other props follow the new item
        const { children: _children, context: _context, ...propObservables } = source.propObservables as Props;
        bindElementProps(target, propObservables);
      }
      target.componentInstance.onUpdate?.(target.props);
      (target.componentInstance as any).setEventHandlers?.(target.props);
      Object.entries(target.directives).forEach(([name, directive]) => {
        if (name in target.props) {
          directive.onUpdate?.(target.props[name], target);
        }
      });

      // Release the whole throwaway tree (display objects, directives,
      // nested subscriptions), not only its top-level subscriptions.
      disposeUnmountedTree(source);
    };

    /**
     * A component has a state of its own (its signals, read by its content and written by its events), and the source has
     * another one: the target keeps its content as it is, and only receives the new values given to the component.
     */
    const patchTrackedComponent = (target: Element, source: Element) => {
      const sourceInputs = (source as any)[COMPONENT_PROPS] ?? {};
      const targetInputs = (target as any)[COMPONENT_PROPS] ?? {};
      patchDefinePropsSignals(target, source);
      // Children written in the loop, between the tags of the component
      patchTrackedChildren(targetInputs.children, sourceInputs.children);

      // Some components read their callbacks in the props when the event happens
      Object.entries(sourceInputs).forEach(([key, value]) => {
        if (typeof value === "function" && !isSignal(value)) targetInputs[key] = value;
      });

      // Values without signal: they can only come from the props. A function of the component (alone, or in an object such
      // as `drag`) is left out: the one of the source writes in the state of the source.
      const inputs = Object.values(sourceInputs);
      const nextProps: Props = {};
      Object.entries(source.propObservables ?? {}).forEach(([key, value]) => {
        if (key === "children" || key === "context" || hasSignal(value)) return;
        if (hasOwnFunction(value, inputs)) return;
        nextProps[key] = value;
      });
      Object.assign(target.props, nextProps);
      target.componentInstance.onUpdate?.(nextProps);
      (target.componentInstance as any).setEventHandlers?.(nextProps);
      Object.entries(target.directives).forEach(([name, directive]) => {
        if (name in nextProps) directive.onUpdate?.(nextProps[name], target);
      });
    };

    /**
     * Patches the children of a tracked element one by one when both trees have the same number of children. A child which
     * is not the same component, or which is a flow (`cond`, `loop`), stays as it is.
     */
    const patchTrackedChildren = (targetChildren: any, sourceChildren: any) => {
      if (!targetChildren || !sourceChildren) return;
      const targetList = Array.isArray(targetChildren) ? targetChildren : [targetChildren];
      const sourceList = Array.isArray(sourceChildren) ? sourceChildren : [sourceChildren];
      if (targetList.length !== sourceList.length) return;
      targetList.forEach((child, index) => {
        const sourceChild = sourceList[index];
        const updateHotProps = child?.[HOT_COMPONENT_UPDATE_PROPS];
        const hotProps = sourceChild?.[HOT_COMPONENT_PROPS];
        if (typeof updateHotProps === "function" && hotProps !== undefined) {
          updateHotProps(hotProps);
        } else if (isElement(child) && isElement(sourceChild) && child.tag === sourceChild.tag) {
          patchTrackedElement(child, sourceChild);
        }
      });
    };

    const trackElement = (element: Element, key: string | number, item: T, index: number | string) => {
      elementMap.set(key, element);
      renderedFrom.set(element, options.track ? { key, item, index } : key);
    };

    const keyOf = (element: Element) => {
      const entry = renderedFrom.get(element);
      return typeof entry === "object" ? entry.key : entry;
    };

    const createItemElement = (item: T, index: number | string): Element | null => {
      const element = ensureElement(createItem(item, index));
      if (element) {
        trackElement(element, getTrackKey(item, index), item, index);
      }
      return element;
    };

    /**
     * Brings an existing tracked element up to date with `item`.
     * `createElementFn` only runs when the item reference (or its index, for
     * callbacks that read it) changed since the element was last rendered.
     */
    const updateTrackedElement = (existing: Element, key: string | number, item: T, index: number | string) => {
      const previous = renderedFrom.get(existing) as RenderedFrom | undefined;
      const unchanged = previous
        && previous.item === item
        && (!usesIndex || previous.index === index);

      if (!unchanged) {
        const nextElement = ensureElement(createItem(item, index));
        if (nextElement) {
          patchTrackedElement(existing, nextElement);
        }
      }

      elementMap.set(key, existing);
      if (previous) {
        previous.key = key;
        previous.item = item;
        previous.index = index;
      } else {
        renderedFrom.set(existing, { key, item, index });
      }
    };

    const removeElementFromMap = (element: Element) => {
      const key = keyOf(element);
      renderedFrom.delete(element);
      if (key !== undefined && elementMap.get(key) === element) {
        elementMap.delete(key);
      }
    };

    const rebuildArrayElements = (items: T[] | undefined | null) => {
      if (!options.track) {
        elements.forEach(el => destroyElement(el));
        elements = [];
        elementMap.clear();
        renderedFrom.clear();

        if (items) {
          items.forEach((item, index) => {
            const element = createItemElement(item, index);
            if (element) {
              elements.push(element);
            }
          });
        }
        return;
      }

      const previousMap = elementMap;
      const nextElements: Element[] = [];
      const usedElements = new Set<Element>();
      elementMap = new Map<string | number, Element>();

      if (items) {
        items.forEach((item, index) => {
          const key = getTrackKey(item, index);
          const existing = previousMap.get(key);

          // A duplicated key must not mount the same element twice
          if (existing && !usedElements.has(existing)) {
            updateTrackedElement(existing, key, item, index);
            nextElements.push(existing);
            usedElements.add(existing);
            return;
          }

          const nextElement = createItemElement(item, index);
          if (nextElement) {
            nextElements.push(nextElement);
            usedElements.add(nextElement);
          }
        });
      }

      elements.forEach((element) => {
        if (!usedElements.has(element)) {
          destroyElement(element);
          renderedFrom.delete(element);
        }
      });

      elements = nextElements;
    };

    return new Observable<FlowResult>(subscriber => {
      const subscription = isArraySignal(itemsSubject)
        ? itemsSubject.observable.subscribe(change => {
          if (isFirstSubscription) {
            isFirstSubscription = false;
            rebuildArrayElements(itemsSubject());
            subscriber.next({
              elements: [...elements],
              reorder: Boolean(options.track)
            });
            return;
          }

          // Handle computed signals that emit array values directly (not ArrayChange objects)
          // When a computed emits, `change` is the array itself, not an object with `type`
          const isDirectArrayChange = Array.isArray(change) || (change && typeof change === 'object' && !('type' in change));

          if (change.type === 'init' || change.type === 'reset' || isDirectArrayChange) {
            rebuildArrayElements(itemsSubject());
          } else if (change.type === 'add' && change.index !== undefined) {
            const newElements = change.items.map((item, i) =>
              createItemElement(item as T, change.index! + i)
            ).filter((el): el is Element => el !== null);

            elements.splice(change.index, 0, ...newElements);
          } else if (change.type === 'remove' && change.index !== undefined) {
            const removed = elements.splice(change.index, 1);
            removed.forEach(el => {
              destroyElement(el)
              removeElementFromMap(el);
            });
          } else if (change.type === 'update' && change.index !== undefined && change.items.length === 1) {
            const index = change.index;
            const newItem = change.items[0];
            const key = getTrackKey(newItem as T, index);

            // Check if the previous item at this index was effectively undefined or non-existent
            if (index >= elements.length || elements[index] === undefined || !elementMap.has(key)) {
              // Treat as add operation
              const newElement = createItemElement(newItem as T, index);
              if (newElement) {
                elements.splice(index, 0, newElement); // Insert at the correct index
                // Adjust indices in elementMap for subsequent elements might be needed if map relied on exact indices
                // This simple implementation assumes keys are stable or createElementFn handles context correctly
              } else {
                console.warn(`Element creation returned null for index ${index} during add-like update.`);
              }
            } else {
              // Treat as a standard update operation
              const oldElement = elementMap.get(key) ?? elements[index];
              const newElement = options.track && oldElement
                ? null
                : createItemElement(newItem as T, index);
              if (options.track && oldElement) {
                updateTrackedElement(oldElement, key, newItem as T, index);
                elements[index] = oldElement;
              } else if (newElement) {
                destroyElement(oldElement)
                removeElementFromMap(oldElement);
                elements[index] = newElement;
              } else {
                // Handle case where new element creation returns null
                destroyElement(oldElement)
                removeElementFromMap(oldElement);
                elements.splice(index, 1);
                elementMap.delete(key);
              }
            }
          }

          subscriber.next({
            elements: [...elements], // Create a new array to ensure change detection
            reorder: Boolean(options.track)
          });
        })
        : (itemsSubject as WritableObjectSignal<T>).observable.subscribe(change => {
          const key = change.key as string | number
          if (isFirstSubscription) {
            isFirstSubscription = false;
            elements.forEach(el => destroyElement(el));
            elements = [];
            elementMap.clear();

            const items = (itemsSubject as WritableObjectSignal<T>)();
            if (items) {
              Object.entries(items).forEach(([key, value]) => {
                const element = ensureElement(createItem(value as T, key));
                if (element) {
                  elements.push(element);
                  elementMap.set(key, element);
                }
              });
            }
            subscriber.next({
              elements: [...elements]
            });
            return;
          }

          if (change.type === 'init' || change.type === 'reset') {
            elements.forEach(el => destroyElement(el));
            elements = [];
            elementMap.clear();

            const items = (itemsSubject as WritableObjectSignal<T>)();
            if (items) {
              Object.entries(items).forEach(([key, value]) => {
                const element = ensureElement(createItem(value as T, key));
                if (element) {
                  elements.push(element);
                  elementMap.set(key, element);
                }
              });
            }
          } else if (change.type === 'add' && change.key && change.value !== undefined) {
            const element = ensureElement(createItem(change.value as T, key));
            if (element) {
              elements.push(element);
              elementMap.set(key, element);
            }
          } else if (change.type === 'remove' && change.key) {
            const index = elements.findIndex(el => elementMap.get(key) === el);
            if (index !== -1) {
              const [removed] = elements.splice(index, 1);
              destroyElement(removed)
              elementMap.delete(key);
            }
          } else if (change.type === 'update' && change.key && change.value !== undefined) {
            const index = elements.findIndex(el => elementMap.get(key) === el);
            if (index !== -1) {
              const oldElement = elements[index];
              destroyElement(oldElement)
              const newElement = ensureElement(createItem(change.value as T, key));
              if (newElement) {
                elements[index] = newElement;
                elementMap.set(key, newElement);
              }
            }
          }

          subscriber.next({
            elements: [...elements] // Create a new array to ensure change detection
          });
        });

      return () => {
        subscription.unsubscribe();
        elements.forEach(el => destroyElement(el));
      };
    });
  }).pipe(shareReplay({ bufferSize: 1, refCount: true }));
}

/**
 * Conditionally creates and destroys elements based on condition signals with support for else if and else.
 *
 * @description This function creates conditional rendering with support for multiple conditions (if/else if/else pattern).
 * It evaluates conditions in order and renders the first matching condition's element.
 * The function maintains full reactivity with signals and ensures proper cleanup of elements.
 *
 * @param {Signal<boolean> | boolean | (() => boolean)} condition - A signal, boolean, or function that determines whether to create an element.
 * @param {Function} createElementFn - A function that returns an element or a promise that resolves to an element.
 * @param {...Array} additionalConditions - Additional conditions for else if and else cases.
 *   Can be:
 *   - A function for else case: `() => Element | Promise<Element>`
 *   - An array for else if case: `[Signal<boolean> | boolean | (() => boolean), () => Element | Promise<Element>]`
 * @returns {Observable} An observable that emits the created element based on the matching condition.
 *
 * @example
 * ```typescript
 * // Simple if/else
 * cond(
 *   signal(isVisible),
 *   () => h(Container),
 *   () => h(Text, { text: 'Hidden' }) // else
 * );
 *
 * // Multiple else if + else
 * cond(
 *   signal(status === 'loading'),
 *   () => h(LoadingSpinner),
 *   [signal(status === 'error'), () => h(ErrorMessage)], // else if
 *   [signal(status === 'success'), () => h(SuccessMessage)], // else if
 *   () => h(DefaultMessage) // else
 * );
 * ```
 */
export function cond(
  condition: Signal<boolean> | boolean | (() => boolean),
  createElementFn: () => Element | Promise<Element>,
  ...additionalConditions: Array<
    | (() => Element | Promise<Element>) // else final
    | [Signal<boolean> | boolean | (() => boolean), () => Element | Promise<Element>] // else if
  >
): FlowObservable {
  let currentElement: Element | null = null;
  let currentConditionIndex = -1;

  // Parse additional conditions
  const elseIfConditions: Array<{
    condition: Signal<boolean>;
    elementFn: () => Element | Promise<Element>;
  }> = [];
  let elseElementFn: (() => Element | Promise<Element>) | null = null;

  // Convert function conditions to computed signals
  const convertConditionToSignal = (cond: Signal<boolean> | boolean | (() => boolean)): Signal<boolean> => {
    if (isSignal(cond)) {
      return cond as Signal<boolean>;
    } else if (typeof cond === 'function') {
      return computed(cond as () => boolean);
    } else {
      return signal(cond as boolean);
    }
  };

  // Process additional conditions
  for (const param of additionalConditions) {
    if (Array.isArray(param)) {
      // else if case: [condition, elementFn]
      elseIfConditions.push({
        condition: convertConditionToSignal(param[0]),
        elementFn: param[1],
      });
    } else if (typeof param === 'function') {
      // else case: elementFn (should be the last one)
      elseElementFn = param;
      break; // Stop processing after else
    }
  }

  // Collect all conditions with their element functions
  const allConditions = [
    { condition: convertConditionToSignal(condition), elementFn: createElementFn },
    ...elseIfConditions,
  ];

  // All conditions are now signals, so we always use the reactive path.
  // The last content is given again to who comes next: an HTML element listens to its children before the engine mounts them.
  return new Observable<{ elements: Element[], type?: "init" | "remove" }>(subscriber => {
    const subscriptions: Subscription[] = [];

    // Identifies the branch being shown: an element created asynchronously is
    // dropped when the branch changed before it was ready.
    let currentRenderId = 0;

    const show = (element: Element) => {
      currentElement = element;
      subscriber.next({
        type: "init",
        elements: [element],
      });
    };

    const render = (elementFn: () => Element | Promise<Element>, renderId: number) => {
      const created = elementFn();
      if (!isPromise(created)) {
        show(created as Element);
        return;
      }
      from(created as Promise<Element>).subscribe((element) => {
        if (renderId === currentRenderId) show(element);
        else destroyElement(element);
      });
    };

    const evaluateConditions = () => {
      // Find the first matching condition
      let matchingIndex = -1;
      for (let i = 0; i < allConditions.length; i++) {
        const condition = allConditions[i].condition;
        const conditionValue = condition();

        if (conditionValue) {
          matchingIndex = i;
          break;
        }
      }

      // If no condition matches and we have an else, use else
      const shouldUseElse = matchingIndex === -1 && elseElementFn;
      const newConditionIndex = shouldUseElse ? -2 : matchingIndex; // -2 for else, -1 for nothing

      // Only update if the condition changed
      if (newConditionIndex !== currentConditionIndex) {
        // Destroy current element if it exists
        if (currentElement) {
          destroyElement(currentElement);
          currentElement = null;
        }

        currentConditionIndex = newConditionIndex;

        const renderId = ++currentRenderId;

        if (shouldUseElse) {
          render(elseElementFn!, renderId);
        } else if (matchingIndex >= 0) {
          render(allConditions[matchingIndex].elementFn, renderId);
        } else {
          // No matching condition and no else
          subscriber.next({
            elements: [],
          });
        }
      }
    };

    // Subscribe to all signal conditions
    allConditions.forEach(({ condition }) => {
      const signalCondition = condition as WritableObjectSignal<boolean>;
      subscriptions.push(
        signalCondition.observable.subscribe(() => {
          evaluateConditions();
        })
      );
    });

    // Initial evaluation
    evaluateConditions();

    // Return cleanup function
    return () => {
      currentRenderId++;
      subscriptions.forEach(sub => sub.unsubscribe());
      if (currentElement) {
        destroyElement(currentElement);
      }
    };
  }).pipe(shareReplay({ bufferSize: 1, refCount: true }));
}
