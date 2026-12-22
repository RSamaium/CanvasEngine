import { computed, isComputed, isSignal, signal } from "@signe/reactive";
import type { Element } from "./reactive";

const DEFINE_PROPS_SIGNALS = "__canvasEngineDefinePropsSignals";
const LINK = "__canvasEnginePropLink";

type PropLink = {
  /** The signal given to the component */
  current: any;
  replace(next: any): void;
};

let linksProps = false;

/**
 * Runs `create`, whose components may receive other props later while they stay mounted (an item of a tracked loop, a
 * component replaced by HMR): their computed props can then be replaced, see `linkProp`.
 */
export function withReplaceableProps<T>(create: () => T): T {
  const parent = linksProps;
  linksProps = true;
  try {
    return create();
  } finally {
    linksProps = parent;
  }
}

/**
 * A computed cannot be written: the component reads it through a link, whose target can change.
 * Any other value is returned as it is.
 */
export function linkProp(value: any): any {
  if (!linksProps || !isComputed(value)) return value;
  let version = 0;
  const changes = signal(0);
  const link: PropLink = {
    current: value,
    replace(next: any) {
      link.current = next;
      changes.set(++version);
    },
  };
  const linked: any = computed(() => {
    changes();
    return link.current();
  });
  linked[LINK] = link;
  return linked;
}

/** Gives the link of a signal to another one derived from it. */
export function forwardPropLink(from: any, to: any) {
  if (from?.[LINK]) to[LINK] = from[LINK];
}

const readSignalValue = (value: any) => {
  const callableValueSignal = value?.__canvasEngineCallableSignalValue;
  if (callableValueSignal) return callableValueSignal();
  return isSignal(value) ? value() : value;
};

/** Gives the props received by the component of `source` to the mounted component of `target`. */
export function patchDefinePropsSignals(target: Element, source: Element) {
  const targetSignals = (target as any)[DEFINE_PROPS_SIGNALS];
  const sourceSignals = (source as any)[DEFINE_PROPS_SIGNALS];

  if (!targetSignals || !sourceSignals) {
    return;
  }

  // Two props can share one link, when the component declares the prop
  const replaced = new Set<PropLink>();
  Object.entries(sourceSignals as Record<string, any>).forEach(([key, sourceSignal]) => {
    // The target keeps its mounted children: those of the source are destroyed with it
    if (key === "children") return;
    const targetSignal = targetSignals[key];
    const link: PropLink | undefined = targetSignal?.[LINK];
    if (link) {
      if (replaced.has(link)) return;
      replaced.add(link);
      link.replace(sourceSignal?.[LINK]?.current ?? (isSignal(sourceSignal) ? sourceSignal : () => sourceSignal));
    } else if (targetSignal && typeof targetSignal.set === "function") {
      targetSignal.set(readSignalValue(sourceSignal));
    }
  });
}
