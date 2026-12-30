import {
  Skin,
  Spine as SpineObject,
  type Event as SpineEvent,
  type TrackEntry,
} from "@esotericsoftware/spine-pixi-v8";
import {
  createComponent,
  DisplayObject,
  isElementFrozen,
  registerComponent,
  type ContainerProps,
  type Element,
  type Signal,
} from "canvasengine";
import { Assets, Container } from "pixi.js";

type Value<T> = T | Signal<T>;

export interface SpineProps extends ContainerProps {
  /** URL of the skeleton: a `.skel` or a `.json` file */
  skeleton: Value<string>;
  /** URL of the `.atlas` file. Its images are looked for next to it */
  atlas: Value<string>;
  /** Name of the animation to play. Without a name, the skeleton goes back to its setup pose */
  animation?: Value<string | null | undefined>;
  /** Name of the skin, or several names to wear together */
  skin?: Value<string | string[] | null | undefined>;
  /** Seconds to go from an animation to the next one. @default 0.2 */
  mix?: Value<number>;
  /** Starts the animation again at its end. @default true */
  loop?: Value<boolean>;
  /** `false` stops on the current pose. @default true */
  playing?: Value<boolean>;
  /** Speed of the animations: 2 is twice as fast. @default 1 */
  speed?: Value<number>;
  /** Called each time an animation reaches its end, with its name */
  onComplete?: (animation: string) => void;
  /** Called for each event placed on the timeline of an animation */
  onEvent?: (event: SpineEvent) => void;
  /** Called when the skeleton is loaded, with the object of the Spine runtime: bones, slots, tracks */
  onReady?: (spine: SpineObject) => void;
}

const list = (names: Iterable<{ name: string }>) => [...names].map(({ name }) => `"${name}"`).join(", ") || "none";

export class CanvasSpine extends DisplayObject(Container) {
  #spine: SpineObject | undefined;
  #tick: { unsubscribe(): void } | undefined;
  /** Files asked last: the ones which arrive after a change are forgotten */
  #files = "";
  #animation: string | null | undefined;
  #track: TrackEntry | undefined;
  #skin = "";
  #updating = false;
  #gone = false;

  async onMount(element: Element<any>, index?: number) {
    await super.onMount(element, index);
    this.#tick = element.props.context.tick.observable.subscribe(({ value }: any) => {
      const { playing = true, speed = 1 } = this.fullProps as any;
      if (!playing || !this.#spine || this.#gone || isElementFrozen(element)) return;
      this.#advance((Math.max(0, value?.deltaTime ?? 0) / 1000) * Number(speed));
    });
  }

  onUpdate(props: any) {
    super.onUpdate(props);
    if (this.#gone || !this.getElement()) return;
    const { skeleton, atlas } = this.fullProps as any;
    const files = JSON.stringify([skeleton, atlas]);
    if (skeleton && atlas && files !== this.#files) {
      this.#files = files;
      void this.#load(skeleton, atlas, files);
    } else if (this.#spine) this.#apply();
  }

  async onDestroy(parent: any, afterDestroy?: () => void) {
    this.#gone = true;
    this.#tick?.unsubscribe();
    this.#remove();
    await super.onDestroy(parent, afterDestroy as any);
  }

  async #load(skeleton: string, atlas: string, files: string) {
    const loader = (this.getElement() as any)?.props.context.globalLoader;
    const assetId = loader?.registerAsset(skeleton);
    try {
      await Assets.load([skeleton, atlas]);
      if (this.#gone || this.#files !== files) return;
      // The clock of the engine moves it, not the one of Pixi
      const spine = SpineObject.from({ skeleton, atlas, autoUpdate: false });
      this.#remove();
      this.#spine = spine;
      this.addChild(spine);
      spine.state.addListener({
        complete: (entry: TrackEntry) => {
          if (entry.animation) (this.fullProps as any).onComplete?.(entry.animation.name);
        },
        event: (_entry: TrackEntry, event: SpineEvent) => (this.fullProps as any).onEvent?.(event),
      });
      this.#apply();
      (this.fullProps as any).onReady?.(spine);
    } catch (error) {
      console.error(
        `[CanvasEngine] Spine cannot load "${skeleton}" with "${atlas}". ` +
          `The skeleton must be exported by the same version of Spine (major.minor) as @esotericsoftware/spine-pixi-v8.`,
        error,
      );
    } finally {
      if (assetId) loader.completeAsset(assetId);
    }
  }

  #remove() {
    this.#spine?.destroy();
    this.#spine = undefined;
    this.#animation = undefined;
    this.#track = undefined;
    this.#skin = "";
  }

  /** Gives the props to the skeleton. */
  #apply() {
    const spine = this.#spine!;
    const { animation, skin, mix = 0.2, loop = true } = this.fullProps as any;
    spine.state.data.defaultMix = Math.max(0, Number(mix) || 0);
    const changed = [this.#wear(skin), this.#play(animation ?? null, loop !== false)];
    if (this.#track) this.#track.loop = loop !== false;
    // Shows the change, even when it is not playing. In a callback of the skeleton, its update is not finished
    if (changed.includes(true)) this.#advance(0);
  }

  #advance(seconds: number) {
    if (this.#updating) return;
    this.#updating = true;
    try {
      this.#spine!.update(seconds);
    } finally {
      this.#updating = false;
    }
  }

  #play(animation: string | null, loop: boolean) {
    if (animation === this.#animation) return false;
    const { state, skeleton } = this.#spine!;
    const first = this.#animation === undefined;
    this.#animation = animation;
    this.#track = undefined;
    if (animation === null) {
      if (!first) state.setEmptyAnimation(0, state.data.defaultMix);
      return true;
    }
    if (!skeleton.data.findAnimation(animation)) {
      console.warn(`[CanvasEngine] Spine has no animation "${animation}". It has: ${list(skeleton.data.animations)}`);
      return false;
    }
    this.#track = state.setAnimation(0, animation, loop);
    return true;
  }

  #wear(skin: string | ArrayLike<string> | null | undefined) {
    const names = typeof skin === "string" ? [skin] : Array.from(skin ?? []);
    const key = JSON.stringify(names);
    if (key === (this.#skin || "[]")) return false;
    this.#skin = key;
    const skeleton = this.#spine!.skeleton as any;
    const outfit = new Skin("canvasengine");
    for (const name of names) {
      const part = skeleton.data.findSkin(name);
      if (part) outfit.addSkin(part);
      else console.warn(`[CanvasEngine] Spine has no skin "${name}". It has: ${list(skeleton.data.skins)}`);
    }
    skeleton.setSkin(names.length ? outfit : null);
    // Spine 4.3, then 4.2. The animation gives back its own images at the next update
    if (skeleton.setupPoseSlots) skeleton.setupPoseSlots();
    else skeleton.setSlotsToSetupPose();
    return true;
  }
}

registerComponent("Spine", CanvasSpine);

/**
 * A character animated with Spine.
 *
 * @example
 * ```html
 * <Spine skeleton="hero.skel" atlas="hero.atlas" animation={state} skin="armor" mix={0.2} />
 * ```
 */
export function Spine(props: SpineProps) {
  return createComponent("Spine", props as any);
}
