import type { PreparedText, PrepareOptions } from "@chenglou/pretext";
import { Text as PixiText, TextStyle } from "pixi.js";
import { createComponent, isElementFrozen, registerComponent, Element } from "../engine/reactive";
import { DisplayObject } from "./DisplayObject";
import { DisplayObjectProps, ObjectFit } from "./types/DisplayObject";
import { Signal } from "@signe/reactive";
import { on, isTrigger } from "../engine/trigger";
import type { Howl } from "howler";
import { howler, pretext, withLibrary } from "../engine/libraries";
import { isGradient, isImageFill, toFill, type Fill } from "../utils/fills";
import { letterFunction, LetterView, type LetterFunction, type Letters } from "../utils/letters";
import type { SignalOrPrimitive } from "./types";

export type { Letter, LetterEffect, LetterFunction, LetterOptions, Letters } from "../utils/letters";

/** No pipe of Pixi has this name: the text itself is not drawn, only its letters. */
const NOT_DRAWN = "canvasengine-letters";

enum TextEffect {
  Typewriter = "typewriter",
}

export interface TextProps extends DisplayObjectProps {
  text?: string;
  style?: Partial<Omit<TextStyle, "fill">> & { fill?: any };
  /** A color, a gradient or an image */
  color?: SignalOrPrimitive<Fill>;
  size?: string | number;
  fontFamily?: string;
  typewriter?: {
    speed?: number;
    start?: () => void;
    onComplete?: () => void;
    skip?: () => void;
    sound?: {
      src: string;
      volume?: number;
      rate?: number;
    };
  };
  /**
   * Moves each letter: the name of an effect (`shake`, `wave`, `bounce`, `pulse`, `rainbow`), an object to set its strength, or
   * your own function.
   */
  letters?: SignalOrPrimitive<Letters | null | undefined>;
  context?: any; // Ensure context is available, ideally typed from a base prop or injected
}

type PretextMeasurement = {
  width: number;
  height: number;
};

const toFiniteNumber = (value: unknown): number | null => {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === "string") {
    const parsed = Number.parseFloat(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
};

class CanvasText extends DisplayObject(PixiText) {
  defaultLayoutObjectFit: ObjectFit = "none";
  private subscriptionTick: any;
  private fullText: string = "";
  private currentIndex: number = 0;
  private typewriterSpeed: number = 1; // Default speed
  private _wordWrapWidth: number = 0;
  private typewriterOptions: any = {};
  private skipSignal?: () => void;
  private typewriterSound?: Howl;
  private cancelSound?: () => void;
  private cancelPretext?: () => void;
  private lastSoundTime: number = 0;
  private soundDuration: number = 0; // Duration of the sound in milliseconds
  private pretextPrepared: PreparedText | null = null;
  private pretextPrepareKey: string = "";
  private measuredLayout: PretextMeasurement | null = null;
  private letterEffect: LetterFunction | null = null;
  private letterView: LetterView | null = null;
  private letterTime = 0;

  /**
   * Called when the component is mounted to the scene graph.
   * Initializes the typewriter effect if configured.
   * @param {Element<CanvasText>} element - The element being mounted with parent and props.
   * @param {number} [index] - The index of the component among its siblings.
   */
  async onMount(element: Element<any>, index?: number): Promise<void> {
    const { props } = element;
    await super.onMount(element, index);
    const tick: Signal = props.context.tick;

    if (props.text && props.typewriter) {
      this.fullText = props.text;
      this.text = "";
      this.currentIndex = 0;
      // Set typewriter options
      if (props.typewriter) {
        this.typewriterOptions = props.typewriter;
        if (this.typewriterOptions.skip && isTrigger(this.typewriterOptions.skip)) {
          on(this.typewriterOptions.skip, () => {
            this.skipTypewriter();
          });
        }
        // Initialize typewriter sound if configured
        if (this.typewriterOptions.sound) {
          this.initializeTypewriterSound();
        }
      }
      // Update layout after initializing typewriter
      this.updateLayout();
    }
    this.subscriptionTick = tick.observable.subscribe(({ value }: any) => {
      if (props.typewriter) {
        this.typewriterEffect();
      }
      if (this.letterEffect && !isElementFrozen(element)) this.updateLetters((value?.deltaTime ?? 0) / 1000);
    });
  }

  onUpdate(props: TextProps) {
    super.onUpdate(props);
    if (props.typewriter) {
      if (props.typewriter) {
        this.typewriterOptions = props.typewriter;
        // Reinitialize sound if sound configuration changed
        if (props.typewriter.sound) {
          this.initializeTypewriterSound();
        }
      }
    }
    if (props.text !== undefined) {
      this.text = ''+props.text;
    }
    if (props.text !== undefined && props.text !== this.fullText && this.fullProps.typewriter) {
      this.text = "";
      this.currentIndex = 0;
      this.fullText = props.text;
      // Update layout after resetting typewriter
      this.updateLayout();
    }
    if (props.style) {
      const { fill } = props.style;
      if (isGradient(fill) || isImageFill(fill)) {
        const { fill: _fill, ...style } = props.style;
        this.applyTextStyle(style);
        this.setFill(this.getElement()?.props.style?.fill ?? fill);
      } else {
        this.applyTextStyle(props.style);
      }
    }
    if (props.color) {
      // A gradient can come with only the color which changed
      this.setFill(this.getElement()?.props.color ?? props.color);
    }
    if (props.size) {
      this.style.fontSize = props.size;
    }
    if (props.fontFamily) {
      this.style.fontFamily = props.fontFamily;
    }
    this.updateWordWrapWidth();
    
    // Use the centralized layout update method
    this.updateLayout();
    if ("letters" in props) this.setLetters();
  }

  /** The text keeps its size and its place in the layout; only its drawing is replaced by the one of its letters. */
  private setLetters() {
    // An object can come with only the value which changed
    this.letterEffect = letterFunction(this.getElement()?.props.letters);
    if (Boolean(this.letterEffect) === Boolean(this.letterView)) {
      if (this.letterEffect) this.updateLetters(0);
      return;
    }
    if (this.letterEffect) {
      this.letterView = new LetterView(this as unknown as PixiText);
      this.allowChildren = true;
      this.addChild(this.letterView.root);
      this.renderPipeId = NOT_DRAWN;
      this.updateLetters(0);
    } else {
      this.removeLetters();
      this.renderPipeId = "text";
      this._didTextUpdate = true;
    }
    const group = this.renderGroup ?? this.parentRenderGroup;
    if (group) group.structureDidChange = true;
  }

  private updateLetters(delta: number) {
    if (!this.letterEffect || !this.letterView || this.destroyed) return;
    this.letterTime += delta;
    this.letterView.update(this.letterEffect, this.letterTime);
  }

  private removeLetters() {
    this.letterView?.destroy();
    this.letterView = null;
    this.letterEffect = null;
  }

  onViewUpdate() {
    if (this.renderPipeId !== NOT_DRAWN) {
      super.onViewUpdate();
      return;
    }
    // Not drawn: Pixi only has to measure it again
    this._didViewChangeTick++;
    this._boundsDirty = true;
  }

  private fillRequest = 0;

  private setFill(color: any) {
    const request = ++this.fillRequest;
    this.style.fill = toFill(color, () => {
      if (!this.destroyed && request === this.fillRequest) this.setFill(color);
    }, "text");
  }

  get onCompleteCallback() {
    return this.typewriterOptions.onComplete;
  }

  /**
   * Initializes the typewriter sound effect using Howler.
   * Creates a Howl instance with the configured sound settings.
   * Calculates the sound duration to prevent overlapping sounds.
   */
  private initializeTypewriterSound() {
    if (!this.typewriterOptions.sound?.src) return;
    
    const { src, volume = 0.5, rate = 1.0 } = this.typewriterOptions.sound;
    this.cancelSound?.();
    this.cancelSound = withLibrary(howler, "The sound library", ({ Howl }) => {
      this.typewriterSound = new Howl({
        src: [src],
        volume,
        rate,
        preload: true,
        onload: () => {
          // Calculate sound duration in milliseconds
          if (this.typewriterSound) {
            const duration = this.typewriterSound.duration();
            this.soundDuration = (duration / rate) * 1000;
          }
        }
      });
    });
  }

  /**
   * Plays the typewriter sound with duration-based cooldown to prevent overlapping sounds.
   * @param {number} currentTime - The current timestamp to check against sound duration.
   */
  private playTypewriterSound(currentTime: number) {
    if (!this.typewriterSound || !this.typewriterOptions.sound) return;
    
    // Check if enough time has passed since the last sound play
    // Use the actual sound duration to prevent overlap
    if (this.soundDuration > 0 && currentTime - this.lastSoundTime < this.soundDuration) return;
    
    this.typewriterSound.play();
    this.lastSoundTime = currentTime;
  }

  /**
   * Updates the layout properties of the text component.
   * This method ensures consistent width, height and word wrap behavior.
   */
  private updateLayout() {
    const measured = this.measurePretextLayout();
    const width = measured?.width ?? this.width;
    const height = measured?.height ?? this.height;

    this.measuredLayout = measured ?? { width, height };
    this.setMeasuredLayout(width, height);
  }

  private applyTextStyle(style: any) {
    const assign = (this.style as TextStyle & { assign?: (values: any) => TextStyle }).assign;
    if (typeof assign === "function") {
      assign.call(this.style, style);
      return;
    }

    for (const key in style) {
      (this.style as any)[key] = (style as any)[key];
    }
  }

  private updateWordWrapWidth() {
    if (!this.style.wordWrap) {
      this._wordWrapWidth = 0;
      return;
    }
    const wordWrapWidth = toFiniteNumber(this.style.wordWrapWidth);
    this._wordWrapWidth = wordWrapWidth !== null && wordWrapWidth > 0 ? wordWrapWidth : 0;
  }

  private measurePretextLayout(): PretextMeasurement | null {
    if (!this.style.wordWrap || this._wordWrapWidth <= 0) {
      this.pretextPrepared = null;
      this.pretextPrepareKey = "";
      return null;
    }

    // Until it is loaded, PixiJS measures the text
    const measure = pretext.current;
    if (!measure) {
      this.cancelPretext ??= withLibrary(pretext, "The library which measures texts", () => {
        if (!this.destroyed) this.updateLayout();
      });
      return { width: this._wordWrapWidth, height: this.height };
    }

    const text = `${this.text ?? ""}`;
    const font = this.resolvePretextFont();
    const lineHeight = this.resolveLineHeight();
    const options = this.resolvePretextOptions();
    const prepareKey = JSON.stringify([text, font, options.whiteSpace, options.wordBreak, options.letterSpacing]);

    try {
      if (this.pretextPrepareKey !== prepareKey || !this.pretextPrepared) {
        this.pretextPrepared = measure.prepare(text, font, options);
        this.pretextPrepareKey = prepareKey;
      }

      const result = measure.layout(this.pretextPrepared, this._wordWrapWidth, lineHeight);
      return {
        width: this._wordWrapWidth,
        height: result.height,
      };
    } catch {
      this.pretextPrepared = null;
      this.pretextPrepareKey = "";
      return null;
    }
  }

  private resolvePretextFont(): string {
    const fontString = (this.style as TextStyle & { _fontString?: string })._fontString;
    if (fontString) return fontString;

    const fontSize = this.resolveFontSize();
    const fontFamily = Array.isArray(this.style.fontFamily)
      ? this.style.fontFamily.join(",")
      : this.style.fontFamily;

    return `${this.style.fontStyle} ${this.style.fontVariant} ${this.style.fontWeight} ${fontSize}px ${fontFamily}`;
  }

  private resolvePretextOptions(): PrepareOptions {
    return {
      whiteSpace: this.style.whiteSpace === "normal" ? "normal" : "pre-wrap",
      letterSpacing: this.style.letterSpacing || undefined,
    };
  }

  private resolveLineHeight(): number {
    const lineHeight = toFiniteNumber(this.style.lineHeight);
    if (lineHeight !== null && lineHeight > 0) return lineHeight;
    return this.resolveFontSize();
  }

  private resolveFontSize(): number {
    const fontSize = toFiniteNumber(this.style.fontSize);
    return fontSize !== null && fontSize > 0 ? fontSize : 16;
  }

  private setMeasuredLayout(width: number, height: number) {
    const layout: { width?: number; height?: number } = {};

    if (this.fullProps.width === undefined) {
      this.displayWidth.set(width);
      if (this.parentIsFlex) {
        layout.width = width;
      }
    }

    if (this.fullProps.height === undefined) {
      this.displayHeight.set(height);
      if (this.parentIsFlex) {
        layout.height = height;
      }
    }

    if (this.parentIsFlex && (layout.width !== undefined || layout.height !== undefined)) {
      (this as any).layout = layout;
    }
  }

  getWidth(): number {
    if (this.fullProps.width === undefined && this.measuredLayout) {
      return this.measuredLayout.width;
    }
    return super.getWidth();
  }

  getHeight(): number {
    if (this.fullProps.height === undefined && this.measuredLayout) {
      return this.measuredLayout.height;
    }
    return super.getHeight();
  }

  private typewriterEffect() {
    if (this.currentIndex < this.fullText.length) {
      const nextIndex = Math.min(
        this.currentIndex + (this.typewriterOptions.speed ?? 1),
        this.fullText.length
      );
      this.text = this.fullText.slice(0, nextIndex);
      this.currentIndex = nextIndex;

      // Play typewriter sound if configured
      if (this.typewriterOptions.sound) {
        this.playTypewriterSound(Date.now());
      }

      // Update layout after text change to maintain proper word wrap and dimensions
      this.updateLayout();

      // Check if typewriter effect is complete
      if (
        this.currentIndex === this.fullText.length &&
        this.onCompleteCallback
      ) {
        this.onCompleteCallback();
      }
    }
  }

  // Add a method to skip the typewriter effect
  private skipTypewriter() {
    if (this.skipSignal) {
      this.skipSignal();
    }
    this.text = this.fullText;
    this.currentIndex = this.fullText.length;
    
    // Update layout after setting full text to maintain proper word wrap and dimensions
    this.updateLayout();
  }

  /**
   * Called when the component is about to be destroyed.
   * Unsubscribes from the tick observable and cleans up sound resources.
   * @param {Element<any>} parent - The parent element.
   * @param {() => void} [afterDestroy] - An optional callback function to be executed after the component's own destruction logic.
   */
  async onDestroy(parent: Element<any>, afterDestroy?: () => void): Promise<void> {
    const _afterDestroy = async () => {
      if (this.subscriptionTick) {
        this.subscriptionTick.unsubscribe();
      }
      this.cancelPretext?.();
      this.removeLetters();
      // Clean up typewriter sound
      this.cancelSound?.();
      if (this.typewriterSound) {
        this.typewriterSound.stop();
        this.typewriterSound.unload();
        this.typewriterSound = undefined;
      }
      this.pretextPrepared = null;
      this.pretextPrepareKey = "";
      this.measuredLayout = null;
      if (afterDestroy) {
        afterDestroy();
      }
    }
    await super.onDestroy(parent, _afterDestroy);
  }
}

// interface CanvasText extends PixiText {} // Removed as it's redundant and causes type conflicts

registerComponent("Text", CanvasText);

export function Text(props: TextProps) {
  return createComponent("Text", props);
}
