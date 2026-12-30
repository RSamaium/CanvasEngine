import { type Application, type ApplicationOptions, type AccessibilityOptions } from "pixi.js";
import { Observable, Subscription } from "rxjs";
import { ComponentFunction, h } from "./signal";
import { useProps } from '../hooks/useProps';
import { configureTeardown, registerComponent, type TeardownOptions } from './reactive';
import { layoutsReady, loadLayout, loadLayoutWhenNeeded, registerRenderer } from './layoutLoader';
import { createApplication } from './webgpu';

/**
 * Extended options for bootstrapCanvas that includes component registration configuration.
 * 
 * @property components - Optional mapping of component names to their classes (can include mocks for testing)
 * @property autoRegister - No longer used: each component registers itself when it is imported. `registerAllComponents()` registers all of them.
 * @property preference - `'webgl'` (default) or `'webgpu'`. WebGL is used when WebGPU is not available.
 * @property teardown - How removed element trees are destroyed, see `configureTeardown`.
 * `{ deferred: true }` spreads the destruction of a replaced scene over several frames.
 */
export interface BootstrapOptions extends ApplicationOptions {
  components?: {
    [name: string]: any; // ComponentClass
  };
  /** @deprecated Has no effect: each component registers itself when it is imported */
  autoRegister?: boolean;
  /**
   * When the layout library is downloaded: with the first element which needs it by default, before the start with `true`,
   * never with `false`.
   */
  enableLayout?: boolean;
  teardown?: Partial<TeardownOptions>;
  /** Settings of the HTML tags placed over the `accessible` elements. */
  accessibilityOptions?: Partial<AccessibilityOptions>;
}

type BootstrapResult = {
  canvasElement: any;
  app: Application;
  hmrSubscription?: Subscription;
};

/**
 * Bootstraps a canvas element and renders it to the DOM.
 * 
 * @param rootElement - The HTML element where the canvas will be rendered. Can be null.
 * @param canvas - A Promise that resolves to an Element representing the canvas component.
 * @param options - Optional bootstrap options including ApplicationOptions and component registration configuration.
 * @returns A Promise that resolves to the rendered canvas element.
 * @throws {Error} If the provided element is not a Canvas component.
 * 
 * @example
 * ```typescript
 * // The components used by MyComponent register themselves
 * await bootstrapCanvas(rootElement, MyComponent, {
 *   width: 800,
 *   height: 600
 * });
 * ```
 * 
 * @example
 * ```typescript
 * // With mocks for testing
 * import { mockComponents } from '@canvasengine/testing';
 * await bootstrapCanvas(rootElement, MyComponent, {
 *   components: mockComponents
 * });
 * ```
 */
export const bootstrapCanvas = async (rootElement: HTMLElement | null, canvas: ComponentFunction<any>, options?: BootstrapOptions): Promise<BootstrapResult> => {
  // Extract component registration options
  const { components, autoRegister: _autoRegister, enableLayout, teardown, ...appOptions } = options ?? {};
  if (teardown) {
    configureTeardown(teardown);
  }
  const layoutOptions = (appOptions as ApplicationOptions & {
    layout?: { throttle?: number };
  }).layout;
  if (enableLayout) await loadLayout();
  else if (enableLayout !== false) await loadLayoutWhenNeeded();
  
  // Each component registers itself when it is imported, so a game only contains the ones it uses.
  // The given ones come after, and replace them
  Object.entries(components ?? {}).forEach(([name, componentClass]) => {
    registerComponent(name, componentClass);
  });

  const initOptions = {
    resizeTo: rootElement,
    autoStart: false,
    antialias: true,
    ...appOptions,
    // The tags of the `accessible` elements stay when the mouse moves
    accessibilityOptions: {
      deactivateOnMouseMove: false,
      ...options?.accessibilityOptions,
    },
    layout: {
      throttle: 0,
      ...(layoutOptions ?? {}),
    },
  } as unknown as Partial<ApplicationOptions>;
  const app = await createApplication(initOptions);
  if (enableLayout !== false) await registerRenderer(app.renderer, (initOptions as any).layout);

  const renderCanvasElement = (canvasElement: any) => {
    if (canvasElement.tag != 'Canvas') {
      throw new Error('Canvas is required');
    }
    canvasElement.render(rootElement, app);

    const { backgroundColor } = useProps(canvasElement.props, {
      backgroundColor: 'black'
    });

    app.renderer.background.color = backgroundColor()

    return {
      canvasElement,
      app
    };
  };

  const canvasElement = h(canvas) as any;

  if (canvasElement instanceof Observable) {
    return new Promise<BootstrapResult>((resolve, reject) => {
      let resolved = false;
      let hmrSubscription: Subscription;

      hmrSubscription = canvasElement.subscribe({
        next(value: any) {
          try {
            const nextCanvasElement = value?.elements?.[0] ?? value;
            if (!nextCanvasElement) return;

            const result = renderCanvasElement(nextCanvasElement);

            if (!resolved) {
              resolved = true;
              layoutsReady().then(() => {
                resolve({
                  ...result,
                  hmrSubscription
                });
              });
            }
          } catch (error) {
            reject(error);
          }
        },
        error: reject
      });
    });
  }

  const result = renderCanvasElement(await canvasElement);
  await layoutsReady();
  return result;
};
