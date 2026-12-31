import {
  Assets,
  Particle,
  ParticleContainer as PixiParticleContainer,
  Texture,
  type ColorSource,
  type ParticleProperties,
} from "pixi.js";
import type { Subscription } from "rxjs";
import { createComponent, isElementFrozen, registerComponent, type Element } from "../engine/reactive";
import { DisplayObject } from "./DisplayObject";
import type { DisplayObjectProps } from "./types/DisplayObject";
import type { SignalOrPrimitive } from "./types";

/** What a particle always has. Your own values (`speed`, `life`...) are kept beside them. */
export interface ParticleItem {
  x: number;
  y: number;
  scaleX: number;
  scaleY: number;
  /** Radians */
  rotation: number;
  tint: ColorSource;
  /** 0 to 1 */
  alpha: number;
  anchorX: number;
  anchorY: number;
  texture: Texture;
}

export type ParticleStart<T extends object = Record<string, any>> = Partial<ParticleItem> & { scale?: number } & T;

export interface ParticlesProps<T extends object = any> extends DisplayObjectProps {
  /** Image of the particles. Without it, they are white squares of 1 pixel. */
  image?: SignalOrPrimitive<string>;
  /** Texture of the particles, used instead of `image` */
  texture?: SignalOrPrimitive<Texture>;
  /** Number of particles */
  count?: SignalOrPrimitive<number>;
  /** Gives the first values of a particle, your own values included */
  create?: (index: number) => ParticleStart<T>;
  /**
   * Moves a particle, at each frame. `delta` is the time since the last frame, in seconds.
   * Return `false` to start this particle again with `create`.
   */
  update?: (particle: ParticleItem & T, delta: number, index: number) => void | boolean;
  /**
   * What changes at each frame. By default, everything with `update` and nothing without it. With thousands of particles, tell
   * what `update` really changes: `{ position: true }`.
   */
  dynamicProperties?: ParticleProperties;
}

/** After a pause of the page, the particles do not jump further than this. */
const MAX_DELTA = 0.1;

const DEFAULTS = { scaleX: 1, scaleY: 1, rotation: 0, tint: 0xffffff, alpha: 1, anchorX: 0.5, anchorY: 0.5, x: 0, y: 0 };

export class CanvasParticles extends DisplayObject(PixiParticleContainer) {
  // Pixi gives an empty size to this container: it has no place in a layout
  disableLayout = true;
  #texture: Texture | null = null;
  #image: string | undefined;
  #tick: Subscription | undefined;

  async onMount(element: Element<any>, index?: number) {
    this.#setDynamic(element.props as ParticlesProps);
    await super.onMount(element, index);
    this.#tick = element.props.context.tick.observable.subscribe(({ value }: any) => {
      if (value.deltaTime > 0 && !isElementFrozen(element)) this.#step(Math.min(value.deltaTime / 1000, MAX_DELTA));
    });
  }

  onUpdate(props: any) {
    super.onUpdate(props);
    if (this.destroyed || !this.getElement()) return;

    if (props.create !== undefined && this.#texture) this.removeParticles();
    if (props.texture) this.#setTexture(props.texture);
    else if (props.image !== undefined && props.image !== this.#image) this.#load(props.image);
    else if (!this.#texture && !this.fullProps.image && !this.fullProps.texture) this.#setTexture(Texture.WHITE);
    this.#fill();
  }

  async onDestroy(parent: Element<any>, afterDestroy?: () => void) {
    await super.onDestroy(parent, () => {
      this.#tick?.unsubscribe();
      afterDestroy?.();
    });
  }

  async #load(image: string) {
    this.#image = image;
    const loader = this.getElement()?.props.context.globalLoader;
    const assetId = loader?.registerAsset(image);
    try {
      const texture = await Assets.load(image);
      if (this.destroyed || this.#image !== image) return;
      this.#setTexture(texture);
      this.#fill();
    } catch (error) {
      console.error(`[CanvasEngine] Particles cannot load the image "${image}"`, error);
    } finally {
      if (assetId) loader.completeAsset(assetId);
    }
  }

  #setTexture(texture: Texture) {
    this.#texture = texture;
    this.texture = texture;
    for (const particle of this.particleChildren) particle.texture = texture;
    this.update();
  }

  /** Pixi reads it once, at the first drawing. */
  #setDynamic({ update, dynamicProperties }: ParticlesProps) {
    for (const key in this._properties) {
      this._properties[key].dynamic = dynamicProperties
        ? Boolean(dynamicProperties[key as keyof ParticleProperties])
        : Boolean(update);
    }
  }

  /** Adds or removes particles to have `count` of them. */
  #fill() {
    if (!this.#texture) return;
    const count = Math.max(0, Math.floor(Number(this.fullProps.count ?? 0)) || 0);
    const particles = this.particleChildren;
    if (particles.length > count) this.removeParticles(count);
    if (particles.length === count) return;
    const added: Particle[] = [];
    for (let i = particles.length; i < count; i++) {
      const particle = new Particle(this.#texture);
      this.#start(particle, i);
      added.push(particle);
    }
    for (const particle of added) particles.push(particle);
    this.onViewUpdate();
  }

  #start(particle: any, index: number) {
    const { scale, ...values } = this.fullProps.create?.(index) ?? {};
    Object.assign(particle, DEFAULTS, scale === undefined ? null : { scaleX: scale, scaleY: scale }, values);
  }

  #step(delta: number) {
    const move = this.fullProps.update;
    if (!move || this.destroyed) return;
    const particles = this.particleChildren;
    for (let i = 0; i < particles.length; i++) {
      if (move(particles[i], delta, i) === false) this.#start(particles[i], i);
    }
  }
}

registerComponent("Particles", CanvasParticles);

/**
 * Thousands of small images, moved by a function: snow, sparks, stars, bubbles.
 *
 * @example
 * ```html
 * <Particles image="spark.png" count={5000} create={spawn} update={move} />
 *
 * <script>
 *   const spawn = () => ({ x: Math.random() * 800, y: 0, speed: 40 + Math.random() * 80 })
 *   const move = (particle, delta) => {
 *     particle.y += particle.speed * delta
 *     return particle.y < 600
 *   }
 * </script>
 * ```
 */
export function Particles<T extends object = any>(props: ParticlesProps<T>) {
  return createComponent("Particles", props as any);
}
