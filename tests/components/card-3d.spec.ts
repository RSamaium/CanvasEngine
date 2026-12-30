import { afterEach, describe, expect, test, vi } from "vitest";
import { Assets, Texture, TextureSource } from "pixi.js";
import { Card3D, Container, signal, h } from "canvasengine";
import { projectCard } from "../../packages/core/src/components/Card3D";
import { TestBed } from "../../packages/core/testing";

afterEach(() => vi.restoreAllMocks());

const texture = (width = 100, height = 140) => new Texture({ source: new TextureSource({ width, height }) });
const create = async (props: any) => (await TestBed.createComponent(Card3D, props)).componentInstance as any;
/** Corners given to Pixi: top left, top right, bottom right, bottom left of the image. */
const corners = (card: any) => card.geometry.corners.map((value: number) => Math.round(value) + 0);

describe("projectCard", () => {
  test("a flat card is a rectangle", () => {
    const { corners, area } = projectCard(100, 140, 0, 0, 800);
    expect(corners).toEqual([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 140 }, { x: 0, y: 140 }]);
    expect(area).toBe(14000);
  });

  test("the front is visible until 90 degrees, then the back", () => {
    expect(projectCard(100, 140, 60, 0, 800).area).toBeGreaterThan(0);
    expect(projectCard(100, 140, 90, 0, 800).area).toBeCloseTo(0);
    expect(projectCard(100, 140, 120, 0, 800).area).toBeLessThan(0);
    expect(projectCard(100, 140, 360, 0, 800).area).toBeCloseTo(14000);
  });

  test("the side which goes away is smaller", () => {
    const [tl, tr, br, bl] = projectCard(100, 140, 45, 0, 300).corners;
    expect(br.y - tr.y).toBeLessThan(bl.y - tl.y);
    const [a, b, c, d] = projectCard(100, 140, 0, 45, 300).corners;
    expect(b.x - a.x).toBeLessThan(c.x - d.x);
  });

  test("stays finite when the eye is very near", () => {
    for (let flip = 0; flip < 360; flip += 10) {
      const { corners } = projectCard(400, 400, flip, 30, 5);
      expect(corners.every((point) => Number.isFinite(point.x) && Number.isFinite(point.y))).toBe(true);
    }
  });
});

describe("Card3D", () => {
  test("shows the front, then the back the right way round", async () => {
    const front = texture();
    const back = texture();
    const flip = signal(0);
    const card = await create({ front, back, flip });
    expect(card.texture === front).toBe(true);
    expect(corners(card)).toEqual([0, 0, 100, 0, 100, 140, 0, 140]);
    flip.set(180);
    expect(card.texture === back).toBe(true);
    expect(corners(card)).toEqual([0, 0, 100, 0, 100, 140, 0, 140]);
  });

  test("without a back, the front is seen from behind", async () => {
    const front = texture();
    const card = await create({ front, flip: 180 });
    expect(card.texture === front).toBe(true);
    expect(corners(card)).toEqual([100, 0, 0, 0, 0, 140, 100, 140]);
  });

  test("is not drawn when it is seen from its edge", async () => {
    const flip = signal(90);
    const card = await create({ front: texture(), flip });
    expect(card.renderable).toBe(false);
    flip.set(80);
    expect(card.renderable).toBe(true);
  });

  test("takes a size and an anchor", async () => {
    const width = signal(50);
    const card = await create({ front: texture(), width, height: 70, anchor: 0.5 });
    expect(corners(card)).toEqual([-25, -35, 25, -35, 25, 35, -25, 35]);
    width.set(60);
    expect(corners(card)).toEqual([-30, -35, 30, -35, 30, 35, -30, 35]);
    expect(card.scale.x).toBe(1);
  });

  test("keeps the proportions of the image when only the width is given", async () => {
    expect(corners(await create({ front: texture(), width: 50 })).slice(4, 6)).toEqual([50, 70]);
    expect(corners(await create({ front: texture(), height: 70 })).slice(4, 6)).toEqual([50, 70]);
  });

  test("appears when its image is loaded", async () => {
    let finish: (texture: Texture) => void = () => {};
    vi.spyOn(Assets, "load").mockImplementation((() => new Promise((resolve) => (finish = resolve))) as any);
    const card = await create({ front: "ace.png" });
    expect(card.renderable).toBe(false);
    finish(texture());
    await vi.waitFor(() => expect(card.renderable).toBe(true));
  });

  test("its place in a layout does not change while it turns", async () => {
    const flip = signal(0);
    const element = await TestBed.createComponent(Container, { display: "flex" }, [h(Card3D, { front: texture(), flip })]);
    await new Promise((resolve) => setTimeout(resolve, 0));
    const card = (element.componentInstance as any).children[0];
    flip.set(70);
    expect(card.getLocalBounds().width).toBe(100);
    expect(card.getLocalBounds().height).toBe(140);
  });
});
