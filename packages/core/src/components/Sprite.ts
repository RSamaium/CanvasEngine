import { howler, withLibrary } from "../engine/libraries";
import { computed, effect, isSignal, Signal } from "@signe/reactive";
import {
  Application,
  Assets,
  Container,
  Sprite as PixiSprite,
  Texture,
} from "pixi.js";
import { Subscription } from "rxjs";
import {
  Element,
  createComponent,
  isElement,
  registerComponent,
  isElementFrozen,
} from "../engine/reactive";
import { arrayEquals, isFunction } from "../engine/utils";
import { DisplayObject } from "./DisplayObject";
import {
  AnimationFrames,
  FrameOptions,
  SpritesheetOptions,
  TextureOptions,
  TransformOptions,
} from "./types/Spritesheet";
import { ComponentFunction } from "../engine/signal";
import { DisplayObjectProps } from "./types/DisplayObject";
import { AnimatedSignal, isAnimatedSignal } from "../engine/animation";
import { Layout } from '@pixi/layout';
import { GlobalAssetLoader } from "../utils/GlobalAssetLoader";
import { cutTexture, getMaxTextureSize } from "../utils/cutTexture";

const log = console.log;

type Image = { image: string };

type TextureOptionsMerging = TextureOptions & {
  spriteWidth: number;
  spriteHeight: number;
  sound?: string;
} & Image &
  TransformOptions;

type FrameOptionsMerging = TextureOptionsMerging & FrameOptions;
type SpritesheetOptionsMerging = TextureOptionsMerging & SpritesheetOptions;
type TransformOptionsAsArray = Pick<
  TransformOptions,
  "anchor" | "scale" | "skew" | "pivot"
>;

type AnimationDataFrames = {
  sprites: FrameOptionsMerging[];
  frames: Texture[][];
  name: string;
  animations: AnimationFrames;
  params: any[];
  data: TextureOptionsMerging;
};

export type HitboxAnchorMode = "top-left" | "center" | "foot";

export type Hitbox = {
  w: number;
  h: number;
  anchorMode?: HitboxAnchorMode;
};

export enum StandardAnimation {
  Stand = "stand",
  Walk = "walk",
}

export class CanvasSprite extends DisplayObject(PixiSprite) {
  public hitbox: Hitbox | null = null;
  public applyTransform: (
    frame: FrameOptionsMerging,
    data: TextureOptionsMerging,
    spritesheet: SpritesheetOptionsMerging
  ) => Partial<FrameOptionsMerging>;
  private spritesheet: SpritesheetOptionsMerging;
  private currentAnimation: AnimationDataFrames | null = null;
  private time: number = 0;
  private frameIndex: number = 0;
  private animations: Map<string, AnimationDataFrames> = new Map();
  private subscriptionTick?: Subscription;
  private subscriptionSheet: Subscription[] = [];
  private sheetParams: any = {};
  private sheetCurrentAnimation: string = StandardAnimation.Stand;
  private app: Application | null = null;
  onFinish: () => void;
  private globalLoader: GlobalAssetLoader | null = null;
  private trackedAssetIds: Set<string> = new Set();
  // Set as soon as the teardown starts: `destroyed` only becomes true once
  // `onDestroy` has resolved, and pending loads must stop before that.
  private disposing = false;

  get renderer() {
    return this.app?.renderer;
  }

  /**
   * Whether the sprite is being or has been destroyed. Async initialization
   * checks it after each `await` so a torn down sprite is never updated.
   */
  private get isDisposed(): boolean {
    return this.disposing || this.destroyed;
  }

  /**
   * Registers an image in the global loader, if any, and returns its asset id.
   */
  private trackAsset(image: string): string | null {
    if (!this.globalLoader) return null;
    const assetId = this.globalLoader.registerAsset(image);
    this.trackedAssetIds.add(assetId);
    return assetId;
  }

  /**
   * Reports the progress of a tracked asset. Ignored once the asset is no
   * longer tracked, i.e. after the sprite has been destroyed.
   */
  private reportAssetProgress(assetId: string | null, progress: number) {
    if (!this.globalLoader || !assetId || !this.trackedAssetIds.has(assetId)) return;
    this.globalLoader.updateProgress(assetId, progress);
  }

  private completeAsset(assetId: string | null) {
    if (!this.globalLoader || !assetId || !this.trackedAssetIds.has(assetId)) return;
    this.globalLoader.completeAsset(assetId);
  }

  private currentAnimationContainer: Container | null = null;

  /**
   * Auto-detects image dimensions by loading the image and reading its natural size
   * This is used when width/height are not explicitly provided in the spritesheet definition
   * 
   * @param imagePath - Path to the image file
   * @returns Object containing the detected width and height of the image
   * 
   * @example
   * ```typescript
   * const { width, height } = await sprite.detectImageDimensions('path/to/image.png');
   * // width: 256, height: 128
   * ```
   */
  private async detectImageDimensions(imagePath: string): Promise<{ width: number; height: number }> {
    if (!imagePath || typeof imagePath !== 'string' || imagePath.trim() === '') {
      throw new Error(`Invalid image path provided to detectImageDimensions: ${imagePath}`);
    }

    const assetId = this.trackAsset(imagePath);
    const texture = await Assets.load(imagePath, (progress) => {
      this.reportAssetProgress(assetId, progress);
    });
    this.completeAsset(assetId);

    return {
      width: texture.width,
      height: texture.height,
    };
  }

  /**
   * Creates textures from a spritesheet image by cutting it into frames
   * Automatically detects image dimensions if width/height are not provided
   * 
   * @param options - Texture options containing image path, dimensions, and frame configuration
   * @returns A 2D array of textures organized by rows and columns
   * 
   * @example
   * ```typescript
   * // With explicit dimensions
   * const textures = await sprite.createTextures({
   *   image: 'path/to/image.png',
   *   width: 256,
   *   height: 128,
   *   framesWidth: 4,
   *   framesHeight: 2,
   *   spriteWidth: 64,
   *   spriteHeight: 64
   * });
   * 
   * // Without dimensions (automatically detected)
   * const textures = await sprite.createTextures({
   *   image: 'path/to/image.png',
   *   framesWidth: 4,
   *   framesHeight: 2,
   *   spriteWidth: 64,
   *   spriteHeight: 64
   * });
   * ```
   */
  private async createTextures(
    options: Required<TextureOptionsMerging>
  ): Promise<Texture[][]> {
    let { width, height, framesHeight, framesWidth, image, offset } = options;

    if (!image || typeof image !== 'string' || image.trim() === '') {
      console.warn('Invalid image path provided to createTextures:', image);
      return [];
    }

    const assetId = this.trackAsset(image);
    const texture = await Assets.load(image, (progress) => {
      this.reportAssetProgress(assetId, progress);
    });
    this.completeAsset(assetId);
    if (this.isDisposed) return [];

    // Auto-detect width and height from the image if not provided
    if (!width || width <= 0) {
      width = texture.width;
      options.width = width;
    }
    if (!height || height <= 0) {
      height = texture.height;
      options.height = height;
    }

    const spriteWidth = options.spriteWidth;
    const spriteHeight = options.spriteHeight;
    const frames: Texture[][] = [];
    const offsetX = (offset && offset.x) || 0;
    const offsetY = (offset && offset.y) || 0;
    for (let i = 0; i < framesHeight; i++) {
      frames[i] = [];
      for (let j = 0; j < framesWidth; j++) {
        const rectX = j * spriteWidth + offsetX;
        const rectY = i * spriteHeight + offsetY;
        if (rectY > height) {
          throw log(
            `Warning, there is a problem with the height of the "${this.id}" spritesheet. When cutting into frames, the frame exceeds the height of the image.`
          );
        }
        if (rectX > width) {
          throw log(
            `Warning, there is a problem with the width of the "${this.id}" spritesheet. When cutting into frames, the frame exceeds the width of the image.`
          );
        }
        frames[i].push(
          cutTexture(texture.source, rectX, rectY, spriteWidth, spriteHeight, getMaxTextureSize(this.renderer))
        );
      }
    }
    return frames;
  }

  private async createAnimations() {
    const { textures } = this.spritesheet;
    if (!textures) {
      return;
    }
    for (let animationName in textures) {
      const props: (keyof TextureOptionsMerging)[] = [
        "width",
        "height",
        "framesHeight",
        "framesWidth",
        "rectWidth",
        "rectHeight",
        "offset",
        "image",
        "sound",
      ];
      const parentObj = props.reduce(
        (prev, val) => ({ ...prev, [val]: this.spritesheet[val] }),
        {}
      );
      const optionsTextures: TextureOptionsMerging = {
        ...parentObj,
        ...textures[animationName],
      } as any;
      const {
        rectWidth,
        width: widthOption = 0,
        framesWidth = 1,
        rectHeight,
        height: heightOption = 0,
        framesHeight = 1,
        image,
      } = optionsTextures;

      // Auto-detect width and height from the image if not provided
      let width = widthOption;
      let height = heightOption;

      if (image && ((!width || width <= 0) || (!height || height <= 0))) {
        const dimensions = await this.detectImageDimensions(image);
        if (this.isDisposed) return;
        if (!width || width <= 0) {
          width = dimensions.width;
          optionsTextures.width = width;
        }
        if (!height || height <= 0) {
          height = dimensions.height;
          optionsTextures.height = height;
        }
      }

      optionsTextures.spriteWidth = rectWidth ? rectWidth : width / framesWidth;
      optionsTextures.spriteHeight = rectHeight
        ? rectHeight
        : height / framesHeight;
      const frames = await this.createTextures(
        optionsTextures as Required<TextureOptionsMerging>
      );
      if (this.isDisposed) return;
      this.animations.set(animationName, {
        frames,
        name: animationName,
        animations: textures[animationName].animations,
        params: [],
        data: optionsTextures,
        sprites: [],
      });
    }
  }

  async onMount(params: Element<any>) {
    // Set #element manually for freeze checking before calling super.onMount
    // We need to set it early so update() can check freeze state
    (this as any)['#element'] = params;
    
    const { props, propObservables } = params;
    const tick: Signal = props.context.tick;
    const sheet = props.sheet ?? {};
    const definition = props.sheet?.definition ?? {};
    this.app = props.context.app();
    // Get global loader from context if available
    this.globalLoader = props.context?.globalLoader || null;
    if (sheet?.onFinish) {
      this.onFinish = sheet.onFinish;
    }
    // An object signal emits a wrapper ({ type, value: Tick }), not the tick itself
    this.subscriptionTick = tick.observable.subscribe((payload: any) => {
      if (this.destroyed) return
      this.update(payload && typeof payload === "object" && "value" in payload ? payload.value : payload);
    });
    if (definition) {
      const resolvedDefinition = definition instanceof Promise ? await definition : definition;
      if (this.isDisposed) return;
      this.spritesheet = resolvedDefinition.value ?? resolvedDefinition;
      await this.createAnimations();
      if (this.isDisposed) return;
    }
    if (sheet?.params) {
      this.sheetParams = sheet.params;
    }
    if (sheet?.playing && this.has(sheet.playing)) {
      this.sheetCurrentAnimation = sheet.playing;
      this.play(this.sheetCurrentAnimation, [this.sheetParams]);
    }
    if (sheet.params) {
      for (let key in propObservables?.sheet["params"]) {
        const value = propObservables?.sheet["params"][key] as Signal;
        if (isSignal(value)) {
          this.subscriptionSheet.push(
            value.observable.subscribe(() => {
              // Frozen: keep the latest value, replayed on unfreeze
              this.whenNotFrozen(`sheet.params.${key}`, () => {
                if (this.animations.size == 0) return;
                if (!this.has(this.sheetCurrentAnimation)) return;
                this.play(this.sheetCurrentAnimation, [{ ...this.sheetParams, [key]: value() }]);
              });
            })
          );
        } else {
          if (!this.has(this.sheetCurrentAnimation)) continue;
          this.play(this.sheetCurrentAnimation, [{ ...this.sheetParams, [key]: value }]);
        }
      }
    }

    const isMoving = computed(() => {
      const { x, y } = propObservables ?? {};
      if (!x || !y) return false;
      const xSignal = x as AnimatedSignal<any>;
      const ySignal = y as AnimatedSignal<any>;
      const isMovingX =
        isAnimatedSignal(xSignal) &&
        xSignal.animatedState().current !== xSignal.animatedState().end;
      const isMovingY =
        isAnimatedSignal(ySignal) &&
        ySignal.animatedState().current !== ySignal.animatedState().end;
      return isMovingX || isMovingY;
    });

    effect(() => {
      const _isMoving = isMoving();

      if (!this.isMounted) return;

      this.whenNotFrozen("sheet.moving", () => {
        const animationName = this.getMovementAnimationName(_isMoving);
        if (!animationName) return;

        this.sheetCurrentAnimation = animationName;
        if (this.spritesheet) this.play(this.sheetCurrentAnimation, [this.sheetParams]);
      });
    });
    super.onMount(params);
  }

  /**
   * Runs `apply` now, or, while the element or one of its ancestors is frozen,
   * keeps it as a pending update that replays when the freeze ends.
   */
  private whenNotFrozen(key: string, apply: () => void) {
    const element = this.getElement();
    if (element && isElementFrozen(element)) {
      (element.pendingUpdates ??= new Map()).set(key, apply);
      return;
    }
    element?.pendingUpdates?.delete(key);
    apply();
  }

  async onUpdate(props) {
    if (this.destroyed) return
    super.onUpdate(props);

    // Initialize globalLoader from context if not already set
    if (!this.globalLoader && props.context?.globalLoader) {
      this.globalLoader = props.context.globalLoader;
    }

    const setTexture = async (image: string) => {
      if (!image || typeof image !== 'string' || image.trim() === '') {
        console.warn('Invalid image path provided to setTexture:', image);
        return null;
      }

      const assetId = this.trackAsset(image);
      const onProgress = this.fullProps.loader?.onProgress;
      const texture = await Assets.load(image, (progress) => {
        if (this.isDisposed) return;
        this.reportAssetProgress(assetId, progress);
        // Call local loader callback if provided
        if (onProgress) onProgress(progress);
        if (progress == 1) {
          this.completeAsset(assetId);
          const onComplete = this.fullProps.loader?.onComplete;
          if (onComplete) {
            // hack to memoize the texture
            setTimeout(() => {
              onComplete(texture);
            });
          }
        }
      });

      return this.isDisposed ? null : texture
    }

    const sheet = props.sheet
    const definition = props.sheet?.definition ?? {};

    if (definition?.type === 'reset') {
      const resolvedValue = definition.value instanceof Promise ? await definition.value : definition.value;
      if (this.isDisposed) return;
      this.spritesheet = resolvedValue ?? definition;
      await this.resetAnimations();
      if (this.isDisposed) return;
    }

    if (sheet?.params) this.sheetParams = sheet?.params;

    if (sheet?.playing && this.isMounted && this.spritesheet && this.animations.size > 0) {
      this.sheetCurrentAnimation = sheet?.playing;
      this.play(this.sheetCurrentAnimation, [this.sheetParams]);
    }

    if (props.hitbox !== undefined) {
      this.hitbox = this.normalizeHitbox(props.hitbox);
    }

    if (props.scaleMode) this.baseTexture.scaleMode = props.scaleMode;
    else if (props.image && this.fullProps.rectangle === undefined) {
      const texture = await setTexture(this.fullProps.image);
      if (texture) {
        this.showTexture(texture);
      }
    } else if (props.texture) {
      if (isElement(props.texture)) {
        const textureInstance = props.texture.componentInstance;
        textureInstance.subjectInit
          .subscribe()
        this.showTexture(this.renderer?.generateTexture(props.texture.componentInstance));
      } else {
        this.showTexture(props.texture);
      }
    }
    if (props.rectangle !== undefined) {
      const { x, y, width, height } = props.rectangle?.value ?? props.rectangle;
      const texture = await setTexture(this.fullProps.image);
      if (texture) {
        this.showTexture(cutTexture(texture.source, x, y, width, height, getMaxTextureSize(this.renderer)));
      }
    }

    if (this.isDisposed) return;
    if (this.hitbox && !this.spritesheet) {
      this.applyHitboxAnchor(this.texture.width, this.texture.height);
    }
  }

  /** The layout scales the sprite for the size of its texture, and does not see that the texture changed. */
  private showTexture(texture: any) {
    this.texture = texture;
    (this.layout as any)?.forceUpdate?.();
  }

  async onDestroy(parent: Element, afterDestroy: () => void): Promise<void> {
    this.disposing = true;
    const _afterDestroy = async () => {
      // Clean up tracked assets from global loader
      if (this.globalLoader) {
        this.trackedAssetIds.forEach((assetId) => {
          this.globalLoader!.removeAsset(assetId);
        });
        this.trackedAssetIds.clear();
      }
      this.subscriptionSheet.forEach((sub) => sub.unsubscribe());
      // Not set on a sprite never mounted, such as the ones of a loop item drawn only to update another one
      this.subscriptionTick?.unsubscribe();
      if (this.currentAnimationContainer && this.parent instanceof Container) {
        this.parent.removeChild(this.currentAnimationContainer);
      }
      if (afterDestroy) {
        afterDestroy();
      }
    };
    await super.onDestroy(parent, _afterDestroy);
  }

  has(name: string): boolean {
    return this.animations.has(name);
  }

  get(name: string): AnimationDataFrames {
    return this.animations.get(name) as AnimationDataFrames;
  }

  isPlaying(name?: string): boolean {
    if (!name) return !!this.currentAnimation;
    if (this.currentAnimation == null) return false;
    return this.currentAnimation.name == name;
  }

  private getFirstAnimationName(): string | undefined {
    return this.animations.keys().next().value;
  }

  private getPlayableAnimationName(preferred?: string): string | undefined {
    if (preferred && this.has(preferred)) {
      return preferred;
    }
    return this.getFirstAnimationName();
  }

  private getMovementAnimationName(isMoving: boolean): string | undefined {
    const standardAnimation = isMoving
      ? StandardAnimation.Walk
      : StandardAnimation.Stand;

    if (this.has(standardAnimation)) {
      return standardAnimation;
    }

    if (this.sheetCurrentAnimation && this.has(this.sheetCurrentAnimation)) {
      return this.sheetCurrentAnimation;
    }

    if (this.currentAnimation?.name && this.has(this.currentAnimation.name)) {
      return this.currentAnimation.name;
    }
  }

  stop() {
    this.currentAnimation = null;
  }

  play(name: string, params: any[] = []) {
    // A destroyed Pixi sprite has null transforms: `update()` would crash
    if (this.destroyed) return;
    const animParams = this.currentAnimation?.params;

    if (this.isPlaying(name) && arrayEquals(params, animParams || [])) return;

    const animation = this.get(name);

    if (!animation) {
      throw new Error(
        `Impossible to play the ${name} animation because it doesn't exist on the "${this.id}" spritesheet`
      );
    }

    const cloneParams = structuredClone(params);

    this.removeChildren();
    animation.sprites = [];
    this.currentAnimation = animation;
    this.currentAnimation.params = cloneParams;
    this.time = 0;
    this.frameIndex = 0;
    let animations: any = animation.animations;
    animations = isFunction(animations)
      ? (animations as Function)(...cloneParams)
      : animations;

    this.currentAnimationContainer = new Container();

    for (let container of animations as FrameOptionsMerging[][]) {
      const sprite = new PixiSprite();
      for (let frame of container) {
        this.currentAnimation.sprites.push(frame);
      }
      this.currentAnimationContainer.addChild(sprite);
    }

    const sound = this.currentAnimation.data.sound;

    if (sound) {
      withLibrary(howler, "The sound library", ({ Howl }) => {
        new Howl({
          src: sound,
          autoplay: true,
          loop: false,
          volume: 1,
        });
      });
    }

    // Updates immediately to avoid flickering
    this.update({
      deltaRatio: 0,
    });
  }

  /**
   * Resets the sprite by destroying and recreating all animations
   * This method clears the current animation state, destroys existing textures,
   * and recreates all animations from the spritesheet
   * 
   * @example
   * ```typescript
   * // Reset all animations to their initial state
   * sprite.resetAnimations();
   * 
   * // Reset and then play a specific animation
   * await sprite.resetAnimations();
   * sprite.play('walk');
   * ```
   */
  async resetAnimations(): Promise<void> {
    // Stop current animation
    this.stop();

    // Clear all animations and textures
    this.animations.clear();

    // Reset animation state
    this.currentAnimation = null;
    this.currentAnimationContainer = null;
    this.time = 0;
    this.frameIndex = 0;

    // Clear children
    this.removeChildren();

    // Recreate animations from spritesheet
    if (this.spritesheet) {
      await this.createAnimations();
      if (this.isDisposed) return;
      const animationName = this.getPlayableAnimationName(this.sheetCurrentAnimation);
      if (animationName) {
        this.sheetCurrentAnimation = animationName;
        this.play(animationName, [this.sheetParams]);
      }
    }
  }

  update(input: { deltaRatio?: number; deltaTime?: number } | { type: "reset"; value: { deltaRatio?: number; deltaTime?: number } }) {
    // A custom tick signal can hold a plain number, which carries no timing
    const payload: any = input && typeof input === "object" ? input : {};
    const tick = "value" in payload ? payload.value ?? {} : payload;
    const deltaRatio = typeof tick.deltaTime === "number"
      ? tick.deltaTime * 60 / 1000
      : tick.deltaRatio;
    // Block animation update if element is frozen
    const element = this.getElement();
    if (element && isElementFrozen(element)) {
      return;
    }
    
    if (
      !this.isPlaying() ||
      !this.currentAnimation ||
      !this.currentAnimationContainer
    )
      return;

    const self = this;
    const { frames, sprites, data } = this.currentAnimation;
    let frame = sprites[this.frameIndex];
    const nextFrame = sprites[this.frameIndex + 1];

    for (let _sprite of this.currentAnimationContainer.children) {
      const sprite = _sprite as PixiSprite;

      if (!frame || frame.frameY == undefined || frame.frameX == undefined) {
        continue;
      }

      this.texture = frames[frame.frameY][frame.frameX];

      const getVal = <T extends keyof TransformOptions>(
        prop: T
      ): TransformOptions[T] | undefined => {
        return frame[prop] ?? data[prop] ?? this.spritesheet[prop];
      };

      const applyTransform = <T extends keyof TransformOptionsAsArray>(
        prop: T
      ): void => {
        const val = getVal<T>(prop);
        if (val) {
          this[prop as string].set(...val!);
        }
      };

      function applyTransformValue<T extends keyof TransformOptions>(prop: T);
      function applyTransformValue<T extends keyof TransformOptions>(
        prop: string,
        alias: T
      );
      function applyTransformValue<T extends keyof TransformOptions>(
        prop: T,
        alias?: T
      ): void {
        const optionProp = alias || prop;
        const val = getVal<T>(optionProp);
        if (val !== undefined) {
          self[prop as string] = val;
        }
      }

      if (this.applyTransform) {
        frame = {
          ...frame,
          ...this.applyTransform(frame, data, this.spritesheet),
        };
      }

      const realSize = getVal<"spriteRealSize">("spriteRealSize");

      if (frame.sound) {
        //RpgSound.get(frame.sound).play()
      }

      this.applyHitboxAnchor(data.spriteWidth, data.spriteHeight, realSize);

      applyTransform("anchor");
      applyTransform("scale");
      applyTransform("skew");
      applyTransform("pivot");

      applyTransformValue("alpha", "opacity");
      applyTransformValue("x");
      applyTransformValue("y");
      applyTransformValue("angle");
      applyTransformValue("rotation");
      applyTransformValue("visible");
    }

    // deltaRatio is expressed in 1/60s ticks, so the animation lasts the same
    // time whatever the frame rate
    const elapsed = Number.isFinite(deltaRatio) && deltaRatio >= 0 ? deltaRatio : 1;

    if (!nextFrame) {
      const lastFrame = sprites[sprites.length - 1];
      // Carry the time past the last frame over to the next loop
      this.time = sprites.length > 1
        ? Math.max(0, this.time + elapsed - lastFrame.time)
        : 0;
      this.frameIndex = 0;
      if (this.onFinish && sprites.length > 1) this.onFinish();
      return;
    }

    this.time += elapsed;

    // A long frame can skip several animation frames at once
    while (
      sprites[this.frameIndex + 1] &&
      this.time >= sprites[this.frameIndex + 1].time
    ) {
      this.frameIndex++;
    }
  }

  private applyHitboxAnchor(
    spriteWidth: number,
    spriteHeight: number,
    realSize?: TextureOptionsMerging["spriteRealSize"]
  ) {
    if (!this.hitbox || !spriteWidth || !spriteHeight || !this.anchor) {
      return;
    }

    const heightOfSprite =
      typeof realSize === "number" ? realSize : realSize?.height;
    const resolvedHeight = heightOfSprite ?? spriteHeight;
    const gap = Math.max(0, (spriteHeight - resolvedHeight) / 2);
    const hitboxTopLeftX = this.clamp(
      (spriteWidth - this.hitbox.w) / 2 / spriteWidth
    );
    const hitboxTopLeftY = this.clamp(
      (spriteHeight - this.hitbox.h - gap) / spriteHeight
    );
    const hitboxCenterX = this.clamp(
      hitboxTopLeftX + this.hitbox.w / 2 / spriteWidth
    );
    const hitboxCenterY = this.clamp(
      hitboxTopLeftY + this.hitbox.h / 2 / spriteHeight
    );
    const footY = this.clamp((spriteHeight - gap) / spriteHeight);

    let anchorX = hitboxTopLeftX;
    let anchorY = hitboxTopLeftY;

    switch (this.hitbox.anchorMode ?? "top-left") {
      case "center":
        anchorX = hitboxCenterX;
        anchorY = hitboxCenterY;
        break;
      case "foot":
        anchorX = hitboxCenterX;
        anchorY = footY;
        break;
      case "top-left":
      default:
        break;
    }

    this.anchor.set(anchorX, anchorY);
  }

  private normalizeHitbox(hitbox: unknown): Hitbox | null {
    const resolvedHitbox = (hitbox as any)?.value ?? hitbox;
    if (!resolvedHitbox || typeof resolvedHitbox !== "object") {
      return null;
    }

    const { w, h, anchorMode } = resolvedHitbox as Partial<Hitbox>;
    if (typeof w !== "number" || typeof h !== "number") {
      return null;
    }

    return {
      w,
      h,
      anchorMode,
    };
  }

  private clamp(value: number) {
    return Math.min(1, Math.max(0, value));
  }
}

export interface CanvasSprite extends PixiSprite {
  layout: Layout | null;
}

registerComponent("Sprite", CanvasSprite);

// Define the props interface for Sprite
export interface SpriteProps extends DisplayObjectProps {
  sheet?: {
    definition?: SpritesheetOptionsMerging;
    playing?: string;
    params?: any;
    onFinish?: () => void;
  };
  hitbox?: Hitbox;
  scaleMode?: number;
  image?: string;
  rectangle?: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
  context?: {
    tick: Signal;
  };
}

export interface SpritePropsWithImage extends Omit<SpriteProps, "sheet"> {
  image: string;
  rectangle?: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
}

export interface SpritePropsWithSheet
  extends Omit<SpriteProps, "image" | "rectangle"> {
  sheet: {
    definition: SpritesheetOptionsMerging;
    playing?: string;
    params?: any;
    onFinish?: () => void;
  };
  loader?: {
    onProgress?: (progress: number) => void;
    onComplete?: (texture: Texture) => void;
  };
}

export type SpritePropTypes = SpritePropsWithImage | SpritePropsWithSheet;

// Update the Sprite function to use the props interface
export const Sprite: ComponentFunction<SpritePropTypes> = (props) => {
  // Ensure component is registered in test environments where module cache may differ
  registerComponent("Sprite", CanvasSprite);
  return createComponent("Sprite", props);
};
