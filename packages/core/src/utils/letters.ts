import { CanvasTextMetrics, Color, Container, Text } from "pixi.js";

export type LetterEffect = "shake" | "wave" | "bounce" | "pulse" | "rainbow";

/**
 * One letter. `x` and `y` are offsets from its place in the text; everything is put back before each call, so you only write
 * what your effect changes.
 */
export type Letter = Text;

export type LetterFunction = (letter: Letter, index: number, time: number) => void;

export interface LetterOptions {
  effect: LetterEffect;
  /** Size of the movement. Pixels for `shake`, `wave` and `bounce`; share of the size for `pulse`. */
  amplitude?: number;
  /** Speed of the movement: 1 is the normal speed, 2 is twice as fast */
  speed?: number;
}

export type Letters = LetterEffect | LetterOptions | LetterFunction;

/** Same value for the same numbers, between -1 and 1. */
const noise = (a: number, b: number) => {
  let n = Math.imul(a + 1, 374761393) ^ Math.imul(b + 1, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return (((n ^ (n >>> 16)) >>> 0) / 0xffffffff) * 2 - 1;
};

const EFFECTS: Record<LetterEffect, { amplitude: number; run: (letter: Letter, index: number, time: number, amplitude: number) => void }> = {
  shake: {
    amplitude: 1.5,
    run(letter, index, time, amplitude) {
      const step = Math.floor(time * 24);
      letter.x = noise(index * 2, step) * amplitude;
      letter.y = noise(index * 2 + 1, step) * amplitude;
    },
  },
  wave: {
    amplitude: 4,
    run(letter, index, time, amplitude) {
      letter.y = Math.sin(time * 5 - index * 0.5) * amplitude;
    },
  },
  bounce: {
    amplitude: 8,
    run(letter, index, time, amplitude) {
      letter.y = -Math.max(0, Math.sin(time * 5 - index * 0.4)) * amplitude;
    },
  },
  pulse: {
    amplitude: 0.25,
    run(letter, index, time, amplitude) {
      letter.scale.set(1 + Math.max(0, Math.sin(time * 5 - index * 0.4)) * amplitude);
    },
  },
  rainbow: {
    amplitude: 1,
    run(letter, index, time) {
      const hue = (((index * 18 - time * 120) % 360) + 360) % 360;
      letter.tint = new Color({ h: hue, s: 80, l: 65 }).toNumber();
    },
  },
};

export function letterFunction(letters: Letters | null | undefined): LetterFunction | null {
  if (!letters) return null;
  if (typeof letters === "function") return letters;
  const { effect, amplitude, speed = 1 } = typeof letters === "string" ? ({ effect: letters } as LetterOptions) : letters;
  const known = EFFECTS[effect];
  if (!known) {
    console.warn(`[CanvasEngine] Text: unknown letters effect "${effect}". Use ${Object.keys(EFFECTS).join(", ")}, or a function.`);
    return null;
  }
  return (letter, index, time) => known.run(letter, index, time * speed, amplitude ?? known.amplitude);
}

/** Draws a text letter by letter, each one at the place that it has in the whole text. */
export class LetterView {
  readonly root = new Container();
  private letters: { letter: Letter; home: Container; index: number }[] = [];
  private key = "";

  constructor(private readonly source: Text) {}

  update(effect: LetterFunction, time: number) {
    if (this.key !== this.source.styleKey) this.build();
    const { anchor, bounds } = this.source;
    this.root.position.set(-anchor.x * bounds.width, -anchor.y * bounds.height);
    for (const { letter, index } of this.letters) {
      letter.position.set(0, 0);
      letter.scale.set(1);
      letter.skew.set(0, 0);
      letter.rotation = 0;
      letter.alpha = 1;
      letter.tint = 0xffffff;
      effect(letter, index, time);
    }
  }

  destroy() {
    for (const { letter } of this.letters) letter.destroy();
    this.letters = [];
    this.root.destroy({ children: true });
  }

  private build() {
    const { text, style, resolution } = this.source;
    const whole = CanvasTextMetrics.measureText(text || " ", style);
    const widthOf = (part: string) => CanvasTextMetrics.measureText(part, style, undefined, false).lineWidths[0];
    const firstLineHeight = whole.height - (whole.lines.length - 1) * whole.lineHeight;
    const stroke = style.stroke ? ((style as any)._stroke?.width ?? 0) : 0;
    const previous = this.letters;
    this.letters = [];
    let index = 0;

    if (text) {
      whole.lines.forEach((line, lineIndex) => {
        const free = whole.maxLineWidth - whole.lineWidths[lineIndex];
        const start = style.align === "center" ? free / 2 : style.align === "right" ? free : 0;
        let before = "";
        for (const char of CanvasTextMetrics.graphemeSegmenter(line)) {
          before += char;
          const place = index++;
          if (!char.trim()) continue;
          const width = widthOf(char);
          // With what is before it: the space between two letters depends on both
          const x = start + widthOf(before) - width;
          const reused = previous.shift();
          const letter = reused?.letter ?? new Text({ style, anchor: 0.5 });
          const home = reused?.home ?? this.root.addChild(new Container());
          if (!reused) home.addChild(letter);
          if (letter.style !== style) letter.style = style;
          if (letter.text !== char) letter.text = char;
          if (letter.resolution !== resolution && !(this.source as any)._autoResolution) letter.resolution = resolution;
          home.position.set(x + (width + stroke) / 2, lineIndex * whole.lineHeight + firstLineHeight / 2);
          this.letters.push({ letter, home, index: place });
        }
      });
    }
    for (const { letter, home } of previous) {
      letter.destroy();
      home.destroy();
    }
    this.key = this.source.styleKey;
  }
}
