import { isSignal, useDefineProps } from "canvasengine";

const resolveValue = (value: any) => (typeof value === "function" ? value() : value);

/**
 * Reads the props named in `defaults` through functions, which give the current value of each prop: the one of a signal or of a
 * function given to the component, or its default while it is `undefined`.
 *
 * A tracked loop keeps the component mounted when its item changes: these functions then read the props of the new item. The
 * other props are in `rest`, as they were given.
 *
 * Each prop goes to `useDefineProps` in a function: an object is not wrapped by a signal, and the signal of the old item is
 * not written with the value of the new one.
 *
 * @example
 * const { props, rest } = useReplaceableProps(options, { speed: 0.5 });
 * tick(() => move(props.speed()));
 * return h(Container, rest);
 */
export function useReplaceableProps<K extends string>(options: any, defaults: Record<K, any>) {
  const given = (isSignal(options) ? (options as any)() : options) ?? {};
  const rest: any = { ...given };
  const getters: Record<string, () => any> = {};
  const keys = Object.keys(defaults) as K[];

  for (const key of keys) {
    const value = given[key];
    getters[key] = () => resolveValue(value);
    delete rest[key];
  }

  const current = useDefineProps(getters)();
  const props = {} as Record<K, () => any>;
  for (const key of keys) {
    props[key] = () => current[key]() ?? defaults[key];
  }
  return { props, rest };
}
