import { Observable } from "rxjs";
import { destroyElement } from "./reactive";
import { h, type ComponentFunction } from "./signal";
import { isPromise } from "./utils";

export interface LazyOptions {
  /** Component shown while the component loads. It receives the same props, without the children. */
  loading?: ComponentFunction<any>;
  /** Component shown when the loading fails. It receives the reason in its `error` prop. */
  fallback?: ComponentFunction<any>;
}

export type LazyLoader<P> = () => Promise<ComponentFunction<P> | { default: ComponentFunction<P> }>;

export interface LazyComponent<P> {
  (props: P): any;
  /**
   * Loads the component without showing it. The returned promise rejects when
   * the loading fails; ignoring it does not raise an unhandled rejection.
   */
  preload(): Promise<void>;
}

/**
 * Creates a component whose code is loaded the first time it is shown.
 *
 * The loaded component is kept: the next ones are created without waiting. A
 * failed loading is not kept, so the next display tries again.
 *
 * @param loader - Function that imports the component
 * @param options - Components to show while loading and after a failure
 * @returns A component, with a `preload()` function
 * @example
 * ```ts
 * const GameMap = lazy(() => import('./map.ce'), {
 *   loading: Spinner,
 *   fallback: LoadError
 * });
 *
 * // Load it ahead of time
 * GameMap.preload();
 * ```
 */
export function lazy<P = any>(loader: LazyLoader<P>, options: LazyOptions = {}): LazyComponent<P> {
  let loaded: ComponentFunction<P> | null = null;
  let pending: Promise<ComponentFunction<P>> | null = null;

  const load = (): Promise<ComponentFunction<P>> => {
    if (loaded) return Promise.resolve(loaded);
    return (pending ??= (async () => {
      try {
        const module: any = await loader();
        const component = module?.default ?? module;
        if (typeof component !== "function") {
          throw new Error("the loader does not give a component. Export it as default");
        }
        loaded = component;
        return component as ComponentFunction<P>;
      } finally {
        pending = null;
      }
    })());
  };

  const LazyComponent = (props: any = {}): any => {
    const { children = [], ...ownProps } = props;
    if (loaded) return h(loaded as ComponentFunction<any>, ownProps, children);

    return new Observable((subscriber) => {
      let disposed = false;
      let childrenUsed = false;
      let current: any = null;

      const show = (element: any) => {
        const previous = current;
        current = element;
        subscriber.next({ elements: [element] });
        if (previous) destroyElement(previous);
      };

      const showComponent = async (create: () => any) => {
        const created = create();
        const element = isPromise(created) ? await created : created;
        if (disposed) destroyElement(element);
        else show(element);
      };

      const fail = (cause: unknown) => {
        if (disposed) return;
        const reason = cause instanceof Error ? cause.message : String(cause);
        const error = new Error(`A lazy component failed to load: ${reason}`);
        (error as any).cause = cause;
        subscriber.error(error);
      };

      if (options.loading) show(h(options.loading, ownProps));

      load()
        .then(
          (component) => {
            if (disposed) return;
            return showComponent(() => {
              childrenUsed = true;
              return h(component as ComponentFunction<any>, ownProps, children);
            });
          },
          (cause) => {
            if (disposed) return;
            if (!options.fallback) throw cause;
            return showComponent(() => h(options.fallback!, { error: cause }));
          }
        )
        .catch(fail);

      return () => {
        disposed = true;
        if (current) destroyElement(current);
        // Created by the parent for a component that was never shown
        if (!childrenUsed) destroyElement(children);
      };
    });
  };

  LazyComponent.preload = () => {
    const preloading = load().then(() => {});
    preloading.catch(() => {});
    return preloading;
  };

  return LazyComponent;
}
