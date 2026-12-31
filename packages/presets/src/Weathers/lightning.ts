import { Container, Graphics, Sprite, Texture } from "pixi.js";

export interface LightningStrike {
  /** Where the lightning falls, in the coordinates of the parent of the weather (the world, in a `Viewport`). */
  x: number;
  y: number;
  /** Distance of the storm in meters. */
  distance: number;
  /** Milliseconds between the light and the thunder. */
  delay: number;
  /** From 0 (far away) to 1 (very close): use it as the volume of the thunder. */
  power: number;
  /** False when only the light is seen. */
  bolt: boolean;
}

export interface LightningParams {
  width: number;
  height: number;
  x: number;
  y: number;
  /** Mean number of strikes in a minute. */
  rate: number;
  /** Strength of the light on the scene, from 0 to 1. */
  flash: number;
  color: number;
  /** A single and soft light, for the players who ask their system for less motion. */
  soft?: boolean;
  onStrike?: (strike: LightningStrike) => void;
}

/** No more than two lights in a second, under the limit of three advised for photosensitive people. */
const MIN_INTERVAL = 1.4;

/** Light of a strike along its life, in seconds: two pulses, or a single slow one. */
export function flashAt(age: number, soft = false): number {
  if (age < 0) return 0;
  if (soft) return age < 0.35 ? (age / 0.35) * 0.35 : 0.35 * Math.exp(-(age - 0.35) * 3);
  const first = Math.exp(-age * 16);
  const second = age < 0.13 ? 0 : 0.75 * Math.exp(-(age - 0.13) * 5.5);
  return Math.min(1, Math.max(first, second));
}

type Point = [number, number];

/** A broken line between two points: each half is moved aside, less and less. */
export function boltPath(from: Point, to: Point, random: () => number, roughness = 0.18): Point[] {
  let points: Point[] = [from, to];
  let offset = Math.hypot(to[0] - from[0], to[1] - from[1]) * roughness;
  for (let step = 0; step < 6; step++) {
    const next: Point[] = [points[0]];
    for (let i = 1; i < points.length; i++) {
      const [ax, ay] = points[i - 1];
      const [bx, by] = points[i];
      const length = Math.hypot(bx - ax, by - ay) || 1;
      const move = (random() - 0.5) * offset;
      next.push([(ax + bx) / 2 - ((by - ay) / length) * move, (ay + by) / 2 + ((bx - ax) / length) * move], points[i]);
    }
    points = next;
    offset *= 0.55;
  }
  return points;
}

export class LightningField extends Container {
  /** Light on the scene, from 0 to 1. */
  light = 0;
  private flashSprite = new Sprite(Texture.WHITE);
  private bolt = new Graphics();
  private age = Infinity;
  private wait = -1;
  private boltX = 0;
  private boltY = 0;

  constructor(private random: () => number = Math.random) {
    super();
    this.flashSprite.blendMode = "add";
    this.bolt.blendMode = "add";
    this.flashSprite.alpha = 0;
    this.bolt.visible = false;
    this.addChild(this.flashSprite, this.bolt);
  }

  /** True while a light is still on the screen. */
  get active() {
    return this.age < 1.6;
  }

  update(deltaTime: number, params: LightningParams) {
    const seconds = Math.min(deltaTime, 100) / 1000;
    this.age += seconds;

    if (params.rate > 0) {
      const interval = 60 / params.rate;
      if (this.wait < 0) this.wait = interval * this.random() * 0.6;
      this.wait -= seconds;
      if (this.wait <= 0 && this.age > MIN_INTERVAL) {
        this.wait = Math.max(MIN_INTERVAL, interval * (0.4 + this.random() * 1.2));
        this.strike(params);
      }
    } else {
      this.wait = -1;
    }

    const strength = Math.min(Math.max(params.flash, 0), 1);
    this.light = flashAt(this.age, params.soft) * strength * this.power;
    this.flashSprite.width = params.width;
    this.flashSprite.height = params.height;
    this.flashSprite.tint = params.color;
    this.flashSprite.alpha = this.light * 0.5;
    this.flashSprite.visible = this.light > 0.004;

    // The bolt stays on its place in the world when the camera moves
    this.bolt.position.set(this.boltX - params.x, this.boltY - params.y);
    this.bolt.alpha = params.soft ? flashAt(this.age, true) * 1.6 : flashAt(this.age);
    this.bolt.visible = this.hasBolt && this.bolt.alpha > 0.02;
  }

  private power = 1;
  private hasBolt = false;

  private strike(params: LightningParams) {
    const { random } = this;
    const distance = Math.round(150 + 2850 * random() ** 1.5);
    this.power = 1 - 0.65 * (distance / 3000);
    this.hasBolt = distance < 1300;
    this.age = 0;

    const x = params.width * (0.12 + random() * 0.76);
    const y = params.height * (0.45 + random() * 0.45);
    this.boltX = params.x;
    this.boltY = params.y;
    if (this.hasBolt) this.drawBolt([x + (random() - 0.5) * params.width * 0.35, -20], [x, y], params.color);

    params.onStrike?.({
      x: params.x + x,
      y: params.y + y,
      distance,
      delay: Math.round((distance / 340) * 1000),
      power: Math.round(this.power * 100) / 100,
      bolt: this.hasBolt,
    });
  }

  private drawBolt(from: Point, to: Point, color: number) {
    const g = this.bolt;
    const { random } = this;
    g.clear();
    const main = boltPath(from, to, random);
    const branches: Point[][] = [];
    for (let i = 0; i < 5; i++) {
      const start = main[Math.floor(main.length * (0.15 + random() * 0.6))];
      const length = (to[1] - from[1]) * (0.14 + random() * 0.2);
      const angle = Math.PI / 2 + (random() < 0.5 ? -1 : 1) * (0.4 + random() * 0.6);
      branches.push(boltPath(start, [start[0] + Math.cos(angle) * length, start[1] + Math.sin(angle) * length], random));
    }
    const line = (points: Point[], width: number, tint: number, alpha: number) => {
      g.moveTo(...points[0]);
      for (const point of points.slice(1)) g.lineTo(...point);
      g.stroke({ width, color: tint, alpha, cap: "round", join: "round" });
    };
    for (const [width, alpha] of [[22, 0.06], [12, 0.12], [6, 0.28]]) line(main, width, color, alpha);
    for (const branch of branches) {
      line(branch, 6, color, 0.12);
      line(branch, 1.3, 0xffffff, 0.75);
    }
    line(main, 2.6, 0xffffff, 1);

    // The ground lit where the lightning falls
    for (const [radius, alpha] of [[90, 0.07], [58, 0.1], [30, 0.18], [12, 0.4]]) {
      g.ellipse(to[0], to[1], radius, radius * 0.45).fill({ color, alpha });
    }
  }
}
