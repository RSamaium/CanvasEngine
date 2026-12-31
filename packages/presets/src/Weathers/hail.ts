import { Container, Sprite, Texture } from "pixi.js";
import type { WeatherParticleParams } from "./particles";

type Stone = {
  sprite: Sprite;
  shadow: Sprite;
  /** Place on the ground. */
  x: number;
  y: number;
  /** Height above the ground, and its speed. */
  height: number;
  rise: number;
  slide: number;
  bounces: number;
  rest: number;
  size: number;
};

const REFERENCE_AREA = 1280 * 720;
const GRAVITY = 1100;

let textures: { stone: Texture; shadow: Texture } | undefined;

function hailTextures() {
  if (textures) return textures;
  if (typeof document === "undefined") return { stone: Texture.WHITE, shadow: Texture.WHITE };
  const draw = (paint: (context: CanvasRenderingContext2D) => void) => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 32;
    const context = canvas.getContext("2d");
    if (!context) return Texture.WHITE;
    paint(context);
    return Texture.from(canvas);
  };
  textures = {
    stone: draw((context) => {
      const ice = context.createRadialGradient(12, 11, 1, 16, 16, 13);
      ice.addColorStop(0, "rgba(255,255,255,1)");
      ice.addColorStop(0.55, "rgba(222,236,250,1)");
      ice.addColorStop(0.9, "rgba(128,156,192,1)");
      ice.addColorStop(1, "rgba(96,124,164,0)");
      context.fillStyle = ice;
      context.fillRect(0, 0, 32, 32);
    }),
    shadow: draw((context) => {
      const shade = context.createRadialGradient(16, 16, 0, 16, 16, 15);
      shade.addColorStop(0, "rgba(14,24,46,0.75)");
      shade.addColorStop(1, "rgba(14,24,46,0)");
      context.fillStyle = shade;
      context.fillRect(0, 0, 32, 32);
    }),
  };
  return textures;
}

/** Stones of ice which fall, bounce on the ground, then melt. */
export class WeatherHailField extends Container {
  private stones: Stone[] = [];
  private shadows = new Container();
  private ice = new Container();
  private lastCamera?: [number, number];

  constructor(private random: () => number = Math.random) {
    super();
    this.addChild(this.shadows, this.ice);
  }

  get particleCount() {
    return this.stones.length;
  }

  update(deltaTime: number, params: WeatherParticleParams) {
    const seconds = Math.min(Math.max(deltaTime, 0), 50) / 1000;
    const { width, height } = params;
    const wind = (Number(params.windDirection) || 0) * (Number(params.windStrength) || 0);
    const speed = Math.max(0, Number(params.speed ?? 0.5));
    const size = Math.max(0.1, Number(params.particleSize ?? 1) || 1);
    const count = Math.min(
      Math.max(0, Math.round(Number(params.maxDrops ?? 80))),
      Math.round(Math.max(0, Number(params.density ?? 120)) * 2 * ((width * height) / REFERENCE_AREA))
    );
    this.syncCount(count, width, height);

    const camera: [number, number] = [params.cameraX ?? 0, params.cameraY ?? 0];
    const [dx, dy] = this.lastCamera ? [camera[0] - this.lastCamera[0], camera[1] - this.lastCamera[1]] : [0, 0];
    this.lastCamera = camera;
    const fall = 520 + speed * 420;

    for (const stone of this.stones) {
      stone.x -= dx;
      stone.y -= dy;
      if (stone.bounces < 0) {
        stone.height -= fall * seconds;
        if (stone.height <= 0) this.land(stone, wind);
      } else if (stone.height > 0 || stone.rise > 0) {
        stone.rise -= GRAVITY * seconds;
        stone.height += stone.rise * seconds;
        stone.x += stone.slide * seconds;
        if (stone.height <= 0) this.land(stone, wind);
      } else {
        stone.rest -= seconds;
      }
      const outside = stone.x < -60 || stone.x > width + 60 || stone.y < -60 || stone.y > height + 60;
      if (stone.rest <= 0 || outside) this.reset(stone, width, height);
      this.draw(stone, wind, size);
    }
  }

  private land(stone: Stone, wind: number) {
    const force = stone.bounces < 0 ? 170 + this.random() * 130 : stone.rise * -0.38;
    stone.height = 0;
    stone.bounces++;
    if (stone.bounces >= 3 || force < 28) {
      stone.rise = 0;
      stone.bounces = 3;
      return;
    }
    stone.rise = force;
    if (stone.bounces === 0) stone.slide = (this.random() - 0.5) * 90 + wind * 70;
    else stone.slide *= 0.6;
  }

  private draw(stone: Stone, wind: number, size: number) {
    const falling = stone.bounces < 0;
    const melt = Math.min(1, stone.rest / 0.4);
    const scale = stone.size * size;
    const { sprite, shadow } = stone;
    // The wind brings the stones from the side
    sprite.position.set(stone.x - (falling ? wind * stone.height * 0.5 : 0), stone.y - stone.height);
    sprite.rotation = falling ? Math.atan2(-wind * 0.5, 1) : 0;
    sprite.scale.set(scale * (falling ? 0.8 : 1), scale * (falling ? 1.9 : 1));
    sprite.alpha = (falling ? 0.8 : 1) * melt;
    shadow.position.set(stone.x + 1, stone.y + scale * 9);
    shadow.scale.set(scale * 1.15, scale * 0.55);
    shadow.alpha = Math.max(0, 1 - stone.height / 130) * melt;
  }

  private reset(stone: Stone, width: number, height: number, warm = false) {
    stone.x = this.random() * width;
    stone.y = this.random() * height;
    stone.height = 260 + this.random() * 420;
    if (warm) stone.height *= this.random();
    stone.rise = 0;
    stone.bounces = -1;
    stone.rest = 0.5 + this.random() * 1.3;
    stone.size = 0.16 + this.random() ** 2 * 0.24;
  }

  private syncCount(count: number, width: number, height: number) {
    while (this.stones.length < count) {
      const { stone, shadow } = hailTextures();
      const item = { sprite: new Sprite(stone), shadow: new Sprite(shadow) } as Stone;
      item.sprite.anchor.set(0.5);
      item.shadow.anchor.set(0.5);
      this.reset(item, width, height, true);
      this.shadows.addChild(item.shadow);
      this.ice.addChild(item.sprite);
      this.stones.push(item);
    }
    while (this.stones.length > count) {
      const item = this.stones.pop()!;
      item.sprite.destroy();
      item.shadow.destroy();
    }
  }
}
